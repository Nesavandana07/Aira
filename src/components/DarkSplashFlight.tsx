import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';

interface DarkSplashFlightProps {
  visible: boolean;
  greeting: string;
  onStartAudio?: () => void;
  onComplete: () => void;
}

type SplashPhase = 'flying_in' | 'speaking' | 'guiding' | 'pointing';

const STARS = Array.from({ length: 32 }, (_, i) => ({
  id: i,
  left: `${(i * 37) % 100}%`,
  top: `${(i * 53 + 7) % 100}%`,
  size: (i % 3) + 2,
  delay: (i % 6) * 0.32,
  color: i % 3 === 0 ? '#f9a8d4' : i % 3 === 1 ? '#c4b5fd' : '#fde68a',
}));

// Decorative fairy dust ribbon tracing Aira's descending S-curve dive
const DIVE_TRAIL = [
  { x: '-26vw', y: '-28vh', delay: 0.12, size: 7, color: '#fde68a' },
  { x: '-20vw', y: '-18vh', delay: 0.22, size: 9, color: '#f9a8d4' },
  { x: '-14vw', y: '-10vh', delay: 0.32, size: 6, color: '#ddd6fe' },
  { x: '-8vw', y: '-3vh', delay: 0.42, size: 10, color: '#fde68a' },
  { x: '-3vw', y: '2vh', delay: 0.52, size: 8, color: '#fbcfe8' },
  { x: '2vw', y: '0vh', delay: 0.62, size: 7, color: '#ffffff' },
];

export const DarkSplashFlight: React.FC<DarkSplashFlightProps> = ({
  visible,
  greeting,
  onStartAudio,
  onComplete,
}) => {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const [phase, setPhase] = useState<SplashPhase>('flying_in');

  useEffect(() => {
    if (!visible) return;
    setPhase('flying_in');
    onStartAudio?.();

    const t1 = window.setTimeout(() => setPhase('speaking'), prefersReducedMotion ? 200 : 1400);
    const t2 = window.setTimeout(() => setPhase('guiding'), prefersReducedMotion ? 1100 : 2750);
    const t3 = window.setTimeout(() => setPhase('pointing'), prefersReducedMotion ? 1600 : 3550);
    const t4 = window.setTimeout(() => onComplete(), prefersReducedMotion ? 2300 : 4400);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.clearTimeout(t4);
    };
  }, [visible, onComplete, onStartAudio, prefersReducedMotion]);

  const poseSrc =
    phase === 'pointing'
      ? '/aira/pointing.png'
      : phase === 'speaking'
        ? '/aira/speaking.png'
        : '/aira/flying.png';

  const characterAnimate = prefersReducedMotion
    ? { x: 0, y: 0, scale: 1, rotate: 0, opacity: 1 }
    : phase === 'flying_in'
      ? {
          x: ['-34vw', '-18vw', '8vw', '-3vw', '0vw'],
          y: ['-34vh', '-12vh', '5vh', '-2vh', '0vh'],
          scale: [0.5, 0.8, 1.09, 1.04, 1],
          rotate: [-20, -10, 12, -4, 0],
          opacity: [0.15, 1, 1, 1, 1],
        }
      : phase === 'guiding'
        ? {
            x: [0, 34, 18],
            y: [0, -18, 4],
            scale: [1.02, 1.08, 1.03],
            rotate: [0, 11, -3],
            opacity: 1,
          }
        : phase === 'pointing'
          ? { x: 18, y: 6, scale: 1.04, rotate: 0, opacity: 1 }
          : { x: 0, y: [-5, 5, -5], scale: 1.03, rotate: 0, opacity: 1 };

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="aira-dark-splash"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, scale: 1.04 }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center overflow-hidden bg-[#09090f]"
        >
          {/* Ambient radial nebula */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at 50% 45%, rgba(236,72,153,0.2), transparent 46%), radial-gradient(circle at 28% 30%, rgba(253,230,138,0.1), transparent 36%), radial-gradient(circle at 72% 72%, rgba(139,92,246,0.16), transparent 40%)',
            }}
          />

          {/* Subtle twinkling star / sparkle dust */}
          {!prefersReducedMotion &&
            STARS.map((star) => (
              <motion.span
                key={star.id}
                aria-hidden="true"
                className="pointer-events-none absolute rounded-full"
                style={{
                  left: star.left,
                  top: star.top,
                  width: star.size,
                  height: star.size,
                  backgroundColor: star.color,
                  boxShadow: `0 0 10px ${star.color}`,
                }}
                animate={{ opacity: [0.15, 0.95, 0.15], scale: [0.8, 1.35, 0.8] }}
                transition={{
                  duration: 2.2,
                  repeat: Infinity,
                  delay: star.delay,
                  ease: 'easeInOut',
                }}
              />
            ))}

          {/* Descending dive sparkle trail */}
          {!prefersReducedMotion &&
            DIVE_TRAIL.map((dot, idx) => (
              <motion.span
                key={idx}
                aria-hidden="true"
                initial={{ x: dot.x, y: dot.y, opacity: 0, scale: 0.2 }}
                animate={{
                  opacity: [0, 0.95, 0],
                  scale: [0.3, 1.25, 0.4],
                }}
                transition={{
                  delay: dot.delay,
                  duration: 1.4,
                  ease: 'easeOut',
                }}
                className="pointer-events-none absolute rounded-full"
                style={{
                  width: dot.size,
                  height: dot.size,
                  backgroundColor: dot.color,
                  boxShadow: `0 0 16px ${dot.color}`,
                }}
              />
            ))}

          {/* Descending S-curve flight -> speaking -> guiding bank -> pointing */}
          <motion.div
            initial={{ x: '-34vw', y: '-34vh', scale: 0.5, rotate: -20, opacity: 0.15 }}
            animate={characterAnimate}
            transition={
              phase === 'flying_in'
                ? { duration: 1.4, ease: [0.22, 1, 0.36, 1], times: [0, 0.3, 0.65, 0.88, 1] }
                : phase === 'guiding'
                  ? { duration: 0.8, ease: [0.32, 0.08, 0.22, 1] }
                  : phase === 'speaking'
                    ? { duration: 1.4, repeat: Infinity, ease: 'easeInOut' }
                    : { type: 'spring', stiffness: 140, damping: 18 }
            }
            className="relative flex h-60 w-60 items-center justify-center sm:h-72 sm:w-72"
          >
            <div
              aria-hidden="true"
              className="absolute inset-4 rounded-full bg-gradient-to-tr from-pink-500/40 via-amber-200/20 to-violet-500/35 blur-3xl"
            />
            <img
              src={poseSrc}
              alt="Aira intro flight"
              className="relative h-full w-full select-none object-contain drop-shadow-[0_0_34px_rgba(244,114,182,0.6)]"
            />
          </motion.div>

          {/* Glowing AIRA wordmark */}
          <motion.h1
            initial={{ opacity: 0, y: 14, letterSpacing: '0.5em' }}
            animate={{ opacity: 1, y: 0, letterSpacing: '0.34em' }}
            transition={{ delay: 0.4, duration: 0.8, ease: 'easeOut' }}
            className="mt-4 bg-gradient-to-r from-amber-100 via-pink-100 to-violet-200 bg-clip-text text-4xl font-semibold text-transparent drop-shadow-[0_0_26px_rgba(244,114,182,0.65)] sm:text-5xl"
          >
            AIRA
          </motion.h1>

          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: phase === 'flying_in' ? 0.5 : 1 }}
            transition={{ duration: 0.4 }}
            className="mt-3 max-w-md px-6 text-center text-sm text-pink-100/85"
          >
            {phase === 'flying_in'
              ? 'Your AI fairy companion is gliding in…'
              : phase === 'guiding'
                ? 'Follow me — I have your day ready!'
                : greeting}
          </motion.p>

          <button
            type="button"
            onClick={onComplete}
            className="mt-8 cursor-pointer rounded-full border border-white/15 bg-white/5 px-4 py-1.5 text-xs font-medium text-white/70 transition hover:bg-white/10 hover:text-white"
          >
            Skip intro
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
