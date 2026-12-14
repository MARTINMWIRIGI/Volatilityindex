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

export type PatternConfirmationState = 'CONFIRMED' | 'DEVELOPING';
export type ZoneLifecycleState = 'ACTIVE' | 'PARTIALLY_MITIGATED' | 'MITIGATED' | 'INVALIDATED';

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
  requireOteZoneForMtf: boolean;
  minRiskRewardRatio: number;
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
  timeframe?: ChartInterval;
  confirmationState?: PatternConfirmationState;
}

export interface IctEqualLevel {
  type: 'EQH' | 'EQL';
  price: number;
  epochs: number[];
  touches: number;
  swept: boolean;
  timeframe?: ChartInterval;
  explanation: string;
}

export interface IctLiquiditySweep {
  id: string;
  direction: 'BULLISH' | 'BEARISH';
  sweepType: 'SSL_SWEEP' | 'BSL_SWEEP';
  levelSwept: number;
  extremePrice: number;
  closePrice: number;
  epoch: number;
  barIndex: number;
  timeframe?: ChartInterval;
  confirmed?: PatternConfirmationState;
  invalidationCondition?: string;
  sourceLabel: string;
  explanation: string;
}

export interface IctStructureShift {
  id: string;
  kind: 'BOS' | 'MSS' | 'CHOCH';
  direction: 'BULLISH' | 'BEARISH';
  brokenLevel: number;
  epoch: number;
  barIndex: number;
  closePrice: number;
  timeframe?: ChartInterval;
  confirmed?: PatternConfirmationState;
  invalidationCondition?: string;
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
  timeframe?: ChartInterval;
  confirmed?: PatternConfirmationState;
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
  timeframe?: ChartInterval;
  confirmed?: PatternConfirmationState;
  invalidationCondition?: string;
  explanation: string;
}

export interface IctInverseFvg {
  id: string;
  timeframe: ChartInterval;
  originalDirection: 'BULLISH' | 'BEARISH';
  direction: 'BULLISH' | 'BEARISH'; // Resulting inverted polarity
  low: number;
  high: number;
  midpoint: number;
  createdEpoch: number;
  invertedEpoch: number;
  status: ZoneLifecycleState;
  confirmed: PatternConfirmationState;
  invalidationCondition: string;
  explanation: string;
}

export interface IctOrderBlock {
  id: string;
  timeframe: ChartInterval;
  kind: 'ORDER_BLOCK' | 'BREAKER_BLOCK' | 'MITIGATION_BLOCK';
  direction: 'BULLISH' | 'BEARISH';
  low: number;
  high: number;
  midpoint: number;
  createdEpoch: number;
  createdBarIndex: number;
  confirmed: PatternConfirmationState;
  status: ZoneLifecycleState;
  invalidationCondition: string;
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
  prev1hHigh?: number | null;
  prev1hLow?: number | null;
  prev4hHigh?: number | null;
  prev4hLow?: number | null;
  pdh?: number | null;
  pdl?: number | null;
  pwh?: number | null;
  pwl?: number | null;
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
  category: 'SWING' | 'SWEEP' | 'MSS' | 'DISPLACEMENT' | 'FVG' | 'OB';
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

export interface FibonacciLevel {
  ratio: 0 | 0.5 | 0.62 | 0.705 | 0.79 | 1;
  label: '0%' | '50%' | '62%' | '70.5%' | '79%' | '100%';
  price: number;
}

export interface FibonacciOteSetup {
  id: string;
  timeframe: ChartInterval;
  direction: 'BULLISH' | 'BEARISH';
  swingStartEpoch: number;
  swingEndEpoch: number;
  swingStartPrice: number;
  swingEndPrice: number;
  impulseAtrMultiple: number;
  oteLow: number;
  oteHigh: number;
  oteMidpoint705: number;
  equilibrium50: number;
  levels: FibonacciLevel[];
  priceInOte: boolean;
  priceInDiscountOrPremium: boolean;
  frozen: boolean;
  frozenReason: string;
  explanation: string;
}

export interface TimeframePatternSnapshot {
  timeframe: ChartInterval;
  totalCandles: number;
  closedCount: number;
  bias: HtfBias;
  trendStructure: string;
  atr14: number;
  dealingRange: IctDealingRange | null;
  swings: IctSwing[];
  equalLevels: IctEqualLevel[];
  bslLevels: number[];
  sslLevels: number[];
  sweeps: IctLiquiditySweep[];
  structureShifts: IctStructureShift[];
  displacements: IctDisplacement[];
  fvgs: IctFairValueGap[];
  inverseFvgs: IctInverseFvg[];
  orderBlocks: IctOrderBlock[];
  breakerBlocks: IctOrderBlock[];
  mitigationBlocks: IctOrderBlock[];
  fibOte: FibonacciOteSetup | null;
  chartMarkers: IctChartMarker[];
}

export interface MtfTimeframeRow {
  timeframe: ChartInterval;
  label: string;
  candleCount: number;
  closedCount: number;
  bias: HtfBias;
  trendStructure: string;
  dealingZone: 'PREMIUM' | 'DISCOUNT' | 'EQUILIBRIUM' | 'UNAVAILABLE';
  nearestBsl: number | null;
  nearestSsl: number | null;
  activeFvgCount: number;
  activeObCount: number;
  activeIfvgCount: number;
  supportsPrimaryIdea: 'SUPPORTS' | 'NEUTRAL' | 'CONFLICTS';
  supportConflictNote: string;
}

export interface MtfIctSnapshot {
  analyzedAtMs: number;
  byTimeframe: Record<ChartInterval, TimeframePatternSnapshot>;
  matrix: MtfTimeframeRow[];
  htfBias: HtfBias;
  htfBiasSummary: string;
  ltfEntryBias: HtfBias;
  alignmentSummary: string;
  referenceLevels: IctReferenceLevels;
  primaryFibOte: FibonacciOteSetup | null;
  allActiveFvgs: IctFairValueGap[];
  allInverseFvgs: IctInverseFvg[];
  allOrderBlocks: IctOrderBlock[];
  allSweeps: IctLiquiditySweep[];
  allStructureShifts: IctStructureShift[];
}

export interface MtfChecklistItem {
  id: string;
  label: string;
  mandatory: boolean;
  met: boolean;
  detail: string;
}

export interface MtfSignalEvaluation {
  id: string;
  decision: IctDecision;
  direction: 'UP' | 'DOWN' | 'NEUTRAL';
  htfBias: HtfBias;
  setupLabel: string;
  entryZone: { low: number; high: number; midpoint: number; label: string } | null;
  stopLoss: number | null;
  target1: number | null;
  target2: number | null;
  riskRewardRatio: number | null;
  confluenceScore: number;
  timeframeAlignment: string;
  setupExplanation: string;
  invalidationConditions: string[];
  expirationCondition: string;
  checklist: MtfChecklistItem[];
  activeFibOte: FibonacciOteSetup | null;
  generatedAtMs: number;
}

export type AlertTriggerType =
  | 'APPROACHING_LIQUIDITY'
  | 'LIQUIDITY_SWEEP'
  | 'MSS_CHOCH'
  | 'DISPLACEMENT'
  | 'FVG_DETECTED'
  | 'ENTERING_OTE'
  | 'BULLISH_SETUP_READY'
  | 'BEARISH_SETUP_READY'
  | 'ENTRY_CONFIRMATION'
  | 'SETUP_INVALIDATED'
  | 'TARGET_REACHED';

export interface AlertConfig {
  enabled: boolean;
  browserNotificationsEnabled: boolean;
  serviceWorkerRelayEnabled: boolean;
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  cooldownSeconds: number;
  approachingLiquidityAtr: number;
  triggers: Record<AlertTriggerType, boolean>;
}

export interface AlertEventRecord {
  id: string;
  dedupKey: string;
  triggerType: AlertTriggerType;
  category?: 'LTF_ENTRY' | 'HTF_SETUP' | 'ICT_EVENT';
  title: string;
  message: string;
  htfBasisSummary?: string;
  ltfTriggerSummary?: string;
  bias: HtfBias;
  direction: 'UP' | 'DOWN' | 'NEUTRAL';
  confluenceScore: number;
  timeframe: ChartInterval;
  price: number;
  createdAtMs: number;
  acknowledged: boolean;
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
