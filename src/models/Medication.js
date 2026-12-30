import { coalesce, getCorrectedISODate, toMaybeDate } from "@util";
import { MedicationResultsBuilder } from "./resultBuilders/FhirResultBuilder";

import { codeableConceptText, conceptText } from "@/util/fhirUtil";
import { getDosagesText } from "@/util/resources/medicationDosage";

// Display order of statuses: active first. Covers MedicationRequest and
// MedicationStatement (R4/R5) statuses; anything else, or no status, goes last.
// entered-in-error records are dropped in getGoodData.
export const MEDICATION_STATUS_ORDER = [
  "active",
  "on-hold",
  "intended", // MedicationStatement (R4): planned
  "draft", // MedicationRequest: not yet signed
  "completed",
  "recorded", // MedicationStatement (R5)
  "stopped",
  "cancelled",
  "not-taken", // MedicationStatement (R4)
  "unknown",
];
const statusRank = (status) => {
  const index = MEDICATION_STATUS_ORDER.indexOf(String(status ?? "").toLowerCase());
  return index === -1 ? MEDICATION_STATUS_ORDER.length : index;
};

// Statuses that mean the medication is no longer taken. Any other status, or none,
// counts as current, so a medication is never hidden just because its status is missing.
const PAST_STATUSES = new Set(["completed", "stopped", "cancelled", "not-taken"]);

// Default table order, ascending: status rank first, then newest first within a
// status; undated rows last within their status. One number so the table can sort
// by it directly (timestamps are below 1e14 ms, so they never cross into the next rank).
const RANK_SPAN = 1e14;
const toStatusOrder = (status, date) => {
  const time = date instanceof Date ? date.getTime() : Date.parse(date ?? "");
  return statusRank(status) * RANK_SPAN + (Number.isFinite(time) ? RANK_SPAN / 2 - time : RANK_SPAN / 2);
};

const medicationName = (r) => {
  const concept = r.medicationCodeableConcept ?? r.medication?.concept;
  if (concept) return codeableConceptText(concept);
  const ref = r.medicationReference ?? r.medication?.reference;
  return ref?.display ?? null; // a referenced Medication without a display is still dropped; resolve it if you need those
};

// Why it was prescribed or taken: R4 reasonCode / reasonReference, R5 reason.
// A linked reason is shown by its display text.
const reasonText = (r) => {
  const reasons = [
    ...(r.reasonCode ?? []).map(conceptText),
    ...(r.reasonReference ?? []).map((ref) => ref?.display),
    ...(r.reason ?? []).map((item) => conceptText(item?.concept) ?? item?.reference?.display),
  ];
  return [...new Set(reasons.filter(Boolean))].join("; ") || null;
};

class Medication {
  constructor(dataObj) {
    this.data = Object.assign({}, dataObj);
  }
  get id() {
    return this.data.id;
  }
  get displayText() {
    return medicationName(this.data);
  }
  get status() {
    return this.data.status;
  }
  get dateText() {
    return getCorrectedISODate(
      this.data.authoredOn ?? this.data.dateAsserted ?? this.data.effectiveDateTime ?? this.data.effectivePeriod?.start,
    );
  }
  static toObj(C) {
    const oDateRaw = coalesce(C.authoredOn, C.dateAsserted, C.effectiveDateTime, C.effectivePeriod?.start);
    const date = toMaybeDate(oDateRaw) ?? oDateRaw ?? null;
    return {
      id: C.id ?? null,
      type: C.resourceType ?? null, // "MedicationRequest" | "MedicationStatement"
      sourceLabel: C.resourceType === "MedicationRequest" ? "ordered" : "reported",
      status: C.status ?? null,
      // Listed in the compact Summary list; the others are only counted there.
      isCurrent: !PAST_STATUSES.has(String(C.status ?? "").toLowerCase()),
      displayText: medicationName(C),
      dosage: getDosagesText(C.dosageInstruction ?? C.dosage),
      reasonText: reasonText(C),
      requester: C.requester?.display ?? null, // MedicationRequest only
      dateText: getCorrectedISODate(oDateRaw) ?? null,
      date,
      statusRank: statusRank(C.status), // for sorting the Status column
      statusOrder: toStatusOrder(C.status, date), // default order: active first, then newest
    };
  }
  static build(bundle) {
    return new MedicationResultsBuilder().build(bundle);
  }
  // Drops rows without a medication name, and records entered in error.
  static getGoodData(data) {
    return data.filter((item) => !!item.displayText && String(item.status).toLowerCase() !== "entered-in-error");
  }

  // Sort comparator: active first, then newest first within a status.
  static compareByStatusThenDate(a, b) {
    return (a.statusOrder ?? Infinity) - (b.statusOrder ?? Infinity);
  }
}
export default Medication;
