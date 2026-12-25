import { AnimatePresence, motion } from 'framer-motion';
import { Globe, Smartphone, Wifi } from 'lucide-react';
import { CONNECTION_MODES } from '../../data/connectionModes';
import { useAppStore } from '../../stores/useAppStore';
import type { ConnectionMode } from '../../types';
import { cn } from '../../utils/cn';
import { Button } from '../ui/Button';

const MODE_ICONS: Record<ConnectionMode, typeof Wifi> = {
  local_wifi: Wifi,
  mobile_hotspot: Smartphone,
  remote: Globe,
};

export function ConnectionModeSelector() {
  const selectedMode = useAppStore((s) => s.selectedMode);
  const setSelectedMode = useAppStore((s) => s.setSelectedMode);
  const setPairingModalOpen = useAppStore((s) => s.setPairingModalOpen);

  const activeDef = CONNECTION_MODES.find((m) => m.id === selectedMode) ?? CONNECTION_MODES[2];

  return (
    <section className="rounded-2xl bg-surface-card border border-border-subtle p-5 sm:p-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-border-subtle">
        <div>
          <h2 className="text-base font-semibold text-content-primary tracking-tight">
            Connection mode
          </h2>
          <p className="text-sm text-content-secondary mt-0.5">
            Choose how your devices negotiate an encrypted WebRTC tunnel.
          </p>
        </div>

        <div
          className="inline-flex p-1 rounded-xl bg-surface-elevated border border-border-subtle self-start sm:self-auto"
          role="tablist"
          aria-label="Connection modes"
        >
          {CONNECTION_MODES.map((mode) => {
            const Icon = MODE_ICONS[mode.id];
            const active = selectedMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedMode(mode.id)}
                className={cn(
                  'relative flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer',
                  active ? 'text-content-primary' : 'text-content-secondary hover:text-content-primary'
                )}
              >
                {active ? (
                  <motion.span
                    layoutId="connection-mode-tab"
                    transition={{ type: 'spring', stiffness: 450, damping: 34 }}
                    className="absolute inset-0 rounded-lg bg-surface-card shadow-sm border border-border-subtle"
                  />
                ) : null}
                <Icon className={cn('h-3.5 w-3.5 relative z-10', active && 'text-accent-violet')} />
                <span className="relative z-10">{mode.shortTitle}</span>
              </button>
            );
          })}
        </div>
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={activeDef.id}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.18 }}
          className="pt-5 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
        >
          <div className="lg:col-span-5 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-medium text-accent-cyan">
              <span>{activeDef.internetLabel}</span>
              <span className="text-content-muted">·</span>
              <span className="text-content-secondary">{activeDef.mechanism}</span>
            </div>
            <p className="text-sm text-content-primary leading-relaxed">{activeDef.summary}</p>
            <p className="text-xs text-content-muted leading-relaxed pt-1">{activeDef.caveat}</p>
            <div className="pt-2">
              <Button variant="secondary" size="sm" onClick={() => setPairingModalOpen(true)}>
                Open {activeDef.shortTitle} Pairing
              </Button>
            </div>
          </div>

          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-4">
            {activeDef.steps.map((step, idx) => (
              <div key={idx} className="space-y-1.5">
                <span className="font-mono text-xs text-accent-violet font-semibold tabular-nums">
                  0{idx + 1}
                </span>
                <p className="text-xs text-content-secondary leading-relaxed">{step}</p>
              </div>
            ))}
          </div>
        </motion.div>
      </AnimatePresence>
    </section>
  );
}
