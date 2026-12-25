import { AnimatePresence } from 'framer-motion';
import { Keyboard, ShieldCheck } from 'lucide-react';
import { useEffect } from 'react';
import { AppShell } from './components/layout/AppShell';
import { PageTransition } from './components/layout/PageTransition';
import { PairingModal } from './components/pairing/PairingModal';
import { Modal } from './components/ui/Modal';
import { ToastContainer } from './components/ui/ToastContainer';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import { Dashboard } from './pages/Dashboard';
import { Devices } from './pages/Devices';
import { History } from './pages/History';
import { ReceiveFiles } from './pages/ReceiveFiles';
import { SendFiles } from './pages/SendFiles';
import { Settings } from './pages/Settings';
import { useAppStore } from './stores/useAppStore';
import { useSessionStore } from './stores/useSessionStore';
import { consumePairingParamsFromUrl } from './utils/pairingLink';

export default function App() {
  const activePage = useAppStore((s) => s.activePage);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const setPairingModalOpen = useAppStore((s) => s.setPairingModalOpen);
  const helpModalOpen = useAppStore((s) => s.helpModalOpen);
  const setHelpModalOpen = useAppStore((s) => s.setHelpModalOpen);
  const theme = useAppStore((s) => s.settings.theme);

  // Sync Tailwind dark class and mobile theme-color meta tag
  useEffect(() => {
    const root = document.documentElement;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');

    const applyTheme = () => {
      const isDark = theme === 'dark' || (theme === 'system' && mq.matches);
      root.classList.toggle('dark', isDark);
      const metaTheme = document.querySelector('meta[name="theme-color"]');
      if (metaTheme) {
        metaTheme.setAttribute('content', isDark ? '#08090D' : '#F4F6FA');
      }
    };

    applyTheme();
    if (theme === 'system') {
      mq.addEventListener('change', applyTheme);
      return () => mq.removeEventListener('change', applyTheme);
    }
    return undefined;
  }, [theme]);

  useKeyboardShortcuts({
    onNavigate: setActivePage,
    onOpenPairing: () => setPairingModalOpen(true),
    onOpenHelp: () => setHelpModalOpen(true),
  });

  // Keep peer connection alive across mobile app / browser tab switches
  useEffect(() => {
    return useSessionStore.getState().initLifecycleListeners();
  }, []);

  // Auto-join when opened from a scanned QR code link (?pair=123456&sid=...)
  useEffect(() => {
    const payload = consumePairingParamsFromUrl();
    if (!payload) return;
    useAppStore.getState().setSelectedMode('remote');
    useAppStore.getState().setPairingModalOpen(true);
    void useSessionStore.getState().joinRemoteSession(payload.pairingCode, payload.sessionId);
  }, []);

  const renderPage = () => {
    switch (activePage) {
      case 'send':
        return <SendFiles />;
      case 'receive':
        return <ReceiveFiles />;
      case 'devices':
        return <Devices />;
      case 'history':
        return <History />;
      case 'settings':
        return <Settings />;
      case 'dashboard':
      default:
        return <Dashboard />;
    }
  };

  return (
    <>
      <AppShell>
        <AnimatePresence mode="wait">
          <PageTransition key={activePage}>{renderPage()}</PageTransition>
        </AnimatePresence>
      </AppShell>

      <PairingModal />

      <Modal
        open={helpModalOpen}
        onClose={() => setHelpModalOpen(false)}
        title="How DirectDrop works"
        description="Keyboard shortcuts and quick privacy reference."
        maxWidthClass="max-w-md"
      >
        <div className="space-y-5 text-sm">
          <div className="flex items-start gap-3">
            <ShieldCheck className="h-4 w-4 text-accent-success mt-0.5 shrink-0" />
            <p className="text-content-secondary leading-relaxed">
              Every transfer is encrypted inside your browser using ephemeral ECDH P-256 keys and AES-256-GCM before leaving your device. Confirm matching SAS codes for protection against relay or signaling tampering.
            </p>
          </div>

          <div className="space-y-2 pt-3 border-t border-border-subtle">
            <div className="flex items-center gap-2 text-xs font-medium text-content-primary mb-2">
              <Keyboard className="h-3.5 w-3.5 text-accent-violet" />
              <span>Keyboard shortcuts</span>
            </div>
            {[
              { keys: 'Ctrl / ⌘ + K', action: 'Open device pairing' },
              { keys: 'Alt + 1 – 6', action: 'Switch between pages' },
              { keys: '?', action: 'Open this help panel' },
              { keys: 'Esc', action: 'Close active modal' },
            ].map((item) => (
              <div key={item.keys} className="flex items-center justify-between text-xs py-1">
                <span className="text-content-secondary">{item.action}</span>
                <kbd className="px-2 py-0.5 rounded bg-surface-elevated border border-border-subtle font-mono text-content-primary">
                  {item.keys}
                </kbd>
              </div>
            ))}
          </div>
        </div>
      </Modal>

      <ToastContainer />
    </>
  );
}
