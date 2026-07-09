import type { BoardContact } from "@board.fun/web-sdk";
import { GRID_CELL, RADIUS_PIECE, ORBIT_RADIUS } from "./constants.js";
import { hexToRgb } from "./colors.js";
import { cellX, cellY, cellCX, cellCY } from "./grid.js";
import type { GridState } from "./grid.js";
import type { ShoePrint } from "./types.js";

export function drawBackground(ctx: CanvasRenderingContext2D, grid: GridState): void {
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  for (let r = 0; r < grid.gridColors.length; r++) {
    for (let c = 0; c < grid.gridColors[r].length; c++) {
      const color = grid.gridColors[r][c];
      if (color === "#000000") continue;
      const x = cellX(grid, c);
      const y = cellY(grid, r);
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

export function drawShoe(
  ctx: CanvasRenderingContext2D,
  sp: ShoePrint,
  alpha: number,
  shoeImg: HTMLImageElement,
  shoeImgWhite: HTMLImageElement,
  grid: GridState,
): void {
  ctx.globalAlpha = alpha;
  ctx.save();
  ctx.translate(cellCX(grid, sp.col), cellCY(grid, sp.row));
  ctx.rotate((sp.orientation * Math.PI) / 180);
  ctx.drawImage(
    sp.white ? shoeImgWhite : shoeImg,
    -GRID_CELL / 2, -GRID_CELL / 2, GRID_CELL, GRID_CELL,
  );
  ctx.restore();
  ctx.globalAlpha = 1;
}

export function drawGuide(
  ctx: CanvasRenderingContext2D,
  sp: ShoePrint,
  shoeAlpha: number,
  gameTime: number,
  grid: GridState,
): void {
  const cx = cellCX(grid, sp.col);
  const cy = cellCY(grid, sp.row);
  const tx = cellX(grid, sp.targetCol);
  const ty = cellY(grid, sp.targetRow);
  const pulse = 0.55 + 0.45 * Math.sin(gameTime / 350);

  if (sp.complete) {
    ctx.save();
    ctx.globalAlpha = shoeAlpha * 0.6;
    ctx.strokeStyle = "#39FF14";
    ctx.lineWidth = 6;
    ctx.shadowColor = "#39FF14";
    ctx.shadowBlur = 24;
    ctx.strokeRect(cellX(grid, sp.col) + 4, cellY(grid, sp.row) + 4, GRID_CELL - 8, GRID_CELL - 8);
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
    const tipX  = arrowCx + Math.cos(rad) * len;
    const tipY  = arrowCy + Math.sin(rad) * len;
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

export function drawScore(ctx: CanvasRenderingContext2D, score: number): void {
  ctx.save();
  ctx.font = "bold 48px sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#ffffff";
  ctx.shadowColor = "#ffffff";
  ctx.shadowBlur = 16;
  ctx.fillText(`${score}`, 32, 32);
  ctx.restore();
}

export function drawPieces(
  ctx: CanvasRenderingContext2D,
  contacts: ReadonlyArray<BoardContact>,
  colorTick: string,
): void {
  for (const c of contacts) {
    if (c.glyphId === 0) continue;
    ctx.beginPath();
    ctx.arc(c.x, c.y, RADIUS_PIECE, 0, Math.PI * 2);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 3;
    ctx.stroke();
    const rad = (c.orientation * Math.PI) / 180;
    ctx.beginPath();
    ctx.moveTo(c.x, c.y);
    ctx.lineTo(c.x + Math.cos(rad) * RADIUS_PIECE, c.y + Math.sin(rad) * RADIUS_PIECE);
    ctx.strokeStyle = colorTick;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = colorTick;
    ctx.font = "18px ui-monospace, monospace";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(`#${c.glyphId}`, c.x + RADIUS_PIECE + 6, c.y);
  }
}
