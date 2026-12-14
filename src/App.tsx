import { useEffect, useMemo, useRef, useState } from 'react';
import { DashboardView } from './components/DashboardView';
import { GrowthTrackerView } from './components/GrowthTrackerView';
import { LiveChartView } from './components/LiveChartView';
import { MarketAnalysisView } from './components/MarketAnalysisView';
import { DesktopSidebar, MobileBottomNav } from './components/Navigation';
import { TerminalHeader } from './components/TerminalHeader';
import { TradeJournalView } from './components/TradeJournalView';
import { TurboSetupView } from './components/TurboSetupView';
import { analyzeIctMarket, evaluateIctEntryDecision } from './engine/ictEngine';
import { computeIndicatorSnapshot } from './engine/indicators';
import { analyzePriceAction } from './engine/priceAction';
import { computeBarrierEvaluation, evaluateTurboSignal } from './engine/signalEngine';
import { DerivMarketFeed, type DerivFeedState } from './services/derivFeed';
import type { IctConfig, IctRecordedSignal, PaperTradeOutcome } from './types/ict';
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
  loadIctConfig,
  loadIctHistory,
  loadRiskConfig,
  loadTradeJournal,
  loadTurboConfig,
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
  const [chartInterval, setChartInterval] = useState<ChartInterval>('1m');

  const [turboConfig, setTurboConfig] = useState<TurboConfig>(() => loadTurboConfig());
  const [riskConfig, setRiskConfig] = useState<RiskConfig>(() => loadRiskConfig());
  const [journalEntries, setJournalEntries] = useState<TradeJournalEntry[]>(() =>
    loadTradeJournal(),
  );
  const [ictConfig, setIctConfig] = useState<IctConfig>(() => loadIctConfig());
  const [recordedSignals, setRecordedSignals] = useState<IctRecordedSignal[]>(() =>
    loadIctHistory(),
  );

  const feedRef = useRef<DerivMarketFeed | null>(null);
  const lastRecordedSigKeyRef = useRef<string>('');
  const [feedState, setFeedState] = useState<DerivFeedState>({
    status: 'CONNECTING',
    isStale: false,
    errorMessage: null,
    instrument: null,
    candles1m: [],
    candles5m: [],
    candles15m: [],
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

  // 1s clock for cooldown countdown
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Persist user settings, journal, ICT config & ICT history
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

  // ICT Multi-Timeframe Analysis & Entry Decision Engine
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

  // Record every meaningful ICT signal state (including WAIT transitions) with candle context
  useEffect(() => {
    if (!ictSignal.signalCandleEpoch || ictSignal.marketPrice === null) return;
    if (feedState.candles1m.length < 30) return;

    const sigKey = `${ictSignal.signalCandleEpoch}-${ictSignal.decision}-${ictSignal.setupDirection}-${ictSignal.missingConditionReason}`;
    if (lastRecordedSigKeyRef.current === sigKey) return;

    // For WAIT, only record when a new candle closes with a changed reason or first candle
    const prevTop = recordedSignals[0];
    if (
      ictSignal.decision === 'WAIT / NO TRADE' &&
      prevTop &&
      prevTop.decision === 'WAIT / NO TRADE' &&
      prevTop.missingConditionReason === ictSignal.missingConditionReason &&
      ictSignal.signalCandleEpoch - prevTop.candleEpoch < 300
    ) {
      lastRecordedSigKeyRef.current = sigKey;
      return;
    }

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

    setRecordedSignals((prev) => [record, ...prev].slice(0, 150));
  }, [ictSignal, feedState.candles1m, indicators.volatilityRegime, recordedSignals]);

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

  return (
    <div className="min-h-dvh flex flex-col bg-[#060B14] text-slate-100">
      <TerminalHeader
        status={feedState.status}
        isStale={feedState.isStale}
        instrument={feedState.instrument}
        latestTick={feedState.latestTick}
        previousTickQuote={feedState.previousTickQuote}
        onReconnect={() => feedRef.current?.manualReconnect()}
      />

      <div className="flex-1 flex min-h-0">
        <DesktopSidebar activeTab={activeTab} onSelect={setActiveTab} />

        <main className="flex-1 min-w-0 p-3 sm:p-5 pb-20 md:pb-6 max-w-7xl mx-auto w-full">
          {activeTab === 'dashboard' && (
            <DashboardView
              status={feedState.status}
              isStale={feedState.isStale}
              errorMessage={feedState.errorMessage}
              instrument={feedState.instrument}
              latestTick={feedState.latestTick}
              previousTickQuote={feedState.previousTickQuote}
              candles1m={feedState.candles1m}
              candles5m={feedState.candles5m}
              candles15m={feedState.candles15m}
              chartInterval={chartInterval}
              onChartIntervalChange={setChartInterval}
              indicators={indicators}
              priceAction={priceAction}
              signal={signal}
              ict={ict}
              ictSignal={ictSignal}
              turboConfig={turboConfig}
              isCooldownActive={isCooldownActive}
              cooldownReason={riskConfig.cooldownReason}
              onOpenTurboSetup={() => setActiveTab('turbo')}
              onLogTradeFromSignal={() => setActiveTab('journal')}
              onOpenAnalysis={() => setActiveTab('analysis')}
            />
          )}

          {activeTab === 'chart' && (
            <LiveChartView
              candles1m={feedState.candles1m}
              candles5m={feedState.candles5m}
              candles15m={feedState.candles15m}
              chartInterval={chartInterval}
              onChartIntervalChange={setChartInterval}
              priceAction={priceAction}
              signal={signal}
              ict={ict}
              ictSignal={ictSignal}
              turboConfig={turboConfig}
              recentTicks={recentTicks}
            />
          )}

          {activeTab === 'analysis' && (
            <MarketAnalysisView
              livePrice={livePrice}
              indicators={indicators}
              priceAction={priceAction}
              signal={signal}
              ict={ict}
              ictSignal={ictSignal}
              ictConfig={ictConfig}
              onIctConfigChange={setIctConfig}
              recordedSignals={recordedSignals}
              onUpdatePaperOutcome={handleUpdatePaperOutcome}
              onClearIctHistory={() => setRecordedSignals([])}
              candles1m={feedState.candles1m}
              candles5m={feedState.candles5m}
              candles15m={feedState.candles15m}
              turboConfig={turboConfig}
            />
          )}

          {activeTab === 'turbo' && (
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

          {activeTab === 'journal' && (
            <TradeJournalView
              entries={journalEntries}
              onAddEntry={handleAddJournalEntry}
              onDeleteEntry={handleDeleteJournalEntry}
              stats={stats}
              livePrice={livePrice}
              turboConfig={turboConfig}
              signal={signal}
              isCooldownActive={isCooldownActive}
            />
          )}

          {activeTab === 'growth' && (
            <GrowthTrackerView
              riskConfig={riskConfig}
              stats={stats}
              onLogTradeClick={() => setActiveTab('journal')}
            />
          )}
        </main>
      </div>

      <MobileBottomNav activeTab={activeTab} onSelect={setActiveTab} />
    </div>
  );
}
