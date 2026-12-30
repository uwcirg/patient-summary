import { coalesce, getCorrectedISODate, isEmptyArray, toMaybeDate } from "@util";
import { ObservationResultsBuilder } from "./resultBuilders/FhirResultBuilder";
import {
  conceptCode,
  conceptLoincCodes,
  conceptText,
  formatValueQuantity,
  getComponentValues,
  getReferenceRangeDisplay,
  getValueBlockFromQuantity,
  getValueDisplayWithRef,
  getValueText,
} from "@/util/fhirUtil";
import { getCategoryKeys } from "@/util/resources/observationGroups";

class Observation {
  constructor(dataObj) {
    this.data = Object.assign({}, dataObj);
  }
  get id() {
    return this.data.id;
  }
  get category() {
    return this.data.category;
  }
  get status() {
    return this.data.status;
  }
  get displayText() {
    return this.data.displayText;
  }
  get loincCodes() {
    return this.data.loincCodes ?? [];
  }
  get dateText() {
    return getCorrectedISODate(this.data.dateText);
  }
  get valueText() {
    if (!isEmptyArray(this.data.componentValues)) {
      return this.data.componentValues
        .map((o) => {
          const displayValue = (o.value ?? "") + " " + (o.unit ?? "");
          return o.text ? o.text + ": " + displayValue : displayValue;
        })
        .join("; ");
    }
    if (this.data.valueText) return this.data.valueText;
    if (this.data.value && this.data.value.value) {
      return [this.data.value.value, this.data.value.unit ?? ""].join(" ");
    }
    return "";
  }

  static toObj(O) {
    const oDateRaw = coalesce(
      O.effectiveDateTime,
      O.effectiveInstant,
      O.effectivePeriod?.end,
      O.effectivePeriod?.start,
      O.issued,
    );
    const dateForSort = toMaybeDate(oDateRaw);
    const categoryFirst = !isEmptyArray(O.category) ? O.category[0] : null;
    const valueBlock = getValueBlockFromQuantity(O);
    const valueText = getValueText(O);
    const referenceRange = O.referenceRange ?? [];
    const referenceRangeSummary = getReferenceRangeDisplay(referenceRange);
    const displayValue = formatValueQuantity(valueBlock, valueText);
    const displayValueWithRef = getValueDisplayWithRef(displayValue, referenceRangeSummary);
    const componentValues = getComponentValues(O.component);

    return {
      id: O.id ?? null,
      category: conceptText(categoryFirst),
      categoryKeys: getCategoryKeys(O.category), // all categories, for groupObservations
      status: O.status ?? null,
      displayText: conceptText(O.code),
      // LOINC codes from O.code.coding, kept so vitals (and anything else) can be
      // identified by code instead of by display text, which varies between sources.
      loincCodes: conceptLoincCodes(O.code),
      componentValues: componentValues,
      value: valueBlock,
      valueText,
      dateText: getCorrectedISODate(oDateRaw) ?? null,
      date: dateForSort ?? oDateRaw ?? null,
      interpretation: conceptText(O.interpretation?.[0]) ?? null,
      interpretationCode: conceptCode(O.interpretation?.[0]) ?? null,
      referenceRange,
      referenceRangeSummary,
      displayValue,
      displayValueWithRef,
      resultText: !isEmptyArray(componentValues)
        ? componentValues.map((c) => `${c.text ?? ""}: ${c.displayValue ?? ""}`).join("; ")
        : displayValueWithRef,
    };
  }

  static build(bundle) {
    return new ObservationResultsBuilder().build(bundle);
  }

  static getGoodData(data) {
    if (isEmptyArray(data)) return [];
    return data.filter((item) => !isEmptyArray(item.componentValues) || !!item.displayValue);
  }
}
export default Observation;
