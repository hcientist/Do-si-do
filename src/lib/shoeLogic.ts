import type { BoardContact } from "@board.fun/web-sdk";
import type { ShoePrint } from "./types.js";
import type { GridState } from "./grid.js";
import { cellCX, cellCY, screenCol, screenRow } from "./grid.js";
import { PAIR_DELAY_MS } from "./constants.js";

export function shoeDir(deg: number): [number, number] {
  return [
    Math.round(Math.sin((deg * Math.PI) / 180)),
    -Math.round(Math.cos((deg * Math.PI) / 180)),
  ];
}

export function spawnShoe(gameTime: number, grid: GridState, visibleMs: number): ShoePrint | null {
  const cols = grid.gridColors[0]?.length ?? 0;
  const rows = grid.gridColors.length;
  const col = 2 + Math.floor(Math.random() * (cols - 4));
  const row = 2 + Math.floor(Math.random() * (rows - 4));
  const orientations = [0, 90, 180, 270] as const;
  const orientation = orientations[Math.floor(Math.random() * 4)];
  const [dx, dy] = shoeDir(orientation);
  const targetCol = col + dx;
  const targetRow = row + dy;
  if (targetCol < 0 || targetCol >= cols || targetRow < 0 || targetRow >= rows) return null;
  return {
    col,
    row,
    startTime: gameTime,
    white: grid.gridColors[row]?.[col] === "#000000",
    fadeSoundPlayed: false,
    exitSoundPlayed: false,
    orientation,
    targetCol,
    targetRow,
    targetPieceOrientation: (orientation + 90) % 360,
    pairedContactId: null,
    orbitStartAngle: null,
    orbitLastAngle: null,
    orbitAccum: 0,
    orbitStartTime: null,
    visibleMs,
    complete: false,
    completeTime: null,
  };
}

export function updateOrbit(
  sp: ShoePrint,
  contacts: ReadonlyArray<BoardContact>,
  grid: GridState,
  gameTime: number,
  onComplete: (orbitDurationMs: number) => void,
): void {
  if (sp.complete) return;
  const cx = cellCX(grid, sp.col);
  const cy = cellCY(grid, sp.row);

  if (sp.pairedContactId === null) {
    if (gameTime < sp.startTime + PAIR_DELAY_MS) return;
    for (const c of contacts) {
      if (c.glyphId === 0) continue;
      if (screenCol(grid, c.x) !== sp.targetCol || screenRow(grid, c.y) !== sp.targetRow) continue;
      const diff = Math.abs(((c.orientation - sp.targetPieceOrientation + 540) % 360) - 180);
      if (diff > 45) continue;
      sp.pairedContactId = c.contactId;
      sp.orbitStartTime = gameTime;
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
      sp.orbitStartTime = null;
      return;
    }
    const angle = Math.atan2(c.y - cy, c.x - cx);
    let delta = angle - sp.orbitLastAngle!;
    if (delta >  Math.PI) delta -= 2 * Math.PI;
    if (delta < -Math.PI) delta += 2 * Math.PI;
    sp.orbitAccum += delta;
    sp.orbitLastAngle = angle;
    if (Math.abs(sp.orbitAccum) >= 2 * Math.PI) {
      sp.complete = true;
      onComplete(gameTime - sp.orbitStartTime!);
    }
  }
}
