export interface TimedSample<T> { epoch:number; value:T }
export interface WalkForwardWindow { trainStart:number; trainEnd:number; testStart:number; testEnd:number; trainCount:number; testCount:number }

/** Expanding chronological windows. Never shuffles or lets training data see the test interval. */
export function buildWalkForwardWindows<T>(samples:TimedSample<T>[], options:{initialTrainSize:number;testSize:number;stepSize?:number;maxWindows?:number}):WalkForwardWindow[] {
 const ordered=samples.filter(s=>Number.isFinite(s.epoch)).slice().sort((a,b)=>a.epoch-b.epoch);
 const initial=Math.floor(options.initialTrainSize), test=Math.floor(options.testSize), step=Math.floor(options.stepSize??test);
 if(initial<2||test<1||step<1) throw new Error("Walk-forward sizes must be positive (training >= 2).");
 const windows:WalkForwardWindow[]=[];
 for(let start=initial;start+test<=ordered.length;start+=step){
  const train=ordered.slice(0,start), holdout=ordered.slice(start,start+test);
  if(!train.length||!holdout.length) continue;
  windows.push({trainStart:train[0].epoch,trainEnd:train[train.length-1].epoch,testStart:holdout[0].epoch,testEnd:holdout[holdout.length-1].epoch,trainCount:train.length,testCount:holdout.length});
  if(options.maxWindows&&windows.length>=options.maxWindows) break;
 }
 return windows;
}

export function summarizeReturns(values:number[]) {
 const clean=values.filter(Number.isFinite); const n=clean.length;
 if(!n) return {count:0,mean:null,median:null,standardDeviation:null,positiveRate:null,profitFactor:null,net:0};
 const sorted=clean.slice().sort((a,b)=>a-b), mean=clean.reduce((a,b)=>a+b,0)/n;
 const variance=clean.reduce((s,x)=>s+(x-mean)**2,0)/Math.max(1,n-1);
 const gains=clean.filter(x=>x>0).reduce((a,b)=>a+b,0), losses=-clean.filter(x=>x<0).reduce((a,b)=>a+b,0);
 return {count:n,mean,median:n%2?sorted[(n-1)/2]:(sorted[n/2-1]+sorted[n/2])/2,standardDeviation:Math.sqrt(variance),positiveRate:clean.filter(x=>x>0).length/n,profitFactor:losses?gains/losses:gains>0?null:0,net:clean.reduce((a,b)=>a+b,0)};
}
