import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '../../utils/cn';

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  interactive?: boolean;
}

export function Card({ children, interactive = false, className, ...rest }: CardProps) {
  return (
    <div
      className={cn(
        'rounded-2xl bg-surface-card border border-border-subtle transition-colors duration-200',
        interactive && 'hover:border-border-strong',
        className
      )}
      {...rest}
    >
      {children}
    </div>
  );
}
