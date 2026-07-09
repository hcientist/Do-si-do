export interface Level {
  song: string;
  duration?: number; // ms; if absent, the song plays once and its length is the level duration
  targetCount: number;
  spawnIntervalMs: number;
  targetVisibleMs: number;
  score: (orbitDurationMs: number, printAgeMs: number, level: Level) => number;
}

export const LEVELS: Level[] = [
  {
    song: "./looperman-l-0189474-0053181-improvewitherror-banjo-c-g.wav",
    targetCount: 10,
    spawnIntervalMs: 10000,
    targetVisibleMs: 5000,
    score: (ms, _age, level) => {
      console.log(`time taken: age at completion: ${_age}ms, orbit duration: ${ms}ms, score: ${Math.floor(level.targetVisibleMs / 1000) - Math.floor(_age / 1000)}`);
      return Math.floor(level.targetVisibleMs / 1000) - Math.floor(_age / 1000)
    },
  },
];
