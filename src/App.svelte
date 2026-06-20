<script lang="ts">
  import { onMount } from "svelte";
  import {
    Board,
    BoardContactPhase,
    BoardContactType,
    type BoardContact,
    type TouchFrameCallback,
  } from "@board.fun/web-sdk";

  let NEON_COLORS: string[] = [];

  const GRID_CELL = 120;
  const RADIUS_PIECE = 84;
  const SHOE_VISIBLE_MS = 5000;
  const SHOE_FADE_MS = 2000;
  const SHOE_INTERVAL_MS = 10000;
  const ORBIT_RADIUS = GRID_CELL;
  // Cap per-frame delta so a long pause gap doesn't jump game time forward.
  const MAX_DELTA_MS = 100;

  interface ShoePrint {
    col: number;
    row: number;
    startTime: number; // in game time (ms), not wall clock
    white: boolean;
    fadeSoundPlayed: boolean;
    exitSoundPlayed: boolean;
    orientation: number;
    targetCol: number;
    targetRow: number;
    targetPieceOrientation: number;
    pairedContactId: number | null;
    orbitStartAngle: number | null;
    orbitLastAngle: number | null;
    orbitAccum: number;
    complete: boolean;
  }

  let canvas: HTMLCanvasElement;
  let contacts: ReadonlyArray<BoardContact> = [];
  let gridColors: string[][] = [];
  let gridOffsetX = 0;
  let gridOffsetY = 0;
  let shoePrints: ShoePrint[] = [];
  let shoeImg: HTMLImageElement;
  let shoeImgWhite: HTMLImageElement;
  let animFrameId: number;
  let gamePaused = false;

  // Game-time clock — only advances when frames are drawn.
  let gameTime = 0;
  let lastFrameWallTime: number | null = null;
  let lastSpawnGameTime = 0;
  let score = 0; // first spawn fires after SHOE_INTERVAL_MS

  let audioEnter: HTMLAudioElement;
  let audioWarn: HTMLAudioElement;
  let audioExit: HTMLAudioElement;
  let audioSuccess: HTMLAudioElement;
  let audioBg: HTMLAudioElement;

  let COLOR_TICK = "";

  function cssVar(name: string): string {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }

  function playOnce(src: HTMLAudioElement): void {
    (src.cloneNode() as HTMLAudioElement).play();
  }

  // getComputedStyle can serialize "#RRGGBB" back as the shorthand "#RGB"
  // when each channel's digits repeat, so accept both forms.
  function hexToRgb(hex: string): [number, number, number] {
    if (hex.length === 4) {
      return [
        parseInt(hex[1] + hex[1], 16),
        parseInt(hex[2] + hex[2], 16),
        parseInt(hex[3] + hex[3], 16),
      ];
    }
    return [
      parseInt(hex.slice(1, 3), 16),
      parseInt(hex.slice(3, 5), 16),
      parseInt(hex.slice(5, 7), 16),
    ];
  }

  function cellX(col: number): number { return gridOffsetX + col * GRID_CELL; }
  function cellY(row: number): number { return gridOffsetY + row * GRID_CELL; }
  function cellCX(col: number): number { return cellX(col) + GRID_CELL / 2; }
  function cellCY(row: number): number { return cellY(row) + GRID_CELL / 2; }
  function screenCol(x: number): number { return Math.floor((x - gridOffsetX) / GRID_CELL); }
  function screenRow(y: number): number { return Math.floor((y - gridOffsetY) / GRID_CELL); }

  function shoeDir(deg: number): [number, number] {
    return [
      Math.round(Math.sin((deg * Math.PI) / 180)),
      -Math.round(Math.cos((deg * Math.PI) / 180)),
    ];
  }

  function generateGrid(): void {
    const cols = Math.ceil((canvas.width  * 0.75) / GRID_CELL) + 2;
    const rows = Math.ceil((canvas.height * 0.75) / GRID_CELL) + 4;
    gridOffsetX = canvas.width  - (cols - 1) * GRID_CELL;
    gridOffsetY = canvas.height - (rows - 1) * GRID_CELL;
    gridColors = Array.from({ length: rows }, (_, r) =>
      Array.from({ length: cols }, (_, c) => {
        const isEdge = r === 0 || c === 0 || r === rows - 1 || c === cols - 1;
        if (isEdge || (r + c) % 2 !== 0) return "#000000";
        return NEON_COLORS[Math.floor(Math.random() * NEON_COLORS.length)];
      })
    );
  }

  function resize(): void {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    generateGrid();
  }

  function drawBackground(): void {
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (let r = 0; r < gridColors.length; r++) {
      for (let c = 0; c < gridColors[r].length; c++) {
        const color = gridColors[r][c];
        if (color === "#000000") continue;
        const x = cellX(c);
        const y = cellY(r);
        const [rr, g, b] = hexToRgb(color);
        const cx = x + GRID_CELL / 2;
        const cy = y + GRID_CELL / 2;
        const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, GRID_CELL / 2);
        grad.addColorStop(0,    `rgba(${rr},${g},${b},0.75)`);
        grad.addColorStop(0.72, `rgba(${rr},${g},${b},0.75)`);
        grad.addColorStop(0.85, `rgba(${rr},${g},${b},0.85)`);
        grad.addColorStop(0.93, `rgba(${rr},${g},${b},0.90)`);
        grad.addColorStop(0.98, `rgba(${rr},${g},${b},0.93)`);
        grad.addColorStop(1,    `rgba(${rr},${g},${b},1.0)`);
        ctx.fillStyle = grad;
        ctx.fillRect(x, y, GRID_CELL, GRID_CELL);
      }
    }
  }

  function updateOrbit(sp: ShoePrint): void {
    if (sp.complete) return;
    const cx = cellCX(sp.col);
    const cy = cellCY(sp.row);
    if (sp.pairedContactId === null) {
      for (const c of contacts) {
        if (c.glyphId === 0) continue;
        if (screenCol(c.x) !== sp.targetCol || screenRow(c.y) !== sp.targetRow) continue;
        const diff = Math.abs(((c.orientation - sp.targetPieceOrientation + 540) % 360) - 180);
        if (diff > 45) continue;
        sp.pairedContactId = c.contactId;
        const a = Math.atan2(c.y - cy, c.x - cx);
        sp.orbitStartAngle = a;
        sp.orbitLastAngle = a;
        break;
      }
    } else {
      const c = contacts.find(contact => contact.contactId === sp.pairedContactId);
      if (!c) {
        sp.pairedContactId = null;
        sp.orbitAccum = 0;
        sp.orbitStartAngle = null;
        sp.orbitLastAngle = null;
        return;
      }
      const angle = Math.atan2(c.y - cy, c.x - cx);
      let delta = angle - sp.orbitLastAngle!;
      if (delta > Math.PI)  delta -= 2 * Math.PI;
      if (delta < -Math.PI) delta += 2 * Math.PI;
      sp.orbitAccum += delta;
      sp.orbitLastAngle = angle;
      if (Math.abs(sp.orbitAccum) >= 2 * Math.PI) {
        sp.complete = true;
        score += 10;
        playOnce(audioSuccess);
      }
    }
  }

  function drawGuide(ctx: CanvasRenderingContext2D, sp: ShoePrint, shoeAlpha: number): void {
    const cx = cellCX(sp.col);
    const cy = cellCY(sp.row);
    const tx = cellX(sp.targetCol);
    const ty = cellY(sp.targetRow);
    const pulse = 0.55 + 0.45 * Math.sin(gameTime / 350);

    if (sp.complete) {
      ctx.save();
      ctx.globalAlpha = shoeAlpha * 0.6;
      ctx.strokeStyle = "#39FF14";
      ctx.lineWidth = 6;
      ctx.shadowColor = "#39FF14";
      ctx.shadowBlur = 24;
      ctx.strokeRect(cellX(sp.col) + 4, cellY(sp.row) + 4, GRID_CELL - 8, GRID_CELL - 8);
      ctx.restore();
      return;
    }

    ctx.save();
    ctx.globalAlpha = shoeAlpha * 0.35;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 10]);
    ctx.beginPath();
    ctx.arc(cx, cy, ORBIT_RADIUS, 0, 2 * Math.PI);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    if (sp.orbitStartAngle !== null && sp.orbitAccum !== 0) {
      ctx.save();
      ctx.globalAlpha = shoeAlpha;
      ctx.strokeStyle = "#39FF14";
      ctx.lineWidth = 5;
      ctx.shadowColor = "#39FF14";
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(cx, cy, ORBIT_RADIUS, sp.orbitStartAngle, sp.orbitStartAngle + sp.orbitAccum, sp.orbitAccum < 0);
      ctx.stroke();
      ctx.restore();
    }

    const placed = sp.pairedContactId !== null;
    ctx.save();
    ctx.globalAlpha = shoeAlpha * (placed ? 0.4 : pulse);
    ctx.strokeStyle = placed ? "#39FF14" : "#ffffff";
    ctx.lineWidth = 4;
    if (!placed) { ctx.shadowColor = "#ffffff"; ctx.shadowBlur = 12; }
    ctx.strokeRect(tx + 5, ty + 5, GRID_CELL - 10, GRID_CELL - 10);
    ctx.restore();

    if (!placed) {
      const arrowCx = tx + GRID_CELL / 2;
      const arrowCy = ty + GRID_CELL / 2;
      const rad = (sp.targetPieceOrientation * Math.PI) / 180;
      const len = GRID_CELL * 0.28;
      const tipX = arrowCx + Math.cos(rad) * len;
      const tipY = arrowCy + Math.sin(rad) * len;
      const tailX = arrowCx - Math.cos(rad) * len;
      const tailY = arrowCy - Math.sin(rad) * len;
      const headLen = 14;
      const headAngle = 0.42;
      ctx.save();
      ctx.globalAlpha = shoeAlpha * pulse;
      ctx.strokeStyle = "#ffffff";
      ctx.fillStyle = "#ffffff";
      ctx.lineWidth = 3;
      ctx.shadowColor = "#ffffff";
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.moveTo(tailX, tailY);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(tipX, tipY);
      ctx.lineTo(tipX - headLen * Math.cos(rad - headAngle), tipY - headLen * Math.sin(rad - headAngle));
      ctx.lineTo(tipX - headLen * Math.cos(rad + headAngle), tipY - headLen * Math.sin(rad + headAngle));
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  function draw(): void {
    const ctx = canvas.getContext("2d")!;
    drawBackground();

    for (const sp of shoePrints) {
      updateOrbit(sp);
      const elapsed = gameTime - sp.startTime;
      if (!sp.fadeSoundPlayed && elapsed >= SHOE_VISIBLE_MS) {
        sp.fadeSoundPlayed = true;
        if (!sp.complete) playOnce(audioWarn);
      }
      if (!sp.exitSoundPlayed && elapsed >= SHOE_VISIBLE_MS + SHOE_FADE_MS) {
        sp.exitSoundPlayed = true;
        if (!sp.complete) playOnce(audioExit);
      }
    }
    shoePrints = shoePrints.filter(sp => gameTime - sp.startTime < SHOE_VISIBLE_MS + SHOE_FADE_MS);

    for (const sp of shoePrints) {
      const elapsed = gameTime - sp.startTime;
      const alpha = elapsed < SHOE_VISIBLE_MS
        ? 1
        : 1 - (elapsed - SHOE_VISIBLE_MS) / SHOE_FADE_MS;

      ctx.globalAlpha = alpha;
      ctx.save();
      ctx.translate(cellCX(sp.col), cellCY(sp.row));
      ctx.rotate((sp.orientation * Math.PI) / 180);
      ctx.drawImage(
        sp.white ? shoeImgWhite : shoeImg,
        -GRID_CELL / 2, -GRID_CELL / 2, GRID_CELL, GRID_CELL,
      );
      ctx.restore();
      ctx.globalAlpha = 1;

      drawGuide(ctx, sp, alpha);
    }

    ctx.globalAlpha = 1;

    // Scoreboard
    ctx.save();
    ctx.font = "bold 48px sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = "#ffffff";
    ctx.shadowColor = "#ffffff";
    ctx.shadowBlur = 16;
    ctx.fillText(`${score}`, 32, 32);
    ctx.restore();

    for (const c of contacts) {
      if (c.glyphId === 0) continue;
      ctx.beginPath();
      ctx.arc(c.x, c.y, RADIUS_PIECE, 0, Math.PI * 2);
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 3;
      ctx.stroke();
      {
        const rad = (c.orientation * Math.PI) / 180;
        ctx.beginPath();
        ctx.moveTo(c.x, c.y);
        ctx.lineTo(c.x + Math.cos(rad) * RADIUS_PIECE, c.y + Math.sin(rad) * RADIUS_PIECE);
        ctx.strokeStyle = COLOR_TICK;
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.fillStyle = COLOR_TICK;
        ctx.font = "18px ui-monospace, monospace";
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(`#${c.glyphId}`, c.x + RADIUS_PIECE + 6, c.y);
      }
    }
  }

  function loop(wallNow: number): void {
    // Advance game time by the capped wall-clock delta.
    const delta = lastFrameWallTime !== null
      ? Math.min(wallNow - lastFrameWallTime, MAX_DELTA_MS)
      : 0;
    lastFrameWallTime = wallNow;
    gameTime += delta;

    // Spawn shoe prints on a game-time interval.
    if (gameTime - lastSpawnGameTime >= SHOE_INTERVAL_MS) {
      lastSpawnGameTime = gameTime;
      spawnShoe();
    }

    draw();
    animFrameId = requestAnimationFrame(loop);
  }

  function pauseGame(): void {
    if (gamePaused) return;
    gamePaused = true;
    audioBg.pause();
    cancelAnimationFrame(animFrameId);
    // Clear lastFrameWallTime so the first frame after resume doesn't carry
    // the pause duration into the capped delta.
    lastFrameWallTime = null;
  }

  function resumeGame(): void {
    if (!gamePaused) return;
    gamePaused = false;
    audioBg.play();
    animFrameId = requestAnimationFrame(loop);
  }

  function spawnShoe(): void {
    const cols = gridColors[0]?.length ?? 0;
    const rows = gridColors.length;
    const col = 2 + Math.floor(Math.random() * (cols - 4));
    const row = 2 + Math.floor(Math.random() * (rows - 4));
    const orientations = [0, 90, 180, 270] as const;
    const orientation = orientations[Math.floor(Math.random() * 4)];
    const [dx, dy] = shoeDir(orientation);
    const targetCol = col + dx;
    const targetRow = row + dy;
    if (targetCol < 0 || targetCol >= cols || targetRow < 0 || targetRow >= rows) return;
    const targetPieceOrientation = (orientation + 90) % 360;
    shoePrints.push({
      col,
      row,
      startTime: gameTime,
      white: gridColors[row]?.[col] === "#000000",
      fadeSoundPlayed: false,
      exitSoundPlayed: false,
      orientation,
      targetCol,
      targetRow,
      targetPieceOrientation,
      pairedContactId: null,
      orbitStartAngle: null,
      orbitLastAngle: null,
      orbitAccum: 0,
      complete: false,
    });
    playOnce(audioEnter);
  }

  onMount(() => {
    NEON_COLORS = [
      cssVar("--neon-pink"),
      cssVar("--neon-purple"),
      cssVar("--neon-yellow"),
      cssVar("--neon-green"),
      cssVar("--neon-blue-dark"),
      cssVar("--neon-blue-light"),
      cssVar("--neon-orange"),
    ];
    COLOR_TICK = cssVar("--teal");

    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    generateGrid();

    shoeImg = new Image();
    shoeImg.src = "./shoe-print.png";
    shoeImgWhite = new Image();
    shoeImgWhite.src = "./shoe-print-white.png";

    audioEnter = new Audio("./enter_A_104_CT_SWINGING-LONG-LINE-2_3.wav");
    audioEnter.volume = 0.125;
    audioWarn  = new Audio("./warn_D_85_CT_D-LAZY-CHOP-CHICK_2.wav");
    audioWarn.volume = 0.5;
    audioExit    = new Audio("./exit_freesound_community-error-notification-banjo-45430.wav");
    audioSuccess = new Audio("./success_E_105_CT_CIRCLE-FILL-3_2.wav");
    audioBg = new Audio("./looperman-l-0189474-0053181-improvewitherror-banjo-c-g.wav");
    audioBg.volume = 0.125;
    audioBg.loop = true;
    audioBg.play();

    animFrameId = requestAnimationFrame(loop);

    const onVisibility = (): void => {
      if (document.hidden) pauseGame(); else resumeGame();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", pauseGame);
    window.addEventListener("focus", resumeGame);
    window.addEventListener("resize", resize);

    if (Board.isOnDevice) {
      const onInput: TouchFrameCallback = (snapshot) => { contacts = snapshot; };
      Board.input.subscribe(onInput);

      Board.pause.setContext({ gameName: "Do-si-do", offerSaveOption: false });
      Board.pause.onResult((result) => {
        if (result.action === "resume") resumeGame();
        if (result.action === "quit" || result.action === "save_and_quit") Board.application.quit();
      });

      return () => {
        document.removeEventListener("visibilitychange", onVisibility);
        window.removeEventListener("blur", pauseGame);
        window.removeEventListener("focus", resumeGame);
        window.removeEventListener("resize", resize);
        Board.input.unsubscribe(onInput);
        cancelAnimationFrame(animFrameId);
        audioBg.pause();
      };
    } else {
      const onPointerMove = (e: PointerEvent): void => {
        contacts = [{
          contactId: 1,
          x: e.clientX,
          y: e.clientY,
          orientation: 0,
          type: BoardContactType.Finger,
          phase: BoardContactPhase.Moved,
          glyphId: 0,
          isTouched: e.buttons > 0,
        } as BoardContact];
      };
      const onPointerLeave = (): void => { contacts = []; };
      window.addEventListener("pointermove", onPointerMove);
      window.addEventListener("pointerleave", onPointerLeave);

      return () => {
        document.removeEventListener("visibilitychange", onVisibility);
        window.removeEventListener("blur", pauseGame);
        window.removeEventListener("focus", resumeGame);
        window.removeEventListener("resize", resize);
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("pointerleave", onPointerLeave);
        cancelAnimationFrame(animFrameId);
        audioBg.pause();
      };
    }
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
