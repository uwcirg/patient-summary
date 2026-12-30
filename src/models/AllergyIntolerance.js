import { capitalizeFirstLetterSafe, coalesce, getCorrectedISODate, normalizeStr, toMaybeDate } from "@util";
import { conceptCode, conceptLoincCodes, conceptText, getResourcesByResourceType } from "@/util/fhirUtil";

// Records marked as mistakes are left out entirely.
const EXCLUDED_VERIFICATION = new Set(["entered-in-error"]);
// "presumed" is the R5 name for an unverified record; treated like "unconfirmed".
const UNCONFIRMED_VERIFICATION = new Set(["unconfirmed", "presumed"]);

// Ranks used for the default "most dangerous first" order. Lower = shown first.
const SEVERITY_RANK = { severe: 0, moderate: 1, mild: 2 };
const CRITICALITY_RANK = { high: 0, "unable-to-assess": 1, low: 2 };
const CATEGORY_RANK = { medication: 0, biologic: 1, food: 2, environment: 3 };
const NO_RANK = 9;

// "No known allergy" statements, by SNOMED code and by common wording.
// The value is the scope of the statement.
const NO_KNOWN_CODES = {
  716186003: "all", // No known allergy
  409137002: "medication", // No known drug allergy
  429625007: "food", // No known food allergy
  428607008: "environment", // No known environmental allergy
};
const NO_KNOWN_TEXT = [
  [/^(nka|no known allerg(y|ies))$/, "all"],
  [/^(nkda|no known (drug|medication) allerg(y|ies))$/, "medication"],
  [/^no known food allerg(y|ies)$/, "food"],
  [/^no known environmental allerg(y|ies)$/, "environment"],
];
export const NO_KNOWN_LABELS = {
  all: "No known allergies",
  medication: "No known drug allergies",
  food: "No known food allergies",
  environment: "No known environmental allergies",
};

const unique = (list) => [...new Set(list.filter(Boolean))];

// Status fields are CodeableConcepts. The code ("active", "entered-in-error") is
// used for logic; the display text ("Active") for showing.
const statusCodeOf = (concept) => {
  const code = conceptCode(concept);
  return code ? String(code).toLowerCase() : null;
};
const statusTextOf = (concept) => {
  const text = conceptText(concept); // falls back to the code when there's no display
  if (!text) return null;
  return text === conceptCode(concept) ? capitalizeFirstLetterSafe(text) : text;
};

const toDay = (raw) => (raw ? (getCorrectedISODate(raw) ?? null) : null);

// onsetAge / onsetRange as text, e.g. "Age 4 years", "Age 20–25 years".
const ageText = (q) => (q?.value != null ? `${q.value}${q.unit ? ` ${q.unit}` : ""}` : null);
const getOnsetText = (A) => {
  if (A.onsetString) return A.onsetString;
  if (ageText(A.onsetAge)) return `Age ${ageText(A.onsetAge)}`;
  const low = A.onsetRange?.low;
  const high = A.onsetRange?.high;
  if (low?.value != null && high?.value != null) {
    const sameUnit = (low.unit ?? "") === (high.unit ?? "");
    return `Age ${sameUnit ? `${low.value}–${ageText(high)}` : `${ageText(low)} – ${ageText(high)}`}`;
  }
  if (low?.value != null) return `Age ${ageText(low)} or older`;
  if (high?.value != null) return `Age ${ageText(high)} or younger`;
  return null;
};

const getReactionSummary = (reactions = []) => {
  const list = Array.isArray(reactions) ? reactions : [];
  const manifestations = unique(list.flatMap((r) => (r?.manifestation ?? []).map((m) => conceptText(m))));
  const severity =
    list
      .map((r) => r?.severity)
      .filter((s) => s in SEVERITY_RANK)
      .sort((a, b) => SEVERITY_RANK[a] - SEVERITY_RANK[b])[0] ?? null;
  const text = manifestations.join(", ");
  return {
    manifestations,
    severity,
    reactionText: text ? (severity ? `${text} (${severity})` : text) : severity,
  };
};

const getNoKnownScope = (codes, substance) => {
  const fromCode = codes.map((c) => NO_KNOWN_CODES[c]).find(Boolean);
  if (fromCode) return fromCode;
  const text = normalizeStr(substance);
  return NO_KNOWN_TEXT.find(([re]) => re.test(text))?.[1] ?? null;
};

class AllergyIntolerance {
  /**
   * Converts one FHIR R4 AllergyIntolerance into a row.
   * Returns null for records whose verification status is entered-in-error.
   */
  static toObj(A) {
    if (!A) return null;
    const verificationCode = statusCodeOf(A.verificationStatus);
    if (verificationCode && EXCLUDED_VERIFICATION.has(verificationCode)) return null;

    // `code` is the allergen; some sources only name it on the reaction.
    const substance =
      conceptText(A.code) ?? unique((A.reaction ?? []).map((r) => conceptText(r?.substance)))[0] ?? null;
    const codes = (A.code?.coding ?? []).map((c) => c?.code).filter(Boolean); // SNOMED, RxNorm etc.

    const categoryKeys = (Array.isArray(A.category) ? A.category : []).map((c) => String(c).toLowerCase());
    const category = categoryKeys.length ? categoryKeys.map((c) => capitalizeFirstLetterSafe(c)).join(", ") : null;
    const typeLabel = A.type ? capitalizeFirstLetterSafe(A.type) : null; // Allergy | Intolerance

    const clinicalStatusCode = statusCodeOf(A.clinicalStatus);
    const isRefuted = verificationCode === "refuted";
    // A record with no clinical status is shown as current rather than hidden.
    const isActive = !isRefuted && (!clinicalStatusCode || clinicalStatusCode === "active");

    const dateRaw = coalesce(A.recordedDate, A.onsetDateTime, A.onsetPeriod?.start);
    const { manifestations, severity, reactionText } = getReactionSummary(A.reaction);
    const criticality = A.criticality ?? null; // low | high | unable-to-assess

    const severityRank = SEVERITY_RANK[severity] ?? NO_RANK;
    const criticalityRank = CRITICALITY_RANK[criticality] ?? NO_RANK;
    const categoryRank = Math.min(NO_RANK, ...categoryKeys.map((c) => CATEGORY_RANK[c] ?? NO_RANK));

    return {
      id: A.id ?? null,
      substance,
      codes,
      loincCodes: conceptLoincCodes(A.code),
      type: A.type ?? null,
      typeLabel,
      category,
      categoryKeys,
      clinicalStatus: statusTextOf(A.clinicalStatus),
      clinicalStatusCode,
      verificationStatus: statusTextOf(A.verificationStatus),
      verificationStatusCode: verificationCode,
      isActive,
      isRefuted,
      isUnconfirmed: UNCONFIRMED_VERIFICATION.has(verificationCode),
      // Status column of the inactive group: "Refuted" wins over the clinical status.
      statusText: isRefuted ? "Refuted" : statusTextOf(A.clinicalStatus),
      noKnownScope: getNoKnownScope(codes, substance), // all | medication | food | environment | null
      criticality,
      criticalityRank,
      manifestations,
      severity, // highest reaction severity: mild | moderate | severe
      severityRank,
      reactionText,
      onsetDate: toDay(coalesce(A.onsetDateTime, A.onsetPeriod?.start)),
      onsetText: getOnsetText(A), // onsetString, onsetAge or onsetRange
      lastOccurrence: toDay(A.lastOccurrence),
      // dateText is the recorded date, or the onset date when nothing was recorded.
      dateText: toDay(dateRaw),
      date: toMaybeDate(dateRaw) ?? dateRaw ?? null,
      note: unique((A.note ?? []).map((n) => n?.text)).join(" ") || null,
      // Default order, lowest first: current before inactive, then criticality,
      // then reaction severity, then category (medication first). Equal ranks
      // keep the newest-first order from build().
      riskRank: (isActive ? 0 : 1000) + criticalityRank * 100 + severityRank * 10 + categoryRank,
    };
  }

  /**
   * Rows for the Allergies section, sorted by riskRank then newest first.
   * Accepts raw resources, bundle entries ({ resource }) or rows that were already
   * converted, and passes an `{ error }` object through so the view can show it.
   * Cached per input array, so the same input gives the same output array between
   * renders and nothing downstream re-sorts on every render.
   */
  static build(data) {
    if (!data) return [];
    if (!Array.isArray(data)) return data?.error ? data : [];
    if (buildCache.has(data)) return buildCache.get(data);

    const resources = getResourcesByResourceType(data, "AllergyIntolerance") ?? [];
    const alreadyRows = data.filter((item) => item && !item.resource && !item.resourceType);
    const time = (row) => (row.date instanceof Date ? row.date.getTime() : (Date.parse(row.date ?? "") || 0));
    const rows = [...resources.map((A) => AllergyIntolerance.toObj(A)).filter(Boolean), ...alreadyRows].sort(
      (a, b) => (a.riskRank ?? 0) - (b.riskRank ?? 0) || time(b) - time(a),
    );

    buildCache.set(data, rows);
    return rows;
  }

  /**
   * Splits rows into what a clinician reads first:
   *   statements – current "no known allergy" records (newest per scope), each with
   *                `conflicts: true` when a current allergy in that scope is listed
   *   active     – current allergies and intolerances
   *   inactive   – inactive, resolved and refuted records
   */
  static group(rows) {
    const list = Array.isArray(rows) ? rows : [];
    if (groupCache.has(list)) return groupCache.get(list);

    const active = list.filter((r) => r.isActive && !r.noKnownScope);
    const inactive = list.filter((r) => !r.isActive);
    const byScope = new Map();
    for (const row of list.filter((r) => r.isActive && r.noKnownScope)) {
      const current = byScope.get(row.noKnownScope);
      if (!current || (row.dateText ?? "") > (current.dateText ?? "")) byScope.set(row.noKnownScope, row);
    }
    const statements = [...byScope.values()].map((row) => ({
      ...row,
      label: NO_KNOWN_LABELS[row.noKnownScope],
      conflicts: active.some((a) => row.noKnownScope === "all" || a.categoryKeys?.includes(row.noKnownScope)),
    }));

    const groups = { statements, active, inactive };
    groupCache.set(list, groups);
    return groups;
  }
}

const buildCache = new WeakMap();
const groupCache = new WeakMap();

export default AllergyIntolerance;
