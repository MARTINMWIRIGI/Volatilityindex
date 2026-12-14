export type ConnectionStatus = 'CONNECTING' | 'LIVE' | 'RECONNECTING' | 'DISCONNECTED';

export type ChartInterval = '1m' | '5m' | '15m' | '30m' | '1h' | '4h' | '1d' | '1w';
export type TimeframeId = '1s' | ChartInterval;

export type NavTab =
  | 'dashboard'
  | 'chart'
  | 'mtf'
  | 'structure'
  | 'liquidity'
  | 'fvg'
  | 'ote'
  | 'signals'
  | 'alerts'
  | 'journal'
  | 'risk'
  | 'analytics'
  | 'pwa'
  | 'settings';

export interface OhlcCandle {
  epoch: number; // Unix timestamp in seconds (candle start UTC)
  open: number;
  high: number;
  low: number;
  close: number;
}

export interface TickData {
  epoch: number;
  quote: number;
  ask?: number;
  bid?: number;
  id?: string;
  pipSize?: number;
  symbol: string;
  receivedAt: number; // local Date.now() ms
}

export interface InstrumentInfo {
  symbol: string;
  displayName: string;
  market: string;
  submarket: string;
  pipSize: number;
  exchangeIsOpen: boolean;
  isTradingSuspended: boolean;
}

export interface IndicatorSnapshot {
  ema9: number | null;
  ema21: number | null;
  ema50: number | null;
  ema9Slope: 'RISING' | 'FALLING' | 'FLAT';
  ema21Slope: 'RISING' | 'FALLING' | 'FLAT';
  ema50Slope: 'RISING' | 'FALLING' | 'FLAT';
  rsi14: number | null;
  rsiZone: 'OVERBOUGHT' | 'BULLISH' | 'NEUTRAL' | 'BEARISH' | 'OVERSOLD' | 'UNAVAILABLE';
  macdLine: number | null;
  macdSignal: number | null;
  macdHistogram: number | null;
  macdPrevHistogram: number | null;
  macdBias: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  atr14: number | null;
  atrBaseline50: number | null;
  atrRatio: number | null;
  volatilityRegime: 'LOW' | 'NORMAL' | 'HIGH' | 'EXTREME' | 'UNAVAILABLE';
  ema9Series: (number | null)[];
  ema21Series: (number | null)[];
  ema50Series: (number | null)[];
  rsiSeries: (number | null)[];
  macdSeries: {
    macd: (number | null)[];
    signal: (number | null)[];
    histogram: (number | null)[];
  };
  atrSeries: (number | null)[];
}

export interface SwingPoint {
  epoch: number;
  index: number;
  price: number;
  type: 'HIGH' | 'LOW';
  label?: 'HH' | 'LH' | 'HL' | 'LL';
}

export type PriceActionEventType =
  | 'BOS_BULLISH'
  | 'BOS_BEARISH'
  | 'CHOCH_BULLISH'
  | 'CHOCH_BEARISH'
  | 'LIQUIDITY_SWEEP_HIGH'
  | 'LIQUIDITY_SWEEP_LOW'
  | 'FALSE_BREAKOUT_HIGH'
  | 'FALSE_BREAKOUT_LOW'
  | 'BULLISH_REJECTION'
  | 'BEARISH_REJECTION'
  | 'BULLISH_ENGULFING'
  | 'BEARISH_ENGULFING'
  | 'BULLISH_EXHAUSTION'
  | 'BEARISH_EXHAUSTION';

export interface PriceActionEvent {
  type: PriceActionEventType;
  label: string;
  bias: 'BULLISH' | 'BEARISH' | 'CAUTION';
  epoch: number;
  price: number;
  detail: string;
}

export interface PriceActionAnalysis {
  structureTrend: 'BULLISH' | 'BEARISH' | 'SIDEWAYS';
  structureSummary: string;
  swingHighs: SwingPoint[];
  swingLows: SwingPoint[];
  recentSwingHigh: number | null;
  recentSwingLow: number | null;
  supportLevels: number[];
  resistanceLevels: number[];
  nearestSupport: number | null;
  nearestResistance: number | null;
  lastCandleDirection: 'BULLISH' | 'BEARISH' | 'DOJI' | 'UNAVAILABLE';
  activeCandleDirection: 'BULLISH' | 'BEARISH' | 'DOJI' | 'UNAVAILABLE';
  events: PriceActionEvent[];
  adverseExcursion: {
    up1mMax: number | null;
    down1mMax: number | null;
    upDurationAvg: number | null;
    upDurationMax: number | null;
    downDurationAvg: number | null;
    downDurationMax: number | null;
  };
}

export type SignalDecision = 'UP' | 'DOWN' | 'WAIT';

export interface SignalRuleCheck {
  id: string;
  label: string;
  upMet: boolean;
  downMet: boolean;
  detail: string;
}

export interface BarrierEvaluation {
  direction: 'UP' | 'DOWN';
  relevantBarrierPrice: number;
  barrierTypeLabel: string;
  distancePoints: number;
  distancePercent: number;
  isKnockedOutNow: boolean;
  atr14: number | null;
  durationEnvelopePoints: number | null;
  clearanceToAtrRatio: number | null;
  clearanceToEnvelopeRatio: number | null;
  recentAdverseExcursion: number | null;
  clearanceStatus: 'STRONG' | 'MARGINAL' | 'UNFAVOURABLE' | 'BREACHED';
}

export interface SignalEvaluation {
  decision: SignalDecision;
  setupQuality: 'HIGH ALIGNMENT' | 'MODERATE ALIGNMENT' | 'LOW / NO ALIGNMENT';
  alignedCount: number;
  totalRules: number;
  reasons: string[];
  supportingIndicators: string[];
  conflictingIndicators: string[];
  relevantLevels: {
    support: number | null;
    resistance: number | null;
    swingHigh: number | null;
    swingLow: number | null;
  };
  volatilitySummary: {
    atr14: number | null;
    regime: IndicatorSnapshot['volatilityRegime'];
    momentumState: string;
  };
  rulesChecklist: SignalRuleCheck[];
  barrierEvaluation: BarrierEvaluation;
  feedHealthy: boolean;
}

export interface TurboConfig {
  stake: number;
  payoutPerPoint: number;
  durationMinutes: number;
  direction: 'UP' | 'DOWN';
  barrierInputMode: 'distance' | 'price';
  barrierDistance: number;
  barrierPrice: number;
}

export interface RiskConfig {
  startingBalance: number;
  currentBalance: number;
  targetBalance: number;
  dailyLossLimit: number;
  maxConsecutiveLosses: number;
  maxDailyTrades: number;
  stakeSize: number;
  cooldownUntilEpoch: number | null;
  cooldownReason: string | null;
}

export type TradeOutcome = 'WIN' | 'LOSS' | 'BREAKEVEN';

export interface TradeJournalEntry {
  id: string;
  timestamp: number;
  instrument?: string;
  htfBias?: string;
  ictSetup?: string;
  entryTimeframe?: ChartInterval;
  oteEntry?: number | null;
  stopLoss?: number | null;
  targetPrice?: number | null;
  rMultiple?: number | null;
  entryPrice: number;
  direction: 'UP' | 'DOWN';
  durationMinutes: number;
  stake: number;
  barrier: number;
  payout: number;
  outcome: TradeOutcome;
  pnl: number;
  reason: string;
  notes: string;
  screenshotRef: string;
}

export interface PerformanceStats {
  totalTrades: number;
  wins: number;
  losses: number;
  breakevens: number;
  winRate: number;
  netPnl: number;
  averageWin: number;
  averageLoss: number;
  averageRMultiple: number | null;
  maxDrawdownDollar: number;
  maxDrawdownPercent: number;
  todayTrades: number;
  todayPnl: number;
  consecutiveLosses: number;
  lastOutcome: TradeOutcome | null;
  equityCurve: { index: number; timestamp: number; balance: number; label: string }[];
  byDirection: {
    UP: { count: number; wins: number; winRate: number; pnl: number };
    DOWN: { count: number; wins: number; winRate: number; pnl: number };
  };
  byTimeframe: Record<string, { count: number; wins: number; winRate: number; pnl: number }>;
  bySetupType: Record<string, { count: number; wins: number; winRate: number; pnl: number }>;
}
