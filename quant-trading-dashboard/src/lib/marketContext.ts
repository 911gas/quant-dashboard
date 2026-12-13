import { MarketContextSnapshot } from './types';
import { BINANCE_REST_BASE as FUTURES_REST_BASE } from './binance';

// Semua fetcher di bawah ini SELALU mengembalikan nilai (null jika gagal),
// tidak pernah melempar error -- supaya satu sumber data yang down tidak
// menggagalkan keseluruhan analisis sinyal.

// 1. Sentimen pasar -- Fear & Greed Index (alternative.me).
// Gratis, publik, tanpa API key, CORS terbuka.
export async function fetchFearGreedIndex(): Promise<{
  value: number;
  classification: string;
} | null> {
  try {
    const res = await fetch('https://api.alternative.me/fng/?limit=1');
    if (!res.ok) return null;
    const data = await res.json();
    const item = data?.data?.[0];
    if (!item || item.value === undefined) return null;
    return { value: Number(item.value), classification: String(item.value_classification ?? '') };
  } catch {
    return null;
  }
}

// 2. Funding Rate Binance Futures (hanya tersedia untuk pair yang punya kontrak
// USDT-M Perpetual, yang semuanya ada untuk 6 pair di dashboard ini).
// Gratis, publik, tanpa API key.
export async function fetchFundingRate(symbol: string): Promise<number | null> {
  try {
    const res = await fetch(`${FUTURES_REST_BASE}/fapi/v1/premiumIndex?symbol=${symbol}`);
    if (!res.ok) return null;
    const data = await res.json();
    return data?.lastFundingRate !== undefined ? Number(data.lastFundingRate) : null;
  } catch {
    return null;
  }
}

// 3. Open Interest Binance Futures. Gratis, publik, tanpa API key.
export async function fetchOpenInterest(symbol: string): Promise<number | null> {
  try {
    const res = await fetch(`${FUTURES_REST_BASE}/fapi/v1/openInterest?symbol=${symbol}`);
    if (!res.ok) return null;
    const data = await res.json();
    return data?.openInterest !== undefined ? Number(data.openInterest) : null;
  } catch {
    return null;
  }
}

// 4. Rasio Long:Short akun global Binance Futures. Gratis, publik, tanpa API key.
export async function fetchLongShortRatio(symbol: string): Promise<number | null> {
  try {
    const res = await fetch(
      `${FUTURES_REST_BASE}/futures/data/globalLongShortAccountRatio?symbol=${symbol}&period=15m&limit=1`
    );
    if (!res.ok) return null;
    const data = await res.json();
    const item = Array.isArray(data) ? data[0] : null;
    return item?.longShortRatio !== undefined ? Number(item.longShortRatio) : null;
  } catch {
    return null;
  }
}

// 5. Berita -- OPSIONAL, butuh CRYPTOCOMPARE_API_KEY (CoinDesk Data/CCData,
// dulunya bernama CryptoCompare). Sejak rebranding, bahkan tier gratisnya WAJIB
// daftar untuk dapat API key -- jadi fitur ini sengaja dibuat opsional, mengikuti
// pola yang sama seperti ANTHROPIC_API_KEY/OPENAI_API_KEY/GEMINI_API_KEY: kalau
// tidak diisi, faktor ini dilewati (bukan dianggap error).
//
// SENGAJA tidak ada skoring kata kunci (dulu ada, sudah dihapus): menghitung
// "crash"/"surge" di judul itu gampang dikelabui clickbait -- judul dramatis
// belum tentu merefleksikan isi berita yang sebenarnya. Judul mentah ini hanya
// DITAMPILKAN ke pengguna untuk dibaca sendiri, dan ikut dikirim ke prompt LLM
// (lihat buildSignalPrompt di route.ts) supaya yang menilai konteksnya adalah
// pemahaman bahasa AI yang sesungguhnya -- bukan hitungan kata di Mode Simulasi.
const ASSET_COMMON_NAMES: Record<string, string> = {
  BTC: 'bitcoin',
  ETH: 'ethereum',
  BNB: 'bnb',
  SOL: 'solana',
  XRP: 'xrp',
  DOGE: 'dogecoin',
  XAU: 'gold',
};

export async function fetchNewsHeadlines(
  apiKey: string | undefined,
  baseAsset: string
): Promise<string[] | null> {
  if (!apiKey) return null;

  try {
    const res = await fetch('https://data-api.cryptocompare.com/v2/news/?lang=EN', {
      headers: { Authorization: `Apikey ${apiKey}` },
    });
    if (!res.ok) return null;

    const data = await res.json();
    const articles: Array<{ TITLE?: string; title?: string }> = data?.Data ?? data?.data ?? [];
    const allTitles = articles.map((a) => a.TITLE ?? a.title ?? '').filter(Boolean);
    if (allTitles.length === 0) return null;

    const assetName = ASSET_COMMON_NAMES[baseAsset.toUpperCase()] ?? baseAsset.toLowerCase();
    const relevant = allTitles.filter(
      (t) =>
        t.toLowerCase().includes(assetName) || t.toLowerCase().includes(baseAsset.toLowerCase())
    );
    // Kalau berita spesifik asetnya sedikit, pakai judul umum pasar kripto sebagai gantinya.
    const headlines = relevant.length >= 3 ? relevant : allTitles;

    return headlines.slice(0, 5);
  } catch {
    return null;
  }
}

// Mengambil semua faktor sekaligus secara paralel. Setiap fetcher sudah aman
// terhadap kegagalan masing-masing (mengembalikan null), jadi fungsi ini
// sendiri TIDAK PERNAH melempar error.
export async function buildMarketContext(
  symbol: string,
  baseAsset: string,
  newsApiKey: string | undefined
): Promise<MarketContextSnapshot> {
  const [fearGreed, fundingRate, openInterest, longShortRatio, headlines] = await Promise.all([
    fetchFearGreedIndex(),
    fetchFundingRate(symbol),
    fetchOpenInterest(symbol),
    fetchLongShortRatio(symbol),
    fetchNewsHeadlines(newsApiKey, baseAsset),
  ]);

  return {
    fearGreedValue: fearGreed?.value ?? null,
    fearGreedClassification: fearGreed?.classification ?? null,
    fundingRate,
    openInterest,
    longShortRatio,
    newsHeadlines: headlines ?? [],
  };
}

// Mengubah snapshot konteks pasar menjadi skor arah (+/-) dan daftar alasan.
// Dipakai sebagai lapisan KONFIRMASI di atas skor teknikal (EMA/RSI/MACD/BB),
// BUKAN menggantikannya -- lihat generateRuleBasedSignal di ruleBasedSignal.ts.
export function scoreMarketContext(ctx: MarketContextSnapshot): {
  score: number;
  reasons: string[];
} {
  let score = 0;
  const reasons: string[] = [];

  if (ctx.fearGreedValue !== null) {
    if (ctx.fearGreedValue <= 20) {
      score += 1;
      reasons.push(
        `Fear & Greed Index di ${ctx.fearGreedValue} (${ctx.fearGreedClassification}) -- sentimen pasar sangat takut, secara kontrarian berpotensi jadi area bottom.`
      );
    } else if (ctx.fearGreedValue >= 80) {
      score -= 1;
      reasons.push(
        `Fear & Greed Index di ${ctx.fearGreedValue} (${ctx.fearGreedClassification}) -- sentimen pasar sangat rakus, secara kontrarian rawan koreksi.`
      );
    }
  }

  if (ctx.fundingRate !== null) {
    if (ctx.fundingRate > 0.0005) {
      score -= 1;
      reasons.push(
        `Funding rate ${(ctx.fundingRate * 100).toFixed(3)}% cukup tinggi -- posisi long di pasar futures sudah ramai/overheated.`
      );
    } else if (ctx.fundingRate < -0.0005) {
      score += 1;
      reasons.push(
        `Funding rate ${(ctx.fundingRate * 100).toFixed(3)}% negatif -- posisi short di pasar futures sudah ramai/overheated.`
      );
    }
  }

  if (ctx.longShortRatio !== null) {
    if (ctx.longShortRatio > 2) {
      score -= 1;
      reasons.push(
        `Rasio Long:Short akun global ${ctx.longShortRatio.toFixed(2)} -- mayoritas trader sudah long, rawan koreksi jika ramai-ramai keluar.`
      );
    } else if (ctx.longShortRatio < 0.7) {
      score += 1;
      reasons.push(
        `Rasio Long:Short akun global ${ctx.longShortRatio.toFixed(2)} -- mayoritas trader sudah short, rawan short squeeze ke atas.`
      );
    }
  }

  // Berita SENGAJA tidak ikut diskor di sini (lihat catatan di fetchNewsHeadlines) --
  // judul mentahnya hanya ditampilkan ke pengguna dan dikirim ke prompt LLM, tidak
  // dipakai sebagai vote +/- di Mode Simulasi karena rawan dikelabui judul clickbait.

  return { score, reasons };
}
