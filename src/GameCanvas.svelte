<script lang="ts">
  import { onMount } from "svelte";
  import { Board } from "@board.fun/web-sdk";
  import type { BoardContact } from "@board.fun/web-sdk";
  import { SHOE_FADE_MS, MAX_DELTA_MS, COMPLETE_FADE_MS, SUCCESS_RESPAWN_DELAY_MS } from "./lib/constants.js";
  import { LEVELS } from "./lib/levels.js";
  import type { ShoePrint } from "./lib/types.js";
  import { cssVar } from "./lib/colors.js";
  import { buildGrid } from "./lib/grid.js";
  import type { GridState } from "./lib/grid.js";
  import { spawnShoe, updateOrbit } from "./lib/shoeLogic.js";
  import { drawBackground, drawShoe, drawGuide, drawScore, drawPieces } from "./lib/renderer.js";

  let { contacts }: { contacts: { current: ReadonlyArray<BoardContact> } } = $props();

  let canvas: HTMLCanvasElement;
  let grid: GridState = { gridOffsetX: 0, gridOffsetY: 0, gridColors: [] };
  let shoePrints: ShoePrint[] = [];
  let shoeImg: HTMLImageElement;
  let shoeImgWhite: HTMLImageElement;
  let animFrameId: number;
  let gamePaused = false;

  let gameTime = 0;
  let lastFrameWallTime: number | null = null;
  let lastSpawnGameTime = 0;
  let score = 0;

  let currentLevelIndex = 0;
  let levelStartGameTime = 0;
  let levelDurationMs = Infinity;
  let targetsSpawnedThisLevel = 0;

  let audioEnter: HTMLAudioElement;
  let audioWarn: HTMLAudioElement;
  let audioExit: HTMLAudioElement;
  let audioSuccess: HTMLAudioElement;
  let audioBg: HTMLAudioElement;
  let colorTick = "";

  function playOnce(src: HTMLAudioElement): void {
    (src.cloneNode() as HTMLAudioElement).play();
  }

  function startLevel(index: number): void {
    currentLevelIndex = index;
    const level = LEVELS[index];
    shoePrints = [];
    levelStartGameTime = gameTime;
    levelDurationMs = Infinity;
    targetsSpawnedThisLevel = 0;
    lastSpawnGameTime = gameTime - level.spawnIntervalMs; // first target spawns on next frame

    const audio = new Audio(level.song);
    audio.volume = 0.125;
    if (level.duration !== undefined) {
      // Explicit duration: loop the song so it fills the level regardless of song length.
      audio.loop = true;
      levelDurationMs = level.duration;
    } else {
      // No duration: level lasts exactly one play of the song.
      audio.loop = false;
      audio.addEventListener("ended", advanceLevel, { once: true });
      audio.addEventListener("loadedmetadata", () => {
        if (audioBg === audio) levelDurationMs = audio.duration * 1000;
      }, { once: true });
    }
    audioBg?.pause();
    audioBg = audio;
    if (!gamePaused) audio.play().catch(() => {});
  }

  function advanceLevel(): void {
    startLevel((currentLevelIndex + 1) % LEVELS.length);
  }

  function draw(): void {
    const ctx = canvas.getContext("2d")!;
    drawBackground(ctx, grid);

    for (const sp of shoePrints) {
      updateOrbit(sp, contacts.current, grid, gameTime, (orbitDurationMs) => {
        const level = LEVELS[currentLevelIndex];
        score += level.score(orbitDurationMs, gameTime - sp.startTime, level);
        playOnce(audioSuccess);
        if (targetsSpawnedThisLevel < level.targetCount) {
          const nextSpawnIn = lastSpawnGameTime + level.spawnIntervalMs - gameTime;
          if (nextSpawnIn > SUCCESS_RESPAWN_DELAY_MS) {
            lastSpawnGameTime = gameTime - level.spawnIntervalMs + SUCCESS_RESPAWN_DELAY_MS;
          }
        }
      });
      if (sp.complete && sp.completeTime === null) sp.completeTime = gameTime;
      const elapsed = gameTime - sp.startTime;
      if (!sp.fadeSoundPlayed && elapsed >= sp.visibleMs) {
        sp.fadeSoundPlayed = true;
        if (!sp.complete) playOnce(audioWarn);
      }
      if (!sp.exitSoundPlayed && elapsed >= sp.visibleMs + SHOE_FADE_MS) {
        sp.exitSoundPlayed = true;
        if (!sp.complete) playOnce(audioExit);
      }
    }
    shoePrints = shoePrints.filter(sp =>
      sp.completeTime !== null
        ? gameTime - sp.completeTime < COMPLETE_FADE_MS
        : gameTime - sp.startTime < sp.visibleMs + SHOE_FADE_MS,
    );

    for (const sp of shoePrints) {
      let alpha: number;
      if (sp.completeTime !== null) {
        alpha = Math.max(0, 1 - (gameTime - sp.completeTime) / COMPLETE_FADE_MS);
      } else {
        const elapsed = gameTime - sp.startTime;
        alpha = elapsed < sp.visibleMs
          ? 1
          : 1 - (elapsed - sp.visibleMs) / SHOE_FADE_MS;
      }
      drawShoe(ctx, sp, alpha, shoeImg, shoeImgWhite, grid);
      drawGuide(ctx, sp, alpha, gameTime, grid);
    }

    ctx.globalAlpha = 1;
    drawScore(ctx, score);
    drawPieces(ctx, contacts.current, colorTick);
  }

  function loop(wallNow: number): void {
    const delta = lastFrameWallTime !== null
      ? Math.min(wallNow - lastFrameWallTime, MAX_DELTA_MS)
      : 0;
    lastFrameWallTime = wallNow;
    gameTime += delta;

    if (gameTime - levelStartGameTime >= levelDurationMs) {
      advanceLevel();
    } else {
      const level = LEVELS[currentLevelIndex];
      if (targetsSpawnedThisLevel < level.targetCount &&
          gameTime - lastSpawnGameTime >= level.spawnIntervalMs) {
        lastSpawnGameTime = gameTime;
        const sp = spawnShoe(gameTime, grid, level.targetVisibleMs);
        if (sp) {
          shoePrints.push(sp);
          targetsSpawnedThisLevel++;
          playOnce(audioEnter);
        }
      }
    }

    draw();
    animFrameId = requestAnimationFrame(loop);
  }

  function pauseGame(): void {
    console.log("Pausing game");
    if (gamePaused) return;
    gamePaused = true;
    // Pause audio before cancelling rAF — use optional chain so a pre-init
    // call (e.g. an early visibilitychange) can't throw and skip the cancel.
    audioBg?.pause();
    cancelAnimationFrame(animFrameId);
    // Clear lastFrameWallTime so the first frame after resume doesn't carry
    // the pause duration into the capped delta.
    lastFrameWallTime = null;
  }

  function resumeGame(): void {
    console.log("Resuming game");
    if (!gamePaused) return;
    gamePaused = false;
    // Ignore autoplay-policy rejections — the game loop restarts regardless.
    audioBg?.play().catch(() => {});
    animFrameId = requestAnimationFrame(loop);
  }

  onMount(() => {
    const neonColors = [
      cssVar("--neon-pink"),
      cssVar("--neon-purple"),
      cssVar("--neon-yellow"),
      cssVar("--neon-green"),
      cssVar("--neon-blue-dark"),
      cssVar("--neon-blue-light"),
      cssVar("--neon-orange"),
    ];
    colorTick = cssVar("--teal");

    canvas.width  = window.innerWidth;
    canvas.height = window.innerHeight;
    grid = buildGrid(canvas.width, canvas.height, neonColors);

    shoeImg = new Image();
    shoeImg.src = "./shoe-print.png";
    shoeImgWhite = new Image();
    shoeImgWhite.src = "./shoe-print-white.png";

    audioEnter   = new Audio("./enter_A_104_CT_SWINGING-LONG-LINE-2_3.wav");
    audioEnter.volume = 0.125;
    audioWarn    = new Audio("./warn_D_85_CT_D-LAZY-CHOP-CHICK_2.wav");
    audioWarn.volume = 0.5;
    audioExit    = new Audio("./exit_freesound_community-error-notification-banjo-45430.wav");
    audioSuccess = new Audio("./success_E_105_CT_CIRCLE-FILL-3_2.wav");
    startLevel(0);
    animFrameId = requestAnimationFrame(loop);

    const onVisibility = (): void => {
      console.log("Visibility change:", document.hidden ? "hidden" : "visible");
      if (document.hidden) pauseGame(); else resumeGame();
    };
    const onResize = (): void => {
      canvas.width  = window.innerWidth;
      canvas.height = window.innerHeight;
      grid = buildGrid(canvas.width, canvas.height, neonColors);
    };
    document.addEventListener("visibilitychange", onVisibility);
    // blur/focus catch focus loss to the Board pause overlay (which may not flip
    // document.hidden on all OS versions) as well as app-switch in the browser.
    window.addEventListener("blur", pauseGame);
    window.addEventListener("focus", resumeGame);
    window.addEventListener("resize", onResize);

    if (Board.isOnDevice) {
      Board.pause.setContext({ gameName: "Do-si-do", offerSaveOption: false });
      Board.pause.onResult((result) => {
        if (result.action === "quit" || result.action === "save_and_quit") {
          Board.application.quit();
        } else if (result.action === "resume") {
          resumeGame();
        }
      });
    }

    return () => {
      console.log("Cleaning up GameCanvas");
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", pauseGame);
      window.removeEventListener("focus", resumeGame);
      window.removeEventListener("resize", onResize);
      cancelAnimationFrame(animFrameId);
      audioBg.pause();
    };
  });
</script>

<canvas bind:this={canvas}></canvas>

<style>
  canvas {
    display: block;
    width: 100vw;
    height: 100vh;
    touch-action: none;
  }
</style>
