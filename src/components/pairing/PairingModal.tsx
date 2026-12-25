import { Check, ClipboardPaste, Copy, Eye, EyeOff, Globe, Link2, QrCode, Share2, ShieldCheck, ShieldX, Wifi } from 'lucide-react';
import QRCode from 'qrcode';
import { useCallback, useEffect, useState } from 'react';
import { useAppStore } from '../../stores/useAppStore';
import { useSessionStore } from '../../stores/useSessionStore';
import { useToastStore } from '../../stores/useToastStore';
import { cn } from '../../utils/cn';
import { formatShortCode } from '../../utils/formatters';
import { parsePairingPayload, type ParsedPairingPayload } from '../../utils/pairingLink';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { DeviceConnectionVisual } from './DeviceConnectionVisual';
import { QrScanner } from './QrScanner';

export function PairingModal() {
  const open = useAppStore((s) => s.pairingModalOpen);
  const onClose = useCallback(() => {
    useAppStore.getState().setPairingModalOpen(false);
  }, []);
  const selectedMode = useAppStore((s) => s.selectedMode);
  const setSelectedMode = useAppStore((s) => s.setSelectedMode);
  const localDeviceLabel = useAppStore((s) => s.localDeviceLabel);
  const hideCodeDefault = useAppStore((s) => s.settings.privacyModeHideCodeByDefault);

  const {
    machineState,
    pairingCode,
    pairingExpiresAt,
    qrPayload,
    offlineOfferJson,
    offlineAnswerJson,
    offlineCandidateCount,
    offlineUseStunAssist,
    activePeer,
    lastError,
    startRemoteHostSession,
    joinRemoteSession,
    setOfflineUseStunAssist,
    createOfflineOffer,
    acceptOfflineOfferCreateAnswer,
    applyOfflineAnswer,
    confirmSasFingerprint,
    disconnectSession,
  } = useSessionStore();

  const pushToast = useToastStore((s) => s.push);

  const [tab, setTab] = useState<'remote' | 'offline'>(
    selectedMode === 'remote' ? 'remote' : 'offline'
  );
  const [remoteAction, setRemoteAction] = useState<'host' | 'join'>('host');
  const [joinCode, setJoinCode] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [hideCode, setHideCode] = useState(hideCodeDefault);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [remainingSec, setRemainingSec] = useState<number | null>(null);

  // Offline SDP state
  const [offlineRole, setOfflineRole] = useState<'offer' | 'answer'>('offer');
  const [pastedOffer, setPastedOffer] = useState('');
  const [pastedAnswer, setPastedAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);

  useEffect(() => {
    if (open) {
      setTab(selectedMode === 'remote' ? 'remote' : 'offline');
      setHideCode(hideCodeDefault);
    } else {
      setScannerOpen(false);
    }
  }, [open, selectedMode, hideCodeDefault]);

  useEffect(() => {
    if (!qrPayload) {
      setQrDataUrl(null);
      return;
    }
    let active = true;
    QRCode.toDataURL(qrPayload, {
      margin: 2,
      width: 220,
      color: { dark: '#0f172a', light: '#f8fafc' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl(null);
      });
    return () => {
      active = false;
    };
  }, [qrPayload]);

  useEffect(() => {
    if (!pairingExpiresAt) {
      setRemainingSec(null);
      return;
    }
    const update = () => {
      const diff = Math.max(0, Math.floor((pairingExpiresAt - Date.now()) / 1000));
      setRemainingSec(diff);
    };
    update();
    const id = window.setInterval(update, 1000);
    return () => window.clearInterval(id);
  }, [pairingExpiresAt]);

  const isSecureContextOk =
    typeof window === 'undefined' ||
    (window.isSecureContext !== false && Boolean(globalThis.crypto?.subtle));

  const copyText = async (key: string, text: string) => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
      } else {
        throw new Error('fallback');
      }
      setCopiedKey(key);
      pushToast({ type: 'success', title: 'Copied to clipboard' });
      window.setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        ta.setSelectionRange(0, text.length);
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (!ok) throw new Error('execCommand failed');
        setCopiedKey(key);
        pushToast({ type: 'success', title: 'Copied to clipboard' });
        window.setTimeout(() => setCopiedKey(null), 1600);
      } catch {
        pushToast({
          type: 'warning',
          title: 'Select & copy manually',
          description: 'Tap inside the box, select all, and tap Copy.',
        });
      }
    }
  };

  const pasteInto = async (setter: (value: string) => void) => {
    try {
      if (!navigator.clipboard || typeof navigator.clipboard.readText !== 'function') {
        throw new Error('unavailable');
      }
      const text = await navigator.clipboard.readText();
      if (text && text.trim().length > 0) {
        setter(text.trim());
        pushToast({ type: 'info', title: 'Pasted from clipboard' });
      } else {
        pushToast({ type: 'warning', title: 'Clipboard is empty' });
      }
    } catch {
      pushToast({
        type: 'warning',
        title: 'Paste manually',
        description: 'Long-press or press Ctrl+V inside the text box.',
      });
    }
  };

  const shareText = async (title: string, text: string) => {
    try {
      if (navigator.share) {
        await navigator.share({ title, text });
      } else {
        await copyText('share', text);
      }
    } catch {
      // User dismissed native share sheet
    }
  };

  const handleStartRemote = async () => {
    setBusy(true);
    try {
      await startRemoteHostSession();
    } finally {
      setBusy(false);
    }
  };

  const handleJoinRemote = async (override?: ParsedPairingPayload) => {
    setBusy(true);
    try {
      const code = override?.pairingCode ?? joinCode;
      await joinRemoteSession(code, override?.sessionId);
    } finally {
      setBusy(false);
    }
  };

  const handleQrScanned = useCallback((payload: ParsedPairingPayload) => {
    setScannerOpen(false);
    setJoinCode(payload.pairingCode);
    setRemoteAction('join');
    pushToast({
      type: 'info',
      title: 'QR code scanned',
      description: `Connecting with code ${formatShortCode(payload.pairingCode)}…`,
    });
    void (async () => {
      setBusy(true);
      try {
        await joinRemoteSession(payload.pairingCode, payload.sessionId);
      } finally {
        setBusy(false);
      }
    })();
  }, [joinRemoteSession, pushToast]);

  const handleCreateOffer = async () => {
    setBusy(true);
    try {
      await createOfflineOffer(selectedMode === 'mobile_hotspot' ? 'mobile_hotspot' : 'local_wifi');
    } catch {
      // handled in store
    } finally {
      setBusy(false);
    }
  };

  const handleCreateAnswer = async () => {
    if (!pastedOffer.trim()) return;
    setBusy(true);
    try {
      await acceptOfflineOfferCreateAnswer(
        selectedMode === 'mobile_hotspot' ? 'mobile_hotspot' : 'local_wifi',
        pastedOffer
      );
    } catch {
      // handled in store
    } finally {
      setBusy(false);
    }
  };

  const handleApplyAnswer = async () => {
    if (!pastedAnswer.trim()) return;
    setBusy(true);
    try {
      await applyOfflineAnswer(pastedAnswer);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={activePeer ? 'Active Peer Session' : 'Pair a Device'}
      description={
        activePeer
          ? 'Verify the matching encryption fingerprint on both screens.'
          : 'Connect directly using a temporary 6-digit code or offline LAN bundle.'
      }
      maxWidthClass="max-w-lg"
    >
      <div className="space-y-5">
        <DeviceConnectionVisual
          state={machineState}
          localLabel={localDeviceLabel}
          remoteLabel={activePeer?.label}
        />

        {!isSecureContextOk ? (
          <p className="text-xs text-accent-warning bg-accent-warning/10 border border-accent-warning/25 rounded-xl px-3.5 py-2.5 leading-relaxed">
            This browser blocked encryption because the page is not using <strong>https://</strong> or <strong>localhost</strong>. Open DirectDrop over your secure HTTPS link on both devices.
          </p>
        ) : null}

        {activePeer ? (
          <div className="space-y-4">
            <div className="rounded-xl bg-surface-elevated border border-border-subtle p-4 space-y-2">
              <div className="flex items-center justify-between text-xs text-content-secondary">
                <span>Encryption fingerprint (SAS)</span>
                <span className={cn(activePeer.fingerprintVerified ? 'text-accent-success font-medium' : 'text-accent-warning font-medium')}>
                  {activePeer.fingerprintVerified ? 'Verified' : 'Unverified'}
                </span>
              </div>
              <p className="font-mono text-lg sm:text-xl font-semibold tracking-wider text-content-primary text-center py-1 tabular-nums">
                {activePeer.fingerprint}
              </p>
              <p className="text-xs text-content-muted text-center">
                Path: {activePeer.transportPath === 'direct-local'
                  ? 'Direct LAN'
                  : activePeer.transportPath === 'direct-srflx'
                  ? 'Direct P2P (STUN)'
                  : activePeer.transportPath === 'turn-relayed'
                  ? 'Relayed (TURN)'
                  : 'Negotiating path'}
              </p>
            </div>

            {!activePeer.fingerprintVerified ? (
              <div className="grid grid-cols-2 gap-3">
                <Button variant="primary" onClick={() => void confirmSasFingerprint(true)}>
                  <ShieldCheck className="h-4 w-4" />
                  <span>Codes Match</span>
                </Button>
                <Button variant="danger" onClick={() => void confirmSasFingerprint(false)}>
                  <ShieldX className="h-4 w-4" />
                  <span>Mismatch</span>
                </Button>
              </div>
            ) : null}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border-subtle">
              <Button variant="danger" size="sm" onClick={() => disconnectSession()}>
                Disconnect
              </Button>
              <Button variant="secondary" size="sm" onClick={onClose}>
                Done
              </Button>
            </div>
          </div>
        ) : (
          <>
            {/* Mode Switch */}
            <div className="grid grid-cols-2 p-1 rounded-xl bg-surface-elevated border border-border-subtle">
              <button
                type="button"
                onClick={() => {
                  setTab('remote');
                  setSelectedMode('remote');
                }}
                className={cn(
                  'h-9 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap',
                  tab === 'remote'
                    ? 'bg-surface-card text-content-primary border border-border-subtle shadow-sm'
                    : 'text-content-secondary hover:text-content-primary'
                )}
              >
                <Globe className="h-3.5 w-3.5" />
                <span>Remote Code</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('offline');
                  if (selectedMode === 'remote') setSelectedMode('local_wifi');
                }}
                className={cn(
                  'h-9 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap',
                  tab === 'offline'
                    ? 'bg-surface-card text-content-primary border border-border-subtle shadow-sm'
                    : 'text-content-secondary hover:text-content-primary'
                )}
              >
                <Wifi className="h-3.5 w-3.5" />
                <span>Offline LAN / Hotspot</span>
              </button>
            </div>

            {tab === 'remote' ? (
              <div className="space-y-4">
                <div className="flex items-center gap-4 border-b border-border-subtle text-sm">
                  <button
                    type="button"
                    onClick={() => setRemoteAction('host')}
                    className={cn(
                      'pb-2.5 font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap',
                      remoteAction === 'host'
                        ? 'border-accent-violet text-content-primary'
                        : 'border-transparent text-content-secondary hover:text-content-primary'
                    )}
                  >
                    Create Pairing Code
                  </button>
                  <button
                    type="button"
                    onClick={() => setRemoteAction('join')}
                    className={cn(
                      'pb-2.5 font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap',
                      remoteAction === 'join'
                        ? 'border-accent-violet text-content-primary'
                        : 'border-transparent text-content-secondary hover:text-content-primary'
                    )}
                  >
                    Enter Code
                  </button>
                </div>

                {remoteAction === 'host' ? (
                  <div className="space-y-4">
                    {pairingCode ? (
                      <div className="flex flex-col items-center gap-4 py-2">
                        {qrDataUrl ? (
                          <div className="p-2.5 rounded-2xl bg-[#f8fafc] border border-border-strong shadow-md">
                            <img src={qrDataUrl} alt="Pairing QR Code" className="h-40 w-40 rounded-lg" />
                          </div>
                        ) : null}

                        <div className="text-center space-y-1">
                          <div className="flex items-center justify-center gap-2">
                            <span className="font-mono text-3xl font-semibold tracking-[0.18em] text-content-primary tabular-nums">
                              {hideCode ? '••• •••' : formatShortCode(pairingCode)}
                            </span>
                            <button
                              type="button"
                              onClick={() => setHideCode((v) => !v)}
                              aria-label={hideCode ? 'Show pairing code' : 'Hide pairing code'}
                              className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-content-secondary hover:text-content-primary hover:bg-surface-elevated cursor-pointer"
                            >
                              {hideCode ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => void copyText('code', pairingCode)}
                              aria-label="Copy pairing code"
                              className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-content-secondary hover:text-content-primary hover:bg-surface-elevated cursor-pointer"
                            >
                              {copiedKey === 'code' ? <Check className="h-4 w-4 text-accent-success" /> : <Copy className="h-4 w-4" />}
                            </button>
                          </div>
                          {remainingSec !== null ? (
                            <p className="text-xs text-content-muted tabular-nums">
                              Expires in {Math.floor(remainingSec / 60)}:{String(remainingSec % 60).padStart(2, '0')} · Single-use session
                            </p>
                          ) : null}
                        </div>

                        <div className="flex flex-wrap items-center justify-center gap-2">
                          {qrPayload ? (
                            <>
                              <Button variant="secondary" size="sm" onClick={() => void copyText('link', qrPayload)}>
                                {copiedKey === 'link' ? <Check className="h-3.5 w-3.5 text-accent-success" /> : <Link2 className="h-3.5 w-3.5" />}
                                <span>{copiedKey === 'link' ? 'Link Copied' : 'Copy Invite Link'}</span>
                              </Button>
                              {typeof navigator !== 'undefined' && typeof navigator.share === 'function' ? (
                                <Button variant="secondary" size="sm" onClick={() => void shareText('DirectDrop Pairing Link', qrPayload)}>
                                  <Share2 className="h-3.5 w-3.5" />
                                  <span>Share</span>
                                </Button>
                              ) : null}
                            </>
                          ) : null}
                          <Button variant="secondary" size="sm" loading={busy} onClick={() => void handleStartRemote()}>
                            Regenerate Code
                          </Button>
                          <Button variant="ghost" size="sm" onClick={() => disconnectSession()}>
                            Cancel
                          </Button>
                        </div>
                        <p className="text-[11px] text-content-muted text-center max-w-xs leading-relaxed">
                          Scan this QR code with your phone Camera app or the in-app scanner on the other device to connect automatically.
                        </p>
                      </div>
                    ) : (
                      <div className="text-center py-4 space-y-4">
                        <p className="text-sm text-content-secondary leading-relaxed">
                          Generate a temporary 6-digit code and QR code backed by the ephemeral signaling server.
                        </p>
                        <Button variant="primary" size="lg" loading={busy} onClick={() => void handleStartRemote()}>
                          Generate Pairing Code
                        </Button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-4 py-2">
                    {scannerOpen ? (
                      <QrScanner
                        onScan={handleQrScanned}
                        onClose={() => setScannerOpen(false)}
                      />
                    ) : (
                      <>
                        <Button
                          variant="cyan"
                          size="md"
                          className="w-full"
                          onClick={() => setScannerOpen(true)}
                        >
                          <QrCode className="h-4 w-4" />
                          <span>Scan QR Code</span>
                        </Button>

                        <div className="flex items-center gap-3 text-[11px] text-content-muted">
                          <span className="flex-1 h-px bg-border-subtle" />
                          <span>or enter 6-digit code</span>
                          <span className="flex-1 h-px bg-border-subtle" />
                        </div>

                        <div>
                          <label htmlFor="dd-join-code" className="block text-xs font-medium text-content-secondary mb-2">
                            6-digit pairing code from the other device
                          </label>
                          <input
                            id="dd-join-code"
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            autoComplete="one-time-code"
                            enterKeyHint="go"
                            value={joinCode}
                            onChange={(e) => {
                              const raw = e.target.value;
                              const parsedUrl = parsePairingPayload(raw);
                              if (parsedUrl && raw.trim().length > 6) {
                                setJoinCode(parsedUrl.pairingCode);
                                void handleJoinRemote(parsedUrl);
                                return;
                              }
                              setJoinCode(raw.replace(/\D/g, '').slice(0, 6));
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && joinCode.length === 6 && !busy) {
                                void handleJoinRemote();
                              }
                            }}
                            placeholder="000000"
                            className="w-full h-12 rounded-xl bg-surface-elevated border border-border-strong px-4 text-center font-mono text-2xl tracking-[0.28em] text-content-primary focus:outline-none focus:ring-2 focus:ring-accent-violet/60 tabular-nums"
                          />
                        </div>
                        <Button
                          variant="primary"
                          size="lg"
                          className="w-full"
                          loading={busy}
                          disabled={joinCode.length !== 6}
                          onClick={() => void handleJoinRemote()}
                        >
                          Connect to Device
                        </Button>
                      </>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center gap-4 border-b border-border-subtle text-sm">
                  <button
                    type="button"
                    onClick={() => setOfflineRole('offer')}
                    className={cn(
                      'pb-2.5 font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap',
                      offlineRole === 'offer'
                        ? 'border-accent-cyan text-content-primary'
                        : 'border-transparent text-content-secondary hover:text-content-primary'
                    )}
                  >
                    1. Host (Create Offer)
                  </button>
                  <button
                    type="button"
                    onClick={() => setOfflineRole('answer')}
                    className={cn(
                      'pb-2.5 font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap',
                      offlineRole === 'answer'
                        ? 'border-accent-cyan text-content-primary'
                        : 'border-transparent text-content-secondary hover:text-content-primary'
                    )}
                  >
                    2. Guest (Paste Offer)
                  </button>
                </div>

                {offlineRole === 'offer' ? (
                  <div className="space-y-3">
                    <p className="text-xs text-content-secondary leading-relaxed">
                      <strong>Step 1:</strong> Generate an Offer code and send it to the other device. <strong>Step 2:</strong> Paste their Answer code below to connect directly.
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Button variant="cyan" size="sm" loading={busy} onClick={() => void handleCreateOffer()}>
                        {offlineOfferJson ? 'Regenerate Offer Code' : 'Generate Local Offer'}
                      </Button>
                      {offlineCandidateCount !== null ? (
                        <span className={cn('text-[11px] tabular-nums', offlineCandidateCount > 0 ? 'text-accent-success' : 'text-accent-warning')}>
                          {offlineCandidateCount > 0
                            ? `Ready · ${offlineCandidateCount} local address${offlineCandidateCount === 1 ? '' : 'es'}`
                            : '0 addresses found'}
                        </span>
                      ) : null}
                    </div>

                    {offlineOfferJson ? (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs text-content-secondary">
                          <span>1. Send this Offer code to Guest</span>
                          <div className="flex items-center gap-3">
                            {typeof navigator !== 'undefined' && typeof navigator.share === 'function' ? (
                              <button
                                type="button"
                                onClick={() => void shareText('DirectDrop Offer Code', offlineOfferJson)}
                                className="inline-flex items-center gap-1 text-accent-cyan hover:underline cursor-pointer"
                              >
                                <Share2 className="h-3 w-3" />
                                <span>Share</span>
                              </button>
                            ) : null}
                            <button
                              type="button"
                              onClick={() => void copyText('offer', offlineOfferJson)}
                              className="inline-flex items-center gap-1 text-accent-cyan hover:underline cursor-pointer"
                            >
                              {copiedKey === 'offer' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                              <span>{copiedKey === 'offer' ? 'Copied' : 'Copy'}</span>
                            </button>
                          </div>
                        </div>
                        <textarea
                          readOnly
                          rows={2}
                          value={offlineOfferJson}
                          onFocus={(e) => e.currentTarget.select()}
                          className="w-full rounded-xl bg-surface-elevated border border-border-subtle p-2.5 text-[11px] font-mono text-content-secondary resize-none break-all"
                        />
                      </div>
                    ) : null}

                    <div className="space-y-1.5 pt-1">
                      <div className="flex items-center justify-between text-xs text-content-secondary">
                        <label htmlFor="dd-answer-paste">2. Paste Guest Answer code</label>
                        <button
                          type="button"
                          onClick={() => void pasteInto(setPastedAnswer)}
                          className="inline-flex items-center gap-1 text-accent-violet hover:underline cursor-pointer"
                        >
                          <ClipboardPaste className="h-3 w-3" />
                          <span>Paste</span>
                        </button>
                      </div>
                      <textarea
                        id="dd-answer-paste"
                        rows={2}
                        value={pastedAnswer}
                        onChange={(e) => setPastedAnswer(e.target.value)}
                        placeholder="DD1...."
                        className="w-full rounded-xl bg-surface-elevated border border-border-strong p-2.5 text-base sm:text-[11px] font-mono text-content-primary focus:outline-none focus:ring-2 focus:ring-accent-cyan/60 resize-none break-all"
                      />
                    </div>
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={
                        !pastedAnswer.trim() ||
                        (machineState === 'connecting' && offlineAnswerJson === pastedAnswer.trim())
                      }
                      loading={
                        busy ||
                        (machineState === 'connecting' && offlineAnswerJson === pastedAnswer.trim())
                      }
                      onClick={() => void handleApplyAnswer()}
                    >
                      {machineState === 'connecting' && offlineAnswerJson === pastedAnswer.trim()
                        ? 'Connecting...'
                        : 'Complete Local Link'}
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-xs text-content-secondary">
                      <label htmlFor="dd-offer-paste">1. Paste Host Offer code</label>
                      <button
                        type="button"
                        onClick={() => void pasteInto(setPastedOffer)}
                        className="inline-flex items-center gap-1 text-accent-cyan hover:underline cursor-pointer"
                      >
                        <ClipboardPaste className="h-3 w-3" />
                        <span>Paste</span>
                      </button>
                    </div>
                    <textarea
                      id="dd-offer-paste"
                      rows={2}
                      value={pastedOffer}
                      onChange={(e) => setPastedOffer(e.target.value)}
                      placeholder="DD1...."
                      className="w-full rounded-xl bg-surface-elevated border border-border-strong p-2.5 text-base sm:text-[11px] font-mono text-content-primary focus:outline-none focus:ring-2 focus:ring-accent-cyan/60 resize-none break-all"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Button
                        variant="cyan"
                        size="sm"
                        disabled={!pastedOffer.trim()}
                        loading={busy}
                        onClick={() => void handleCreateAnswer()}
                      >
                        Generate Answer Code
                      </Button>
                      {offlineCandidateCount !== null ? (
                        <span className={cn('text-[11px] tabular-nums', offlineCandidateCount > 0 ? 'text-accent-success' : 'text-accent-warning')}>
                          {offlineCandidateCount > 0
                            ? `Ready · ${offlineCandidateCount} local address${offlineCandidateCount === 1 ? '' : 'es'}`
                            : '0 addresses found'}
                        </span>
                      ) : null}
                    </div>

                    {offlineAnswerJson ? (
                      <div className="space-y-1.5 pt-1">
                        <div className="flex items-center justify-between gap-2 text-xs text-content-secondary">
                          <span>2. Send this Answer code back to Host</span>
                          <div className="flex items-center gap-3">
                            {typeof navigator !== 'undefined' && typeof navigator.share === 'function' ? (
                              <button
                                type="button"
                                onClick={() => void shareText('DirectDrop Answer Code', offlineAnswerJson)}
                                className="inline-flex items-center gap-1 text-accent-cyan hover:underline cursor-pointer"
                              >
                                <Share2 className="h-3 w-3" />
                                <span>Share</span>
                              </button>
                            ) : null}
                            <button
                              type="button"
                              onClick={() => void copyText('answer', offlineAnswerJson)}
                              className="inline-flex items-center gap-1 text-accent-cyan hover:underline cursor-pointer"
                            >
                              {copiedKey === 'answer' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                              <span>{copiedKey === 'answer' ? 'Copied' : 'Copy'}</span>
                            </button>
                          </div>
                        </div>
                        <textarea
                          readOnly
                          rows={2}
                          value={offlineAnswerJson}
                          onFocus={(e) => e.currentTarget.select()}
                          className="w-full rounded-xl bg-surface-elevated border border-border-subtle p-2.5 text-[11px] font-mono text-content-secondary resize-none break-all"
                        />
                      </div>
                    ) : null}
                  </div>
                )}

                <label className="flex items-start gap-2.5 pt-2 border-t border-border-subtle text-xs text-content-secondary cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={offlineUseStunAssist}
                    onChange={(e) => setOfflineUseStunAssist(e.target.checked)}
                    className="mt-0.5 accent-[var(--accent-cyan)] cursor-pointer"
                  />
                  <span>
                    <span className="font-medium text-content-primary">STUN assist</span> (turn on if both devices are online and your browser hides local Wi-Fi/hotspot addresses). Files still transfer directly peer-to-peer.
                  </span>
                </label>
              </div>
            )}

            {lastError ? (
              <div className="text-xs text-accent-danger bg-accent-danger/10 border border-accent-danger/20 rounded-xl px-3.5 py-2.5 space-y-2">
                <p className="leading-relaxed">{lastError}</p>
                {tab === 'offline' ? (
                  <button
                    type="button"
                    onClick={() => {
                      setTab('remote');
                      setSelectedMode('remote');
                    }}
                    className="font-medium text-content-primary underline hover:text-accent-cyan cursor-pointer"
                  >
                    Switch to Remote Code (6-digit pairing)
                  </button>
                ) : null}
              </div>
            ) : null}
          </>
        )}
      </div>
    </Modal>
  );
}
