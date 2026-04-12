export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function damp(
  current: number,
  target: number,
  smoothing: number,
  deltaSeconds: number,
): number {
  return current + (target - current) * (1 - Math.exp(-smoothing * deltaSeconds));
}

export function dampAngle(
  current: number,
  target: number,
  smoothing: number,
  deltaSeconds: number,
): number {
  let delta = (target - current) % (Math.PI * 2);

  if (delta > Math.PI) {
    delta -= Math.PI * 2;
  }

  if (delta < -Math.PI) {
    delta += Math.PI * 2;
  }

  return current + delta * (1 - Math.exp(-smoothing * deltaSeconds));
}

export function formatTime(timeMs: number): string {
  const safeMs = Math.max(0, Math.floor(timeMs));
  const minutes = Math.floor(safeMs / 60_000);
  const seconds = Math.floor((safeMs % 60_000) / 1_000);
  const centiseconds = Math.floor((safeMs % 1_000) / 10);

  return `${minutes}:${seconds.toString().padStart(2, "0")}.${centiseconds
    .toString()
    .padStart(2, "0")}`;
}
