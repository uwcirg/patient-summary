// Builds the Vitals Overview data from processed Observation rows: for each vital,
// the latest reading, the latest reading from an earlier day, and the change.


import { convertUnit, formatNumber, normalizeStr, toFiniteNumber, toTimestamp } from "@util";
import { getItemCodes } from "@util/fhirUtil";
import { VITALS_CONFIG } from "@config/vitals_config";
import { EXCLUDED_STATUSES, UNIT_LABELS } from "@/consts";

// Codes first (exact), then an exact match on the normalized text. Exact text,
// not "contains", so e.g. "Body weight percentile" doesn't count as Weight.
const matches = (item, def, textKey) => {
  const codes = getItemCodes(item);
  if (codes.length && def.codes?.some((code) => codes.includes(code))) return true;
  return def.names.includes(normalizeStr(item?.[textKey]));
};

// Converts to the vital's display unit. A missing unit is taken to be the display
// unit; an unknown unit returns null so the reading is skipped rather than compared
// wrongly (e.g. 70 kg against 154 lb).
const toDisplayUnit = (rawValue, unit, vital) => {
  const value = toFiniteNumber(rawValue);
  if (value == null) return null;
  if (!vital.dimension) return value;
  return convertUnit(value, unit || vital.unit, vital.unit, vital.dimension);
};

// `date` may be a Date or a string; toTimestamp handles both.
const toTime = (row) => toTimestamp(row?.date ?? row?.dateText);

const getDayKey = (row) => row?.dateText || (typeof row?.date === "string" ? row.date.slice(0, 10) : "");

// Key for "the same measurement moment". A number, not row.date: two Date objects
// for the same instant are different Map keys, so systolic/diastolic would never pair.
const getMomentKey = (row) => toTime(row) ?? (getDayKey(row) || null);

const toReading = (row, values) => ({
  id: row.id,
  date: row.date ?? null,
  dateText: getDayKey(row),
  time: toTime(row),
  values,
});

const collectReadings = (rows, vital) => {
  if (!vital.parts) {
    return rows
      .filter((row) => matches(row, vital, "displayText"))
      .map((row) => {
        const value = toDisplayUnit(row.value?.value, row.value?.unit, vital);
        return value == null ? null : toReading(row, { value });
      })
      .filter(Boolean);
  }

  // Multi-part (blood pressure): either one panel row with componentValues, or
  // separate systolic / diastolic rows, paired here by their exact timestamp.
  const panels = [];
  const separate = new Map();
  for (const row of rows) {
    if (matches(row, vital, "displayText")) {
      const components = Array.isArray(row.componentValues) ? row.componentValues : [];
      const values = {};
      for (const part of vital.parts) {
        const component = components.find((c) => matches(c, part, "text"));
        values[part.key] = toDisplayUnit(component?.value, component?.unit, vital);
      }
      if (vital.parts.some((part) => values[part.key] != null)) panels.push(toReading(row, values));
      continue;
    }
    const part = vital.parts.find((p) => matches(row, p, "displayText"));
    if (!part) continue;
    const value = toDisplayUnit(row.value?.value, row.value?.unit, vital);
    const key = getMomentKey(row);
    if (value == null || key == null) continue;
    const reading = separate.get(key) ?? toReading(row, {});
    reading.values[part.key] = value;
    separate.set(key, reading);
  }

  // A separate reading at the same moment as a panel is the same measurement.
  const panelKeys = new Set(panels.map((r) => r.time ?? (r.dateText || null)));
  const paired = [...separate.entries()]
    .filter(([key]) => !panelKeys.has(key))
    .map(([, reading]) => {
      for (const part of vital.parts) reading.values[part.key] ??= null;
      return reading;
    });

  return [...panels, ...paired];
};

const getKeys = (vital) => (vital.parts ? vital.parts.map((p) => p.key) : ["value"]);

const getDelta = (latest, previous, keys) => {
  if (!latest || !previous) return null;
  return Object.fromEntries(
    keys.map((key) => {
      const a = latest.values[key];
      const b = previous.values[key];
      return [key, Number.isFinite(a) && Number.isFinite(b) ? a - b : null];
    }),
  );
};

const summaryCache = new WeakMap();

// Cached per input for the default vitals, so it isn't worked out again on each render.
export function buildVitalsSummary(rows, vitals = VITALS_CONFIG) {
  if (!Array.isArray(rows) || vitals !== VITALS_CONFIG) return summarizeVitals(rows, vitals);
  if (!summaryCache.has(rows)) summaryCache.set(rows, summarizeVitals(rows, vitals));
  return summaryCache.get(rows);
}

function summarizeVitals(rows, vitals) {
  const usable = (Array.isArray(rows) ? rows : []).filter((row) => row && !EXCLUDED_STATUSES.has(row.status));

  return vitals.map((vital) => {
    const readings = collectReadings(usable, vital)
      .filter((reading) => reading.time != null && reading.dateText)
      .sort((a, b) => b.time - a.time);

    const latest = readings[0] ?? null;
    // Latest reading from an earlier day, so two readings from the same morning
    // aren't compared with each other.
    const previous = latest ? (readings.find((r) => r.dateText !== latest.dateText) ?? null) : null;
    const keys = getKeys(vital);

    return {
      id: vital.id,
      label: vital.label,
      unit: vital.unit,
      unitLabel: UNIT_LABELS[vital.unit] ?? vital.unit,
      decimals: vital.decimals ?? 0,
      keys,
      latest,
      previous,
      delta: getDelta(latest, previous, keys),
    };
  });
}

// Values of a reading joined for display, e.g. "130/83" or "72.4".
export const formatReading = (summary, reading) =>
  reading ? summary.keys.map((key) => formatNumber(reading.values[key], summary.decimals) ?? "--").join("/") : null;

// Direction and rounded amount of one change. Rounded before deciding the
// direction, so +0.04 kg at 1 decimal reads as "no change", not "↑ 0".
export const describeChange = (delta, decimals = 0) => {
  if (!Number.isFinite(delta)) return null;
  const factor = 10 ** decimals;
  const rounded = Math.round(delta * factor) / factor;
  if (rounded === 0) return { direction: "same", amount: "0" };
  return {
    direction: rounded > 0 ? "up" : "down",
    amount: formatNumber(Math.abs(rounded), decimals),
  };
};
