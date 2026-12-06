export const getTimestampProgress = (
  start?: number | null,
  end?: number | null,
  now = Date.now()
) => {
  if (
    typeof start !== "number" ||
    typeof end !== "number" ||
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    !Number.isFinite(now) ||
    start < 0 ||
    end <= start
  ) {
    return null;
  }

  const duration = end - start;
  return {
    current: Math.min(Math.max(now - start, 0), duration),
    duration,
  };
};
