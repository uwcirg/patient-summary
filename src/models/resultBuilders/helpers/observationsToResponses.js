
import {
  conceptText,
  getDefaultQuestionItemText,
  getValidObservationsForQRs,
  normalizeLinkId,
} from "@util/fhirUtil";
import { generateUUID, isEmptyArray, isNil, isNumber, isPlainObject, trimToMinutes } from "@util";
import { getScoringLinkIdFromConfig } from "./scoring";
import { getQuestionnaireResponseSkeleton } from "./questionnaireBuilders";
import { findMatchingQuestionLinkIdFromCode } from "@/config/questionnaire_config";


/* -------------------- Observations to QuestionnaireResponse -------------------- */

/**
 * Maps FHIR Observation value types to QuestionnaireResponse answer formats
 *
 * @param {Object} obs - FHIR Observation resource
 * @returns {Object|null} Answer object with appropriate value[x] field, or null if no recognized value
 */
export function defaultAnswerMapperFromObservation(obs) {
  if (!obs) return null;

  // Quantity → valueQuantity
  if (obs.valueQuantity) {
    const { value, unit, system, code, comparator } = obs.valueQuantity;
    const q = {};
    if (value !== undefined && value !== null) q.value = value;
    if (unit !== undefined) q.unit = unit;
    if (system !== undefined) q.system = system;
    if (code !== undefined) q.code = code;
    if (comparator !== undefined) q.comparator = comparator;
    return { valueQuantity: q };
  }

  // Integer / Decimal / Boolean
  if (isNumber(obs.valueInteger)) return { valueInteger: obs.valueInteger };
  if (typeof obs.valueDecimal === "number" && Number.isFinite(obs.valueDecimal))
    return { valueDecimal: obs.valueDecimal };
  if (typeof obs.valueBoolean === "boolean") return { valueBoolean: obs.valueBoolean };

  // Date/DateTime/Time
  if (obs.valueDateTime) return { valueDateTime: obs.valueDateTime };
  if (obs.valueDate) return { valueDate: obs.valueDate };
  if (obs.valueTime) return { valueTime: obs.valueTime };

  // CodeableConcept → valueCoding (pick first coding)
  if (!isEmptyArray(obs.valueCodeableConcept?.coding)) {
    const { system, code, display } = obs.valueCodeableConcept.coding[0];
    const coding = {};
    if (system !== undefined) coding.system = system;
    if (code !== undefined) coding.code = code;
    if (display !== undefined) coding.display = display;
    return { valueCoding: coding };
  }

  // String
  if (typeof obs.valueString === "string") return { valueString: obs.valueString };

  // Unrecognized value type
  if (obs.id) {
    console.warn(`defaultAnswerMapperFromObservation: Unrecognized value type for observation ${obs.id}`, obs);
  }

  return null;
}

/**
 * Generates a unique grouping key for observations
 * Falls back to UUID instead of "unknown" to prevent incorrect grouping
 *
 * @param {Object} observation - FHIR Observation resource
 * @returns {string} Unique grouping key
 */
function getObservationGroupingKey(observation) {
  return (
    // Prevent grouping unrelated observations
    observation.effectiveDateTime ||
    observation.issued ||
    observation.encounter?.reference ||
    `${conceptText(observation.code) ?? generateUUID()}`
  );
}

/**
 * Converts a group of FHIR Observations to a single QuestionnaireResponse
 *
 * @param {Array<Object>} group - Array of related Observation resources
 * @param {Object} config - Configuration object
 * @param {Function} [config.getSubject] - Custom function to extract subject
 * @param {Function} [config.getAuthored] - Custom function to extract authored date
 * @param {Function} [config.getLinkId] - Custom function to determine linkId
 * @param {Array<string>} [config.questionLinkIds] - Expected question link IDs
 * @param {string} [config.questionnaireId] - Questionnaire ID reference
 * @returns {Object|null} FHIR QuestionnaireResponse or null if group is empty
 */
export function observationsToQuestionnaireResponse(group, config = {}) {
  if (isEmptyArray(group)) return null;

  const subject = config.getSubject?.(group) || group[0]?.subject || undefined;
  const extension = group[0].extension;
  const identifier = group[0].identifier;
  const authored =
    config.getAuthored?.(group) ||
    trimToMinutes(group[0]?.effectiveDateTime) ||
    trimToMinutes(group[0]?.issued) ||
    new Date().toISOString();

  const qLinkIdList = config?.questionLinkIds?.map((id) => normalizeLinkId(id));

  // Map answers
  const answersByLinkId = new Map();
  const textByLinkId = new Map();

  for (const obs of group) {
    let lid = normalizeLinkId(
      config.getLinkId
        ? config.getLinkId(obs, config)
        : (findMatchingQuestionLinkIdFromCode(obs, qLinkIdList, config) ?? obs.id),
    );
    if (!lid) continue;

    const ans = defaultAnswerMapperFromObservation(obs);
    if (!isNil(ans) && isPlainObject(ans)) answersByLinkId.set(lid, ans);
    textByLinkId.set(lid, conceptText(obs.code));
  }

  const answerLinkIdList = Array.from(answersByLinkId.keys());

  let qLinkIds = !isEmptyArray(answerLinkIdList) ? answerLinkIdList : qLinkIdList || [];
  const scoringQuestionId = getScoringLinkIdFromConfig(config);

  if (scoringQuestionId && !qLinkIds.find((qid) => normalizeLinkId(qid) === normalizeLinkId(scoringQuestionId))) {
    qLinkIds.push(normalizeLinkId(scoringQuestionId));
  }

  // Deduplicate after normalization
  const items = [...new Set(qLinkIds)].map((lid) => {
    const objAns = answersByLinkId.get(lid);
    const text = textByLinkId.get(lid);
    const item = {
      linkId: lid,
      text: text ? text : getDefaultQuestionItemText(normalizeLinkId(lid)),
    };
    if (!isNil(objAns)) {
      item.answer = Array.isArray(objAns) ? objAns : [objAns];
    }
    return item;
  });

  return {
    ...getQuestionnaireResponseSkeleton(config?.questionnaireId ?? config?.key),
    extension,
    identifier,
    subject,
    authored,
    item: items,
  };
}

function groupObservationsByKey(observations) {
  const byGroup = new Map();
  for (const o of observations || []) {
    const key = getObservationGroupingKey(o);
    const group = byGroup.get(key);
    if (group) {
      group.push(o);
    } else {
      byGroup.set(key, [o]);
    }
  }
  return byGroup;
}

/**
 * Converts multiple FHIR Observations to QuestionnaireResponses
 * Groups observations by effectiveDateTime/issued/encounter
 *
 * @param {Array<Object>} observationResources - Array of Observation resources
 * @param {Object} config - Configuration object
 * @returns {Array<Object>} Array of QuestionnaireResponse resources sorted by authored date
 */
export function observationsToQuestionnaireResponses(observationResources, config = {}) {
  // console.log("Original observation resources:", observationResources);
  if (isEmptyArray(observationResources)) return [];

  const observations = getValidObservationsForQRs(observationResources);
  const observationsToProcess = isEmptyArray(observations) ? observationResources : observations;

  /** Group observations using improved grouping key */
  const groupByKey = groupObservationsByKey(observationsToProcess || []);
  const out = [];

  for (const [, group] of groupByKey.entries()) {
    const qr = observationsToQuestionnaireResponse(group, config);
    if (qr) out.push(qr);
  }

  return out.sort((a, b) => new Date(a.authored ?? 0) - new Date(b.authored ?? 0));
}
