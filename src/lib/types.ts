export interface ShoePrint {
  col: number;
  row: number;
  startTime: number;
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
  orbitStartTime: number | null;
  visibleMs: number;
  complete: boolean;
  completeTime: number | null;
}
