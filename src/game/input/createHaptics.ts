import type { ArcadeAudioEvent } from "../../audio/createArcadeAudio";

// Rumble preset shaped to fit GamepadHapticActuator.playEffect("dual-rumble").
// Null means "no rumble for this event" — kept separate from absent lookups so
// the mapping is explicit at call time.
type RumblePreset = {
  duration: number;
  strongMagnitude: number;
  weakMagnitude: number;
};

const EVENT_RUMBLE: Partial<Record<ArcadeAudioEvent, RumblePreset>> = {
  // Movement / traversal: short, snappy taps.
  jump: { duration: 70, strongMagnitude: 0.0, weakMagnitude: 0.55 },
  surge: { duration: 180, strongMagnitude: 0.45, weakMagnitude: 0.25 },
  boostPad: { duration: 220, strongMagnitude: 0.6, weakMagnitude: 0.35 },

  // Impact / contact: bigger low-frequency thump on strong motor.
  bumper: { duration: 110, strongMagnitude: 0.7, weakMagnitude: 0.3 },
  trapdoor: { duration: 90, strongMagnitude: 0.4, weakMagnitude: 0.2 },
  fan: { duration: 140, strongMagnitude: 0.25, weakMagnitude: 0.2 },
  magnet: { duration: 160, strongMagnitude: 0.35, weakMagnitude: 0.3 },
  pulseBeacon: { duration: 180, strongMagnitude: 0.8, weakMagnitude: 0.45 },
  teleport: { duration: 120, strongMagnitude: 0.35, weakMagnitude: 0.55 },
  flowEnter: { duration: 180, strongMagnitude: 0.3, weakMagnitude: 0.25 },

  // Pickups / progression: light, high-frequency sparkle.
  pickupCore: { duration: 50, strongMagnitude: 0.0, weakMagnitude: 0.3 },
  pickupTimeBonus: { duration: 80, strongMagnitude: 0.1, weakMagnitude: 0.45 },
  pickupPowerup: { duration: 120, strongMagnitude: 0.2, weakMagnitude: 0.5 },
  checkpoint: { duration: 90, strongMagnitude: 0.15, weakMagnitude: 0.4 },

  // Powerup activation: meaty punch.
  usePowerup: { duration: 150, strongMagnitude: 0.55, weakMagnitude: 0.4 },
  shockwave: { duration: 260, strongMagnitude: 0.95, weakMagnitude: 0.65 },

  // Hazards / death: long aggressive shake.
  hazard: { duration: 320, strongMagnitude: 0.9, weakMagnitude: 0.6 },

  // Finish line: celebratory pulse weighted by medal.
  finishBronze: { duration: 220, strongMagnitude: 0.4, weakMagnitude: 0.4 },
  finishSilver: { duration: 260, strongMagnitude: 0.55, weakMagnitude: 0.45 },
  finishGold: { duration: 320, strongMagnitude: 0.7, weakMagnitude: 0.5 },
  finishUltra: { duration: 420, strongMagnitude: 0.9, weakMagnitude: 0.6 },
  finish: { duration: 220, strongMagnitude: 0.35, weakMagnitude: 0.35 },
};

export interface HapticsController {
  trigger(event: ArcadeAudioEvent): void;
  setEnabled(enabled: boolean): void;
  dispose(): void;
}

// Firefox exposes `hapticActuators`; Chrome/Edge expose `vibrationActuator`.
// We use whichever is available and fall back silently otherwise.
type MaybeActuator = {
  playEffect?: (type: string, options: RumblePreset) => Promise<unknown>;
  pulse?: (value: number, duration: number) => Promise<unknown>;
};

function getPrimaryActuator(): MaybeActuator | null {
  if (typeof navigator === "undefined" || typeof navigator.getGamepads !== "function") {
    return null;
  }
  const pads = navigator.getGamepads();
  for (const pad of pads) {
    if (!pad?.connected) continue;
    const vibrationActuator = (pad as unknown as { vibrationActuator?: MaybeActuator })
      .vibrationActuator;
    if (vibrationActuator?.playEffect) return vibrationActuator;
    const legacy = (pad as unknown as { hapticActuators?: MaybeActuator[] }).hapticActuators;
    if (legacy && legacy.length > 0 && legacy[0]?.pulse) return legacy[0];
  }
  return null;
}

export function createHaptics(initialEnabled: boolean): HapticsController {
  let enabled = initialEnabled;
  // Throttle bursts so a 60 Hz trigger source (e.g. held bumper contact) can't
  // flood the actuator and mute it on some drivers.
  let lastFiredAt = 0;
  const MIN_INTERVAL_MS = 40;

  function trigger(event: ArcadeAudioEvent) {
    if (!enabled) return;
    const preset = EVENT_RUMBLE[event];
    if (!preset) return;
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    if (now - lastFiredAt < MIN_INTERVAL_MS) return;
    lastFiredAt = now;

    const actuator = getPrimaryActuator();
    if (!actuator) return;

    if (actuator.playEffect) {
      // Chrome / Edge path: the canonical Gamepad Extensions API.
      actuator.playEffect("dual-rumble", preset).catch(() => {
        // Swallow: unsupported effect types are routinely rejected on drivers
        // that claim support but only implement a subset. No user-facing action.
      });
      return;
    }

    if (actuator.pulse) {
      // Firefox legacy fallback: single-channel pulse with magnitude [0,1].
      const magnitude = Math.max(preset.strongMagnitude, preset.weakMagnitude);
      actuator.pulse(magnitude, preset.duration).catch(() => {});
    }
  }

  return {
    trigger,
    setEnabled(next) {
      enabled = next;
    },
    dispose() {
      enabled = false;
    },
  };
}
