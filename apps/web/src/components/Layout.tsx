import type { ReactNode } from 'react';
import {
  Activity,
  ArrowUpRight,
  Database,
  Scale,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Wrench,
} from 'lucide-react';
import { DEMO_USER_ID } from '../lib/api';
import { formatMinor } from '../lib/money';
import type { ConsoleTab, InvariantsReport, UserBalance } from '../lib/types';

interface LayoutProps {
  activeTab: ConsoleTab;
  onTabChange: (tab: ConsoleTab) => void;
  useMock: boolean;
  onToggleMock: () => void;
  backendOnline: boolean;
  balances: UserBalance[];
  invariants: InvariantsReport | null;
  pendingApprovalCount: number;
  unknownCount: number;
  children: ReactNode;
}

const NAV_ITEMS: Array<{ id: ConsoleTab; label: string; shortLabel: string; icon: typeof ArrowUpRight }> = [
  { id: 'withdraw', label: 'Withdraw', shortLabel: 'Withdraw', icon: ArrowUpRight },
  { id: 'activity', label: 'Activity & Timeline', shortLabel: 'Activity', icon: Activity },
  { id: 'ops', label: 'Ops & Approvals', shortLabel: 'Ops', icon: Wrench },
  { id: 'ledger', label: 'Ledger & Invariants', shortLabel: 'Ledger', icon: Scale },
];

export function Layout({
  activeTab,
  onTabChange,
  useMock,
  onToggleMock,
  backendOnline,
  balances,
  invariants,
  pendingApprovalCount,
  unknownCount,
  children,
}: LayoutProps) {
  const conservationPassed = invariants ? invariants.conservation_passed : true;

  return (
    <div className="min-h-screen flex flex-col bg-[#0B0E14] text-slate-200 overflow-x-hidden">
      {/* Persistent Header Status Bar */}
      <header className="sticky top-0 z-30 border-b border-[#1E2433] bg-[#12161F]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 lg:px-6">
          {/* Brand + Active User */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-[#3B82F6] to-[#1D4ED8] text-white font-mono text-xs font-bold shrink-0 shadow-lg shadow-blue-900/30">
              HW
            </div>
            <div className="min-w-0">
              <h1 className="text-sm font-semibold tracking-tight text-slate-100 truncate">
                Hot Wallet Withdrawal Console
              </h1>
              <div className="flex items-center gap-2 text-[11px] font-mono text-slate-400">
                <span className="inline-flex items-center gap-1">
                  <UserCheck className="h-3 w-3 text-[#3B82F6]" />
                  {DEMO_USER_ID}
                </span>
              </div>
            </div>
          </div>

          {/* Quick Asset Summary Pills */}
          <div className="hidden xl:flex items-center gap-2">
            {balances.map((b) => (
              <div
                key={b.asset}
                className="flex items-center gap-2 rounded-lg border border-[#1E2433] bg-[#0B0E14] px-2.5 py-1 font-mono text-[11px] tabular-nums"
              >
                <span className="font-semibold text-slate-200">{b.asset}</span>
                <span className="text-[#10B981]">
                  {formatMinor(b.available_minor, b.asset, { maxFractionDigits: b.asset === 'BTC' ? 4 : 2 })}
                </span>
                <span className="text-slate-600">/</span>
                <span className="text-[#F59E0B]" title="Held balance">
                  {formatMinor(b.held_minor, b.asset, { maxFractionDigits: b.asset === 'BTC' ? 4 : 2 })}
                </span>
              </div>
            ))}
          </div>

          {/* Right Status Controls */}
          <div className="flex items-center gap-2.5">
            {/* Global Conservation Invariant Badge */}
            <button
              type="button"
              onClick={() => onTabChange('ledger')}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[11px] font-medium whitespace-nowrap transition-colors ${
                conservationPassed
                  ? 'border-[#10B981]/35 bg-[#10B981]/10 text-[#10B981] hover:bg-[#10B981]/15'
                  : 'border-[#EF4444]/40 bg-[#EF4444]/15 text-[#EF4444] animate-pulse'
              }`}
              title="Click to inspect Ledger & Invariants"
            >
              {conservationPassed ? (
                <ShieldCheck className="h-3.5 w-3.5" />
              ) : (
                <ShieldAlert className="h-3.5 w-3.5" />
              )}
              <span>∑ Debits + ∑ Credits = {invariants ? invariants.net_imbalance_minor : '0'}</span>
            </button>

            {/* Backend Connection / Mock Mode Toggle */}
            <button
              type="button"
              onClick={onToggleMock}
              className={`inline-flex items-center gap-2 rounded-lg border px-2.5 py-1 text-[11px] font-mono font-medium transition-colors whitespace-nowrap ${
                useMock
                  ? 'border-[#A855F7]/40 bg-[#A855F7]/10 text-[#C084FC] hover:bg-[#A855F7]/20'
                  : backendOnline
                  ? 'border-[#10B981]/40 bg-[#10B981]/10 text-[#10B981] hover:bg-[#10B981]/20'
                  : 'border-[#EF4444]/40 bg-[#EF4444]/10 text-[#EF4444] hover:bg-[#EF4444]/20'
              }`}
              title="Toggle between Live API and browser Demo / Offline Mock Mode"
            >
              <Database className="h-3 w-3" />
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  useMock ? 'bg-[#A855F7]' : backendOnline ? 'bg-[#10B981]' : 'bg-[#EF4444]'
                }`}
              />
              <span>{useMock ? 'Mock Mode' : backendOnline ? 'Live API' : 'API Offline'}</span>
            </button>
          </div>
        </div>

        {/* Navigation Tab Bar */}
        <div className="border-t border-[#1E2433] bg-[#0B0E14]/60">
          <div className="mx-auto flex max-w-[1440px] items-center justify-between px-4 lg:px-6">
            <nav className="flex items-center gap-1 overflow-x-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                const opsBadge = item.id === 'ops' ? pendingApprovalCount + unknownCount : 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onTabChange(item.id)}
                    className={`relative flex items-center gap-2 border-b-2 px-3.5 py-2.5 text-xs font-medium whitespace-nowrap transition-colors ${
                      active
                        ? 'border-[#3B82F6] text-slate-100'
                        : 'border-transparent text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Icon className={`h-3.5 w-3.5 ${active ? 'text-[#3B82F6]' : 'text-slate-500'}`} />
                    <span className="hidden sm:inline">{item.label}</span>
                    <span className="sm:hidden">{item.shortLabel}</span>
                    {opsBadge > 0 && (
                      <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#F59E0B]/20 px-1 font-mono text-[10px] font-semibold text-[#F59E0B]">
                        {opsBadge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            {/* Compact balance pill strip for smaller laptop screens */}
            <div className="hidden md:flex xl:hidden items-center gap-2 font-mono text-[10px] tabular-nums text-slate-400">
              {balances.map((b) => (
                <span key={b.asset} className="whitespace-nowrap">
                  <strong className="text-slate-200">{b.asset}:</strong>{' '}
                  <span className="text-[#10B981]">
                    {formatMinor(b.available_minor, b.asset, { maxFractionDigits: b.asset === 'BTC' ? 4 : 2 })}
                  </span>
                </span>
              ))}
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-5 lg:px-6">{children}</main>
    </div>
  );
}
