import { getCorrectedISODate, normalizeStr, toMaybeDate } from "@util";
import { SUMMARY_ITEM_COUNT } from "@/consts";
import { conceptCode, conceptText } from "@/util/fhirUtil";

/* ---------------------------------------------
 * Grouping. Procedure.category (R4: one CodeableConcept) decides the group.
 * Adjust these lists as needed
 * --------------------------------------------- */
export const PROCEDURE_GROUPS = {
  surgical: "Surgical history",
  clinical: "Clinical procedures",
  routine: "Counselling, education and other routine",
};
// https://build.fhir.org/valueset-procedure-category.html
// https://www.hl7.org/fhir/R4/valueset-procedure-category.json.html
const SURGICAL_CATEGORY_CODES = new Set(["387713003"]); // Surgical procedure
const SURGICAL_CATEGORY_TEXT = /surg/; // "Surgical history", "Surgical procedure"
const ROUTINE_CATEGORY_CODES = new Set([
  "409063005", // Counselling
  "409073007", // Education
  "410606002", // Social service procedure
]);
const ROUTINE_CATEGORY_TEXT = /counsel|educat|social|administrat/;

// Status handling (R4 event-status). entered-in-error records are dropped.
const PENDING_STATUS = { preparation: "Planned", "in-progress": "In progress", "on-hold": "On hold" };
// Outcome codes from the R4 example value set; anything not "successful" is flagged.
// https://hl7.org/fhir/R4B/valueset-procedure-outcome.html
const SUCCESSFUL_OUTCOME_CODE = "385669000";

// Records whose chips must stay visible in the Summary, so they are never merged into another row.
const hasFlag = (r) =>
  !!(r.pendingLabel || r.isNotDone || r.isStopped || r.implants?.length || r.complications?.length || r.outcomeFlag);

const unique = (list) => [...new Set(list.filter(Boolean))];
const toDay = (raw) => (raw ? (getCorrectedISODate(raw) ?? null) : null);
const qtyText = (q) => (q?.value != null ? `${q.value}${q.unit ? ` ${q.unit}` : ""}` : null);
const refId = (reference) => (typeof reference === "string" ? reference.split("/").pop() : null);

// When the procedure was done, for display, plus a time to sort by.
// Partial dates are shown as given ("2005", "Age 12") and sorted by an estimate:
// a 4-digit year in performedString sorts as 1 Jan of that year; ages can't be
// placed without a birth date, so they sort last.
const getPerformed = (P) => {
  if (P.performedDateTime) {
    const day = toDay(P.performedDateTime);
    return { performedDate: day, performedText: day, sortTime: toMaybeDate(P.performedDateTime)?.getTime() ?? null };
  }
  if (P.performedPeriod?.start || P.performedPeriod?.end) {
    const start = toDay(P.performedPeriod.start);
    const end = toDay(P.performedPeriod.end);
    const text = start && end && start !== end ? `${start} – ${end}` : (start ?? end);
    const sortRaw = P.performedPeriod.start ?? P.performedPeriod.end;
    return { performedDate: start ?? end, performedText: text, sortTime: toMaybeDate(sortRaw)?.getTime() ?? null };
  }
  if (P.performedString) {
    const year = String(P.performedString).match(/\b(19|20)\d{2}\b/)?.[0];
    return {
      performedDate: null,
      performedText: P.performedString,
      sortTime: year ? new Date(`${year}-01-01T00:00:00`).getTime() : null,
    };
  }
  if (qtyText(P.performedAge))
    return { performedDate: null, performedText: `Age ${qtyText(P.performedAge)}`, sortTime: null };
  const low = P.performedRange?.low;
  const high = P.performedRange?.high;
  if (low?.value != null || high?.value != null) {
    const text =
      low?.value != null && high?.value != null
        ? `Age ${(low.unit ?? "") === (high.unit ?? "") ? `${low.value}-${qtyText(high)}` : `${qtyText(low)} - ${qtyText(high)}`}`
        : low?.value != null
          ? `Age ${qtyText(low)} or older`
          : `Age ${qtyText(high)} or younger`;
    return { performedDate: null, performedText: text, sortTime: null };
  }
  return { performedDate: null, performedText: null, sortTime: null };
};

const getGroupKey = (P) => {
  const categoryCodes = (P.category?.coding ?? []).map((c) => c?.code).filter(Boolean);
  const categoryText = normalizeStr(conceptText(P.category));
  if (categoryCodes.some((c) => SURGICAL_CATEGORY_CODES.has(c)) || SURGICAL_CATEGORY_TEXT.test(categoryText))
    return "surgical";
  if (categoryCodes.some((c) => ROUTINE_CATEGORY_CODES.has(c)) || ROUTINE_CATEGORY_TEXT.test(categoryText))
    return "routine";
  return "clinical";
};

// Name of a device: the reference's display, or a contained Device's name/type.
const deviceName = (P, reference) => {
  if (reference?.display) return reference.display;
  const id = reference?.reference?.startsWith("#") ? reference.reference.slice(1) : null;
  const device = id ? (P.contained ?? []).find((r) => r?.resourceType === "Device" && r.id === id) : null;
  return device?.deviceName?.[0]?.name ?? conceptText(device?.type) ?? null;
};

const getDevices = (P) => {
  const implanted = [];
  const other = [];
  for (const fd of P.focalDevice ?? []) {
    const name = deviceName(P, fd?.manipulated) ?? "Device";
    const action = normalizeStr(conceptText(fd?.action) ?? conceptCode(fd?.action));
    if (/implant/.test(action) && !/remov|explant/.test(action)) implanted.push(name);
    else other.push(action ? `${name} (${action})` : name);
  }
  return { implants: unique(implanted), otherDevices: unique(other) };
};

// Reasons: reasonCode texts, plus linked Conditions resolved from the patient's
// loaded Conditions (raw resources or rows), falling back to the reference's display.
const getReasons = (P, conditionsById) =>
  unique([
    ...(P.reasonCode ?? []).map((c) => conceptText(c)),
    ...(P.reasonReference ?? []).map((ref) => conditionsById.get(refId(ref?.reference)) ?? ref?.display ?? null),
  ]);

const conditionText = (item) => {
  const c = item?.resource ?? item;
  return c?.condition ?? conceptText(c?.code) ?? c?.displayText ?? null;
};

class Procedure {
  /**
   * Converts one FHIR R4 Procedure into a row.
   * `conditionsById` maps Condition ids to their text, for `reasonReference`.
   * Returns null for records whose status is entered-in-error.
   */
  static toObj(P, conditionsById = new Map()) {
    if (!P) return null;
    const status = P.status ? String(P.status).toLowerCase() : null;
    if (status === "entered-in-error") return null;

    const codes = (P.code?.coding ?? []).map((c) => c?.code).filter(Boolean);
    const outcomeCode = conceptCode(P.outcome);
    const outcome = conceptText(P.outcome);
    const outcomeFlag =
      outcome && outcomeCode !== SUCCESSFUL_OUTCOME_CODE && !/^successful$/i.test(outcome) ? outcome : null;
    const complications = unique([
      ...(P.complication ?? []).map((c) => conceptText(c)),
      ...(P.complicationDetail ?? []).map((r) => r?.display),
    ]);
    const { implants, otherDevices } = getDevices(P);
    const reasons = getReasons(P, conditionsById);
    const bodySites = unique((P.bodySite ?? []).map((b) => conceptText(b)));
    const performers = unique(
      (P.performer ?? []).map((p) => {
        const who = p?.actor?.display ?? null;
        const role = conceptText(p?.function);
        const org = p?.onBehalfOf?.display;
        return who ? [who, role ? `(${role})` : null, org ? `– ${org}` : null].filter(Boolean).join(" ") : null;
      }),
    );

    const row = {
      id: P.id ?? null,
      name: conceptText(P.code),
      codes,
      groupKey: getGroupKey(P),
      category: conceptText(P.category),
      status,
      statusText: status ? status.charAt(0).toUpperCase() + status.slice(1).replace(/-/g, " ") : null,
      statusReason: conceptText(P.statusReason),
      isNotDone: status === "not-done",
      isStopped: status === "stopped",
      pendingLabel: PENDING_STATUS[status] ?? null,
      ...getPerformed(P),
      bodySites,
      bodySiteText: bodySites.join(", ") || null,
      reasons,
      reasonText: reasons.join("; ") || null,
      outcome,
      outcomeFlag, // outcome text when it isn't "successful"
      complications,
      implants, // focalDevice with an "implanted" action
      otherDevices, // other focalDevice actions (removed, revised, ...)
      usedItems: unique([
        ...(P.usedCode ?? []).map((c) => conceptText(c)),
        ...(P.usedReference ?? []).map((r) => r?.display),
      ]),
      performers,
      location: P.location?.display ?? null,
      reports: unique((P.report ?? []).map((r) => r?.display)),
      followUp: unique((P.followUp ?? []).map((c) => conceptText(c))),
      note: unique((P.note ?? []).map((n) => n?.text)).join(" ") || null,
      count: 1, // > 1 when same-day duplicates were collapsed into this row
    };
    // Default sort key (descending): planned / in-progress / on-hold first, then
    // newest first; undated rows have none and sort last.
    row.orderTime = row.pendingLabel ? Number.MAX_SAFE_INTEGER : row.sortTime;
    return row;
  }

  /**
   * Rows for the Procedures section, newest first (undated last).
   * `data`: raw resources, bundle entries ({ resource }) or converted rows;
   * an `{ error }` object is passed through. `conditions`: the patient's
   * Conditions (raw or rows), used to name linked reasons; optional.
   * Same-day duplicates (same name, date, status and body site) become one row
   * with a count. Cached per input, so the same input gives the same array.
   */
  static build(data, conditions) {
    if (!data) return [];
    if (!Array.isArray(data)) return data?.error ? data : [];
    const cached = buildCache.get(data);
    if (cached && cached.conditions === conditions) return cached.rows;

    const conditionsById = new Map(
      (Array.isArray(conditions) ? conditions : [])
        .map((item) => [(item?.resource ?? item)?.id, conditionText(item)])
        .filter(([id, text]) => id && text),
    );

    const converted = [];
    for (const item of data) {
      if (!item) continue;
      const resource = item.resource ?? item;
      if (resource.resourceType === "Procedure") {
        const row = Procedure.toObj(resource, conditionsById);
        if (row) converted.push(row);
      } else if (!resource.resourceType) {
        converted.push(item); // already a row
      }
    }

    const byKey = new Map();
    const rows = [];
    for (const row of converted) {
      const key = row.performedDate
        ? [normalizeStr(row.name), row.performedDate, row.status, normalizeStr(row.bodySiteText)].join("|")
        : null;
      const existing = key ? byKey.get(key) : null;
      if (existing) {
        existing.count += 1;
        continue;
      }
      const copy = { ...row };
      if (key) byKey.set(key, copy);
      rows.push(copy);
    }
    // orderTime descending: planned / in progress first, then newest first;
    // undated last (two undated rows keep their order).
    rows.sort((a, b) => {
      if (a.orderTime == null || b.orderTime == null) return (a.orderTime == null) - (b.orderTime == null);
      return b.orderTime - a.orderTime;
    });

    buildCache.set(data, { conditions, rows });
    return rows;
  }

  /**
   * Splits rows into surgical history, other procedures and routine ones,
   * keeping the newest-first order. Worked out once per row set, when first grouped.
   */
  static group(rows) {
    const list = Array.isArray(rows) ? rows : [];
    if (groupCache.has(list)) return groupCache.get(list);
    const groups = {
      surgical: list.filter((r) => r.groupKey === "surgical"),
      clinical: list.filter((r) => r.groupKey === "clinical"),
      routine: list.filter((r) => r.groupKey === "routine"),
    };
    groupCache.set(list, groups);
    return groups;
  }

  /**
   * One row per procedure: records with the same name and body site become the latest
   * one, with the rest in `earlier` (newest first). Unnamed and flagged records (see
   * hasFlag) keep their own row. `rows` must be in newest-first order.
   */
  static mergeRepeats(rows) {
    const byKey = new Map();
    const merged = [];
    for (const row of rows) {
      const key =
        row.name && !hasFlag(row)
          ? [row.groupKey, normalizeStr(row.name), normalizeStr(row.bodySiteText)].join("|")
          : null;
      const latest = key ? byKey.get(key) : null;
      if (latest) {
        latest.earlier.push(row);
        continue;
      }
      const copy = { ...row, earlier: [] };
      if (key) byKey.set(key, copy);
      merged.push(copy);
    }
    return merged;
  }

  /**
   * What the compact Summary list shows: up to `count` surgical and other procedures
   * in total, repeats merged. When there are too many, planned / in progress ones are
   * kept first, then those with an implant, then surgical ones, then the newest.
   *   more    – procedures left out
   *   routine – routine records, which are only counted
   */
  static forSummary(rows, count = SUMMARY_ITEM_COUNT) {
    const groups = Procedure.group(rows);
    const all = [...Procedure.mergeRepeats(groups.surgical), ...Procedure.mergeRepeats(groups.clinical)];
    const priority = (r) => (r.pendingLabel ? 0 : r.implants?.length ? 1 : r.groupKey === "surgical" ? 2 : 3);
    const kept = new Set([...all].sort((a, b) => priority(a) - priority(b)).slice(0, count));
    const shown = all.filter((r) => kept.has(r));
    return {
      surgical: shown.filter((r) => r.groupKey === "surgical"),
      clinical: shown.filter((r) => r.groupKey === "clinical"),
      more: all.length - shown.length,
      routine: groups.routine.length,
    };
  }
}

// Plain-text version of the Procedure cell, for the print table (no JSX, so the
// sections config can import it without pulling MUI into the main bundle).
export const procedurePrintText = (row) =>
  [
    `${row.name ?? "Unnamed procedure"}${row.count > 1 ? ` ×${row.count}` : ""}`,
    row.isNotDone ? `not done${row.statusReason ? `: ${row.statusReason}` : ""}` : null,
    row.isStopped ? "stopped" : null,
    row.pendingLabel?.toLowerCase(),
    ...(row.implants ?? []).map((name) => `implant: ${name}`),
    row.complications?.length ? `complication: ${row.complications.join(", ")}` : null,
    row.outcomeFlag ? `outcome: ${row.outcomeFlag}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

const buildCache = new WeakMap();
const groupCache = new WeakMap();

export default Procedure;
