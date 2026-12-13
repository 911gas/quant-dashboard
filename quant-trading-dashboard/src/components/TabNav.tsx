'use client';

import { LayoutDashboard, BookOpen, FlaskConical, Activity, Target } from 'lucide-react';

export type TabKey = 'dashboard' | 'journal' | 'research' | 'backtest' | 'binary';

interface TabNavProps {
  active: TabKey;
  onChange: (tab: TabKey) => void;
}

const TABS: { key: TabKey; label: string; icon: typeof LayoutDashboard }[] = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { key: 'journal', label: 'Jurnal Trade', icon: BookOpen },
  { key: 'research', label: 'Research Log', icon: FlaskConical },
  { key: 'backtest', label: 'Backtest', icon: Activity },
  { key: 'binary', label: 'Binary Options', icon: Target },
];

export default function TabNav({ active, onChange }: TabNavProps) {
  return (
    <div className="flex gap-1 overflow-x-auto rounded-lg border border-[#2B3139] bg-[#1E2329] p-1">
      {TABS.map(({ key, label, icon: Icon }) => (
        <button
          key={key}
          onClick={() => onChange(key)}
          className={`flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-2 text-xs font-semibold transition-colors ${
            active === key
              ? 'bg-[#0ECB81] text-black'
              : 'text-gray-400 hover:bg-[#2B3139] hover:text-white'
          }`}
        >
          <Icon size={14} />
          {label}
        </button>
      ))}
    </div>
  );
}
