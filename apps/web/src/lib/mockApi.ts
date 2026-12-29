import { canonicalizeJson, generateUuidV4, randomHex, sha256Hex } from './crypto';
import {
  ASSET_CONFIGS,
  addMinor,
  compareMinor,
  getNetworkConfig,
  parseBigIntSafe,
  subMinor,
} from './money';
import type {
  AccountType,
  ApiEnvelope,
  AssetSymbol,
  ChaosConfig,
  InvariantsReport,
  JournalEntry,
  JournalType,
  LedgerLeg,
  NetworkId,
  RbfRequest,
  ReconcileRunResult,
  ReconciliationRow,
  UserBalance,
  WithdrawalApplyRequest,
  WithdrawalApplyResponse,
  WithdrawalAttempt,
  WithdrawalRecord,
  WithdrawalState,
  WithdrawalStateHistory,
} from './types';

export const DEMO_USER_ID = 'usr_demo_01';

export class ApiError extends Error {
  status: number;
  headers: Record<string, string>;
  body: unknown;
  latencyMs: number;

  constructor(
    message: string,
    status: number,
    headers: Record<string, string>,
    body: unknown,
    latencyMs = 0
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.headers = headers;
    this.body = body;
    this.latencyMs = latencyMs;
  }
}

interface AccountSnapshot {
  account_id: string;
  account_type: AccountType;
  asset: AssetSymbol;
  available_minor: string;
  held_minor: string;
}

interface IdempotencyEntry {
  fingerprint: string;
  withdrawal_id: string;
  status: number;
  created_at: string;
}

interface MockState {
  balances: Record<string, AccountSnapshot>;
  journals: JournalEntry[];
  withdrawals: WithdrawalRecord[];
  idempotency: Map<string, IdempotencyEntry>;
  inFlightKeys: Map<string, Promise<ApiEnvelope<WithdrawalApplyResponse>>>;
  chaos: ChaosConfig;
  nonceByNetwork: Record<string, number>;
  seq: number;
}

const accountKey = (accountId: string, asset: AssetSymbol) => `${accountId}::${asset}`;

function makeHistory(
  withdrawalId: string,
  fromState: WithdrawalState | null,
  toState: WithdrawalState,
  actor: string,
  reason: string,
  metadata: Record<string, unknown>,
  createdAt: string
): WithdrawalStateHistory {
  return {
    id: `hist_${generateUuidV4().slice(0, 8)}`,
    withdrawal_id: withdrawalId,
    from_state: fromState,
    to_state: toState,
    actor,
    reason,
    metadata,
    created_at: createdAt,
  };
}

function makeSignedBytes(txHash: string, nonce: string): string {
  return `0x02f8b001${nonce.replace(/\D/g, '').padStart(6, '0')}843b9aca008506fc23ac0082520894${txHash.slice(2, 42)}${randomHex(64)}`;
}

function ensureAccount(state: MockState, accountId: string, accountType: AccountType, asset: AssetSymbol): AccountSnapshot {
  const key = accountKey(accountId, asset);
  if (!state.balances[key]) {
    state.balances[key] = {
      account_id: accountId,
      account_type: accountType,
      asset,
      available_minor: '0',
      held_minor: '0',
    };
  }
  return state.balances[key];
}

function postJournal(
  state: MockState,
  params: {
    journalType: JournalType;
    asset: AssetSymbol;
    referenceId: string;
    idempotencyKey: string;
    description: string;
    createdAt: string;
    legs: Array<{
      accountId: string;
      accountType: AccountType;
      direction: -1 | 1;
      bucket: 'AVAILABLE' | 'HELD';
      amountMinor: string;
    }>;
  }
): JournalEntry {
  const journalId = `jrn_${String(state.journals.length + 1).padStart(5, '0')}`;
  const legs: LedgerLeg[] = params.legs.map((leg, idx) => {
    const acct = ensureAccount(state, leg.accountId, leg.accountType, params.asset);
    const signedDelta = leg.direction === 1 ? leg.amountMinor : `-${leg.amountMinor}`;
    if (leg.bucket === 'AVAILABLE') {
      acct.available_minor = addMinor(acct.available_minor, signedDelta);
    } else {
      acct.held_minor = addMinor(acct.held_minor, signedDelta);
    }
    return {
      leg_id: `${journalId}_L${idx + 1}`,
      account_id: leg.accountId,
      account_type: leg.accountType,
      asset: params.asset,
      direction: leg.direction,
      bucket: leg.bucket,
      amount_minor: leg.amountMinor,
      created_at: params.createdAt,
    };
  });

  const entry: JournalEntry = {
    journal_id: journalId,
    journal_type: params.journalType,
    asset: params.asset,
    reference_id: params.referenceId,
    idempotency_key: params.idempotencyKey,
    description: params.description,
    created_at: params.createdAt,
    legs,
  };
  state.journals.unshift(entry);
  return entry;
}

function createInitialMockState(): MockState {
  const state: MockState = {
    balances: {},
    journals: [],
    withdrawals: [],
    idempotency: new Map(),
    inFlightKeys: new Map(),
    chaos: {
      signer_timeout_rate: 0,
      hold_mempool_unconfirmed: false,
      drop_broadcasted_tx: false,
      network_latency_ms: 180,
    },
    nonceByNetwork: {
      ERC20: 43,
      BEP20: 19,
      TRC20: 108,
      BTC: 12,
    },
    seq: 1005,
  };

  const t0 = new Date(Date.now() - 1000 * 60 * 95).toISOString();
  const t1 = new Date(Date.now() - 1000 * 60 * 60).toISOString();
  const t2 = new Date(Date.now() - 1000 * 60 * 32).toISOString();
  const t3 = new Date(Date.now() - 1000 * 60 * 14).toISOString();
  const t4 = new Date(Date.now() - 1000 * 60 * 6).toISOString();

  // Seed balanced deposits for usr_demo_01
  postJournal(state, {
    journalType: 'DEPOSIT_CREDIT',
    asset: 'USDT',
    referenceId: 'dep_usdt_001',
    idempotencyKey: 'idem_dep_usdt_001',
    description: 'Initial treasury funding — USDT',
    createdAt: t0,
    legs: [
      { accountId: 'hot_wallet_evm_01', accountType: 'HOT_WALLET', direction: -1, bucket: 'AVAILABLE', amountMinor: '35000000000' },
      { accountId: DEMO_USER_ID, accountType: 'USER', direction: 1, bucket: 'AVAILABLE', amountMinor: '35000000000' },
    ],
  });
  postJournal(state, {
    journalType: 'DEPOSIT_CREDIT',
    asset: 'ETH',
    referenceId: 'dep_eth_001',
    idempotencyKey: 'idem_dep_eth_001',
    description: 'Initial treasury funding — ETH',
    createdAt: t0,
    legs: [
      { accountId: 'hot_wallet_evm_01', accountType: 'HOT_WALLET', direction: -1, bucket: 'AVAILABLE', amountMinor: '14000000000000000000' },
      { accountId: DEMO_USER_ID, accountType: 'USER', direction: 1, bucket: 'AVAILABLE', amountMinor: '14000000000000000000' },
    ],
  });
  postJournal(state, {
    journalType: 'DEPOSIT_CREDIT',
    asset: 'BTC',
    referenceId: 'dep_btc_001',
    idempotencyKey: 'idem_dep_btc_001',
    description: 'Initial treasury funding — BTC',
    createdAt: t0,
    legs: [
      { accountId: 'hot_wallet_btc_01', accountType: 'HOT_WALLET', direction: -1, bucket: 'AVAILABLE', amountMinor: '100000000' },
      { accountId: DEMO_USER_ID, accountType: 'USER', direction: 1, bucket: 'AVAILABLE', amountMinor: '100000000' },
    ],
  });

  // 1) SETTLED USDT ERC20
  const wd1Id = 'wd_demo_1001';
  const wd1Tx = `0x${randomHex(64)}`;
  const wd1Attempt: WithdrawalAttempt = {
    attempt_id: 'att_1001_1',
    withdrawal_id: wd1Id,
    attempt_number: 1,
    wallet_id: 'hot_wallet_evm_01',
    nonce_or_utxo: '41',
    gas_or_fee_rate: '24 gwei',
    fee_minor: '5000000',
    signed_tx_hash: wd1Tx,
    state: 'CONFIRMED',
    raw_signed_bytes: makeSignedBytes(wd1Tx, '41'),
    created_at: t1,
    updated_at: t1,
  };
  postJournal(state, {
    journalType: 'WITHDRAWAL_HOLD',
    asset: 'USDT',
    referenceId: wd1Id,
    idempotencyKey: 'idem_seed_1001_hold',
    description: `Hold funds for ${wd1Id}`,
    createdAt: t1,
    legs: [
      { accountId: DEMO_USER_ID, accountType: 'USER', direction: -1, bucket: 'AVAILABLE', amountMinor: '1500000000' },
      { accountId: DEMO_USER_ID, accountType: 'USER', direction: 1, bucket: 'HELD', amountMinor: '1500000000' },
    ],
  });
  postJournal(state, {
    journalType: 'WITHDRAWAL_SETTLE',
    asset: 'USDT',
    referenceId: wd1Id,
    idempotencyKey: 'idem_seed_1001_settle',
    description: `Final settlement for ${wd1Id} (${wd1Tx.slice(0, 10)}…)`,
    createdAt: t1,
    legs: [
      { accountId: DEMO_USER_ID, accountType: 'USER', direction: -1, bucket: 'HELD', amountMinor: '1500000000' },
      { accountId: 'hold_clearing_01', accountType: 'HOLD_CLEARING', direction: 1, bucket: 'AVAILABLE', amountMinor: '1495000000' },
      { accountId: 'fee_revenue_01', accountType: 'FEE_REVENUE', direction: 1, bucket: 'AVAILABLE', amountMinor: '5000000' },
    ],
  });
  state.withdrawals.push({
    withdrawal_id: wd1Id,
    user_id: DEMO_USER_ID,
    asset: 'USDT',
    network: 'ERC20',
    to_address: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
    memo: null,
    amount_minor: '1500000000',
    fee_minor: '5000000',
    net_minor: '1495000000',
    state: 'SETTLED',
    risk_score: 12,
    idempotency_key: '8d9c7a12-231b-4c5e-9d0a-100100000001',
    request_fingerprint: randomHex(64),
    tx_hash: wd1Tx,
    confirmations: 18,
    confirmations_required: 12,
    approval_reason: null,
    failure_reason: null,
    created_at: t1,
    updated_at: t1,
    traversed_states: ['REQUESTED', 'SCREENING', 'QUEUED_OUTBOX', 'SUBMITTED', 'BROADCAST', 'SETTLED'],
    attempts: [wd1Attempt],
    history: [
      makeHistory(wd1Id, null, 'REQUESTED', DEMO_USER_ID, 'User submitted withdrawal with valid 2FA', { network: 'ERC20' }, t1),
      makeHistory(wd1Id, 'REQUESTED', 'SCREENING', 'risk-engine', 'Automated KYT/sanctions screening passed', { risk_score: 12 }, t1),
      makeHistory(wd1Id, 'SCREENING', 'QUEUED_OUTBOX', 'risk-engine', 'Enqueued to transactional outbox', { hold_journal: 'jrn_00004' }, t1),
      makeHistory(wd1Id, 'QUEUED_OUTBOX', 'SUBMITTED', 'signer-svc', 'Signed by MPC hot wallet', { wallet_id: 'hot_wallet_evm_01', nonce: 41 }, t1),
      makeHistory(wd1Id, 'SUBMITTED', 'BROADCAST', 'relayer-svc', 'Accepted into mempool', { tx_hash: wd1Tx }, t1),
      makeHistory(wd1Id, 'BROADCAST', 'SETTLED', 'chain-watcher', 'Reached finality threshold (12/12 confirmations)', { block: 21490812 }, t1),
    ],
  });

  // 2) BROADCAST stuck in mempool (ETH ERC20) -> great for testing RBF Fee-Bump
  const wd2Id = 'wd_demo_1002';
  const wd2Tx = `0x${randomHex(64)}`;
  postJournal(state, {
    journalType: 'WITHDRAWAL_HOLD',
    asset: 'ETH',
    referenceId: wd2Id,
    idempotencyKey: 'idem_seed_1002_hold',
    description: `Hold funds for ${wd2Id}`,
    createdAt: t2,
    legs: [
      { accountId: DEMO_USER_ID, accountType: 'USER', direction: -1, bucket: 'AVAILABLE', amountMinor: '1500000000000000000' },
      { accountId: DEMO_USER_ID, accountType: 'USER', direction: 1, bucket: 'HELD', amountMinor: '1500000000000000000' },
    ],
  });
  state.withdrawals.push({
    withdrawal_id: wd2Id,
    user_id: DEMO_USER_ID,
    asset: 'ETH',
    network: 'ERC20',
    to_address: '0xAb5801a7D398351b8bE11C439e05C5B3259aeC9B',
    memo: null,
    amount_minor: '1500000000000000000',
    fee_minor: '1200000000000000',
    net_minor: '1498800000000000000',
    state: 'BROADCAST',
    risk_score: 18,
    idempotency_key: '8d9c7a12-231b-4c5e-9d0a-100200000002',
    request_fingerprint: randomHex(64),
    tx_hash: wd2Tx,
    confirmations: 0,
    confirmations_required: 12,
    approval_reason: null,
    failure_reason: null,
    created_at: t2,
    updated_at: t2,
    traversed_states: ['REQUESTED', 'SCREENING', 'QUEUED_OUTBOX', 'SUBMITTED', 'BROADCAST'],
    attempts: [
      {
        attempt_id: 'att_1002_1',
        withdrawal_id: wd2Id,
        attempt_number: 1,
        wallet_id: 'hot_wallet_evm_01',
        nonce_or_utxo: '42',
        gas_or_fee_rate: '18 gwei',
        fee_minor: '1200000000000000',
        signed_tx_hash: wd2Tx,
        state: 'BROADCAST',
        raw_signed_bytes: makeSignedBytes(wd2Tx, '42'),
        created_at: t2,
        updated_at: t2,
      },
    ],
    history: [
      makeHistory(wd2Id, null, 'REQUESTED', DEMO_USER_ID, 'User submitted withdrawal with valid 2FA', { network: 'ERC20' }, t2),
      makeHistory(wd2Id, 'REQUESTED', 'SCREENING', 'risk-engine', 'Automated screening passed', { risk_score: 18 }, t2),
      makeHistory(wd2Id, 'SCREENING', 'QUEUED_OUTBOX', 'risk-engine', 'Enqueued to transactional outbox', {}, t2),
      makeHistory(wd2Id, 'QUEUED_OUTBOX', 'SUBMITTED', 'signer-svc', 'Signed by MPC hot wallet', { nonce: 42 }, t2),
      makeHistory(wd2Id, 'SUBMITTED', 'BROADCAST', 'relayer-svc', 'Pending in mempool — gas price below base fee spike', { tx_hash: wd2Tx, mempool_age_min: 32 }, t2),
    ],
  });

  // 3) PENDING_APPROVAL (High-value USDT)
  const wd3Id = 'wd_demo_1003';
  postJournal(state, {
    journalType: 'WITHDRAWAL_HOLD',
    asset: 'USDT',
    referenceId: wd3Id,
    idempotencyKey: 'idem_seed_1003_hold',
    description: `Hold funds for ${wd3Id}`,
    createdAt: t3,
    legs: [
      { accountId: DEMO_USER_ID, accountType: 'USER', direction: -1, bucket: 'AVAILABLE', amountMinor: '7500000000' },
      { accountId: DEMO_USER_ID, accountType: 'USER', direction: 1, bucket: 'HELD', amountMinor: '7500000000' },
    ],
  });
  state.withdrawals.push({
    withdrawal_id: wd3Id,
    user_id: DEMO_USER_ID,
    asset: 'USDT',
    network: 'ERC20',
    to_address: '0x28C6c06298d514Db089934071355E5743bf21d60',
    memo: null,
    amount_minor: '7500000000',
    fee_minor: '5000000',
    net_minor: '7495000000',
    state: 'PENDING_APPROVAL',
    risk_score: 74,
    idempotency_key: '8d9c7a12-231b-4c5e-9d0a-100300000003',
    request_fingerprint: randomHex(64),
    tx_hash: null,
    confirmations: 0,
    confirmations_required: 12,
    approval_reason: 'Exceeds auto-approval threshold (5,000 USDT) & elevated risk score (74)',
    failure_reason: null,
    created_at: t3,
    updated_at: t3,
    traversed_states: ['REQUESTED', 'SCREENING', 'PENDING_APPROVAL'],
    attempts: [],
    history: [
      makeHistory(wd3Id, null, 'REQUESTED', DEMO_USER_ID, 'User submitted withdrawal with valid 2FA', { network: 'ERC20' }, t3),
      makeHistory(wd3Id, 'REQUESTED', 'SCREENING', 'risk-engine', 'High-value threshold triggered', { threshold_usdt: '5000' }, t3),
      makeHistory(wd3Id, 'SCREENING', 'PENDING_APPROVAL', 'risk-engine', 'Escalated for dual-control ops sign-off', { risk_score: 74 }, t3),
    ],
  });

  // 4) UNKNOWN (BTC signer timeout)
  const wd4Id = 'wd_demo_1004';
  const wd4Tx = randomHex(64);
  postJournal(state, {
    journalType: 'WITHDRAWAL_HOLD',
    asset: 'BTC',
    referenceId: wd4Id,
    idempotencyKey: 'idem_seed_1004_hold',
    description: `Hold funds for ${wd4Id}`,
    createdAt: t4,
    legs: [
      { accountId: DEMO_USER_ID, accountType: 'USER', direction: -1, bucket: 'AVAILABLE', amountMinor: '15000000' },
      { accountId: DEMO_USER_ID, accountType: 'USER', direction: 1, bucket: 'HELD', amountMinor: '15000000' },
    ],
  });
  state.withdrawals.push({
    withdrawal_id: wd4Id,
    user_id: DEMO_USER_ID,
    asset: 'BTC',
    network: 'BTC',
    to_address: 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh',
    memo: null,
    amount_minor: '15000000',
    fee_minor: '15000',
    net_minor: '14985000',
    state: 'UNKNOWN',
    risk_score: 21,
    idempotency_key: '8d9c7a12-231b-4c5e-9d0a-100400000004',
    request_fingerprint: randomHex(64),
    tx_hash: wd4Tx,
    confirmations: 0,
    confirmations_required: 3,
    approval_reason: null,
    failure_reason: 'HSM/Signer RPC timeout — reconciliation required before retry or release',
    created_at: t4,
    updated_at: t4,
    traversed_states: ['REQUESTED', 'SCREENING', 'QUEUED_OUTBOX', 'SUBMITTED', 'UNKNOWN'],
    attempts: [
      {
        attempt_id: 'att_1004_1',
        withdrawal_id: wd4Id,
        attempt_number: 1,
        wallet_id: 'hot_wallet_btc_01',
        nonce_or_utxo: `utxo:${randomHex(8)}:0`,
        gas_or_fee_rate: '22 sat/vB',
        fee_minor: '15000',
        signed_tx_hash: wd4Tx,
        state: 'UNKNOWN',
        raw_signed_bytes: `02000000000101${randomHex(48)}ffffffff`,
        created_at: t4,
        updated_at: t4,
      },
    ],
    history: [
      makeHistory(wd4Id, null, 'REQUESTED', DEMO_USER_ID, 'User submitted BTC withdrawal', { network: 'BTC' }, t4),
      makeHistory(wd4Id, 'REQUESTED', 'SCREENING', 'risk-engine', 'Automated screening passed', { risk_score: 21 }, t4),
      makeHistory(wd4Id, 'SCREENING', 'QUEUED_OUTBOX', 'risk-engine', 'Enqueued to transactional outbox', {}, t4),
      makeHistory(wd4Id, 'QUEUED_OUTBOX', 'SUBMITTED', 'signer-svc', 'PSBT sent to MPC signer cluster', { wallet_id: 'hot_wallet_btc_01' }, t4),
      makeHistory(wd4Id, 'SUBMITTED', 'UNKNOWN', 'relayer-svc', 'Timeout awaiting broadcast receipt (never blind-retry!)', { timeout_ms: 5000 }, t4),
    ],
  });

  // 5) REJECTED (TRC20 — hold released)
  const wd5Id = 'wd_demo_1005';
  const t5 = new Date(Date.now() - 1000 * 60 * 50).toISOString();
  postJournal(state, {
    journalType: 'WITHDRAWAL_HOLD',
    asset: 'USDT',
    referenceId: wd5Id,
    idempotencyKey: 'idem_seed_1005_hold',
    description: `Hold funds for ${wd5Id}`,
    createdAt: t5,
    legs: [
      { accountId: DEMO_USER_ID, accountType: 'USER', direction: -1, bucket: 'AVAILABLE', amountMinor: '1000000000' },
      { accountId: DEMO_USER_ID, accountType: 'USER', direction: 1, bucket: 'HELD', amountMinor: '1000000000' },
    ],
  });
  postJournal(state, {
    journalType: 'WITHDRAWAL_RELEASE',
    asset: 'USDT',
    referenceId: wd5Id,
    idempotencyKey: 'idem_seed_1005_release',
    description: `Hold released for rejected ${wd5Id}`,
    createdAt: t5,
    legs: [
      { accountId: DEMO_USER_ID, accountType: 'USER', direction: -1, bucket: 'HELD', amountMinor: '1000000000' },
      { accountId: DEMO_USER_ID, accountType: 'USER', direction: 1, bucket: 'AVAILABLE', amountMinor: '1000000000' },
    ],
  });
  state.withdrawals.push({
    withdrawal_id: wd5Id,
    user_id: DEMO_USER_ID,
    asset: 'USDT',
    network: 'TRC20',
    to_address: 'TNPeeaaFB7K9cmo4uQpcU32zGK8G1NYqeL',
    memo: null,
    amount_minor: '1000000000',
    fee_minor: '1500000',
    net_minor: '998500000',
    state: 'REJECTED',
    risk_score: 88,
    idempotency_key: '8d9c7a12-231b-4c5e-9d0a-100500000005',
    request_fingerprint: randomHex(64),
    tx_hash: null,
    confirmations: 0,
    confirmations_required: 19,
    approval_reason: 'Missing destination memo & anomalous velocity flag',
    failure_reason: 'Rejected by ops compliance review — hold safely released',
    created_at: t5,
    updated_at: t5,
    traversed_states: ['REQUESTED', 'SCREENING', 'PENDING_APPROVAL', 'REJECTED'],
    attempts: [],
    history: [
      makeHistory(wd5Id, null, 'REQUESTED', DEMO_USER_ID, 'User submitted TRC20 withdrawal', { network: 'TRC20' }, t5),
      makeHistory(wd5Id, 'REQUESTED', 'SCREENING', 'risk-engine', 'Velocity rule triggered', { risk_score: 88 }, t5),
      makeHistory(wd5Id, 'SCREENING', 'PENDING_APPROVAL', 'risk-engine', 'Escalated to compliance team', {}, t5),
      makeHistory(wd5Id, 'PENDING_APPROVAL', 'REJECTED', 'ops_lead_01', 'Rejected — missing memo & high risk score; hold released', {}, t5),
    ],
  });

  state.withdrawals.sort((a, b) => b.created_at.localeCompare(a.created_at));
  return state;
}

const mockState: MockState = createInitialMockState();

async function delayLatency(): Promise<number> {
  const base = mockState.chaos.network_latency_ms;
  const jitter = Math.floor(Math.random() * 80);
  const ms = Math.max(40, base + jitter);
  await new Promise((resolve) => setTimeout(resolve, ms));
  return ms;
}

function clone<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T;
}

function appendState(wd: WithdrawalRecord, toState: WithdrawalState, actor: string, reason: string, metadata: Record<string, unknown> = {}) {
  const now = new Date().toISOString();
  const prev = wd.state;
  wd.state = toState;
  wd.updated_at = now;
  if (!wd.traversed_states.includes(toState)) {
    wd.traversed_states.push(toState);
  }
  wd.history.push(makeHistory(wd.withdrawal_id, prev, toState, actor, reason, metadata, now));
}

function settleWithdrawalLedger(wd: WithdrawalRecord, txHash: string) {
  postJournal(mockState, {
    journalType: 'WITHDRAWAL_SETTLE',
    asset: wd.asset,
    referenceId: wd.withdrawal_id,
    idempotencyKey: `idem_${wd.withdrawal_id}_settle`,
    description: `Final settlement for ${wd.withdrawal_id} (${txHash.slice(0, 10)}…)`,
    createdAt: new Date().toISOString(),
    legs: [
      { accountId: wd.user_id, accountType: 'USER', direction: -1, bucket: 'HELD', amountMinor: wd.amount_minor },
      { accountId: 'hold_clearing_01', accountType: 'HOLD_CLEARING', direction: 1, bucket: 'AVAILABLE', amountMinor: wd.net_minor },
      { accountId: 'fee_revenue_01', accountType: 'FEE_REVENUE', direction: 1, bucket: 'AVAILABLE', amountMinor: wd.fee_minor },
    ],
  });
}

function releaseWithdrawalLedger(wd: WithdrawalRecord, reason: string) {
  postJournal(mockState, {
    journalType: 'WITHDRAWAL_RELEASE',
    asset: wd.asset,
    referenceId: wd.withdrawal_id,
    idempotencyKey: `idem_${wd.withdrawal_id}_release`,
    description: `Release hold for ${wd.withdrawal_id}: ${reason}`,
    createdAt: new Date().toISOString(),
    legs: [
      { accountId: wd.user_id, accountType: 'USER', direction: -1, bucket: 'HELD', amountMinor: wd.amount_minor },
      { accountId: wd.user_id, accountType: 'USER', direction: 1, bucket: 'AVAILABLE', amountMinor: wd.amount_minor },
    ],
  });
}

function nextNonceOrUtxo(network: NetworkId): string {
  if (network === 'BTC') {
    mockState.nonceByNetwork.BTC += 1;
    return `utxo:${randomHex(8)}:${mockState.nonceByNetwork.BTC % 3}`;
  }
  const current = mockState.nonceByNetwork[network] ?? 1;
  mockState.nonceByNetwork[network] = current + 1;
  return String(current);
}

function scheduleOutboxProgression(wdId: string) {
  setTimeout(() => {
    const wd = mockState.withdrawals.find((w) => w.withdrawal_id === wdId);
    if (!wd || wd.state !== 'QUEUED_OUTBOX') return;

    const txHash = wd.network === 'BTC' ? randomHex(64) : `0x${randomHex(64)}`;
    const nonce = nextNonceOrUtxo(wd.network);
    const walletId = wd.network === 'BTC' ? 'hot_wallet_btc_01' : wd.network === 'TRC20' ? 'hot_wallet_tron_01' : 'hot_wallet_evm_01';
    const gasRate = wd.network === 'BTC' ? '24 sat/vB' : wd.network === 'TRC20' ? 'energy: 65,000' : '22 gwei';
    const now = new Date().toISOString();

    const attempt: WithdrawalAttempt = {
      attempt_id: `att_${wd.withdrawal_id.slice(-4)}_${wd.attempts.length + 1}`,
      withdrawal_id: wd.withdrawal_id,
      attempt_number: wd.attempts.length + 1,
      wallet_id: walletId,
      nonce_or_utxo: nonce,
      gas_or_fee_rate: gasRate,
      fee_minor: wd.fee_minor,
      signed_tx_hash: txHash,
      state: 'SUBMITTED',
      raw_signed_bytes: wd.network === 'BTC' ? `02000000000101${randomHex(48)}ffffffff` : makeSignedBytes(txHash, nonce),
      created_at: now,
      updated_at: now,
    };
    wd.attempts.push(attempt);
    wd.tx_hash = txHash;
    appendState(wd, 'SUBMITTED', 'signer-svc', 'Signed by MPC hot wallet', { wallet_id: walletId, nonce });

    const timeoutRoll = Math.random() * 100;
    const hitSignerTimeout = timeoutRoll < mockState.chaos.signer_timeout_rate;

    setTimeout(() => {
      const current = mockState.withdrawals.find((w) => w.withdrawal_id === wdId);
      if (!current || current.state !== 'SUBMITTED') return;
      const latestAtt = current.attempts[current.attempts.length - 1];

      if (hitSignerTimeout) {
        if (latestAtt) {
          latestAtt.state = 'UNKNOWN';
          latestAtt.updated_at = new Date().toISOString();
        }
        current.failure_reason = `Chaos signer timeout (${mockState.chaos.signer_timeout_rate}%) — awaiting reconciliation`;
        appendState(current, 'UNKNOWN', 'relayer-svc', 'Signer/relayer timed out awaiting broadcast ACK', {
          chaos_signer_timeout_rate: mockState.chaos.signer_timeout_rate,
        });
        return;
      }

      if (latestAtt) {
        latestAtt.state = 'BROADCAST';
        latestAtt.updated_at = new Date().toISOString();
      }
      appendState(current, 'BROADCAST', 'relayer-svc', 'Broadcasted transaction to network mempool', {
        tx_hash: txHash,
        drop_flag: mockState.chaos.drop_broadcasted_tx,
      });

      if (mockState.chaos.hold_mempool_unconfirmed || mockState.chaos.drop_broadcasted_tx) {
        // Stay stuck in BROADCAST so operator can test RBF or Reconciler
        return;
      }

      setTimeout(() => {
        const settling = mockState.withdrawals.find((w) => w.withdrawal_id === wdId);
        if (!settling || settling.state !== 'BROADCAST') return;
        const att = settling.attempts[settling.attempts.length - 1];
        if (att) {
          att.state = 'CONFIRMED';
          att.updated_at = new Date().toISOString();
        }
        settling.confirmations = settling.confirmations_required;
        settleWithdrawalLedger(settling, settling.tx_hash ?? txHash);
        appendState(settling, 'SETTLED', 'chain-watcher', `Confirmed (${settling.confirmations}/${settling.confirmations_required} blocks)`, {
          tx_hash: settling.tx_hash,
        });
      }, 2800);
    }, 1300);
  }, 900);
}

export const mockApi = {
  async getBalances(): Promise<ApiEnvelope<UserBalance[]>> {
    const latencyMs = await delayLatency();
    const assets: AssetSymbol[] = ['USDT', 'ETH', 'BTC'];
    const data = assets.map((asset) => {
      const acct = ensureAccount(mockState, DEMO_USER_ID, 'USER', asset);
      return {
        asset,
        available_minor: acct.available_minor,
        held_minor: acct.held_minor,
      };
    });
    return {
      data,
      status: 200,
      headers: { 'x-console-mode': 'mock', 'content-type': 'application/json' },
      latencyMs,
    };
  },

  async listWithdrawals(): Promise<ApiEnvelope<WithdrawalRecord[]>> {
    const latencyMs = await delayLatency();
    return {
      data: clone(mockState.withdrawals),
      status: 200,
      headers: { 'x-console-mode': 'mock', 'content-type': 'application/json' },
      latencyMs,
    };
  },

  async applyWithdrawal(
    payload: WithdrawalApplyRequest,
    idempotencyKey: string
  ): Promise<ApiEnvelope<WithdrawalApplyResponse>> {
    const start = performance.now();
    const canonical = canonicalizeJson(payload);
    const fingerprint = await sha256Hex(canonical);

    // Serialize concurrent requests sharing the same idempotency key
    const existingInFlight = mockState.inFlightKeys.get(idempotencyKey);
    if (existingInFlight) {
      const original = await existingInFlight;
      await delayLatency();
      const latencyMs = Math.round(performance.now() - start);
      return {
        data: { withdrawal: clone(original.data.withdrawal), replayed: true },
        status: 200,
        headers: {
          'content-type': 'application/json',
          'x-idempotency-key': idempotencyKey,
          'x-idempotent-replay': 'true',
          'x-request-fingerprint': fingerprint,
          'x-console-mode': 'mock',
        },
        latencyMs,
      };
    }

    const work = (async (): Promise<ApiEnvelope<WithdrawalApplyResponse>> => {
      const latencyMs = await delayLatency();

      // Check existing idempotency key
      const existing = mockState.idempotency.get(idempotencyKey);
      if (existing) {
        if (existing.fingerprint !== fingerprint) {
          throw new ApiError(
            'Idempotency key conflict: request payload fingerprint does not match original request.',
            409,
            {
              'content-type': 'application/json',
              'x-idempotency-key': idempotencyKey,
              'x-idempotent-replay': 'false',
              'x-request-fingerprint': fingerprint,
              'x-original-fingerprint': existing.fingerprint,
              'x-console-mode': 'mock',
            },
            {
              code: 'IDEMPOTENCY_CONFLICT',
              message: 'Same X-Idempotency-Key reused with a different canonical payload.',
              original_fingerprint: existing.fingerprint,
              received_fingerprint: fingerprint,
              original_withdrawal_id: existing.withdrawal_id,
            },
            latencyMs
          );
        }

        const wd = mockState.withdrawals.find((w) => w.withdrawal_id === existing.withdrawal_id);
        if (wd) {
          return {
            data: { withdrawal: clone(wd), replayed: true },
            status: 200,
            headers: {
              'content-type': 'application/json',
              'x-idempotency-key': idempotencyKey,
              'x-idempotent-replay': 'true',
              'x-request-fingerprint': fingerprint,
              'x-console-mode': 'mock',
            },
            latencyMs,
          };
        }
      }

      if (payload.two_fa_code !== '123456') {
        throw new ApiError(
          'Invalid 2FA verification code (use 123456 in local demo).',
          401,
          { 'content-type': 'application/json', 'x-console-mode': 'mock' },
          { code: 'INVALID_2FA', message: 'Invalid 6-digit TOTP code.' },
          latencyMs
        );
      }

      const netCfg = getNetworkConfig(payload.asset, payload.network);
      const assetCfg = ASSET_CONFIGS[payload.asset];
      const userAcct = ensureAccount(mockState, payload.user_id, 'USER', payload.asset);

      if (compareMinor(payload.amount_minor, userAcct.available_minor) > 0) {
        throw new ApiError(
          'Insufficient available balance.',
          422,
          { 'content-type': 'application/json', 'x-console-mode': 'mock' },
          { code: 'INSUFFICIENT_BALANCE', available_minor: userAcct.available_minor, requested_minor: payload.amount_minor },
          latencyMs
        );
      }

      if (compareMinor(payload.amount_minor, netCfg.feeMinor) <= 0) {
        throw new ApiError(
          'Withdrawal amount must be greater than the network fee.',
          422,
          { 'content-type': 'application/json', 'x-console-mode': 'mock' },
          { code: 'AMOUNT_BELOW_FEE', fee_minor: netCfg.feeMinor },
          latencyMs
        );
      }

      mockState.seq += 1;
      const wdId = `wd_demo_${mockState.seq}`;
      const now = new Date().toISOString();
      const netMinor = subMinor(payload.amount_minor, netCfg.feeMinor);
      const isHighValue = compareMinor(payload.amount_minor, assetCfg.highValueThresholdMinor) >= 0;
      const riskScore = isHighValue ? 72 + Math.floor(Math.random() * 18) : 8 + Math.floor(Math.random() * 24);

      // Atomic hold in double-entry ledger
      postJournal(mockState, {
        journalType: 'WITHDRAWAL_HOLD',
        asset: payload.asset,
        referenceId: wdId,
        idempotencyKey: `idem_${idempotencyKey}_hold`,
        description: `Hold funds for ${wdId}`,
        createdAt: now,
        legs: [
          { accountId: payload.user_id, accountType: 'USER', direction: -1, bucket: 'AVAILABLE', amountMinor: payload.amount_minor },
          { accountId: payload.user_id, accountType: 'USER', direction: 1, bucket: 'HELD', amountMinor: payload.amount_minor },
        ],
      });

      const wd: WithdrawalRecord = {
        withdrawal_id: wdId,
        user_id: payload.user_id,
        asset: payload.asset,
        network: payload.network,
        to_address: payload.to_address.trim(),
        memo: payload.memo?.trim() || null,
        amount_minor: payload.amount_minor,
        fee_minor: netCfg.feeMinor,
        net_minor: netMinor,
        state: 'REQUESTED',
        risk_score: riskScore,
        idempotency_key: idempotencyKey,
        request_fingerprint: fingerprint,
        tx_hash: null,
        confirmations: 0,
        confirmations_required: netCfg.confirmationsRequired,
        approval_reason: isHighValue ? `High-value withdrawal (>= threshold) — risk score ${riskScore}` : null,
        failure_reason: null,
        created_at: now,
        updated_at: now,
        traversed_states: ['REQUESTED'],
        attempts: [],
        history: [
          makeHistory(wdId, null, 'REQUESTED', payload.user_id, 'Withdrawal initiated with 2FA & atomic hold', {
            idempotency_key: idempotencyKey,
            network: payload.network,
          }, now),
        ],
      };

      appendState(wd, 'SCREENING', 'risk-engine', 'Running KYT, velocity, and sanction checks', { risk_score: riskScore });

      if (isHighValue) {
        appendState(wd, 'PENDING_APPROVAL', 'risk-engine', wd.approval_reason ?? 'Manual ops approval required', {
          risk_score: riskScore,
        });
      } else {
        appendState(wd, 'QUEUED_OUTBOX', 'risk-engine', 'Auto-approved & queued in transactional outbox', {
          risk_score: riskScore,
        });
        scheduleOutboxProgression(wdId);
      }

      mockState.withdrawals.unshift(wd);
      mockState.idempotency.set(idempotencyKey, {
        fingerprint,
        withdrawal_id: wdId,
        status: 201,
        created_at: now,
      });

      return {
        data: { withdrawal: clone(wd), replayed: false },
        status: 201,
        headers: {
          'content-type': 'application/json',
          'x-idempotency-key': idempotencyKey,
          'x-idempotent-replay': 'false',
          'x-request-fingerprint': fingerprint,
          'x-console-mode': 'mock',
        },
        latencyMs,
      };
    })();

    mockState.inFlightKeys.set(idempotencyKey, work);
    try {
      return await work;
    } finally {
      mockState.inFlightKeys.delete(idempotencyKey);
    }
  },

  async approveWithdrawal(withdrawalId: string): Promise<ApiEnvelope<WithdrawalRecord>> {
    const latencyMs = await delayLatency();
    const wd = mockState.withdrawals.find((w) => w.withdrawal_id === withdrawalId);
    if (!wd) throw new ApiError('Withdrawal not found', 404, {}, { code: 'NOT_FOUND' }, latencyMs);
    if (wd.state !== 'PENDING_APPROVAL') {
      throw new ApiError(`Cannot approve withdrawal in state ${wd.state}`, 409, {}, { code: 'INVALID_STATE' }, latencyMs);
    }
    appendState(wd, 'QUEUED_OUTBOX', 'ops_lead_01', 'Approved by dual-control operator; queued to outbox');
    scheduleOutboxProgression(wd.withdrawal_id);
    return {
      data: clone(wd),
      status: 200,
      headers: { 'x-console-mode': 'mock' },
      latencyMs,
    };
  },

  async rejectWithdrawal(withdrawalId: string, reason = 'Rejected by operator review'): Promise<ApiEnvelope<WithdrawalRecord>> {
    const latencyMs = await delayLatency();
    const wd = mockState.withdrawals.find((w) => w.withdrawal_id === withdrawalId);
    if (!wd) throw new ApiError('Withdrawal not found', 404, {}, { code: 'NOT_FOUND' }, latencyMs);
    if (wd.state !== 'PENDING_APPROVAL') {
      throw new ApiError(`Cannot reject withdrawal in state ${wd.state}`, 409, {}, { code: 'INVALID_STATE' }, latencyMs);
    }
    releaseWithdrawalLedger(wd, reason);
    wd.failure_reason = reason;
    appendState(wd, 'REJECTED', 'ops_lead_01', `${reason} — hold released to available balance`);
    return {
      data: clone(wd),
      status: 200,
      headers: { 'x-console-mode': 'mock' },
      latencyMs,
    };
  },

  async runReconciler(): Promise<ApiEnvelope<ReconcileRunResult>> {
    const latencyMs = await delayLatency();
    const candidates = mockState.withdrawals.filter((w) => w.state === 'UNKNOWN' || w.state === 'BROADCAST');
    let settledCount = 0;
    let releasedCount = 0;
    let stillPendingCount = 0;
    const details: string[] = [];

    for (const wd of candidates) {
      if (wd.state === 'UNKNOWN') {
        if (mockState.chaos.drop_broadcasted_tx) {
          const att = wd.attempts[wd.attempts.length - 1];
          if (att) {
            att.state = 'DROPPED';
            att.updated_at = new Date().toISOString();
          }
          releaseWithdrawalLedger(wd, 'Reconciler verified tx absent from chain/mempool');
          wd.failure_reason = 'Confirmed dropped on-chain — hold safely released';
          appendState(wd, 'FAILED', 'reconciler-job', 'Verified tx absent after finality window; hold released');
          releasedCount += 1;
          details.push(`${wd.withdrawal_id}: absent on-chain → FAILED (hold released)`);
        } else {
          const att = wd.attempts[wd.attempts.length - 1];
          if (att) {
            att.state = 'CONFIRMED';
            att.updated_at = new Date().toISOString();
          }
          wd.confirmations = wd.confirmations_required;
          wd.failure_reason = null;
          settleWithdrawalLedger(wd, wd.tx_hash ?? '0xreconciled');
          appendState(wd, 'SETTLED', 'reconciler-job', 'Located confirmed tx on-chain and reconciled ledger');
          settledCount += 1;
          details.push(`${wd.withdrawal_id}: confirmed on-chain → SETTLED`);
        }
      } else if (wd.state === 'BROADCAST') {
        if (mockState.chaos.drop_broadcasted_tx) {
          const att = wd.attempts[wd.attempts.length - 1];
          if (att) {
            att.state = 'DROPPED';
            att.updated_at = new Date().toISOString();
          }
          releaseWithdrawalLedger(wd, 'Evicted from mempool (chaos drop active)');
          wd.failure_reason = 'Dropped from mempool — hold released by reconciler';
          appendState(wd, 'FAILED', 'reconciler-job', 'Broadcasted tx dropped/evicted; hold safely released');
          releasedCount += 1;
          details.push(`${wd.withdrawal_id}: dropped from mempool → FAILED (hold released)`);
        } else if (!mockState.chaos.hold_mempool_unconfirmed) {
          const att = wd.attempts[wd.attempts.length - 1];
          if (att) {
            att.state = 'CONFIRMED';
            att.updated_at = new Date().toISOString();
          }
          wd.confirmations = wd.confirmations_required;
          settleWithdrawalLedger(wd, wd.tx_hash ?? '0xreconciled');
          appendState(wd, 'SETTLED', 'reconciler-job', 'Mempool tx finalized during reconciliation');
          settledCount += 1;
          details.push(`${wd.withdrawal_id}: finalized → SETTLED`);
        } else {
          stillPendingCount += 1;
          details.push(`${wd.withdrawal_id}: still unconfirmed (hold_mempool_unconfirmed=ON)`);
        }
      }
    }

    if (candidates.length === 0) {
      details.push('No UNKNOWN or BROADCAST withdrawals required action.');
    }

    return {
      data: {
        checked_count: candidates.length,
        settled_count: settledCount,
        released_count: releasedCount,
        still_pending_count: stillPendingCount,
        details,
        ran_at: new Date().toISOString(),
      },
      status: 200,
      headers: { 'x-console-mode': 'mock' },
      latencyMs,
    };
  },

  async triggerRbf(req: RbfRequest): Promise<ApiEnvelope<WithdrawalRecord>> {
    const latencyMs = await delayLatency();
    const wd = mockState.withdrawals.find((w) => w.withdrawal_id === req.withdrawal_id);
    if (!wd) throw new ApiError('Withdrawal not found', 404, {}, { code: 'NOT_FOUND' }, latencyMs);
    if (wd.state !== 'BROADCAST' && wd.state !== 'UNKNOWN') {
      throw new ApiError(`RBF requires BROADCAST or UNKNOWN state (got ${wd.state})`, 409, {}, {}, latencyMs);
    }
    const prevAttempt = wd.attempts[wd.attempts.length - 1];
    if (!prevAttempt) {
      throw new ApiError('No prior signed attempt found to replace', 409, {}, {}, latencyMs);
    }

    const now = new Date().toISOString();
    prevAttempt.state = 'REPLACED';
    prevAttempt.updated_at = now;

    const newTxHash = wd.network === 'BTC' ? randomHex(64) : `0x${randomHex(64)}`;
    const newAttempt: WithdrawalAttempt = {
      attempt_id: `att_${wd.withdrawal_id.slice(-4)}_${wd.attempts.length + 1}`,
      withdrawal_id: wd.withdrawal_id,
      attempt_number: wd.attempts.length + 1,
      wallet_id: prevAttempt.wallet_id,
      nonce_or_utxo: prevAttempt.nonce_or_utxo,
      gas_or_fee_rate: req.new_gas_or_fee_rate,
      fee_minor: req.new_fee_minor,
      signed_tx_hash: newTxHash,
      state: 'BROADCAST',
      raw_signed_bytes: wd.network === 'BTC' ? `02000000000101${randomHex(48)}ffffffff` : makeSignedBytes(newTxHash, prevAttempt.nonce_or_utxo),
      created_at: now,
      updated_at: now,
    };
    wd.attempts.push(newAttempt);
    wd.tx_hash = newTxHash;
    wd.failure_reason = null;

    appendState(wd, 'BROADCAST', req.operator, `RBF fee-bump executed on nonce ${prevAttempt.nonce_or_utxo}`, {
      replaced_tx_hash: prevAttempt.signed_tx_hash,
      new_tx_hash: newTxHash,
      old_fee_minor: prevAttempt.fee_minor,
      new_fee_minor: req.new_fee_minor,
      new_gas_or_fee_rate: req.new_gas_or_fee_rate,
    });

    if (!mockState.chaos.hold_mempool_unconfirmed && !mockState.chaos.drop_broadcasted_tx) {
      setTimeout(() => {
        const settling = mockState.withdrawals.find((w) => w.withdrawal_id === wd.withdrawal_id);
        if (!settling || settling.state !== 'BROADCAST') return;
        const att = settling.attempts[settling.attempts.length - 1];
        if (att && att.signed_tx_hash === newTxHash) {
          att.state = 'CONFIRMED';
          att.updated_at = new Date().toISOString();
          settling.confirmations = settling.confirmations_required;
          settleWithdrawalLedger(settling, newTxHash);
          appendState(settling, 'SETTLED', 'chain-watcher', 'RBF replacement tx confirmed on-chain', {
            tx_hash: newTxHash,
            attempt_number: att.attempt_number,
          });
        }
      }, 2400);
    }

    return {
      data: clone(wd),
      status: 200,
      headers: { 'x-console-mode': 'mock' },
      latencyMs,
    };
  },

  async getChaosConfig(): Promise<ApiEnvelope<ChaosConfig>> {
    const latencyMs = await delayLatency();
    return {
      data: clone(mockState.chaos),
      status: 200,
      headers: { 'x-console-mode': 'mock' },
      latencyMs,
    };
  },

  async updateChaosConfig(next: Partial<ChaosConfig>): Promise<ApiEnvelope<ChaosConfig>> {
    const latencyMs = await delayLatency();
    mockState.chaos = {
      ...mockState.chaos,
      ...next,
    };
    return {
      data: clone(mockState.chaos),
      status: 200,
      headers: { 'x-console-mode': 'mock' },
      latencyMs,
    };
  },

  async getLedger(): Promise<ApiEnvelope<JournalEntry[]>> {
    const latencyMs = await delayLatency();
    return {
      data: clone(mockState.journals),
      status: 200,
      headers: { 'x-console-mode': 'mock' },
      latencyMs,
    };
  },

  async getInvariants(): Promise<ApiEnvelope<InvariantsReport>> {
    const latencyMs = await delayLatency();
    const computed: Record<string, { avail: bigint; held: bigint; type: AccountType; asset: AssetSymbol; id: string }> = {};

    let totalDebits = 0n;
    let totalCredits = 0n;
    const byAssetMap: Record<AssetSymbol, { debits: bigint; credits: bigint }> = {
      USDT: { debits: 0n, credits: 0n },
      ETH: { debits: 0n, credits: 0n },
      BTC: { debits: 0n, credits: 0n },
    };

    for (const journal of mockState.journals) {
      for (const leg of journal.legs) {
        const amt = parseBigIntSafe(leg.amount_minor);
        if (leg.direction === -1) {
          totalDebits += amt;
          byAssetMap[leg.asset].debits += amt;
        } else {
          totalCredits += amt;
          byAssetMap[leg.asset].credits += amt;
        }
        const key = accountKey(leg.account_id, leg.asset);
        if (!computed[key]) {
          computed[key] = {
            avail: 0n,
            held: 0n,
            type: leg.account_type,
            asset: leg.asset,
            id: leg.account_id,
          };
        }
        const signed = leg.direction === 1 ? amt : -amt;
        if (leg.bucket === 'AVAILABLE') computed[key].avail += signed;
        else computed[key].held += signed;
      }
    }

    const reconciliation: ReconciliationRow[] = [];
    let negativeBalanceCount = 0;
    let driftAccountCount = 0;

    const allKeys = Array.from(new Set([...Object.keys(mockState.balances), ...Object.keys(computed)])).sort();
    for (const key of allKeys) {
      const snap = mockState.balances[key];
      const comp = computed[key];
      const snapAvail = parseBigIntSafe(snap?.available_minor);
      const snapHeld = parseBigIntSafe(snap?.held_minor);
      const compAvail = comp?.avail ?? 0n;
      const compHeld = comp?.held ?? 0n;
      const driftAvail = snapAvail - compAvail;
      const driftHeld = snapHeld - compHeld;
      const matched = driftAvail === 0n && driftHeld === 0n;
      if (!matched) driftAccountCount += 1;

      const acctType = snap?.account_type ?? comp.type;
      if (acctType === 'USER' && (snapAvail < 0n || snapHeld < 0n)) {
        negativeBalanceCount += 1;
      }

      reconciliation.push({
        account_id: snap?.account_id ?? comp.id,
        account_type: acctType,
        asset: snap?.asset ?? comp.asset,
        snapshot_available_minor: snapAvail.toString(),
        snapshot_held_minor: snapHeld.toString(),
        computed_available_minor: compAvail.toString(),
        computed_held_minor: compHeld.toString(),
        drift_available_minor: driftAvail.toString(),
        drift_held_minor: driftHeld.toString(),
        matched,
      });
    }

    const netImbalance = totalCredits - totalDebits;
    const byAsset = (['USDT', 'ETH', 'BTC'] as AssetSymbol[]).map((asset) => {
      const entry = byAssetMap[asset];
      const imb = entry.credits - entry.debits;
      return {
        asset,
        debits_minor: (-entry.debits).toString(),
        credits_minor: entry.credits.toString(),
        net_imbalance_minor: imb.toString(),
        passed: imb === 0n,
      };
    });

    const unresolvedUnknown = mockState.withdrawals.filter((w) => w.state === 'UNKNOWN').length;

    return {
      data: {
        checked_at: new Date().toISOString(),
        total_debits_minor: (-totalDebits).toString(),
        total_credits_minor: totalCredits.toString(),
        net_imbalance_minor: netImbalance.toString(),
        conservation_passed: netImbalance === 0n && driftAccountCount === 0 && negativeBalanceCount === 0,
        negative_balance_count: negativeBalanceCount,
        unresolved_unknown_count: unresolvedUnknown,
        drift_account_count: driftAccountCount,
        by_asset: byAsset,
        reconciliation,
      },
      status: 200,
      headers: { 'x-console-mode': 'mock' },
      latencyMs,
    };
  },
};
