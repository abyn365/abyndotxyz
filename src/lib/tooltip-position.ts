export interface TooltipRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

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
    left: Math.round(Math.max(margin, Math.min(maxLeft, left))),
    top: Math.round(Math.max(margin, Math.min(maxTop, top))),
  };
}

export function getAnchoredTooltipPosition(
  target: TooltipRect,
  tooltipWidth: number,
  tooltipHeight: number,
  viewportWidth: number,
  viewportHeight: number,
  margin = 8,
  gap = 8,
) {
  const maxLeft = Math.max(margin, viewportWidth - tooltipWidth - margin);
  const maxTop = Math.max(margin, viewportHeight - tooltipHeight - margin);
  const centeredLeft = target.left + (target.width - tooltipWidth) / 2;

  const fitsAbove = target.top - tooltipHeight - gap >= margin;
  const fitsBelow = target.bottom + tooltipHeight + gap <= viewportHeight - margin;
  const spaceAbove = target.top - margin;
  const spaceBelow = viewportHeight - margin - target.bottom;
  const placeAbove = fitsAbove || (!fitsBelow && spaceAbove >= spaceBelow);

  const rawTop = placeAbove
    ? target.top - tooltipHeight - gap
    : target.bottom + gap;

  return {
    left: Math.round(Math.max(margin, Math.min(maxLeft, centeredLeft))),
    top: Math.round(Math.max(margin, Math.min(maxTop, rawTop))),
    placement: placeAbove ? "top" as const : "bottom" as const,
  };
}