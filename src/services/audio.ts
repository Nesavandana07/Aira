/** Web Audio fairy chime/melody + SpeechSynthesis TTS + user-triggered STT helper. */

let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedCtx) sharedCtx = new Ctor();
  if (sharedCtx.state === 'suspended') {
    sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

export function playFairyChime(
  kind: 'welcome' | 'reminder' | 'complete',
  options: { muted: boolean; volume: number }
): void {
  if (options.muted || options.volume <= 0.01) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const notes =
    kind === 'welcome'
      ? [587.33, 739.99, 880.0, 1174.66] // D5 F#5 A5 D6
      : kind === 'reminder'
        ? [659.25, 830.61, 987.77, 1318.51, 987.77] // bright E major sparkle arpeggio
        : [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6

  const now = ctx.currentTime;
  const peak = Math.min(0.22, Math.max(0.02, options.volume * 0.22));

  notes.forEach((freq, idx) => {
    const start = now + idx * 0.095;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, start);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(peak, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.42);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.46);
  });
}

export function speakText(
  text: string,
  options: { muted: boolean; ttsEnabled: boolean; volume: number }
): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  if (options.muted || !options.ttsEnabled) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.volume = Math.max(0, Math.min(1, options.volume));
    utter.rate = 1.03;
    utter.pitch = 1.12;
    window.speechSynthesis.speak(utter);
  } catch {
    // Ignore environments where speech synthesis is blocked
  }
}

export function stopSpeaking(): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function isSpeechRecognitionSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionInstance;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
  };
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

export function startPushToTalk(callbacks: {
  onTranscript: (text: string) => void;
  onError: (msg: string) => void;
  onEnd: () => void;
}): () => void {
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionInstance;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
  };
  const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
  if (!Ctor) {
    callbacks.onError('Speech recognition is not supported in this browser/webview.');
    callbacks.onEnd();
    return () => {};
  }
  const recognition = new Ctor();
  recognition.lang = 'en-US';
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;

  recognition.onresult = (event) => {
    const transcript = event.results[0]?.[0]?.transcript ?? '';
    if (transcript.trim()) callbacks.onTranscript(transcript.trim());
  };
  recognition.onerror = (event) => {
    callbacks.onError(`Mic error: ${event.error}`);
  };
  recognition.onend = () => callbacks.onEnd();

  try {
    recognition.start();
  } catch {
    callbacks.onError('Could not start microphone.');
    callbacks.onEnd();
  }

  return () => {
    try {
      recognition.stop();
    } catch {
      // ignore
    }
  };
}
