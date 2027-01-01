export function getTooltipPosition(
  x: number,
  y: number,
  tooltipWidth: number,
  tooltipHeight: number,
  viewportWidth: number,
  viewportHeight: number,
) {
  const margin = 8;
  const offset = 12;
  const maxLeft = Math.max(margin, viewportWidth - tooltipWidth - margin);
  const maxTop = Math.max(margin, viewportHeight - tooltipHeight - margin);
  const left = x + offset + tooltipWidth <= viewportWidth - margin
    ? x + offset
    : x - tooltipWidth - offset;
  const top = y + offset + tooltipHeight <= viewportHeight - margin
    ? y + offset
    : y - tooltipHeight - offset;

  return {
    left: Math.max(margin, Math.min(maxLeft, left)),
    top: Math.max(margin, Math.min(maxTop, top)),
  };
}
