import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { formatMinor, formatMinorInteger } from '../lib/money';
import type { InvariantsReport, JournalEntry } from '../lib/types';

interface LedgerTabProps {
  invariants: InvariantsReport | null;
  journals: JournalEntry[];
  loading: boolean;
  onCopy: (text: string, label?: string) => void;
}

const PAGE_SIZE = 8;

const JOURNAL_TYPE_STYLES: Record<string, string> = {
  WITHDRAWAL_HOLD: 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/30',
  WITHDRAWAL_SETTLE: 'bg-[#10B981]/15 text-[#10B981] border-[#10B981]/30',
  WITHDRAWAL_RELEASE: 'bg-[#3B82F6]/15 text-[#3B82F6] border-[#3B82F6]/30',
  DEPOSIT_CREDIT: 'bg-[#A855F7]/15 text-[#C084FC] border-[#A855F7]/30',
};

export function LedgerTab({ invariants, journals, loading, onCopy }: LedgerTabProps) {
  const [expandedJournal, setExpandedJournal] = useState<string | null>(journals[0]?.journal_id ?? null);
  const [page, setPage] = useState(1);

  const totalPages = Math.max(1, Math.ceil(journals.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedJournals = journals.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <div className="space-y-5">
      {/* Global Conservation Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="terminal-panel p-4">
          <p className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
            Total Debits (minor)
          </p>
          <p className="mt-2 font-mono text-base font-bold tabular-nums text-[#EF4444]">
            {invariants ? formatMinorInteger(invariants.total_debits_minor) : '—'}
          </p>
          <p className="mt-1 text-[10px] text-slate-500">Direction -1 across all legs</p>
        </div>

        <div className="terminal-panel p-4">
          <p className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
            Total Credits (minor)
          </p>
          <p className="mt-2 font-mono text-base font-bold tabular-nums text-[#10B981]">
            {invariants ? formatMinorInteger(invariants.total_credits_minor, true) : '—'}
          </p>
          <p className="mt-1 text-[10px] text-slate-500">Direction +1 across all legs</p>
        </div>

        <div
          className={`terminal-panel p-4 border ${
            invariants?.net_imbalance_minor === '0'
              ? 'border-[#10B981]/35'
              : invariants
              ? 'border-[#EF4444]/50'
              : 'border-[#1E2433]'
          }`}
        >
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
              Net Imbalance (MUST BE 0)
            </p>
            {invariants?.net_imbalance_minor === '0' ? (
              <ShieldCheck className="h-4 w-4 text-[#10B981]" />
            ) : (
              <ShieldAlert className="h-4 w-4 text-[#EF4444]" />
            )}
          </div>
          <p
            className={`mt-2 font-mono text-xl font-bold tabular-nums ${
              invariants?.net_imbalance_minor === '0' ? 'text-[#10B981]' : 'text-[#EF4444]'
            }`}
          >
            {invariants ? invariants.net_imbalance_minor : '—'}
          </p>
          <p className="mt-1 text-[10px] text-slate-500">∑ Debits + ∑ Credits</p>
        </div>

        <div className="terminal-panel p-4 grid grid-cols-2 gap-3">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
              Neg. Balances
            </p>
            <p
              className={`mt-2 font-mono text-xl font-bold tabular-nums ${
                (invariants?.negative_balance_count ?? 0) === 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
              }`}
            >
              {invariants ? invariants.negative_balance_count : '—'}
            </p>
            <p className="text-[10px] text-slate-500">MUST BE 0</p>
          </div>
          <div className="border-l border-[#1E2433] pl-3">
            <p className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
              Unresolved UNK
            </p>
            <p
              className={`mt-2 font-mono text-xl font-bold tabular-nums ${
                (invariants?.unresolved_unknown_count ?? 0) === 0 ? 'text-[#10B981]' : 'text-[#F97316]'
              }`}
            >
              {invariants ? invariants.unresolved_unknown_count : '—'}
            </p>
            <p className="text-[10px] text-slate-500">UNKNOWN state</p>
          </div>
        </div>
      </div>

      {/* Per-asset Conservation Strip */}
      {invariants && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {invariants.by_asset.map((a) => (
            <div
              key={a.asset}
              className="rounded-lg border border-[#1E2433] bg-[#12161F] px-4 py-3 flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-slate-200">{a.asset}</span>
                  <span
                    className={`rounded-full border px-1.5 py-0.5 font-mono text-[9px] font-semibold ${
                      a.passed
                        ? 'border-[#10B981]/30 bg-[#10B981]/10 text-[#10B981]'
                        : 'border-[#EF4444]/40 bg-[#EF4444]/10 text-[#EF4444]'
                    }`}
                  >
                    {a.passed ? 'CONSERVED' : 'IMBALANCE'}
                  </span>
                </div>
                <p className="mt-1 font-mono text-[10px] text-slate-500 truncate tabular-nums">
                  Credits: {formatMinor(a.credits_minor, a.asset)} · Debits: {formatMinor(a.debits_minor, a.asset)}
                </p>
              </div>
              <span
                className={`font-mono text-xs font-semibold tabular-nums ${
                  a.passed ? 'text-[#10B981]' : 'text-[#EF4444]'
                }`}
              >
                Δ {a.net_imbalance_minor}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Snapshot vs Computed Reconciliation Table */}
      <section className="terminal-panel overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#1E2433] px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Snapshot vs. Computed Reconciliation
            </h2>
            <p className="text-[11px] text-slate-400">
              Compares <span className="font-mono text-slate-300">account_balances</span> snapshot against live <span className="font-mono text-slate-300">SUM(ledger_entries)</span>
            </p>
          </div>
          {invariants && (
            <span className="font-mono text-[10px] text-slate-500 tabular-nums">
              checked {new Date(invariants.checked_at).toLocaleTimeString()}
            </span>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#1E2433] bg-[#0B0E14]/60 font-mono text-[10px] uppercase tracking-wider text-slate-500">
                <th className="px-4 py-3 font-medium">Account</th>
                <th className="px-4 py-3 font-medium">Type</th>
                <th className="px-4 py-3 font-medium">Asset</th>
                <th className="px-4 py-3 font-medium text-right">Snapshot Avail</th>
                <th className="px-4 py-3 font-medium text-right">Computed Avail</th>
                <th className="px-4 py-3 font-medium text-right">Snapshot Held</th>
                <th className="px-4 py-3 font-medium text-right">Computed Held</th>
                <th className="px-4 py-3 font-medium text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E2433] font-mono text-[11px] tabular-nums">
              {loading && !invariants ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                    Computing ledger invariants...
                  </td>
                </tr>
              ) : (
                (invariants?.reconciliation ?? []).map((row) => (
                  <tr key={`${row.account_id}-${row.asset}`} className="hover:bg-[#161B26]/60">
                    <td className="px-4 py-2.5 text-slate-200 whitespace-nowrap">{row.account_id}</td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <span className="rounded bg-[#1E2433] px-1.5 py-0.5 text-[10px] text-slate-300">
                        {row.account_type}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-slate-300 font-semibold whitespace-nowrap">
                      {row.asset}
                    </td>
                    <td className="px-4 py-2.5 text-right text-slate-200 whitespace-nowrap">
                      {formatMinor(row.snapshot_available_minor, row.asset)}
                    </td>
                    <td className="px-4 py-2.5 text-right text-slate-300 whitespace-nowrap">
                      {formatMinor(row.computed_available_minor, row.asset)}
                    </td>
                    <td className="px-4 py-2.5 text-right text-[#F59E0B] whitespace-nowrap">
                      {formatMinor(row.snapshot_held_minor, row.asset)}
                    </td>
                    <td className="px-4 py-2.5 text-right text-slate-300 whitespace-nowrap">
                      {formatMinor(row.computed_held_minor, row.asset)}
                    </td>
                    <td className="px-4 py-2.5 text-center whitespace-nowrap">
                      {row.matched ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[#10B981]/30 bg-[#10B981]/10 px-2 py-0.5 text-[10px] font-semibold text-[#10B981]">
                          <CheckCircle2 className="h-3 w-3" />
                          MATCHED
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[#EF4444]/40 bg-[#EF4444]/15 px-2 py-0.5 text-[10px] font-semibold text-[#EF4444]">
                          <AlertTriangle className="h-3 w-3" />
                          DRIFT
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Journal-Grouped Double-Entry Viewer */}
      <section className="terminal-panel overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#1E2433] px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Double-Entry Journal Log ({journals.length})
            </h2>
            <p className="text-[11px] text-slate-400">
              Click a journal to inspect balanced debit (<span className="font-mono text-[#EF4444]">-1</span>) and credit (<span className="font-mono text-[#10B981]">+1</span>) legs
            </p>
          </div>
          <div className="flex items-center gap-2 font-mono text-[11px] text-slate-400">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded border border-[#2A3347] bg-[#0B0E14] p-1 hover:text-white disabled:opacity-40"
              aria-label="Previous page"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="tabular-nums">
              {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded border border-[#2A3347] bg-[#0B0E14] p-1 hover:text-white disabled:opacity-40"
              aria-label="Next page"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="divide-y divide-[#1E2433]">
          {pagedJournals.map((jrn) => {
            const isOpen = expandedJournal === jrn.journal_id;
            const badgeStyle = JOURNAL_TYPE_STYLES[jrn.journal_type] ?? 'bg-[#1E2433] text-slate-300 border-[#2A3347]';
            return (
              <div key={jrn.journal_id}>
                <button
                  type="button"
                  onClick={() => setExpandedJournal(isOpen ? null : jrn.journal_id)}
                  className="w-full flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-left hover:bg-[#161B26] transition-colors"
                >
                  <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                    {isOpen ? (
                      <ChevronDown className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    )}
                    <span className="font-mono text-xs font-semibold text-slate-100">
                      {jrn.journal_id}
                    </span>
                    <span className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold ${badgeStyle}`}>
                      {jrn.journal_type}
                    </span>
                    <span className="font-mono text-[11px] text-slate-300">{jrn.asset}</span>
                    <span className="text-xs text-slate-400 truncate max-w-md">{jrn.description}</span>
                  </div>
                  <div className="flex items-center gap-3 font-mono text-[10px] text-slate-500 shrink-0 tabular-nums">
                    <span>ref: {jrn.reference_id}</span>
                    <span>{new Date(jrn.created_at).toLocaleTimeString()}</span>
                  </div>
                </button>

                {isOpen && (
                  <div className="border-t border-[#1E2433] bg-[#0B0E14] px-5 py-3.5 space-y-3">
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-1 font-mono text-[10px] text-slate-400">
                      <button
                        type="button"
                        onClick={() => onCopy(jrn.idempotency_key, 'journal idempotency_key')}
                        className="inline-flex items-center gap-1 hover:text-slate-200"
                      >
                        <span>idempotency_key: {jrn.idempotency_key}</span>
                        <Copy className="h-3 w-3" />
                      </button>
                      <span>reference_id: {jrn.reference_id}</span>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left font-mono text-[11px]">
                        <thead>
                          <tr className="border-b border-[#1E2433] text-slate-500 text-[10px]">
                            <th className="py-1.5 pr-4 font-medium">Leg</th>
                            <th className="py-1.5 pr-4 font-medium">Account</th>
                            <th className="py-1.5 pr-4 font-medium">Type</th>
                            <th className="py-1.5 pr-4 font-medium">Bucket</th>
                            <th className="py-1.5 pr-4 font-medium">Dir</th>
                            <th className="py-1.5 text-right font-medium">Signed Amount ({jrn.asset})</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#1E2433]/60 tabular-nums">
                          {jrn.legs.map((leg) => (
                            <tr key={leg.leg_id}>
                              <td className="py-1.5 pr-4 text-slate-500">{leg.leg_id}</td>
                              <td className="py-1.5 pr-4 text-slate-200">{leg.account_id}</td>
                              <td className="py-1.5 pr-4 text-slate-400">{leg.account_type}</td>
                              <td className="py-1.5 pr-4 text-slate-400">{leg.bucket}</td>
                              <td className="py-1.5 pr-4">
                                <span
                                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                    leg.direction === 1
                                      ? 'bg-[#10B981]/15 text-[#10B981]'
                                      : 'bg-[#EF4444]/15 text-[#EF4444]'
                                  }`}
                                >
                                  {leg.direction === 1 ? '+1 CR' : '-1 DR'}
                                </span>
                              </td>
                              <td
                                className={`py-1.5 text-right font-semibold ${
                                  leg.direction === 1 ? 'text-[#10B981]' : 'text-[#EF4444]'
                                }`}
                              >
                                {leg.direction === 1 ? '+' : '-'}
                                {formatMinor(leg.amount_minor, leg.asset)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
