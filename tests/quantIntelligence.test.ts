import assert from "node:assert/strict";
import test from "node:test";
import { replayTickSetup } from "../src/backtesting/tickReplay";
import { buildSetupFingerprint, summarizeSetupOutcomes } from "../src/intelligence/historicalPatterns";

const plan = { direction:"UP" as const, entry:100, stop:95, target:110, startEpoch:1, endEpoch:20 };
test("tick replay resolves target/stop by chronological tick order", () => {
  const result = replayTickSetup(plan,[{epoch:1,quote:102},{epoch:2,quote:99},{epoch:3,quote:103},{epoch:4,quote:111}]);
  assert.equal(result.outcome,"TP");
  assert.equal(result.entryEpoch,2);
});
test("tick replay rejects stop or target on wrong side", () => {
  assert.throws(()=>replayTickSetup({...plan,stop:105},[{epoch:1,quote:100}]),/geometry/);
});
test("tick replay marks missing entries and unresolved trades explicitly", () => {
  assert.equal(replayTickSetup(plan,[{epoch:1,quote:102}]).outcome,"NO_FILL");
  assert.equal(replayTickSetup(plan,[{epoch:1,quote:99},{epoch:2,quote:101}]).outcome,"EXPIRED");
});
test("setup fingerprint is stable and outcome summary exposes sample uncertainty", () => {
  const fp=buildSetupFingerprint({symbol:"1HZ100V",direction:"UP",htfBias:"BULLISH",regime:"NORMAL",rangePosition:"DISCOUNT",sweep:true,displacement:true,mss:true,fvg:true,orderBlock:false,ote:true,fvgAgeBars:2,entryAtrDistance:0.7});
  assert.equal(fp,buildSetupFingerprint({symbol:"1HZ100V",direction:"UP",htfBias:"BULLISH",regime:"NORMAL",rangePosition:"DISCOUNT",sweep:true,displacement:true,mss:true,fvg:true,orderBlock:false,ote:true,fvgAgeBars:2,entryAtrDistance:0.7}));
  const summary=summarizeSetupOutcomes([{outcome:"TP",rMultiple:2},{outcome:"SL",rMultiple:-1},{outcome:"NO_FILL"}]);
  assert.equal(summary.resolved,2);
  assert.equal(summary.unresolved,1);
  assert.equal(summary.confidence,"LOW");
});
