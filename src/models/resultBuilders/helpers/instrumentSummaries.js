import { getResourcesByResourceType, linkIdEquals } from "@util/fhirUtil";
import { isEmptyArray, isNumber, normalizeStr } from "@util";
import { meaningFromSeverity } from "./scoring";
import {
  CONDITION_CODES,
  QUESTIONNAIRE_IDS,
  LINK_IDS,
  MINICOG_HIDDEN_IDS,
  SEVERITY_CUTOFFS,
  SCORING_PARAMS,
} from "@/consts";
import questionnaireConfigs, { getConfigForQuestionnaire } from "@/config/questionnaire_config";


/* ---------------------------------------------
 * Instrument-specific summaries (SLUMS, C-IDAS, Mini-Cog)
 * Each helper receives a `ctx` (the builder instance)
 * so it can use cfg + utility methods without importing.
 * --------------------------------------------- */

/**
 * Summarizes SLUMS questionnaire responses with education-aware scoring
 *
 * @param {Object} ctx - Builder context containing utility methods and configuration
 * @param {Array<Object>} questionnaireResponses - Array of FHIR QuestionnaireResponse resources
 * @param {Object} questionnaire - FHIR Questionnaire resource definition
 * @param {Object} options - Optional configuration
 * @param {Array<Object>} [options.conditions] - Array of condition resources for education level detection
 * @returns {Array<Object>} Sorted array of processed response rows with scores and metadata
 */
export function summarizeSLUMHelper(ctx, questionnaireResponses, questionnaire, options = {}) {
  // Only Condition resources can carry the lower-education code.
  const conditions = options.conditions || getResourcesByResourceType(ctx.patientBundle, "Condition");
  const hasLowerLevelEducation = !isEmptyArray(conditions)
    ? conditions.some((c) =>
        (c?.code?.coding || []).some((cd) => normalizeStr(cd?.code) === normalizeStr(CONDITION_CODES.LOWER_EDUCATION)),
      )
    : false;

  const rows = (questionnaireResponses || []).map((qr) => {
    const flat = ctx.flattenResponseItems(qr.item || []);
    const stats = ctx.getScoreStatsFromQuestionnaireResponse(
      qr,
      questionnaire,
      questionnaireConfigs[QUESTIONNAIRE_IDS.SLUMS],
    );

    const { score, totalAnsweredItems, totalItems } = stats;

    const educationLevel = hasLowerLevelEducation ? "low" : "high";
    let scoreSeverity = "low";

    if (isNumber(score)) {
      const cutoff =
        educationLevel === "low" ? SEVERITY_CUTOFFS.SLUMS_LOW_EDUCATION : SEVERITY_CUTOFFS.SLUMS_HIGH_EDUCATION;

      if (score <= cutoff) {
        scoreSeverity = "high";
      }
    }

    let responses = ctx.formattedResponses(questionnaire?.item ?? [], flat);
    if (isEmptyArray(responses)) responses = ctx.responsesOnly(flat);

    return {
      ...getConfigForQuestionnaire(questionnaire?.id),
      id: qr.id,
      date: qr.authored ?? null,
      responses,
      ...stats,
      score,
      severity: scoreSeverity,
      meaning: meaningFromSeverity(scoreSeverity, ctx.cfg),
      comparisonToAlert: "lower",
      highSeverityScoreCutoff: hasLowerLevelEducation
        ? SEVERITY_CUTOFFS.SLUMS_LOW_EDUCATION
        : SEVERITY_CUTOFFS.SLUMS_HIGH_EDUCATION,
      totalAnsweredItems,
      totalItems,
      authoredDate: qr.authored,
      lastUpdated: qr.meta?.lastUpdated,
      educationLevel,
    };
  });

  return ctx.sortByNewestAuthoredOrUpdated(rows);
}

/**
 * Summarizes C-IDAS questionnaire responses with suicide risk flagging
 *
 * @param {Object} ctx - Builder context
 * @param {Array<Object>} questionnaireResponses - Array of QuestionnaireResponse resources
 * @param {Object} questionnaire - Questionnaire resource
 * @param {Object} options - Configuration options
 * @param {string} [options.suicideLinkId='cs-idas-15'] - Link ID for suicide question
 * @param {number} [options.maximumScore=36] - Maximum possible score
 * @param {number} [options.highSeverityScoreCutoff=19] - Cutoff for high severity
 * @returns {Array<Object>} Processed response rows with suicide risk indicators
 */
export function summarizeCIDASHelper(ctx, questionnaireResponses, questionnaire, options = {}) {
  // Item 7: Standardized parameter destructuring
  const {
    suicideLinkId = LINK_IDS.CIDAS_SUICIDE,
    maximumScore = SCORING_PARAMS.CIDAS_MAXIMUM_SCORE,
    highSeverityScoreCutoff = SEVERITY_CUTOFFS.CIDAS_HIGH_SEVERITY + 1,
  } = options;

  const coalesceNum = (n, fallback = 0) => (typeof n === "number" && Number.isFinite(n) ? n : fallback);

  const rows = (questionnaireResponses || []).map((qr) => {
    const flat = ctx.flattenResponseItems(qr.item || []);

    const { score, totalAnsweredItems, totalItems } = ctx.getScoreStatsFromQuestionnaireResponse(
      qr,
      questionnaire,
      questionnaireConfigs[QUESTIONNAIRE_IDS.CIDAS],
    );

    const suicideScore = coalesceNum(ctx.getScoringByResponseItem(questionnaire, flat, suicideLinkId), 0);

    // severity calculation
    const scoreSeverity =
      (isNumber(score) && score > SEVERITY_CUTOFFS.CIDAS_HIGH_SEVERITY) ||
      suicideScore >= SEVERITY_CUTOFFS.CIDAS_SUICIDE_THRESHOLD
        ? "high"
        : "low";

    const responses = ctx.formattedResponses(questionnaire?.item ?? [], flat);

    return {
      ...getConfigForQuestionnaire(questionnaire?.id),
      id: qr.id,
      instrumentName: "C-IDAS",
      date: qr.authored ?? null,
      responses,
      score,
      severity: scoreSeverity,
      highSeverityScoreCutoff,
      // Pass the config so the meaning can be looked up in its severity bands (as SLUMS does).
      meaning: meaningFromSeverity(scoreSeverity, ctx.cfg),
      maximumScore,
      alertNote: suicideScore >= SEVERITY_CUTOFFS.CIDAS_SUICIDE_THRESHOLD ? "suicide concern" : null,
      totalAnsweredItems,
      totalItems,
      authoredDate: qr.authored,
      lastUpdated: qr.meta?.lastUpdated,
    };
  });

  return ctx.sortByNewestAuthoredOrUpdated(rows);
}

/**
 * Summarizes Mini-Cog questionnaire responses (recall + clock drawing test)
 *
 * Note: Clock score mapping - any score >= 1 is converted to 2 points per clinical protocol
 *
 * @param {Object} ctx - Builder context
 * @param {Array<Object>} questionnaireResponses - QuestionnaireResponse resources
 * @param {Object} questionnaire - Questionnaire resource
 * @param {Object} options - Configuration
 * @param {Array<string>} [options.recallLinkIds=['minicog-question1']] - Link IDs for recall questions
 * @param {string} [options.clockLinkId='minicog-question2'] - Link ID for clock drawing
 * @param {string} [options.totalLinkId='minicog-total-score'] - Link ID for total score
 * @param {number} [options.highSeverityScoreCutoff=3] - Cutoff for cognitive impairment
 * @returns {Array<Object>} Processed responses with recall, clock, and total scores
 */
export function summarizeMiniCogHelper(ctx, questionnaireResponses, questionnaire, options = {}) {
  const {
    recallLinkIds = [LINK_IDS.MINICOG_RECALL],
    clockLinkId = LINK_IDS.MINICOG_CLOCK,
    totalLinkId = LINK_IDS.MINICOG_TOTAL,
    highSeverityScoreCutoff = SEVERITY_CUTOFFS.MINICOG_HIGH_SEVERITY,
  } = options;

  const clamp = (n, lo, hi) => Math.min(Math.max(Number(n ?? 0), lo), hi);

  const rows = (questionnaireResponses || []).map((qr) => {
    const flat = ctx.flattenResponseItems(qr.item || []);

    // Recall score calculation
    let recallScore = null;
    if (recallLinkIds.length === 1) {
      const v = ctx.getScoringByResponseItem(questionnaire, flat, recallLinkIds[0]);
      recallScore = typeof v === "number" ? clamp(v, 0, SCORING_PARAMS.MINICOG_RECALL_MAX) : null;
    } else {
      const parts = recallLinkIds
        .map((id) => ctx.getScoringByResponseItem(questionnaire, flat, id))
        .map((x) => (typeof x === "number" ? x : 0));
      recallScore = clamp(
        parts.reduce((a, b) => a + b, 0),
        0,
        SCORING_PARAMS.MINICOG_RECALL_MAX,
      );
    }

    // Clock score (clinical protocol: >=1 converts to 2 points, else 0)
    const clockRaw = ctx.getScoringByResponseItem(questionnaire, flat, clockLinkId);
    const clockScore = typeof clockRaw === "number" ? (clockRaw >= 1 ? SCORING_PARAMS.MINICOG_CLOCK_SCORE : 0) : null;

    // Total score calculation
    const totalRaw = ctx.getScoringByResponseItem(questionnaire, flat, totalLinkId);
    const computed =
      typeof recallScore === "number" && typeof clockScore === "number" ? recallScore + clockScore : null;
    const totalScore =
      typeof totalRaw === "number"
        ? clamp(totalRaw, 0, SCORING_PARAMS.MINICOG_MAXIMUM_SCORE)
        : typeof computed === "number"
          ? clamp(computed, 0, SCORING_PARAMS.MINICOG_MAXIMUM_SCORE)
          : null;

    // Mini-Cog: a LOWER total is worse (0–2 of 5 is a positive screen), so scores
    // below the cutoff are "high". severityFromScore() can't be used here: it treats
    // scores at or above a cutoff as high. With no total, severity stays "" as before.
    const scoreSeverity = isNumber(totalScore) ? (totalScore < highSeverityScoreCutoff ? "high" : "low") : "";

    let responses = ctx
      .formattedResponses(questionnaire?.item ?? [], flat)
      .filter((r) => !MINICOG_HIDDEN_IDS.has(r.id));

    if (isEmptyArray(responses)) responses = ctx.responsesOnly(flat);

    const totalItems = (ctx.getAnswerLinkIdsByQuestionnaire(questionnaire) || []).length;
    const totalAnsweredItems = flat.filter((it) => !linkIdEquals(it.linkId, totalLinkId)).length;

    return {
      ...getConfigForQuestionnaire(questionnaire?.id),
      id: qr.id,
      date: qr.authored ?? null,
      responses,
      scoresByLinkId: {
        [recallLinkIds[0]]: typeof recallScore === "number" ? recallScore : null,
        [clockLinkId]: typeof clockScore === "number" ? clockScore : null,
        [totalLinkId]: typeof totalScore === "number" ? totalScore : null,
      },
      word_recall_score: recallScore,
      clock_draw_score: clockScore,
      score: totalScore,
      severity: scoreSeverity,
      // Pass the config so the meaning can be looked up in its severity bands (as SLUMS does).
      meaning: meaningFromSeverity(scoreSeverity, ctx.cfg),
      comparisonToAlert: "lower",
      maximumScore: SCORING_PARAMS.MINICOG_MAXIMUM_SCORE,
      highSeverityScoreCutoff,
      totalAnsweredItems,
      totalItems,
      authoredDate: qr.authored,
      lastUpdated: qr.meta?.lastUpdated,
    };
  });

  return ctx.sortByNewestAuthoredOrUpdated(rows);
}
