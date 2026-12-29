import { useEffect, useState } from 'react';
import { Loader2, ShieldCheck, X } from 'lucide-react';
import type { AssetSymbol, NetworkId } from '../lib/types';

interface TwoFactorModalProps {
  open: boolean;
  submitting: boolean;
  asset: AssetSymbol;
  network: NetworkId;
  amountDisplay: string;
  netDisplay: string;
  toAddress: string;
  idempotencyKey: string;
  onClose: () => void;
  onConfirm: (code: string) => void;
}

export function TwoFactorModal({
  open,
  submitting,
  asset,
  network,
  amountDisplay,
  netDisplay,
  toAddress,
  idempotencyKey,
  onClose,
  onConfirm,
}: TwoFactorModalProps) {
  const [code, setCode] = useState('123456');

  useEffect(() => {
    if (open) {
      setCode('123456');
    }
  }, [open]);

  if (!open) return null;

  const isValidCode = /^\d{6}$/.test(code);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidCode || submitting) return;
    onConfirm(code);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-xl border border-[#2A3347] bg-[#12161F] shadow-2xl shadow-black/60">
        <div className="flex items-center justify-between border-b border-[#1E2433] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#3B82F6]/15 text-[#3B82F6]">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-100">Step-Up 2FA Verification</h3>
              <p className="text-[11px] text-slate-400">Confirm withdrawal intent before holding funds</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-md p-1 text-slate-400 hover:bg-[#1E2433] hover:text-slate-200 disabled:opacity-50"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="rounded-lg border border-[#1E2433] bg-[#0B0E14] p-3.5 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Asset / Network</span>
              <span className="font-mono text-slate-200">
                {asset} · {network}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Gross Amount</span>
              <span className="font-mono tabular-nums text-slate-100">
                {amountDisplay} {asset}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Net Received</span>
              <span className="font-mono tabular-nums font-semibold text-[#10B981]">
                {netDisplay} {asset}
              </span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-slate-400 shrink-0">Destination</span>
              <span className="font-mono text-[11px] text-slate-300 truncate">{toAddress}</span>
            </div>
            <div className="border-t border-[#1E2433] pt-2 flex items-center justify-between gap-4">
              <span className="text-slate-500 shrink-0">Idempotency Key</span>
              <span className="font-mono text-[10px] text-slate-400 truncate">{idempotencyKey}</span>
            </div>
          </div>

          <div>
            <label htmlFor="two-fa-input" className="block text-xs font-medium text-slate-300 mb-1.5">
              6-Digit Authenticator Code
            </label>
            <input
              id="two-fa-input"
              type="text"
              inputMode="numeric"
              maxLength={6}
              autoFocus
              disabled={submitting}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="000000"
              className="terminal-input w-full px-3 py-2.5 text-center font-mono text-xl tracking-[0.45em] tabular-nums"
            />
            <p className="mt-1.5 text-[11px] text-slate-500">
              Local demo hint: use <span className="font-mono text-slate-300">123456</span>
            </p>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-lg border border-[#2A3347] bg-[#161B26] px-4 py-2 text-xs font-medium text-slate-300 hover:bg-[#1E2433] disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!isValidCode || submitting}
              className="inline-flex items-center gap-2 rounded-lg bg-[#3B82F6] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Submitting...
                </>
              ) : (
                'Verify & Submit'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
