<script lang="ts">
  import {
    Board,
    BoardContactPhase,
    BoardContactType,
    type BoardContact,
    type TouchFrameCallback,
  } from "@board.fun/web-sdk";

  let { contacts }: { contacts: { current: ReadonlyArray<BoardContact> } } = $props();

  $effect(() => {
    if (Board.isOnDevice) {
      const onInput: TouchFrameCallback = (snapshot) => { contacts.current = snapshot; };
      Board.input.subscribe(onInput);
      return () => Board.input.unsubscribe(onInput);
    }

    const onPointerMove = (e: PointerEvent): void => {
      contacts.current = [{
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
    const onPointerLeave = (): void => { contacts.current = []; };
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerleave", onPointerLeave);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerleave", onPointerLeave);
    };
  });
</script>
