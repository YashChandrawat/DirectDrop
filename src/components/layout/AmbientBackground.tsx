import { motion } from 'framer-motion';
import { useReducedMotionPreference } from '../../hooks/useReducedMotionPreference';

export function AmbientBackground() {
  const reduced = useReducedMotionPreference();

  return (
    <div className="pointer-events-none fixed inset-0 overflow-hidden -z-10" aria-hidden="true">
      <motion.div
        animate={
          reduced
            ? undefined
            : {
                x: [0, 32, -18, 0],
                y: [0, -24, 18, 0],
                scale: [1, 1.06, 0.98, 1],
              }
        }
        transition={{ duration: 24, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute -top-44 -left-32 h-[520px] w-[520px] rounded-full bg-accent-violet/10 dark:bg-accent-violet/12 blur-[120px]"
      />
      <motion.div
        animate={
          reduced
            ? undefined
            : {
                x: [0, -28, 22, 0],
                y: [0, 22, -16, 0],
                scale: [1, 0.96, 1.05, 1],
              }
        }
        transition={{ duration: 28, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute -bottom-52 -right-32 h-[540px] w-[540px] rounded-full bg-accent-cyan/10 dark:bg-accent-cyan/10 blur-[130px]"
      />
    </div>
  );
}
