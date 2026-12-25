import { AnimatePresence, motion } from 'framer-motion';
import { ArrowDownLeft, ArrowUpRight, Clock, Laptop, LayoutDashboard, X } from 'lucide-react';
import { useAppStore } from '../../stores/useAppStore';
import { useSessionStore } from '../../stores/useSessionStore';
import { cn } from '../../utils/cn';
import { StatusIndicator } from '../ui/StatusIndicator';
import { BrandMark, NAV_ITEMS } from './Sidebar';

const BOTTOM_ITEMS = [
  { id: 'dashboard' as const, label: 'Home', icon: LayoutDashboard },
  { id: 'send' as const, label: 'Send', icon: ArrowUpRight },
  { id: 'receive' as const, label: 'Receive', icon: ArrowDownLeft },
  { id: 'devices' as const, label: 'Devices', icon: Laptop },
  { id: 'history' as const, label: 'History', icon: Clock },
];

export function MobileNav() {
  const activePage = useAppStore((s) => s.activePage);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const mobileDrawerOpen = useAppStore((s) => s.mobileDrawerOpen);
  const setMobileDrawerOpen = useAppStore((s) => s.setMobileDrawerOpen);
  const localDeviceLabel = useAppStore((s) => s.localDeviceLabel);
  const machineState = useSessionStore((s) => s.machineState);

  return (
    <>
      <AnimatePresence>
        {mobileDrawerOpen ? (
          <div className="fixed inset-0 z-50 md:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileDrawerOpen(false)}
              className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 34 }}
              className="relative z-10 h-full w-72 max-w-[85vw] bg-surface-secondary border-r border-border-subtle flex flex-col"
            >
              <div className="h-16 px-4 flex items-center justify-between border-b border-border-subtle">
                <BrandMark />
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(false)}
                  aria-label="Close navigation menu"
                  className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-content-secondary hover:text-content-primary hover:bg-surface-elevated cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <nav className="flex-1 p-3 flex flex-col gap-1">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = activePage === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActivePage(item.id)}
                      className={cn(
                        'flex items-center gap-3 h-11 px-3 rounded-xl text-sm font-medium transition-colors cursor-pointer whitespace-nowrap',
                        active
                          ? 'bg-accent-violet-soft text-content-primary border border-accent-violet/20'
                          : 'text-content-secondary hover:text-content-primary hover:bg-surface-elevated'
                      )}
                    >
                      <Icon className={cn('h-4 w-4 shrink-0', active && 'text-accent-violet')} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
              <div className="p-4 border-t border-border-subtle space-y-2">
                <StatusIndicator state={machineState} compact />
                <p className="text-xs font-medium text-content-primary truncate">{localDeviceLabel}</p>
                <p className="text-[11px] text-content-secondary pt-1 leading-snug">
                  Made with <span aria-label="love">❤️</span> by{' '}
                  <span className="font-medium text-content-primary">Yash Chandrawat</span>
                </p>
              </div>
            </motion.aside>
          </div>
        ) : null}
      </AnimatePresence>

      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-30 h-16 bg-surface-secondary/95 backdrop-blur-md border-t border-border-subtle grid grid-cols-5 px-1"
        aria-label="Mobile quick navigation"
      >
        {BOTTOM_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activePage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActivePage(item.id)}
              className={cn(
                'flex flex-col items-center justify-center gap-1 min-w-0 cursor-pointer transition-colors',
                active ? 'text-accent-violet' : 'text-content-secondary'
              )}
            >
              <Icon className="h-[18px] w-[18px] shrink-0" />
              <span className="text-[10px] font-medium truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
