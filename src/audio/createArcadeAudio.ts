type ArcadeAudioEvent =
  | "menuMove"
  | "menuConfirm"
  | "menuBack"
  | "countdownTick"
  | "countdownGo"
  | "jump"
  | "surge"
  | "pickupCore"
  | "pickupTimeBonus"
  | "pickupPowerup"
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

function scheduleNoise(context: AudioContext, master: GainNode, delay: number, duration: number, gainValue: number) {
  const start = context.currentTime + delay;
  const end = start + duration;
  const source = context.createBufferSource();
  const filter = context.createBiquadFilter();
  const gain = context.createGain();

  source.buffer = createNoiseBuffer(context, duration);
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(840, start);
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

export function createArcadeAudio(initialEnabled: boolean, initialMusicEnabled = true): ArcadeAudioController {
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
    const chapterIndex =
      chapter === "Advanced" ? 2 : chapter === "Intermediate" ? 1 : 0;

    if (scene === "results") {
      return {
        intervalMs: 1650,
        tones: [
          { frequency: 520 + chapterIndex * 35, duration: 0.18, gain: 0.015, type: "triangle" as const },
          { frequency: 680 + chapterIndex * 45, duration: 0.24, delay: 0.09, gain: 0.012, type: "triangle" as const },
          { frequency: 860 + chapterIndex * 55, duration: 0.28, delay: 0.2, gain: 0.01, type: "sine" as const },
        ],
      };
    }

    if (scene === "run") {
      return {
        intervalMs: 1180,
        tones: [
          { frequency: 220 + chapterIndex * 22, duration: 0.28, gain: 0.012, type: "sawtooth" as const },
          { frequency: 330 + chapterIndex * 28, duration: 0.16, delay: 0.08, gain: 0.009, type: "triangle" as const },
          { frequency: 440 + chapterIndex * 34, duration: 0.14, delay: 0.18, gain: 0.007, type: "sine" as const },
        ],
      };
    }

    return {
      intervalMs: 1500,
      tones: [
        { frequency: 260 + chapterIndex * 20, duration: 0.24, gain: 0.011, type: "sine" as const },
        { frequency: 390 + chapterIndex * 26, duration: 0.18, delay: 0.1, gain: 0.008, type: "triangle" as const },
        { frequency: 520 + chapterIndex * 30, duration: 0.24, delay: 0.22, gain: 0.007, type: "triangle" as const },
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

    if (!nextContext || !masterGain) {
      return;
    }

    if (nextScene === "menu") {
      scheduleTone(nextContext, masterGain, {
        frequency: 440,
        duration: 0.13,
        gain: 0.022,
        type: "triangle",
      });
      scheduleTone(nextContext, masterGain, {
        frequency: 620,
        duration: 0.18,
        delay: 0.07,
        gain: 0.018,
        type: "sine",
      });
      return;
    }

    if (nextScene === "run") {
      scheduleTone(nextContext, masterGain, {
        frequency: 320,
        duration: 0.1,
        gain: 0.022,
        type: "triangle",
      });
      scheduleTone(nextContext, masterGain, {
        frequency: 460,
        duration: 0.14,
        delay: 0.05,
        gain: 0.02,
        type: "triangle",
      });
      scheduleTone(nextContext, masterGain, {
        frequency: 680,
        duration: 0.18,
        delay: 0.11,
        gain: 0.018,
        type: "sine",
      });
      return;
    }

    if (nextScene === "results") {
      scheduleTone(nextContext, masterGain, {
        frequency: 520,
        duration: 0.12,
        gain: 0.024,
        type: "triangle",
      });
      scheduleTone(nextContext, masterGain, {
        frequency: 760,
        duration: 0.16,
        delay: 0.06,
        gain: 0.022,
        type: "triangle",
      });
      scheduleTone(nextContext, masterGain, {
        frequency: 1020,
        duration: 0.24,
        delay: 0.14,
        gain: 0.018,
        type: "sine",
      });
    }
  }

  function trigger(event: ArcadeAudioEvent) {
    lastEvent = event;
    const nextContext = ensureContext();

    if (!nextContext || !masterGain) {
      return;
    }

    switch (event) {
      case "menuMove":
        scheduleTone(nextContext, masterGain, { frequency: 540, duration: 0.08, gain: 0.022, type: "triangle" });
        scheduleTone(nextContext, masterGain, { frequency: 760, duration: 0.08, delay: 0.03, gain: 0.014, type: "sine" });
        break;
      case "menuConfirm":
        scheduleTone(nextContext, masterGain, { frequency: 420, slideTo: 700, duration: 0.12, gain: 0.03, type: "triangle" });
        scheduleTone(nextContext, masterGain, { frequency: 940, duration: 0.11, delay: 0.04, gain: 0.02, type: "sine" });
        break;
      case "menuBack":
        scheduleTone(nextContext, masterGain, { frequency: 640, slideTo: 380, duration: 0.11, gain: 0.028, type: "triangle" });
        scheduleTone(nextContext, masterGain, { frequency: 420, duration: 0.1, delay: 0.03, gain: 0.016, type: "sine" });
        break;
      case "countdownTick":
        scheduleTone(nextContext, masterGain, { frequency: 660, slideTo: 540, duration: 0.12, gain: 0.038, type: "square" });
        break;
      case "countdownGo":
        scheduleTone(nextContext, masterGain, { frequency: 740, slideTo: 980, duration: 0.18, gain: 0.048, type: "triangle" });
        scheduleTone(nextContext, masterGain, { frequency: 1120, duration: 0.12, delay: 0.05, gain: 0.03, type: "sine" });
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
        scheduleTone(nextContext, masterGain, { frequency: 620, duration: 0.16, gain: 0.035, type: "triangle" });
        scheduleTone(nextContext, masterGain, { frequency: 820, duration: 0.2, delay: 0.08, gain: 0.03, type: "triangle" });
        scheduleTone(nextContext, masterGain, { frequency: 1040, duration: 0.28, delay: 0.16, gain: 0.026, type: "triangle" });
        break;
      case "finishSilver":
        scheduleTone(nextContext, masterGain, { frequency: 680, duration: 0.14, gain: 0.04, type: "triangle" });
        scheduleTone(nextContext, masterGain, { frequency: 920, duration: 0.19, delay: 0.06, gain: 0.034, type: "triangle" });
        scheduleTone(nextContext, masterGain, { frequency: 1160, duration: 0.24, delay: 0.13, gain: 0.028, type: "sine" });
        scheduleTone(nextContext, masterGain, { frequency: 1320, duration: 0.14, delay: 0.22, gain: 0.018, type: "sine" });
        break;
      case "finishGold":
        scheduleTone(nextContext, masterGain, { frequency: 740, duration: 0.12, gain: 0.042, type: "triangle" });
        scheduleTone(nextContext, masterGain, { frequency: 980, duration: 0.16, delay: 0.05, gain: 0.036, type: "triangle" });
        scheduleTone(nextContext, masterGain, { frequency: 1240, duration: 0.2, delay: 0.11, gain: 0.03, type: "triangle" });
        scheduleTone(nextContext, masterGain, { frequency: 1480, duration: 0.18, delay: 0.18, gain: 0.024, type: "sine" });
        break;
      case "finishUltra":
        scheduleTone(nextContext, masterGain, { frequency: 820, duration: 0.11, gain: 0.045, type: "triangle" });
        scheduleTone(nextContext, masterGain, { frequency: 1120, duration: 0.14, delay: 0.05, gain: 0.038, type: "triangle" });
        scheduleTone(nextContext, masterGain, { frequency: 1480, duration: 0.18, delay: 0.11, gain: 0.03, type: "triangle" });
        scheduleTone(nextContext, masterGain, { frequency: 1760, duration: 0.22, delay: 0.2, gain: 0.025, type: "sine" });
        scheduleNoise(nextContext, masterGain, 0.03, 0.1, 0.012);
        break;
      case "finish":
        scheduleTone(nextContext, masterGain, { frequency: 620, duration: 0.16, gain: 0.035, type: "triangle" });
        scheduleTone(nextContext, masterGain, { frequency: 820, duration: 0.2, delay: 0.08, gain: 0.03, type: "triangle" });
        scheduleTone(nextContext, masterGain, { frequency: 1040, duration: 0.28, delay: 0.16, gain: 0.026, type: "triangle" });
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
