/**
 * What the compact Summary lists of resources with status, e.g. conditions and medications show:
 *   current – current records (`isCurrent`), active first, then newest first
 *   past    – number of past ones, which are only counted
 */
export const summarizeCurrent = (rows) => {
  const list = Array.isArray(rows) ? rows : [];
  const current = list.filter((r) => r.isCurrent).sort((a, b) => a.statusOrder - b.statusOrder);
  return { current, past: list.length - current.length };
};
