export interface MonteCarloSummary { simulations:number; ruinProbability:number; medianFinalR:number; percentile5FinalR:number; percentile95FinalR:number; medianMaxDrawdownR:number; worstMaxDrawdownR:number }
function quantile(sorted:number[],q:number){if(!sorted.length)return 0;const p=(sorted.length-1)*q,lo=Math.floor(p),hi=Math.ceil(p);return sorted[lo]+(sorted[hi]-sorted[lo])*(p-lo)}
function rng(seed:number){let x=seed>>>0;return()=>{x=(1664525*x+1013904223)>>>0;return x/4294967296}}
/** Resamples completed R-multiples with replacement; this is a stress test, not a forecast. */
export function runMonteCarlo(tradeReturnsR:number[],options:{simulations?:number;tradesPerRun?:number;seed?:number;ruinDrawdownR?:number}={}):MonteCarloSummary {
 const values=tradeReturnsR.filter(Number.isFinite); if(!values.length) throw new Error("At least one finite trade return is required.");
 const simulations=Math.max(100,Math.min(50000,Math.floor(options.simulations??5000)));
 const count=Math.max(1,Math.min(10000,Math.floor(options.tradesPerRun??values.length)));
 const random=rng(options.seed??20261216), finals:number[]=[],drawdowns:number[]=[];let ruined=0;
 for(let s=0;s<simulations;s++){let equity=0,peak=0,maxDd=0;for(let i=0;i<count;i++){equity+=values[Math.floor(random()*values.length)];peak=Math.max(peak,equity);maxDd=Math.max(maxDd,peak-equity)}finals.push(equity);drawdowns.push(maxDd);if(maxDd>=(options.ruinDrawdownR??10))ruined++;}
 finals.sort((a,b)=>a-b);drawdowns.sort((a,b)=>a-b);
 return {simulations,ruinProbability:ruined/simulations,medianFinalR:quantile(finals,.5),percentile5FinalR:quantile(finals,.05),percentile95FinalR:quantile(finals,.95),medianMaxDrawdownR:quantile(drawdowns,.5),worstMaxDrawdownR:drawdowns[drawdowns.length-1]};
}
