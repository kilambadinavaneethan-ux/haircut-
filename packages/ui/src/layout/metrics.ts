type Insets = { top: number; bottom: number; left: number; right: number };
export function layoutMetrics(width: number, height: number, fontScale: number, insets: Insets) {
  const usableWidth = Math.max(0, width - insets.left - insets.right);
  const usableHeight = Math.max(0, height - insets.top - insets.bottom);
  const size =
    usableWidth < 360
      ? 'extraSmall'
      : usableWidth < 390
        ? 'small'
        : usableWidth < 430
          ? 'standard'
          : usableWidth < 600
            ? 'large'
            : usableWidth < 900
              ? 'tablet'
              : 'expanded';
  const compact = usableWidth < 360;
  const tablet = usableWidth >= 600;
  const gutter = compact ? 12 : usableWidth < 390 ? 16 : tablet ? 24 : 20;
  const contentWidth = Math.max(0, Math.min(usableWidth, 1120) - gutter * 2);
  const scale = Math.max(1, fontScale);
  return {
    width,
    height,
    usableWidth,
    usableHeight,
    size,
    gutter,
    contentWidth,
    fontScale,
    compact,
    tablet,
    short: usableHeight < 620,
    stack: contentWidth < 320 * scale,
    columns: (minWidth: number, gap = 12, max = 6) =>
      Math.max(1, Math.min(max, Math.floor((contentWidth + gap) / (minWidth * scale + gap))))
  };
}
export function tabTrackWidth(viewport: number, count: number, scale: number, gap: number) {
  const minSlot = scale > 1.25 ? Math.ceil(66 * scale) : 48;
  return Math.max(viewport, count * minSlot + Math.max(count - 1, 0) * gap);
}
export function scannerSize(width: number, height: number) {
  return Math.max(0, Math.min(280, width - 32, height - 32));
}
