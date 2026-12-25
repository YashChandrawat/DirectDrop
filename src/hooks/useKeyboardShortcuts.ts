import { useEffect } from 'react';

interface ShortcutHandlers {
  onNavigate?: (page: 'dashboard' | 'send' | 'receive' | 'devices' | 'history' | 'settings') => void;
  onOpenPairing?: () => void;
  onOpenHelp?: () => void;
}

export function useKeyboardShortcuts(handlers: ShortcutHandlers): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (isEditable) return;

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        handlers.onOpenPairing?.();
        return;
      }

      if (event.key === '?' && !event.metaKey && !event.ctrlKey) {
        event.preventDefault();
        handlers.onOpenHelp?.();
        return;
      }

      if (!event.altKey || event.metaKey || event.ctrlKey) return;
      const keyMap: Record<string, 'dashboard' | 'send' | 'receive' | 'devices' | 'history' | 'settings'> = {
        '1': 'dashboard',
        '2': 'send',
        '3': 'receive',
        '4': 'devices',
        '5': 'history',
        '6': 'settings',
      };
      const page = keyMap[event.key];
      if (page) {
        event.preventDefault();
        handlers.onNavigate?.(page);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handlers]);
}
