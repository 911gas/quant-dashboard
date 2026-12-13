'use client';

import { useMemo, useState } from 'react';
import { Calculator } from 'lucide-react';
import { AISignalResult } from '@/lib/types';
import { useTradingStore } from '@/store/useTradingStore';

interface PositionSizeCalculatorProps {
  latestSignal: AISignalResult | null;
}

export default function PositionSizeCalculator({ latestSignal }: PositionSizeCalculatorProps) {
  const { activeSymbol } = useTradingStore();
  const [capital, setCapital] = useState(1000);
  const [riskPercent, setRiskPercent] = useState(1);

  const calculation = useMemo(() => {
    if (!latestSignal || latestSignal.signal === 'HOLD') return null;

    const riskAmount = (capital * riskPercent) / 100;
    const slDistance = Math.abs(latestSignal.entry - latestSignal.sl);
    if (slDistance === 0) return null;

    const positionSizeInAsset = riskAmount / slDistance;
    const positionValue = positionSizeInAsset * latestSignal.entry;

    return { riskAmount, positionSizeInAsset, positionValue, slDistance };
  }, [capital, riskPercent, latestSignal]);

  return (
    <div className="rounded-lg border border-[#2B3139] bg-[#1E2329] p-4">
      <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold text-white">
        <Calculator size={16} className="text-[#0ECB81]" />
        Position Sizing Calculator
      </h2>

      <div className="mb-4 grid grid-cols-2 gap-3">
        <div>
          <label className="mb-1 block text-xs text-gray-500">Modal ($)</label>
          <input
            type="number"
            value={capital}
            min={0}
            onChange={(e) => setCapital(Number(e.target.value))}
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
        </div>
      </div>

      {!latestSignal || latestSignal.signal === 'HOLD' ? (
        <p className="text-xs text-gray-500">
          Jalankan &quot;Analyze Now&quot; dan dapatkan sinyal BUY/SELL untuk menghitung ukuran posisi secara
          otomatis berdasarkan jarak Entry ke Stop Loss.
        </p>
      ) : calculation ? (
        <div className="grid grid-cols-2 gap-3 text-sm">
          <div className="rounded-md bg-[#0B0E11] p-2">
            <p className="text-[10px] text-gray-500">Risiko ($)</p>
            <p className="font-semibold text-[#F6465D]">{calculation.riskAmount.toFixed(2)}</p>
          </div>
          <div className="rounded-md bg-[#0B0E11] p-2">
            <p className="text-[10px] text-gray-500">Jarak Entry-SL</p>
            <p className="font-semibold text-white">{calculation.slDistance.toFixed(4)}</p>
          </div>
          <div className="rounded-md bg-[#0B0E11] p-2">
            <p className="text-[10px] text-gray-500">Ukuran Posisi ({activeSymbol.baseAsset})</p>
            <p className="font-semibold text-[#0ECB81]">
              {calculation.positionSizeInAsset.toFixed(6)}
            </p>
          </div>
          <div className="rounded-md bg-[#0B0E11] p-2">
            <p className="text-[10px] text-gray-500">Nilai Posisi ($)</p>
            <p className="font-semibold text-white">{calculation.positionValue.toFixed(2)}</p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
