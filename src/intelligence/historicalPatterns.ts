export interface SetupFingerprintInput {
  symbol: string; direction: "UP" | "DOWN";
  htfBias: string; regime: string; rangePosition: string;
  sweep: boolean; displacement: boolean; mss: boolean;
  fvg: boolean; orderBlock: boolean; ote: boolean;
  fvgAgeBars: number | null; entryAtrDistance: number | null;
}
export function buildSetupFingerprint(input: SetupFingerprintInput): string {
  const bucket = (n: number | null) => n === null || !Number.isFinite(n) ? "na" : String(Math.round(n * 2) / 2);
  return [
    input.symbol, input.direction, input.htfBias, input.regime, input.rangePosition,
    input.sweep ? "sw1" : "sw0", input.displacement ? "dp1" : "dp0",
    input.mss ? "mss1" : "mss0", input.fvg ? "fvg1" : "fvg0",
    input.orderBlock ? "ob1" : "ob0", input.ote ? "ote1" : "ote0",
    `fvgAge:${bucket(input.fvgAgeBars)}`, `entryAtr:${bucket(input.entryAtrDistance)}`,
  ].join("|");
}
export interface OutcomeSample { outcome:"TP"|"SL"|"EXPIRED"|"NO_FILL"|"AMBIGUOUS"; rMultiple?:number }
export function summarizeSetupOutcomes(samples: OutcomeSample[]) {
  const resolved = samples.filter(s => s.outcome === "TP" || s.outcome === "SL");
  const wins = resolved.filter(s => s.outcome === "TP").length;
  const n = resolved.length;
  const rate = n ? wins / n : null;
  const z = 1.96;
  const center = n && rate !== null ? (rate + z*z/(2*n))/(1+z*z/n) : null;
  const margin = n && rate !== null ? z*Math.sqrt((rate*(1-rate)+z*z/(4*n))/n)/(1+z*z/n) : null;
  const r = samples.map(s=>s.rMultiple).filter((v):v is number=>typeof v==="number"&&Number.isFinite(v));
  return {
    total:samples.length, resolved:n, wins, losses:n-wins, winRate:rate,
    winRate95: center !== null && margin !== null ? [Math.max(0,center-margin),Math.min(1,center+margin)] as [number,number] : null,
    unresolved:samples.length-n,
    averageR:r.length ? r.reduce((a,b)=>a+b,0)/r.length : null,
    confidence:n<30?"LOW":n<100?"MODERATE":"BETTER (still requires out-of-sample validation)",
  };
}
