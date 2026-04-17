export type ArcadeAudioEvent =
  | "menuMove"
  | "menuConfirm"
  | "menuBack"
  | "launchStage"
  | "countdownTick"
  | "countdownPulse"
  | "countdownFinal"
  | "countdownGo"
  | "jump"
  | "surge"
  | "pickupCore"
  | "pickupTimeBonus"
  | "pickupPowerup"
  | "goalUnlock"
  | "goalLocked"
  | "goalEntry"
  | "usePowerup"
  | "shockwave"
  | "checkpoint"
  | "boostPad"
  | "bumper"
  | "trapdoor"
  | "fan"
  | "magnet"
  | "pulseBeacon"
  | "teleport"
  | "flowEnter"
  | "hazard"
  | "finishBronze"
  | "finishSilver"
  | "finishGold"
  | "finishUltra"
  | "finish";

interface ArcadeAudioState {
  enabled: boolean;
  musicEnabled: boolean;
  lastEvent: ArcadeAudioEvent | null;
  scene: "menu" | "run" | "results";
}

export interface ArcadeAudioController {
  prime(): void;
  trigger(event: ArcadeAudioEvent): void;
  setEnabled(enabled: boolean): void;
  setMusicEnabled(enabled: boolean): void;
  setScene(scene: "menu" | "run" | "results", chapter?: string): void;
  getState(): ArcadeAudioState;
  dispose(): void;
}

type ToneSpec = {
  frequency: number;
  duration: number;
  gain?: number;
  delay?: number;
  type?: OscillatorType;
  slideTo?: number;
};

type ChapterAudioProfile = {
  root: number;
  accent: number;
  air: number;
  sparkle: number;
  bass: number;
  menuWave: OscillatorType;
  runWave: OscillatorType;
  resultWave: OscillatorType;
  noiseColor: number;
  intervalScale: number;
};

declare global {
  interface Window {
    webkitAudioContext?: typeof AudioContext;
  }
}

function createNoiseBuffer(context: AudioContext, duration: number) {
  const frameCount = Math.max(1, Math.floor(context.sampleRate * duration));
  const buffer = context.createBuffer(1, frameCount, context.sampleRate);
  const channel = buffer.getChannelData(0);

  for (let index = 0; index < frameCount; index += 1) {
    channel[index] = (Math.random() * 2 - 1) * (1 - index / frameCount);
  }

  return buffer;
}

function scheduleTone(context: AudioContext, master: GainNode, spec: ToneSpec) {
  const start = context.currentTime + (spec.delay ?? 0);
  const end = start + spec.duration;
  const oscillator = context.createOscillator();
  const gain = context.createGain();

  oscillator.type = spec.type ?? "triangle";
  oscillator.frequency.setValueAtTime(spec.frequency, start);

  if (spec.slideTo) {
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(48, spec.slideTo), end);
  }

  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(spec.gain ?? 0.045, start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, end);
  oscillator.connect(gain);
  gain.connect(master);
  oscillator.start(start);
  oscillator.stop(end + 0.02);
}

function scheduleNoise(
  context: AudioContext,
  master: GainNode,
  delay: number,
  duration: number,
  gainValue: number,
  filterFrequency = 840,
) {
  const start = context.currentTime + delay;
  const end = start + duration;
  const source = context.createBufferSource();
  const filter = context.createBiquadFilter();
  const gain = context.createGain();

  source.buffer = createNoiseBuffer(context, duration);
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(filterFrequency, start);
  filter.Q.value = 0.7;
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(gainValue, start + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, end);

  source.connect(filter);
  filter.connect(gain);
  gain.connect(master);
  source.start(start);
  source.stop(end + 0.02);
}

function getChapterAudioProfile(chapter: string): ChapterAudioProfile {
  if (chapter === "Advanced") {
    return {
      root: 210,
      accent: 320,
      air: 470,
      sparkle: 720,
      bass: 150,
      menuWave: "triangle",
      runWave: "sawtooth",
      resultWave: "triangle",
      noiseColor: 720,
      intervalScale: 0.94,
    };
  }

  if (chapter === "Intermediate") {
    return {
      root: 240,
      accent: 360,
      air: 540,
      sparkle: 820,
      bass: 180,
      menuWave: "triangle",
      runWave: "square",
      resultWave: "triangle",
      noiseColor: 920,
      intervalScale: 0.98,
    };
  }

  return {
    root: 270,
    accent: 400,
    air: 600,
    sparkle: 900,
    bass: 210,
    menuWave: "sine",
    runWave: "triangle",
    resultWave: "triangle",
    noiseColor: 1180,
    intervalScale: 1,
  };
}

export function createArcadeAudio(
  initialEnabled: boolean,
  initialMusicEnabled = true,
  onTrigger?: (event: ArcadeAudioEvent) => void,
): ArcadeAudioController {
  let enabled = initialEnabled;
  let musicEnabled = initialMusicEnabled;
  let context: AudioContext | null = null;
  let masterGain: GainNode | null = null;
  let lastEvent: ArcadeAudioEvent | null = null;
  let scene: "menu" | "run" | "results" = "menu";
  let chapter = "Beginner";
  let musicTimer: number | null = null;

  function clearMusicTimer() {
    if (musicTimer !== null) {
      window.clearTimeout(musicTimer);
      musicTimer = null;
    }
  }

  function ensureContext() {
    if (!enabled) {
      return null;
    }

    const AudioCtor = window.AudioContext ?? window.webkitAudioContext;

    if (!AudioCtor) {
      return null;
    }

    if (!context) {
      context = new AudioCtor();
      masterGain = context.createGain();
      masterGain.gain.value = 0.18;
      masterGain.connect(context.destination);
    }

    if (context.state === "suspended") {
      void context.resume();
    }

    return context;
  }

  function getScenePattern() {
    const profile = getChapterAudioProfile(chapter);

    if (scene === "results") {
      return {
        intervalMs: Math.round(1650 * profile.intervalScale),
        tones: [
          { frequency: profile.accent, duration: 0.18, gain: 0.015, type: profile.resultWave },
          { frequency: profile.air, duration: 0.24, delay: 0.09, gain: 0.012, type: "triangle" as const },
          { frequency: profile.sparkle, duration: 0.28, delay: 0.2, gain: 0.01, type: "sine" as const },
        ],
      };
    }

    if (scene === "run") {
      return {
        intervalMs: Math.round(1180 * profile.intervalScale),
        tones: [
          { frequency: profile.root, duration: 0.28, gain: 0.012, type: profile.runWave },
          { frequency: profile.accent, duration: 0.16, delay: 0.08, gain: 0.009, type: "triangle" as const },
          { frequency: profile.air, duration: 0.14, delay: 0.18, gain: 0.007, type: "sine" as const },
        ],
      };
    }

    return {
      intervalMs: Math.round(1500 * profile.intervalScale),
      tones: [
        { frequency: profile.root, duration: 0.24, gain: 0.011, type: profile.menuWave },
        { frequency: profile.accent, duration: 0.18, delay: 0.1, gain: 0.008, type: "triangle" as const },
        { frequency: profile.air, duration: 0.24, delay: 0.22, gain: 0.007, type: "triangle" as const },
      ],
    };
  }

  function scheduleMusicLoop() {
    clearMusicTimer();

    if (!enabled || !musicEnabled) {
      return;
    }

    const nextContext = ensureContext();

    if (!nextContext || !masterGain) {
      return;
    }

    const currentMaster = masterGain;
    const pattern = getScenePattern();
    pattern.tones.forEach((tone) => {
      scheduleTone(nextContext, currentMaster, tone);
    });

    musicTimer = window.setTimeout(scheduleMusicLoop, pattern.intervalMs);
  }

  function playSceneEntrySting(nextScene: "menu" | "run" | "results") {
    const nextContext = ensureContext();
    const profile = getChapterAudioProfile(chapter);

    if (!nextContext || !masterGain) {
      return;
    }

    if (nextScene === "menu") {
      scheduleTone(nextContext, masterGain, {
        frequency: profile.accent,
        duration: 0.13,
        gain: 0.022,
        type: profile.menuWave,
      });
      scheduleTone(nextContext, masterGain, {
        frequency: profile.air,
        duration: 0.18,
        delay: 0.07,
        gain: 0.018,
        type: "sine",
      });
      return;
    }

    if (nextScene === "run") {
      scheduleTone(nextContext, masterGain, {
        frequency: profile.root * 1.18,
        duration: 0.1,
        gain: 0.022,
        type: profile.runWave,
      });
      scheduleTone(nextContext, masterGain, {
        frequency: profile.accent * 1.14,
        duration: 0.14,
        delay: 0.05,
        gain: 0.02,
        type: "triangle",
      });
      scheduleTone(nextContext, masterGain, {
        frequency: profile.sparkle,
        duration: 0.18,
        delay: 0.11,
        gain: 0.018,
        type: "sine",
      });
      return;
    }

    if (nextScene === "results") {
      scheduleTone(nextContext, masterGain, {
        frequency: profile.accent * 1.08,
        duration: 0.12,
        gain: 0.024,
        type: profile.resultWave,
      });
      scheduleTone(nextContext, masterGain, {
        frequency: profile.air * 1.18,
        duration: 0.16,
        delay: 0.06,
        gain: 0.022,
        type: "triangle",
      });
      scheduleTone(nextContext, masterGain, {
        frequency: profile.sparkle * 1.18,
        duration: 0.24,
        delay: 0.14,
        gain: 0.018,
        type: "sine",
      });
    }
  }

  function trigger(event: ArcadeAudioEvent) {
    lastEvent = event;
    // Fire out-of-band subscribers (e.g. haptics) before any audio work so they
    // still run when audio is muted.
    onTrigger?.(event);
    const nextContext = ensureContext();
    const profile = getChapterAudioProfile(chapter);
    const root = profile.root;
    const accent = profile.accent;
    const air = profile.air;
    const sparkle = profile.sparkle;
    const bass = profile.bass;

    if (!nextContext || !masterGain) {
      return;
    }

    switch (event) {
      case "menuMove":
        scheduleTone(nextContext, masterGain, { frequency: accent * 1.06, duration: 0.08, gain: 0.022, type: profile.menuWave });
        scheduleTone(nextContext, masterGain, { frequency: sparkle * 0.98, duration: 0.08, delay: 0.03, gain: 0.014, type: "sine" });
        break;
      case "menuConfirm":
        scheduleTone(nextContext, masterGain, { frequency: root * 1.55, slideTo: sparkle * 0.82, duration: 0.12, gain: 0.03, type: "triangle" });
        scheduleTone(nextContext, masterGain, { frequency: sparkle * 1.04, duration: 0.11, delay: 0.04, gain: 0.02, type: "sine" });
        break;
      case "menuBack":
        scheduleTone(nextContext, masterGain, { frequency: air * 1.04, slideTo: root * 1.42, duration: 0.11, gain: 0.028, type: "triangle" });
        scheduleTone(nextContext, masterGain, { frequency: accent, duration: 0.1, delay: 0.03, gain: 0.016, type: "sine" });
        break;
      case "launchStage":
        scheduleTone(nextContext, masterGain, { frequency: bass * 1.2, slideTo: accent, duration: 0.14, gain: 0.024, type: profile.runWave });
        scheduleTone(nextContext, masterGain, { frequency: air, duration: 0.11, delay: 0.045, gain: 0.016, type: "sine" });
        break;
      case "countdownTick":
        scheduleTone(nextContext, masterGain, { frequency: air * 1.03, slideTo: accent * 1.12, duration: 0.11, gain: 0.034, type: "square" });
        scheduleTone(nextContext, masterGain, { frequency: sparkle * 1.02, duration: 0.08, delay: 0.025, gain: 0.014, type: "sine" });
        break;
      case "countdownPulse":
        scheduleTone(nextContext, masterGain, { frequency: sparkle * 0.9, slideTo: air * 1.02, duration: 0.12, gain: 0.042, type: "square" });
        scheduleTone(nextContext, masterGain, { frequency: bass * 1.55, slideTo: root * 1.32, duration: 0.14, delay: 0.015, gain: 0.02, type: "triangle" });
        scheduleNoise(nextContext, masterGain, 0.025, 0.05, 0.006, profile.noiseColor);
        break;
      case "countdownFinal":
        scheduleTone(nextContext, masterGain, { frequency: sparkle * 1.08, slideTo: air * 1.18, duration: 0.13, gain: 0.046, type: "square" });
        scheduleTone(nextContext, masterGain, { frequency: sparkle * 1.34, duration: 0.09, delay: 0.03, gain: 0.018, type: "triangle" });
        break;
      case "countdownGo":
        scheduleTone(nextContext, masterGain, { frequency: air * 1.1, slideTo: sparkle * 1.12, duration: 0.18, gain: 0.048, type: "triangle" });
        scheduleTone(nextContext, masterGain, { frequency: sparkle * 1.26, duration: 0.12, delay: 0.05, gain: 0.03, type: "sine" });
        scheduleTone(nextContext, masterGain, { frequency: bass * 1.1, slideTo: accent * 0.92, duration: 0.16, delay: 0.01, gain: 0.026, type: "sawtooth" });
        scheduleNoise(nextContext, masterGain, 0.018, 0.08, 0.01, profile.noiseColor);
        break;
      case "jump":
        scheduleTone(nextContext, masterGain, { frequency: 380, slideTo: 540, duration: 0.13, gain: 0.03, type: "triangle" });
        break;
      case "surge":
        scheduleTone(nextContext, masterGain, { frequency: 150, slideTo: 320, duration: 0.24, gain: 0.05, type: "sawtooth" });
        scheduleNoise(nextContext, masterGain, 0.01, 0.09, 0.018);
        break;
      case "pickupCore":
        scheduleTone(nextContext, masterGain, { frequency: 760, duration: 0.09, gain: 0.034, type: "sine" });
        scheduleTone(nextContext, masterGain, { frequency: 1040, duration: 0.11, delay: 0.04, gain: 0.026, type: "sine" });
        break;
      case "pickupTimeBonus":
        scheduleTone(nextContext, masterGain, { frequency: 860, duration: 0.11, gain: 0.03, type: "triangle" });
        scheduleTone(nextContext, masterGain, { frequency: 1120, duration: 0.13, delay: 0.06, gain: 0.024, type: "triangle" });
        break;
      case "pickupPowerup":
        scheduleTone(nextContext, masterGain, { frequency: 520, duration: 0.1, gain: 0.03, type: "square" });
        scheduleTone(nextContext, masterGain, { frequency: 760, duration: 0.15, delay: 0.05, gain: 0.028, type: "triangle" });
        break;
      case "goalUnlock":
        scheduleTone(nextContext, masterGain, { frequency: accent * 1.08, duration: 0.12, gain: 0.03, type: "triangle" });
        scheduleTone(nextContext, masterGain, { frequency: air * 1.08, duration: 0.15, delay: 0.05, gain: 0.026, type: "triangle" });
        scheduleTone(nextContext, masterGain, { frequency: sparkle * 1.08, duration: 0.2, delay: 0.11, gain: 0.02, type: "sine" });
        break;
      case "goalLocked":
        scheduleTone(nextContext, masterGain, { frequency: accent * 0.84, slideTo: bass, duration: 0.16, gain: 0.032, type: "square" });
        scheduleTone(nextContext, masterGain, { frequency: air * 0.96, slideTo: root * 1.12, duration: 0.18, delay: 0.03, gain: 0.018, type: "triangle" });
        break;
      case "goalEntry":
        scheduleTone(nextContext, masterGain, { frequency: accent * 1.02, slideTo: air * 1.18, duration: 0.12, gain: 0.03, type: "triangle" });
        scheduleTone(nextContext, masterGain, { frequency: sparkle * 1.12, duration: 0.15, delay: 0.04, gain: 0.022, type: "sine" });
        scheduleNoise(nextContext, masterGain, 0.02, 0.06, 0.006, profile.noiseColor);
        break;
      case "usePowerup":
        scheduleTone(nextContext, masterGain, { frequency: 440, slideTo: 900, duration: 0.18, gain: 0.045, type: "sawtooth" });
        break;
      case "shockwave":
        scheduleTone(nextContext, masterGain, { frequency: 260, slideTo: 920, duration: 0.16, gain: 0.048, type: "square" });
        scheduleTone(nextContext, masterGain, { frequency: 140, slideTo: 90, duration: 0.22, delay: 0.02, gain: 0.026, type: "sawtooth" });
        scheduleNoise(nextContext, masterGain, 0.015, 0.12, 0.018);
        break;
      case "checkpoint":
        scheduleTone(nextContext, masterGain, { frequency: 580, duration: 0.1, gain: 0.03, type: "triangle" });
        scheduleTone(nextContext, masterGain, { frequency: 840, duration: 0.16, delay: 0.05, gain: 0.028, type: "triangle" });
        break;
      case "boostPad":
        scheduleTone(nextContext, masterGain, { frequency: 200, slideTo: 700, duration: 0.22, gain: 0.05, type: "sawtooth" });
        scheduleNoise(nextContext, masterGain, 0.02, 0.12, 0.02);
        break;
      case "bumper":
        scheduleTone(nextContext, masterGain, { frequency: 280, slideTo: 560, duration: 0.14, gain: 0.046, type: "square" });
        scheduleTone(nextContext, masterGain, { frequency: 180, slideTo: 120, duration: 0.18, delay: 0.02, gain: 0.024, type: "sawtooth" });
        break;
      case "trapdoor":
        scheduleTone(nextContext, masterGain, { frequency: 240, slideTo: 140, duration: 0.16, gain: 0.04, type: "square" });
        scheduleTone(nextContext, masterGain, { frequency: 620, slideTo: 220, duration: 0.24, delay: 0.03, gain: 0.028, type: "triangle" });
        scheduleNoise(nextContext, masterGain, 0.04, 0.12, 0.018);
        break;
      case "fan":
        scheduleTone(nextContext, masterGain, { frequency: 260, slideTo: 520, duration: 0.18, gain: 0.028, type: "sine" });
        scheduleTone(nextContext, masterGain, { frequency: 780, slideTo: 920, duration: 0.12, delay: 0.04, gain: 0.018, type: "triangle" });
        break;
      case "magnet":
        scheduleTone(nextContext, masterGain, { frequency: 240, slideTo: 440, duration: 0.18, gain: 0.03, type: "sine" });
        scheduleTone(nextContext, masterGain, { frequency: 520, slideTo: 300, duration: 0.2, delay: 0.03, gain: 0.022, type: "triangle" });
        break;
      case "pulseBeacon":
        scheduleTone(nextContext, masterGain, { frequency: 310, slideTo: 620, duration: 0.12, gain: 0.042, type: "square" });
        scheduleTone(nextContext, masterGain, { frequency: 220, slideTo: 150, duration: 0.22, delay: 0.02, gain: 0.022, type: "sawtooth" });
        scheduleNoise(nextContext, masterGain, 0.03, 0.1, 0.016);
        break;
      case "teleport":
        scheduleTone(nextContext, masterGain, { frequency: 520, slideTo: 960, duration: 0.12, gain: 0.034, type: "triangle" });
        scheduleTone(nextContext, masterGain, { frequency: 1180, slideTo: 580, duration: 0.18, delay: 0.03, gain: 0.026, type: "sine" });
        scheduleNoise(nextContext, masterGain, 0.02, 0.08, 0.012);
        break;
      case "flowEnter":
        scheduleTone(nextContext, masterGain, { frequency: 460, duration: 0.12, gain: 0.025, type: "sine" });
        scheduleTone(nextContext, masterGain, { frequency: 620, duration: 0.14, delay: 0.05, gain: 0.02, type: "sine" });
        break;
      case "hazard":
        scheduleTone(nextContext, masterGain, { frequency: 190, slideTo: 90, duration: 0.28, gain: 0.055, type: "sawtooth" });
        scheduleNoise(nextContext, masterGain, 0.01, 0.18, 0.024);
        break;
      case "finishBronze":
        scheduleTone(nextContext, masterGain, { frequency: accent * 1.06, duration: 0.16, gain: 0.035, type: "triangle" });
        scheduleTone(nextContext, masterGain, { frequency: air * 1.02, duration: 0.2, delay: 0.08, gain: 0.03, type: "triangle" });
        scheduleTone(nextContext, masterGain, { frequency: sparkle * 0.98, duration: 0.28, delay: 0.16, gain: 0.026, type: "triangle" });
        break;
      case "finishSilver":
        scheduleTone(nextContext, masterGain, { frequency: air * 1.02, duration: 0.14, gain: 0.04, type: "triangle" });
        scheduleTone(nextContext, masterGain, { frequency: sparkle * 1.02, duration: 0.19, delay: 0.06, gain: 0.034, type: "triangle" });
        scheduleTone(nextContext, masterGain, { frequency: sparkle * 1.26, duration: 0.24, delay: 0.13, gain: 0.028, type: "sine" });
        scheduleTone(nextContext, masterGain, { frequency: sparkle * 1.42, duration: 0.14, delay: 0.22, gain: 0.018, type: "sine" });
        break;
      case "finishGold":
        scheduleTone(nextContext, masterGain, { frequency: air * 1.08, duration: 0.12, gain: 0.042, type: "triangle" });
        scheduleTone(nextContext, masterGain, { frequency: sparkle * 1.08, duration: 0.16, delay: 0.05, gain: 0.036, type: "triangle" });
        scheduleTone(nextContext, masterGain, { frequency: sparkle * 1.36, duration: 0.2, delay: 0.11, gain: 0.03, type: "triangle" });
        scheduleTone(nextContext, masterGain, { frequency: sparkle * 1.62, duration: 0.18, delay: 0.18, gain: 0.024, type: "sine" });
        break;
      case "finishUltra":
        scheduleTone(nextContext, masterGain, { frequency: sparkle * 1.02, duration: 0.11, gain: 0.045, type: "triangle" });
        scheduleTone(nextContext, masterGain, { frequency: sparkle * 1.34, duration: 0.14, delay: 0.05, gain: 0.038, type: "triangle" });
        scheduleTone(nextContext, masterGain, { frequency: sparkle * 1.78, duration: 0.18, delay: 0.11, gain: 0.03, type: "triangle" });
        scheduleTone(nextContext, masterGain, { frequency: sparkle * 2.08, duration: 0.22, delay: 0.2, gain: 0.025, type: "sine" });
        scheduleNoise(nextContext, masterGain, 0.03, 0.1, 0.012, profile.noiseColor);
        break;
      case "finish":
        scheduleTone(nextContext, masterGain, { frequency: accent * 1.06, duration: 0.16, gain: 0.035, type: "triangle" });
        scheduleTone(nextContext, masterGain, { frequency: air * 1.02, duration: 0.2, delay: 0.08, gain: 0.03, type: "triangle" });
        scheduleTone(nextContext, masterGain, { frequency: sparkle * 0.98, duration: 0.28, delay: 0.16, gain: 0.026, type: "triangle" });
        break;
    }
  }

  return {
    prime() {
      ensureContext();
      scheduleMusicLoop();
    },
    trigger,
    setEnabled(next) {
      enabled = next;

      clearMusicTimer();

      if (!context) {
        return;
      }

      if (enabled && context.state === "suspended") {
        void context.resume();
        scheduleMusicLoop();
      } else if (!enabled && context.state === "running") {
        void context.suspend();
      }
    },
    setMusicEnabled(next) {
      musicEnabled = next;

      if (!enabled) {
        return;
      }

      scheduleMusicLoop();
    },
    setScene(nextScene, nextChapter) {
      const sceneChanged = scene !== nextScene;
      scene = nextScene;
      chapter = nextChapter ?? chapter;
      if (sceneChanged && (nextScene === "menu" || nextScene === "run" || nextScene === "results")) {
        playSceneEntrySting(nextScene);
      }
      scheduleMusicLoop();
    },
    getState() {
      return {
        enabled,
        musicEnabled,
        lastEvent,
        scene,
      };
    },
    dispose() {
      clearMusicTimer();
      if (context) {
        void context.close();
        context = null;
        masterGain = null;
      }
    },
  };
}
