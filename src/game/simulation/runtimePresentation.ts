import type { PowerupType } from "../content/level";
import type { RunType } from "./types";

type RuntimeGameMode = "title" | "pause" | "playing" | "results" | "forge";

export function getRunLabel(runType: RunType): string {
  return runType === "practice" ? "Practice Route" : "Arcade Trial";
}

export function getPowerupLabel(powerupType: PowerupType): string {
  if (powerupType === "superJump") {
    return "Super Jump";
  }

  if (powerupType === "superBounce") {
    return "Super Bounce";
  }

  if (powerupType === "superSpeed") {
    return "Super Speed";
  }

  if (powerupType === "megaMarble") {
    return "Mega Marble";
  }

  if (powerupType === "shockwave") {
    return "Shockwave Burst";
  }

  if (powerupType === "shockAbsorber") {
    return "Shock Absorber";
  }

  if (powerupType === "gravityModifier") {
    return "Gravity Modifier";
  }

  return "Gyrocopter";
}

export function getCountdownLabel(mode: RuntimeGameMode, startCountdownTimer: number): string {
  if (mode !== "playing" || startCountdownTimer <= 0) {
    return "";
  }

  if (startCountdownTimer <= 0.55) {
    return "GO";
  }

  if (startCountdownTimer > 2.55) {
    return "3";
  }

  if (startCountdownTimer > 1.55) {
    return "2";
  }

  return "1";
}

export function getCountdownDetail(
  mode: RuntimeGameMode,
  startCountdownTimer: number,
  runType: RunType,
): string {
  if (mode !== "playing" || startCountdownTimer <= 0) {
    return "";
  }

  return runType === "practice"
    ? "Practice line live on green."
    : "Timer arms on green.";
}
