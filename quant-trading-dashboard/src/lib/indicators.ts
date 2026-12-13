// Kumpulan fungsi kalkulasi indikator teknikal murni (tanpa dependensi eksternal).
// Semua fungsi menerima array angka yang terurut dari data paling lama -> paling baru,
// dan mengembalikan array dengan panjang yang sama (nilai yang belum bisa dihitung diisi NaN).

export function calculateSMA(values: number[], period: number): number[] {
  const result: number[] = [];
  for (let i = 0; i < values.length; i++) {
    if (i < period - 1) {
      result.push(NaN);
      continue;
    }
    let sum = 0;
    for (let j = i - period + 1; j <= i; j++) {
      sum += values[j];
    }
    result.push(sum / period);
  }
  return result;
}

export function calculateEMA(values: number[], period: number): number[] {
  const result: number[] = [];
  const k = 2 / (period + 1);
  let emaPrev: number | null = null;

  for (let i = 0; i < values.length; i++) {
    if (i < period - 1) {
      result.push(NaN);
      continue;
    }
    if (emaPrev === null) {
      // Seed EMA pertama dengan SMA dari `period` nilai awal
      let sum = 0;
      for (let j = i - period + 1; j <= i; j++) sum += values[j];
      emaPrev = sum / period;
      result.push(emaPrev);
      continue;
    }
    emaPrev = values[i] * k + emaPrev * (1 - k);
    result.push(emaPrev);
  }
  return result;
}

export function calculateRSI(closes: number[], period = 14): number[] {
  const result: number[] = new Array(closes.length).fill(NaN);
  if (closes.length <= period) return result;

  let gainSum = 0;
  let lossSum = 0;

  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gainSum += diff;
    else lossSum -= diff;
  }

  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  result[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    result[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }

  return result;
}

export interface MACDResult {
  macdLine: number[];
  signalLine: number[];
  histogram: number[];
}

export function calculateMACD(
  closes: number[],
  fastPeriod = 12,
  slowPeriod = 26,
  signalPeriod = 9
): MACDResult {
  const emaFast = calculateEMA(closes, fastPeriod);
  const emaSlow = calculateEMA(closes, slowPeriod);

  const macdLine = closes.map((_, i) => {
    if (isNaN(emaFast[i]) || isNaN(emaSlow[i])) return NaN;
    return emaFast[i] - emaSlow[i];
  });

  // Signal line = EMA dari macdLine, dihitung hanya dari bagian yang valid (non-NaN)
  const validMacd = macdLine.filter((v) => !isNaN(v));
  const signalValid = calculateEMA(validMacd, signalPeriod);
  const signalLine: number[] = new Array(macdLine.length).fill(NaN);
  const offset = macdLine.length - validMacd.length;
  for (let i = 0; i < signalValid.length; i++) {
    signalLine[offset + i] = signalValid[i];
  }

  const histogram = macdLine.map((v, i) =>
    isNaN(v) || isNaN(signalLine[i]) ? NaN : v - signalLine[i]
  );

  return { macdLine, signalLine, histogram };
}

export interface BollingerBandsResult {
  upper: number[];
  middle: number[];
  lower: number[];
}

export function calculateBollingerBands(
  closes: number[],
  period = 20,
  stdDevMultiplier = 2
): BollingerBandsResult {
  const middle = calculateSMA(closes, period);
  const upper: number[] = [];
  const lower: number[] = [];

  for (let i = 0; i < closes.length; i++) {
    if (i < period - 1) {
      upper.push(NaN);
      lower.push(NaN);
      continue;
    }
    let sumSq = 0;
    for (let j = i - period + 1; j <= i; j++) {
      sumSq += Math.pow(closes[j] - middle[i], 2);
    }
    const stdDev = Math.sqrt(sumSq / period);
    upper.push(middle[i] + stdDevMultiplier * stdDev);
    lower.push(middle[i] - stdDevMultiplier * stdDev);
  }

  return { upper, middle, lower };
}

// ADX (Average Directional Index) -- mengukur KEKUATAN tren, bukan arahnya.
// ADX tinggi (umumnya >25) berarti pasar sedang trending kuat; ADX rendah
// berarti pasar sideways/choppy. Dipakai di generateRuleBasedSignal untuk
// menekan sinyal mean-reversion (RSI/Bollinger Band) saat tren sedang kuat --
// supaya "overbought di uptrend kuat" tidak salah dibaca sebagai sinyal jual.
export function calculateADX(
  highs: number[],
  lows: number[],
  closes: number[],
  period = 14
): number[] {
  const n = closes.length;
  const result: number[] = new Array(n).fill(NaN);
  if (n < period * 2) return result;

  const plusDM: number[] = new Array(n).fill(0);
  const minusDM: number[] = new Array(n).fill(0);
  const tr: number[] = new Array(n).fill(0);

  for (let i = 1; i < n; i++) {
    const upMove = highs[i] - highs[i - 1];
    const downMove = lows[i - 1] - lows[i];
    plusDM[i] = upMove > downMove && upMove > 0 ? upMove : 0;
    minusDM[i] = downMove > upMove && downMove > 0 ? downMove : 0;

    const highLow = highs[i] - lows[i];
    const highPrevClose = Math.abs(highs[i] - closes[i - 1]);
    const lowPrevClose = Math.abs(lows[i] - closes[i - 1]);
    tr[i] = Math.max(highLow, highPrevClose, lowPrevClose);
  }

  let smoothedTR = 0;
  let smoothedPlusDM = 0;
  let smoothedMinusDM = 0;
  for (let i = 1; i <= period; i++) {
    smoothedTR += tr[i];
    smoothedPlusDM += plusDM[i];
    smoothedMinusDM += minusDM[i];
  }

  function computeDX(sTR: number, sPlus: number, sMinus: number): number {
    if (sTR === 0) return 0;
    const plusDI = (100 * sPlus) / sTR;
    const minusDI = (100 * sMinus) / sTR;
    const sum = plusDI + minusDI;
    return sum === 0 ? 0 : (100 * Math.abs(plusDI - minusDI)) / sum;
  }

  const dx: number[] = new Array(n).fill(NaN);
  dx[period] = computeDX(smoothedTR, smoothedPlusDM, smoothedMinusDM);

  for (let i = period + 1; i < n; i++) {
    smoothedTR = smoothedTR - smoothedTR / period + tr[i];
    smoothedPlusDM = smoothedPlusDM - smoothedPlusDM / period + plusDM[i];
    smoothedMinusDM = smoothedMinusDM - smoothedMinusDM / period + minusDM[i];
    dx[i] = computeDX(smoothedTR, smoothedPlusDM, smoothedMinusDM);
  }

  // ADX pertama = rata-rata sederhana dari `period` nilai DX pertama,
  // setelahnya memakai smoothing Wilder seperti RSI/ATR.
  const firstAdxIndex = period * 2;
  if (firstAdxIndex > n) return result;

  let sumDx = 0;
  for (let i = period; i < period * 2; i++) {
    sumDx += dx[i];
  }
  let adxPrev = sumDx / period;
  result[firstAdxIndex - 1] = adxPrev;

  for (let i = firstAdxIndex; i < n; i++) {
    adxPrev = (adxPrev * (period - 1) + dx[i]) / period;
    result[i] = adxPrev;
  }

  return result;
}

export function calculateATR(
  highs: number[],
  lows: number[],
  closes: number[],
  period = 14
): number[] {
  const trueRanges: number[] = [];
  for (let i = 0; i < closes.length; i++) {
    if (i === 0) {
      trueRanges.push(highs[i] - lows[i]);
      continue;
    }
    const highLow = highs[i] - lows[i];
    const highPrevClose = Math.abs(highs[i] - closes[i - 1]);
    const lowPrevClose = Math.abs(lows[i] - closes[i - 1]);
    trueRanges.push(Math.max(highLow, highPrevClose, lowPrevClose));
  }

  const result: number[] = new Array(closes.length).fill(NaN);
  if (trueRanges.length < period) return result;

  let sum = 0;
  for (let i = 0; i < period; i++) sum += trueRanges[i];
  let atrPrev = sum / period;
  result[period - 1] = atrPrev;

  for (let i = period; i < trueRanges.length; i++) {
    atrPrev = (atrPrev * (period - 1) + trueRanges[i]) / period;
    result[i] = atrPrev;
  }

  return result;
}
