let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return null;
    audioCtx = new AudioContextClass();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function playTone(freq: number, duration = 0.09, type: OscillatorType = 'sine', volume = 0.06) {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  } catch {
    // Ignore audio errors on blocked autoplay
  }
}

export const sfx = {
  click: () => playTone(520, 0.045, 'triangle', 0.035),
  flip: () => {
    playTone(210, 0.055, 'triangle', 0.05);
    setTimeout(() => playTone(380, 0.045, 'sine', 0.03), 38);
  },
  win: () => {
    playTone(587.33, 0.1, 'triangle', 0.06);
    setTimeout(() => playTone(880, 0.16, 'triangle', 0.065), 75);
  },
  jackpot: () => {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
      setTimeout(() => playTone(f, 0.14, 'triangle', 0.06), idx * 70);
    });
  },
  lose: () => {
    playTone(240, 0.18, 'sawtooth', 0.045);
    setTimeout(() => playTone(170, 0.24, 'sawtooth', 0.04), 90);
  },
  cashout: () => {
    playTone(698.46, 0.08, 'sine', 0.055);
    setTimeout(() => playTone(1046.5, 0.18, 'sine', 0.06), 60);
  },
  notify: () => {
    playTone(659.25, 0.08, 'sine', 0.05);
    setTimeout(() => playTone(880, 0.14, 'sine', 0.055), 85);
  }
};
