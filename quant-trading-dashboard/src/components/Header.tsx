'use client';

import { ChevronDown, Wifi, WifiOff } from 'lucide-react';
import { useState } from 'react';
import { SUPPORTED_SYMBOLS } from '@/lib/binance';
import { useTradingStore } from '@/store/useTradingStore';

interface HeaderProps {
  isConnected: boolean;
}

export default function Header({ isConnected }: HeaderProps) {
  const { activeSymbol, setActiveSymbol } = useTradingStore();
  const [isOpen, setIsOpen] = useState(false);

  return (
    <header className="flex items-center justify-between border-b border-[#2B3139] bg-[#0B0E11] px-4 py-3 md:px-6">
      <div className="flex items-center gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-md bg-gradient-to-br from-[#0ECB81] to-[#0a9b63] font-bold text-black">
          Q
        </div>
        <div>
          <h1 className="text-sm font-semibold text-white md:text-base">
            Quant Trading Dashboard
          </h1>
          <p className="text-xs text-gray-500">Personal AI-Assisted Terminal</p>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <div className="relative">
          <button
            onClick={() => setIsOpen((v) => !v)}
            className="flex items-center gap-2 rounded-md border border-[#2B3139] bg-[#1E2329] px-3 py-2 text-sm font-medium text-white hover:border-[#0ECB81]/50"
          >
            {activeSymbol.label}
            <ChevronDown size={16} className="text-gray-400" />
          </button>
          {isOpen && (
            <div className="absolute right-0 z-20 mt-1 w-40 overflow-hidden rounded-md border border-[#2B3139] bg-[#1E2329] shadow-xl">
              {SUPPORTED_SYMBOLS.map((opt) => (
                <button
                  key={opt.symbol}
                  onClick={() => {
                    setActiveSymbol(opt);
                    setIsOpen(false);
                  }}
                  className={`block w-full px-3 py-2 text-left text-sm hover:bg-[#2B3139] ${
                    opt.symbol === activeSymbol.symbol ? 'text-[#0ECB81]' : 'text-gray-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="hidden items-center gap-1.5 rounded-md border border-[#2B3139] px-2.5 py-1.5 text-xs md:flex">
          {isConnected ? (
            <>
              <Wifi size={14} className="text-[#0ECB81]" />
              <span className="text-[#0ECB81]">Live</span>
            </>
          ) : (
            <>
              <WifiOff size={14} className="text-[#F6465D]" />
              <span className="text-[#F6465D]">Terputus</span>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
