import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  SymbolOption,
  SignalHistoryEntry,
  AISignalResult,
  TradeJournalEntry,
  ResearchLogEntry,
  TradeResult,
  TradeCause,
} from '@/lib/types';
import { SUPPORTED_SYMBOLS } from '@/lib/binance';
import { DEFAULT_MIN_RR_TP1, DEFAULT_MIN_RR_TP2 } from '@/lib/ruleBasedSignal';

interface MarkHistoryOutcomeParams {
  historyId: string;
  result: TradeResult;
  pnl: number;
  cause: TradeCause;
  tp: number;
}

interface TradingState {
  activeSymbol: SymbolOption;
  timeframe: string;
  setActiveSymbol: (symbol: SymbolOption) => void;
  setTimeframe: (tf: string) => void;

  // Target Risk:Reward minimum -- dulu fixed 1.5/2.5, sekarang bisa diatur
  // sendiri oleh pengguna (dipersist supaya tidak perlu diset ulang tiap buka app).
  minRrTp1: number;
  minRrTp2: number;
  setMinRrTp1: (value: number) => void;
  setMinRrTp2: (value: number) => void;

  // Sinyal AI terakhir -- disimpan di store (bukan hanya prop lokal) supaya
  // Panduan Eksekusi, Jurnal Trade, dan Research Log bisa membaca sinyal yang
  // sama tanpa prop-drilling lintas tab. Sengaja TIDAK dipersist ke localStorage
  // karena sifatnya data live, bukan riwayat.
  latestSignal: AISignalResult | null;
  setLatestSignal: (signal: AISignalResult | null) => void;

  history: SignalHistoryEntry[];
  addHistoryEntry: (entry: SignalHistoryEntry) => void;
  clearHistory: () => void;
  markHistoryEntryOutcome: (params: MarkHistoryOutcomeParams) => void;

  tradeJournal: TradeJournalEntry[];
  addTradeJournalEntry: (entry: TradeJournalEntry) => void;
  deleteTradeJournalEntry: (id: string) => void;
  clearTradeJournal: () => void;
  replaceTradeJournal: (entries: TradeJournalEntry[]) => void;

  researchLog: ResearchLogEntry[];
  addResearchLogEntry: (entry: ResearchLogEntry) => void;
  deleteResearchLogEntry: (id: string) => void;
  clearResearchLog: () => void;
}

// `persist` middleware menyimpan state (history, tradeJournal, researchLog,
// minRrTp1/minRrTp2) ke localStorage browser secara otomatis di bawah key
// "trading-dashboard-storage".
export const useTradingStore = create<TradingState>()(
  persist(
    (set) => ({
      activeSymbol: SUPPORTED_SYMBOLS[0],
      timeframe: '15m',
      setActiveSymbol: (symbol) => set({ activeSymbol: symbol }),
      setTimeframe: (tf) => set({ timeframe: tf }),

      minRrTp1: DEFAULT_MIN_RR_TP1,
      minRrTp2: DEFAULT_MIN_RR_TP2,
      setMinRrTp1: (value) =>
        set((state) => ({
          minRrTp1: value,
          // TP2 harus tetap lebih jauh dari TP1 -- otomatis naikkan jika perlu.
          minRrTp2: state.minRrTp2 <= value ? value + 0.5 : state.minRrTp2,
        })),
      setMinRrTp2: (value) =>
        set((state) => ({
          minRrTp2: Math.max(value, state.minRrTp1 + 0.1),
        })),

      latestSignal: null,
      setLatestSignal: (signal) => set({ latestSignal: signal }),

      history: [],
      addHistoryEntry: (entry) =>
        set((state) => ({ history: [entry, ...state.history].slice(0, 50) })),
      clearHistory: () => set({ history: [] }),
      markHistoryEntryOutcome: (params) =>
        set((state) => {
          const target = state.history.find((h) => h.id === params.historyId);
          if (!target) return state;

          const journalEntry: TradeJournalEntry = {
            id: `${Date.now()}`,
            timestamp: Date.now(),
            symbol: target.symbolLabel.replace('/', ''),
            symbolLabel: target.symbolLabel,
            timeframe: target.timeframe,
            direction: target.signal === 'SELL' ? 'SELL' : 'BUY',
            entry: target.entry,
            tp: params.tp,
            sl: target.sl,
            confidence: target.confidence,
            result: params.result,
            pnl: params.pnl,
            cause: params.cause,
          };

          return {
            history: state.history.map((h) =>
              h.id === params.historyId
                ? { ...h, markedOutcome: { result: params.result, pnl: params.pnl } }
                : h
            ),
            tradeJournal: [journalEntry, ...state.tradeJournal].slice(0, 500),
          };
        }),

      tradeJournal: [],
      addTradeJournalEntry: (entry) =>
        set((state) => ({ tradeJournal: [entry, ...state.tradeJournal].slice(0, 500) })),
      deleteTradeJournalEntry: (id) =>
        set((state) => ({ tradeJournal: state.tradeJournal.filter((e) => e.id !== id) })),
      clearTradeJournal: () => set({ tradeJournal: [] }),
      replaceTradeJournal: (entries) => set({ tradeJournal: entries.slice(0, 500) }),

      researchLog: [],
      addResearchLogEntry: (entry) =>
        set((state) => ({ researchLog: [entry, ...state.researchLog].slice(0, 500) })),
      deleteResearchLogEntry: (id) =>
        set((state) => ({ researchLog: state.researchLog.filter((e) => e.id !== id) })),
      clearResearchLog: () => set({ researchLog: [] }),
    }),
    {
      name: 'trading-dashboard-storage',
      partialize: (state) => ({
        history: state.history,
        tradeJournal: state.tradeJournal,
        researchLog: state.researchLog,
        minRrTp1: state.minRrTp1,
        minRrTp2: state.minRrTp2,
      }),
    }
  )
);
