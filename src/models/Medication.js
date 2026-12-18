import { coalesce, getCorrectedISODate, toMaybeDate } from "@util";
import { MedicationResultsBuilder } from "./resultBuilders/FhirResultBuilder";

import { codeableConceptText } from "@/util/fhirUtil";

const medicationName = (r) => {
  const concept = r.medicationCodeableConcept ?? r.medication?.concept;
  if (concept) return codeableConceptText(concept);
  const ref = r.medicationReference ?? r.medication?.reference;
  return ref?.display ?? null; // a referenced Medication without a display is still dropped; resolve it if you need those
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
    return {
      id: C.id ?? null,
      type: C.resourceType ?? null, // "MedicationRequest" | "MedicationStatement"
      sourceLabel: C.resourceType === "MedicationRequest" ? "ordered" : "reported",
      status: C.status ?? null,
      displayText: medicationName(C),
      dosage: C.dosageInstruction?.[0]?.text ?? C.dosage?.[0]?.text ?? null,
      dateText: getCorrectedISODate(oDateRaw) ?? null,
      date: toMaybeDate(oDateRaw) ?? oDateRaw ?? null,
    };
  }
  static build(bundle) {
    return new MedicationResultsBuilder().build(bundle);
  }
  static getGoodData(data) {
    return data.filter((item) => !!item.displayText);
  }
}
export default Medication;
