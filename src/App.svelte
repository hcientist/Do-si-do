<script lang="ts">
  import type { BoardContact } from "@board.fun/web-sdk";
  import InputManager from "./InputManager.svelte";
  import GameCanvas from "./GameCanvas.svelte";

  // Plain mutable ref — written by InputManager, read by GameCanvas in the rAF
  // loop.  Deliberately NOT $state: routing 60 fps input through Svelte's
  // reactive system re-renders App on every pointer move, which causes Svelte to
  // reconcile GameCanvas and can destroy/recreate it, removing its
  // visibilitychange listener.
  const contacts: { current: ReadonlyArray<BoardContact> } = { current: [] };
</script>

<InputManager {contacts} />
<GameCanvas {contacts} />
<span class="version">v{__APP_VERSION__}</span>

<style>
  .version {
    position: fixed;
    bottom: 8px;
    left: 12px;
    font: 12px ui-monospace, monospace;
    color: rgba(255, 255, 255, 0.35);
    pointer-events: none;
    user-select: none;
  }
</style>
