// Operator-only telemetry for ONE match. No simulation changes, participant identifiers,
// reconnect secrets, payload logs, per-client collections or external metric services.
const TARGETS = Object.freeze({ physicsHz: 60, snapshotHz: 20 });
const BINS = 50;
const MAX_DISCONNECTS = 12;
const CLOSE_REASONS=new Set(['native-heartbeat','silence','backpressure','socket-error','peer-closed','transport-lost']);
const counter = n => Number.isSafeInteger(n) && n >= 0;

function rates(raceMs, physicsTicks, snapshots) {
  return {
    raceMs, physicsTicks, snapshots,
    physicsHz: raceMs > 0 ? physicsTicks * 1000 / raceMs : null,
    snapshotHz: raceMs > 0 ? snapshots * 1000 / raceMs : null,
  };
}

export function createRaceTelemetry({ runId, now = () => performance.now(), windowMs = 5000, includeCloseReason = false } = {}) {
  if (!Number.isFinite(windowMs) || windowMs < BINS) throw new RangeError('invalid telemetry window');
  const createdAt = now();
  if (!Number.isFinite(createdAt)) throw new RangeError('invalid telemetry clock');
  const width = windowMs / BINS;
  // Boundaries are open on the left, closed on the right. A full step at 1000 ms
  // belongs to the period ending at 1000 ms, not the next sampling interval.
  const bins = Array.from({ length: BINS + 1 }, () => ({ index: null, raceMs: 0, steps: 0, shots: 0 }));
  const bin = i => {
    const b = bins[((i % bins.length) + bins.length) % bins.length];
    if (b.index !== i) { b.index = i; b.raceMs = b.steps = b.shots = 0; }
    return b;
  };
  let phase = 'LOBBY', time = createdAt, baselineSteps = null, baselineShots = null;
  let raceMs = 0, physicsTicks = 0, snapshots = 0;
  let inBytes = 0, outBytes = 0, inMessages = 0, outMessages = 0, disconnectCount = 0;
  let droppedMs = 0;
  const disconnectedAt = [];
  let lastCloseReason=null;

  // The old phase occupied (previous observation, at]. A stalled process consumes
  // real racing wall time even when the physics scheduler drops accumulated ticks.
  function advance(at) {
    if (!Number.isFinite(at) || at <= time) return;
    if (phase === 'RACING') {
      raceMs += at - time;
      const start = Math.max(time, at - windowMs);
      const first = Math.floor(start / width), last = Math.ceil(at / width) - 1;
      for (let i = first; i <= last; i++) {
        const elapsed = Math.min(at, (i + 1) * width) - Math.max(start, i * width);
        if (elapsed > 0) bin(i).raceMs += elapsed;
      }
    }
    time = at;
  }

  return {
    // Observe after each operation that can change phase/advance counters. The
    // cumulative counters are room.step calls actually completed and *broadcast
    // cycles*, not the per-peer welcome/resume snapshot or the timer's target.
    observe(nextPhase, stepsTotal, snapshotsTotal, at = now()) {
      if (!Number.isFinite(at) || at < time || !counter(stepsTotal) || !counter(snapshotsTotal)) return;
      if (baselineSteps !== null && (stepsTotal < baselineSteps || snapshotsTotal < baselineShots)) return;
      advance(at);
      if (baselineSteps !== null) {
        const steps = stepsTotal - baselineSteps, shots = snapshotsTotal - baselineShots;
        if (steps || shots) {
          const b = bin(Math.ceil(time / width) - 1);
          b.steps += steps; b.shots += shots;
          physicsTicks += steps; snapshots += shots;
        }
      }
      baselineSteps = stepsTotal; baselineShots = snapshotsTotal; phase = nextPhase;
    },

    // Count UTF-8 byte length of each actual accepted inbound / enqueued outbound
    // JSON payload (a broadcast delivered to two peers is two payloads). Caller
    // excludes the telemetry exchange itself. Not wire bytes, TLS or billing.
    traffic(direction, bytes) {
      if (!counter(bytes)) return;
      if (direction === 'in') { inMessages++; inBytes += bytes; }
      if (direction === 'out') { outMessages++; outBytes += bytes; }
    },

    // 서버가 밀려서 계산하지 않고 버린 경기 시간. 이만큼 두 사람의 경기가 느리게 흘렀다.
    drop(ms) { if (Number.isFinite(ms) && ms > 0) droppedMs += ms; },

    // Only confirmed room-seat disconnections should call this; no token/IP/URL.
    disconnect(at = now(), reason) {
      if (!Number.isFinite(at)) return;
      disconnectCount++;
      if(includeCloseReason)lastCloseReason=CLOSE_REASONS.has(reason)?reason:'transport-lost';
      if (disconnectedAt.length === MAX_DISCONNECTS) disconnectedAt.shift();
      disconnectedAt.push(at);
    },

    sample(at = now()) {
      advance(at);
      // Only use complete bins at the old edge; don't prorate counts to claim
      // fractional ticks. The actual recent span (sinceMs..observedAtMs) differs
      // from the configured width by less than one bin (100 ms by default).
      const first = Math.ceil((time - windowMs) / width), last = Math.ceil(time / width) - 1;
      let recentMs = 0, recentSteps = 0, recentShots = 0;
      for (const b of bins) {
        if (b.index !== null && b.index >= first && b.index <= last) {
          recentMs += b.raceMs; recentSteps += b.steps; recentShots += b.shots;
        }
      }
      return {
        type: 'telemetry', runId, phase, observedAtMs: time, targets: TARGETS,
        recent: { sinceMs: Math.max(createdAt, first * width), windowMs, ...rates(recentMs, recentSteps, recentShots) },
        total: { sinceMs: createdAt, ...rates(raceMs, physicsTicks, snapshots) },
        droppedMs: Math.round(droppedMs),
        traffic: { inBytes, outBytes, inMessages, outMessages },
        disconnects: { count: disconnectCount, lastAtMs: disconnectedAt.at(-1) ?? null, recentAtMs: [...disconnectedAt],
          ...(includeCloseReason?{lastCloseReason}:{}) },
      };
    },
  };
}
