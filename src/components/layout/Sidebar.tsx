import { motion } from 'framer-motion';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Clock,
  Laptop,
  LayoutDashboard,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  ShieldCheck,
} from 'lucide-react';
import { useAppStore } from '../../stores/useAppStore';
import { useSessionStore } from '../../stores/useSessionStore';
import { useTransferStore } from '../../stores/useTransferStore';
import type { PageId } from '../../types';
import { cn } from '../../utils/cn';
import { StatusIndicator } from '../ui/StatusIndicator';

export interface NavItem {
  id: PageId;
  label: string;
  icon: typeof LayoutDashboard;
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'send', label: 'Send Files', icon: ArrowUpRight },
  { id: 'receive', label: 'Receive Files', icon: ArrowDownLeft },
  { id: 'devices', label: 'Devices', icon: Laptop },
  { id: 'history', label: 'Transfer History', icon: Clock },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function BrandMark({ collapsed = false }: { collapsed?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 min-w-0">
      <div className="h-8 w-8 rounded-xl bg-gradient-to-br from-[#8B5CF6] to-[#22D3EE] flex items-center justify-center shrink-0 shadow-[0_6px_20px_-6px_rgba(139,92,246,0.55)]">
        <svg viewBox="0 0 24 24" className="h-4.5 w-4.5 text-white" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M7 17L17 7" />
          <path d="M9 7h8v8" />
          <circle cx="6.5" cy="17.5" r="2" fill="currentColor" stroke="none" />
        </svg>
      </div>
      {!collapsed ? (
        <span className="font-display font-semibold text-[16px] tracking-tight text-content-primary whitespace-nowrap shrink-0">
          DirectDrop
        </span>
      ) : null}
    </div>
  );
}

export function Sidebar() {
  const activePage = useAppStore((s) => s.activePage);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const collapsed = useAppStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useAppStore((s) => s.toggleSidebar);
  const localDeviceLabel = useAppStore((s) => s.localDeviceLabel);
  const machineState = useSessionStore((s) => s.machineState);
  const incomingOffer = useSessionStore((s) => s.incomingOffer);
  const stagedCount = useTransferStore((s) => s.stagedFiles.length);

  return (
    <motion.aside
      initial={false}
      animate={{ width: collapsed ? 76 : 248 }}
      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
      className="hidden md:flex flex-col shrink-0 h-screen sticky top-0 bg-surface-secondary/90 backdrop-blur-md border-r border-border-subtle select-none z-20"
    >
      <div
        className={cn(
          'h-16 flex items-center border-b border-border-subtle shrink-0',
          collapsed ? 'justify-center px-2' : 'justify-between px-4'
        )}
      >
        <BrandMark collapsed={collapsed} />
        {!collapsed ? (
          <button
            type="button"
            onClick={toggleSidebar}
            aria-label="Collapse sidebar"
            className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-content-muted hover:text-content-primary hover:bg-surface-elevated transition-colors cursor-pointer shrink-0"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      <nav className="flex-1 px-2.5 py-4 flex flex-col gap-1 overflow-y-auto" aria-label="Main navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activePage === item.id;
          const count =
            item.id === 'send' && stagedCount > 0
              ? stagedCount
              : item.id === 'receive' && incomingOffer
              ? incomingOffer.files.length
              : null;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActivePage(item.id)}
              title={collapsed ? item.label : undefined}
              className={cn(
                'relative flex items-center gap-3 h-10 rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0',
                collapsed ? 'justify-center px-0' : 'px-3',
                active
                  ? 'text-content-primary'
                  : 'text-content-secondary hover:text-content-primary hover:bg-surface-elevated/70'
              )}
            >
              {active ? (
                <motion.span
                  layoutId="sidebar-active-indicator"
                  transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                  className="absolute inset-0 rounded-xl bg-accent-violet-soft border border-accent-violet/20"
                />
              ) : null}
              <Icon
                className={cn(
                  'h-[18px] w-[18px] relative z-10 shrink-0',
                  active ? 'text-accent-violet' : 'text-current'
                )}
              />
              {!collapsed ? (
                <span className="relative z-10 text-sm font-medium flex-1 text-left truncate">
                  {item.label}
                </span>
              ) : null}
              {!collapsed && count !== null ? (
                <span className="relative z-10 text-xs font-mono tabular-nums text-accent-cyan font-medium">
                  {count}
                </span>
              ) : null}
            </button>
          );
        })}

        {collapsed ? (
          <button
            type="button"
            onClick={toggleSidebar}
            aria-label="Expand sidebar"
            className="mt-2 h-10 rounded-xl flex items-center justify-center text-content-muted hover:text-content-primary hover:bg-surface-elevated transition-colors cursor-pointer"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        ) : null}
      </nav>

      <div className={cn('border-t border-border-subtle shrink-0', collapsed ? 'p-3' : 'p-4')}>
        {collapsed ? (
          <div className="flex flex-col items-center gap-2.5" title={`${localDeviceLabel} · Made with ❤️ by Yash Chandrawat`}>
            <ShieldCheck className="h-4 w-4 text-accent-success" />
            <span className={cn('h-2 w-2 rounded-full', machineState === 'connected' || machineState === 'transferring' ? 'bg-accent-success' : 'bg-content-muted')} />
            <span className="text-[11px] leading-none" aria-label="Made with love by Yash Chandrawat">❤️</span>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs text-content-secondary">
              <ShieldCheck className="h-3.5 w-3.5 text-accent-success shrink-0" />
              <span className="truncate">Direct · E2EE Ready</span>
            </div>
            <StatusIndicator state={machineState} compact />
            <div className="pt-2 border-t border-border-subtle space-y-1">
              <p className="text-xs font-medium text-content-primary truncate">{localDeviceLabel}</p>
              <p className="text-[11px] text-content-muted font-mono tabular-nums">v1.0.0</p>
              <p className="text-[11px] text-content-secondary pt-1.5 leading-snug">
                Made with <span aria-label="love">❤️</span> by{' '}
                <span className="font-medium text-content-primary">Yash Chandrawat</span>
              </p>
            </div>
          </div>
        )}
      </div>
    </motion.aside>
  );
}
