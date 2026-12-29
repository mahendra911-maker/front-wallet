import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  Send,
  Terminal,
  Unlock,
  Zap,
} from 'lucide-react';
import { StressTestResult } from '../components/StressTestResult';
import { TwoFactorModal } from '../components/TwoFactorModal';
import { ApiError, DEMO_USER_ID } from '../lib/api';
import { canonicalizeJson, generateUuidV4, sha256Hex } from '../lib/crypto';
import {
  ASSET_CONFIGS,
  ASSET_LIST,
  addMinor,
  compareMinor,
  formatMinor,
  formatMinorPlain,
  getNetworkConfig,
  parseMajorToMinor,
  subMinor,
} from '../lib/money';
import type {
  ApiEnvelope,
  AssetSymbol,
  InspectorRecord,
  NetworkId,
  StressTestResultItem,
  UserBalance,
  WithdrawalApplyRequest,
  WithdrawalApplyResponse,
} from '../lib/types';
import { WHITELISTED_ADDRESSES, validateAddress } from '../lib/validators';

interface WithdrawTabProps {
  balances: UserBalance[];
  onApplyWithdrawal: (
    payload: WithdrawalApplyRequest,
    idempotencyKey: string
  ) => Promise<ApiEnvelope<WithdrawalApplyResponse>>;
  onAfterMutation: () => Promise<void>;
  onCopy: (text: string, label?: string) => void;
  onNotify: (type: 'success' | 'info' | 'warning' | 'error', title: string, description?: string, copyText?: string, copyLabel?: string) => void;
}

export function WithdrawTab({
  balances,
  onApplyWithdrawal,
  onAfterMutation,
  onCopy,
  onNotify,
}: WithdrawTabProps) {
  const [asset, setAsset] = useState<AssetSymbol>('USDT');
  const [network, setNetwork] = useState<NetworkId>('ERC20');
  const [toAddress, setToAddress] = useState('0x71C7656EC7ab88b098defB751B7401B5f6d8976F');
  const [memo, setMemo] = useState('');
  const [amountMajor, setAmountMajor] = useState('250');

  // Idempotency controls
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => generateUuidV4());
  const [lockKey, setLockKey] = useState(false);

  // Submission & Inspector
  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [stressRunning, setStressRunning] = useState(false);
  const [stressResults, setStressResults] = useState<StressTestResultItem[]>([]);
  const [stressKey, setStressKey] = useState('');
  const [lastInspector, setLastInspector] = useState<InspectorRecord | null>(null);
  const [liveFingerprint, setLiveFingerprint] = useState<string>('computing...');

  const assetCfg = ASSET_CONFIGS[asset];
  const networkCfg = useMemo(() => getNetworkConfig(asset, network), [asset, network]);
  const balance = useMemo(
    () => balances.find((b) => b.asset === asset) ?? { asset, available_minor: '0', held_minor: '0' },
    [balances, asset]
  );

  // Filter valid networks when asset changes
  const handleAssetChange = (nextAsset: AssetSymbol) => {
    setAsset(nextAsset);
    const firstNet = ASSET_CONFIGS[nextAsset].networks[0];
    setNetwork(firstNet.id);
    setMemo('');
    const wl = WHITELISTED_ADDRESSES.find((w) => w.asset === nextAsset && w.network === firstNet.id);
    if (wl) {
      setToAddress(wl.address);
      setMemo(wl.memo ?? '');
    } else {
      setToAddress('');
    }
    if (nextAsset === 'BTC') setAmountMajor('0.025');
    else if (nextAsset === 'ETH') setAmountMajor('0.25');
    else setAmountMajor('250');
  };

  const handleNetworkChange = (nextNet: NetworkId) => {
    setNetwork(nextNet);
    const wl = WHITELISTED_ADDRESSES.find((w) => w.asset === asset && w.network === nextNet);
    if (wl) {
      setToAddress(wl.address);
      setMemo(wl.memo ?? '');
    } else {
      setMemo('');
    }
  };

  const whitelistedForPair = useMemo(
    () => WHITELISTED_ADDRESSES.filter((w) => w.asset === asset && w.network === network),
    [asset, network]
  );

  const addressCheck = useMemo(
    () => validateAddress(asset, network, toAddress),
    [asset, network, toAddress]
  );

  const parsedAmountMinor = useMemo(
    () => parseMajorToMinor(amountMajor, asset),
    [amountMajor, asset]
  );

  const feeMinor = networkCfg.feeMinor;
  const netMinor = useMemo(() => {
    if (!parsedAmountMinor) return '0';
    const diff = subMinor(parsedAmountMinor, feeMinor);
    return compareMinor(diff, '0') > 0 ? diff : '0';
  }, [parsedAmountMinor, feeMinor]);

  const projectedAvailableMinor = useMemo(() => {
    if (!parsedAmountMinor) return balance.available_minor;
    const diff = subMinor(balance.available_minor, parsedAmountMinor);
    return compareMinor(diff, '0') >= 0 ? diff : '0';
  }, [balance.available_minor, parsedAmountMinor]);

  const projectedHeldMinor = useMemo(() => {
    if (!parsedAmountMinor) return balance.held_minor;
    return addMinor(balance.held_minor, parsedAmountMinor);
  }, [balance.held_minor, parsedAmountMinor]);

  const amountError = useMemo(() => {
    if (!amountMajor.trim()) return 'Enter withdrawal amount';
    if (!parsedAmountMinor) return `Invalid amount (max ${assetCfg.decimals} decimals)`;
    if (compareMinor(parsedAmountMinor, '0') <= 0) return 'Amount must be greater than 0';
    if (compareMinor(parsedAmountMinor, networkCfg.minWithdrawMinor) < 0) {
      return `Minimum withdrawal is ${formatMinor(networkCfg.minWithdrawMinor, asset)} ${asset}`;
    }
    if (compareMinor(parsedAmountMinor, feeMinor) <= 0) {
      return `Amount must exceed network fee (${formatMinor(feeMinor, asset)} ${asset})`;
    }
    if (compareMinor(parsedAmountMinor, balance.available_minor) > 0) {
      return 'Exceeds available balance (held funds cannot be withdrawn)';
    }
    return null;
  }, [amountMajor, parsedAmountMinor, assetCfg.decimals, networkCfg.minWithdrawMinor, feeMinor, asset, balance.available_minor]);

  const canSubmit = addressCheck.valid && !amountError && Boolean(parsedAmountMinor);

  const previewPayload: WithdrawalApplyRequest = useMemo(
    () => ({
      user_id: DEMO_USER_ID,
      asset,
      network,
      to_address: toAddress.trim(),
      ...(memo.trim() ? { memo: memo.trim() } : {}),
      amount_minor: parsedAmountMinor ?? '0',
      two_fa_code: '123456',
    }),
    [asset, network, toAddress, memo, parsedAmountMinor]
  );

  const canonicalPreview = useMemo(() => canonicalizeJson(previewPayload), [previewPayload]);

  useEffect(() => {
    let active = true;
    sha256Hex(canonicalPreview).then((digest) => {
      if (active) setLiveFingerprint(digest);
    });
    return () => {
      active = false;
    };
  }, [canonicalPreview]);

  const handleMax = () => {
    setAmountMajor(formatMinorPlain(balance.available_minor, asset));
  };

  const handleConfirmSubmit = async (twoFaCode: string) => {
    if (!parsedAmountMinor) return;
    setSubmitting(true);
    const keyUsed = idempotencyKey;
    const payload: WithdrawalApplyRequest = {
      user_id: DEMO_USER_ID,
      asset,
      network,
      to_address: toAddress.trim(),
      ...(memo.trim() ? { memo: memo.trim() } : {}),
      amount_minor: parsedAmountMinor,
      two_fa_code: twoFaCode,
    };
    const canonical = canonicalizeJson(payload);
    const fp = await sha256Hex(canonical);

    try {
      const env = await onApplyWithdrawal(payload, keyUsed);
      setLastInspector({
        timestamp: new Date().toISOString(),
        method: 'POST',
        path: '/sapi/v1/capital/withdraw/apply',
        idempotencyKey: keyUsed,
        requestFingerprint: fp,
        canonicalBody: canonical,
        status: env.status,
        headers: env.headers,
        responseBody: JSON.stringify(env.data, null, 2),
        latencyMs: env.latencyMs,
        isError: false,
      });

      const wd = env.data.withdrawal;
      if (env.data.replayed) {
        onNotify(
          'info',
          `Idempotent Replay (${env.status})`,
          `Returned cached withdrawal ${wd.withdrawal_id} without double-debiting.`,
          wd.withdrawal_id,
          'Copy withdrawal_id'
        );
      } else {
        onNotify(
          'success',
          `Withdrawal Submitted (${env.status})`,
          `${wd.withdrawal_id} entered ${wd.state}. Funds atomically held.`,
          wd.withdrawal_id,
          'Copy withdrawal_id'
        );
      }
      setModalOpen(false);
      if (!lockKey) {
        setIdempotencyKey(generateUuidV4());
      }
      await onAfterMutation();
    } catch (err) {
      if (err instanceof ApiError) {
        setLastInspector({
          timestamp: new Date().toISOString(),
          method: 'POST',
          path: '/sapi/v1/capital/withdraw/apply',
          idempotencyKey: keyUsed,
          requestFingerprint: fp,
          canonicalBody: canonical,
          status: err.status,
          headers: err.headers,
          responseBody: JSON.stringify(err.body, null, 2),
          latencyMs: err.latencyMs,
          isError: true,
        });
        if (err.status === 409) {
          onNotify(
            'warning',
            '409 Conflict — Idempotency Mismatch',
            'Same X-Idempotency-Key was reused with a modified payload fingerprint.'
          );
        } else {
          onNotify('error', `Request Failed (${err.status || 'ERR'})`, err.message);
        }
      } else {
        onNotify('error', 'Unexpected Error', err instanceof Error ? err.message : 'Unknown error');
      }
      setModalOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleStressTest = async () => {
    if (!canSubmit || !parsedAmountMinor || stressRunning) return;
    setStressRunning(true);
    setStressResults([]);
    const testKey = lockKey ? idempotencyKey : generateUuidV4();
    setStressKey(testKey);
    if (!lockKey) {
      setIdempotencyKey(testKey);
    }

    const payload: WithdrawalApplyRequest = {
      user_id: DEMO_USER_ID,
      asset,
      network,
      to_address: toAddress.trim(),
      ...(memo.trim() ? { memo: memo.trim() } : {}),
      amount_minor: parsedAmountMinor,
      two_fa_code: '123456',
    };

    const requests = Array.from({ length: 10 }, (_, idx) =>
      onApplyWithdrawal(payload, testKey)
        .then(
          (env): StressTestResultItem => ({
            index: idx + 1,
            status: env.status,
            replayed: env.data.replayed || env.headers['x-idempotent-replay'] === 'true',
            withdrawal_id: env.data.withdrawal.withdrawal_id,
            latency_ms: env.latencyMs,
          })
        )
        .catch(
          (err): StressTestResultItem => ({
            index: idx + 1,
            status: err instanceof ApiError ? err.status : 0,
            replayed: false,
            withdrawal_id: null,
            latency_ms: err instanceof ApiError ? err.latencyMs : 0,
            error: err instanceof Error ? err.message : 'Failed',
          })
        )
    );

    const settled = await Promise.all(requests);
    setStressResults(settled);
    setStressRunning(false);

    const uniqueIds = new Set(settled.map((s) => s.withdrawal_id).filter(Boolean));
    if (uniqueIds.size === 1) {
      const winner = Array.from(uniqueIds)[0]!;
      onNotify(
        'success',
        '10x Concurrency Test Passed',
        `All 10 parallel requests resolved to 1 unique withdrawal (${winner}).`,
        winner,
        'Copy ID'
      );
    } else {
      onNotify(
        'error',
        'Concurrency Test Alert',
        `Detected ${uniqueIds.size} unique withdrawal IDs across 10 parallel requests.`
      );
    }

    if (!lockKey) {
      setIdempotencyKey(generateUuidV4());
    }
    await onAfterMutation();
  };

  return (
    <div className="space-y-5">
      {/* Two-Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Column: Withdrawal Form */}
        <div className="lg:col-span-7 terminal-panel overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#1E2433] px-5 py-3.5">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">Initiate Withdrawal</h2>
              <p className="text-[11px] text-slate-400">
                Atomic ledger hold + transactional outbox + client idempotency key
              </p>
            </div>
            <div className="text-right font-mono text-[11px] tabular-nums">
              <div className="text-slate-500">Available / Held</div>
              <div>
                <span className="text-[#10B981] font-semibold">
                  {formatMinor(balance.available_minor, asset)}
                </span>{' '}
                <span className="text-slate-600">/</span>{' '}
                <span className="text-[#F59E0B]">{formatMinor(balance.held_minor, asset)}</span>{' '}
                <span className="text-slate-400">{asset}</span>
              </div>
            </div>
          </div>

          <div className="p-5 space-y-5">
            {/* Asset & Network Selection */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[11px] font-medium uppercase tracking-wider text-slate-400 mb-2">
                  Asset
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {ASSET_LIST.map((sym) => {
                    const active = asset === sym;
                    return (
                      <button
                        key={sym}
                        type="button"
                        onClick={() => handleAssetChange(sym)}
                        className={`rounded-lg border px-3 py-2 font-mono text-xs font-semibold transition-colors ${
                          active
                            ? 'border-[#3B82F6] bg-[#3B82F6]/15 text-white'
                            : 'border-[#1E2433] bg-[#0B0E14] text-slate-400 hover:border-[#2A3347] hover:text-slate-200'
                        }`}
                      >
                        {sym}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium uppercase tracking-wider text-slate-400 mb-2">
                  Network
                </label>
                <div className="flex flex-wrap gap-2">
                  {assetCfg.networks.map((net) => {
                    const active = network === net.id;
                    return (
                      <button
                        key={net.id}
                        type="button"
                        onClick={() => handleNetworkChange(net.id)}
                        className={`flex-1 min-w-[90px] rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                          active
                            ? 'border-[#3B82F6] bg-[#3B82F6]/15 text-white'
                            : 'border-[#1E2433] bg-[#0B0E14] text-slate-400 hover:border-[#2A3347] hover:text-slate-200'
                        }`}
                      >
                        {net.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Destination Address */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <label htmlFor="dest-address" className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                  Destination Address ({networkCfg.addressFamily})
                </label>
                {whitelistedForPair.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] text-slate-500">Whitelisted:</span>
                    {whitelistedForPair.map((wl) => (
                      <button
                        key={wl.id}
                        type="button"
                        onClick={() => {
                          setToAddress(wl.address);
                          setMemo(wl.memo ?? '');
                        }}
                        className="rounded border border-[#2A3347] bg-[#161B26] px-2 py-0.5 text-[10px] text-slate-300 hover:border-[#3B82F6] hover:text-white transition-colors"
                      >
                        {wl.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <input
                id="dest-address"
                type="text"
                value={toAddress}
                onChange={(e) => setToAddress(e.target.value)}
                placeholder={
                  networkCfg.addressFamily === 'EVM'
                    ? '0x...'
                    : networkCfg.addressFamily === 'TRON'
                    ? 'T...'
                    : 'bc1q...'
                }
                className={`terminal-input w-full px-3 py-2.5 font-mono text-xs ${
                  toAddress && !addressCheck.valid ? 'border-[#EF4444] focus:border-[#EF4444]' : ''
                }`}
              />
              {toAddress && (
                <div className="mt-1.5 flex items-center gap-1.5 text-[11px]">
                  {addressCheck.valid ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#10B981]" />
                      <span className="text-[#10B981]">Valid {networkCfg.label} address format</span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="h-3.5 w-3.5 text-[#EF4444]" />
                      <span className="text-[#EF4444]">{addressCheck.message}</span>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Conditional Memo / Destination Tag */}
            {networkCfg.requiresMemo && (
              <div className="space-y-2">
                <div className="flex items-start gap-2 rounded-lg border border-[#F59E0B]/30 bg-[#F59E0B]/10 px-3 py-2 text-[11px] text-amber-200">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F59E0B]" />
                  <span>
                    Verify whether the receiving {networkCfg.label} wallet requires a Memo / Destination Tag. Omitting a required tag can cause deposit delays.
                  </span>
                </div>
                <div>
                  <label htmlFor="memo-input" className="block text-[11px] font-medium text-slate-400 mb-1">
                    {networkCfg.memoLabel ?? 'Memo / Destination Tag'}
                  </label>
                  <input
                    id="memo-input"
                    type="text"
                    value={memo}
                    onChange={(e) => setMemo(e.target.value)}
                    placeholder="e.g. 88412093"
                    className="terminal-input w-full px-3 py-2 font-mono text-xs"
                  />
                </div>
              </div>
            )}

            {/* Amount Input */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="amount-input" className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                  Amount ({asset})
                </label>
                <span className="font-mono text-[10px] text-slate-500">
                  Min: {formatMinor(networkCfg.minWithdrawMinor, asset)} {asset} · Est. {networkCfg.estimatedTime}
                </span>
              </div>
              <div className="relative">
                <input
                  id="amount-input"
                  type="text"
                  inputMode="decimal"
                  value={amountMajor}
                  onChange={(e) => setAmountMajor(e.target.value)}
                  placeholder="0.00"
                  className="terminal-input w-full py-2.5 pl-3 pr-24 font-mono text-base font-semibold tabular-nums"
                />
                <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleMax}
                    className="rounded border border-[#3B82F6]/40 bg-[#3B82F6]/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#3B82F6] hover:bg-[#3B82F6]/25 transition-colors"
                  >
                    MAX
                  </button>
                  <span className="font-mono text-xs text-slate-400">{asset}</span>
                </div>
              </div>
              {amountError && (
                <p className="mt-1.5 text-[11px] text-[#EF4444]">{amountError}</p>
              )}
              {!amountError && parsedAmountMinor && compareMinor(parsedAmountMinor, assetCfg.highValueThresholdMinor) >= 0 && (
                <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-[#F59E0B]">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  High-value amount (&ge; {formatMinor(assetCfg.highValueThresholdMinor, asset)} {asset}) will route to <span className="font-mono">PENDING_APPROVAL</span>.
                </p>
              )}
            </div>

            {/* Fee & Balance Preview Summary Card */}
            <div className="rounded-lg border border-[#1E2433] bg-[#0B0E14] p-4 space-y-2.5 font-mono text-xs tabular-nums">
              <div className="flex items-center justify-between">
                <span className="text-slate-400 font-sans">Withdrawal Amount</span>
                <span className="text-slate-200">
                  {parsedAmountMinor ? formatMinor(parsedAmountMinor, asset) : '0'} {asset}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400 font-sans">Network Fee ({networkCfg.shortLabel})</span>
                <span className="text-[#F59E0B]">
                  -{formatMinor(feeMinor, asset)} {asset}
                </span>
              </div>
              <div className="border-t border-[#1E2433] pt-2.5 flex items-center justify-between">
                <span className="text-slate-200 font-sans font-semibold">Net Received</span>
                <span className="text-sm font-bold text-[#10B981]">
                  {formatMinor(netMinor, asset)} {asset}
                </span>
              </div>
              <div className="border-t border-[#1E2433]/80 pt-2.5 grid grid-cols-2 gap-3 text-[11px]">
                <div>
                  <span className="text-slate-500 font-sans">Remaining Available</span>
                  <div className="text-slate-200">
                    {formatMinor(projectedAvailableMinor, asset)} {asset}
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-slate-500 font-sans">Projected Held</span>
                  <div className="text-[#F59E0B]">
                    {formatMinor(projectedHeldMinor, asset)} {asset}
                  </div>
                </div>
              </div>
            </div>

            {/* Idempotency Key Control */}
            <div className="rounded-lg border border-[#1E2433] bg-[#0B0E14] p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-300">
                  <KeyRound className="h-3.5 w-3.5 text-[#A855F7]" />
                  <span>X-Idempotency-Key (UUID v4)</span>
                </div>
                <button
                  type="button"
                  onClick={() => setLockKey((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[10px] font-semibold transition-colors ${
                    lockKey
                      ? 'border-[#F59E0B]/60 bg-[#F59E0B]/15 text-[#F59E0B]'
                      : 'border-[#2A3347] bg-[#12161F] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {lockKey ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                  {lockKey ? 'Key Locked (Replay / 409 Test)' : 'Lock Key (Test Replay / 409)'}
                </button>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={idempotencyKey}
                  className="terminal-input flex-1 px-2.5 py-1.5 font-mono text-[11px] text-slate-300"
                />
                <button
                  type="button"
                  onClick={() => onCopy(idempotencyKey, 'X-Idempotency-Key')}
                  className="rounded-lg border border-[#2A3347] bg-[#12161F] p-2 text-slate-300 hover:border-[#3B82F6] hover:text-white transition-colors"
                  title="Copy idempotency key"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setIdempotencyKey(generateUuidV4())}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#2A3347] bg-[#12161F] px-2.5 py-2 text-[11px] text-slate-300 hover:border-[#3B82F6] hover:text-white transition-colors whitespace-nowrap"
                  title="Regenerate new UUID v4 key"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Regenerate</span>
                </button>
              </div>
              {lockKey && (
                <p className="text-[10px] text-[#F59E0B]">
                  Key is locked. Submit again with identical inputs for <span className="font-mono">200 X-Idempotent-Replay: true</span>, or alter the amount to trigger <span className="font-mono">409 Conflict</span>.
                </p>
              )}
            </div>

            {/* Action Buttons */}
            <div className="flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                disabled={!canSubmit || submitting || stressRunning}
                onClick={() => setModalOpen(true)}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-[#3B82F6] px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
              >
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                Submit Withdrawal
              </button>
              <button
                type="button"
                disabled={!canSubmit || submitting || stressRunning}
                onClick={handleStressTest}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#A855F7]/50 bg-[#A855F7]/15 px-4 py-2.5 text-xs font-semibold text-[#D8B4FE] hover:bg-[#A855F7]/25 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
              >
                {stressRunning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />}
                Fire 10x Concurrent Duplicate Requests
              </button>
            </div>
          </div>
        </div>

        {/* Right Column: Live Idempotency & Payload Inspector */}
        <div className="lg:col-span-5 space-y-5">
          <div className="terminal-panel overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#1E2433] px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Terminal className="h-4 w-4 text-[#3B82F6]" />
                <h2 className="text-sm font-semibold text-slate-100">Live Idempotency & Payload Inspector</h2>
              </div>
              <span className="font-mono text-[10px] text-slate-500">POST /sapi/v1/capital/withdraw/apply</span>
            </div>

            <div className="p-5 space-y-4">
              {/* Computed SHA-256 Fingerprint */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                    SHA-256 request_fingerprint
                  </span>
                  <button
                    type="button"
                    onClick={() => onCopy(liveFingerprint, 'SHA-256 fingerprint')}
                    className="inline-flex items-center gap-1 font-mono text-[10px] text-slate-400 hover:text-slate-200"
                  >
                    <Copy className="h-3 w-3" /> Copy
                  </button>
                </div>
                <div className="rounded-lg border border-[#1E2433] bg-[#0B0E14] px-3 py-2 font-mono text-[11px] text-[#3B82F6] break-all">
                  {liveFingerprint}
                </div>
              </div>

              {/* Canonical Request JSON */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                    Canonical Request Body (sorted keys)
                  </span>
                  <button
                    type="button"
                    onClick={() => onCopy(JSON.stringify(JSON.parse(canonicalPreview), null, 2), 'canonical JSON')}
                    className="inline-flex items-center gap-1 font-mono text-[10px] text-slate-400 hover:text-slate-200"
                  >
                    <Copy className="h-3 w-3" /> Copy JSON
                  </button>
                </div>
                <pre className="max-h-56 overflow-auto rounded-lg border border-[#1E2433] bg-[#0B0E14] p-3 font-mono text-[11px] leading-relaxed text-slate-300">
                  {JSON.stringify(JSON.parse(canonicalPreview), null, 2)}
                </pre>
              </div>

              {/* Last Response Headers & Status */}
              <div className="border-t border-[#1E2433] pt-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                    Last Submission Response
                  </span>
                  {lastInspector ? (
                    <div className="flex items-center gap-2 font-mono text-[11px]">
                      <span
                        className={`rounded px-2 py-0.5 font-semibold ${
                          lastInspector.status === 201
                            ? 'bg-[#10B981]/15 text-[#10B981]'
                            : lastInspector.status === 200
                            ? 'bg-[#3B82F6]/15 text-[#3B82F6]'
                            : lastInspector.status === 409
                            ? 'bg-[#F59E0B]/15 text-[#F59E0B]'
                            : 'bg-[#EF4444]/15 text-[#EF4444]'
                        }`}
                      >
                        HTTP {lastInspector.status}
                      </span>
                      <span className="text-slate-500 tabular-nums">{lastInspector.latencyMs}ms</span>
                    </div>
                  ) : (
                    <span className="font-mono text-[10px] text-slate-600">No requests yet</span>
                  )}
                </div>

                {lastInspector ? (
                  <>
                    <div className="rounded-lg border border-[#1E2433] bg-[#0B0E14] p-3 space-y-1 font-mono text-[10px]">
                      {Object.entries(lastInspector.headers).map(([k, v]) => (
                        <div key={k} className="flex gap-2 break-all">
                          <span className="text-slate-500 shrink-0">{k}:</span>
                          <span
                            className={
                              k === 'x-idempotent-replay' && v === 'true'
                                ? 'text-[#A855F7] font-semibold'
                                : 'text-slate-300'
                            }
                          >
                            {v}
                          </span>
                        </div>
                      ))}
                    </div>
                    <pre className="max-h-48 overflow-auto rounded-lg border border-[#1E2433] bg-[#0B0E14] p-3 font-mono text-[10px] text-slate-300">
                      {lastInspector.responseBody}
                    </pre>
                  </>
                ) : (
                  <div className="rounded-lg border border-dashed border-[#1E2433] bg-[#0B0E14]/50 px-4 py-6 text-center text-xs text-slate-500">
                    Submit a withdrawal or run the 10x duplicate stress test to inspect response headers and replay flags.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Stress Test Matrix */}
      {stressResults.length > 0 && (
        <StressTestResult results={stressResults} idempotencyKey={stressKey} />
      )}

      {/* 2FA Step-Up Modal */}
      <TwoFactorModal
        open={modalOpen}
        submitting={submitting}
        asset={asset}
        network={network}
        amountDisplay={parsedAmountMinor ? formatMinor(parsedAmountMinor, asset) : '0'}
        netDisplay={formatMinor(netMinor, asset)}
        toAddress={toAddress.trim()}
        idempotencyKey={idempotencyKey}
        onClose={() => setModalOpen(false)}
        onConfirm={handleConfirmSubmit}
      />
    </div>
  );
}
