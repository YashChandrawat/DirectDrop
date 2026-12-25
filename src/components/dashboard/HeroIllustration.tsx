import { motion } from 'framer-motion';
import { Laptop, Lock, Smartphone } from 'lucide-react';
import { useReducedMotionPreference } from '../../hooks/useReducedMotionPreference';

export function HeroIllustration() {
  const reduced = useReducedMotionPreference();

  return (
    <div className="relative flex items-center justify-center w-full max-w-md mx-auto py-4 select-none">
      {/* Soft center glow */}
      <div
        className="absolute inset-x-10 top-1/2 -translate-y-1/2 h-24 rounded-full bg-gradient-to-r from-accent-violet/20 via-accent-cyan/20 to-accent-violet/20 blur-2xl pointer-events-none"
        aria-hidden="true"
      />

      {/* Left Device Node */}
      <motion.div
        animate={reduced ? undefined : { y: [0, -5, 0] }}
        transition={{ duration: 4.5, repeat: Infinity, ease: 'easeInOut' }}
        className="relative z-10 h-20 w-20 sm:h-24 sm:w-24 rounded-2xl bg-surface-secondary border border-border-strong shadow-lg flex flex-col items-center justify-center gap-1.5"
      >
        <Laptop className="h-7 w-7 sm:h-8 sm:w-8 text-accent-violet" />
        <span className="text-[11px] font-medium text-content-secondary">Sender</span>
      </motion.div>

      {/* Animated Bridge */}
      <div className="relative flex-1 h-16 flex items-center justify-center mx-2 sm:mx-4">
        <svg viewBox="0 0 180 48" className="w-full h-12 overflow-visible" aria-hidden="true">
          <defs>
            <linearGradient id="dd-bridge-grad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="var(--accent-violet)" />
              <stop offset="50%" stopColor="var(--accent-cyan)" />
              <stop offset="100%" stopColor="var(--accent-violet)" />
            </linearGradient>
          </defs>
          <path
            d="M 4 24 C 50 8, 130 40, 176 24"
            fill="none"
            stroke="var(--border-strong)"
            strokeWidth="2"
            strokeDasharray="4 6"
          />
          <motion.path
            d="M 4 24 C 50 8, 130 40, 176 24"
            fill="none"
            stroke="url(#dd-bridge-grad)"
            strokeWidth="2.5"
            strokeLinecap="round"
            initial={reduced ? false : { pathLength: 0.35, pathOffset: 0 }}
            animate={reduced ? { pathLength: 1 } : { pathOffset: [0, 1] }}
            transition={
              reduced
                ? undefined
                : { duration: 2.8, repeat: Infinity, ease: 'linear' }
            }
          />
        </svg>

        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 h-9 w-9 rounded-full bg-surface-card border border-border-strong flex items-center justify-center shadow-md">
          <Lock className="h-3.5 w-3.5 text-accent-cyan" />
        </div>
      </div>

      {/* Right Device Node */}
      <motion.div
        animate={reduced ? undefined : { y: [0, 5, 0] }}
        transition={{ duration: 4.5, repeat: Infinity, ease: 'easeInOut', delay: 0.6 }}
        className="relative z-10 h-20 w-20 sm:h-24 sm:w-24 rounded-2xl bg-surface-secondary border border-border-strong shadow-lg flex flex-col items-center justify-center gap-1.5"
      >
        <Smartphone className="h-7 w-7 sm:h-8 sm:w-8 text-accent-cyan" />
        <span className="text-[11px] font-medium text-content-secondary">Receiver</span>
      </motion.div>
    </div>
  );
}
