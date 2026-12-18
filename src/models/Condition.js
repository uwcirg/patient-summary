import { coalesce, getCorrectedISODate, toMaybeDate } from "@util";
import { ConditionResultsBuilder } from "./resultBuilders/FhirResultBuilder";

import { conceptText } from "@/util/fhirUtil";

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
    const oDateRaw = coalesce(C.onsetDateTime, C.onsetPeriod?.end, C.onsetPeriod?.start, C.recordedDate);
    const dateForSort = toMaybeDate(oDateRaw);
    return {
      id: C.id ?? null,
      condition: conceptText(C.code),
      status: conceptText(C.verificationStatus),
      clinicalStatus: conceptText(C.clinicalStatus) ?? null,
      recordedDate: getCorrectedISODate(C.recordedDate) ?? null,
      onsetDateTime: getCorrectedISODate(oDateRaw) ?? null,
      date: dateForSort ?? getCorrectedISODate(oDateRaw) ?? null,
    };
  }
  static build(bundle) {
    return new ConditionResultsBuilder().build(bundle);
  }
  static getGoodData(data) {
    return data.filter((item) => !!item.condition);
  }
}
export default Condition;
