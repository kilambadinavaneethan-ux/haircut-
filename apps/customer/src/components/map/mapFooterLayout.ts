// All distances are measured upward from the same bottom edge, in layout points.
export function mapFooterLayout(safeBottom: number, textHeight: number, barHeight: number) {
  const creditBottom = safeBottom + 2;
  const navigationOffset = creditBottom + textHeight + 5;
  return { creditBottom, navigationOffset, previewBottom: navigationOffset + barHeight + 10 };
}
