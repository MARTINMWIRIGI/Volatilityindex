import type { ChartInterval, IndicatorSnapshot, OhlcCandle } from './trading';

export type IctDecision = 'ENTER UP' | 'ENTER DOWN' | 'WAIT / NO TRADE';

export type IctConfirmationMode = 'STRICT' | 'STANDARD';

export type IctRuleStatus = 'CONFIRMED' | 'NOT CONFIRMED' | 'NOT APPLICABLE';

export type HtfBias = 'BULLISH' | 'BEARISH' | 'NEUTRAL';

export type HtfAlignmentStatus =
  | 'ALIGNED_BULLISH'
  | 'ALIGNED_BEARISH'
  | 'CONFLICTING'
  | 'NEUTRAL';

export interface IctConfig {
  confirmationMode: IctConfirmationMode;
  requireLiquiditySweep: boolean;
  requireDisplacement: boolean;
  requireMssOrChoch: boolean;
  requireFvg: boolean;
  requireRetracementIntoEntry: boolean;
  requireHtfAlignment: boolean;
  requirePremiumDiscountFilter: boolean;
  useOteConfluence: boolean;
  equalLevelToleranceAtr: number;
  sweepMinExceedAtr: number;
  displacementAtrMultiplier: number;
  minBarrierClearanceAtr: number;
  maxSetupAgeBars: number;
}

export interface IctSwing {
  epoch: number;
  index: number;
  confirmedAtIndex: number;
  price: number;
  type: 'HIGH' | 'LOW';
  label: 'HH' | 'LH' | 'HL' | 'LL' | 'SWING';
  swept: boolean;
}

export interface IctEqualLevel {
  type: 'EQH' | 'EQL';
  price: number;
  epochs: number[];
  touches: number;
  swept: boolean;
  explanation: string;
}

export interface IctLiquiditySweep {
  id: string;
  direction: 'BULLISH' | 'BEARISH'; // BULLISH = SSL swept (reclaimed up), BEARISH = BSL swept (reclaimed down)
  sweepType: 'SSL_SWEEP' | 'BSL_SWEEP';
  levelSwept: number;
  extremePrice: number;
  closePrice: number;
  epoch: number;
  barIndex: number;
  sourceLabel: string;
  explanation: string;
}

export interface IctStructureShift {
  id: string;
  kind: 'MSS' | 'CHOCH';
  direction: 'BULLISH' | 'BEARISH';
  brokenLevel: number;
  epoch: number;
  barIndex: number;
  closePrice: number;
  explanation: string;
}

export interface IctDisplacement {
  id: string;
  direction: 'BULLISH' | 'BEARISH';
  epoch: number;
  barIndex: number;
  open: number;
  close: number;
  high: number;
  low: number;
  bodySize: number;
  atrMultiple: number;
  explanation: string;
}

export type FvgMitigationStatus = 'UNMITIGATED' | 'PARTIALLY_MITIGATED' | 'FILLED';

export interface IctFairValueGap {
  id: string;
  direction: 'BULLISH' | 'BEARISH';
  low: number;
  high: number;
  midpoint: number;
  createdEpoch: number;
  createdBarIndex: number;
  status: FvgMitigationStatus;
  mitigatedPercent: number;
  explanation: string;
}

export interface IctDealingRange {
  high: number;
  low: number;
  equilibrium: number;
  premiumStart: number;
  discountEnd: number;
  oteHigh: number;
  oteLow: number;
  currentZone: 'PREMIUM' | 'DISCOUNT' | 'EQUILIBRIUM';
  currentPercent: number;
  explanation: string;
}

export interface IctReferenceLevels {
  prev1mHigh: number | null;
  prev1mLow: number | null;
  prev5mHigh: number | null;
  prev5mLow: number | null;
  prev15mHigh: number | null;
  prev15mLow: number | null;
  utcSessionHigh: number | null;
  utcSessionLow: number | null;
  utcSessionLabel: string;
}

export interface IctChartMarker {
  id: string;
  epoch: number;
  price: number;
  position: 'aboveBar' | 'belowBar' | 'inBar';
  shape: 'arrowUp' | 'arrowDown' | 'circle' | 'square';
  color: string;
  text: string;
  category: 'SWING' | 'SWEEP' | 'MSS' | 'DISPLACEMENT' | 'FVG';
  explanation: string;
}

export interface TimeframeContextSummary {
  timeframe: ChartInterval;
  bias: HtfBias;
  closedCandleCount: number;
  lastClosedDirection: 'BULLISH' | 'BEARISH' | 'DOJI' | 'UNAVAILABLE';
  structureLabel: string;
  nearestBsl: number | null;
  nearestSsl: number | null;
  activeFvgCount: number;
  summary: string;
}

export interface IctChecklistItem {
  id: string;
  label: string;
  mandatory: boolean;
  upStatus: IctRuleStatus;
  downStatus: IctRuleStatus;
  activeStatus: IctRuleStatus;
  detail: string;
}

export interface IctConfluenceFactor {
  id: string;
  label: string;
  points: number;
  maxPoints: number;
  detail: string;
}

export interface IctAnalysisSnapshot {
  analyzedAtEpoch: number;
  timeframe15m: TimeframeContextSummary;
  timeframe5m: TimeframeContextSummary;
  timeframe1m: TimeframeContextSummary;
  htfAlignment: HtfAlignmentStatus;
  htfAlignmentExplanation: string;
  swings1m: IctSwing[];
  bslLevels: number[];
  sslLevels: number[];
  equalLevels: IctEqualLevel[];
  sweeps: IctLiquiditySweep[];
  latestBullishSweep: IctLiquiditySweep | null;
  latestBearishSweep: IctLiquiditySweep | null;
  structureShifts: IctStructureShift[];
  latestBullishShift: IctStructureShift | null;
  latestBearishShift: IctStructureShift | null;
  displacements: IctDisplacement[];
  latestBullishDisplacement: IctDisplacement | null;
  latestBearishDisplacement: IctDisplacement | null;
  fvgs: IctFairValueGap[];
  activeBullishFvgs: IctFairValueGap[];
  activeBearishFvgs: IctFairValueGap[];
  dealingRange: IctDealingRange | null;
  referenceLevels: IctReferenceLevels;
  chartMarkers: IctChartMarker[];
}

export interface IctSignalEvaluation {
  decision: IctDecision;
  setupDirection: 'UP' | 'DOWN' | 'NEUTRAL';
  marketPrice: number | null;
  proposedEntryZone: { low: number; high: number; label: string } | null;
  invalidationLevel: number | null;
  liquidityTarget: number | null;
  nextOpposingLiquidity: number | null;
  sweepLevel: number | null;
  mssLevel: number | null;
  activeFvg: IctFairValueGap | null;
  htfAlignment: HtfAlignmentStatus;
  htfSummary: string;
  barrierPrice: number | null;
  barrierDistancePoints: number | null;
  barrierClearanceStatus: 'ADEQUATE' | 'INSUFFICIENT' | 'NOT_CONFIGURED';
  barrierRiskNote: string;
  signalTimestampMs: number;
  signalCandleEpoch: number | null;
  candleTimeframe: '1m';
  setupExpiryCondition: string;
  missingConditionReason: string;
  checklist: IctChecklistItem[];
  confluenceScore: number;
  confluenceFactors: IctConfluenceFactor[];
  oteConfluenceActive: boolean;
  feedHealthy: boolean;
  activeFilterOverrides: string[];
}

export type PaperTradeOutcome = 'PENDING' | 'WIN' | 'LOSS' | 'BREAKEVEN' | 'SKIPPED';

export interface IctRecordedSignal {
  id: string;
  recordedAtMs: number;
  candleEpoch: number;
  decision: IctDecision;
  setupDirection: 'UP' | 'DOWN' | 'NEUTRAL';
  marketPrice: number;
  proposedEntryZone: { low: number; high: number; label: string } | null;
  invalidationLevel: number | null;
  liquidityTarget: number | null;
  barrierPrice: number | null;
  barrierDistancePoints: number | null;
  htfAlignment: HtfAlignmentStatus;
  volatilityRegime: IndicatorSnapshot['volatilityRegime'];
  confluenceScore: number;
  missingConditionReason: string;
  checklistSnapshot: { label: string; status: IctRuleStatus }[];
  candleContext: OhlcCandle[];
  paperOutcome: PaperTradeOutcome;
  paperPnl: number | null;
  paperNotes: string;
}

export interface BacktestTradeRecord {
  id: string;
  entryCandleEpoch: number;
  decision: 'ENTER UP' | 'ENTER DOWN';
  entryPrice: number;
  invalidationLevel: number;
  liquidityTarget: number | null;
  barrierPrice: number;
  htfAlignment: HtfAlignmentStatus;
  volatilityRegime: IndicatorSnapshot['volatilityRegime'];
  confluenceScore: number;
  outcome: 'WIN' | 'LOSS';
  exitReason: 'TARGET_OR_EXPIRY_PROFIT' | 'BARRIER_TOUCHED' | 'INVALIDATED_OR_LOSS';
  simulatedPnl: number;
  barsHeld: number;
}

export interface BacktestSummary {
  totalBarsEvaluated: number;
  totalSignalsFound: number;
  enterUpCount: number;
  enterDownCount: number;
  waitCount: number;
  wins: number;
  losses: number;
  winRate: number;
  netSimulatedPnl: number;
  byDirection: {
    UP: { count: number; wins: number; winRate: number; pnl: number };
    DOWN: { count: number; wins: number; winRate: number; pnl: number };
  };
  byAlignment: Record<HtfAlignmentStatus, { count: number; wins: number; winRate: number }>;
  byVolatility: Record<string, { count: number; wins: number; winRate: number }>;
  trades: BacktestTradeRecord[];
}
