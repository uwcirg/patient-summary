import { coalesce, getCorrectedISODate, toMaybeDate } from "@util";
import { ConditionResultsBuilder } from "./resultBuilders/FhirResultBuilder";

import { conceptCode, conceptText } from "@/util/fhirUtil";

export const CLINICAL_STATUS = ["active", "recurrence", "relapse", "remission", "inactive", "resolved"];
// clinicalStatus is a CodeableConcept, not a string: rank by its code ("active"),
// falling back to its text. Passing the object itself gave "[object Object]",
// so every condition got the same rank and only the date decided the order.
const statusKey = (clinicalStatus) =>
  String(conceptCode(clinicalStatus) ?? conceptText(clinicalStatus) ?? "").toLowerCase();
const statusRank = (clinicalStatus) => {
  const index = CLINICAL_STATUS.indexOf(statusKey(clinicalStatus));
  return index === -1 ? CLINICAL_STATUS.length : index;
};
// Clinical statuses that mean the condition is over. Any other status, or none, counts
// as current, so a condition is never hidden just because its status is missing.
const PAST_STATUSES = new Set(["remission", "inactive", "resolved"]);
// Clinical statuses that show the abatement date, and what it is called for each.
const ABATEMENT_LABELS = { resolved: "Resolved", remission: "In remission since", inactive: "Ended" };
// Default table order, ascending: status rank first, then newest first within a
// status; undated rows last within their status. One number so the table can sort
// by it directly (timestamps are below 1e14 ms, so they never cross into the next rank).
const RANK_SPAN = 1e14;
const toStatusOrder = (clinicalStatus, date) => {
  const time = date instanceof Date ? date.getTime() : Date.parse(date ?? "");
  return statusRank(clinicalStatus) * RANK_SPAN + (Number.isFinite(time) ? RANK_SPAN / 2 - time : RANK_SPAN / 2);
};

class Condition {
  constructor(dataObj) {
    this.data = Object.assign({}, dataObj);
  }
  get id() {
    return this.data.id;
  }
  get displayText() {
    return this.data.condition;
  }
  get status() {
    return this.data.status;
  }
  get onsetDateTimeDisplayText() {
    return this.data.onsetDateTime ? getCorrectedISODate(this.data.onsetDateTime) : "";
  }
  get recordedDateTimeDisplayText() {
    return this.data.recordedDate ? getCorrectedISODate(this.data.recordedDate) : "";
  }
  static toObj(C) {
    // Onset only (start of a period before its end), for the "Onset:" caption.
    const onsetRaw = coalesce(C.onsetDateTime, C.onsetPeriod?.start, C.onsetPeriod?.end);
    // Sort date: the recorded date shown in the Date column, else the onset, so the
    // order within a status matches what the table shows.
    const sortRaw = coalesce(C.recordedDate, onsetRaw);
    const dateForSort = toMaybeDate(sortRaw);
    const date = dateForSort ?? sortRaw ?? null;
    return {
      id: C.id ?? null,
      condition: conceptText(C.code),
      status: conceptText(C.verificationStatus),
      clinicalStatus: conceptText(C.clinicalStatus) ?? null,
      clinicalStatusCode: statusKey(C.clinicalStatus) || null,
      // Listed in the compact Summary list; the others are only counted there.
      isCurrent: !PAST_STATUSES.has(statusKey(C.clinicalStatus)) && statusKey(C.verificationStatus) !== "refuted",
      recordedDate: getCorrectedISODate(C.recordedDate) ?? null,
      verificationStatusCode: conceptCode(C.verificationStatus) ?? null,
      onsetDateTime: getCorrectedISODate(onsetRaw) ?? null,
      // When the condition ended or went into remission; shown only with an abatementLabel.
      abatementDateTime: getCorrectedISODate(coalesce(C.abatementDateTime, C.abatementPeriod?.end)) ?? null,
      abatementLabel: ABATEMENT_LABELS[statusKey(C.clinicalStatus)] ?? null,
      date,
      statusRank: statusRank(C.clinicalStatus), // for sorting the Status column
      statusOrder: toStatusOrder(C.clinicalStatus, date), // default order: active first, then newest
    };
  }
  static build(bundle) {
    return new ConditionResultsBuilder().build(bundle);
  }
  // Drops rows without a condition name, and records entered in error.
  static getGoodData(data) {
    return data.filter(
      (item) => !!item.condition && String(item.verificationStatusCode ?? "").toLowerCase() !== "entered-in-error",
    );
  }
  // Sort comparator: active first, then newest first within a status.
  static compareByStatusThenDate(a, b) {
    return (a.statusOrder ?? Infinity) - (b.statusOrder ?? Infinity);
  }
}
export default Condition;
