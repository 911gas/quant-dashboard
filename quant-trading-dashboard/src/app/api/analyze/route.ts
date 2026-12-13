import { NextRequest, NextResponse } from 'next/server';
import {
  IndicatorSnapshot,
  AISignalResult,
  TradeJournalEntry,
  PostMortemResult,
  BinaryPredictionResult,
  MarketContextSnapshot,
} from '@/lib/types';
import { generateRuleBasedSignal, DEFAULT_MIN_RR_TP1, DEFAULT_MIN_RR_TP2 } from '@/lib/ruleBasedSignal';
import { calculateJournalStats, generateRuleBasedPostMortem } from '@/lib/tradeAnalytics';
import { generateRuleBasedBinaryPrediction } from '@/lib/binaryPrediction';
import { buildMarketContext } from '@/lib/marketContext';

export const runtime = 'nodejs';

interface SignalRequestBody {
  mode?: 'signal';
  symbolLabel: string;
  // Simbol mentah Binance (mis. "BTCUSDT") dan base asset (mis. "BTC") --
  // dibutuhkan untuk mengambil funding rate/open interest/long-short ratio
  // dan mencocokkan berita ke aset yang tepat.
  symbol: string;
  baseAsset: string;
  timeframe: string;
  indicators: IndicatorSnapshot;
  // Target R:R custom dari pengguna (lihat useTradingStore). Opsional supaya
  // request lama tanpa field ini tetap jalan dengan nilai default standar.
  minRrTp1?: number;
  minRrTp2?: number;
}

interface PostMortemRequestBody {
  mode: 'postmortem';
  journal: TradeJournalEntry[];
}

interface BinaryRequestBody {
  mode: 'binary';
  symbolLabel: string;
  duration: string;
  indicators: IndicatorSnapshot;
}

type AnalyzeRequestBody = SignalRequestBody | PostMortemRequestBody | BinaryRequestBody;

export async function POST(req: NextRequest) {
  let body: AnalyzeRequestBody;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Body permintaan tidak valid' }, { status: 400 });
  }

  if (body.mode === 'postmortem') {
    return handlePostMortem(body);
  }

  if (body.mode === 'binary') {
    return handleBinary(body);
  }

  return handleSignal(body);
}

// ---------------------------------------------------------------------------
// MODE: signal (BUY/SELL/HOLD dari indikator chart + faktor pasar lainnya)
// ---------------------------------------------------------------------------

async function handleSignal(body: SignalRequestBody) {
  const { symbolLabel, timeframe, indicators } = body;
  const symbol = body.symbol || symbolLabel.replace('/', '');
  const baseAsset = body.baseAsset || symbol.replace('USDT', '');
  const minRrTp1 =
    typeof body.minRrTp1 === 'number' && body.minRrTp1 > 0 ? body.minRrTp1 : DEFAULT_MIN_RR_TP1;
  const minRrTp2 =
    typeof body.minRrTp2 === 'number' && body.minRrTp2 > minRrTp1 ? body.minRrTp2 : minRrTp1 + 1;

  if (!indicators || typeof indicators.price !== 'number' || isNaN(indicators.price)) {
    return NextResponse.json({ error: 'Data indikator tidak lengkap' }, { status: 400 });
  }

  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  const openaiKey = process.env.OPENAI_API_KEY;
  const geminiKey = process.env.GEMINI_API_KEY;
  const newsApiKey = process.env.CRYPTOCOMPARE_API_KEY;

  // Faktor di luar chart (sentimen, funding rate, open interest, long/short
  // ratio, berita) -- diambil sekali di awal, dipakai baik oleh Mode Simulasi
  // maupun diselipkan ke prompt AI. Fungsi ini tidak pernah melempar error:
  // sumber yang gagal diambil akan bernilai null, bukan menggagalkan request.
  const marketContext: MarketContextSnapshot = await buildMarketContext(symbol, baseAsset, newsApiKey);

  // Mode Simulasi: tidak ada API key LLM sama sekali -> langsung pakai rule-based.
  if (!anthropicKey && !openaiKey && !geminiKey) {
    const fallback = generateRuleBasedSignal(indicators, minRrTp1, minRrTp2, marketContext);
    return NextResponse.json(fallback);
  }

  try {
    // Urutan prioritas jika lebih dari satu key terisi: Anthropic -> OpenAI -> Gemini.
    let result: AISignalResult;
    if (anthropicKey) {
      result = await analyzeWithAnthropic(
        anthropicKey, symbolLabel, timeframe, indicators, minRrTp1, minRrTp2, marketContext
      );
    } else if (openaiKey) {
      result = await analyzeWithOpenAI(
        openaiKey, symbolLabel, timeframe, indicators, minRrTp1, minRrTp2, marketContext
      );
    } else {
      result = await analyzeWithGemini(
        geminiKey as string, symbolLabel, timeframe, indicators, minRrTp1, minRrTp2, marketContext
      );
    }

    result = enforceMinimumRR(result, minRrTp1, minRrTp2);
    result.marketContext = marketContext;
    return NextResponse.json(result);
  } catch (err) {
    // Jika API key ada tapi panggilan ke LLM gagal (rate limit, key salah, dll),
    // tetap kembalikan hasil lewat rule-based fallback agar UI tidak pernah buntu.
    console.error('AI analysis gagal, menggunakan rule-based fallback:', err);
    const fallback = generateRuleBasedSignal(indicators, minRrTp1, minRrTp2, marketContext);
    return NextResponse.json(fallback);
  }
}

// Jaring pengaman terakhir: walaupun prompt sudah mewajibkan R:R minimum,
// LLM tetap bisa "lupa". Jika TP1/TP2 hasil parsing tidak memenuhi syarat,
// sinyal dipaksa menjadi HOLD alih-alih meloloskan setup berisiko tinggi.
function enforceMinimumRR(result: AISignalResult, minRrTp1: number, minRrTp2: number): AISignalResult {
  if (result.signal === 'HOLD') return result;

  const slDist = Math.abs(result.entry - result.sl);
  const tp1Dist = Math.abs(result.tp1 - result.entry);
  const tp2Dist = Math.abs(result.tp2 - result.entry);

  const rrOk = slDist > 0 && tp1Dist >= minRrTp1 * slDist && tp2Dist >= minRrTp2 * slDist;

  if (!rrOk) {
    return {
      ...result,
      signal: 'HOLD',
      reasons: [
        ...result.reasons.slice(0, 3),
        `Sinyal diubah menjadi HOLD secara otomatis karena struktur TP/SL tidak memenuhi syarat minimum Risk:Reward 1:${minRrTp1}.`,
      ].slice(0, 4),
    };
  }

  return result;
}

function buildMarketContextSection(ctx: MarketContextSnapshot): string {
  const lines: string[] = [];

  lines.push(
    `- Fear & Greed Index: ${ctx.fearGreedValue !== null ? `${ctx.fearGreedValue} (${ctx.fearGreedClassification})` : 'tidak tersedia'}`
  );
  lines.push(
    `- Funding Rate (Binance Futures): ${ctx.fundingRate !== null ? `${(ctx.fundingRate * 100).toFixed(4)}%` : 'tidak tersedia'}`
  );
  lines.push(
    `- Open Interest (Binance Futures): ${ctx.openInterest !== null ? ctx.openInterest.toLocaleString('en-US') : 'tidak tersedia'}`
  );
  lines.push(
    `- Rasio Long:Short akun global: ${ctx.longShortRatio !== null ? ctx.longShortRatio.toFixed(2) : 'tidak tersedia'}`
  );
  if (ctx.newsHeadlines.length > 0) {
    lines.push(`- Judul berita terbaru: ${ctx.newsHeadlines.slice(0, 5).join(' | ')}`);
  } else {
    lines.push('- Berita: tidak tersedia (fitur opsional, butuh CRYPTOCOMPARE_API_KEY)');
  }

  return lines.join('\n');
}

function buildSignalPrompt(
  symbolLabel: string,
  timeframe: string,
  ind: IndicatorSnapshot,
  minRrTp1: number,
  minRrTp2: number,
  marketContext: MarketContextSnapshot
): string {
  return `Kamu adalah seorang analis trading kuantitatif profesional. Analisis kondisi pasar berikut untuk ${symbolLabel} pada timeframe ${timeframe}:

Indikator teknikal:
- Harga saat ini: ${ind.price}
- EMA 20: ${ind.ema20}
- EMA 50: ${ind.ema50}
- RSI (14): ${ind.rsi}
- MACD line: ${ind.macdLine}
- MACD signal: ${ind.macdSignal}
- MACD histogram: ${ind.macdHistogram}
- Bollinger Band atas: ${ind.bbUpper}
- Bollinger Band tengah: ${ind.bbMiddle}
- Bollinger Band bawah: ${ind.bbLower}
- ATR (14): ${ind.atr}
- ADX (14): ${ind.adx} (mengukur KEKUATAN tren, bukan arahnya -- di atas ~25 berarti tren sedang kuat)

Faktor di luar chart (sentimen, positioning pasar, berita):
${buildMarketContextSection(marketContext)}

PENTING soal ADX dan sinyal mean-reversion: jika ADX menunjukkan tren sedang KUAT (kira-kira
>= 25), JANGAN mengandalkan RSI overbought/oversold atau sentuhan Bollinger Band sebagai alasan
untuk melawan arah tren (EMA/MACD) -- di tren kuat, harga bisa "menempel" di area overbought/band
atas untuk waktu lama tanpa benar-benar berbalik arah, dan ini pola yang sudah terbukti bikin
sinyal SELL/BUY salah arah pada kasus nyata. Begitu juga faktor sentimen kontrarian (Fear & Greed
ekstrem, funding rate tinggi, rasio long/short crowded) -- di tren kuat, kondisi "ekstrem" itu
sering kali justru konfirmasi tren yang masih berlanjut, BUKAN tanda pembalikan. Pada ADX tinggi,
prioritaskan EMA dan MACD sebagai penentu arah, dan abaikan sinyal countertrend dari RSI/BB/sentimen.

Di luar kondisi ADX tinggi, gunakan indikator teknikal sebagai dasar UTAMA. Faktor di luar chart
di atas dipakai sebagai KONFIRMASI TAMBAHAN -- jika faktor-faktor itu berlawanan KUAT dengan arah
yang ditunjukkan indikator teknikal, pertimbangkan untuk memberi sinyal HOLD alih-alih BUY/SELL,
atau turunkan confidence score-nya. Jika data suatu faktor "tidak tersedia", abaikan faktor itu
saja, jangan anggap sebagai sinyal negatif.

PENTING soal judul berita: judul berita sering ditulis clickbait/sensasional (kata-kata dramatis
seperti "CRASH", "SOARS", "PANIC") demi menarik klik, belum tentu merefleksikan substansi berita
yang sebenarnya. Jangan simpulkan sentimen hanya dari kata-kata dramatis di judul -- nilai makna
dan substansinya secara kontekstual. Kalau judulnya cuma framing berlebihan tanpa ada perubahan
fundamental yang jelas, abaikan sebagai noise, bukan sinyal.

ATURAN WAJIB Risk:Reward (jangan dilanggar):
- Jarak TP1 ke entry harus >= ${minRrTp1}x jarak SL ke entry (|tp1 - entry| >= ${minRrTp1} * |entry - sl|).
- Jarak TP2 ke entry harus >= ${minRrTp2}x jarak SL ke entry (|tp2 - entry| >= ${minRrTp2} * |entry - sl|).
- JANGAN PERNAH memberi sinyal BUY/SELL dengan jarak TP lebih sempit dari SL.
- Jika struktur chart saat ini tidak mendukung R:R minimal 1:${minRrTp1} (misal resistance/support terlalu dekat), WAJIB berikan sinyal "HOLD", bukan memaksakan BUY/SELL.

Berikan rekomendasi trading dalam format JSON PERSIS seperti ini, tanpa teks tambahan apa pun dan tanpa markdown code fence:

{
  "signal": "BUY" | "SELL" | "HOLD",
  "confidence": number (0-100),
  "entry": number,
  "tp1": number,
  "tp2": number,
  "sl": number,
  "rr": number,
  "reasons": [string, string, string, string, string]
}

Berikan 3-5 alasan singkat dan spesifik dalam Bahasa Indonesia, campuran dari indikator teknikal
DAN faktor di luar chart (jika relevan dan tersedia). Pastikan nilai entry, tp1, tp2, sl konsisten
secara logis dengan sinyal yang kamu berikan (untuk BUY: sl < entry < tp1 < tp2, untuk SELL:
tp2 < tp1 < entry < sl), dan patuhi ATURAN WAJIB Risk:Reward di atas.`;
}

async function analyzeWithAnthropic(
  apiKey: string,
  symbolLabel: string,
  timeframe: string,
  indicators: IndicatorSnapshot,
  minRrTp1: number,
  minRrTp2: number,
  marketContext: MarketContextSnapshot
): Promise<AISignalResult> {
  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      // Ganti model string ini sesuai model terbaru yang tersedia di akun Anda.
      model: 'claude-sonnet-5-5',
      max_tokens: 1024,
      messages: [
        {
          role: 'user',
          content: buildSignalPrompt(symbolLabel, timeframe, indicators, minRrTp1, minRrTp2, marketContext),
        },
      ],
    }),
  });

  if (!response.ok) {
    throw new Error(`Anthropic API error: ${response.status}`);
  }

  const data = await response.json();
  const textBlock = data.content?.find((c: { type: string }) => c.type === 'text');
  const rawText: string = textBlock?.text ?? '';

  return parseSignalResponse(rawText);
}

async function analyzeWithOpenAI(
  apiKey: string,
  symbolLabel: string,
  timeframe: string,
  indicators: IndicatorSnapshot,
  minRrTp1: number,
  minRrTp2: number,
  marketContext: MarketContextSnapshot
): Promise<AISignalResult> {
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      // Ganti model string ini sesuai model terbaru yang tersedia di akun Anda.
      model: 'gpt-4o-mini',
      messages: [
        {
          role: 'user',
          content: buildSignalPrompt(symbolLabel, timeframe, indicators, minRrTp1, minRrTp2, marketContext),
        },
      ],
      temperature: 0.3,
    }),
  });

  if (!response.ok) {
    throw new Error(`OpenAI API error: ${response.status}`);
  }

  const data = await response.json();
  const rawText: string = data.choices?.[0]?.message?.content ?? '';

  return parseSignalResponse(rawText);
}

async function analyzeWithGemini(
  apiKey: string,
  symbolLabel: string,
  timeframe: string,
  indicators: IndicatorSnapshot,
  minRrTp1: number,
  minRrTp2: number,
  marketContext: MarketContextSnapshot
): Promise<AISignalResult> {
  // Catatan: ganti nama model di URL ini jika Google merilis generasi Gemini
  // yang lebih baru dan "gemini-2.5-flash" sudah tidak tersedia di akun Anda.
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`;

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [
            { text: buildSignalPrompt(symbolLabel, timeframe, indicators, minRrTp1, minRrTp2, marketContext) },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.3,
      },
    }),
  });

  if (!response.ok) {
    throw new Error(`Gemini API error: ${response.status}`);
  }

  const data = await response.json();
  const parts: Array<{ text?: string }> = data.candidates?.[0]?.content?.parts ?? [];
  const rawText = parts.map((p) => p.text ?? '').join('');

  return parseSignalResponse(rawText);
}

function parseSignalResponse(rawText: string): AISignalResult {
  const cleaned = rawText.replace(/```json|```/g, '').trim();
  const parsed = JSON.parse(cleaned);

  return {
    signal: parsed.signal,
    confidence: Number(parsed.confidence),
    entry: Number(parsed.entry),
    tp1: Number(parsed.tp1),
    tp2: Number(parsed.tp2),
    sl: Number(parsed.sl),
    rr: Number(parsed.rr),
    reasons: Array.isArray(parsed.reasons) ? parsed.reasons.slice(0, 5) : [],
    source: 'ai',
  };
}

// ---------------------------------------------------------------------------
// MODE: postmortem (evaluasi AI mendalam atas Jurnal Trade)
// ---------------------------------------------------------------------------

async function handlePostMortem(body: PostMortemRequestBody) {
  const journal = Array.isArray(body.journal) ? body.journal : [];

  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  const openaiKey = process.env.OPENAI_API_KEY;
  const geminiKey = process.env.GEMINI_API_KEY;

  if (!anthropicKey && !openaiKey && !geminiKey) {
    const fallback: PostMortemResult = {
      tips: generateRuleBasedPostMortem(journal),
      source: 'rule-based',
    };
    return NextResponse.json(fallback);
  }

  try {
    let result: PostMortemResult;
    if (anthropicKey) {
      result = await postMortemWithAnthropic(anthropicKey, journal);
    } else if (openaiKey) {
      result = await postMortemWithOpenAI(openaiKey, journal);
    } else {
      result = await postMortemWithGemini(geminiKey as string, journal);
    }
    return NextResponse.json(result);
  } catch (err) {
    console.error('Post-mortem AI gagal, menggunakan rule-based fallback:', err);
    const fallback: PostMortemResult = {
      tips: generateRuleBasedPostMortem(journal),
      source: 'rule-based',
    };
    return NextResponse.json(fallback);
  }
}

function buildPostMortemPrompt(journal: TradeJournalEntry[]): string {
  const stats = calculateJournalStats(journal);
  const recentEntries = journal.slice(0, 30).map((e) => ({
    pair: e.symbolLabel,
    timeframe: e.timeframe,
    arah: e.direction,
    hasil: e.result,
    pnl: e.pnl,
    confidence: e.confidence,
    penyebab: e.cause,
  }));

  return `Kamu adalah seorang trading coach kuantitatif. Berikut riwayat jurnal trade seorang trader retail:

Statistik ringkas:
- Total trade: ${stats.totalTrades}
- Win rate: ${stats.winRate.toFixed(1)}%
- Net PnL: $${stats.netPnl.toFixed(2)}
- Rata-rata win: $${stats.avgWin.toFixed(2)}
- Rata-rata loss: $${stats.avgLoss.toFixed(2)}
- Actual Risk:Reward (avg win / avg loss): ${stats.actualRR.toFixed(2)}

Detail trade terakhir (maks 30 entri terbaru, JSON):
${JSON.stringify(recentEntries)}

Baca pola kekalahan dari data di atas (confidence score, pair/timeframe yang sering gagal,
penyebab yang paling sering tercatat, ukuran posisi vs modal, dsb).

Berikan JSON PERSIS seperti ini, tanpa teks tambahan apa pun dan tanpa markdown code fence:

{
  "tips": [string, string, string]
}

"tips" harus berisi PERSIS 3 poin tindakan perbaikan yang spesifik dan actionable, dalam Bahasa
Indonesia, mencakup baik penyesuaian parameter risiko (ukuran posisi, R:R, leverage) maupun aturan
filter sinyal untuk trade berikutnya.`;
}

async function postMortemWithAnthropic(
  apiKey: string,
  journal: TradeJournalEntry[]
): Promise<PostMortemResult> {
  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: 'claude-sonnet-5-5',
      max_tokens: 1024,
      messages: [{ role: 'user', content: buildPostMortemPrompt(journal) }],
    }),
  });

  if (!response.ok) throw new Error(`Anthropic API error: ${response.status}`);

  const data = await response.json();
  const textBlock = data.content?.find((c: { type: string }) => c.type === 'text');
  return parsePostMortemResponse(textBlock?.text ?? '');
}

async function postMortemWithOpenAI(
  apiKey: string,
  journal: TradeJournalEntry[]
): Promise<PostMortemResult> {
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: 'gpt-4o-mini',
      messages: [{ role: 'user', content: buildPostMortemPrompt(journal) }],
      temperature: 0.3,
    }),
  });

  if (!response.ok) throw new Error(`OpenAI API error: ${response.status}`);

  const data = await response.json();
  return parsePostMortemResponse(data.choices?.[0]?.message?.content ?? '');
}

async function postMortemWithGemini(
  apiKey: string,
  journal: TradeJournalEntry[]
): Promise<PostMortemResult> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`;

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: buildPostMortemPrompt(journal) }] }],
      generationConfig: { temperature: 0.3 },
    }),
  });

  if (!response.ok) throw new Error(`Gemini API error: ${response.status}`);

  const data = await response.json();
  const parts: Array<{ text?: string }> = data.candidates?.[0]?.content?.parts ?? [];
  return parsePostMortemResponse(parts.map((p) => p.text ?? '').join(''));
}

function parsePostMortemResponse(rawText: string): PostMortemResult {
  const cleaned = rawText.replace(/```json|```/g, '').trim();
  const parsed = JSON.parse(cleaned);
  const tips: string[] = Array.isArray(parsed.tips) ? parsed.tips.slice(0, 3) : [];

  return { tips, source: 'ai' };
}

// ---------------------------------------------------------------------------
// MODE: binary (Binary Options -- prediksi naik/turun, durasi & payout tetap)
// ---------------------------------------------------------------------------

async function handleBinary(body: BinaryRequestBody) {
  const { symbolLabel, duration, indicators } = body;

  if (!indicators || typeof indicators.price !== 'number' || isNaN(indicators.price)) {
    return NextResponse.json({ error: 'Data indikator tidak lengkap' }, { status: 400 });
  }

  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  const openaiKey = process.env.OPENAI_API_KEY;
  const geminiKey = process.env.GEMINI_API_KEY;

  if (!anthropicKey && !openaiKey && !geminiKey) {
    const fallback = generateRuleBasedBinaryPrediction(indicators);
    return NextResponse.json(fallback);
  }

  try {
    let result: BinaryPredictionResult;
    if (anthropicKey) {
      result = await binaryWithAnthropic(anthropicKey, symbolLabel, duration, indicators);
    } else if (openaiKey) {
      result = await binaryWithOpenAI(openaiKey, symbolLabel, duration, indicators);
    } else {
      result = await binaryWithGemini(geminiKey as string, symbolLabel, duration, indicators);
    }
    return NextResponse.json(result);
  } catch (err) {
    console.error('Binary prediction AI gagal, menggunakan rule-based fallback:', err);
    const fallback = generateRuleBasedBinaryPrediction(indicators);
    return NextResponse.json(fallback);
  }
}

function buildBinaryPrompt(symbolLabel: string, duration: string, ind: IndicatorSnapshot): string {
  return `Kamu adalah seorang analis trading kuantitatif. Untuk instrumen Binary Options
(prediksi arah harga sederhana, BUKAN Futures -- tidak ada Stop Loss atau Take Profit),
prediksi apakah harga ${symbolLabel} akan lebih TINGGI (UP) atau lebih RENDAH (DOWN)
dibanding harga saat ini, dalam ${duration} ke depan.

Kondisi indikator saat ini:
- Harga saat ini: ${ind.price}
- EMA 20: ${ind.ema20}
- EMA 50: ${ind.ema50}
- RSI (14): ${ind.rsi}
- MACD line: ${ind.macdLine}
- MACD signal: ${ind.macdSignal}
- MACD histogram: ${ind.macdHistogram}
- Bollinger Band atas: ${ind.bbUpper}
- Bollinger Band tengah: ${ind.bbMiddle}
- Bollinger Band bawah: ${ind.bbLower}
- ATR (14): ${ind.atr}
- ADX (14): ${ind.adx} (kekuatan tren -- di atas ~25 berarti tren sedang kuat)

Jika ADX menunjukkan tren sedang KUAT, jangan mengandalkan RSI overbought/oversold atau sentuhan
Bollinger Band sebagai alasan melawan arah tren -- di tren kuat, kondisi itu sering berlanjut,
bukan berbalik. Prioritaskan EMA dan MACD sebagai penentu arah dalam kondisi tersebut.

Berikan JSON PERSIS seperti ini, tanpa teks tambahan apa pun dan tanpa markdown code fence:

{
  "direction": "UP" | "DOWN",
  "confidence": number (0-100),
  "reasons": [string, string, string, string]
}

"direction" WAJIB diisi "UP" atau "DOWN" -- tidak ada opsi netral/HOLD untuk instrumen Binary
Options, karena trader wajib memilih salah satu arah. Berikan 3-4 alasan singkat dan spesifik
dalam Bahasa Indonesia berdasarkan kondisi indikator di atas.`;
}

async function binaryWithAnthropic(
  apiKey: string,
  symbolLabel: string,
  duration: string,
  indicators: IndicatorSnapshot
): Promise<BinaryPredictionResult> {
  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: 'claude-sonnet-5-5',
      max_tokens: 1024,
      messages: [{ role: 'user', content: buildBinaryPrompt(symbolLabel, duration, indicators) }],
    }),
  });

  if (!response.ok) throw new Error(`Anthropic API error: ${response.status}`);

  const data = await response.json();
  const textBlock = data.content?.find((c: { type: string }) => c.type === 'text');
  return parseBinaryResponse(textBlock?.text ?? '');
}

async function binaryWithOpenAI(
  apiKey: string,
  symbolLabel: string,
  duration: string,
  indicators: IndicatorSnapshot
): Promise<BinaryPredictionResult> {
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: 'gpt-4o-mini',
      messages: [{ role: 'user', content: buildBinaryPrompt(symbolLabel, duration, indicators) }],
      temperature: 0.3,
    }),
  });

  if (!response.ok) throw new Error(`OpenAI API error: ${response.status}`);

  const data = await response.json();
  return parseBinaryResponse(data.choices?.[0]?.message?.content ?? '');
}

async function binaryWithGemini(
  apiKey: string,
  symbolLabel: string,
  duration: string,
  indicators: IndicatorSnapshot
): Promise<BinaryPredictionResult> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`;

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: buildBinaryPrompt(symbolLabel, duration, indicators) }] }],
      generationConfig: { temperature: 0.3 },
    }),
  });

  if (!response.ok) throw new Error(`Gemini API error: ${response.status}`);

  const data = await response.json();
  const parts: Array<{ text?: string }> = data.candidates?.[0]?.content?.parts ?? [];
  return parseBinaryResponse(parts.map((p) => p.text ?? '').join(''));
}

function parseBinaryResponse(rawText: string): BinaryPredictionResult {
  const cleaned = rawText.replace(/```json|```/g, '').trim();
  const parsed = JSON.parse(cleaned);

  return {
    direction: parsed.direction,
    confidence: Number(parsed.confidence),
    reasons: Array.isArray(parsed.reasons) ? parsed.reasons.slice(0, 4) : [],
    source: 'ai',
  };
}
