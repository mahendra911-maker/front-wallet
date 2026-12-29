import type { AttemptState, WithdrawalState } from '../lib/types';

type BadgeState = WithdrawalState | AttemptState;

const STYLE_MAP: Record<BadgeState, { bg: string; text: string; dot: string; border: string }> = {
  // Emerald (#10B981)
  SETTLED: {
    bg: 'bg-[#10B981]/10',
    text: 'text-[#10B981]',
    dot: 'bg-[#10B981]',
    border: 'border-[#10B981]/25',
  },
  CONFIRMED: {
    bg: 'bg-[#10B981]/10',
    text: 'text-[#10B981]',
    dot: 'bg-[#10B981]',
    border: 'border-[#10B981]/25',
  },
  // Blue (#3B82F6)
  REQUESTED: {
    bg: 'bg-[#3B82F6]/10',
    text: 'text-[#3B82F6]',
    dot: 'bg-[#3B82F6]',
    border: 'border-[#3B82F6]/25',
  },
  SCREENING: {
    bg: 'bg-[#3B82F6]/10',
    text: 'text-[#3B82F6]',
    dot: 'bg-[#3B82F6]',
    border: 'border-[#3B82F6]/25',
  },
  QUEUED_OUTBOX: {
    bg: 'bg-[#3B82F6]/10',
    text: 'text-[#3B82F6]',
    dot: 'bg-[#3B82F6]',
    border: 'border-[#3B82F6]/25',
  },
  CREATED: {
    bg: 'bg-[#3B82F6]/10',
    text: 'text-[#3B82F6]',
    dot: 'bg-[#3B82F6]',
    border: 'border-[#3B82F6]/25',
  },
  SUBMITTED: {
    bg: 'bg-[#3B82F6]/10',
    text: 'text-[#3B82F6]',
    dot: 'bg-[#3B82F6]',
    border: 'border-[#3B82F6]/25',
  },
  // Amber (#F59E0B)
  PENDING_APPROVAL: {
    bg: 'bg-[#F59E0B]/10',
    text: 'text-[#F59E0B]',
    dot: 'bg-[#F59E0B]',
    border: 'border-[#F59E0B]/25',
  },
  BROADCAST: {
    bg: 'bg-[#F59E0B]/10',
    text: 'text-[#F59E0B]',
    dot: 'bg-[#F59E0B]',
    border: 'border-[#F59E0B]/25',
  },
  // Purple/Orange (#F97316 / #A855F7)
  UNKNOWN: {
    bg: 'bg-[#F97316]/10',
    text: 'text-[#F97316]',
    dot: 'bg-[#F97316]',
    border: 'border-[#F97316]/25',
  },
  REPLACED: {
    bg: 'bg-[#A855F7]/10',
    text: 'text-[#A855F7]',
    dot: 'bg-[#A855F7]',
    border: 'border-[#A855F7]/25',
  },
  // Rose (#EF4444)
  REJECTED: {
    bg: 'bg-[#EF4444]/10',
    text: 'text-[#EF4444]',
    dot: 'bg-[#EF4444]',
    border: 'border-[#EF4444]/25',
  },
  FAILED: {
    bg: 'bg-[#EF4444]/10',
    text: 'text-[#EF4444]',
    dot: 'bg-[#EF4444]',
    border: 'border-[#EF4444]/25',
  },
  DROPPED: {
    bg: 'bg-[#EF4444]/10',
    text: 'text-[#EF4444]',
    dot: 'bg-[#EF4444]',
    border: 'border-[#EF4444]/25',
  },
};

interface StatusBadgeProps {
  state: BadgeState;
  pulse?: boolean;
  className?: string;
}

export function StatusBadge({ state, pulse = false, className = '' }: StatusBadgeProps) {
  const s = STYLE_MAP[state] ?? STYLE_MAP.REQUESTED;
  const shouldPulse =
    pulse || state === 'BROADCAST' || state === 'PENDING_APPROVAL' || state === 'UNKNOWN' || state === 'QUEUED_OUTBOX';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[11px] font-medium tracking-wide whitespace-nowrap ${s.bg} ${s.text} ${s.border} ${className}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot} ${shouldPulse ? 'animate-pulse' : ''}`} />
      {state}
    </span>
  );
}
