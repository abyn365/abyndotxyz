export function getDiscordPlaybackPosition(
  startedAtMs: number | undefined,
  nowMs: number,
  durationSeconds = 0
): number | null {
  if (
    !Number.isFinite(startedAtMs) ||
    startedAtMs === undefined ||
    startedAtMs <= 0 ||
    startedAtMs > nowMs
  ) return null;

  const elapsed = (nowMs - startedAtMs) / 1000;
  return durationSeconds > 0
    ? Math.min(elapsed, Math.max(0, durationSeconds - 1))
    : elapsed;
}
