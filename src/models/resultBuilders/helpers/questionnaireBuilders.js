import {
  conceptText,
  getDefaultQuestionItemText,
  getResourcesByResourceType,
  makeQuestionItem,
} from "@util/fhirUtil";
import { generateUUID, isEmptyArray } from "@util";
import { getScoringLinkIdFromConfig } from "./scoring";
import { DEFAULT_ANSWER_OPTIONS } from "@/consts";
import { findMatchingQuestionLinkIdFromCode } from "@/config/questionnaire_config";

/* ---------------------------------------------
 * Questionnaire / QuestionnaireResponse construction and lookup
 * --------------------------------------------- */

/* --------------------------- build questionnaire based on config/params --------------------------- */
export function buildQuestionnaire(resources = [], config = {}) {
  const qLinkIdList = config.questionLinkIds || [];

  const items = qLinkIdList.map((lid, idx) => {
    const opts = config.answerOptionsByLinkId?.[lid] ?? DEFAULT_ANSWER_OPTIONS;
    const match = resources.find((o) => findMatchingQuestionLinkIdFromCode(o, [lid], { linkIdMatchMode: "strict" }));
    const defaultQText = getDefaultQuestionItemText(lid, idx);
    const text = match ? conceptText(match) : (config.itemTextByLinkId?.[lid] ?? defaultQText);
    return makeQuestionItem(lid, text, opts);
  });

  // optional total score item (readOnly)
  const scoringQuestionId = getScoringLinkIdFromConfig(config);
  if (scoringQuestionId) {
    items.push({
      linkId: scoringQuestionId,
      type: "decimal",
      text: "Total score",
      readOnly: true,
      code: [{ system: "http://loinc.org", code: scoringQuestionId, display: "Total score" }],
    });
  }

  // One id for both fields, so a generated id doesn't leave "Questionnaire/undefined".
  const questionnaireId = config.questionnaireId ?? generateUUID();

  return {
    resourceType: "Questionnaire",
    id: questionnaireId,
    url: config.questionnaireUrl,
    questionnaire: `Questionnaire/${questionnaireId}`,
    name: (config.questionnaireName || "").toUpperCase(),
    title: config.title ?? config.questionnaireName ?? "Questionnaire",
    status: "active",
    date: new Date().toISOString().slice(0, 10),
    item: items,
  };
}

export function getQuestionnaireResponseSkeleton(questionnaireID = "dummy101") {
  return {
    id: generateUUID(),
    resourceType: "QuestionnaireResponse",
    status: "completed",
    questionnaire: `Questionnaire/${questionnaireID}`,
  };
}

export function getQuestionnaireFromDerivedHostIds(hostIds, qResources = []) {
  if (!hostIds) return null;
  const matchedResources = getResourcesByResourceType(qResources, "questionnaire");
  if (isEmptyArray(matchedResources)) return null;
  if (Array.isArray(hostIds)) {
    if (isEmptyArray(hostIds)) return null;
    return matchedResources.find((q) => hostIds.some((id) => id === q?.id)) ?? null;
  }
  return matchedResources.find((q) => hostIds.includes(q?.id));
}
