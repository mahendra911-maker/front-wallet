import { CheckCircle2, ShieldAlert } from 'lucide-react';
import type { StressTestResultItem } from '../lib/types';

interface StressTestResultProps {
  results: StressTestResultItem[];
  idempotencyKey: string;
}

export function StressTestResult({ results, idempotencyKey }: StressTestResultProps) {
  if (results.length === 0) return null;

  const uniqueIds = Array.from(
    new Set(results.map((r) => r.withdrawal_id).filter((id): id is string => Boolean(id)))
  );
  const replayCount = results.filter((r) => r.replayed).length;
  const createdCount = results.filter((r) => r.status === 201 || (r.status === 200 && !r.replayed)).length;
  const passed = uniqueIds.length === 1;

  return (
    <div className="rounded-lg border border-[#1E2433] bg-[#0B0E14] p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {passed ? (
            <CheckCircle2 className="h-4 w-4 text-[#10B981]" />
          ) : (
            <ShieldAlert className="h-4 w-4 text-[#EF4444]" />
          )}
          <span className="text-xs font-semibold text-slate-100">
            10x Concurrent Duplicate Test {passed ? 'Passed' : 'Alert'}
          </span>
        </div>
        <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums">
          <span className="rounded bg-[#10B981]/15 px-2 py-0.5 text-[#10B981] border border-[#10B981]/30">
            {uniqueIds.length} Unique ID{uniqueIds.length === 1 ? '' : 's'}
          </span>
          <span className="rounded bg-[#3B82F6]/15 px-2 py-0.5 text-[#3B82F6] border border-[#3B82F6]/30">
            {createdCount} Primary
          </span>
          <span className="rounded bg-[#A855F7]/15 px-2 py-0.5 text-[#A855F7] border border-[#A855F7]/30">
            {replayCount} Replayed
          </span>
        </div>
      </div>

      <p className="font-mono text-[10px] text-slate-500 break-all">
        Key: <span className="text-slate-300">{idempotencyKey}</span>
        {uniqueIds[0] && (
          <>
            {' · '}Winner: <span className="text-[#10B981]">{uniqueIds[0]}</span>
          </>
        )}
      </p>

      <div className="overflow-x-auto">
        <table className="w-full text-left font-mono text-[11px]">
          <thead>
            <tr className="border-b border-[#1E2433] text-slate-500">
              <th className="py-1.5 pr-3 font-medium">Req #</th>
              <th className="py-1.5 pr-3 font-medium">HTTP</th>
              <th className="py-1.5 pr-3 font-medium">X-Idempotent-Replay</th>
              <th className="py-1.5 pr-3 font-medium">withdrawal_id</th>
              <th className="py-1.5 text-right font-medium">RTT</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1E2433]/60">
            {results.map((r) => (
              <tr key={r.index} className="hover:bg-[#12161F]">
                <td className="py-1.5 pr-3 text-slate-400 tabular-nums">#{r.index}</td>
                <td className="py-1.5 pr-3 tabular-nums">
                  <span
                    className={
                      r.status === 201
                        ? 'text-[#10B981] font-semibold'
                        : r.status === 200
                        ? 'text-[#3B82F6] font-semibold'
                        : 'text-[#EF4444] font-semibold'
                    }
                  >
                    {r.status || 'ERR'}
                  </span>
                </td>
                <td className="py-1.5 pr-3">
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] ${
                      r.replayed
                        ? 'bg-[#A855F7]/15 text-[#A855F7]'
                        : 'bg-[#1E2433] text-slate-300'
                    }`}
                  >
                    {String(r.replayed)}
                  </span>
                </td>
                <td className="py-1.5 pr-3 text-slate-200">{r.withdrawal_id ?? r.error ?? '—'}</td>
                <td className="py-1.5 text-right text-slate-400 tabular-nums">{r.latency_ms}ms</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
