import { useMemo, useState } from 'react';
import { ChevronRight, Copy, Search } from 'lucide-react';
import { StatusBadge } from '../components/StatusBadge';
import { formatMinor } from '../lib/money';
import type { WithdrawalRecord } from '../lib/types';
import { truncateMiddle } from '../lib/validators';

interface ActivityTabProps {
  withdrawals: WithdrawalRecord[];
  loading: boolean;
  onSelectWithdrawal: (withdrawal: WithdrawalRecord) => void;
  onCopy: (text: string, label?: string) => void;
}

type FilterChip = 'ALL' | 'PENDING_APPROVAL' | 'UNKNOWN' | 'BROADCAST' | 'SETTLED' | 'REJECTED_FAILED';

const FILTER_CHIPS: Array<{ id: FilterChip; label: string }> = [
  { id: 'ALL', label: 'ALL' },
  { id: 'PENDING_APPROVAL', label: 'PENDING_APPROVAL' },
  { id: 'UNKNOWN', label: 'UNKNOWN' },
  { id: 'BROADCAST', label: 'BROADCAST' },
  { id: 'SETTLED', label: 'SETTLED' },
  { id: 'REJECTED_FAILED', label: 'REJECTED / FAILED' },
];

export function ActivityTab({ withdrawals, loading, onSelectWithdrawal, onCopy }: ActivityTabProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterChip>('ALL');

  const counts = useMemo(() => {
    const map: Record<FilterChip, number> = {
      ALL: withdrawals.length,
      PENDING_APPROVAL: 0,
      UNKNOWN: 0,
      BROADCAST: 0,
      SETTLED: 0,
      REJECTED_FAILED: 0,
    };
    for (const w of withdrawals) {
      if (w.state === 'PENDING_APPROVAL') map.PENDING_APPROVAL += 1;
      else if (w.state === 'UNKNOWN') map.UNKNOWN += 1;
      else if (w.state === 'BROADCAST') map.BROADCAST += 1;
      else if (w.state === 'SETTLED') map.SETTLED += 1;
      else if (w.state === 'REJECTED' || w.state === 'FAILED') map.REJECTED_FAILED += 1;
    }
    return map;
  }, [withdrawals]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return withdrawals.filter((w) => {
      if (filter === 'PENDING_APPROVAL' && w.state !== 'PENDING_APPROVAL') return false;
      if (filter === 'UNKNOWN' && w.state !== 'UNKNOWN') return false;
      if (filter === 'BROADCAST' && w.state !== 'BROADCAST') return false;
      if (filter === 'SETTLED' && w.state !== 'SETTLED') return false;
      if (filter === 'REJECTED_FAILED' && w.state !== 'REJECTED' && w.state !== 'FAILED') return false;

      if (!q) return true;
      return (
        w.withdrawal_id.toLowerCase().includes(q) ||
        w.to_address.toLowerCase().includes(q) ||
        (w.tx_hash && w.tx_hash.toLowerCase().includes(q)) ||
        w.idempotency_key.toLowerCase().includes(q)
      );
    });
  }, [withdrawals, search, filter]);

  return (
    <div className="space-y-4">
      {/* Search + Filter Chips */}
      <div className="terminal-panel p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search withdrawal_id, tx_hash, or address..."
            className="terminal-input w-full py-2 pl-9 pr-3 text-xs font-mono"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {FILTER_CHIPS.map((chip) => {
            const active = filter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setFilter(chip.id)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px] font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'border-[#3B82F6] bg-[#3B82F6]/15 text-blue-200'
                    : 'border-[#1E2433] bg-[#0B0E14] text-slate-400 hover:border-[#2A3347] hover:text-slate-200'
                }`}
              >
                <span>{chip.label}</span>
                <span className="rounded-full bg-[#1E2433] px-1.5 text-[9px] text-slate-300 tabular-nums">
                  {counts[chip.id]}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Withdrawals Table */}
      <div className="terminal-panel overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#1E2433] bg-[#0B0E14]/60 font-mono text-[10px] uppercase tracking-wider text-slate-500">
                <th className="px-4 py-3 font-medium">Withdrawal ID</th>
                <th className="px-4 py-3 font-medium">Asset / Net</th>
                <th className="px-4 py-3 font-medium">Amount</th>
                <th className="px-4 py-3 font-medium">Destination</th>
                <th className="px-4 py-3 font-medium">Tx Hash</th>
                <th className="px-4 py-3 font-medium">State</th>
                <th className="px-4 py-3 font-medium">Attempts</th>
                <th className="px-4 py-3 font-medium">Updated</th>
                <th className="px-4 py-3 text-right font-medium">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E2433]">
              {loading && withdrawals.length === 0 ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td colSpan={9} className="px-4 py-3.5">
                      <div className="h-4 w-full rounded bg-[#1E2433]/60" />
                    </td>
                  </tr>
                ))
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-12 text-center text-xs text-slate-500">
                    No withdrawals match the current filter.
                  </td>
                </tr>
              ) : (
                filtered.map((wd) => (
                  <tr
                    key={wd.withdrawal_id}
                    onClick={() => onSelectWithdrawal(wd)}
                    className="cursor-pointer hover:bg-[#161B26] transition-colors"
                  >
                    <td className="px-4 py-3 font-mono text-[11px] font-medium text-slate-100 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <span>{wd.withdrawal_id}</span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onCopy(wd.withdrawal_id, 'withdrawal_id');
                          }}
                          className="text-slate-500 hover:text-slate-200"
                          title="Copy ID"
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] whitespace-nowrap">
                      <span className="font-semibold text-slate-200">{wd.asset}</span>
                      <span className="ml-1.5 rounded bg-[#1E2433] px-1.5 py-0.5 text-[10px] text-slate-400">
                        {wd.network}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] tabular-nums whitespace-nowrap">
                      <div className="text-slate-100 font-medium">
                        {formatMinor(wd.amount_minor, wd.asset)} {wd.asset}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        fee {formatMinor(wd.fee_minor, wd.asset)}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-300 whitespace-nowrap">
                      {truncateMiddle(wd.to_address, 6, 6)}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] whitespace-nowrap">
                      {wd.tx_hash ? (
                        <div className="flex items-center gap-1.5 text-[#3B82F6]">
                          <span>{truncateMiddle(wd.tx_hash, 6, 5)}</span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onCopy(wd.tx_hash!, 'tx_hash');
                            }}
                            className="text-slate-500 hover:text-slate-200"
                            title="Copy tx hash"
                          >
                            <Copy className="h-3 w-3" />
                          </button>
                        </div>
                      ) : (
                        <span className="text-slate-600">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <StatusBadge state={wd.state} />
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] tabular-nums text-slate-300 whitespace-nowrap">
                      {wd.attempts.length}
                      {wd.attempts.some((a) => a.state === 'REPLACED') && (
                        <span className="ml-1.5 rounded bg-[#A855F7]/15 px-1.5 py-0.5 text-[9px] text-[#A855F7]">
                          RBF
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-[10px] text-slate-400 tabular-nums whitespace-nowrap">
                      {new Date(wd.updated_at).toLocaleTimeString()}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <ChevronRight className="ml-auto h-4 w-4 text-slate-500" />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
