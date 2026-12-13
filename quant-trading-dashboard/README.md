# Quant Trading Dashboard (v10)

Personal AI-Assisted Crypto Trading Dashboard dengan data real-time dari Binance Public API,
chart TradingView Lightweight Charts, AI Signal & Analysis (dengan R:R minimum wajib dan
Rule-Based Fallback), panduan eksekusi order ala Binance Futures, Jurnal Trade & Research Log
untuk belajar dari setiap kekalahan, Backtesting untuk menguji strategi ke data historis, dan
Binary Options untuk prediksi arah harga sederhana (durasi & payout tetap).

## Catatan Penting: Sumber Data Sekarang Futures, Bukan Spot

Sejak v8, seluruh harga/candle/WebSocket diambil dari **Binance Futures API**
(`fapi.binance.com` / `fstream.binance.com`), bukan Spot (`api.binance.com`) seperti
versi-versi sebelumnya. Alasannya dua:
1. Konsisten dengan keseluruhan desain app ini yang memang berorientasi Futures
   (leverage, margin mode, funding rate, open interest).
2. Pair seperti **XAU/USDT** (emas) HANYA ada sebagai kontrak Futures (TradFi
   Perpetual) -- tidak ada versi Spot-nya sama sekali.

Harga Futures dan Spot untuk pair kripto biasanya sangat berdekatan (karena mekanisme
funding rate menjaga keduanya tetap konvergen), tapi tidak selalu identik persis.

## Fitur

### Dashboard
- Chart candlestick live (Binance Futures WebSocket) + overlay EMA 20 / EMA 50 + Volume
- Timeframe: 1m, 5m, 15m, 1h, 4h, 1d
- Pair: BTC/USDT, ETH/USDT, BNB/USDT, SOL/USDT, XRP/USDT, DOGE/USDT, **XAU/USDT (emas)**
- **AI Signal & Analysis**: BUY/SELL/HOLD, confidence score, Entry/TP1/TP2/SL/RR, alasan analisis
  - **R:R minimum wajib**: TP1 >= 1.5x jarak SL, TP2 >= 2.5x jarak SL. Jika struktur chart tidak
    mendukung, sinyal otomatis dipaksa menjadi HOLD (berlaku di Mode Simulasi maupun hasil LLM)
  - Integrasi opsional ke **Anthropic Claude**, **OpenAI**, atau **Google Gemini** lewat API route
    `/api/analyze` (prioritas: Anthropic -> OpenAI -> Gemini jika lebih dari satu key terisi)
  - Mode Simulasi (Rule-Based Fallback) otomatis aktif jika `.env.local` kosong
  - **Faktor di luar chart (Sentimen & Fundamental)** -- dipakai sebagai lapisan KONFIRMASI di
    atas indikator teknikal (bisa menurunkan confidence atau membatalkan sinyal jadi HOLD kalau
    berlawanan kuat), ditampilkan transparan di panel hasil:
    - **Fear & Greed Index** (alternative.me) -- gratis, publik, tanpa API key
    - **Funding Rate** & **Long/Short Account Ratio** (Binance Futures) -- gratis, publik,
      tanpa API key
    - **Open Interest** (Binance Futures) -- ditampilkan sebagai info, tidak dipakai sebagai
      vote arah karena butuh data tren historis untuk diinterpretasikan dengan benar
    - **Judul berita** -- OPSIONAL, butuh `CRYPTOCOMPARE_API_KEY` (CoinDesk Data/CCData). Judul
      mentah ditampilkan apa adanya untuk dibaca sendiri dan dikirim ke prompt LLM (kalau Mode
      AI aktif) supaya dinilai dengan pemahaman bahasa sesungguhnya. SENGAJA TIDAK diskor
      dengan hitungan kata kunci di Mode Simulasi -- judul clickbait/sensasional gampang
      mengelabui pendekatan seperti itu. Tanpa key ini, faktor berita dilewati (bukan error)
    - Catatan: faktor-faktor ini TIDAK diikutsertakan di tab Backtest maupun Binary Options
      (datanya snapshot "saat ini", bukan historis per-candle)
  - **Filter kekuatan tren (ADX)** -- perbaikan dari kasus nyata (4 sinyal SELL salah arah saat
    market justru lagi uptrend kuat). Saat ADX >= 25 (tren kuat), sinyal mean-reversion (RSI
    overbought/oversold, sentuhan Bollinger Band) dan faktor sentimen kontrarian (Fear & Greed,
    funding rate, long/short ratio) **diabaikan otomatis** -- EMA & MACD (trend-following) yang
    menentukan arah. Berlaku di Mode Simulasi, Binary Options, dan diinstruksikan juga ke prompt
    AI (LLM tetap bisa menilai sendiri, tapi diberi konteks ADX yang sama)
- **Panduan Eksekusi Order (Binance Futures)**: mengikuti urutan form order Binance Futures HP --
  arah & mode margin, jenis order (Market/Limit), rekomendasi leverage + estimasi durasi tunggu,
  isian kolom Harga & Jumlah (angka mentah tanpa pemisah ribuan, aman di-paste ke Binance),
  proteksi margin & minimal order per pair (termasuk peringatan khusus BTCUSDT pada modal kecil),
  TP/SL dengan tombol Copy, dan ringkasan Margin Terpakai/Potensi Profit/Potensi Loss/Risk:Reward
  - Saat sinyal HOLD: pesan berbeda tergantung status posisi (belum buka posisi vs sedang
    posisi berjalan)
  - Form cepat "Catat Hasil Trade Ini" langsung di bagian bawah panduan
- Signal History Log tersimpan di localStorage, dengan tombol **"Tandai Hasil"** per baris --
  pilih target (TP1/TP2), WIN/LOSS, PnL, dan penyebab langsung dari riwayat sinyal mana pun
  (tidak harus sinyal paling terakhir), otomatis tercatat juga ke tab Jurnal Trade
- **Target Risk:Reward bisa diatur sendiri** lewat ikon ⚙ di panel AI Signal & Analysis
  (default TP1 1:1.5 / TP2 1:2.5, bisa diganti ke rasio apa pun seperti 1:2) -- berlaku untuk
  Mode Simulasi, hasil AI (divalidasi ulang di server), dan tab Backtest
- Market Ticker: harga, perubahan 24 jam, high/low, volume

### Tab Jurnal Trade
- Catat hasil trade nyata (WIN/LOSS, PnL, penyebab) -- tersimpan di localStorage
- Export/Import jurnal sebagai file JSON
- Statistik otomatis: Total Trade, Win Rate, Net PnL, Avg Win/Loss, Actual R:R
- Filter per hasil (Semua/WIN/LOSS) dan per pair
- Kartu "Diagnosis & Tindakan Perbaikan Otomatis" berbasis aturan
- Tombol "Evaluasi AI Mendalam (Post-Mortem)" -- mengirim jurnal ke `/api/analyze` (mode
  `postmortem`) untuk 3 poin tindakan perbaikan spesifik (atau fallback rule-based tanpa API key)

### Tab Research Log
- Catat observasi pengujian sinyal (TP Hit / SL Hit / Invalidated / Open-Pantau) tanpa modal asli
- Terpisah dari Jurnal Trade agar tidak mencampuri statistik performa modal sungguhan
- Filter per status dan per pair, ringkasan rasio TP Hit vs SL Hit

### Tab Backtest
- Uji logika Mode Simulasi (Rule-Based) terhadap data historis Binance (500/1000/2000 candle,
  bisa pilih pair & timeframe sendiri, terpisah dari pilihan live dashboard)
- Trade diproses sekuensial (tidak ada posisi tumpang tindih) mengikuti sinyal BUY/SELL yang
  dihasilkan rule engine yang sama persis dengan AI Signal & Analysis
- Statistik: Total Trade, Win Rate, Total R, Avg R/Trade, Max Losing Streak, Max Drawdown
- Kurva ekuitas (kumulatif R) dan daftar lengkap setiap trade simulasi
- Hanya menguji Mode Simulasi (bukan hasil LLM -- terlalu lambat/mahal diuji per-candle)

### Tab Binary Options
- Prediksi arah harga sederhana: NAIK (UP) atau TURUN (DOWN) dalam durasi tetap (1m/5m/15m),
  tanpa konsep Entry/TP/SL -- sesuai mekanisme instrumen Binary Options
- Punya pair & durasi sendiri, terpisah dari pilihan live dashboard
- Integrasi AI (Anthropic/OpenAI/Gemini) dengan Mode Simulasi (Rule-Based) sebagai fallback,
  pola yang sama dengan AI Signal & Analysis
- Simulator Payout: input stake & persentase payout platform, langsung lihat potensi
  profit/loss

## Instalasi

```bash
npm install
cp .env.example .env.local
npm run dev
```

Buka http://localhost:3000

`.env.local` boleh dikosongkan — fitur AI Signal & Post-Mortem tetap berjalan lewat Mode
Simulasi (Rule-Based). Isi salah satu dari `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, atau
`GEMINI_API_KEY` untuk mengaktifkan analisis berbasis LLM sungguhan.

## Catatan
- Angka minimal notional order per pair (mis. BTC/USDT ≈ $50+, SOL/USDT ≈ $6) bersifat
  indikatif untuk simulasi. Selalu cek halaman "Trading Rules" resmi Binance Futures untuk
  nilai yang berlaku saat ini sebelum submit order sungguhan.
- Jurnal Trade dan Research Log murni tersimpan di localStorage browser -- tidak terhubung
  ke akun Binance mana pun.
- Rekomendasi leverage, ukuran posisi, dan diagnosis adalah alat bantu analisis pribadi,
  bukan nasihat keuangan.

## Disclaimer
Sinyal AI dan panduan eksekusi pada aplikasi ini adalah alat bantu analisis pribadi,
bukan nasihat keuangan dan bukan jaminan profit.
