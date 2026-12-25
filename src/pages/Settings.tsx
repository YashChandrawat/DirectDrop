import { Check, Monitor, Moon, ShieldCheck, Sun } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Toggle } from '../components/ui/Toggle';
import { useAppStore } from '../stores/useAppStore';
import { useToastStore } from '../stores/useToastStore';
import type { ConnectionMode, ThemePreference } from '../types';
import { cn } from '../utils/cn';

export function Settings() {
  const localDeviceLabel = useAppStore((s) => s.localDeviceLabel);
  const setLocalDeviceLabel = useAppStore((s) => s.setLocalDeviceLabel);
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const pushToast = useToastStore((s) => s.push);

  const [labelDraft, setLabelDraft] = useState(localDeviceLabel);
  const [savedLabel, setSavedLabel] = useState(false);

  const handleSaveLabel = (event: FormEvent) => {
    event.preventDefault();
    setLocalDeviceLabel(labelDraft);
    setSavedLabel(true);
    pushToast({ type: 'success', title: 'Device label updated' });
    window.setTimeout(() => setSavedLabel(false), 1800);
  };

  const themes: Array<{ id: ThemePreference; label: string; icon: typeof Moon }> = [
    { id: 'dark', label: 'Dark', icon: Moon },
    { id: 'light', label: 'Light', icon: Sun },
    { id: 'system', label: 'System', icon: Monitor },
  ];

  const chunkOptions: Array<{ value: 65536 | 262144 | 524288; label: string }> = [
    { value: 65536, label: '64 KiB' },
    { value: 262144, label: '256 KiB' },
    { value: 524288, label: '512 KiB' },
  ];

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h2 className="text-xl font-semibold text-content-primary tracking-tight">Settings</h2>
        <p className="text-sm text-content-secondary mt-1">
          Configure device identity, appearance, encryption verification, and streaming transfer preferences.
        </p>
      </div>

      {/* Device Identity */}
      <Card className="p-6 space-y-4">
        <div>
          <h3 className="text-base font-semibold text-content-primary">Device identity</h3>
          <p className="text-xs text-content-secondary mt-0.5">
            Shown to your paired peer after the encrypted handshake completes.
          </p>
        </div>

        <form onSubmit={handleSaveLabel} className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            maxLength={48}
            value={labelDraft}
            onChange={(e) => setLabelDraft(e.target.value)}
            aria-label="Local device label"
            className="flex-1 h-10 rounded-xl bg-surface-elevated border border-border-strong px-3.5 text-sm text-content-primary focus:outline-none focus:ring-2 focus:ring-accent-violet/60"
          />
          <Button type="submit" variant="primary" size="md">
            {savedLabel ? <Check className="h-4 w-4" /> : null}
            <span>{savedLabel ? 'Saved' : 'Save Label'}</span>
          </Button>
        </form>
      </Card>

      {/* Appearance */}
      <Card className="p-6 space-y-4">
        <div>
          <h3 className="text-base font-semibold text-content-primary">Appearance</h3>
          <p className="text-xs text-content-secondary mt-0.5">
            Switch between dark, light, or follow your operating system preference.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-3 max-w-md">
          {themes.map((t) => {
            const Icon = t.icon;
            const active = settings.theme === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => updateSettings({ theme: t.id })}
                className={cn(
                  'h-11 rounded-xl border flex items-center justify-center gap-2 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap',
                  active
                    ? 'bg-accent-violet-soft border-accent-violet text-content-primary'
                    : 'bg-surface-elevated/60 border-border-subtle text-content-secondary hover:text-content-primary hover:border-border-strong'
                )}
              >
                <Icon className="h-4 w-4" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </Card>

      {/* Privacy & Security */}
      <Card className="p-6">
        <div className="pb-3 border-b border-border-subtle">
          <h3 className="text-base font-semibold text-content-primary">Privacy & verification</h3>
          <p className="text-xs text-content-secondary mt-0.5">
            Controls how incoming sessions and encryption fingerprints are enforced.
          </p>
        </div>
        <div className="divide-y divide-border-subtle">
          <Toggle
            label="Require manual accept"
            description="Review file names and total size before accepting incoming transfers."
            checked={settings.requireManualAccept}
            onChange={(v) => updateSettings({ requireManualAccept: v })}
          />
          <Toggle
            label="Require SAS fingerprint verification"
            description="Block sending or auto-accepting until both screens confirm matching security codes."
            checked={settings.requireSasVerification}
            onChange={(v) => updateSettings({ requireSasVerification: v })}
          />
          <Toggle
            label="Hide pairing code by default"
            description="Blur 6-digit codes when opening the pairing modal on shared screens."
            checked={settings.privacyModeHideCodeByDefault}
            onChange={(v) => updateSettings({ privacyModeHideCodeByDefault: v })}
          />
        </div>
      </Card>

      {/* Transfer Engine */}
      <Card className="p-6 space-y-4">
        <div className="pb-3 border-b border-border-subtle">
          <h3 className="text-base font-semibold text-content-primary">Transfer engine</h3>
          <p className="text-xs text-content-secondary mt-0.5">
            Adjust default mode, streaming chunk size, and queue behavior.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-content-primary">Chunk size</p>
            <p className="text-xs text-content-secondary mt-0.5">
              64 KiB recommended. Automatically capped to each browser&apos;s safe WebRTC packet limit.
            </p>
          </div>
          <div className="inline-flex p-1 rounded-xl bg-surface-elevated border border-border-subtle self-start">
            {chunkOptions.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => updateSettings({ chunkSizeBytes: opt.value })}
                className={cn(
                  'h-8 px-3 rounded-lg text-xs font-mono cursor-pointer transition-colors whitespace-nowrap',
                  settings.chunkSizeBytes === opt.value
                    ? 'bg-surface-card text-content-primary border border-border-subtle shadow-sm'
                    : 'text-content-secondary hover:text-content-primary'
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
          <div>
            <p className="text-sm font-medium text-content-primary">Default connection mode</p>
            <p className="text-xs text-content-secondary mt-0.5">
              Pre-selected tab when opening the pairing modal.
            </p>
          </div>
          <select
            value={settings.defaultMode}
            onChange={(e) => updateSettings({ defaultMode: e.target.value as ConnectionMode })}
            aria-label="Default connection mode"
            className="h-9 rounded-xl bg-surface-elevated border border-border-strong px-3 text-xs font-medium text-content-primary cursor-pointer focus:outline-none focus:ring-2 focus:ring-accent-violet/50"
          >
            <option value="remote">Remote Transfer</option>
            <option value="local_wifi">Local Wi-Fi</option>
            <option value="mobile_hotspot">Mobile Hotspot</option>
          </select>
        </div>

        <div className="divide-y divide-border-subtle pt-2 border-t border-border-subtle">
          <Toggle
            label="Transfer notifications"
            description="Show toast alerts when peers connect, send offers, or finish verification."
            checked={settings.transferNotifications}
            onChange={(v) => updateSettings({ transferNotifications: v })}
          />
          <Toggle
            label="Clear staged queue after send"
            description="Automatically remove staged files once the peer verifies all SHA-256 checksums."
            checked={settings.autoClearStagedAfterSend}
            onChange={(v) => updateSettings({ autoClearStagedAfterSend: v })}
          />
        </div>
      </Card>

      {/* Architecture Transparency */}
      <Card className="p-5 flex items-start gap-3.5 bg-surface-secondary/70">
        <ShieldCheck className="h-4 w-4 text-accent-success mt-0.5 shrink-0" />
        <div className="space-y-1 text-xs text-content-secondary leading-relaxed">
          <p className="font-medium text-content-primary">Zero-storage architecture</p>
          <p>
            The signaling server exchanges temporary session codes and WebRTC SDP metadata only. It has no file upload endpoints, stores no transfer history, and expires sessions automatically. End-to-end encryption uses ephemeral non-extractable ECDH (P-256), HKDF-SHA256, and AES-256-GCM inside your browser.
          </p>
        </div>
      </Card>
    </div>
  );
}
