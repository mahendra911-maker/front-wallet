import { Flame, Gauge, Loader2, Radio, WifiOff } from 'lucide-react';
import type { ChaosConfig } from '../lib/types';

interface ChaosPanelProps {
  config: ChaosConfig;
  saving: boolean;
  onUpdate: (patch: Partial<ChaosConfig>) => void;
}

const TIMEOUT_RATES: Array<0 | 50 | 100> = [0, 50, 100];

export function ChaosPanel({ config, saving, onUpdate }: ChaosPanelProps) {
  return (
    <div className="terminal-panel overflow-hidden">
      <div className="flex items-center justify-between border-b border-[#1E2433] px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-md bg-[#F97316]/15 text-[#F97316]">
            <Flame className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-100">Chaos Injection Controls</h3>
            <p className="text-[11px] text-slate-400">
              Wired to <span className="font-mono text-slate-300">GET/POST /api/chaos/config</span>
            </p>
          </div>
        </div>
        {saving && (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-400">
            <Loader2 className="h-3 w-3 animate-spin" />
            Syncing...
          </span>
        )}
      </div>

      <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Signer Timeout Rate */}
        <div className="rounded-lg border border-[#1E2433] bg-[#0B0E14] p-4">
          <div className="flex items-center gap-2 mb-1">
            <WifiOff className="h-3.5 w-3.5 text-[#F97316]" />
            <span className="text-xs font-medium text-slate-200">Signer Timeout Rate</span>
          </div>
          <p className="text-[11px] text-slate-500 mb-3">
            Forces <span className="font-mono text-slate-300">UNKNOWN</span> state on RPC timeout so you can test reconciliation.
          </p>
          <div className="grid grid-cols-3 gap-2">
            {TIMEOUT_RATES.map((rate) => {
              const active = config.signer_timeout_rate === rate;
              return (
                <button
                  key={rate}
                  type="button"
                  disabled={saving}
                  onClick={() => onUpdate({ signer_timeout_rate: rate })}
                  className={`rounded-md border px-3 py-1.5 font-mono text-xs font-semibold tabular-nums transition-colors ${
                    active
                      ? rate === 0
                        ? 'border-[#10B981]/50 bg-[#10B981]/15 text-[#10B981]'
                        : 'border-[#F97316]/60 bg-[#F97316]/15 text-[#F97316]'
                      : 'border-[#1E2433] bg-[#12161F] text-slate-400 hover:border-[#2A3347] hover:text-slate-200'
                  }`}
                >
                  {rate}%
                </button>
              );
            })}
          </div>
        </div>

        {/* Network Latency Slider */}
        <div className="rounded-lg border border-[#1E2433] bg-[#0B0E14] p-4">
          <div className="flex items-center justify-between mb-1">
            <div className="flex items-center gap-2">
              <Gauge className="h-3.5 w-3.5 text-[#3B82F6]" />
              <span className="text-xs font-medium text-slate-200">Simulated Network Latency</span>
            </div>
            <span className="font-mono text-xs font-semibold tabular-nums text-[#3B82F6]">
              {config.network_latency_ms}ms
            </span>
          </div>
          <p className="text-[11px] text-slate-500 mb-3">
            Injects artificial RTT delay across requests (<span className="font-mono">0ms – 3000ms</span>).
          </p>
          <input
            type="range"
            min={0}
            max={3000}
            step={100}
            value={config.network_latency_ms}
            onChange={(e) => onUpdate({ network_latency_ms: Number(e.target.value) })}
            className="w-full accent-[#3B82F6] cursor-pointer"
          />
          <div className="mt-1 flex justify-between font-mono text-[10px] text-slate-500">
            <span>0ms</span>
            <span>1500ms</span>
            <span>3000ms</span>
          </div>
        </div>

        {/* Hold Mempool Unconfirmed */}
        <div className="rounded-lg border border-[#1E2433] bg-[#0B0E14] p-4 flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Radio className="h-3.5 w-3.5 text-[#F59E0B]" />
              <span className="text-xs font-medium text-slate-200">Hold Mempool Unconfirmed</span>
            </div>
            <p className="text-[11px] text-slate-500">
              Freezes broadcasted txs in <span className="font-mono text-[#F59E0B]">BROADCAST</span> to test Fee-Bump (RBF).
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={() => onUpdate({ hold_mempool_unconfirmed: !config.hold_mempool_unconfirmed })}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
              config.hold_mempool_unconfirmed
                ? 'border-[#F59E0B]/60 bg-[#F59E0B]'
                : 'border-[#2A3347] bg-[#161B26]'
            }`}
            aria-label="Toggle hold mempool unconfirmed"
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                config.hold_mempool_unconfirmed ? 'translate-x-5' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {/* Drop Broadcasted Tx */}
        <div className="rounded-lg border border-[#1E2433] bg-[#0B0E14] p-4 flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Flame className="h-3.5 w-3.5 text-[#EF4444]" />
              <span className="text-xs font-medium text-slate-200">Drop Broadcasted Tx</span>
            </div>
            <p className="text-[11px] text-slate-500">
              Simulates mempool eviction so reconciler safely transitions to <span className="font-mono text-[#EF4444]">FAILED</span> & releases hold.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={() => onUpdate({ drop_broadcasted_tx: !config.drop_broadcasted_tx })}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
              config.drop_broadcasted_tx
                ? 'border-[#EF4444]/60 bg-[#EF4444]'
                : 'border-[#2A3347] bg-[#161B26]'
            }`}
            aria-label="Toggle drop broadcasted transaction"
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                config.drop_broadcasted_tx ? 'translate-x-5' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      </div>
    </div>
  );
}
