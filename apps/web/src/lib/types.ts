export type AssetSymbol = 'USDT' | 'ETH' | 'BTC';

export type NetworkId = 'ERC20' | 'BEP20' | 'TRC20' | 'BTC';

export type WithdrawalState =
  | 'REQUESTED'
  | 'SCREENING'
  | 'PENDING_APPROVAL'
  | 'QUEUED_OUTBOX'
  | 'SUBMITTED'
  | 'UNKNOWN'
  | 'BROADCAST'
  | 'SETTLED'
  | 'REJECTED'
  | 'FAILED';

export type AttemptState =
  | 'CREATED'
  | 'SUBMITTED'
  | 'UNKNOWN'
  | 'BROADCAST'
  | 'REPLACED'
  | 'CONFIRMED'
  | 'DROPPED';

export type AccountType = 'USER' | 'HOT_WALLET' | 'FEE_REVENUE' | 'HOLD_CLEARING';

export type JournalType =
  | 'WITHDRAWAL_HOLD'
  | 'WITHDRAWAL_SETTLE'
  | 'WITHDRAWAL_RELEASE'
  | 'DEPOSIT_CREDIT';

export interface AssetConfig {
  symbol: AssetSymbol;
  name: string;
  decimals: number;
  displayDecimals: number;
  networks: NetworkConfig[];
  highValueThresholdMinor: string;
}

export interface NetworkConfig {
  id: NetworkId;
  label: string;
  shortLabel: string;
  addressFamily: 'EVM' | 'TRON' | 'BTC';
  feeMinor: string;
  minWithdrawMinor: string;
  estimatedTime: string;
  requiresMemo?: boolean;
  memoLabel?: string;
  confirmationsRequired: number;
}

export interface WhitelistedAddress {
  id: string;
  label: string;
  asset: AssetSymbol;
  network: NetworkId;
  address: string;
  memo?: string;
  verifiedAt: string;
}

export interface UserBalance {
  asset: AssetSymbol;
  available_minor: string;
  held_minor: string;
}

export interface WithdrawalAttempt {
  attempt_id: string;
  withdrawal_id: string;
  attempt_number: number;
  wallet_id: string;
  nonce_or_utxo: string;
  gas_or_fee_rate: string;
  fee_minor: string;
  signed_tx_hash: string | null;
  state: AttemptState;
  raw_signed_bytes: string;
  created_at: string;
  updated_at: string;
}

export interface WithdrawalStateHistory {
  id: string;
  withdrawal_id: string;
  from_state: WithdrawalState | null;
  to_state: WithdrawalState;
  actor: string;
  reason: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface WithdrawalRecord {
  withdrawal_id: string;
  user_id: string;
  asset: AssetSymbol;
  network: NetworkId;
  to_address: string;
  memo: string | null;
  amount_minor: string;
  fee_minor: string;
  net_minor: string;
  state: WithdrawalState;
  risk_score: number;
  idempotency_key: string;
  request_fingerprint: string;
  tx_hash: string | null;
  confirmations: number;
  confirmations_required: number;
  approval_reason: string | null;
  failure_reason: string | null;
  created_at: string;
  updated_at: string;
  traversed_states: WithdrawalState[];
  attempts: WithdrawalAttempt[];
  history: WithdrawalStateHistory[];
}

export interface WithdrawalApplyRequest {
  user_id: string;
  asset: AssetSymbol;
  network: NetworkId;
  to_address: string;
  memo?: string;
  amount_minor: string;
  two_fa_code: string;
}

export interface WithdrawalApplyResponse {
  withdrawal: WithdrawalRecord;
  replayed: boolean;
}

export interface ApiEnvelope<T> {
  data: T;
  status: number;
  headers: Record<string, string>;
  latencyMs: number;
}

export interface ChaosConfig {
  signer_timeout_rate: 0 | 50 | 100;
  hold_mempool_unconfirmed: boolean;
  drop_broadcasted_tx: boolean;
  network_latency_ms: number;
}

export interface LedgerLeg {
  leg_id: string;
  account_id: string;
  account_type: AccountType;
  asset: AssetSymbol;
  direction: -1 | 1;
  bucket: 'AVAILABLE' | 'HELD';
  amount_minor: string;
  created_at: string;
}

export interface JournalEntry {
  journal_id: string;
  journal_type: JournalType;
  asset: AssetSymbol;
  reference_id: string;
  idempotency_key: string;
  description: string;
  created_at: string;
  legs: LedgerLeg[];
}

export interface ReconciliationRow {
  account_id: string;
  account_type: AccountType;
  asset: AssetSymbol;
  snapshot_available_minor: string;
  snapshot_held_minor: string;
  computed_available_minor: string;
  computed_held_minor: string;
  drift_available_minor: string;
  drift_held_minor: string;
  matched: boolean;
}

export interface InvariantsReport {
  checked_at: string;
  total_debits_minor: string;
  total_credits_minor: string;
  net_imbalance_minor: string;
  conservation_passed: boolean;
  negative_balance_count: number;
  unresolved_unknown_count: number;
  drift_account_count: number;
  by_asset: Array<{
    asset: AssetSymbol;
    debits_minor: string;
    credits_minor: string;
    net_imbalance_minor: string;
    passed: boolean;
  }>;
  reconciliation: ReconciliationRow[];
}

export interface ReconcileRunResult {
  checked_count: number;
  settled_count: number;
  released_count: number;
  still_pending_count: number;
  details: string[];
  ran_at: string;
}

export interface RbfRequest {
  withdrawal_id: string;
  new_fee_minor: string;
  new_gas_or_fee_rate: string;
  operator: string;
}

export interface StressTestResultItem {
  index: number;
  status: number;
  replayed: boolean;
  withdrawal_id: string | null;
  latency_ms: number;
  error?: string;
}

export interface InspectorRecord {
  timestamp: string;
  method: string;
  path: string;
  idempotencyKey: string;
  requestFingerprint: string;
  canonicalBody: string;
  status: number | null;
  headers: Record<string, string>;
  responseBody: string;
  latencyMs: number | null;
  isError: boolean;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'info' | 'warning' | 'error';
  title: string;
  description?: string;
  copyText?: string;
  copyLabel?: string;
}

export type ConsoleTab = 'withdraw' | 'activity' | 'ops' | 'ledger';
