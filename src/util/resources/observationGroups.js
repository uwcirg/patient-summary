/* ---------------------------------------------
 * Splits Observations into the groups the sections show: vitals, laboratory
 * results, and everything else. Based on Observation.category only.
 * --------------------------------------------- */
import { EXCLUDED_STATUSES, SUMMARY_HISTORY_COUNT } from "@/consts";

const VITALS = new Set(["vital-signs"]);
const LABORATORY = new Set(["laboratory", "lab"]);

const toKey = (value) => String(value).trim().toLowerCase().replace(/\s+/g, "-");

// Every category of a raw Observation, from codes and names ("vital-signs", "Vital Signs").
export const getCategoryKeys = (categories) => [
  ...new Set(
    (Array.isArray(categories) ? categories : [])
      .flatMap((c) => [...(c?.coding ?? []).flatMap((coding) => [coding?.code, coding?.display]), c?.text])
      .filter(Boolean)
      .map(toKey),
  ),
];

const groupCache = new WeakMap();

/**
 * `data`: rows from Observation.toObj. Returns { vitals, laboratory, other }.
 * A row with both categories is in both groups; a row with neither is in `other`,
 * so no valid result is lost. Results entered in error or cancelled are left out.
 * An `{ error }` object is returned for every group.
 * Cached per input, so the same input gives the same arrays (no re-sort on render).
 */
export const groupObservations = (data) => {
  if (data?.error) return { vitals: data, laboratory: data, other: data };
  if (!Array.isArray(data)) return { vitals: [], laboratory: [], other: [] };
  const cached = groupCache.get(data);
  if (cached) return cached;
  const groups = { vitals: [], laboratory: [], other: [] };
  for (const row of data) {
    if (EXCLUDED_STATUSES.has(row?.status)) continue;
    const keys = row?.categoryKeys ?? [];
    const isVital = keys.some((key) => VITALS.has(key));
    const isLab = keys.some((key) => LABORATORY.has(key));
    if (isVital) groups.vitals.push(row);
    if (isLab) groups.laboratory.push(row);
    if (!isVital && !isLab) groups.other.push(row);
  }
  groupCache.set(data, groups);
  return groups;
};

/* ---------- Compact Summary lists: one line per test ---------- */

// HL7 interpretation codes that put a test at the top of the list.
// see here: https://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation
// Which of them count as notable is this app's choice, not HL7's.
const NOTABLE_CODES = new Set([
  ...["H", "H>", "HU", "HH", "HX", ">"], // high, significantly/critically high, above threshold, off scale
  ...["L", "L<", "LU", "LL", "LX", "<"], // the same for low
  ...["A", "AA"], // abnormal, critical abnormal
  ...["POS", "DET", "RR", "WR"], // positive, detected, reactive, weakly reactive
  ...["R", "NS"], // resistant, non-susceptible
]);

const timeOf = (row) => {
  const time = row.date instanceof Date ? row.date.getTime() : Date.parse(row.date ?? "");
  return Number.isFinite(time) ? time : -Infinity;
};
const newestFirst = (a, b) => (timeOf(a) === timeOf(b) ? 0 : timeOf(b) - timeOf(a));
const isNotable = (row) =>
  [row, ...(row.componentValues ?? [])].some((item) => NOTABLE_CODES.has(item?.interpretationCode));

const testCache = new WeakMap();

/**
 * One entry per test (same LOINC code, or same name when there is none):
 *   { key, label, latest, earlier, isNotable }   earlier: newest first
 * Tests whose latest result is flagged come first, then the most recently done.
 * Results entered in error or cancelled are left out. Cached per input.
 */
export const groupByTest = (rows) => {
  if (!Array.isArray(rows)) return [];
  if (testCache.has(rows)) return testCache.get(rows);
  const byKey = new Map();
  for (const row of rows.filter((r) => r && !EXCLUDED_STATUSES.has(r.status))) {
    const key = row.loincCodes?.[0] ?? (row.displayText ? toKey(row.displayText) : `id-${row.id}`);
    if (byKey.has(key)) byKey.get(key).push(row);
    else byKey.set(key, [row]);
  }
  const tests = [...byKey].map(([key, list]) => {
    const [latest, ...earlier] = [...list].sort(newestFirst);
    return { key, label: latest.displayText ?? "Unnamed test", latest, earlier, isNotable: isNotable(latest) };
  });
  tests.sort((a, b) => b.isNotable - a.isNotable || newestFirst(a.latest, b.latest));
  testCache.set(rows, tests);
  return tests;
};

// What the compact list shows: the first `limit` tests, and how many `more` there are.
export const summarizeTests = (rows, limit = Infinity) => {
  const all = groupByTest(rows);
  const tests = all.slice(0, limit);
  return { tests, more: all.length - tests.length };
};

// Whether a compact list showing up to `limit` tests leaves any result out.
export const hasMoreResults = (rows, limit = Infinity) => {
  const tests = groupByTest(rows);
  return tests.length > limit || tests.some((test) => test.earlier.length > SUMMARY_HISTORY_COUNT);
};
