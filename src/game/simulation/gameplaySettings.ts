const SETTINGS_STORAGE_KEY = "got-motion-settings-v1";
export type HudScaleMode = "compact" | "standard" | "large";
export type GraphicsQualityMode = "performance" | "balanced" | "quality";

export interface GameplaySettingsState {
  tipsEnabled: boolean;
  audioEnabled: boolean;
  musicEnabled: boolean;
  ghostEnabled: boolean;
  hapticsEnabled: boolean;
  performanceEnabled: boolean;
  graphicsQuality: GraphicsQualityMode;
  hudScale: HudScaleMode;
  highContrast: boolean;
  reducedMotion: boolean;
}

export function getDefaultGameplaySettings(): GameplaySettingsState {
  return {
    tipsEnabled: true,
    audioEnabled: true,
    musicEnabled: true,
    ghostEnabled: true,
    hapticsEnabled: true,
    performanceEnabled: false,
    graphicsQuality: "balanced",
    hudScale: "standard",
    highContrast: false,
    reducedMotion: false,
  };
}

export function loadGameplaySettings(): GameplaySettingsState {
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);

    if (!raw) {
      return getDefaultGameplaySettings();
    }

    const parsed = JSON.parse(raw) as Partial<GameplaySettingsState>;
    return {
      tipsEnabled: parsed.tipsEnabled ?? true,
      audioEnabled: parsed.audioEnabled ?? true,
      musicEnabled: parsed.musicEnabled ?? true,
      ghostEnabled: parsed.ghostEnabled ?? true,
      hapticsEnabled: parsed.hapticsEnabled ?? true,
      performanceEnabled: parsed.performanceEnabled ?? false,
      graphicsQuality:
        parsed.graphicsQuality === "performance" || parsed.graphicsQuality === "quality"
          ? parsed.graphicsQuality
          : "balanced",
      hudScale:
        parsed.hudScale === "compact" || parsed.hudScale === "large"
          ? parsed.hudScale
          : "standard",
      highContrast: parsed.highContrast ?? false,
      reducedMotion: parsed.reducedMotion ?? false,
    };
  } catch {
    return getDefaultGameplaySettings();
  }
}

export function saveGameplaySettings(settings: GameplaySettingsState) {
  window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
}
