import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpCircle,
  CheckCircle2,
  Loader2,
  Play,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { ChaosPanel } from '../components/ChaosPanel';
import { StatusBadge } from '../components/StatusBadge';
import { addMinor, formatMinor, parseBigIntSafe } from '../lib/money';
import type {
  ChaosConfig,
  RbfRequest,
  ReconcileRunResult,
  WithdrawalRecord,
} from '../lib/types';
import { truncateMiddle } from '../lib/validators';

interface OpsTabProps {
  withdrawals: WithdrawalRecord[];
  chaosConfig: ChaosConfig;
  chaosSaving: boolean;
  onUpdateChaos: (patch: Partial<ChaosConfig>) => Promise<void>;
  onApprove: (withdrawalId: string) => Promise<void>;
  onReject: (withdrawalId: string, reason: string) => Promise<void>;
  onRunReconciler: () => Promise<ReconcileRunResult | null>;
  onTriggerRbf: (req: RbfRequest) => Promise<void>;
  onSelectWithdrawal: (wd: WithdrawalRecord) => void;
}

export function OpsTab({
  withdrawals,
  chaosConfig,
  chaosSaving,
  onUpdateChaos,
  onApprove,
  onReject,
  onRunReconciler,
  onTriggerRbf,
  onSelectWithdrawal,
}: OpsTabProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reconciling, setReconciling] = useState(false);
  const [lastReconcile, setLastReconcile] = useState<ReconcileRunResult | null>(null);

  // Confirm Approve/Reject Dialog
  const [confirmAction, setConfirmAction] = useState<{
    type: 'approve' | 'reject';
    wd: WithdrawalRecord;
  } | null>(null);
  const [rejectReason, setRejectReason] = useState('Failed manual compliance review');

  // RBF Modal
  const [rbfTarget, setRbfTarget] = useState<WithdrawalRecord | null>(null);
  const [rbfGasRate, setRbfGasRate] = useState('38 gwei');

  const pendingApprovals = useMemo(
    () => withdrawals.filter((w) => w.state === 'PENDING_APPROVAL'),
    [withdrawals]
  );

  const stuckOrUnknown = useMemo(
    () => withdrawals.filter((w) => w.state === 'UNKNOWN' || w.state === 'BROADCAST'),
    [withdrawals]
  );

  const handleConfirmApprovalAction = async () => {
    if (!confirmAction) return;
    setBusyId(confirmAction.wd.withdrawal_id);
    try {
      if (confirmAction.type === 'approve') {
        await onApprove(confirmAction.wd.withdrawal_id);
      } else {
        await onReject(confirmAction.wd.withdrawal_id, rejectReason.trim() || 'Rejected by operator');
      }
      setConfirmAction(null);
    } finally {
      setBusyId(null);
    }
  };

  const handleRunReconciler = async () => {
    setReconciling(true);
    try {
      const result = await onRunReconciler();
      if (result) setLastReconcile(result);
    } finally {
      setReconciling(false);
    }
  };

  const openRbfModal = (wd: WithdrawalRecord) => {
    setRbfTarget(wd);
    setRbfGasRate(wd.network === 'BTC' ? '45 sat/vB' : wd.network === 'TRC20' ? 'energy: 95,000' : '38 gwei');
  };

  const handleConfirmRbf = async () => {
    if (!rbfTarget) return;
    const prevAttempt = rbfTarget.attempts[rbfTarget.attempts.length - 1];
    if (!prevAttempt) return;
    const oldFee = parseBigIntSafe(prevAttempt.fee_minor);
    // +30% bump strictly using BigInt
    const bumpDelta = (oldFee * 3n) / 10n;
    const newFeeMinor = addMinor(oldFee, bumpDelta > 0n ? bumpDelta : 1n);

    setBusyId(rbfTarget.withdrawal_id);
    try {
      await onTriggerRbf({
        withdrawal_id: rbfTarget.withdrawal_id,
        new_fee_minor: newFeeMinor,
        new_gas_or_fee_rate: rbfGasRate.trim() || '38 gwei',
        operator: 'ops_lead_01',
      });
      setRbfTarget(null);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Pending Approvals Queue */}
      <section className="terminal-panel overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#1E2433] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-md bg-[#F59E0B]/15 text-[#F59E0B]">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Pending Approvals Queue ({pendingApprovals.length})
              </h2>
              <p className="text-[11px] text-slate-400">
                High-value or elevated risk score withdrawals requiring dual-control sign-off
              </p>
            </div>
          </div>
        </div>

        {pendingApprovals.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-slate-500">
            Queue is clear — no withdrawals awaiting manual approval.
          </div>
        ) : (
          <div className="divide-y divide-[#1E2433]">
            {pendingApprovals.map((wd) => (
              <div
                key={wd.withdrawal_id}
                className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 px-5 py-4 hover:bg-[#161B26]/60 transition-colors"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectWithdrawal(wd)}
                      className="font-mono text-xs font-semibold text-[#3B82F6] hover:text-blue-300"
                    >
                      {wd.withdrawal_id}
                    </button>
                    <StatusBadge state={wd.state} />
                    <span className="rounded bg-[#EF4444]/15 border border-[#EF4444]/30 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#EF4444] tabular-nums">
                      risk_score: {wd.risk_score}
                    </span>
                  </div>
                  <div className="font-mono text-xs text-slate-200 tabular-nums">
                    {formatMinor(wd.amount_minor, wd.asset)} {wd.asset}{' '}
                    <span className="text-slate-500">via {wd.network} →</span>{' '}
                    <span className="text-slate-300">{truncateMiddle(wd.to_address, 8, 8)}</span>
                  </div>
                  {wd.approval_reason && (
                    <p className="text-[11px] text-amber-300/90">{wd.approval_reason}</p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busyId === wd.withdrawal_id}
                    onClick={() => setConfirmAction({ type: 'approve', wd })}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#10B981]/40 bg-[#10B981]/15 px-3 py-1.5 text-xs font-semibold text-[#10B981] hover:bg-[#10B981]/25 disabled:opacity-50 transition-colors"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Approve
                  </button>
                  <button
                    type="button"
                    disabled={busyId === wd.withdrawal_id}
                    onClick={() => {
                      setRejectReason('Failed manual compliance review');
                      setConfirmAction({ type: 'reject', wd });
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/15 px-3 py-1.5 text-xs font-semibold text-[#EF4444] hover:bg-[#EF4444]/25 disabled:opacity-50 transition-colors"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Reject (Release Hold)
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Stuck / Unknown Recovery Panel */}
      <section className="terminal-panel overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1E2433] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-md bg-[#F97316]/15 text-[#F97316]">
              <AlertTriangle className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Stuck & Unknown Recovery ({stuckOrUnknown.length})
              </h2>
              <p className="text-[11px] text-slate-400">
                Never blind-retry <span className="font-mono">UNKNOWN</span> transactions. Reconcile on-chain or fee-bump (RBF) stuck mempool txs.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={reconciling}
            onClick={handleRunReconciler}
            className="inline-flex items-center gap-2 rounded-lg bg-[#3B82F6] px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 transition-colors"
          >
            {reconciling ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
            Run Reconciler Now
          </button>
        </div>

        {lastReconcile && (
          <div className="border-b border-[#1E2433] bg-[#0B0E14] px-5 py-3 space-y-1.5 font-mono text-[11px]">
            <div className="flex flex-wrap items-center gap-3 text-slate-300">
              <span>Last Run: {new Date(lastReconcile.ran_at).toLocaleTimeString()}</span>
              <span className="text-slate-600">|</span>
              <span>checked: {lastReconcile.checked_count}</span>
              <span className="text-[#10B981]">settled: {lastReconcile.settled_count}</span>
              <span className="text-[#EF4444]">released: {lastReconcile.released_count}</span>
              <span className="text-[#F59E0B]">pending: {lastReconcile.still_pending_count}</span>
            </div>
            <ul className="text-[10px] text-slate-400 space-y-0.5">
              {lastReconcile.details.map((d, i) => (
                <li key={i}>• {d}</li>
              ))}
            </ul>
          </div>
        )}

        {stuckOrUnknown.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-slate-500">
            All active transactions are clean — no <span className="font-mono">UNKNOWN</span> or stuck <span className="font-mono">BROADCAST</span> items.
          </div>
        ) : (
          <div className="divide-y divide-[#1E2433]">
            {stuckOrUnknown.map((wd) => {
              const latestAttempt = wd.attempts[wd.attempts.length - 1];
              return (
                <div
                  key={wd.withdrawal_id}
                  className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 px-5 py-4 hover:bg-[#161B26]/60 transition-colors"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectWithdrawal(wd)}
                        className="font-mono text-xs font-semibold text-[#3B82F6] hover:text-blue-300"
                      >
                        {wd.withdrawal_id}
                      </button>
                      <StatusBadge state={wd.state} />
                      <span className="font-mono text-[11px] text-slate-400">
                        {wd.asset} · {wd.network}
                      </span>
                      {latestAttempt && (
                        <span className="rounded bg-[#1E2433] px-2 py-0.5 font-mono text-[10px] text-slate-300">
                          nonce/utxo: {latestAttempt.nonce_or_utxo} · {latestAttempt.gas_or_fee_rate}
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-[11px] text-slate-300 tabular-nums">
                      Amount: {formatMinor(wd.amount_minor, wd.asset)} {wd.asset}
                      {wd.tx_hash && (
                        <span className="ml-3 text-slate-500">
                          tx: <span className="text-[#3B82F6]">{truncateMiddle(wd.tx_hash, 8, 6)}</span>
                        </span>
                      )}
                    </div>
                    {wd.failure_reason && (
                      <p className="text-[11px] text-[#F97316]">{wd.failure_reason}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {latestAttempt && (
                      <button
                        type="button"
                        disabled={busyId === wd.withdrawal_id}
                        onClick={() => openRbfModal(wd)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#A855F7]/45 bg-[#A855F7]/15 px-3 py-1.5 text-xs font-semibold text-[#D8B4FE] hover:bg-[#A855F7]/25 disabled:opacity-50 transition-colors"
                      >
                        <ArrowUpCircle className="h-3.5 w-3.5" />
                        Trigger Fee-Bump (RBF)
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Chaos Injection Panel */}
      <ChaosPanel config={chaosConfig} saving={chaosSaving} onUpdate={onUpdateChaos} />

      {/* Confirmation Dialog for Approve / Reject */}
      {confirmAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-xl border border-[#2A3347] bg-[#12161F] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#1E2433] px-5 py-3.5">
              <h3 className="text-sm font-semibold text-slate-100">
                {confirmAction.type === 'approve' ? 'Confirm Ops Approval' : 'Confirm Reject & Hold Release'}
              </h3>
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="text-slate-400 hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-xs text-slate-300">
                {confirmAction.type === 'approve'
                  ? `Approve ${confirmAction.wd.withdrawal_id} for ${formatMinor(confirmAction.wd.amount_minor, confirmAction.wd.asset)} ${confirmAction.wd.asset}? This moves the withdrawal to QUEUED_OUTBOX for MPC signing.`
                  : `Reject ${confirmAction.wd.withdrawal_id} and atomically release ${formatMinor(confirmAction.wd.amount_minor, confirmAction.wd.asset)} ${confirmAction.wd.asset} back to the user's available balance?`}
              </p>
              {confirmAction.type === 'reject' && (
                <div>
                  <label className="block text-[11px] font-medium text-slate-400 mb-1">
                    Rejection Reason (Audit Log)
                  </label>
                  <input
                    type="text"
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    className="terminal-input w-full px-3 py-2 text-xs"
                  />
                </div>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmAction(null)}
                  className="rounded-lg border border-[#2A3347] bg-[#161B26] px-4 py-2 text-xs font-medium text-slate-300 hover:bg-[#1E2433]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={handleConfirmApprovalAction}
                  className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 ${
                    confirmAction.type === 'approve'
                      ? 'bg-[#10B981] hover:bg-emerald-500'
                      : 'bg-[#EF4444] hover:bg-rose-500'
                  }`}
                >
                  {busyId && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {confirmAction.type === 'approve' ? 'Confirm Approve' : 'Confirm Reject'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* RBF Fee-Bump Modal */}
      {rbfTarget && (() => {
        const prevAtt = rbfTarget.attempts[rbfTarget.attempts.length - 1];
        const oldFee = parseBigIntSafe(prevAtt?.fee_minor);
        const newFee = (oldFee + (oldFee * 3n) / 10n).toString();
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
            <div className="w-full max-w-md rounded-xl border border-[#2A3347] bg-[#12161F] shadow-2xl">
              <div className="flex items-center justify-between border-b border-[#1E2433] px-5 py-3.5">
                <div className="flex items-center gap-2">
                  <ArrowUpCircle className="h-4 w-4 text-[#A855F7]" />
                  <h3 className="text-sm font-semibold text-slate-100">Trigger Fee-Bump (RBF)</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setRbfTarget(null)}
                  className="text-slate-400 hover:text-slate-200"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="p-5 space-y-4">
                <div className="rounded-lg border border-[#1E2433] bg-[#0B0E14] p-3.5 space-y-2 font-mono text-xs tabular-nums">
                  <div className="flex justify-between">
                    <span className="text-slate-500">withdrawal_id</span>
                    <span className="text-slate-200">{rbfTarget.withdrawal_id}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Locked Nonce / UTXO</span>
                    <span className="text-[#F59E0B]">{prevAtt?.nonce_or_utxo}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Old Fee ({prevAtt?.gas_or_fee_rate})</span>
                    <span className="text-slate-300">
                      {formatMinor(oldFee, rbfTarget.asset)} {rbfTarget.asset}
                    </span>
                  </div>
                  <div className="border-t border-[#1E2433] pt-2 flex justify-between">
                    <span className="text-slate-400">New Fee (+30% RBF)</span>
                    <span className="text-[#A855F7] font-semibold">
                      {formatMinor(newFee, rbfTarget.asset)} {rbfTarget.asset}
                    </span>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-400 mb-1">
                    New Gas / Fee Rate
                  </label>
                  <input
                    type="text"
                    value={rbfGasRate}
                    onChange={(e) => setRbfGasRate(e.target.value)}
                    className="terminal-input w-full px-3 py-2 font-mono text-xs"
                  />
                </div>

                <p className="text-[11px] text-slate-400">
                  Marks Attempt #{prevAtt?.attempt_number} as <span className="font-mono text-[#A855F7]">REPLACED</span> and broadcasts Attempt #{(prevAtt?.attempt_number ?? 0) + 1} with the exact same nonce.
                </p>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setRbfTarget(null)}
                    className="rounded-lg border border-[#2A3347] bg-[#161B26] px-4 py-2 text-xs font-medium text-slate-300 hover:bg-[#1E2433]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={handleConfirmRbf}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#A855F7] px-4 py-2 text-xs font-semibold text-white hover:bg-purple-500 disabled:opacity-50"
                  >
                    {busyId && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Broadcast RBF Replacement
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
