import assert from "node:assert/strict";
import test from "node:test";
import {buildWalkForwardWindows, summarizeReturns} from "../src/backtesting/walkForward";
import {runMonteCarlo} from "../src/backtesting/monteCarlo";

test("walk-forward windows remain strictly chronological",()=>{const rows=Array.from({length:20},(_,i)=>({epoch:i+1,value:i}));const w=buildWalkForwardWindows(rows,{initialTrainSize:10,testSize:5});assert.equal(w.length,2);assert.ok(w.every(x=>x.trainEnd<x.testStart));});
test("walk-forward rejects invalid split sizes",()=>assert.throws(()=>buildWalkForwardWindows([],{initialTrainSize:1,testSize:0})));
test("return summary handles zero-loss and negative sequences",()=>{assert.equal(summarizeReturns([1,2]).profitFactor,null);assert.equal(summarizeReturns([-1,-2]).net,-3)});
test("Monte Carlo is deterministic and bounded",()=>{const a=runMonteCarlo([2,-1,1],{simulations:500,tradesPerRun:20,seed:7});const b=runMonteCarlo([2,-1,1],{simulations:500,tradesPerRun:20,seed:7});assert.deepEqual(a,b);assert.ok(a.ruinProbability>=0&&a.ruinProbability<=1)});
