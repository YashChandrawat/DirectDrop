import { motion } from 'framer-motion';
import { Laptop, Lock, Smartphone } from 'lucide-react';
import { useReducedMotionPreference } from '../../hooks/useReducedMotionPreference';
import type { ConnectionMachineState } from '../../types';
import { cn } from '../../utils/cn';

interface DeviceConnectionVisualProps {
  state: ConnectionMachineState;
  localLabel: string;
  remoteLabel?: string;
}

export function DeviceConnectionVisual({
  state,
  localLabel,
  remoteLabel = 'Waiting for device',
}: DeviceConnectionVisualProps) {
  const reduced = useReducedMotionPreference();
  const isActive =
    state === 'connected' || state === 'transferring' || state === 'verifying' || state === 'completed';
  const isWorking =
    state === 'initializing' || state === 'pairing' || state === 'waiting_for_peer' || state === 'negotiating' || state === 'connecting';

  return (
    <div className="flex items-center justify-between gap-3 py-4 px-2">
      <div className="flex flex-col items-center gap-1.5 w-28 min-w-0">
        <div className="h-12 w-12 rounded-2xl bg-surface-elevated border border-border-strong flex items-center justify-center">
          <Laptop className="h-5 w-5 text-accent-violet" />
        </div>
        <span className="text-xs font-medium text-content-primary truncate max-w-full">
          {localLabel}
        </span>
      </div>

      <div className="flex-1 flex flex-col items-center gap-1.5">
        <div className="relative w-full h-0.5 bg-border-subtle overflow-hidden rounded-full">
          {(isWorking || isActive) && !reduced ? (
            <motion.div
              className={cn(
                'absolute inset-y-0 w-1/2 rounded-full',
                isActive ? 'bg-accent-success' : 'bg-gradient-to-r from-accent-violet to-accent-cyan'
              )}
              animate={{ x: ['-100%', '220%'] }}
              transition={{ duration: isActive ? 1.8 : 1.4, repeat: Infinity, ease: 'linear' }}
            />
          ) : null}
          {isActive && reduced ? (
            <div className="absolute inset-0 bg-accent-success" />
          ) : null}
        </div>
        <span className="inline-flex items-center gap-1 text-[11px] text-content-secondary">
          <Lock className={cn('h-3 w-3', isActive ? 'text-accent-success' : 'text-content-muted')} />
          <span>{isActive ? 'AES-256-GCM' : isWorking ? 'Negotiating' : 'Standby'}</span>
        </span>
      </div>

      <div className="flex flex-col items-center gap-1.5 w-28 min-w-0">
        <div
          className={cn(
            'h-12 w-12 rounded-2xl border flex items-center justify-center transition-colors',
            isActive
              ? 'bg-accent-cyan-soft border-accent-cyan/40'
              : 'bg-surface-elevated border-border-subtle'
          )}
        >
          <Smartphone
            className={cn('h-5 w-5', isActive ? 'text-accent-cyan' : 'text-content-muted')}
          />
        </div>
        <span className="text-xs font-medium text-content-secondary truncate max-w-full">
          {remoteLabel}
        </span>
      </div>
    </div>
  );
}
