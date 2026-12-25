import { HelpCircle, Link2, Menu, Settings } from 'lucide-react';
import { useAppStore } from '../../stores/useAppStore';
import { useSessionStore } from '../../stores/useSessionStore';
import type { PageId } from '../../types';
import { Button } from '../ui/Button';
import { StatusIndicator } from '../ui/StatusIndicator';

const PAGE_TITLES: Record<PageId, string> = {
  dashboard: 'Dashboard',
  send: 'Send Files',
  receive: 'Receive Files',
  devices: 'Devices',
  history: 'Transfer History',
  settings: 'Settings',
};

export function TopBar() {
  const activePage = useAppStore((s) => s.activePage);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const setMobileDrawerOpen = useAppStore((s) => s.setMobileDrawerOpen);
  const setPairingModalOpen = useAppStore((s) => s.setPairingModalOpen);
  const setHelpModalOpen = useAppStore((s) => s.setHelpModalOpen);
  const machineState = useSessionStore((s) => s.machineState);
  const activePeer = useSessionStore((s) => s.activePeer);

  return (
    <header className="h-16 sticky top-0 z-10 bg-surface-main/80 backdrop-blur-md border-b border-border-subtle flex items-center justify-between gap-4 px-4 sm:px-6 lg:px-8 shrink-0">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={() => setMobileDrawerOpen(true)}
          aria-label="Open navigation menu"
          className="md:hidden h-9 w-9 rounded-xl inline-flex items-center justify-center text-content-secondary hover:text-content-primary hover:bg-surface-elevated transition-colors cursor-pointer shrink-0"
        >
          <Menu className="h-5 w-5" />
        </button>
        <h1 className="text-[17px] sm:text-lg font-semibold text-content-primary tracking-tight whitespace-nowrap truncate">
          {PAGE_TITLES[activePage]}
        </h1>
      </div>

      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        <div className="hidden sm:flex items-center gap-2.5 pr-1">
          <StatusIndicator state={machineState} compact />
          {activePeer ? (
            <span className="text-xs text-content-muted whitespace-nowrap">
              · {activePeer.label}
            </span>
          ) : null}
        </div>

        <Button
          variant={activePeer ? 'secondary' : 'primary'}
          size="sm"
          onClick={() => setPairingModalOpen(true)}
        >
          <Link2 className="h-3.5 w-3.5" />
          <span>{activePeer ? 'Session' : 'Pair Device'}</span>
        </Button>

        <button
          type="button"
          onClick={() => setHelpModalOpen(true)}
          aria-label="Help and shortcuts"
          title="Help (?)"
          className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-content-secondary hover:text-content-primary hover:bg-surface-elevated transition-colors cursor-pointer shrink-0"
        >
          <HelpCircle className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={() => setActivePage('settings')}
          aria-label="Open settings"
          title="Settings"
          className="hidden sm:inline-flex h-8 w-8 rounded-lg items-center justify-center text-content-secondary hover:text-content-primary hover:bg-surface-elevated transition-colors cursor-pointer shrink-0"
        >
          <Settings className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
}
