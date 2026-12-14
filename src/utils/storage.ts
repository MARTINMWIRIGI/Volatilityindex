import { DEFAULT_ICT_CONFIG } from '../engine/ictEngine';
import { DEFAULT_ALERT_CONFIG } from '../services/alertManager';
import type { AlertConfig, AlertEventRecord, IctConfig, IctRecordedSignal } from '../types/ict';
import type { PerformanceStats, RiskConfig, TradeJournalEntry, TurboConfig } from '../types/trading';

const TURBO_CONFIG_KEY = 'v100_turbo_config_v1';
const RISK_CONFIG_KEY = 'v100_risk_config_v1';
const JOURNAL_KEY = 'v100_trade_journal_v1';
const ICT_CONFIG_KEY = 'v100_ict_config_v1';
const ICT_HISTORY_KEY = 'v100_ict_history_v1';
const ALERT_CONFIG_KEY = 'v100_alert_config_v1';
const ALERT_HISTORY_KEY = 'v100_alert_history_v1';

export const DEFAULT_TURBO_CONFIG: TurboConfig = {
  stake: 0.5,
  payoutPerPoint: 0.07,
  durationMinutes: 5,
  direction: 'UP',
  barrierInputMode: 'distance',
  barrierDistance: 12.0,
  barrierPrice: 0,
};

export const DEFAULT_RISK_CONFIG: RiskConfig = {
  startingBalance: 25.0,
  currentBalance: 25.0,
  targetBalance: 500.0,
  dailyLossLimit: 2.5,
  maxConsecutiveLosses: 3,
  maxDailyTrades: 10,
  stakeSize: 0.5,
  cooldownUntilEpoch: null,
  cooldownReason: null,
};

export function loadTurboConfig(): TurboConfig {
  try {
    const raw = localStorage.getItem(TURBO_CONFIG_KEY);
    if (!raw) return DEFAULT_TURBO_CONFIG;
    return { ...DEFAULT_TURBO_CONFIG, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_TURBO_CONFIG;
  }
}

export function saveTurboConfig(config: TurboConfig): void {
  try {
    localStorage.setItem(TURBO_CONFIG_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadRiskConfig(): RiskConfig {
  try {
    const raw = localStorage.getItem(RISK_CONFIG_KEY);
    if (!raw) return DEFAULT_RISK_CONFIG;
    return { ...DEFAULT_RISK_CONFIG, ...JSON.parse(raw), targetBalance: 500.0 };
  } catch {
    return DEFAULT_RISK_CONFIG;
  }
}

export function saveRiskConfig(config: RiskConfig): void {
  try {
    localStorage.setItem(RISK_CONFIG_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadTradeJournal(): TradeJournalEntry[] {
  try {
    const raw = localStorage.getItem(JOURNAL_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveTradeJournal(entries: TradeJournalEntry[]): void {
  try {
    localStorage.setItem(JOURNAL_KEY, JSON.stringify(entries));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadIctConfig(): IctConfig {
  try {
    const raw = localStorage.getItem(ICT_CONFIG_KEY);
    if (!raw) return DEFAULT_ICT_CONFIG;
    return { ...DEFAULT_ICT_CONFIG, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_ICT_CONFIG;
  }
}

export function saveIctConfig(config: IctConfig): void {
  try {
    localStorage.setItem(ICT_CONFIG_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadIctHistory(): IctRecordedSignal[] {
  try {
    const raw = localStorage.getItem(ICT_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveIctHistory(records: IctRecordedSignal[]): void {
  try {
    localStorage.setItem(ICT_HISTORY_KEY, JSON.stringify(records.slice(0, 150)));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadAlertConfig(): AlertConfig {
  try {
    const raw = localStorage.getItem(ALERT_CONFIG_KEY);
    if (!raw) return DEFAULT_ALERT_CONFIG;
    const parsed = JSON.parse(raw) as Partial<AlertConfig>;
    return {
      ...DEFAULT_ALERT_CONFIG,
      ...parsed,
      triggers: { ...DEFAULT_ALERT_CONFIG.triggers, ...(parsed.triggers ?? {}) },
    };
  } catch {
    return DEFAULT_ALERT_CONFIG;
  }
}

export function saveAlertConfig(config: AlertConfig): void {
  try {
    localStorage.setItem(ALERT_CONFIG_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadAlertHistory(): AlertEventRecord[] {
  try {
    const raw = localStorage.getItem(ALERT_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveAlertHistory(records: AlertEventRecord[]): void {
  try {
    localStorage.setItem(ALERT_HISTORY_KEY, JSON.stringify(records.slice(0, 150)));
  } catch {
    // Ignore storage quota errors
  }
}

export function computePerformanceStats(
  entries: TradeJournalEntry[],
  startingBalance: number,
): PerformanceStats {
  const chronological = [...entries].sort((a, b) => a.timestamp - b.timestamp);

  let wins = 0;
  let losses = 0;
  let breakevens = 0;
  let winSum = 0;
  let lossSum = 0;
  let netPnl = 0;
  let rSum = 0;
  let rCount = 0;

  let runningBalance = startingBalance;
  let peakBalance = startingBalance;
  let maxDrawdownDollar = 0;
  let maxDrawdownPercent = 0;

  const equityCurve: PerformanceStats['equityCurve'] = [
    {
      index: 0,
      timestamp: chronological[0]?.timestamp ?? Date.now(),
      balance: startingBalance,
      label: 'Start',
    },
  ];

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const todayStartMs = todayStart.getTime();

  let todayTrades = 0;
  let todayPnl = 0;

  const byDirection = {
    UP: { count: 0, wins: 0, winRate: 0, pnl: 0 },
    DOWN: { count: 0, wins: 0, winRate: 0, pnl: 0 },
  };
  const byTimeframe: Record<string, { count: number; wins: number; winRate: number; pnl: number }> = {};
  const bySetupType: Record<string, { count: number; wins: number; winRate: number; pnl: number }> = {};

  chronological.forEach((entry, idx) => {
    netPnl += entry.pnl;
    runningBalance += entry.pnl;

    if (entry.outcome === 'WIN') {
      wins += 1;
      winSum += entry.pnl;
    } else if (entry.outcome === 'LOSS') {
      losses += 1;
      lossSum += Math.abs(entry.pnl);
    } else {
      breakevens += 1;
    }

    if (typeof entry.rMultiple === 'number' && Number.isFinite(entry.rMultiple)) {
      rSum += entry.rMultiple;
      rCount += 1;
    }

    const dirSlot = byDirection[entry.direction];
    dirSlot.count += 1;
    dirSlot.pnl = Number((dirSlot.pnl + entry.pnl).toFixed(2));
    if (entry.outcome === 'WIN') dirSlot.wins += 1;

    const tfKey = entry.entryTimeframe || `${entry.durationMinutes}m`;
    if (!byTimeframe[tfKey]) byTimeframe[tfKey] = { count: 0, wins: 0, winRate: 0, pnl: 0 };
    byTimeframe[tfKey].count += 1;
    byTimeframe[tfKey].pnl = Number((byTimeframe[tfKey].pnl + entry.pnl).toFixed(2));
    if (entry.outcome === 'WIN') byTimeframe[tfKey].wins += 1;

    const setupKey = entry.ictSetup?.trim() || 'Manual / Turbo';
    if (!bySetupType[setupKey]) bySetupType[setupKey] = { count: 0, wins: 0, winRate: 0, pnl: 0 };
    bySetupType[setupKey].count += 1;
    bySetupType[setupKey].pnl = Number((bySetupType[setupKey].pnl + entry.pnl).toFixed(2));
    if (entry.outcome === 'WIN') bySetupType[setupKey].wins += 1;

    if (entry.timestamp >= todayStartMs) {
      todayTrades += 1;
      todayPnl += entry.pnl;
    }

    if (runningBalance > peakBalance) {
      peakBalance = runningBalance;
    }
    const ddDollar = peakBalance - runningBalance;
    const ddPct = peakBalance > 0 ? (ddDollar / peakBalance) * 100 : 0;
    if (ddDollar > maxDrawdownDollar) maxDrawdownDollar = ddDollar;
    if (ddPct > maxDrawdownPercent) maxDrawdownPercent = ddPct;

    equityCurve.push({
      index: idx + 1,
      timestamp: entry.timestamp,
      balance: Number(runningBalance.toFixed(2)),
      label: `#${idx + 1}`,
    });
  });

  byDirection.UP.winRate =
    byDirection.UP.count > 0 ? (byDirection.UP.wins / byDirection.UP.count) * 100 : 0;
  byDirection.DOWN.winRate =
    byDirection.DOWN.count > 0 ? (byDirection.DOWN.wins / byDirection.DOWN.count) * 100 : 0;

  Object.values(byTimeframe).forEach((s) => {
    s.winRate = s.count > 0 ? (s.wins / s.count) * 100 : 0;
  });
  Object.values(bySetupType).forEach((s) => {
    s.winRate = s.count > 0 ? (s.wins / s.count) * 100 : 0;
  });

  let consecutiveLosses = 0;
  for (let i = chronological.length - 1; i >= 0; i--) {
    if (chronological[i].outcome === 'LOSS') {
      consecutiveLosses += 1;
    } else {
      break;
    }
  }

  const decidedTrades = wins + losses;
  const winRate = decidedTrades > 0 ? (wins / decidedTrades) * 100 : 0;
  const averageWin = wins > 0 ? winSum / wins : 0;
  const averageLoss = losses > 0 ? lossSum / losses : 0;
  const averageRMultiple = rCount > 0 ? Number((rSum / rCount).toFixed(2)) : null;
  const lastOutcome = chronological.length > 0 ? chronological[chronological.length - 1].outcome : null;

  return {
    totalTrades: chronological.length,
    wins,
    losses,
    breakevens,
    winRate,
    netPnl,
    averageWin,
    averageLoss,
    averageRMultiple,
    maxDrawdownDollar,
    maxDrawdownPercent,
    todayTrades,
    todayPnl,
    consecutiveLosses,
    lastOutcome,
    equityCurve,
    byDirection,
    byTimeframe,
    bySetupType,
  };
}
