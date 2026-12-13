import { IndicatorSnapshot, BinaryPredictionResult } from './types';

// Ambang ADX yang sama dengan generateRuleBasedSignal -- di atas ini, sinyal
// mean-reversion (RSI/Bollinger Band) ditekan karena rawan melawan tren kuat
// yang justru valid.
const STRONG_TREND_ADX = 25;

// Mode Simulasi / Rule-Based Fallback untuk Binary Options.
// Berbeda dari generateRuleBasedSignal (yang punya Entry/TP/SL/R:R untuk
// Futures), Binary Options cuma butuh satu hal: arah (UP/DOWN) dalam durasi
// tetap -- tidak ada konsep Stop Loss atau Take Profit di instrumen ini.
export function generateRuleBasedBinaryPrediction(
  indicators: IndicatorSnapshot
): BinaryPredictionResult {
  const { price, ema20, ema50, rsi, macdLine, macdSignal, bbUpper, bbLower, adx } = indicators;

  const isStrongTrend = !isNaN(adx) && adx >= STRONG_TREND_ADX;

  let score = 0;
  const reasons: string[] = [];

  if (ema20 > ema50) {
    score += 1;
    reasons.push(
      `EMA 20 (${ema20.toFixed(2)}) di atas EMA 50 (${ema50.toFixed(2)}), tren jangka pendek condong naik.`
    );
  } else {
    score -= 1;
    reasons.push(
      `EMA 20 (${ema20.toFixed(2)}) di bawah EMA 50 (${ema50.toFixed(2)}), tren jangka pendek condong turun.`
    );
  }

  if (macdLine > macdSignal) {
    score += 1;
    reasons.push('MACD line di atas signal line, momentum condong naik.');
  } else {
    score -= 1;
    reasons.push('MACD line di bawah signal line, momentum condong turun.');
  }

  if (isStrongTrend) {
    reasons.push(
      `ADX ${adx.toFixed(1)} menunjukkan tren kuat -- sinyal RSI/Bollinger Band diabaikan agar tidak melawan tren.`
    );
  } else {
    if (rsi < 30) {
      score += 1;
      reasons.push(`RSI 14 di level ${rsi.toFixed(1)} (oversold), berpotensi memantul naik.`);
    } else if (rsi > 70) {
      score -= 1;
      reasons.push(`RSI 14 di level ${rsi.toFixed(1)} (overbought), berpotensi terkoreksi turun.`);
    } else {
      reasons.push(`RSI 14 di level netral (${rsi.toFixed(1)}).`);
    }

    if (price <= bbLower) {
      score += 1;
      reasons.push('Harga di/bawah Bollinger Band bawah, bias memantul naik.');
    } else if (price >= bbUpper) {
      score -= 1;
      reasons.push('Harga di/atas Bollinger Band atas, bias terkoreksi turun.');
    }
  }

  let direction: 'UP' | 'DOWN';
  if (score > 0) {
    direction = 'UP';
  } else if (score < 0) {
    direction = 'DOWN';
  } else {
    // Skor benar-benar netral -- pakai RSI relatif ke 50 sebagai tie-breaker
    direction = rsi >= 50 ? 'UP' : 'DOWN';
    reasons.push('Indikator saling berimbang; arah ditentukan dari RSI relatif ke 50 sebagai penentu.');
  }

  const confidence = Math.min(95, 50 + Math.abs(score) * 11);

  return {
    direction,
    confidence: Math.round(confidence),
    reasons: reasons.slice(0, 4),
    source: 'rule-based',
  };
}
