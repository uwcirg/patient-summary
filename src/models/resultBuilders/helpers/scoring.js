import { linkIdEquals, normalizeLinkId } from "@util/fhirUtil";
import { isEmptyArray, isNumber, normalizeStr, removeNullValuesFromObject } from "@util";
import { getMostRecentResponseRow, getPreviousResponseRowWithScore } from "./responseRows";

/* ---------------------------------------------
 * Scoring: scores, severity, meaning, alerts, comparison
 * --------------------------------------------- */

/**
 * Calculates severity level from a numeric score
 *
 * @param {number} score - Numeric score value
 * @param {Object} config - Configuration with severity thresholds
 * @param {number} [config.highSeverityScoreCutoff] - Cutoff for high severity
 * @param {number} [config.mediumSeverityScoreCutoff] - Cutoff for medium severity
 * @param {Array<Object>} [config.severityBands] - Array of severity bands with min/label/meaning
 * @returns {string} Severity level: 'high', 'moderate', or 'low'
 */
export function severityFromScore(score, config = {}) {
  if (!isNumber(score)) return "";
  let severity = "";
  const bands = config?.severityBands;
  if (!isEmptyArray(bands)) {
    for (const band of bands) {
      if (severity) break;
      if (score >= (band.min ?? 0)) severity = band.label;
    }
  }
  if (severity) return severity;

  if (config?.highSeverityScoreCutoff != null && score >= config.highSeverityScoreCutoff) return "high";
  if (config?.mediumSeverityScoreCutoff != null && score >= config.mediumSeverityScoreCutoff) return "moderate";

  return "low";
}

/**
 * Determines meaning text from severity level
 *
 * @param {string} sev - Severity level
 * @param {Object} config - Configuration
 * @param {Function} [config.fallbackMeaningFunc] - Custom meaning function
 * @param {string} [config.meaningQuestionId] - Link ID for meaning question
 * @param {Array<Object>} responses - Response items
 * @param {Object} summaryObject - Summary data object
 * @returns {string|null} Meaning text or null
 */
export function meaningFromSeverity(sev, config = {}, responses = [], summaryObject = {}) {
  if (config?.fallbackMeaningFunc && typeof config.fallbackMeaningFunc === "function") {
    return config.fallbackMeaningFunc(sev, responses, summaryObject);
  }

  const valueFromMeaningQuestionId = config?.meaningQuestionId
    ? (responses || []).find((o) => linkIdEquals(o.linkId, config?.meaningQuestionId, config?.linkIdMatchMode))?.answer
    : null;

  if (valueFromMeaningQuestionId != null) return String(valueFromMeaningQuestionId).replace(/"/g, "");
  const bands = config?.severityBands;
  return bands?.find((b) => b.label === sev)?.meaning ?? null;
}

/**
 * Extracts scoring link ID from configuration
 *
 * @param {Object} config - Configuration object
 * @returns {string|null} Normalized link ID for scoring question
 */
export function getScoringLinkIdFromConfig(config = {}) {
  return normalizeLinkId(config?.scoringQuestionId ? config?.scoringQuestionId : config?.deriveFrom?.linkId);
}

/**
 * Calculates questionnaire score from response items
 *
 * @param {Object} questionnaire - FHIR Questionnaire resource
 * @param {Array<Object>} responseItemsFlat - Flattened response items
 * @param {Object} config - Configuration object
 * @param {Object} ctx - Context with utility methods
 * @returns {Object} Score calculation results with score, questionScores, etc.
 */
export function calculateQuestionnaireScore(questionnaire, responseItemsFlat, config = {}, ctx = {}) {
  const linkIds = config?.questionLinkIds ? config.questionLinkIds.map((id) => normalizeLinkId(id)) : [];
  let scoreLinkIds = !isEmptyArray(linkIds)
    ? linkIds.filter((q) => ctx.isNonScoreLinkId(q, config))
    : !config?.deriveFrom?.linkId
      ? ctx.getAnswerLinkIdsByQuestionnaire(questionnaire, config)
      : [];

  const scoringQuestionId = getScoringLinkIdFromConfig(config);

  if (isEmptyArray(scoreLinkIds) && scoringQuestionId) {
    scoreLinkIds = [scoringQuestionId];
  }

  let scoringQuestionScore = scoringQuestionId
    ? ctx.getScoringByResponseItem(questionnaire, responseItemsFlat, scoringQuestionId, config)
    : null;

  const questionScores = scoreLinkIds.map((id) =>
    ctx.getScoringByResponseItem(questionnaire, responseItemsFlat, id, config),
  );

  const allAnswered = questionScores.length > 0 && questionScores.every((v) => isNumber(v));

  let score = null;

  if (isNumber(scoringQuestionScore)) {
    score = scoringQuestionScore;
  } else if (allAnswered || config?.nullScoreAllowed) {
    // Only sum if all are numbers (already validated by allAnswered)
    score = questionScores.reduce((sum, n) => (n != null ? sum + n : sum), 0);
  } else {
    score = null;
  }

  const subScores = {};
  const subDefs = config?.subScoringQuestions;

  if (!isEmptyArray(subDefs)) {
    for (const def of subDefs) {
      const k = def?.key ?? def?.linkId;
      const linkId = def?.linkId;
      if (!k || !linkId) continue;
      const v = ctx.getScoringByResponseItem(questionnaire, responseItemsFlat, linkId, config);
      subScores[k] = v ?? null;
    }
  }

  return {
    score,
    scoringQuestionScore,
    questionScores,
    scoreLinkIds,
    subScores: removeNullValuesFromObject(subScores),
  };
}

export function normalizeBooleanAnswerResponse(answer) {
  if (typeof answer === "boolean") return answer;
  if (typeof answer === "string") {
    const normalized = normalizeStr(answer);
    return normalized === "yes" || normalized === "true";
  }
  return false;
}

/**
 * Determines if most recent response triggers an alert
 *
 * @param {Object} current - Most recent response row
 * @param {Object} config - Configuration
 * @param {string} [config.alertQuestionId] - Link ID for alert question
 * @param {number} [config.highSeverityScoreCutoff] - Score threshold for alert
 * @returns {boolean} True if alert should be shown
 */
export function getAlertFromMostRecentResponse(current, config = {}) {
  if (!current) return false;
  if (config?.alertQuestionId) {
    const alertQuestionResponse = current?.responses?.find((o) =>
      linkIdEquals(o.linkId, config?.alertQuestionId, config?.linkIdMatchMode),
    )?.answer;
    return normalizeBooleanAnswerResponse(alertQuestionResponse);
  }

  const alert =
    isNumber(current?.score) &&
    config?.highSeverityScoreCutoff != null &&
    current.score >= config?.highSeverityScoreCutoff;

  return alert;
}

/**
 * Extracts score comparison between current and previous response
 *
 * @param {number|null} currentScore - Current score value
 * @param {number|null} previousScore - Previous score value
 * @returns {'higher'|'lower'|'equal'|null} Comparison result
 */
function getScoreComparison(currentScore, previousScore) {
  if (!isNumber(currentScore) || !isNumber(previousScore)) return null;
  if (currentScore > previousScore) return "higher";
  if (currentScore < previousScore) return "lower";
  return "equal";
}

/**
 * Generates scoring parameters from response data
 *
 * @param {Array<Object>} responses - Array of response rows
 * @param {Object} config - Configuration object
 * @returns {Object|null} Scoring parameters including current/previous scores, comparison, severity
 */
export function getScoreParamsFromResponses(responses, config = {}) {
  if (isEmptyArray(responses)) return null;

  const current = getMostRecentResponseRow(responses);
  const prev = getPreviousResponseRowWithScore(responses);

  const curScore = current?.score != null ? current.score : null;
  const prevScore = prev?.score != null ? prev.score : null;
  const minScore = isNumber(config?.minimumScore) ? config?.minimumScore : 0;
  const maxScore = isNumber(config?.maximumScore) ? config?.maximumScore : null;
  const comparisonToAlert = config?.comparisonToAlert ?? "higher";
  const comparison = getScoreComparison(curScore, prevScore);
  const score = curScore;
  const scoreSeverity = severityFromScore(score, config);
  const meaning = meaningFromSeverity(scoreSeverity, config, current?.responses, current);
  const source = current?.source;
  const alert = getAlertFromMostRecentResponse(current, config);
  const warning =
    isNumber(score) && config?.mediumSeverityScoreCutoff != null && score >= config?.mediumSeverityScoreCutoff;

  return {
    ...config,
    score,
    scoreSeverity,
    currentScore: curScore,
    previousScore: prevScore,
    alert,
    warning,
    minScore,
    maxScore,
    meaning,
    text: meaning,
    comparison,
    comparisonToAlert,
    source,
  };
}
