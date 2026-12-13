// Matches CSI escape sequences such as colours ("\x1b[32m") and cursor moves.
const ANSI_PATTERN = /\x1b\[[0-?]*[ -/]*[@-~]/g;

/** Remove ANSI escape codes (colours, styles) from terminal output. */
export function stripAnsi(text: string): string {
  return text.replace(ANSI_PATTERN, "");
}
