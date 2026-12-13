import { Kline, IndicatorSnapshot, BacktestTrade, BacktestResult, BacktestStats } from './types';
import {
  calculateEMA,
  calculateRSI,
  calculateMACD,
  calculateBollingerBands,
  calculateATR,
  calculateADX,
} from './indicators';
import { generateRuleBasedSignal, DEFAULT_MIN_RR_TP1, DEFAULT_MIN_RR_TP2 } from './ruleBasedSignal';

// Maksimal candle yang ditunggu sebelum sebuah "trade" simulasi dianggap EXPIRED
// (tidak sempat menyentuh TP maupun SL).
const MAX_LOOKAHEAD_BARS = 150;
const WARMUP_BARS = 50; // EMA 50 & indikator lain butuh minimal ini

// Menjalankan simulasi strategi rule-based (sama persis dengan Mode Simulasi di
// AI Signal & Analysis) terhadap data historis. Trade diproses SEKUENSIAL --
// begitu sebuah sinyal "dibuka", titik berikutnya baru dicek setelah trade itu
// closed (TP/SL/expired), supaya tidak ada posisi yang tumpang tindih.
export function runBacktest(
  klines: Kline[],
  tpChoice: 'TP1' | 'TP2',
  minRrTp1: number = DEFAULT_MIN_RR_TP1,
  minRrTp2: number = DEFAULT_MIN_RR_TP2
): BacktestResult {
  const closes = klines.map((k) => k.close);
  const highs = klines.map((k) => k.high);
  const lows = klines.map((k) => k.low);

  const ema20 = calculateEMA(closes, 20);
  const ema50 = calculateEMA(closes, 50);
  const rsi = calculateRSI(closes, 14);
  const macd = calculateMACD(closes);
  const bb = calculateBollingerBands(closes, 20, 2);
  const atr = calculateATR(highs, lows, closes, 14);
  const adx = calculateADX(highs, lows, closes, 14);

  const trades: BacktestTrade[] = [];
  let i = WARMUP_BARS;

  while (i < closes.length) {
    const snapshot: IndicatorSnapshot = {
      price: closes[i],
      ema20: ema20[i],
      ema50: ema50[i],
      rsi: rsi[i],
      macdLine: macd.macdLine[i],
      macdSignal: macd.signalLine[i],
      macdHistogram: macd.histogram[i],
      bbUpper: bb.upper[i],
      bbMiddle: bb.middle[i],
      bbLower: bb.lower[i],
      atr: atr[i],
      adx: adx[i],
    };

    const hasInvalidValue = Object.values(snapshot).some(
      (v) => typeof v === 'number' && isNaN(v)
    );
    if (hasInvalidValue) {
      i += 1;
      continue;
    }

    const signalResult = generateRuleBasedSignal(snapshot, minRrTp1, minRrTp2);

    if (signalResult.signal === 'HOLD') {
      i += 1;
      continue;
    }

    const entry = signalResult.entry;
    const sl = signalResult.sl;
    const tp = tpChoice === 'TP1' ? signalResult.tp1 : signalResult.tp2;
    const isBuy = signalResult.signal === 'BUY';

    let outcome: BacktestTrade['outcome'] = 'EXPIRED';
    let exitIndex = Math.min(i + MAX_LOOKAHEAD_BARS, closes.length - 1);

    const lookaheadLimit = Math.min(i + MAX_LOOKAHEAD_BARS, closes.length - 1);
    for (let j = i + 1; j <= lookaheadLimit; j++) {
      const high = highs[j];
      const low = lows[j];

      const hitTp = isBuy ? high >= tp : low <= tp;
      const hitSl = isBuy ? low <= sl : high >= sl;

      if (hitTp && hitSl) {
        // Ambigu dalam satu candle -- asumsi konservatif: SL tersentuh duluan.
        outcome = 'LOSS';
        exitIndex = j;
        break;
      }
      if (hitSl) {
        outcome = 'LOSS';
        exitIndex = j;
        break;
      }
      if (hitTp) {
        outcome = 'WIN';
        exitIndex = j;
        break;
      }
    }

    const slDistance = Math.abs(entry - sl);
    const tpDistance = Math.abs(tp - entry);
    const rMultiple =
      outcome === 'WIN' ? tpDistance / (slDistance || 1) : outcome === 'LOSS' ? -1 : 0;

    trades.push({
      index: i,
      openTime: klines[i].openTime,
      signal: signalResult.signal,
      entry,
      tp,
      sl,
      exitIndex,
      exitTime: klines[exitIndex]?.openTime ?? klines[klines.length - 1].openTime,
      outcome,
      rMultiple,
      barsHeld: exitIndex - i,
    });

    i = exitIndex + 1;
  }

  let cumulative = 0;
  const equityCurve = trades.map((t) => {
    cumulative += t.rMultiple;
    return cumulative;
  });

  return {
    trades,
    equityCurve,
    dataStart: klines[0]?.openTime ?? 0,
    dataEnd: klines[klines.length - 1]?.openTime ?? 0,
    candleCount: klines.length,
  };
}

export function calculateBacktestStats(trades: BacktestTrade[]): BacktestStats {
  const wins = trades.filter((t) => t.outcome === 'WIN').length;
  const losses = trades.filter((t) => t.outcome === 'LOSS').length;
  const expired = trades.filter((t) => t.outcome === 'EXPIRED').length;
  const settled = wins + losses;
  const winRate = settled > 0 ? (wins / settled) * 100 : 0;
  const totalR = trades.reduce((sum, t) => sum + t.rMultiple, 0);
  const avgR = trades.length > 0 ? totalR / trades.length : 0;

  let maxConsecutiveLosses = 0;
  let streak = 0;
  for (const t of trades) {
    if (t.outcome === 'LOSS') {
      streak += 1;
      maxConsecutiveLosses = Math.max(maxConsecutiveLosses, streak);
    } else if (t.outcome === 'WIN') {
      streak = 0;
    }
  }

  let peak = 0;
  let cumulative = 0;
  let maxDrawdownR = 0;
  for (const t of trades) {
    cumulative += t.rMultiple;
    peak = Math.max(peak, cumulative);
    maxDrawdownR = Math.min(maxDrawdownR, cumulative - peak);
  }

  return {
    totalTrades: trades.length,
    wins,
    losses,
    expired,
    winRate,
    totalR,
    avgR,
    maxConsecutiveLosses,
    maxDrawdownR,
  };
}
