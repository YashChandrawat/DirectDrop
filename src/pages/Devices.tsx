import { Info, Laptop, Link2, ShieldCheck, ShieldX, Unlink } from 'lucide-react';
import { DeviceConnectionVisual } from '../components/pairing/DeviceConnectionVisual';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { StatusIndicator } from '../components/ui/StatusIndicator';
import { useAppStore } from '../stores/useAppStore';
import { useSessionStore } from '../stores/useSessionStore';
import { formatRelativeTime } from '../utils/formatters';

export function Devices() {
  const localDeviceLabel = useAppStore((s) => s.localDeviceLabel);
  const setPairingModalOpen = useAppStore((s) => s.setPairingModalOpen);
  const { machineState, activePeer, confirmSasFingerprint, disconnectSession } = useSessionStore();

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-content-primary tracking-tight">
            Connected devices
          </h2>
          <p className="text-sm text-content-secondary mt-1">
            Manage your active peer session and confirm matching encryption fingerprints.
          </p>
        </div>

        <Button variant="primary" size="sm" onClick={() => setPairingModalOpen(true)}>
          <Link2 className="h-3.5 w-3.5" />
          <span>{activePeer ? 'Open Session Panel' : 'Pair a Device'}</span>
        </Button>
      </div>

      <Card className="p-6 space-y-5">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-border-subtle">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-content-primary">This device</h3>
            <p className="text-sm text-content-secondary truncate mt-0.5">{localDeviceLabel}</p>
          </div>
          <StatusIndicator state={machineState} compact />
        </div>

        {activePeer ? (
          <div className="space-y-5">
            <DeviceConnectionVisual
              state={machineState}
              localLabel={localDeviceLabel}
              remoteLabel={activePeer.label}
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-border-subtle">
              <div>
                <p className="text-xs text-content-muted">Transport path</p>
                <p className="text-sm font-medium text-content-primary mt-0.5">
                  {activePeer.transportPath === 'direct-local'
                    ? 'Direct LAN'
                    : activePeer.transportPath === 'direct-srflx'
                    ? 'Direct P2P (STUN)'
                    : activePeer.transportPath === 'turn-relayed'
                    ? 'Relayed (TURN)'
                    : 'Detecting…'}
                </p>
              </div>
              <div>
                <p className="text-xs text-content-muted">Connected</p>
                <p className="text-sm font-medium text-content-primary mt-0.5">
                  {formatRelativeTime(activePeer.connectedAt)}
                </p>
              </div>
              <div>
                <p className="text-xs text-content-muted">SAS verification</p>
                <p className="text-sm font-medium text-content-primary mt-0.5">
                  {activePeer.fingerprintVerified ? 'Confirmed' : 'Pending review'}
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-surface-elevated border border-border-subtle p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-xs text-content-secondary">Short Authentication String (SAS)</p>
                <p className="font-mono text-lg font-semibold text-content-primary tracking-wider tabular-nums mt-0.5">
                  {activePeer.fingerprint}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {!activePeer.fingerprintVerified ? (
                  <>
                    <Button variant="primary" size="sm" onClick={() => void confirmSasFingerprint(true)}>
                      <ShieldCheck className="h-3.5 w-3.5" />
                      <span>Confirm Match</span>
                    </Button>
                    <Button variant="danger" size="sm" onClick={() => void confirmSasFingerprint(false)}>
                      <ShieldX className="h-3.5 w-3.5" />
                      <span>Reject</span>
                    </Button>
                  </>
                ) : null}
                <Button variant="secondary" size="sm" onClick={() => disconnectSession()}>
                  <Unlink className="h-3.5 w-3.5" />
                  <span>Disconnect</span>
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <EmptyState
            icon={Laptop}
            title="No active peer connection"
            description="Connect two devices over Local Wi-Fi, Mobile Hotspot, or Remote Transfer using a 6-digit pairing code."
            action={
              <Button variant="primary" size="sm" onClick={() => setPairingModalOpen(true)}>
                Pair a Device
              </Button>
            }
          />
        )}
      </Card>

      <Card className="p-5 flex items-start gap-3.5 bg-surface-secondary/70">
        <Info className="h-4 w-4 text-accent-cyan mt-0.5 shrink-0" />
        <div className="space-y-1 text-xs text-content-secondary leading-relaxed">
          <p className="font-medium text-content-primary">Why there is no automatic LAN radar</p>
          <p>
            Standard web browsers intentionally block raw mDNS and UDP subnet scanning to protect your privacy. DirectDrop never fabricates nearby devices — pairing is always explicit via QR code, 6-digit code, or offline SDP exchange.
          </p>
        </div>
      </Card>
    </div>
  );
}
