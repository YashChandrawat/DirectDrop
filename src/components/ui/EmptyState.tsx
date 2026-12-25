import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
}

export function EmptyState({ icon: Icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-12 px-6">
      <div className="h-12 w-12 rounded-2xl bg-surface-elevated border border-border-subtle flex items-center justify-center mb-4">
        <Icon className="h-5 w-5 text-content-secondary" />
      </div>
      <h3 className="text-base font-semibold text-content-primary">{title}</h3>
      <p className="text-sm text-content-secondary mt-1.5 max-w-sm leading-relaxed">{description}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}
