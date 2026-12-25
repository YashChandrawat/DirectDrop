import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, CheckCircle2, Info, X, AlertTriangle } from 'lucide-react';
import { useToastStore } from '../../stores/useToastStore';
import { cn } from '../../utils/cn';

const icons = {
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  error: AlertCircle,
};

const accents = {
  info: 'text-accent-cyan',
  success: 'text-accent-success',
  warning: 'text-accent-warning',
  error: 'text-accent-danger',
};

export function ToastContainer() {
  const toasts = useToastStore((s) => s.toasts);
  const dismiss = useToastStore((s) => s.dismiss);

  return (
    <div
      className="fixed bottom-20 md:bottom-6 right-4 sm:right-6 z-[60] flex flex-col gap-2.5 w-[calc(100vw-2rem)] max-w-sm pointer-events-none"
      aria-live="polite"
      aria-atomic="true"
    >
      <AnimatePresence initial={false}>
        {toasts.map((toast) => {
          const Icon = icons[toast.type];
          return (
            <motion.div
              key={toast.id}
              layout
              initial={{ opacity: 0, y: 18, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, x: 24, scale: 0.96 }}
              transition={{ duration: 0.2 }}
              className="pointer-events-auto rounded-xl bg-surface-card border border-border-strong shadow-xl px-4 py-3 flex items-start gap-3"
            >
              <Icon className={cn('h-4 w-4 mt-0.5 shrink-0', accents[toast.type])} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-content-primary leading-snug">{toast.title}</p>
                {toast.description ? (
                  <p className="text-xs text-content-secondary mt-0.5 leading-relaxed">
                    {toast.description}
                  </p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => dismiss(toast.id)}
                aria-label="Dismiss notification"
                className="text-content-muted hover:text-content-primary transition-colors cursor-pointer shrink-0"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
