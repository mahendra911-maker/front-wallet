import { useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  History,
  Layers,
  X,
} from 'lucide-react';
import { formatMinor } from '../lib/money';
import type { WithdrawalRecord, WithdrawalState } from '../lib/types';
import { StatusBadge } from './StatusBadge';

interface WithdrawalDrawerProps {
  withdrawal: WithdrawalRecord | null;
  onClose: () => void;
  onCopy: (text: string, label?: string) => void;
}

const STEPPER_FLOW: WithdrawalState[] = [
  'REQUESTED',
  'SCREENING',
  'PENDING_APPROVAL',
  'QUEUED_OUTBOX',
  'SUBMITTED',
  'UNKNOWN',
  'BROADCAST',
  'SETTLED',
];

export function WithdrawalDrawer({ withdrawal, onClose, onCopy }: WithdrawalDrawerProps) {
  const [expandedAttempt, setExpandedAttempt] = useState<string | null>(null);
  const [expandedHistory, setExpandedHistory] = useState<string | null>(null);

  if (!withdrawal) return null;

  const isTerminalFail = withdrawal.state === 'REJECTED' || withdrawal.state === 'FAILED';
  const displayedSteps: WithdrawalState[] = isTerminalFail
    ? [...STEPPER_FLOW.filter((s) => withdrawal.traversed_states.includes(s) && s !== 'SETTLED'), withdrawal.state]
    : STEPPER_FLOW;

  const getStepStatus = (step: WithdrawalState): 'current' | 'visited' | 'skipped' => {
    if (withdrawal.state === step) return 'current';
    if (withdrawal.traversed_states.includes(step)) return 'visited';
    return 'skipped';
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-[2px]">
      <div className="flex h-full w-full max-w-2xl flex-col border-l border-[#2A3347] bg-[#0B0E14] shadow-2xl shadow-black/70">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-[#1E2433] bg-[#12161F] px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-mono text-sm font-semibold text-slate-100">{withdrawal.withdrawal_id}</h2>
              <button
                type="button"
                onClick={() => onCopy(withdrawal.withdrawal_id, 'withdrawal_id')}
                className="text-slate-500 hover:text-slate-200 transition-colors"
                title="Copy withdrawal ID"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
              <StatusBadge state={withdrawal.state} />
            </div>
            <p className="mt-1 font-mono text-[11px] text-slate-400">
              {withdrawal.asset} · {withdrawal.network} · Amount{' '}
              <span className="text-slate-200 tabular-nums">
                {formatMinor(withdrawal.amount_minor, withdrawal.asset)} {withdrawal.asset}
              </span>{' '}
              (Fee {formatMinor(withdrawal.fee_minor, withdrawal.asset)})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-[#1E2433] hover:text-slate-100 transition-colors"
            aria-label="Close drawer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {/* Key Metadata */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-lg border border-[#1E2433] bg-[#12161F] p-3">
              <p className="text-[10px] uppercase tracking-wider text-slate-500">Net Received</p>
              <p className="mt-1 font-mono text-xs font-semibold tabular-nums text-[#10B981]">
                {formatMinor(withdrawal.net_minor, withdrawal.asset)} {withdrawal.asset}
              </p>
            </div>
            <div className="rounded-lg border border-[#1E2433] bg-[#12161F] p-3">
              <p className="text-[10px] uppercase tracking-wider text-slate-500">Risk Score</p>
              <p
                className={`mt-1 font-mono text-xs font-semibold tabular-nums ${
                  withdrawal.risk_score >= 70
                    ? 'text-[#EF4444]'
                    : withdrawal.risk_score >= 40
                    ? 'text-[#F59E0B]'
                    : 'text-[#10B981]'
                }`}
              >
                {withdrawal.risk_score} / 100
              </p>
            </div>
            <div className="rounded-lg border border-[#1E2433] bg-[#12161F] p-3">
              <p className="text-[10px] uppercase tracking-wider text-slate-500">Confirmations</p>
              <p className="mt-1 font-mono text-xs font-semibold tabular-nums text-slate-200">
                {withdrawal.confirmations} / {withdrawal.confirmations_required}
              </p>
            </div>
            <div className="rounded-lg border border-[#1E2433] bg-[#12161F] p-3">
              <p className="text-[10px] uppercase tracking-wider text-slate-500">Attempts</p>
              <p className="mt-1 font-mono text-xs font-semibold tabular-nums text-slate-200">
                {withdrawal.attempts.length}
              </p>
            </div>
          </div>

          <div className="rounded-lg border border-[#1E2433] bg-[#12161F] p-3.5 space-y-2 text-[11px] font-mono">
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500 shrink-0">Destination</span>
              <button
                type="button"
                onClick={() => onCopy(withdrawal.to_address, 'address')}
                className="inline-flex items-center gap-1.5 text-slate-200 hover:text-blue-400 truncate"
              >
                <span className="truncate">{withdrawal.to_address}</span>
                <Copy className="h-3 w-3 shrink-0" />
              </button>
            </div>
            {withdrawal.memo && (
              <div className="flex items-center justify-between gap-3">
                <span className="text-slate-500 shrink-0">Memo / Tag</span>
                <span className="text-slate-200">{withdrawal.memo}</span>
              </div>
            )}
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500 shrink-0">Idempotency Key</span>
              <button
                type="button"
                onClick={() => onCopy(withdrawal.idempotency_key, 'X-Idempotency-Key')}
                className="inline-flex items-center gap-1.5 text-slate-300 hover:text-blue-400 truncate"
              >
                <span className="truncate">{withdrawal.idempotency_key}</span>
                <Copy className="h-3 w-3 shrink-0" />
              </button>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500 shrink-0">Tx Hash</span>
              {withdrawal.tx_hash ? (
                <button
                  type="button"
                  onClick={() => onCopy(withdrawal.tx_hash!, 'tx_hash')}
                  className="inline-flex items-center gap-1.5 text-[#3B82F6] hover:text-blue-300 truncate"
                >
                  <span className="truncate">{withdrawal.tx_hash}</span>
                  <Copy className="h-3 w-3 shrink-0" />
                </button>
              ) : (
                <span className="text-slate-600">Pending signing</span>
              )}
            </div>
          </div>

          {withdrawal.failure_reason && (
            <div className="rounded-lg border border-[#EF4444]/30 bg-[#EF4444]/10 px-3.5 py-2.5 text-xs text-rose-200">
              {withdrawal.failure_reason}
            </div>
          )}

          {/* Visual State Machine Stepper */}
          <section className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              State Machine Traversal
            </h3>
            <div className="rounded-lg border border-[#1E2433] bg-[#12161F] p-4">
              <div className="flex flex-wrap items-center gap-2">
                {displayedSteps.map((step, idx) => {
                  const status = getStepStatus(step);
                  const chipClass =
                    status === 'current'
                      ? step === 'SETTLED'
                        ? 'border-[#10B981] bg-[#10B981]/20 text-[#10B981] ring-2 ring-[#10B981]/25'
                        : step === 'REJECTED' || step === 'FAILED'
                        ? 'border-[#EF4444] bg-[#EF4444]/20 text-[#EF4444] ring-2 ring-[#EF4444]/25'
                        : step === 'UNKNOWN'
                        ? 'border-[#F97316] bg-[#F97316]/20 text-[#F97316] ring-2 ring-[#F97316]/25'
                        : 'border-[#F59E0B] bg-[#F59E0B]/20 text-[#F59E0B] ring-2 ring-[#F59E0B]/25'
                      : status === 'visited'
                      ? 'border-[#3B82F6]/40 bg-[#3B82F6]/10 text-blue-300'
                      : 'border-[#1E2433] bg-[#0B0E14] text-slate-600';

                  return (
                    <div key={step} className="flex items-center gap-2">
                      <div
                        className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[10px] font-semibold ${chipClass}`}
                      >
                        {status === 'visited' && <Check className="h-3 w-3" />}
                        {step}
                      </div>
                      {idx < displayedSteps.length - 1 && (
                        <ArrowRight
                          className={`h-3 w-3 ${
                            status === 'visited' ? 'text-[#3B82F6]/60' : 'text-slate-700'
                          }`}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
              <p className="mt-3 text-[11px] text-slate-500">
                Highlighted nodes indicate states recorded in <span className="font-mono text-slate-400">withdrawal_state_history</span>.
              </p>
            </div>
          </section>

          {/* Attempts & Nonce History */}
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <Layers className="h-3.5 w-3.5 text-slate-400" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Attempts & Nonce History ({withdrawal.attempts.length})
              </h3>
            </div>
            {withdrawal.attempts.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#1E2433] bg-[#12161F]/50 px-4 py-6 text-center text-xs text-slate-500">
                No signing attempts recorded yet.
              </div>
            ) : (
              <div className="space-y-2">
                {withdrawal.attempts.map((att) => {
                  const isOpen = expandedAttempt === att.attempt_id;
                  return (
                    <div
                      key={att.attempt_id}
                      className={`rounded-lg border bg-[#12161F] overflow-hidden ${
                        att.state === 'REPLACED' ? 'border-[#A855F7]/35' : 'border-[#1E2433]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setExpandedAttempt(isOpen ? null : att.attempt_id)}
                        className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[#161B26] transition-colors"
                      >
                        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                          {isOpen ? (
                            <ChevronDown className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                          )}
                          <span className="font-mono text-xs font-semibold text-slate-200 tabular-nums">
                            Attempt #{att.attempt_number}
                          </span>
                          <StatusBadge state={att.state} />
                          <span className="font-mono text-[11px] text-slate-400">
                            nonce/utxo: <span className="text-slate-200">{att.nonce_or_utxo}</span>
                          </span>
                        </div>
                        <span className="font-mono text-[11px] text-slate-400 shrink-0 tabular-nums">
                          {att.gas_or_fee_rate}
                        </span>
                      </button>

                      <div className="border-t border-[#1E2433]/80 bg-[#0B0E14]/60 px-4 py-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono text-[11px]">
                        <div>
                          <span className="text-slate-500">wallet_id: </span>
                          <span className="text-slate-300">{att.wallet_id}</span>
                        </div>
                        <div>
                          <span className="text-slate-500">fee: </span>
                          <span className="text-slate-300 tabular-nums">
                            {formatMinor(att.fee_minor, withdrawal.asset)} {withdrawal.asset}
                          </span>
                        </div>
                        <div className="sm:col-span-2 flex items-center gap-1.5 min-w-0">
                          <span className="text-slate-500 shrink-0">signed_tx_hash: </span>
                          <span className="text-[#3B82F6] truncate">{att.signed_tx_hash ?? '—'}</span>
                          {att.signed_tx_hash && (
                            <button
                              type="button"
                              onClick={() => onCopy(att.signed_tx_hash!, 'signed_tx_hash')}
                              className="text-slate-500 hover:text-slate-200 shrink-0"
                            >
                              <Copy className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </div>

                      {isOpen && (
                        <div className="border-t border-[#1E2433] bg-[#0B0E14] px-4 py-3">
                          <div className="flex items-center justify-between mb-1.5">
                            <span className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
                              raw_signed_bytes
                            </span>
                            <button
                              type="button"
                              onClick={() => onCopy(att.raw_signed_bytes, 'raw_signed_bytes')}
                              className="inline-flex items-center gap-1 font-mono text-[10px] text-slate-400 hover:text-slate-200"
                            >
                              <Copy className="h-3 w-3" /> Copy
                            </button>
                          </div>
                          <pre className="rounded border border-[#1E2433] bg-[#12161F] p-2.5 font-mono text-[10px] text-emerald-300/90 break-all whitespace-pre-wrap">
                            {att.raw_signed_bytes}
                          </pre>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Immutable Audit Trail */}
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <History className="h-3.5 w-3.5 text-slate-400" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Immutable Audit Trail (withdrawal_state_history)
              </h3>
            </div>
            <div className="rounded-lg border border-[#1E2433] bg-[#12161F] divide-y divide-[#1E2433]">
              {withdrawal.history.map((item) => {
                const hasMeta = Object.keys(item.metadata).length > 0;
                const isOpen = expandedHistory === item.id;
                return (
                  <div key={item.id} className="p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                        <span className="text-slate-500">{item.from_state ?? 'INIT'}</span>
                        <ArrowRight className="h-3 w-3 text-slate-600" />
                        <StatusBadge state={item.to_state} />
                      </div>
                      <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                        {new Date(item.created_at).toLocaleString()}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs text-slate-200">{item.reason}</p>
                    <div className="mt-1.5 flex items-center justify-between">
                      <span className="font-mono text-[10px] text-slate-500">
                        actor: <span className="text-slate-300">{item.actor}</span>
                      </span>
                      {hasMeta && (
                        <button
                          type="button"
                          onClick={() => setExpandedHistory(isOpen ? null : item.id)}
                          className="font-mono text-[10px] text-[#3B82F6] hover:text-blue-300"
                        >
                          {isOpen ? 'Hide metadata' : 'View JSON metadata'}
                        </button>
                      )}
                    </div>
                    {isOpen && hasMeta && (
                      <pre className="mt-2 rounded border border-[#1E2433] bg-[#0B0E14] p-2.5 font-mono text-[10px] text-slate-300 overflow-x-auto">
                        {JSON.stringify(item.metadata, null, 2)}
                      </pre>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
