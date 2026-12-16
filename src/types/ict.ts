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

export type PatternConfirmationState = 'CONFIRMED' | 'PROVISIONAL' | 'DEVELOPING';
export type ZoneLifecycleState = 'ACTIVE' | 'PARTIALLY_MITIGATED' | 'MITIGATED' | 'INVALIDATED';

export type PrimaryTradeDecision = 'ENTER' | 'WAIT' | 'NO TRADE';

export type MarketPhase = 'EXPANSION' | 'RETRACEMENT' | 'CONSOLIDATION';

export type TimeframeRole =
  | 'Macro Directional Bias'
  | 'Daily Structure & Dealing Range'
  | 'Institutional Liquidity & Major POIs'
  | 'Refined Bias & Entry Zones'
  | 'Intermediate Trend Context'
  | 'Setup Refinement'
  | 'Liquidity Sweep & Displacement'
  | 'Precise Entry Trigger';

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
  assumedSpreadPoints?: number;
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

export interface IctCisd {
  id: string;
  timeframe: ChartInterval;
  direction: 'BULLISH' | 'BEARISH';
  deliveryOpenLevel: number;
  epoch: number;
  barIndex: number;
  closePrice: number;
  confirmed: PatternConfirmationState;
  status: ZoneLifecycleState;
  invalidationCondition: string;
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
  direction: 'BULLISH' | 'BEARISH';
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

export interface FvgObConfluence {
  id: string;
  timeframe: ChartInterval;
  direction: 'BULLISH' | 'BEARISH';
  low: number;
  high: number;
  midpoint: number;
  fvgId: string;
  blockId: string;
  blockKind: IctOrderBlock['kind'];
  createdEpoch: number;
  confirmed: PatternConfirmationState;
  status: ZoneLifecycleState;
  explanation: string;
}

export interface DrawOnLiquidity {
  direction: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  targetPrice: number | null;
  label: string;
  timeframe: ChartInterval;
  distancePoints: number | null;
  phase: MarketPhase;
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
  category: 'SWING' | 'SWEEP' | 'MSS' | 'CISD' | 'DISPLACEMENT' | 'FVG' | 'OB';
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
  cisds: IctCisd[];
  displacements: IctDisplacement[];
  fvgs: IctFairValueGap[];
  inverseFvgs: IctInverseFvg[];
  orderBlocks: IctOrderBlock[];
  breakerBlocks: IctOrderBlock[];
  mitigationBlocks: IctOrderBlock[];
  fvgObConfluences: FvgObConfluence[];
  fibOte: FibonacciOteSetup | null;
  chartMarkers: IctChartMarker[];
}

export interface HtfTimeframeBreakdown {
  timeframe: '1w' | '1d' | '4h' | '1h';
  role: TimeframeRole;
  bias: HtfBias;
  closedCount: number;
  structure: string;
  latestBosMss: string;
  dealingRange: IctDealingRange | null;
  premiumDiscount: 'PREMIUM' | 'DISCOUNT' | 'EQUILIBRIUM' | 'UNAVAILABLE';
  externalLiquidity: { bsl: number | null; ssl: number | null };
  internalLiquidity: string[];
  importantFvgsCount: number;
  importantObsCount: number;
  phase: MarketPhase;
  narrativeNote: string;
}

export interface HtfBiasAnalysis {
  dominantBias: HtfBias;
  marketPhase: MarketPhase;
  currentStructure: string;
  latestBosMss: IctStructureShift | null;
  latestCisd: IctCisd | null;
  externalLiquidityTargets: { label: string; price: number; side: 'BSL' | 'SSL'; timeframe: ChartInterval }[];
  internalLiquidityTargets: { label: string; price: number; side: 'BSL' | 'SSL'; timeframe: ChartInterval }[];
  premiumDiscountZone: 'PREMIUM' | 'DISCOUNT' | 'EQUILIBRIUM' | 'UNAVAILABLE';
  activeDealingRange: IctDealingRange | null;
  importantFvgs: IctFairValueGap[];
  importantOrderBlocks: IctOrderBlock[];
  fvgObConfluences: FvgObConfluence[];
  nearestDrawOnLiquidity: DrawOnLiquidity;
  timeframeBreakdowns: HtfTimeframeBreakdown[];
  narrativeExplanation: string;
  summary: string;
}

export interface MtfTimeframeRow {
  timeframe: ChartInterval;
  label: string;
  role: TimeframeRole;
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
  activeCisdCount: number;
  confluenceCount: number;
  supportsPrimaryIdea: 'SUPPORTS' | 'NEUTRAL' | 'CONFLICTS';
  supportConflictNote: string;
}

export interface MtfIctSnapshot {
  analyzedAtMs: number;
  byTimeframe: Record<ChartInterval, TimeframePatternSnapshot>;
  matrix: MtfTimeframeRow[];
  htfBias: HtfBias;
  htfBiasSummary: string;
  htfAnalysis: HtfBiasAnalysis;
  ltfEntryBias: HtfBias;
  alignmentSummary: string;
  referenceLevels: IctReferenceLevels;
  primaryFibOte: FibonacciOteSetup | null;
  allActiveFvgs: IctFairValueGap[];
  allInverseFvgs: IctInverseFvg[];
  allOrderBlocks: IctOrderBlock[];
  allConfluences: FvgObConfluence[];
  allCisds: IctCisd[];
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

export interface TopDownStepStatus {
  stepNumber: number;
  timeframe: ChartInterval;
  label: string;
  met: boolean;
  provisional: boolean;
  detail: string;
}

export interface ExactTradePlan {
  direction: 'UP' | 'DOWN';
  entryZoneMin: number;
  entryZoneMax: number;
  preferredEntry: number;
  structuralInvalidationLevel: number;
  stopLoss: number;
  target1: number;
  target2: number | null;
  target3: number | null;
  riskPoints: number;
  rewardPoints1: number;
  rewardPoints2: number | null;
  rewardPoints3: number | null;
  rrTarget1: number;
  rrTarget2: number | null;
  rrTarget3: number | null;
  rrAtZoneMin: number;
  rrAtZoneMax: number;
  entrySourceLabel: string;
  signalExpiry: string;
  expiryEpoch: number;
  invalidationConditions: string[];
}

export interface RiskCheckItem {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface RiskValidationResult {
  passed: boolean;
  checks: RiskCheckItem[];
  rejectionReasons: string[];
}

export interface ConfluenceCategoryScore {
  id: string;
  label: string;
  points: number;
  maxPoints: number;
  detail: string;
}

export interface ConfluenceScoreBreakdown {
  total: number;
  tierLabel: 'High Confluence' | 'Qualified Setup' | 'WAIT' | 'NO TRADE';
  categories: ConfluenceCategoryScore[];
}

export interface MtfSignalEvaluation {
  id: string;
  decision: IctDecision;
  primaryDecision: PrimaryTradeDecision;
  actionLabel: 'ENTER UP' | 'ENTER DOWN' | 'WAIT' | 'NO TRADE';
  direction: 'UP' | 'DOWN' | 'NEUTRAL';
  htfBias: HtfBias;
  marketPhase: MarketPhase;
  isProvisional: boolean;
  setupLabel: string;
  setupTier: ConfluenceScoreBreakdown['tierLabel'];
  entryZone: { low: number; high: number; midpoint: number; label: string } | null;
  stopLoss: number | null;
  target1: number | null;
  target2: number | null;
  target3: number | null;
  riskRewardRatio: number | null;
  tradePlan: ExactTradePlan | null;
  riskValidation: RiskValidationResult;
  confluenceScore: number;
  scoreBreakdown: ConfluenceScoreBreakdown;
  timeframeAlignment: string;
  ltfExecutionStatus: string;
  nextExpectedSetup: string;
  decisionReason: string;
  setupExplanation: string;
  invalidationConditions: string[];
  expirationCondition: string;
  checklist: MtfChecklistItem[];
  topDownSequence: TopDownStepStatus[];
  activeFibOte: FibonacciOteSetup | null;
  generatedAtMs: number;
}

export type AlertTriggerType =
  | 'HTF_ANALYSIS_COMPLETED'
  | 'APPROACHING_HTF_POI'
  | 'LTF_SETUP_DEVELOPING'
  | 'ENTRY_CONFIRMED'
  | 'ENTRY_MISSED_EXPIRED'
  | 'SETUP_INVALIDATED'
  | 'APPROACHING_LIQUIDITY'
  | 'LIQUIDITY_SWEEP'
  | 'MSS_CHOCH'
  | 'DISPLACEMENT'
  | 'FVG_DETECTED'
  | 'ENTERING_OTE'
  | 'BULLISH_SETUP_READY'
  | 'BEARISH_SETUP_READY'
  | 'ENTRY_CONFIRMATION'
  | 'TARGET_REACHED';

export type CoordinatedAlertStage =
  | 'HTF_ANALYSIS_COMPLETED'
  | 'APPROACHING_HTF_POI'
  | 'LTF_SETUP_DEVELOPING'
  | 'ENTRY_CONFIRMED'
  | 'ENTRY_MISSED_EXPIRED'
  | 'SETUP_INVALIDATED';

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
  stage?: CoordinatedAlertStage;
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
  primaryDecision?: PrimaryTradeDecision;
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

export type BacktestSetupStatus = 'WIN' | 'LOSS' | 'MISSED' | 'INVALIDATED' | 'REJECTED';

export interface BacktestTradeRecord {
  id: string;
  entryCandleEpoch: number;
  split: 'IN_SAMPLE' | 'OUT_OF_SAMPLE';
  decision: 'ENTER UP' | 'ENTER DOWN' | 'REJECTED' | 'MISSED' | 'INVALIDATED';
  setupType: string;
  timeframeCombo: string;
  entryPrice: number;
  invalidationLevel: number;
  liquidityTarget: number | null;
  barrierPrice: number;
  htfAlignment: HtfAlignmentStatus;
  volatilityRegime: IndicatorSnapshot['volatilityRegime'];
  confluenceScore: number;
  plannedRR: number | null;
  outcome: BacktestSetupStatus;
  exitReason:
    | 'TARGET_OR_EXPIRY_PROFIT'
    | 'BARRIER_TOUCHED'
    | 'INVALIDATED_OR_LOSS'
    | 'ENTRY_MISSED'
    | 'RISK_REJECTED';
  rejectionReason?: string;
  simulatedPnl: number;
  rResult: number;
  barsHeld: number;
}

export interface BacktestMetricsSlice {
  totalQualifying: number;
  executedTrades: number;
  wins: number;
  losses: number;
  missedCount: number;
  invalidatedCount: number;
  rejectedCount: number;
  winRate: number;
  avgRiskReward: number;
  expectancyR: number;
  maxDrawdownDollar: number;
  profitFactor: number;
  maxConsecutiveLosses: number;
  netSimulatedPnl: number;
}

export interface BacktestSummary {
  totalBarsEvaluated: number;
  totalSignalsFound: number;
  enterUpCount: number;
  enterDownCount: number;
  waitCount: number;
  wins: number;
  losses: number;
  missedCount: number;
  invalidatedCount: number;
  rejectedCount: number;
  winRate: number;
  avgRiskReward: number;
  expectancyR: number;
  maxDrawdownDollar: number;
  profitFactor: number;
  maxConsecutiveLosses: number;
  netSimulatedPnl: number;
  assumedSpreadPoints: number;
  inSampleMetrics: BacktestMetricsSlice;
  outOfSampleMetrics: BacktestMetricsSlice;
  byDirection: {
    UP: { count: number; wins: number; winRate: number; pnl: number };
    DOWN: { count: number; wins: number; winRate: number; pnl: number };
  };
  byAlignment: Record<HtfAlignmentStatus, { count: number; wins: number; winRate: number }>;
  byTimeframeCombo: Record<string, { count: number; wins: number; winRate: number; pnl: number }>;
  bySetupType: Record<string, { count: number; wins: number; winRate: number; pnl: number }>;
  byVolatility: Record<string, { count: number; wins: number; winRate: number }>;
  rejectionBreakdown: Record<string, number>;
  trades: BacktestTradeRecord[];
}
