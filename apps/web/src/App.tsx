import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { WifiOff } from 'lucide-react';
import { Layout } from './components/Layout';
import { ToastContainer } from './components/ToastContainer';
import { WithdrawalDrawer } from './components/WithdrawalDrawer';
import { ApiError, createApiClient, getApiBaseUrl, getInitialUseMock } from './lib/api';
import { generateUuidV4 } from './lib/crypto';
import type {
  ChaosConfig,
  ConsoleTab,
  InvariantsReport,
  JournalEntry,
  RbfRequest,
  ReconcileRunResult,
  ToastMessage,
  UserBalance,
  WithdrawalApplyRequest,
  WithdrawalRecord,
} from './lib/types';
import { ActivityTab } from './tabs/ActivityTab';
import { LedgerTab } from './tabs/LedgerTab';
import { OpsTab } from './tabs/OpsTab';
import { WithdrawTab } from './tabs/WithdrawTab';

const DEFAULT_CHAOS: ChaosConfig = {
  signer_timeout_rate: 0,
  hold_mempool_unconfirmed: false,
  drop_broadcasted_tx: false,
  network_latency_ms: 180,
};

export function App() {
  const [activeTab, setActiveTab] = useState<ConsoleTab>('withdraw');
  const [useMock, setUseMock] = useState<boolean>(() => getInitialUseMock());
  const [backendOnline, setBackendOnline] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);

  const [balances, setBalances] = useState<UserBalance[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRecord[]>([]);
  const [invariants, setInvariants] = useState<InvariantsReport | null>(null);
  const [journals, setJournals] = useState<JournalEntry[]>([]);
  const [chaosConfig, setChaosConfig] = useState<ChaosConfig>(DEFAULT_CHAOS);
  const [chaosSaving, setChaosSaving] = useState(false);

  const [selectedWithdrawalId, setSelectedWithdrawalId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const useMockRef = useRef(useMock);
  useMockRef.current = useMock;

  const api = useMemo(
    () =>
      createApiClient(() => ({
        baseUrl: getApiBaseUrl(),
        useMock: useMockRef.current,
      })),
    []
  );

  const notify = useCallback(
    (
      type: ToastMessage['type'],
      title: string,
      description?: string,
      copyText?: string,
      copyLabel?: string
    ) => {
      const id = generateUuidV4();
      setToasts((prev) => [...prev.slice(-4), { id, type, title, description, copyText, copyLabel }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 5500);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const handleCopy = useCallback(
    async (text: string, label = 'value') => {
      try {
        await navigator.clipboard.writeText(text);
        notify('info', `Copied ${label}`, text.length > 48 ? `${text.slice(0, 48)}…` : text);
      } catch {
        notify('warning', 'Copy failed', 'Clipboard access was denied by the browser.');
      }
    },
    [notify]
  );

  const refreshAll = useCallback(async () => {
    try {
      const [balRes, wdRes, invRes, jrnRes] = await Promise.all([
        api.getBalances(),
        api.listWithdrawals(),
        api.getInvariants(),
        api.getLedger(),
      ]);
      setBalances(balRes.data);
      setWithdrawals(wdRes.data);
      setInvariants(invRes.data);
      setJournals(jrnRes.data);
      setBackendOnline(true);
    } catch {
      if (!useMockRef.current) {
        setBackendOnline(false);
      }
    } finally {
      setLoading(false);
    }
  }, [api]);

  const refreshChaos = useCallback(async () => {
    try {
      const res = await api.getChaosConfig();
      setChaosConfig(res.data);
    } catch {
      // ignore if backend offline
    }
  }, [api]);

  // Initial fetch & polling every 2.5s
  useEffect(() => {
    setLoading(true);
    void refreshAll();
    void refreshChaos();
    const timer = window.setInterval(() => {
      void refreshAll();
    }, 2500);
    return () => window.clearInterval(timer);
  }, [useMock, refreshAll, refreshChaos]);

  const handleToggleMock = () => {
    setUseMock((prev) => {
      const next = !prev;
      notify(
        'info',
        next ? 'Switched to Demo / Offline Mock Mode' : 'Switched to Live API Mode',
        next
          ? 'In-browser double-entry ledger & state machine active.'
          : `Connecting to ${getApiBaseUrl()}...`
      );
      return next;
    });
  };

  const handleApplyWithdrawal = useCallback(
    (payload: WithdrawalApplyRequest, idempotencyKey: string) =>
      api.applyWithdrawal(payload, idempotencyKey),
    [api]
  );

  const handleApprove = async (withdrawalId: string) => {
    try {
      await api.approveWithdrawal(withdrawalId);
      notify('success', 'Withdrawal Approved', `${withdrawalId} queued to transactional outbox.`, withdrawalId, 'Copy ID');
      await refreshAll();
    } catch (err) {
      notify('error', 'Approve Failed', err instanceof ApiError ? err.message : 'Unexpected error');
    }
  };

  const handleReject = async (withdrawalId: string, reason: string) => {
    try {
      await api.rejectWithdrawal(withdrawalId, reason);
      notify('warning', 'Withdrawal Rejected', `${withdrawalId} rejected and hold released.`, withdrawalId, 'Copy ID');
      await refreshAll();
    } catch (err) {
      notify('error', 'Reject Failed', err instanceof ApiError ? err.message : 'Unexpected error');
    }
  };

  const handleRunReconciler = async (): Promise<ReconcileRunResult | null> => {
    try {
      const res = await api.runReconciler();
      notify(
        'success',
        'Reconciler Completed',
        `Checked ${res.data.checked_count}: ${res.data.settled_count} settled, ${res.data.released_count} released.`
      );
      await refreshAll();
      return res.data;
    } catch (err) {
      notify('error', 'Reconciler Failed', err instanceof ApiError ? err.message : 'Unexpected error');
      return null;
    }
  };

  const handleTriggerRbf = async (req: RbfRequest) => {
    try {
      await api.triggerRbf(req);
      notify(
        'success',
        'RBF Replacement Broadcasted',
        `Replaced tx for ${req.withdrawal_id} at ${req.new_gas_or_fee_rate}.`,
        req.withdrawal_id,
        'Copy ID'
      );
      await refreshAll();
    } catch (err) {
      notify('error', 'RBF Failed', err instanceof ApiError ? err.message : 'Unexpected error');
    }
  };

  const handleUpdateChaos = async (patch: Partial<ChaosConfig>) => {
    setChaosSaving(true);
    try {
      const res = await api.updateChaosConfig(patch);
      setChaosConfig(res.data);
      notify('info', 'Chaos Config Updated', 'Changes applied to active execution pipeline.');
    } catch (err) {
      notify('error', 'Chaos Config Failed', err instanceof ApiError ? err.message : 'Unexpected error');
    } finally {
      setChaosSaving(false);
    }
  };

  const selectedWithdrawal = useMemo(
    () => withdrawals.find((w) => w.withdrawal_id === selectedWithdrawalId) ?? null,
    [withdrawals, selectedWithdrawalId]
  );

  const pendingApprovalCount = useMemo(
    () => withdrawals.filter((w) => w.state === 'PENDING_APPROVAL').length,
    [withdrawals]
  );

  const unknownCount = useMemo(
    () => withdrawals.filter((w) => w.state === 'UNKNOWN').length,
    [withdrawals]
  );

  return (
    <Layout
      activeTab={activeTab}
      onTabChange={setActiveTab}
      useMock={useMock}
      onToggleMock={handleToggleMock}
      backendOnline={backendOnline}
      balances={balances}
      invariants={invariants}
      pendingApprovalCount={pendingApprovalCount}
      unknownCount={unknownCount}
    >
      {/* Helpful non-blocking banner if Live API is unreachable */}
      {!useMock && !backendOnline && !loading && (
        <div className="mb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[#F59E0B]/35 bg-[#F59E0B]/10 px-4 py-3 text-xs text-amber-100">
          <div className="flex items-start sm:items-center gap-2.5">
            <WifiOff className="mt-0.5 sm:mt-0 h-4 w-4 shrink-0 text-[#F59E0B]" />
            <span>
              Backend API at <span className="font-mono text-white">{getApiBaseUrl()}</span> is unreachable. Enable{' '}
              <strong>Demo / Offline Mock Mode</strong> to test withdrawals, idempotency replays, 409 conflicts, RBF, and the double-entry ledger directly in your browser.
            </span>
          </div>
          <button
            type="button"
            onClick={handleToggleMock}
            className="shrink-0 rounded-lg border border-[#A855F7]/60 bg-[#A855F7]/20 px-3 py-1.5 font-mono text-[11px] font-semibold text-purple-100 hover:bg-[#A855F7]/30 transition-colors"
          >
            Enable Mock Mode
          </button>
        </div>
      )}

      {activeTab === 'withdraw' && (
        <WithdrawTab
          balances={balances}
          onApplyWithdrawal={handleApplyWithdrawal}
          onAfterMutation={refreshAll}
          onCopy={handleCopy}
          onNotify={notify}
        />
      )}

      {activeTab === 'activity' && (
        <ActivityTab
          withdrawals={withdrawals}
          loading={loading}
          onSelectWithdrawal={(wd) => setSelectedWithdrawalId(wd.withdrawal_id)}
          onCopy={handleCopy}
        />
      )}

      {activeTab === 'ops' && (
        <OpsTab
          withdrawals={withdrawals}
          chaosConfig={chaosConfig}
          chaosSaving={chaosSaving}
          onUpdateChaos={handleUpdateChaos}
          onApprove={handleApprove}
          onReject={handleReject}
          onRunReconciler={handleRunReconciler}
          onTriggerRbf={handleTriggerRbf}
          onSelectWithdrawal={(wd) => setSelectedWithdrawalId(wd.withdrawal_id)}
        />
      )}

      {activeTab === 'ledger' && (
        <LedgerTab
          invariants={invariants}
          journals={journals}
          loading={loading}
          onCopy={handleCopy}
        />
      )}

      <WithdrawalDrawer
        withdrawal={selectedWithdrawal}
        onClose={() => setSelectedWithdrawalId(null)}
        onCopy={handleCopy}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} onCopy={handleCopy} />
    </Layout>
  );
}

export default App;
