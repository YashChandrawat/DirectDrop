import { AnimatePresence, motion } from 'framer-motion';
import { BookOpen, Globe, ShieldCheck, Smartphone, Wifi } from 'lucide-react';
import { useState } from 'react';
import { cn } from '../../utils/cn';
import { Card } from '../ui/Card';

type GuideTab = 'quick' | 'mobile' | 'offline';

interface GuideStep {
  title: string;
  detail: string;
}

const GUIDES: Record<GuideTab, { label: string; icon: typeof Globe; steps: GuideStep[]; note: string }> = {
  quick: {
    label: '6-Digit Code',
    icon: Globe,
    steps: [
      {
        title: 'Open DirectDrop on both devices',
        detail: 'Use two browser tabs, two browsers, or two different devices connected to the internet.',
      },
      {
        title: 'Create a pairing code',
        detail: 'On Device 1, click Pair Device → Generate Pairing Code to get a temporary 6-digit code and QR code.',
      },
      {
        title: 'Connect the second device',
        detail: 'On Device 2, click Pair Device → Enter Code, type the 6 digits, and click Connect to Device.',
      },
      {
        title: 'Send, accept & save',
        detail: 'Pick your files on Send Files and click Send Encrypted Files. On the receiver, click Accept & Receive, then Save File.',
      },
    ],
    note: 'Codes expire automatically and work only once. No files are ever uploaded to a cloud server.',
  },
  mobile: {
    label: 'Mobile ↔ PC',
    icon: Smartphone,
    steps: [
      {
        title: 'Use the secure https:// link',
        detail: 'Open your deployed https:// link on both your phone and PC. Phone browsers block encryption on plain http:// addresses.',
      },
      {
        title: 'Pair with the 6-digit code',
        detail: 'Tap Pair Device on your PC to generate a code, then enter that same code on your phone.',
      },
      {
        title: 'Choose files on your phone',
        detail: 'Go to Send Files → Choose Files to select photos, videos, PDFs, ZIPs, or any document from your phone.',
      },
      {
        title: 'Save on your PC',
        detail: 'Click Accept & Receive on your PC. Wait until verification finishes, then click Save File.',
      },
    ],
    note: 'Keep both screens awake while transferring large videos so your phone does not pause the browser tab.',
  },
  offline: {
    label: 'Offline LAN',
    icon: Wifi,
    steps: [
      {
        title: 'Join the same Wi-Fi or hotspot',
        detail: 'Connect both devices to the same Wi-Fi network or mobile hotspot before starting.',
      },
      {
        title: 'Host generates an Offer code',
        detail: 'Click Pair Device → Offline LAN / Hotspot → 1. Host → Generate Local Offer, then copy or share the DD1... code.',
      },
      {
        title: 'Guest creates an Answer code',
        detail: 'On the other device, switch to 2. Guest, paste the Offer code, click Generate Answer Code, and send it back.',
      },
      {
        title: 'Complete the link once',
        detail: 'On the Host, paste the Answer code and click Complete Local Link once. Wait a few seconds for the green connected dot.',
      },
    ],
    note: 'If your hotspot blocks device-to-device traffic or hides local addresses, check STUN assist and generate fresh codes, or switch to the 6-digit code tab.',
  },
};

const TAB_KEYS: GuideTab[] = ['quick', 'mobile', 'offline'];

export function HowToUseSection() {
  const [activeTab, setActiveTab] = useState<GuideTab>('quick');
  const active = GUIDES[activeTab];

  return (
    <Card className="p-5 sm:p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-border-subtle">
        <div className="flex items-start gap-3">
          <div className="h-9 w-9 rounded-xl bg-accent-violet-soft border border-accent-violet/20 flex items-center justify-center shrink-0">
            <BookOpen className="h-4 w-4 text-accent-violet" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-content-primary tracking-tight">
              How to use DirectDrop
            </h3>
            <p className="text-xs sm:text-sm text-content-secondary mt-0.5">
              Quick step-by-step instructions to send files safely in seconds.
            </p>
          </div>
        </div>

        <div
          className="inline-flex p-1 rounded-xl bg-surface-elevated border border-border-subtle self-start sm:self-auto"
          role="tablist"
          aria-label="How to use guides"
        >
          {TAB_KEYS.map((key) => {
            const item = GUIDES[key];
            const Icon = item.icon;
            const isActive = activeTab === key;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(key)}
                className={cn(
                  'relative flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer',
                  isActive ? 'text-content-primary' : 'text-content-secondary hover:text-content-primary'
                )}
              >
                {isActive ? (
                  <motion.span
                    layoutId="how-to-use-tab"
                    transition={{ type: 'spring', stiffness: 450, damping: 34 }}
                    className="absolute inset-0 rounded-lg bg-surface-card shadow-sm border border-border-subtle"
                  />
                ) : null}
                <Icon className={cn('h-3.5 w-3.5 relative z-10', isActive && 'text-accent-cyan')} />
                <span className="relative z-10">{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={activeTab}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.18 }}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {active.steps.map((step, index) => (
              <div key={step.title} className="space-y-1.5">
                <span className="font-mono text-xs font-semibold text-accent-cyan tabular-nums">
                  0{index + 1}
                </span>
                <p className="text-sm font-semibold text-content-primary leading-snug">
                  {step.title}
                </p>
                <p className="text-xs text-content-secondary leading-relaxed">
                  {step.detail}
                </p>
              </div>
            ))}
          </div>

          <div className="flex items-start gap-2.5 pt-3 border-t border-border-subtle text-xs text-content-muted leading-relaxed">
            <ShieldCheck className="h-3.5 w-3.5 text-accent-success mt-0.5 shrink-0" />
            <span>{active.note}</span>
          </div>
        </motion.div>
      </AnimatePresence>
    </Card>
  );
}
