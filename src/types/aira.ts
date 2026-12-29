export type AiraState =
  | 'idle'
  | 'flying_in'
  | 'speaking'
  | 'guiding'
  | 'pointing'
  | 'returning';

export type AiraEmotion =
  | 'happy'
  | 'thinking'
  | 'encouraging'
  | 'alert'
  | 'calm';

export type AiraGesture =
  | 'idle_float'
  | 'wave'
  | 'point'
  | 'nod'
  | 'listen_tilt'
  | 'celebrate';

export type AiraPose = 'idle' | 'flying' | 'speaking' | 'pointing';

export interface AiraPointOffset {
  x: number;
  y: number;
}

export interface AiraAction {
  id: string;
  label: string;
  variant?: 'primary' | 'secondary' | 'ghost';
  onClick?: () => void;
}

export interface AiraAssetMap {
  idle: string;
  flying: string;
  speaking: string;
  pointing: string;
}

export interface AiraCharacterProps {
  /** Current state-machine state driving pose, motion path, and bubbles. */
  state: AiraState;
  /** Optional emotional tone controlling glow color and subtle expression cadence. */
  emotion?: AiraEmotion;
  /** Optional gesture layered over the active state pose. */
  gesture?: AiraGesture;
  /** Optional live mic/audio amplitude (0..1) for reactive Talking-Tom-style motion. */
  audioAmplitude?: number;
  /** Optional message displayed in Aira's speech bubble (primarily in `speaking` / `pointing`). */
  message?: string;
  /** Optional heading inside the speech/action card. */
  title?: string;
  /** Optional target offset (px) applied relative to the active perch when `state === 'pointing'`. */
  pointOffset?: AiraPointOffset;
  /** Anchor offset (px from bottom-right viewport corner) for the resting idle perch. */
  idlePerch?: AiraPointOffset;
  /** Anchor offset (px from bottom-right viewport corner) for the active interaction zone. */
  activePerch?: AiraPointOffset;
  /** Optional interactive action buttons inside the reminder/speech card. */
  actions?: AiraAction[];
  /** Custom sprite paths so Tauri/Electron/MV3 extensions can supply extension URLs. */
  assets?: Partial<AiraAssetMap>;
  /** Rendered character height in pixels. */
  size?: number;
  /** Controlled open state for the compact chat/input popover. */
  chatOpen?: boolean;
  /** Callback when the chat popover is toggled by clicking Aira or closing it. */
  onChatToggle?: (open: boolean) => void;
  /** Callback when a user submits a quick message from the chat popover. */
  onChatSubmit?: (text: string) => void;
  /** Callback fired when `flying_in` finishes its curved entrance arc. */
  onFlyInComplete?: () => void;
  /** Callback fired when `returning` finishes settling back to the idle perch. */
  onReturnComplete?: () => void;
  /** Optional callback when Aira herself is clicked. */
  onClick?: () => void;
  /** Increment to trigger a radial fairy sparkle burst (e.g. on chime or reminder). */
  sparkleBurstKey?: number;
  /** Hide the built-in compact popover when the host app renders a full chat/voice drawer. */
  disableInternalPopover?: boolean;
  /** Optional extra className for the fixed overlay container. */
  className?: string;
}

export const DEFAULT_AIRA_ASSETS: AiraAssetMap = {
  idle: '/aira/idle.png',
  flying: '/aira/flying.png',
  speaking: '/aira/speaking.png',
  pointing: '/aira/pointing.png',
};

export const AIRA_STATE_TO_POSE: Record<AiraState, AiraPose> = {
  idle: 'idle',
  flying_in: 'flying',
  speaking: 'speaking',
  guiding: 'flying',
  pointing: 'pointing',
  returning: 'idle',
};

export const AIRA_STATE_META: Record<
  AiraState,
  { label: string; badge: string; description: string }
> = {
  idle: {
    label: 'Idle',
    badge: 'bg-pink-100 text-pink-700 border-pink-200',
    description: 'Gentle floating bob, subtle wing flutter, soft sparkle glow.',
  },
  flying_in: {
    label: 'Flying In',
    badge: 'bg-fuchsia-100 text-fuchsia-700 border-fuchsia-200',
    description: 'Curved flight entrance into the active viewport zone.',
  },
  speaking: {
    label: 'Speaking',
    badge: 'bg-violet-100 text-violet-700 border-violet-200',
    description: 'Animated speech bob with an interactive speech bubble.',
  },
  guiding: {
    label: 'Guiding',
    badge: 'bg-pink-100 text-fuchsia-700 border-fuchsia-200',
    description: 'Graceful beckoning bank gliding smoothly toward the target.',
  },
  pointing: {
    label: 'Pointing',
    badge: 'bg-rose-100 text-rose-700 border-rose-200',
    description: 'Leans over a card/window edge with optional target offset.',
  },
  returning: {
    label: 'Returning',
    badge: 'bg-amber-100 text-amber-700 border-amber-200',
    description: 'Flies back along a smooth arc to the resting perch.',
  },
};
