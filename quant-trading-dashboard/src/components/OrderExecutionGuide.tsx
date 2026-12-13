'use client';

import { useMemo, useState } from 'react';
import { Copy, Check, ArrowUpCircle, ArrowDownCircle, AlertTriangle, Info } from 'lucide-react';
import { useTradingStore } from '@/store/useTradingStore';
import TradeJournalQuickLog from './TradeJournalQuickLog';

interface OrderExecutionGuideProps {
  livePrice: number;
}

type TpChoice = 'TP1' | 'TP2';
type OrderType = 'MARKET' | 'LIMIT';

const LEVERAGE_OPTIONS = [20, 10, 5, 3];
const SAFETY_MULTIPLIER = 2.2;
const MAX_MARGIN_RATIO = 0.85;
const DEFAULT_MIN_NOTIONAL = 6;
const PREFERRED_MIN_ORDER = 8;
const BTC_SMALL_CAPITAL_THRESHOLD = 15;

// Perkiraan minimal notional order Binance Futures per simbol.
// Angka ini bersifat umum/indikatif untuk kebutuhan simulasi -- selalu cek halaman
// "Trading Rules" resmi Binance Futures untuk nilai minimal order yang berlaku saat ini.
const MIN_NOTIONAL_BY_SYMBOL: Record<string, number> = {
  BTCUSDT: 50,
  ETHUSDT: 20,
  BNBUSDT: 10,
  SOLUSDT: 6,
  XRPUSDT: 5,
  DOGEUSDT: 5,
};

// Estimasi waktu tunggu setup berdasarkan timeframe chart aktif.
const WAIT_TIME_ESTIMATE: Record<string, string> = {
  '1m': '5–15 menit',
  '5m': '15–45 menit',
  '15m': '2–6 jam',
  '1h': '6–24 jam',
  '4h': '1–3 hari',
  '1d': '1–3 hari',
};

function pickLeverage(slDistancePct: number): { leverage: number; isRisky: boolean } {
  for (const lev of LEVERAGE_OPTIONS) {
    if (1 / lev >= slDistancePct * SAFETY_MULTIPLIER) {
      return { leverage: lev, isRisky: false };
    }
  }
  // Bahkan leverage paling kecil pun belum memenuhi margin keamanan 2.2x
  return { leverage: LEVERAGE_OPTIONS[LEVERAGE_OPTIONS.length - 1], isRisky: true };
}

function determineOrderType(
  signal: 'BUY' | 'SELL',
  entry: number,
  livePrice: number,
  tp1: number
): { type: OrderType; reason: string } {
  const diff = livePrice - entry;
  const absDiffPct = entry !== 0 ? Math.abs(diff) / entry : 0;
  const isBuy = signal === 'BUY';

  // Apakah harga sudah bergerak melewati entry ke arah target (bukan sekadar mepet)?
  const movedTowardTarget = isBuy ? diff > 0 : diff < 0;
  const distanceToTp1 = Math.abs(tp1 - entry);
  const movedDistance = Math.abs(diff);
  const overshootSignificant =
    movedTowardTarget && distanceToTp1 > 0 && movedDistance >= 0.5 * distanceToTp1;

  if (absDiffPct <= 0.0015 || overshootSignificant) {
    return { type: 'MARKET', reason: 'Harga sudah masuk area entry, langsung eksekusi.' };
  }

  // Masih menunggu koreksi balik ke titik entry AI
  if (isBuy && livePrice > entry) {
    return { type: 'LIMIT', reason: 'Antre di harga entry AI.' };
  }
  if (!isBuy && livePrice < entry) {
    return { type: 'LIMIT', reason: 'Antre di harga entry AI.' };
  }

  // Harga live sudah lebih baik dari entry (untuk BUY: live < entry; untuk SELL: live > entry)
  return { type: 'MARKET', reason: 'Harga sudah masuk area entry, langsung eksekusi.' };
}

// Format tampilan & nilai yang di-copy untuk field HARGA (Entry/TP/SL): angka mentah
// TANPA pemisah ribuan, supaya aman ditempel ke kolom harga aplikasi Binance.
function formatRawPrice(value: number): string {
  const decimals = Math.abs(value) >= 100 ? 2 : 4;
  let str = value.toFixed(decimals);
  if (str.includes('.')) {
    str = str.replace(/0+$/, '').replace(/\.$/, '');
  }
  return str;
}

// Format khusus untuk ringkasan (Margin/Profit/Loss) -- boleh pakai pemisah ribuan
// karena nilai ini TIDAK pernah ditempel ke kolom input Binance.
function formatSummaryUSD(value: number): string {
  return value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function OrderExecutionGuide({ livePrice }: OrderExecutionGuideProps) {
  const { activeSymbol, timeframe, latestSignal } = useTradingStore();

  const [modal, setModal] = useState(5);
  const [riskPercent, setRiskPercent] = useState(2);
  const [tpChoice, setTpChoice] = useState<TpChoice>('TP1');
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [hasOpenPosition, setHasOpenPosition] = useState(false);

  function handleCopy(field: string, value: string) {
    if (!value) return;
    navigator.clipboard
      .writeText(value)
      .then(() => {
        setCopiedField(field);
        setTimeout(() => setCopiedField((f) => (f === field ? null : f)), 1500);
      })
      .catch(() => {
        // abaikan jika clipboard tidak tersedia (mis. konteks http non-secure)
      });
  }

  const plan = useMemo(() => {
    if (!latestSignal || latestSignal.signal === 'HOLD' || !livePrice) return null;

    const { signal, entry, sl, tp1, tp2 } = latestSignal;
    const selectedTp = tpChoice === 'TP1' ? tp1 : tp2;
    const slDistancePct = entry !== 0 ? Math.abs(entry - sl) / entry : 0;
    const tpDistancePct = entry !== 0 ? Math.abs(selectedTp - entry) / entry : 0;
    const actualRR = slDistancePct > 0 ? tpDistancePct / slDistancePct : 0;

    const { leverage, isRisky } = pickLeverage(slDistancePct);
    const orderType = determineOrderType(signal, entry, livePrice, tp1);
    const waitEstimate = WAIT_TIME_ESTIMATE[timeframe] ?? '-';

    const riskAmount = modal * (riskPercent / 100);
    const idealPosition = slDistancePct > 0 ? riskAmount / slDistancePct : 0;
    const maxAllowedByMargin = MAX_MARGIN_RATIO * modal * leverage;
    const minNotional = MIN_NOTIONAL_BY_SYMBOL[activeSymbol.symbol] ?? DEFAULT_MIN_NOTIONAL;

    let jumlahUSDT = Math.min(idealPosition, maxAllowedByMargin);
    let insufficientCapital = false;

    if (jumlahUSDT < minNotional) {
      const target = Math.min(Math.max(minNotional, PREFERRED_MIN_ORDER), maxAllowedByMargin);
      if (target >= minNotional) {
        jumlahUSDT = target;
      } else if (maxAllowedByMargin >= minNotional) {
        jumlahUSDT = minNotional;
      } else {
        insufficientCapital = true;
        jumlahUSDT = maxAllowedByMargin;
      }
    }

    const isBtcSmallCapitalWarning =
      activeSymbol.symbol === 'BTCUSDT' && modal <= BTC_SMALL_CAPITAL_THRESHOLD;

    const marginCost = leverage > 0 ? jumlahUSDT / leverage : 0;
    const potentialProfit = jumlahUSDT * tpDistancePct;
    const potentialLoss = jumlahUSDT * slDistancePct;

    return {
      signal,
      entry,
      sl,
      selectedTp,
      leverage,
      isRisky,
      orderType,
      waitEstimate,
      jumlahUSDT,
      marginCost,
      potentialProfit,
      potentialLoss,
      insufficientCapital,
      isBtcSmallCapitalWarning,
      minNotional,
      slDistancePct,
      actualRR,
    };
  }, [latestSignal, livePrice, modal, riskPercent, tpChoice, activeSymbol.symbol, timeframe]);

  return (
    <div className="rounded-lg border border-[#2B3139] bg-[#1E2329] p-4">
      <h2 className="mb-4 text-sm font-semibold text-white">
        Panduan Eksekusi Order (Binance Futures)
      </h2>

      {/* Input Pengguna */}
      <div className="mb-4 grid grid-cols-2 gap-3">
        <div>
          <label className="mb-1 block text-xs text-gray-500">Modal Tersedia (USDT)</label>
          <input
            type="number"
            value={modal}
            min={0}
            onChange={(e) => setModal(Number(e.target.value))}
            className="w-full rounded-md border border-[#2B3139] bg-[#0B0E11] px-3 py-2 text-sm text-white outline-none focus:border-[#0ECB81]"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs text-gray-500">Risiko per Trade (%)</label>
          <input
            type="number"
            value={riskPercent}
            min={0.1}
            max={100}
            step={0.1}
            onChange={(e) => setRiskPercent(Number(e.target.value))}
            className="w-full rounded-md border border-[#2B3139] bg-[#0B0E11] px-3 py-2 text-sm text-white outline-none focus:border-[#0ECB81]"
          />
          <div className="mt-1.5 flex gap-1.5">
            {[1, 2, 5].map((pct) => (
              <button
                key={pct}
                onClick={() => setRiskPercent(pct)}
                className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                  riskPercent === pct
                    ? 'bg-[#0ECB81] text-black'
                    : 'bg-[#0B0E11] text-gray-400 hover:text-white'
                }`}
              >
                {pct}%
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="mb-4">
        <label className="mb-1 block text-xs text-gray-500">Target Profit</label>
        <div className="flex gap-1.5">
          {(['TP1', 'TP2'] as TpChoice[]).map((opt) => (
            <button
              key={opt}
              onClick={() => setTpChoice(opt)}
              className={`flex-1 rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors ${
                tpChoice === opt
                  ? 'border-[#0ECB81] bg-[#0ECB81]/15 text-[#0ECB81]'
                  : 'border-[#2B3139] text-gray-400 hover:text-white'
              }`}
            >
              {opt === 'TP1' ? 'TP 1' : 'TP 2'}
            </button>
          ))}
        </div>
      </div>

      {/* Output Otomatis */}
      {!latestSignal || latestSignal.signal === 'HOLD' ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#2B3139] bg-[#0B0E11] px-3 py-2">
            <span className="text-xs text-gray-400">Status posisi kamu saat ini</span>
            <div className="flex gap-1.5">
              <button
                onClick={() => setHasOpenPosition(false)}
                className={`rounded px-2 py-1 text-[11px] font-medium ${
                  !hasOpenPosition
                    ? 'bg-[#0ECB81] text-black'
                    : 'bg-[#1E2329] text-gray-400 hover:text-white'
                }`}
              >
                Belum ada posisi
              </button>
              <button
                onClick={() => setHasOpenPosition(true)}
                className={`rounded px-2 py-1 text-[11px] font-medium ${
                  hasOpenPosition
                    ? 'bg-[#0ECB81] text-black'
                    : 'bg-[#1E2329] text-gray-400 hover:text-white'
                }`}
              >
                Sedang ada posisi
              </button>
            </div>
          </div>
          <p className="rounded-md bg-[#0B0E11] p-2.5 text-xs text-gray-400">
            {hasOpenPosition
              ? 'Biarkan posisi aktifmu tetap berjalan sesuai TP/SL yang sudah terpasang. Tutup manual hanya jika sinyal berbalik arah berlawanan (misal sedang Short lalu muncul sinyal BUY kuat).'
              : 'Tahan dulu, jangan buka order baru. Tunggu sinyal BUY atau SELL muncul.'}
          </p>
        </div>
      ) : !plan ? (
        <p className="text-xs text-gray-500">Menunggu data harga live...</p>
      ) : (
        <div className="space-y-4">
          {/* 1. Arah & Mode Margin */}
          <Step number={1} title="Arah Posisi & Mode Margin">
            <div className="flex flex-wrap items-center gap-2">
              {plan.signal === 'BUY' ? (
                <span className="flex items-center gap-1.5 rounded-md border border-[#0ECB81]/40 bg-[#0ECB81]/15 px-3 py-1.5 text-sm font-bold text-[#0ECB81]">
                  <ArrowUpCircle size={16} /> BELI / LONG
                </span>
              ) : (
                <span className="flex items-center gap-1.5 rounded-md border border-[#F6465D]/40 bg-[#F6465D]/15 px-3 py-1.5 text-sm font-bold text-[#F6465D]">
                  <ArrowDownCircle size={16} /> JUAL / SHORT
                </span>
              )}
              <span className="rounded-md border border-[#2B3139] px-2 py-1 text-xs text-gray-300">
                Mode: <strong className="text-white">Isolated</strong>
              </span>
            </div>
            <p className="mt-1.5 text-[11px] text-gray-500">
              Jika terkunci di Cross, ketuk ikon &quot;M&quot; di kanan leverage lalu ubah ke
              Single-Asset (&quot;S&quot;).
            </p>
          </Step>

          {/* 2. Jenis Order */}
          <Step number={2} title="Jenis Order">
            <span
              className={`inline-block rounded-md px-3 py-1.5 text-sm font-bold ${
                plan.orderType.type === 'MARKET'
                  ? 'bg-[#F0B90B]/15 text-[#F0B90B]'
                  : 'bg-blue-500/15 text-blue-400'
              }`}
            >
              {plan.orderType.type === 'MARKET' ? 'Market Order' : 'Limit Order'}
            </span>
            <p className="mt-1.5 text-[11px] text-gray-500">{plan.orderType.reason}</p>
          </Step>

          {/* 3. Leverage & Estimasi Durasi */}
          <Step number={3} title="Rekomendasi Leverage & Estimasi Durasi">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-block rounded-md bg-[#0B0E11] px-3 py-1.5 text-base font-bold text-[#0ECB81]">
                {plan.leverage}x
              </span>
              <span className="rounded-md border border-[#2B3139] px-2 py-1 text-xs text-gray-300">
                Estimasi tunggu: <strong className="text-white">{plan.waitEstimate}</strong>
              </span>
            </div>
            <p className="mt-1.5 text-[11px] text-gray-500">
              Jarak Stop Loss ≈ {(plan.slDistancePct * 100).toFixed(2)}% dari entry. Leverage ini
              dipilih agar jarak likuidasi kira-kira {SAFETY_MULTIPLIER}x lebih jauh daripada Stop
              Loss. Estimasi durasi mengacu pada timeframe chart aktif ({timeframe}).
            </p>
            {plan.isRisky && (
              <p className="mt-1 flex items-center gap-1 text-[11px] text-[#F6465D]">
                <AlertTriangle size={12} /> Jarak SL cukup lebar, bahkan leverage 3x berisiko lebih
                tinggi dari biasanya. Pertimbangkan ukuran posisi lebih kecil.
              </p>
            )}
          </Step>

          {/* 4. Isi Kolom Order */}
          <Step number={4} title="Isi Kolom Order">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <FieldWithCopy
                label="Harga (USDT)"
                value={plan.orderType.type === 'LIMIT' ? formatRawPrice(plan.entry) : null}
                placeholder="Otomatis (Harga Pasar)"
                copyKey="price"
                rawValue={plan.orderType.type === 'LIMIT' ? formatRawPrice(plan.entry) : ''}
                copiedField={copiedField}
                onCopy={handleCopy}
              />
              <FieldWithCopy
                label="Jumlah (USDT)"
                value={plan.jumlahUSDT.toFixed(2)}
                copyKey="amount"
                rawValue={plan.jumlahUSDT.toFixed(2)}
                copiedField={copiedField}
                onCopy={handleCopy}
              />
            </div>

            {plan.isBtcSmallCapitalWarning ? (
              <div className="mt-2 flex gap-2 rounded-md border border-[#F0B90B]/40 bg-[#F0B90B]/10 p-2 text-[11px] text-[#F0B90B]">
                <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                <span>
                  Minimal order BTCUSDT (~$50+) terlalu besar untuk modal saat ini dan berisiko
                  menggerus saldo jika kena SL. Disarankan pakai koin dengan minimal order kecil
                  seperti BNBUSDT, ETHUSDT, SOLUSDT, atau XRPUSDT.
                </span>
              </div>
            ) : plan.insufficientCapital ? (
              <div className="mt-2 flex gap-2 rounded-md border border-[#F0B90B]/40 bg-[#F0B90B]/10 p-2 text-[11px] text-[#F0B90B]">
                <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                <span>
                  Modal tidak cukup untuk minimal order pair ini (≈ ${plan.minNotional} USDT).
                  Gunakan koin dengan minimal order kecil seperti SOL/USDT, XRP/USDT, atau
                  DOGE/USDT.
                </span>
              </div>
            ) : null}
          </Step>

          {/* 5. TP / SL & Simulasi */}
          <Step number={5} title="Take Profit & Stop Loss">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <FieldWithCopy
                label={`Take Profit (${tpChoice === 'TP1' ? 'TP 1' : 'TP 2'})`}
                value={formatRawPrice(plan.selectedTp)}
                copyKey="tp"
                rawValue={formatRawPrice(plan.selectedTp)}
                copiedField={copiedField}
                onCopy={handleCopy}
                valueClassName="text-[#0ECB81]"
              />
              <FieldWithCopy
                label="Stop Loss"
                value={formatRawPrice(plan.sl)}
                copyKey="sl"
                rawValue={formatRawPrice(plan.sl)}
                copiedField={copiedField}
                onCopy={handleCopy}
                valueClassName="text-[#F6465D]"
              />
            </div>
            <p className="mt-1.5 text-[11px] text-gray-500">
              Masukkan angka penuh tanpa titik ribuan (contoh: 51081 atau 51081.5).
            </p>

            <div className="mt-3 grid grid-cols-2 gap-2 text-center text-xs sm:grid-cols-4">
              <div className="rounded-md bg-[#0B0E11] p-2">
                <p className="text-[10px] text-gray-500">Margin Terpakai</p>
                <p className="font-semibold text-white">${formatSummaryUSD(plan.marginCost)}</p>
              </div>
              <div className="rounded-md bg-[#0B0E11] p-2">
                <p className="text-[10px] text-gray-500">Potensi Profit</p>
                <p className="font-semibold text-[#0ECB81]">
                  +${formatSummaryUSD(plan.potentialProfit)}
                </p>
              </div>
              <div className="rounded-md bg-[#0B0E11] p-2">
                <p className="text-[10px] text-gray-500">Potensi Loss</p>
                <p className="font-semibold text-[#F6465D]">
                  -${formatSummaryUSD(plan.potentialLoss)}
                </p>
              </div>
              <div className="rounded-md bg-[#0B0E11] p-2">
                <p className="text-[10px] text-gray-500">Risk:Reward</p>
                <p className="font-semibold text-white">1 : {plan.actualRR.toFixed(2)}</p>
              </div>
            </div>
          </Step>

          <p className="flex items-start gap-1.5 text-[10px] text-gray-600">
            <Info size={12} className="mt-0.5 shrink-0" />
            Panduan ini bersifat estimasi berdasarkan sinyal AI &amp; input Anda, bukan jaminan
            eksekusi atau hasil akhir. Harga live dapat berubah sebelum order dikirim.
          </p>

          <TradeJournalQuickLog
            symbol={activeSymbol}
            timeframe={timeframe}
            direction={plan.signal}
            entry={plan.entry}
            tp={plan.selectedTp}
            sl={plan.sl}
            leverage={plan.leverage}
            amountUsdt={plan.jumlahUSDT}
            confidence={latestSignal.confidence}
          />
        </div>
      )}
    </div>
  );
}

function Step({
  number,
  title,
  children,
}: {
  number: number;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="border-l-2 border-[#2B3139] pl-3">
      <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-gray-300">
        <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#0ECB81] text-[10px] font-bold text-black">
          {number}
        </span>
        {title}
      </p>
      {children}
    </div>
  );
}

function FieldWithCopy({
  label,
  value,
  placeholder,
  copyKey,
  rawValue,
  copiedField,
  onCopy,
  valueClassName = 'text-white',
}: {
  label: string;
  value: string | null;
  placeholder?: string;
  copyKey: string;
  rawValue: string;
  copiedField: string | null;
  onCopy: (field: string, value: string) => void;
  valueClassName?: string;
}) {
  const isCopied = copiedField === copyKey;
  const canCopy = value !== null && rawValue !== '';

  return (
    <div className="rounded-md bg-[#0B0E11] p-2">
      <p className="text-[10px] text-gray-500">{label}</p>
      <div className="flex items-center justify-between gap-2">
        <p className={`text-sm font-semibold ${value === null ? 'text-gray-500' : valueClassName}`}>
          {value ?? placeholder}
        </p>
        {canCopy && (
          <button
            onClick={() => onCopy(copyKey, rawValue)}
            className="shrink-0 rounded p-1 text-gray-500 hover:bg-[#2B3139] hover:text-white"
            title="Copy"
          >
            {isCopied ? <Check size={13} className="text-[#0ECB81]" /> : <Copy size={13} />}
          </button>
        )}
      </div>
    </div>
  );
}
