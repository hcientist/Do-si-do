import { GRID_CELL } from "./constants.js";

export interface GridState {
  gridOffsetX: number;
  gridOffsetY: number;
  gridColors: string[][];
}

export function buildGrid(width: number, height: number, neonColors: string[]): GridState {
  const cols = Math.ceil((width  * 0.75) / GRID_CELL) + 2;
  const rows = Math.ceil((height * 0.75) / GRID_CELL) + 4;
  return {
    gridOffsetX: width  - (cols - 1) * GRID_CELL,
    gridOffsetY: height - (rows - 1) * GRID_CELL,
    gridColors: Array.from({ length: rows }, (_, r) =>
      Array.from({ length: cols }, (_, c) => {
        const isEdge = r === 0 || c === 0 || r === rows - 1 || c === cols - 1;
        if (isEdge || (r + c) % 2 !== 0) return "#000000";
        return neonColors[Math.floor(Math.random() * neonColors.length)];
      })
    ),
  };
}

export function cellX(g: GridState, col: number): number {
  return g.gridOffsetX + col * GRID_CELL;
}
export function cellY(g: GridState, row: number): number {
  return g.gridOffsetY + row * GRID_CELL;
}
export function cellCX(g: GridState, col: number): number {
  return cellX(g, col) + GRID_CELL / 2;
}
export function cellCY(g: GridState, row: number): number {
  return cellY(g, row) + GRID_CELL / 2;
}
export function screenCol(g: GridState, x: number): number {
  return Math.floor((x - g.gridOffsetX) / GRID_CELL);
}
export function screenRow(g: GridState, y: number): number {
  return Math.floor((y - g.gridOffsetY) / GRID_CELL);
}
