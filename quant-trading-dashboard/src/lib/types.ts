export interface Kline {
  openTime: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  closeTime: number;
  isClosed: boolean;
}

export interface SymbolOption {
  label: string;
  symbol: string; // simbol Binance, mis. BTCUSDT
  baseAsset: string;
  quoteAsset: string;
}

export interface TickerData {
  symbol: string;
  lastPrice: number;
  priceChangePercent: number;
  highPrice: number;
  lowPrice: number;
  volume: number;
  quoteVolume: number;
}

export type SignalType = 'BUY' | 'SELL' | 'HOLD';

export interface AISignalResult {
  signal: SignalType;
  confidence: number;
  entry: number;
  tp1: number;
  tp2: number;
  sl: number;
  rr: number;
  reasons: string[];
  source: 'ai' | 'rule-based';
  // Faktor di luar indikator teknikal chart (sentimen, funding rate, dll) yang
  // ikut dipertimbangkan sebagai lapisan konfirmasi. Opsional karena beberapa
  // sumber bisa gagal diambil (lihat lib/marketContext.ts).
  marketContext?: MarketContextSnapshot;
}

// --- Faktor di luar chart: sentimen, funding rate, positioning, berita ---

export interface MarketContextSnapshot {
  fearGreedValue: number | null;
  fearGreedClassification: string | null;
  // Funding rate Binance Futures sebagai desimal (0.0001 = 0.01%).
  fundingRate: number | null;
  // Open Interest saat ini (dalam satuan koin, bukan USDT) -- ditampilkan
  // sebagai konteks informasional, tidak dipakai sebagai vote arah karena
  // butuh data tren historis untuk diinterpretasikan dengan benar.
  openInterest: number | null;
  // Rasio akun Long:Short global (>1 berarti lebih banyak akun long).
  longShortRatio: number | null;
  // Judul berita mentah terbaru -- TIDAK diskor dengan hitungan kata kunci
  // (gampang dikelabui judul clickbait), hanya ditampilkan apa adanya dan
  // dikirim sebagai konteks ke prompt LLM supaya dinilai dengan pemahaman
  // bahasa yang sesungguhnya. Array kosong jika CRYPTOCOMPARE_API_KEY tidak
  // diisi (fitur opsional) atau tidak ada berita relevan yang ditemukan.
  newsHeadlines: string[];
}

export interface SignalHistoryEntry extends AISignalResult {
  id: string;
  timestamp: number;
  symbolLabel: string;
  timeframe: string;
  // Diisi saat pengguna menandai hasil nyata entry ini lewat tombol "Tandai Hasil".
  // Entry lengkapnya (dengan PnL, cause, dll) tersimpan terpisah di tradeJournal;
  // field ini cuma salinan ringan untuk ditampilkan langsung di baris tabel ini.
  markedOutcome?: { result: TradeResult; pnl: number };
}

export interface IndicatorSnapshot {
  price: number;
  ema20: number;
  ema50: number;
  rsi: number;
  macdLine: number;
  macdSignal: number;
  macdHistogram: number;
  bbUpper: number;
  bbMiddle: number;
  bbLower: number;
  atr: number;
  // Kekuatan tren (bukan arah). Dipakai untuk menekan sinyal mean-reversion
  // (RSI/BB) dan faktor sentimen kontrarian saat tren sedang kuat.
  adx: number;
}

// --- Jurnal Trade (hasil nyata di Binance) ---

export type TradeResult = 'WIN' | 'LOSS';

export const TRADE_CAUSES = [
  'Kena SL Murni',
  'Tutup Manual Terlalu Cepat',
  'Salah Ketik / Slippage',
  'Lawan Tren Besar',
  'Over-size / Minimal Order Terlalu Besar',
] as const;
export type TradeCause = (typeof TRADE_CAUSES)[number];

export interface TradeJournalEntry {
  id: string;
  timestamp: number;
  symbol: string;
  symbolLabel: string;
  timeframe: string;
  direction: 'BUY' | 'SELL';
  entry: number;
  tp: number;
  sl: number;
  // Opsional: entri yang berasal dari "Tandai Hasil" di Signal History Log tidak
  // selalu melewati Position Guide, jadi leverage/ukuran posisi bisa tidak diketahui.
  leverage?: number;
  amountUsdt?: number;
  confidence: number;
  result: TradeResult;
  pnl: number;
  cause: TradeCause;
}

export interface JournalStats {
  totalTrades: number;
  wins: number;
  losses: number;
  winRate: number;
  netPnl: number;
  avgWin: number;
  avgLoss: number;
  actualRR: number;
}

export interface DiagnosisCard {
  id: string;
  severity: 'warning' | 'info' | 'danger';
  title: string;
  message: string;
}

export interface PostMortemResult {
  tips: string[];
  source: 'ai' | 'rule-based';
}

// --- Research Log (pengujian sinyal tanpa modal asli) ---

export const RESEARCH_STATUSES = [
  'TP Hit',
  'SL Hit',
  'Invalidated / Expired',
  'Open / Pantau',
] as const;
export type ResearchStatus = (typeof RESEARCH_STATUSES)[number];

export interface ResearchLogEntry {
  id: string;
  timestamp: number;
  symbol: string;
  symbolLabel: string;
  timeframe: string;
  direction: 'BUY' | 'SELL';
  entry: number;
  tp: number;
  sl: number;
  confidence: number;
  status: ResearchStatus;
  note: string;
}

// --- Backtesting (uji strategi rule-based ke data historis) ---

export type BacktestOutcome = 'WIN' | 'LOSS' | 'EXPIRED';

export interface BacktestTrade {
  index: number;
  openTime: number;
  signal: 'BUY' | 'SELL';
  entry: number;
  tp: number;
  sl: number;
  exitIndex: number;
  exitTime: number;
  outcome: BacktestOutcome;
  rMultiple: number;
  barsHeld: number;
}

export interface BacktestResult {
  trades: BacktestTrade[];
  equityCurve: number[];
  dataStart: number;
  dataEnd: number;
  candleCount: number;
}

export interface BacktestStats {
  totalTrades: number;
  wins: number;
  losses: number;
  expired: number;
  winRate: number;
  totalR: number;
  avgR: number;
  maxConsecutiveLosses: number;
  maxDrawdownR: number;
}

// --- Binary Options (prediksi naik/turun, durasi & payout tetap) ---

export type BinaryDirection = 'UP' | 'DOWN';

export interface BinaryPredictionResult {
  direction: BinaryDirection;
  confidence: number;
  reasons: string[];
  source: 'ai' | 'rule-based';
}
