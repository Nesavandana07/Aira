import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'framer-motion';
import { Send, Sparkles, X } from 'lucide-react';
import {
  AIRA_STATE_TO_POSE,
  DEFAULT_AIRA_ASSETS,
  type AiraAction,
  type AiraCharacterProps,
  type AiraPointOffset,
} from '../types/aira';

const DEFAULT_IDLE_PERCH: AiraPointOffset = { x: 28, y: 28 };
const DEFAULT_ACTIVE_PERCH: AiraPointOffset = { x: 96, y: 92 };
const MAX_TRAIL_PARTICLES = 32;

const SPARKLE_POSITIONS = [
  { top: '8%', left: '14%', size: 14, delay: 0, color: '#f9a8d4' },
  { top: '18%', right: '8%', size: 11, delay: 0.9, color: '#c4b5fd' },
  { bottom: '28%', left: '4%', size: 12, delay: 1.5, color: '#fbcfe8' },
  { top: '44%', right: '2%', size: 15, delay: 0.4, color: '#fde68a' },
];

const TRAIL_COLORS = ['#fde68a', '#fbcfe8', '#f9a8d4', '#ddd6fe', '#ffffff'];

interface TrailParticle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  life: number;
  maxLife: number;
  color: string;
  isStar: boolean;
}

function clamp(value: number, min: number, max: number): number {
  if (min > max) return min;
  return Math.min(max, Math.max(min, value));
}

function FourPointSparkle({
  size,
  color,
  delay,
  style,
}: {
  size: number;
  color: string;
  delay: number;
  style: React.CSSProperties;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className="aira-sparkle pointer-events-none absolute drop-shadow-[0_0_6px_rgba(244,114,182,0.7)]"
      style={{ ...style, animationDelay: `${delay}s` }}
      aria-hidden="true"
    >
      <path
        d="M12 1L14.8 9.2L23 12L14.8 14.8L12 23L9.2 14.8L1 12L9.2 9.2L12 1Z"
        fill={color}
      />
    </svg>
  );
}

function getActionClasses(variant: AiraAction['variant']) {
  switch (variant) {
    case 'primary':
      return 'bg-gradient-to-r from-pink-500 to-rose-400 text-white shadow-sm shadow-pink-200 hover:brightness-105';
    case 'secondary':
      return 'bg-pink-50 text-pink-700 border border-pink-200 hover:bg-pink-100/80';
    default:
      return 'bg-transparent text-slate-600 border border-slate-200 hover:bg-slate-50 hover:text-slate-800';
  }
}

/**
 * Lightweight pooled Canvas sparkle trail that tracks Aira's actual rendered path.
 * Capped at MAX_TRAIL_PARTICLES (32) and strictly pointer-events: none.
 */
function useSparkleTrail(
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
  targetRef: React.RefObject<HTMLDivElement | null>,
  emitContinuously: boolean,
  burstSignal: number,
  reducedMotion: boolean
) {
  const poolRef = useRef<TrailParticle[]>(
    Array.from({ length: MAX_TRAIL_PARTICLES }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      size: 4,
      alpha: 0,
      life: 0,
      maxLife: 1,
      color: TRAIL_COLORS[0],
      isStar: false,
    }))
  );
  const cursorRef = useRef(0);
  const emitRef = useRef(emitContinuously);
  const lastSpawnRef = useRef(0);
  const lastPosRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    emitRef.current = emitContinuously;
  }, [emitContinuously]);

  const spawn = (
    x: number,
    y: number,
    vx: number,
    vy: number,
    size: number,
    maxLife: number,
    isStar: boolean
  ) => {
    const p = poolRef.current[cursorRef.current % MAX_TRAIL_PARTICLES];
    cursorRef.current = (cursorRef.current + 1) % MAX_TRAIL_PARTICLES;
    p.active = true;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.size = size;
    p.alpha = 1;
    p.life = 0;
    p.maxLife = maxLife;
    p.color = TRAIL_COLORS[Math.floor(Math.random() * TRAIL_COLORS.length)];
    p.isStar = isStar;
  };

  // Trigger a graceful radial sparkle burst on state transitions (speaking / pointing)
  useEffect(() => {
    if (reducedMotion || burstSignal === 0) return;
    const rect = targetRef.current?.getBoundingClientRect();
    if (!rect) return;
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const count = 12;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.25;
      const speed = 1.4 + Math.random() * 2.2;
      spawn(
        cx,
        cy,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed - 0.4,
        4 + Math.random() * 4.5,
        0.75 + Math.random() * 0.35,
        i % 2 === 0
      );
    }
  }, [burstSignal, reducedMotion, targetRef]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || reducedMotion) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    let rafId = 0;
    let prevTime = performance.now();

    const drawFourPointStar = (x: number, y: number, r: number) => {
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const rad = (i * Math.PI) / 4;
        const dist = i % 2 === 0 ? r : r * 0.32;
        const px = x + Math.cos(rad) * dist;
        const py = y + Math.sin(rad) * dist;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - prevTime) / 1000);
      prevTime = now;

      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

      // Emit fairy dust particles along Aira's actual path during flight
      if (emitRef.current && targetRef.current && now - lastSpawnRef.current > 36) {
        const rect = targetRef.current.getBoundingClientRect();
        const cx = rect.left + rect.width * 0.52;
        const cy = rect.top + rect.height * 0.44;
        const prev = lastPosRef.current;
        const moved = prev ? Math.hypot(cx - prev.x, cy - prev.y) : 10;

        if (moved > 1.5) {
          lastSpawnRef.current = now;
          const jitterX = (Math.random() - 0.5) * 26;
          const jitterY = (Math.random() - 0.5) * 20;
          const driftX = prev ? (prev.x - cx) * 0.08 : 0;
          const driftY = 0.25 + Math.random() * 0.55;
          spawn(
            cx + jitterX,
            cy + jitterY,
            driftX + (Math.random() - 0.5) * 0.6,
            driftY,
            3.5 + Math.random() * 4.5,
            0.85 + Math.random() * 0.45,
            Math.random() > 0.35
          );
          lastPosRef.current = { x: cx, y: cy };
        }
      } else if (!emitRef.current) {
        lastPosRef.current = null;
      }

      // Update & render active particles
      for (const p of poolRef.current) {
        if (!p.active) continue;
        p.life += dt;
        if (p.life >= p.maxLife) {
          p.active = false;
          continue;
        }
        p.x += p.vx;
        p.y += p.vy;
        p.vx *= 0.96;
        p.vy *= 0.97;
        const progress = p.life / p.maxLife;
        const alpha = (1 - progress) * (1 - progress * 0.4);
        const r = p.size * (1 - progress * 0.45);

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 12;
        if (p.isStar) {
          drawFourPointStar(p.x, p.y, r * 1.45);
        } else {
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(0.8, r * 0.65), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [canvasRef, targetRef, reducedMotion]);
}

export const AiraCharacter: React.FC<AiraCharacterProps> = ({
  state,
  emotion = 'happy',
  gesture = 'idle_float',
  audioAmplitude = 0,
  message,
  title,
  pointOffset = { x: 0, y: 0 },
  idlePerch = DEFAULT_IDLE_PERCH,
  activePerch = DEFAULT_ACTIVE_PERCH,
  actions = [],
  assets,
  size = 220,
  chatOpen,
  onChatToggle,
  onChatSubmit,
  onFlyInComplete,
  onReturnComplete,
  onClick,
  sparkleBurstKey = 0,
  disableInternalPopover = false,
  className = '',
}) => {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const [imgFailed, setImgFailed] = useState(false);
  const [viewport, setViewport] = useState(() => ({
    w: typeof window === 'undefined' ? 1280 : window.innerWidth,
    h: typeof window === 'undefined' ? 720 : window.innerHeight,
  }));

  useEffect(() => {
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const resolvedAssets = useMemo(
    () => ({ ...DEFAULT_AIRA_ASSETS, ...assets }),
    [assets]
  );

  useEffect(() => {
    Object.values(resolvedAssets).forEach((src) => {
      const img = new Image();
      img.src = src;
    });
  }, [resolvedAssets]);

  const [internalChatOpen, setInternalChatOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const isChatOpen = chatOpen ?? internalChatOpen;

  const toggleChat = () => {
    const next = !isChatOpen;
    if (chatOpen === undefined) setInternalChatOpen(next);
    onChatToggle?.(next);
  };

  // Hover tilt / parallax springs
  const cardRef = useRef<HTMLDivElement>(null);
  const trailCanvasRef = useRef<HTMLCanvasElement>(null);
  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const smoothX = useSpring(pointerX, { stiffness: 220, damping: 20, mass: 0.5 });
  const smoothY = useSpring(pointerY, { stiffness: 220, damping: 20, mass: 0.5 });
  const tiltRotateY = useTransform(smoothX, [-0.5, 0.5], [-10, 10]);
  const tiltRotateX = useTransform(smoothY, [-0.5, 0.5], [8, -8]);
  const parallaxX = useTransform(smoothX, [-0.5, 0.5], [-6, 6]);
  const parallaxY = useTransform(smoothY, [-0.5, 0.5], [-5, 5]);

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (prefersReducedMotion) return;
    const rect = cardRef.current?.getBoundingClientRect();
    if (!rect) return;
    pointerX.set((e.clientX - rect.left) / rect.width - 0.5);
    pointerY.set((e.clientY - rect.top) / rect.height - 0.5);
  };

  const handlePointerLeave = () => {
    pointerX.set(0);
    pointerY.set(0);
  };

  // Fire radial sparkle burst on state transitions into speaking or pointing
  const [transitionBurst, setTransitionBurst] = useState(0);
  const prevStateRef = useRef(state);
  useEffect(() => {
    if (
      prevStateRef.current !== state &&
      (state === 'speaking' || state === 'pointing')
    ) {
      setTransitionBurst((n) => n + 1);
    }
    prevStateRef.current = state;
  }, [state]);

  const emitTrail =
    state === 'flying_in' || state === 'guiding' || state === 'returning';
  useSparkleTrail(
    trailCanvasRef,
    cardRef,
    emitTrail,
    sparkleBurstKey + transitionBurst,
    prefersReducedMotion
  );

  // One-shot transition callbacks
  useEffect(() => {
    if (state === 'flying_in' && onFlyInComplete) {
      const id = window.setTimeout(onFlyInComplete, 1450);
      return () => window.clearTimeout(id);
    }
    if (state === 'returning' && onReturnComplete) {
      const id = window.setTimeout(onReturnComplete, 1050);
      return () => window.clearTimeout(id);
    }
    return undefined;
  }, [state, onFlyInComplete, onReturnComplete]);

  const pose = gesture === 'point' ? 'pointing' : AIRA_STATE_TO_POSE[state];
  const poseSrc = resolvedAssets[pose];

  useEffect(() => {
    setImgFailed(false);
  }, [poseSrc]);

  const glowGradient = (() => {
    switch (emotion) {
      case 'thinking':
        return 'from-violet-400/50 via-indigo-300/35 to-fuchsia-200/45';
      case 'alert':
        return 'from-amber-300/50 via-rose-300/40 to-pink-200/45';
      case 'calm':
        return 'from-sky-200/45 via-violet-200/35 to-pink-200/40';
      case 'encouraging':
        return 'from-emerald-200/40 via-pink-300/40 to-fuchsia-200/45';
      default:
        return 'from-pink-300/45 via-fuchsia-200/35 to-violet-200/40';
    }
  })();

  // Viewport clamping bounds (relative to bottom-right idlePerch origin)
  const charW = Math.round(size * 0.92);
  const edgePad = 24;
  const minX = -(viewport.w - idlePerch.x - charW - edgePad);
  const maxX = Math.max(0, idlePerch.x - edgePad);
  const minY = -(viewport.h - idlePerch.y - size - edgePad);
  const maxY = Math.max(0, idlePerch.y - edgePad);

  const activeX = clamp(-(activePerch.x - idlePerch.x), minX, maxX);
  const activeY = clamp(-(activePerch.y - idlePerch.y), minY, maxY);
  const pointX = clamp(activeX + pointOffset.x, minX, maxX);
  const pointY = clamp(activeY + pointOffset.y, minY, maxY);

  // Starla-inspired descending S-curve dive, clamped cleanly inside viewport bounds
  const diveStartX = clamp(activeX - Math.min(180, viewport.w * 0.14), minX, maxX);
  const diveMidLeftX = clamp(activeX - Math.min(260, viewport.w * 0.22), minX, maxX);
  const diveMidRightX = clamp(activeX + 34, minX, maxX);
  const diveTopY = clamp(-Math.min(460, viewport.h * 0.62), minY, maxY);
  const diveUpperY = clamp(-Math.min(310, viewport.h * 0.42), minY, maxY);
  const diveDipY = clamp(activeY + 26, minY, maxY);

  const guideSwingX = clamp((activeX + pointX) / 2 - 48, minX, maxX);
  const guideSwingY = clamp(Math.min(activeY, pointY) - 52, minY, maxY);

  const showBubble =
    (state === 'speaking' || state === 'guiding' || state === 'pointing') &&
    (Boolean(message) || Boolean(title) || actions.length > 0);

  const containerAnimate = (() => {
    if (prefersReducedMotion) {
      if (state === 'pointing') return { x: pointX, y: pointY, rotate: 0, scale: 1 };
      if (state === 'speaking' || state === 'guiding') return { x: activeX, y: activeY, rotate: 0, scale: 1 };
      return { x: 0, y: 0, rotate: 0, scale: 0.94 };
    }
    switch (state) {
      case 'idle':
        return {
          x: 0,
          y: 0,
          rotate: 0,
          scale: 0.94,
          transition: { type: 'spring' as const, stiffness: 105, damping: 18 },
        };
      case 'flying_in':
        return {
          // Smooth descending S-curve dive banking forward on descent, leveling on arrival
          x: [diveStartX, diveMidLeftX, diveMidRightX, activeX - 18, activeX],
          y: [diveTopY, diveUpperY, diveDipY, activeY - 14, activeY],
          rotate: [-18, -11, 10, -4, 0],
          scale: [0.64, 0.84, 1.07, 1.03, 1.0],
          transition: {
            duration: 1.45,
            ease: [0.22, 1, 0.36, 1] as const,
            times: [0, 0.28, 0.62, 0.86, 1],
          },
        };
      case 'speaking':
        return {
          x: activeX,
          y: activeY,
          rotate: 0,
          scale: 1.02,
          transition: { type: 'spring' as const, stiffness: 135, damping: 16 },
        };
      case 'guiding':
        return {
          // Beckoning glide bank curving gracefully toward the pointing perch
          x: [activeX, guideSwingX, pointX + 12, pointX],
          y: [activeY, guideSwingY, pointY - 16, pointY],
          rotate: [0, -12, 6, -2],
          scale: [1.02, 1.06, 1.03, 1.02],
          transition: {
            duration: 1.15,
            ease: [0.32, 0.08, 0.22, 1] as const,
            times: [0, 0.42, 0.78, 1],
          },
        };
      case 'pointing':
        return {
          x: pointX,
          y: pointY,
          rotate: 0,
          scale: 1.04,
          transition: { type: 'spring' as const, stiffness: 130, damping: 18 },
        };
      case 'returning':
        return {
          // Graceful sweeping arc back to idle perch
          x: [pointX, clamp((pointX + 0) * 0.5 - 38, minX, maxX), 14, 0],
          y: [pointY, clamp(pointY - 88, minY, maxY), -24, 0],
          rotate: [-5, 11, 5, 0],
          scale: [1.02, 0.98, 0.95, 0.94],
          transition: {
            duration: 1.05,
            ease: [0.42, 0, 0.25, 1] as const,
            times: [0, 0.38, 0.78, 1],
          },
        };
    }
  })();

  const ampBoost = Math.min(1, Math.max(0, audioAmplitude));
  const bodyLoopAnimate = (() => {
    if (prefersReducedMotion) return { y: 0, rotate: 0, scale: 1 };
    if (emotion === 'thinking' && state !== 'flying_in' && state !== 'returning') {
      return {
        y: [0, -12, -2, -12, 0],
        rotate: [-3, 3, -3],
        scale: [1, 1.02, 1],
        transition: { duration: 2.2, repeat: Infinity, ease: 'easeInOut' as const },
      };
    }
    if (gesture === 'celebrate') {
      return {
        y: [0, -18, 0, -14, 0],
        rotate: [-4, 4, -4, 4, 0],
        scale: [1, 1.07, 1.01, 1.06, 1],
        transition: { duration: 0.9, repeat: Infinity, ease: 'easeInOut' as const },
      };
    }
    if (gesture === 'wave') {
      return {
        y: [0, -8, 0],
        rotate: [0, -6, 6, -5, 0],
        scale: [1, 1.03, 1],
        transition: { duration: 1.4, repeat: Infinity, ease: 'easeInOut' as const },
      };
    }
    if (gesture === 'nod') {
      return {
        y: [0, 5, -2, 4, 0],
        scaleY: [1, 0.97, 1.02, 0.98, 1],
        transition: { duration: 1.05, repeat: Infinity, ease: 'easeInOut' as const },
      };
    }
    if (gesture === 'listen_tilt') {
      return {
        y: [0, -4 - ampBoost * 8, 0],
        rotate: [5 + ampBoost * 5, 7 + ampBoost * 4, 5 + ampBoost * 5],
        scale: [1 + ampBoost * 0.06, 1.03 + ampBoost * 0.06, 1 + ampBoost * 0.06],
        transition: { duration: 0.65, repeat: Infinity, ease: 'easeInOut' as const },
      };
    }
    switch (state) {
      case 'idle':
        return {
          y: [0, -10, 0, -6, 0],
          x: [0, 2, 0, -2, 0],
          rotate: [0, 1.4, 0, -1.2, 0],
          scaleX: [1, 1.018, 0.992, 1.014, 1],
          scaleY: [1, 0.99, 1.012, 0.995, 1],
          transition: { duration: 4.4, repeat: Infinity, ease: 'easeInOut' as const },
        };
      case 'flying_in':
      case 'guiding':
        return {
          y: [0, -12, 0],
          rotate: [-4, 4, -4],
          scaleX: [1, 1.035, 1],
          transition: { duration: 0.52, repeat: Infinity, ease: 'easeInOut' as const },
        };
      case 'speaking':
        return {
          y: [0, -8 - ampBoost * 6, -1, -6, 0],
          rotate: [0, -1.8, 1.2, -1, 0],
          scale: [1, 1.022 + ampBoost * 0.04, 0.995, 1.015, 1],
          transition: { duration: 1.5, repeat: Infinity, ease: 'easeInOut' as const },
        };
      case 'pointing':
        return {
          y: [0, -4, 0],
          rotate: [0, -1, 0],
          transition: { duration: 2.6, repeat: Infinity, ease: 'easeInOut' as const },
        };
      case 'returning':
        return {
          y: [0, -8, 0],
          scaleX: [1, 1.02, 1],
          transition: { duration: 0.48, repeat: Infinity, ease: 'easeInOut' as const },
        };
    }
  })();

  const handleChatFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    onChatSubmit?.(trimmed);
    setDraft('');
  };

  return (
    <div
      className={`pointer-events-none fixed inset-0 z-50 overflow-hidden ${className}`}
      aria-live="polite"
    >
      {/* Pooled Canvas sparkle trail layer — always click-through */}
      <canvas
        ref={trailCanvasRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0"
      />

      {/* Anchor positioned at bottom-right idle perch; empty space stays click-through */}
      <motion.div
        className="pointer-events-none fixed z-10 flex flex-col items-end"
        style={{
          right: `${idlePerch.x}px`,
          bottom: `${idlePerch.y}px`,
        }}
        animate={containerAnimate}
      >
        {/* Active speech bubble / pointing action card */}
        <AnimatePresence mode="wait">
          {showBubble && (
            <motion.div
              key={`${state}-${message ?? ''}`}
              initial={{ opacity: 0, y: 12, scale: 0.92 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.95 }}
              transition={{ type: 'spring', stiffness: 260, damping: 22 }}
              className={`pointer-events-auto relative w-[300px] max-w-[82vw] rounded-2xl border border-pink-200/80 bg-white/95 p-4 text-slate-800 shadow-[0_14px_40px_-10px_rgba(236,72,153,0.22)] backdrop-blur-md ${
                state === 'pointing'
                  ? 'order-2 -mt-6 mr-2'
                  : 'order-1 mb-3 mr-4'
              }`}
            >
              {(state === 'speaking' || state === 'guiding') && (
                <div
                  className="absolute -bottom-2 right-12 h-4 w-4 rotate-45 border-b border-r border-pink-200/80 bg-white/95"
                  aria-hidden="true"
                />
              )}

              {title && (
                <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-pink-600">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>{title}</span>
                </div>
              )}

              {message && (
                <p className="text-sm leading-relaxed text-slate-700">{message}</p>
              )}

              {actions.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {actions.map((action) => (
                    <button
                      key={action.id}
                      type="button"
                      onClick={action.onClick}
                      className={`cursor-pointer rounded-xl px-3 py-1.5 text-xs font-semibold transition active:scale-[0.98] ${getActionClasses(
                        action.variant
                      )}`}
                    >
                      {action.label}
                    </button>
                  ))}
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Compact click-triggered chat popover (when standalone) */}
        <AnimatePresence>
          {!disableInternalPopover && isChatOpen && (
            <motion.div
              key="aira-chat-popover"
              initial={{ opacity: 0, y: 10, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 280, damping: 24 }}
              className="pointer-events-auto absolute bottom-6 right-[calc(100%+14px)] z-20 w-[264px] rounded-2xl border border-pink-200/90 bg-white/95 p-3 shadow-[0_16px_42px_-12px_rgba(168,85,247,0.24)] backdrop-blur-md"
            >
              <div className="mb-2 flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]" />
                  Chat with Aira
                </div>
                <button
                  type="button"
                  onClick={toggleChat}
                  aria-label="Close Aira chat"
                  className="cursor-pointer rounded-lg p-1 text-slate-400 transition hover:bg-pink-50 hover:text-slate-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <form onSubmit={handleChatFormSubmit} className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Ask Aira for a reminder..."
                  className="w-full rounded-xl border border-pink-100 bg-pink-50/40 px-3 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-pink-300 focus:bg-white focus:outline-none"
                />
                <button
                  type="submit"
                  aria-label="Send message"
                  className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-gradient-to-br from-pink-500 to-fuchsia-500 text-white shadow-sm transition hover:brightness-105 active:scale-95"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Character interactive hitbox — only element catching pointer events */}
        <div
          ref={cardRef}
          className={`pointer-events-none relative flex items-center justify-center ${
            state === 'pointing' ? 'order-1 z-10' : 'order-2'
          }`}
          style={{
            perspective: 800,
            height: `${size}px`,
            width: `${charW}px`,
          }}
        >
          {/* Soft ambient sparkle glow behind Aira */}
          <motion.div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-4 rounded-full bg-gradient-to-tr blur-2xl ${glowGradient}`}
            animate={{
              opacity: state === 'idle' ? [0.45, 0.78, 0.45] : [0.68, 0.96, 0.68],
              scale: state === 'idle' ? [0.92, 1.08, 0.92] : [1, 1.15 + ampBoost * 0.12, 1],
            }}
            transition={{
              duration: state === 'flying_in' || state === 'guiding' ? 0.85 : 3.2,
              repeat: Infinity,
              ease: 'easeInOut',
            }}
          />

          {/* Orbiting sparkle ring while thinking */}
          {emotion === 'thinking' && !prefersReducedMotion && (
            <motion.div
              aria-hidden="true"
              className="pointer-events-none absolute inset-2"
              animate={{ rotate: 360 }}
              transition={{ duration: 3.6, repeat: Infinity, ease: 'linear' }}
            >
              <span className="absolute left-1/2 top-0 h-2.5 w-2.5 -translate-x-1/2 rounded-full bg-violet-300 shadow-[0_0_10px_rgba(167,139,250,0.9)]" />
              <span className="absolute bottom-0 left-1/2 h-2 w-2 -translate-x-1/2 rounded-full bg-pink-300 shadow-[0_0_10px_rgba(244,114,182,0.9)]" />
            </motion.div>
          )}

          {/* Ambient 4-point sparkles */}
          {!prefersReducedMotion &&
            SPARKLE_POSITIONS.map((sp, i) => (
              <FourPointSparkle
                key={i}
                size={sp.size}
                color={sp.color}
                delay={sp.delay}
                style={{
                  top: sp.top,
                  bottom: sp.bottom,
                  left: sp.left,
                  right: sp.right,
                }}
              />
            ))}

          {/* Clickable + hover-parallax button wrapping the sprite */}
          <motion.button
            type="button"
            onClick={() => {
              toggleChat();
              onClick?.();
            }}
            onPointerMove={handlePointerMove}
            onPointerLeave={handlePointerLeave}
            aria-label={`Aira companion (${state}). Click to chat.`}
            style={{
              rotateX: tiltRotateX,
              rotateY: tiltRotateY,
              x: parallaxX,
              y: parallaxY,
              transformStyle: 'preserve-3d',
            }}
            whileHover={{ scale: 1.045 }}
            whileTap={{ scale: 0.96 }}
            className="pointer-events-auto relative flex h-full w-full cursor-pointer items-center justify-center border-0 bg-transparent p-0 focus:outline-none focus-visible:rounded-full focus-visible:ring-2 focus-visible:ring-pink-400 focus-visible:ring-offset-2"
          >
            <motion.div
              className="flex h-full w-full items-center justify-center"
              animate={bodyLoopAnimate}
            >
              <AnimatePresence mode="popLayout" initial={false}>
                {imgFailed ? (
                  <motion.div
                    key={`svg-fallback-${pose}`}
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0 }}
                    className="flex h-36 w-36 flex-col items-center justify-center rounded-full border-2 border-pink-200 bg-gradient-to-b from-pink-100 to-violet-100 text-pink-600 shadow-md"
                  >
                    <Sparkles className="h-10 w-10" />
                    <span className="mt-1 text-xs font-bold uppercase tracking-wider">
                      Aira · {pose}
                    </span>
                  </motion.div>
                ) : (
                  <motion.img
                    key={pose}
                    src={poseSrc}
                    alt={`Aira in ${pose} pose`}
                    draggable={false}
                    onError={() => setImgFailed(true)}
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.92 }}
                    transition={{ duration: 0.22, ease: 'easeOut' }}
                    className="max-h-full max-w-full select-none object-contain drop-shadow-[0_14px_22px_rgba(190,24,93,0.18)]"
                  />
                )}
              </AnimatePresence>
            </motion.div>
          </motion.button>
        </div>
      </motion.div>
    </div>
  );
};

export default AiraCharacter;
