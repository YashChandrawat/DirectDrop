import type { ConnectionMachineState } from '../../types';
import { cn } from '../../utils/cn';

const STATE_LABELS: Record<ConnectionMachineState, { label: string; colorClass: string; pulse?: boolean }> = {
  idle: { label: 'Ready', colorClass: 'bg-content-muted' },
  initializing: { label: 'Initializing', colorClass: 'bg-accent-cyan', pulse: true },
  pairing: { label: 'Pairing', colorClass: 'bg-accent-violet', pulse: true },
  waiting_for_peer: { label: 'Waiting for peer', colorClass: 'bg-accent-warning', pulse: true },
  negotiating: { label: 'Negotiating', colorClass: 'bg-accent-cyan', pulse: true },
  connecting: { label: 'Connecting', colorClass: 'bg-accent-cyan', pulse: true },
  connected: { label: 'Connected · Encrypted', colorClass: 'bg-accent-success', pulse: true },
  reconnecting: { label: 'Reconnecting…', colorClass: 'bg-accent-warning', pulse: true },
  transferring: { label: 'Transferring', colorClass: 'bg-accent-violet', pulse: true },
  paused: { label: 'Paused', colorClass: 'bg-accent-warning' },
  verifying: { label: 'Verifying SHA-256', colorClass: 'bg-accent-cyan', pulse: true },
  completed: { label: 'Completed', colorClass: 'bg-accent-success' },
  failed: { label: 'Connection failed', colorClass: 'bg-accent-danger' },
  disconnected: { label: 'Disconnected', colorClass: 'bg-content-muted' },
  cancelled: { label: 'Cancelled', colorClass: 'bg-accent-warning' },
};

interface StatusIndicatorProps {
  state: ConnectionMachineState;
  compact?: boolean;
  className?: string;
}

export function StatusIndicator({ state, compact = false, className }: StatusIndicatorProps) {
  const info = STATE_LABELS[state];
  return (
    <span className={cn('inline-flex items-center gap-2 whitespace-nowrap shrink-0', className)}>
      <span className="relative flex h-2 w-2 shrink-0">
        {info.pulse ? (
          <span
            className={cn(
              'animate-ping absolute inline-flex h-full w-full rounded-full opacity-60',
              info.colorClass
            )}
          />
        ) : null}
        <span className={cn('relative inline-flex rounded-full h-2 w-2', info.colorClass)} />
      </span>
      <span className={cn('font-medium text-content-secondary', compact ? 'text-xs' : 'text-[13px]')}>
        {info.label}
      </span>
    </span>
  );
}
