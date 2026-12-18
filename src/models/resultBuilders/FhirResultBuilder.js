import { coalesce, isEmptyArray, toMaybeDate, toMillis } from "@util";
import Condition from "@models/Condition";
import Medication from "@models/Medication";
import Observation from "@models/Observation";
import QuestionnaireScoringBuilder from "./QuestionnaireScoringBuilder";
import { getResourcesByResourceType } from "@/util/fhirUtil";

export class FhirResultBuilder {
  constructor(patientBundle) {
    this.patientBundle = patientBundle;
  }

  // ---------- sorting helpers ----------
  sortRowsByDateDesc(rows) {
    if (isEmptyArray(rows)) return rows;
    return rows.sort((a, b) => {
      const ta = a.date instanceof Date ? a.date.getTime() : toMillis(a.date);
      const tb = b.date instanceof Date ? b.date.getTime() : toMillis(b.date);
      return tb - ta;
    });
  }

  /**
   * Sort newest-first by authoredDate/lastUpdated
   */
  sortByNewestAuthoredOrUpdated(rows) {
    if (isEmptyArray(rows)) return [];
    return rows
      .map((row) => ({
        ...row,
        _sortDate:
          toMaybeDate(coalesce(row.authoredDate, row.lastUpdated)) ??
          coalesce(row.authoredDate, row.lastUpdated, row.date) ??
          0,
      }))
      .sort((a, b) => {
        const ta = a._sortDate instanceof Date ? a._sortDate.getTime() : Number(new Date(a._sortDate)) || 0;
        const tb = b._sortDate instanceof Date ? b._sortDate.getTime() : Number(new Date(b._sortDate)) || 0;
        return tb - ta;
      })
      .map(({ _sortDate, ...rest }) => rest);
  }

  build(resourceType, patientBundle, params) {
    const bundle = patientBundle ? patientBundle : this.patientBundle;
    const type = String(resourceType).toLowerCase()
    switch (type) {
      case "medicationrequest":
      case "medicationstatement":
        return new MedicationResultsBuilder(bundle).build(getResourcesByResourceType(bundle, type));
      case "condition":
        return new ConditionResultsBuilder().build(getResourcesByResourceType(bundle, "condition"));
      case "observation":
        return new ObservationResultsBuilder().build(getResourcesByResourceType(bundle, "observation"));
      case "questionnaireresponse":
        return new QuestionnaireScoringBuilder(params?.config, bundle).summariesByQuestionnaireFromBundle(
          null,
          params?.options,
        );
      default:
        return bundle;
    }
  }
}

export class ConditionResultsBuilder extends FhirResultBuilder {
  constructor(patientBundle) {
    super(patientBundle);
  }
  formattData(data) {
    if (isEmptyArray(data)) return [];
    const rows = data.map((O) => Condition.toObj(O)); // convert
    const goodRows = Condition.getGoodData(rows);
    return this.sortRowsByDateDesc([...goodRows]);
  }
  build(patientBundle) {
    const conditions = getResourcesByResourceType(patientBundle ?? this.patientBundle, "condition");
    return this.formattData(conditions || []);
  }
}

export class MedicationResultsBuilder extends FhirResultBuilder {
  constructor(patientBundle) {
    super(patientBundle);
  }
  formatData(data) {
    if (isEmptyArray(data)) return [];
    const rows = data.map((O) => Medication.toObj(O)); // convert
    const goodRows = Medication.getGoodData(rows);
    return this.sortRowsByDateDesc([...goodRows]);
  }
  build(patientBundle, type = "medicationrequest") {
    const medications = getResourcesByResourceType(patientBundle ?? this.patientBundle, type);
    return this.formatData(medications);
  }
}

export class ObservationResultsBuilder extends FhirResultBuilder {
  constructor(patientBundle) {
    super(patientBundle);
  }

  formatData(observations) {
    if (isEmptyArray(observations)) return [];
    const rows = observations.map((O) => Observation.toObj(O)); // convert
    const goodRows = Observation.getGoodData(rows);
    return this.sortRowsByDateDesc([...goodRows]); // sort a copy, newest first
  }
  build(patientBundle) {
    const bundle = patientBundle ?? this.patientBundle;
    return this.formatData(getResourcesByResourceType(bundle, "Observation") ?? []);
  }
}

export default FhirResultBuilder;
