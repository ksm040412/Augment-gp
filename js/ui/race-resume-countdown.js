// Presentation clock for 3-3c. No race tick, pose, effect or input is stored here.
export const RACE_PREP_MS = 2000;
export const RACE_GO_MS = 500; // trial display duration; a GO badge does not hold the race
const ROUNDING_MS = 1e-6;

export function createRaceResumeCountdown() {
  let lap = null, started = null, goStarted = null, label = null, remainingMs = 0;
  const interrupt = () => {
    started = goStarted = label = null;
    remainingMs = lap === null ? 0 : RACE_PREP_MS;
  };
  return {
    get holding() { return lap !== null; },
    get label() { return label; },
    start(nextLap, now) {
      if (lap !== null || ![3, 5, 7].includes(nextLap)) return false;
      lap = nextLap; started = now; goStarted = null; label = '2'; remainingMs = RACE_PREP_MS;
      return true;
    },
    interrupt,
    advance(now, available) {
      if (!available) { interrupt(); return false; }
      if (lap !== null) {
        if (started === null) started = now; // first safe, visible frame after an interruption
        remainingMs = Math.max(0, RACE_PREP_MS - Math.max(0, now - started));
        if (remainingMs > ROUNDING_MS) {
          label = remainingMs > 1000 + ROUNDING_MS ? '2' : '1';
          return false;
        }
        lap = null; started = null; remainingMs = 0; goStarted = now; label = 'GO';
        return true; // edge only: the caller can start a fresh fixed physics clock here
      }
      if (goStarted !== null && now - goStarted >= RACE_GO_MS - ROUNDING_MS) interrupt();
      return false;
    },
    snapshot() { return { holding: lap !== null, lap, label, remainingMs }; },
  };
}
