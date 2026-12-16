export interface ReplayTick { epoch: number; quote: number }
export interface TickReplayPlan {
  direction: "UP" | "DOWN";
  entry: number;
  stop: number;
  target: number;
  startEpoch: number;
  endEpoch: number;
}
export interface TickReplayResult {
  outcome: "TP" | "SL" | "EXPIRED" | "NO_FILL" | "AMBIGUOUS";
  entryEpoch: number | null;
  exitEpoch: number | null;
  exitPrice: number | null;
  maePoints: number;
  mfePoints: number;
  reason: string;
}

/** Replay chronologically. If a tick crosses entry and barrier on the same observation,
 * conservatively mark ambiguous instead of assuming a favorable path. */
export function replayTickSetup(plan: TickReplayPlan, input: ReplayTick[]): TickReplayResult {
  const valid = input
    .filter(t => Number.isFinite(t.epoch) && Number.isFinite(t.quote) && t.epoch >= plan.startEpoch && t.epoch <= plan.endEpoch)
    .slice()
    .sort((a,b) => a.epoch - b.epoch);
  if (!(plan.entry > 0 && plan.stop > 0 && plan.target > 0) || plan.startEpoch >= plan.endEpoch) {
    throw new Error("Invalid replay plan");
  }
  const validGeometry = plan.direction === "UP"
    ? plan.stop < plan.entry && plan.target > plan.entry
    : plan.stop > plan.entry && plan.target < plan.entry;
  if (!validGeometry) throw new Error("Invalid directional stop/target geometry");
  let entered = false;
  let entryEpoch: number | null = null;
  let mae = 0;
  let mfe = 0;
  let previous: ReplayTick | null = null;
  for (const tick of valid) {
    if (!entered) {
      const touched = plan.direction === "UP" ? tick.quote <= plan.entry : tick.quote >= plan.entry;
      if (touched) { entered = true; entryEpoch = tick.epoch; }
      previous = tick;
      continue;
    }
    const favorable = plan.direction === "UP" ? tick.quote - plan.entry : plan.entry - tick.quote;
    const adverse = plan.direction === "UP" ? plan.entry - tick.quote : tick.quote - plan.entry;
    mfe = Math.max(mfe, favorable);
    mae = Math.max(mae, adverse);
    const hitStop = plan.direction === "UP" ? tick.quote <= plan.stop : tick.quote >= plan.stop;
    const hitTarget = plan.direction === "UP" ? tick.quote >= plan.target : tick.quote <= plan.target;
    if (hitStop && hitTarget) {
      return { outcome:"AMBIGUOUS", entryEpoch, exitEpoch:tick.epoch, exitPrice:tick.quote, maePoints:mae, mfePoints:mfe, reason:"A single observed tick satisfies both barriers; conservative ambiguity." };
    }
    if (hitStop) return { outcome:"SL", entryEpoch, exitEpoch:tick.epoch, exitPrice:tick.quote, maePoints:mae, mfePoints:mfe, reason:"Stop barrier reached first in tick sequence." };
    if (hitTarget) return { outcome:"TP", entryEpoch, exitEpoch:tick.epoch, exitPrice:tick.quote, maePoints:mae, mfePoints:mfe, reason:"Target barrier reached first in tick sequence." };
    previous = tick;
  }
  if (!entered) return { outcome:"NO_FILL", entryEpoch:null, exitEpoch:null, exitPrice:null, maePoints:0, mfePoints:0, reason:"Entry level was never reached in replay window." };
  return { outcome:"EXPIRED", entryEpoch, exitEpoch:previous?.epoch ?? null, exitPrice:previous?.quote ?? null, maePoints:mae, mfePoints:mfe, reason:"Replay window ended before stop or target." };
}
