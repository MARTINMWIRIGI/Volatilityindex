import { useEffect, useMemo, useRef, useState } from 'react';
import { BellRing, WifiOff, X } from 'lucide-react';
import { AlertsView } from './components/AlertsView';
import { DashboardView } from './components/DashboardView';
import {
  FibonacciOteView,
  FvgView,
  IctStructureView,
  LiquidityView,
  TradingSignalsView,
} from './components/IctSectionsViews';
import { LiveChartView } from './components/LiveChartView';
import { MtfAnalysisView } from './components/MtfAnalysisView';
import { HAMBURGER_NAV_ITEMS, HamburgerDrawer } from './components/Navigation';
import { PerformanceAnalyticsView } from './components/PerformanceAnalyticsView';
import { PwaInstallView } from './components/PwaInstallView';
import { SettingsView } from './components/SettingsView';
import { TerminalHeader } from './components/TerminalHeader';
import { TradeJournalView } from './components/TradeJournalView';
import { TurboSetupView } from './components/TurboSetupView';
import { analyzeIctMarket, evaluateIctEntryDecision } from './engine/ictEngine';
import { runIctHistoricalBacktest } from './engine/ictBacktest';
import { computeIndicatorSnapshot } from './engine/indicators';
import { analyzeMultiTimeframeIct, evaluateMtfTradeDecision } from './engine/mtfEngine';
import { analyzePriceAction } from './engine/priceAction';
import { computeBarrierEvaluation, evaluateTurboSignal } from './engine/signalEngine';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import {
  AlertDeduplicator,
  dispatchSystemNotification,
  evaluateAlertTriggers,
  formatIctAlertMessage,
  playAlertChime,
  requestBrowserNotificationPermission,
  triggerDeviceVibration,
} from './services/alertManager';
import { DerivMarketFeed, type DerivFeedState } from './services/derivFeed';
import { getStoredCandles } from './services/supabaseMarketData';
import type {
  AlertConfig,
  AlertEventRecord,
  FibonacciOteSetup,
  IctConfig,
  IctRecordedSignal,
  MtfSignalEvaluation,
  PaperTradeOutcome,
} from './types/ict';
import type {
  ChartInterval,
  NavTab,
  RiskConfig,
  TickData,
  TradeJournalEntry,
  TurboConfig,
} from './types/trading';
import {
  computePerformanceStats,
  loadAlertConfig,
  loadAlertHistory,
  loadIctConfig,
  loadIctHistory,
  loadRiskConfig,
  loadTradeJournal,
  loadTurboConfig,
  saveAlertConfig,
  saveAlertHistory,
  saveIctConfig,
  saveIctHistory,
  saveRiskConfig,
  saveTradeJournal,
  saveTurboConfig,
} from './utils/storage';

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [chartInterval, setChartInterval] = useState<ChartInterval>('1m');
  const isOnline = useOnlineStatus();

  const [turboConfig, setTurboConfig] = useState<TurboConfig>(() => loadTurboConfig());
  const [riskConfig, setRiskConfig] = useState<RiskConfig>(() => loadRiskConfig());
  const [journalEntries, setJournalEntries] = useState<TradeJournalEntry[]>(() =>
    loadTradeJournal(),
  );
  const [ictConfig, setIctConfig] = useState<IctConfig>(() => loadIctConfig());
  const [recordedSignals, setRecordedSignals] = useState<IctRecordedSignal[]>(() =>
    loadIctHistory(),
  );
  const [alertConfig, setAlertConfig] = useState<AlertConfig>(() => loadAlertConfig());
  const [alertHistory, setAlertHistory] = useState<AlertEventRecord[]>(() =>
    loadAlertHistory(),
  );
  const [activePushStack, setActivePushStack] = useState<AlertEventRecord[]>([]);
  const [notifPerm, setNotifPerm] = useState<string>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
  });
  const [frozenOteAnchor, setFrozenOteAnchor] = useState<FibonacciOteSetup | null>(null);

  const feedRef = useRef<DerivMarketFeed | null>(null);
  const lastRecordedSigKeyRef = useRef<string>('');
  const alertDeduplicatorRef = useRef<AlertDeduplicator>(new AlertDeduplicator());
  const prevMtfDecisionRef = useRef<string | null>(null);
  const prevMtfSignalRef = useRef<MtfSignalEvaluation | null>(null);
  const prevHtfBiasRef = useRef<string | null>(null);

  const [feedState, setFeedState] = useState<DerivFeedState>({
    status: 'CONNECTING',
    isStale: false,
    errorMessage: null,
    instrument: null,
    candles1m: [],
    candles5m: [],
    candles15m: [],
    candlesByInterval: {
      '1m': [],
      '5m': [],
      '15m': [],
      '30m': [],
      '1h': [],
      '4h': [],
      '1d': [],
      '1w': [],
    },
    latestTick: null,
    previousTickQuote: null,
    lastTickReceivedAt: null,
  });
  const [recentTicks, setRecentTicks] = useState<TickData[]>([]);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Initialize live Deriv WebSocket feed
  useEffect(() => {
    const feed = new DerivMarketFeed();
    feedRef.current = feed;

    const unsubscribe = feed.subscribe((next) => {
      setFeedState(next);
      if (next.latestTick) {
        const tick = next.latestTick;
        setRecentTicks((prev) => {
          if (prev[0] && prev[0].epoch === tick.epoch) return prev;
          return [tick, ...prev].slice(0, 30);
        });
      }
    });

    feed.start();
    return () => {
      unsubscribe();
      feed.stop();
    };
  }, []);

  // Hydrate chart history from the persistent market archive; live feed candles take precedence.
  useEffect(() => {
    const symbol = feedState.instrument?.symbol;
    if (!symbol) return;
    let cancelled = false;
    const intervals: ChartInterval[] = ['1m','5m','15m','30m','1h','4h','1d','1w'];
    void Promise.all(intervals.map(async (interval) => {
      try {
        const rows = await getStoredCandles(symbol, interval, 500);
        return [interval, rows.map((row) => ({
          epoch: Number(row.epoch), open: Number(row.open), high: Number(row.high),
          low: Number(row.low), close: Number(row.close),
        })).filter((c) => Number.isFinite(c.epoch) && [c.open,c.high,c.low,c.close].every(Number.isFinite))] as const;
      } catch (error) {
        console.warn('Persistent candle history unavailable for', interval, error);
        return [interval, []] as const;
      }
    })).then((results) => {
      if (cancelled) return;
      setFeedState((current) => {
        if (current.instrument?.symbol !== symbol) return current;
        const next = { ...current.candlesByInterval };
        for (const [interval, archived] of results) {
          const merged = new Map<number, (typeof archived)[number]>();
          for (const candle of archived) merged.set(candle.epoch, candle);
          for (const candle of current.candlesByInterval[interval] ?? []) merged.set(candle.epoch, candle);
          next[interval] = [...merged.values()].sort((a,b) => a.epoch-b.epoch).slice(-2000);
        }
        return { ...current, candlesByInterval: next,
          candles1m: next['1m'], candles5m: next['5m'], candles15m: next['15m'] };
      });
    });
    return () => { cancelled = true; };
  }, [feedState.instrument?.symbol]);

  // Listen for Service Worker notification click messages
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const onSwMessage = (event: MessageEvent) => {
      if (event.data && event.data.type === 'OPEN_ALERTS_VIEW') {
        setActiveTab('alerts');
      }
    };
    navigator.serviceWorker.addEventListener('message', onSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', onSwMessage);
    };
  }, []);

  // 1s clock for cooldown countdown
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Persist user settings, journal, ICT config/history, Alert config/history
  useEffect(() => {
    saveTurboConfig(turboConfig);
  }, [turboConfig]);

  useEffect(() => {
    saveRiskConfig(riskConfig);
  }, [riskConfig]);

  useEffect(() => {
    saveTradeJournal(journalEntries);
  }, [journalEntries]);

  useEffect(() => {
    saveIctConfig(ictConfig);
  }, [ictConfig]);

  useEffect(() => {
    saveIctHistory(recordedSignals);
  }, [recordedSignals]);

  useEffect(() => {
    saveAlertConfig(alertConfig);
  }, [alertConfig]);

  useEffect(() => {
    saveAlertHistory(alertHistory);
  }, [alertHistory]);

  // Auto-dismiss top push notifications after 9 seconds
  useEffect(() => {
    if (activePushStack.length === 0) return;
    const t = window.setTimeout(() => {
      setActivePushStack((prev) => prev.slice(0, -1));
    }, 9000);
    return () => window.clearTimeout(t);
  }, [activePushStack]);

  // Performance statistics computed strictly from recorded journal entries
  const stats = useMemo(
    () => computePerformanceStats(journalEntries, riskConfig.startingBalance),
    [journalEntries, riskConfig.startingBalance],
  );

  // Enforce mandatory cooldown when daily loss limit is reached
  useEffect(() => {
    const dailyLimitHit = stats.todayPnl <= -Math.abs(riskConfig.dailyLossLimit);
    if (dailyLimitHit && (!riskConfig.cooldownUntilEpoch || riskConfig.cooldownUntilEpoch <= nowMs)) {
      const nextMidnight = new Date();
      nextMidnight.setHours(24, 0, 0, 0);
      const minCooldown = Date.now() + 30 * 60 * 1000;
      const until = Math.max(nextMidnight.getTime(), minCooldown);

      setRiskConfig((prev) => ({
        ...prev,
        cooldownUntilEpoch: until,
        cooldownReason: `Daily loss limit (${riskConfig.dailyLossLimit.toFixed(2)}) reached. Mandatory cooldown enforced.`,
      }));
    } else if (riskConfig.cooldownUntilEpoch && riskConfig.cooldownUntilEpoch <= nowMs) {
      setRiskConfig((prev) => ({
        ...prev,
        cooldownUntilEpoch: null,
        cooldownReason: null,
      }));
    }
  }, [stats.todayPnl, riskConfig.dailyLossLimit, riskConfig.cooldownUntilEpoch, nowMs]);

  const isCooldownActive = Boolean(
    riskConfig.cooldownUntilEpoch && riskConfig.cooldownUntilEpoch > nowMs,
  );
  const cooldownRemainingText = riskConfig.cooldownUntilEpoch
    ? formatCountdown(riskConfig.cooldownUntilEpoch - nowMs)
    : '00:00:00';

  const livePrice = feedState.latestTick?.quote ?? null;

  // Primary 1-minute technical indicators & price action analysis
  const indicators = useMemo(
    () => computeIndicatorSnapshot(feedState.candles1m),
    [feedState.candles1m],
  );

  const priceAction = useMemo(
    () =>
      analyzePriceAction(
        feedState.candles1m,
        indicators,
        livePrice,
        turboConfig.durationMinutes,
      ),
    [feedState.candles1m, indicators, livePrice, turboConfig.durationMinutes],
  );

  const signal = useMemo(
    () =>
      evaluateTurboSignal({
        connectionStatus: feedState.status,
        isStale: feedState.isStale,
        candles1m: feedState.candles1m,
        livePrice,
        indicators,
        priceAction,
        turboConfig,
      }),
    [
      feedState.status,
      feedState.isStale,
      feedState.candles1m,
      livePrice,
      indicators,
      priceAction,
      turboConfig,
    ],
  );

  // Preserved 1m ICT Analysis & Turbo Entry Decision Engine
  const ict = useMemo(
    () =>
      analyzeIctMarket({
        candles1m: feedState.candles1m,
        candles5m: feedState.candles5m,
        candles15m: feedState.candles15m,
        livePrice,
        config: ictConfig,
        hasFormingTail: true,
      }),
    [feedState.candles1m, feedState.candles5m, feedState.candles15m, livePrice, ictConfig],
  );

  const ictSignal = useMemo(
    () =>
      evaluateIctEntryDecision({
        connectionStatus: feedState.status,
        isStale: feedState.isStale,
        candles1m: feedState.candles1m,
        livePrice,
        indicators,
        ict,
        ictConfig,
        turboConfig,
        isCooldownActive,
        todayTrades: stats.todayTrades,
        maxDailyTrades: riskConfig.maxDailyTrades,
        consecutiveLosses: stats.consecutiveLosses,
        maxConsecutiveLosses: riskConfig.maxConsecutiveLosses,
        recentAdverseExcursionUp: priceAction.adverseExcursion.upDurationMax,
        recentAdverseExcursionDown: priceAction.adverseExcursion.downDurationMax,
        hasFormingTail: true,
      }),
    [
      feedState.status,
      feedState.isStale,
      feedState.candles1m,
      livePrice,
      indicators,
      ict,
      ictConfig,
      turboConfig,
      isCooldownActive,
      stats.todayTrades,
      riskConfig.maxDailyTrades,
      stats.consecutiveLosses,
      riskConfig.maxConsecutiveLosses,
      priceAction.adverseExcursion.upDurationMax,
      priceAction.adverseExcursion.downDurationMax,
    ],
  );

  // Expanded 9-Timeframe ICT + Fibonacci OTE Engine
  const mtf = useMemo(
    () =>
      analyzeMultiTimeframeIct({
        candlesByInterval: feedState.candlesByInterval,
        livePrice,
        config: ictConfig,
        hasFormingTail: true,
      }),
    [feedState.candlesByInterval, livePrice, ictConfig],
  );

  const mtfSignal = useMemo(
    () =>
      evaluateMtfTradeDecision({
        connectionStatus: feedState.status,
        isStale: feedState.isStale,
        mtf,
        livePrice,
        config: ictConfig,
        isCooldownActive,
        frozenOteAnchor,
      }),
    [
      feedState.status,
      feedState.isStale,
      mtf,
      livePrice,
      ictConfig,
      isCooldownActive,
      frozenOteAnchor,
    ],
  );

  // Freeze Fib OTE anchor during an active setup / OTE retracement, unfreeze on invalidation or HTF flip
  useEffect(() => {
    if (frozenOteAnchor) {
      const htfFlipped =
        mtf.htfBias !== 'NEUTRAL' && mtf.htfBias !== frozenOteAnchor.direction;
      const breachedInvalidation =
        livePrice !== null &&
        ((frozenOteAnchor.direction === 'BULLISH' &&
          livePrice < frozenOteAnchor.swingStartPrice) ||
          (frozenOteAnchor.direction === 'BEARISH' &&
            livePrice > frozenOteAnchor.swingStartPrice));
      if (htfFlipped || breachedInvalidation) {
        setFrozenOteAnchor(null);
      }
      return;
    }

    if (
      mtfSignal.activeFibOte &&
      (mtfSignal.decision !== 'WAIT / NO TRADE' || mtfSignal.activeFibOte.priceInOte)
    ) {
      setFrozenOteAnchor({
        ...mtfSignal.activeFibOte,
        frozen: true,
        frozenReason: 'Anchor frozen for active MTF setup until invalidated or reset.',
      });
    }
  }, [frozenOteAnchor, livePrice, mtf.htfBias, mtfSignal.activeFibOte, mtfSignal.decision]);

  // Evaluate coordinated 6-stage alerts on live updates
  useEffect(() => {
    if (feedState.status !== 'LIVE' || feedState.isStale || livePrice === null) {
      prevMtfDecisionRef.current = mtfSignal.decision;
      prevHtfBiasRef.current = mtf.htfBias;
      return;
    }

    const triggered = evaluateAlertTriggers({
      config: alertConfig,
      deduplicator: alertDeduplicatorRef.current,
      mtf,
      mtfSignal,
      prevDecision: prevMtfDecisionRef.current,
      prevSignal: prevMtfSignalRef.current,
      prevHtfBias: prevHtfBiasRef.current,
      livePrice,
    });
    prevMtfDecisionRef.current = mtfSignal.decision;
    prevHtfBiasRef.current = mtf.htfBias;
    if (mtfSignal.tradePlan) {
      prevMtfSignalRef.current = mtfSignal;
    }

    if (triggered.length > 0) {
      setAlertHistory((prev) => [...triggered, ...prev].slice(0, 150));
      setActivePushStack((prev) => [...triggered, ...prev].slice(0, 2));

      if (alertConfig.soundEnabled) playAlertChime();
      if (alertConfig.vibrationEnabled) triggerDeviceVibration();
      if (alertConfig.browserNotificationsEnabled) {
        triggered.slice(0, 2).forEach((ev) => {
          void dispatchSystemNotification(ev, alertConfig.serviceWorkerRelayEnabled);
        });
      }
    }
  }, [feedState.status, feedState.isStale, livePrice, mtf, mtfSignal, alertConfig]);

  // Compute historical strategy win rate strictly separately from Confluence Score (closed bars only)
  const closed1mCount = Math.max(0, feedState.candles1m.length - 1);
  const lastClosed1mEpoch =
    feedState.candles1m.length >= 2
      ? feedState.candles1m[feedState.candles1m.length - 2].epoch
      : 0;

  const historicalStats = useMemo(() => {
    const journalDecided = stats.wins + stats.losses;
    if (journalDecided >= 5) {
      return { winRate: stats.winRate, sampleCount: journalDecided };
    }
    if (closed1mCount < 75) {
      return { winRate: null, sampleCount: 0 };
    }
    const bt = runIctHistoricalBacktest({
      candles1m: feedState.candles1m.slice(0, -1),
      candles5m: feedState.candles5m.slice(0, -1),
      candles15m: feedState.candles15m.slice(0, -1),
      candlesByInterval: {
        '1m': feedState.candlesByInterval['1m'].slice(0, -1),
        '5m': feedState.candlesByInterval['5m'].slice(0, -1),
        '15m': feedState.candlesByInterval['15m'].slice(0, -1),
        '30m': feedState.candlesByInterval['30m'].slice(0, -1),
        '1h': feedState.candlesByInterval['1h'].slice(0, -1),
        '4h': feedState.candlesByInterval['4h'].slice(0, -1),
        '1d': feedState.candlesByInterval['1d'].slice(0, -1),
        '1w': feedState.candlesByInterval['1w'].slice(0, -1),
      },
      ictConfig,
      turboConfig,
    });
    if (bt.outOfSampleMetrics.executedTrades >= 3) {
      return {
        winRate: bt.outOfSampleMetrics.winRate,
        sampleCount: bt.outOfSampleMetrics.executedTrades,
      };
    }
    if (bt.totalSignalsFound > 0) {
      return { winRate: bt.winRate, sampleCount: bt.totalSignalsFound };
    }
    return { winRate: null, sampleCount: 0 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closed1mCount, lastClosed1mEpoch, stats.wins, stats.losses, stats.winRate, ictConfig, turboConfig]);

  // Record every meaningful ICT signal state (including WAIT transitions) with candle context
  useEffect(() => {
    if (!ictSignal.signalCandleEpoch || ictSignal.marketPrice === null) return;
    if (feedState.candles1m.length < 30) return;

    const sigKey = `${ictSignal.signalCandleEpoch}-${ictSignal.decision}-${ictSignal.setupDirection}-${ictSignal.missingConditionReason}`;
    if (lastRecordedSigKeyRef.current === sigKey) return;
    lastRecordedSigKeyRef.current = sigKey;

    const record: IctRecordedSignal = {
      id: `ict-${ictSignal.signalCandleEpoch}-${Date.now()}`,
      recordedAtMs: Date.now(),
      candleEpoch: ictSignal.signalCandleEpoch,
      decision: ictSignal.decision,
      setupDirection: ictSignal.setupDirection,
      marketPrice: ictSignal.marketPrice,
      proposedEntryZone: ictSignal.proposedEntryZone,
      invalidationLevel: ictSignal.invalidationLevel,
      liquidityTarget: ictSignal.liquidityTarget,
      barrierPrice: ictSignal.barrierPrice,
      barrierDistancePoints: ictSignal.barrierDistancePoints,
      htfAlignment: ictSignal.htfAlignment,
      volatilityRegime: indicators.volatilityRegime,
      confluenceScore: ictSignal.confluenceScore,
      missingConditionReason: ictSignal.missingConditionReason,
      checklistSnapshot: ictSignal.checklist.map((c) => ({
        label: c.label,
        status: c.activeStatus,
      })),
      candleContext: feedState.candles1m.slice(-25),
      paperOutcome: 'PENDING',
      paperPnl: null,
      paperNotes: '',
    };

    setRecordedSignals((prev) => {
      const prevTop = prev[0];
      if (
        record.decision === 'WAIT / NO TRADE' &&
        prevTop &&
        prevTop.decision === 'WAIT / NO TRADE' &&
        prevTop.missingConditionReason === record.missingConditionReason &&
        record.candleEpoch - prevTop.candleEpoch < 300
      ) {
        return prev;
      }
      return [record, ...prev].slice(0, 150);
    });
  }, [ictSignal, feedState.candles1m, indicators.volatilityRegime]);

  const handleUpdatePaperOutcome = (
    id: string,
    outcome: PaperTradeOutcome,
    paperPnl?: number | null,
    paperNotes?: string,
  ) => {
    setRecordedSignals((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              paperOutcome: outcome,
              paperPnl: paperPnl !== undefined ? paperPnl : item.paperPnl,
              paperNotes: paperNotes !== undefined ? paperNotes : item.paperNotes,
            }
          : item,
      ),
    );
  };

  const barrierEval = useMemo(
    () =>
      computeBarrierEvaluation(
        turboConfig.direction,
        livePrice,
        turboConfig,
        indicators,
        priceAction,
      ),
    [turboConfig, livePrice, indicators, priceAction],
  );

  const handleAddJournalEntry = (entry: Omit<TradeJournalEntry, 'id'>) => {
    const newEntry: TradeJournalEntry = {
      ...entry,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    };
    setJournalEntries((prev) => [newEntry, ...prev]);

    setRiskConfig((prev) => ({
      ...prev,
      currentBalance: Number(Math.max(0, prev.currentBalance + entry.pnl).toFixed(2)),
    }));
  };

  const handleDeleteJournalEntry = (id: string) => {
    const target = journalEntries.find((e) => e.id === id);
    setJournalEntries((prev) => prev.filter((e) => e.id !== id));
    if (target) {
      setRiskConfig((prev) => ({
        ...prev,
        currentBalance: Number(Math.max(0, prev.currentBalance - target.pnl).toFixed(2)),
      }));
    }
  };

  const handleEmitTestAlert = () => {
    const now = Date.now();
    const price = livePrice ?? 1800.0;
    const htfBasis = `${mtf.htfBias} (${mtf.htfAnalysis.marketPhase}) Basis`;
    const ltfTrig = `1M/5M ${mtfSignal.actionLabel} @ ${price.toFixed(2)}`;
    const testRecord: AlertEventRecord = {
      id: `test-${now}`,
      dedupKey: `test-${now}`,
      triggerType: 'ENTRY_CONFIRMED',
      stage: 'ENTRY_CONFIRMED',
      category: 'LTF_ENTRY',
      title: `STAGE D · ${mtfSignal.actionLabel} TEST ALERT`,
      htfBasisSummary: htfBasis,
      ltfTriggerSummary: ltfTrig,
      message: formatIctAlertMessage({
        stageLabel: 'ENTRY CONFIRMED (TEST)',
        bias: `${mtf.htfBias} · ${mtf.htfAnalysis.marketPhase}`,
        direction: mtfSignal.actionLabel,
        confluenceScore: mtfSignal.confluenceScore,
        htfBasisText: htfBasis,
        ltfTriggerText: ltfTrig,
        entryZoneText: mtfSignal.entryZone
          ? `${mtfSignal.entryZone.low.toFixed(2)}–${mtfSignal.entryZone.high.toFixed(2)}`
          : price.toFixed(2),
        preferredEntryText: mtfSignal.tradePlan?.preferredEntry.toFixed(2),
        stopText: mtfSignal.stopLoss !== null ? mtfSignal.stopLoss.toFixed(2) : 'N/A',
        targetText: mtfSignal.target1 !== null ? `T1 ${mtfSignal.target1.toFixed(2)}` : 'N/A',
        rrText: mtfSignal.riskRewardRatio !== null ? `1:${mtfSignal.riskRewardRatio}` : 'N/A',
        alignmentText: mtfSignal.timeframeAlignment,
        reasoningText: mtfSignal.decisionReason,
      }),
      bias: mtf.htfBias,
      direction: mtfSignal.direction,
      confluenceScore: mtfSignal.confluenceScore,
      timeframe: '1m',
      price,
      createdAtMs: now,
      acknowledged: false,
    };
    setAlertHistory((prev) => [testRecord, ...prev].slice(0, 150));
    setActivePushStack((prev) => [testRecord, ...prev].slice(0, 2));
    if (alertConfig.browserNotificationsEnabled) {
      void dispatchSystemNotification(testRecord, alertConfig.serviceWorkerRelayEnabled);
    }
  };

  const handleEnableOsPush = async () => {
    const res = await requestBrowserNotificationPermission();
    setNotifPerm(res);
    if (res === 'granted') {
      setAlertConfig((prev) => ({ ...prev, browserNotificationsEnabled: true }));
    }
  };

  const unreadAlertsCount = alertHistory.filter((a) => !a.acknowledged).length;
  const activeTabTitle =
    HAMBURGER_NAV_ITEMS.find((item) => item.id === activeTab)?.label ?? 'Dashboard';

  return (
    <div className="min-h-dvh flex flex-col bg-[#060B14] text-slate-100">
      <TerminalHeader
        status={feedState.status}
        isStale={feedState.isStale}
        isOnline={isOnline}
        instrument={feedState.instrument}
        latestTick={feedState.latestTick}
        previousTickQuote={feedState.previousTickQuote}
        unreadAlertsCount={unreadAlertsCount}
        activeTabTitle={activeTabTitle}
        onOpenMenu={() => setDrawerOpen(true)}
        onNavigate={setActiveTab}
        onReconnect={() => feedRef.current?.manualReconnect()}
      />

      <HamburgerDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        activeTab={activeTab}
        onSelect={setActiveTab}
        unreadAlertsCount={unreadAlertsCount}
      />

      {/* Offline Persistent Bar */}
      {!isOnline && (
        <div className="bg-amber-500/15 border-b border-amber-500/35 px-4 py-2 text-xs text-amber-200 flex items-center justify-center gap-2">
          <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>
            Offline mode — cached PWA terminal remains functional. Live Deriv feed will automatically reconnect when internet connectivity returns.
          </span>
        </div>
      )}

      {/* Top Push Notification Stack (HTF Setup Basis & LTF Entries) */}
      {activePushStack.length > 0 && (
        <div
          aria-live="polite"
          className="fixed top-12 inset-x-0 z-50 flex flex-col items-center gap-2 px-2.5 sm:px-4 pt-2 pointer-events-none"
        >
          {activePushStack.map((item) => {
            const isBull = item.direction === 'UP' || item.bias === 'BULLISH';
            const isBear = item.direction === 'DOWN' || item.bias === 'BEARISH';
            const accentBorder = isBull
              ? 'border-emerald-500/50'
              : isBear
                ? 'border-rose-500/50'
                : 'border-sky-500/50';
            const accentText = isBull
              ? 'text-emerald-400'
              : isBear
                ? 'text-rose-400'
                : 'text-sky-300';
            const categoryLabel = item.stage
              ? item.stage.replace(/_/g, ' ')
              : item.category === 'LTF_ENTRY'
                ? 'LTF Entry · HTF Basis'
                : item.category === 'HTF_SETUP'
                  ? 'HTF Setup Basis'
                  : 'ICT Push Alert';

            return (
              <div
                key={item.id}
                className={`pointer-events-auto max-w-lg w-full rounded-xl border ${accentBorder} bg-[#09101D]/95 backdrop-blur-md shadow-2xl px-3.5 py-2.5 text-xs space-y-1.5`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-mono text-slate-400">
                      <BellRing className={`w-3.5 h-3.5 shrink-0 ${accentText}`} />
                      <span className={`font-semibold ${accentText}`}>{categoryLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span className="uppercase">{item.timeframe}</span>
                      <span aria-hidden="true">·</span>
                      <span>Score {item.confluenceScore}/100</span>
                    </div>
                    <div className="font-semibold text-slate-100 truncate">{item.title}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setActivePushStack((prev) => prev.filter((x) => x.id !== item.id))
                    }
                    aria-label="Dismiss notification"
                    className="h-7 w-7 flex items-center justify-center rounded-md text-slate-400 hover:text-slate-100 hover:bg-slate-800 shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {(item.htfBasisSummary || item.ltfTriggerSummary) && (
                  <div className="text-[11px] font-mono text-slate-300 space-y-0.5">
                    {item.htfBasisSummary && <div>HTF Basis: {item.htfBasisSummary}</div>}
                    {item.ltfTriggerSummary && <div>LTF Entry: {item.ltfTriggerSummary}</div>}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[11px]">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab(item.category === 'LTF_ENTRY' ? 'signals' : 'mtf');
                        setActivePushStack((prev) => prev.filter((x) => x.id !== item.id));
                      }}
                      className="text-sky-300 hover:text-sky-200 font-medium"
                    >
                      Open Setup
                    </button>
                    <span className="text-slate-700" aria-hidden="true">
                      ·
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('alerts');
                        setActivePushStack((prev) => prev.filter((x) => x.id !== item.id));
                      }}
                      className="text-slate-400 hover:text-slate-200"
                    >
                      Alert Log
                    </button>
                  </div>

                  {notifPerm === 'default' && (
                    <button
                      type="button"
                      onClick={() => void handleEnableOsPush()}
                      className="text-amber-300 hover:text-amber-200 font-medium"
                    >
                      Enable OS Push
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <main className="flex-1 min-w-0 p-3 sm:p-5 pb-8 max-w-7xl mx-auto w-full">
        {activeTab === 'dashboard' && (
          <DashboardView
            status={feedState.status}
            isStale={feedState.isStale}
            isOnline={isOnline}
            errorMessage={feedState.errorMessage}
            instrument={feedState.instrument}
            latestTick={feedState.latestTick}
            previousTickQuote={feedState.previousTickQuote}
            candlesByInterval={feedState.candlesByInterval}
            chartInterval={chartInterval}
            onChartIntervalChange={setChartInterval}
            indicators={indicators}
            priceAction={priceAction}
            signal={signal}
            ict={ict}
            ictSignal={ictSignal}
            mtf={mtf}
            mtfSignal={mtfSignal}
            turboConfig={turboConfig}
            isCooldownActive={isCooldownActive}
            cooldownReason={riskConfig.cooldownReason}
            historicalWinRate={historicalStats.winRate}
            historicalSampleCount={historicalStats.sampleCount}
            onNavigate={setActiveTab}
          />
        )}

        {activeTab === 'chart' && (
          <LiveChartView
            candles1m={feedState.candles1m}
            candles5m={feedState.candles5m}
            candles15m={feedState.candles15m}
            candlesByInterval={feedState.candlesByInterval}
            chartInterval={chartInterval}
            onChartIntervalChange={setChartInterval}
            priceAction={priceAction}
            signal={signal}
            ict={ict}
            ictSignal={ictSignal}
            mtf={mtf}
            mtfSignal={mtfSignal}
            turboConfig={turboConfig}
            recentTicks={recentTicks}
          />
        )}

        {activeTab === 'mtf' && (
          <MtfAnalysisView
            mtf={mtf}
            onSelectChartInterval={(tf) => {
              setChartInterval(tf);
              setActiveTab('chart');
            }}
          />
        )}

        {activeTab === 'structure' && (
          <IctStructureView mtf={mtf} priceAction={priceAction} />
        )}

        {activeTab === 'liquidity' && (
          <LiquidityView mtf={mtf} livePrice={livePrice} />
        )}

        {activeTab === 'fvg' && <FvgView mtf={mtf} />}

        {activeTab === 'ote' && (
          <FibonacciOteView
            mtf={mtf}
            mtfSignal={mtfSignal}
            frozenOteAnchor={frozenOteAnchor}
            onUnfreezeAnchor={() => setFrozenOteAnchor(null)}
            livePrice={livePrice}
          />
        )}

        {activeTab === 'signals' && (
          <TradingSignalsView
            ict={ict}
            ictSignal={ictSignal}
            mtfSignal={mtfSignal}
            classicSignal={signal}
            indicators={indicators}
            onOpenSettings={() => setActiveTab('settings')}
            onOpenRisk={() => setActiveTab('risk')}
          />
        )}

        {activeTab === 'alerts' && (
          <AlertsView
            config={alertConfig}
            onChange={setAlertConfig}
            history={alertHistory}
            onAcknowledgeAll={() =>
              setAlertHistory((prev) => prev.map((a) => ({ ...a, acknowledged: true })))
            }
            onClearHistory={() => setAlertHistory([])}
            onEmitTestAlert={handleEmitTestAlert}
          />
        )}

        {activeTab === 'journal' && (
          <TradeJournalView
            entries={journalEntries}
            onAddEntry={handleAddJournalEntry}
            onDeleteEntry={handleDeleteJournalEntry}
            stats={stats}
            livePrice={livePrice}
            instrument={feedState.instrument}
            turboConfig={turboConfig}
            signal={signal}
            mtf={mtf}
            mtfSignal={mtfSignal}
            isCooldownActive={isCooldownActive}
          />
        )}

        {activeTab === 'risk' && (
          <TurboSetupView
            instrument={feedState.instrument}
            livePrice={livePrice}
            turboConfig={turboConfig}
            onTurboConfigChange={setTurboConfig}
            barrierEval={barrierEval}
            indicators={indicators}
            priceAction={priceAction}
            riskConfig={riskConfig}
            onRiskConfigChange={setRiskConfig}
            stats={stats}
            isCooldownActive={isCooldownActive}
            cooldownRemainingText={cooldownRemainingText}
          />
        )}

        {activeTab === 'analytics' && (
          <PerformanceAnalyticsView
            riskConfig={riskConfig}
            stats={stats}
            recordedSignals={recordedSignals}
            onUpdatePaperOutcome={handleUpdatePaperOutcome}
            onClearIctHistory={() => setRecordedSignals([])}
            candles1m={feedState.candles1m}
            candles5m={feedState.candles5m}
            candles15m={feedState.candles15m}
            candlesByInterval={feedState.candlesByInterval}
            ictConfig={ictConfig}
            turboConfig={turboConfig}
            onLogTradeClick={() => setActiveTab('journal')}
          />
        )}

        {activeTab === 'pwa' && <PwaInstallView isOnline={isOnline} />}

        {activeTab === 'settings' && (
          <SettingsView
            ictConfig={ictConfig}
            onIctConfigChange={setIctConfig}
            activeFilterOverrides={ictSignal.activeFilterOverrides}
            onOpenAlerts={() => setActiveTab('alerts')}
            onOpenRisk={() => setActiveTab('risk')}
            onOpenPwa={() => setActiveTab('pwa')}
          />
        )}
      </main>
    </div>
  );
}
