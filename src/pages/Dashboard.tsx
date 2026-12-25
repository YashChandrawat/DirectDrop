import { motion } from 'framer-motion';
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Clock,
  Laptop,
  Link2,
  ShieldCheck,
} from 'lucide-react';
import { ConnectionModeSelector } from '../components/dashboard/ConnectionModeSelector';
import { HeroIllustration } from '../components/dashboard/HeroIllustration';
import { HowToUseSection } from '../components/dashboard/HowToUseSection';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { StatusIndicator } from '../components/ui/StatusIndicator';
import { useAppStore } from '../stores/useAppStore';
import { useHistoryStore } from '../stores/useHistoryStore';
import { useSessionStore } from '../stores/useSessionStore';
import { formatBytes, formatRelativeTime } from '../utils/formatters';

export function Dashboard() {
  const setActivePage = useAppStore((s) => s.setActivePage);
  const setPairingModalOpen = useAppStore((s) => s.setPairingModalOpen);
  const activePeer = useSessionStore((s) => s.activePeer);
  const machineState = useSessionStore((s) => s.machineState);
  const records = useHistoryStore((s) => s.records);

  const recentRecords = records.slice(0, 4);

  return (
    <div className="space-y-8">
      {/* Hero Banner */}
      <section className="rounded-2xl bg-surface-card border border-border-subtle p-6 sm:p-8 lg:p-10 overflow-hidden relative">
        <div
          className="pointer-events-none absolute -top-20 right-0 h-64 w-64 rounded-full bg-accent-violet/10 blur-3xl"
          aria-hidden="true"
        />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center relative z-10">
          <div className="lg:col-span-7 space-y-4">
            <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-content-primary leading-[1.12]">
              Move data. Not boundaries.
            </h2>
            <p className="text-base sm:text-lg text-content-secondary max-w-lg leading-relaxed">
              Your files. Your devices. Your privacy. Stream files directly peer-to-peer with end-to-end AES-256-GCM encryption and zero cloud storage.
            </p>
            <div className="pt-2 flex flex-wrap items-center gap-3">
              <Button variant="primary" size="lg" onClick={() => setActivePage('send')}>
                <ArrowUpRight className="h-4 w-4" />
                <span>Send Files</span>
              </Button>
              <Button variant="secondary" size="lg" onClick={() => setPairingModalOpen(true)}>
                <Link2 className="h-4 w-4" />
                <span>{activePeer ? 'Manage Session' : 'Pair a Device'}</span>
              </Button>
            </div>
          </div>

          <div className="lg:col-span-5">
            <HeroIllustration />
          </div>
        </div>
      </section>

      {/* Main Action Cards */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <motion.button
          type="button"
          whileHover={{ y: -2 }}
          whileTap={{ scale: 0.99 }}
          transition={{ duration: 0.16 }}
          onClick={() => setActivePage('send')}
          className="text-left rounded-2xl bg-surface-card border border-border-subtle hover:border-accent-violet/45 p-6 transition-colors group cursor-pointer"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="h-11 w-11 rounded-xl bg-accent-violet-soft border border-accent-violet/20 flex items-center justify-center shrink-0">
              <ArrowUpRight className="h-5 w-5 text-accent-violet" />
            </div>
            <ArrowRight className="h-4 w-4 text-content-muted group-hover:text-accent-violet group-hover:translate-x-0.5 transition-all" />
          </div>
          <h3 className="text-lg font-semibold text-content-primary mt-5">Send Files</h3>
          <p className="text-sm text-content-secondary mt-1.5 leading-relaxed">
            Share files, photos, videos, archives, or entire folders directly with a paired device.
          </p>
        </motion.button>

        <motion.button
          type="button"
          whileHover={{ y: -2 }}
          whileTap={{ scale: 0.99 }}
          transition={{ duration: 0.16 }}
          onClick={() => setActivePage('receive')}
          className="text-left rounded-2xl bg-surface-card border border-border-subtle hover:border-accent-cyan/45 p-6 transition-colors group cursor-pointer"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="h-11 w-11 rounded-xl bg-accent-cyan-soft border border-accent-cyan/20 flex items-center justify-center shrink-0">
              <ArrowDownLeft className="h-5 w-5 text-accent-cyan" />
            </div>
            <ArrowRight className="h-4 w-4 text-content-muted group-hover:text-accent-cyan group-hover:translate-x-0.5 transition-all" />
          </div>
          <h3 className="text-lg font-semibold text-content-primary mt-5">Receive Files</h3>
          <p className="text-sm text-content-secondary mt-1.5 leading-relaxed">
            Review incoming transfers, verify SHA-256 integrity, and save files straight to disk.
          </p>
        </motion.button>
      </section>

      {/* Connection Mode Selector */}
      <ConnectionModeSelector />

      {/* Active Peer Session & Recent Local History */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-6 flex flex-col">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-border-subtle">
            <h3 className="text-base font-semibold text-content-primary">Active peer session</h3>
            <StatusIndicator state={machineState} compact />
          </div>

          {activePeer ? (
            <div className="pt-5 space-y-4 flex-1 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-xl bg-accent-violet-soft flex items-center justify-center shrink-0">
                    <Laptop className="h-5 w-5 text-accent-violet" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-content-primary truncate">{activePeer.label}</p>
                    <p className="text-xs text-content-secondary">
                      {activePeer.mode === 'remote' ? 'Remote Transfer' : activePeer.mode === 'mobile_hotspot' ? 'Mobile Hotspot' : 'Local Wi-Fi'}
                      {' · '}
                      {activePeer.fingerprintVerified ? 'SAS Verified' : 'Verify SAS'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 text-xs text-content-secondary">
                  <ShieldCheck className="h-4 w-4 text-accent-success shrink-0" />
                  <span className="font-mono tabular-nums truncate">{activePeer.fingerprint}</span>
                </div>
              </div>

              <div className="flex items-center gap-2.5 pt-2">
                <Button variant="primary" size="sm" onClick={() => setActivePage('send')}>
                  Send Files
                </Button>
                <Button variant="secondary" size="sm" onClick={() => setActivePage('devices')}>
                  View Device
                </Button>
              </div>
            </div>
          ) : (
            <EmptyState
              icon={Laptop}
              title="No device connected"
              description="Pair with another browser or phone to start an encrypted direct transfer."
              action={
                <Button variant="secondary" size="sm" onClick={() => setPairingModalOpen(true)}>
                  Pair a Device
                </Button>
              }
            />
          )}
        </Card>

        <Card className="p-6 flex flex-col">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-border-subtle">
            <h3 className="text-base font-semibold text-content-primary">Recent local activity</h3>
            {records.length > 0 ? (
              <button
                type="button"
                onClick={() => setActivePage('history')}
                className="text-xs font-medium text-accent-violet hover:underline cursor-pointer"
              >
                View all
              </button>
            ) : null}
          </div>

          {recentRecords.length > 0 ? (
            <div className="divide-y divide-border-subtle pt-1">
              {recentRecords.map((record) => (
                <div key={record.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {record.direction === 'sent' ? (
                      <ArrowUpRight className="h-4 w-4 text-accent-violet shrink-0" />
                    ) : (
                      <ArrowDownLeft className="h-4 w-4 text-accent-cyan shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-content-primary truncate">
                        {record.fileName}
                      </p>
                      <p className="text-xs text-content-secondary tabular-nums truncate">
                        {record.direction === 'sent' ? 'Sent to' : 'From'} {record.peerLabel} · {formatRelativeTime(record.completedAt)}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-mono text-content-secondary tabular-nums shrink-0">
                    {formatBytes(record.sizeBytes)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={Clock}
              title="No transfers yet"
              description="Completed transfers are logged privately in this browser's local storage only."
            />
          )}
        </Card>
      </section>

      {/* How to Use Guide */}
      <HowToUseSection />
    </div>
  );
}
