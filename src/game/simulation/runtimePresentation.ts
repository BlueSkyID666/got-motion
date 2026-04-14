import type { PowerupType } from "../content/level";
import type { RunType } from "./types";

type RuntimeGameMode = "title" | "pause" | "playing" | "results" | "forge" | "community";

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

  const countdownLabel = getCountdownLabel(mode, startCountdownTimer);

  if (countdownLabel === "3") {
    return runType === "practice"
      ? "Read the first landing and frame the entry."
      : "Read the opening drop before the clock arms.";
  }

  if (countdownLabel === "2") {
    return runType === "practice"
      ? "Center the marble and hold the lane."
      : "Center the lane and keep the launch clean.";
  }

  if (countdownLabel === "1") {
    return runType === "practice"
      ? "Commit the roll on green."
      : "Commit the launch on green.";
  }

  return runType === "practice"
    ? "Practice line live. Build the route."
    : "Clock live. Convert the drop into speed.";
}
