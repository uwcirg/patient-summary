import { useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getFHIRResourcePath,
  getFhirResourcesFromQueryResult,
  getFlowSheetObservationURLS,
  getCodeableCodesFromObservation,
  normalizeLinkId,
  processPage,
  getResourceTypesFromResources,
  getFHIRResourceTypesToLoad,
  getFHIRResourcePaths,
} from "@util/fhirUtil";
import { requestWithTimeout } from "@util/fhirRequest";
import {
  questionnairePersister,
  questionnaireQueryKey,
  clearQuestionnaireCache,
  QUESTIONNAIRE_CACHE_MAX_AGE,
} from "@util/questionnaireCache";
import {
  fuzzyMatch,
  getEnvQuestionnaireList,
  getDisplayQTitle,
  getEnv,
  getEnvHelpEmail,
  isDemoDataEnabled,
  isEmptyArray,
} from "@util";
import questionnaireConfigs from "@config/questionnaire_config";
import {
  buildQuestionnaire,
  buildReportData,
  observationsToQuestionnaireResponses,
} from "@helpers";
import QuestionnaireScoringBuilder from "@/models/resultBuilders/QuestionnaireScoringBuilder";
import demoData from "@/data/demoData";
import { FhirClientContext } from "@/context/FhirClientContext";
import { NO_CACHE_HEADER, SOFT_ERROR_KEY } from "@/consts";

// -----------------------------------------------------------------------------
// Constants
// -----------------------------------------------------------------------------
const SUMMARY_DATA_KEY = "summaryData";
const QUESTIONNAIRE_DATA_KEY = "Questionnaire";
const QUESTIONNAIRE_RESPONSES_DATA_KEY = "QuestionnaireResponse";
const OBSERVATION_DATA_KEY = "Observation";
const CLEAR_CACHE_PARAM = "clearQuestionnaireCache";

const BLOCKED_EXTRA_TYPES = new Set([
  QUESTIONNAIRE_DATA_KEY.toLowerCase(),
  QUESTIONNAIRE_RESPONSES_DATA_KEY.toLowerCase(),
]);

const DEFAULT_QUERY_PARAMS = {
  refetchOnWindowFocus: false,
  refetchOnMount: false,
  refetchOnReconnect: false,
  retry: false,
};

// Single-flight cache for phase-1 (per patient+run)
const PHASE1_FLIGHTS = new WeakMap();
function runPhase1Once(client, key, fn) {
  if (!PHASE1_FLIGHTS.has(client)) PHASE1_FLIGHTS.set(client, new Map());
  const flights = PHASE1_FLIGHTS.get(client);

  if (flights.has(key)) return flights.get(key);
  const p = (async () => {
    try {
      return await fn();
    } finally {
      setTimeout(() => flights.delete(key), 5000);
    }
  })();
  flights.set(key, p);
  return p;
}

// -----------------------------------------------------------------------------
// Helpers
// -----------------------------------------------------------------------------
const normalizeType = (t) => String(t).replace(/\s+/g, "").toLowerCase();
const shouldTrack = (typeSet, typeName) => typeSet.has(normalizeType(typeName));
const isNonEmptyString = (v) => typeof v === "string" && v.trim().length > 0;
const toStringArray = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);
const safeDateMs = (d) => {
  const ms = new Date(d ?? "").getTime();
  return Number.isFinite(ms) ? ms : 0;
};

const extractSoftErrors = (resources) => {
  if (isEmptyArray(resources)) return [];
  return resources.filter((r) => r && typeof r[SOFT_ERROR_KEY] === "string").map((r) => r[SOFT_ERROR_KEY]);
};

function uniqueNormalized(list) {
  const exists = new Set();
  const out = [];
  for (const t of list) {
    const n = normalizeType(t);
    if (exists.has(n)) continue;
    exists.add(n);
    out.push(t);
  }
  return out;
}

function computePlannedExtras(configuredTypesRaw) {
  return uniqueNormalized(
    configuredTypesRaw.filter((t) => {
      const n = normalizeType(t);
      return !BLOCKED_EXTRA_TYPES.has(n);
    }),
  );
}

function getSummaries(bundle) {
  let summaries = new QuestionnaireScoringBuilder({}, bundle).summariesByQuestionnaireFromBundle();
  const summaryDataKeys = Object.keys(summaries);
  const qList = getEnvQuestionnaireList();
  if (!qList) return summaries;
  qList.forEach((qKey) => {
    const hitKey = summaryDataKeys.find((key) => fuzzyMatch(key, qKey));
    if (hitKey) return;
    summaries[qKey] = null;
  });
  return summaries;
}

// -----------------------------------------------------------------------------
// Reducer
// -----------------------------------------------------------------------------
function reducer(state, action) {
  const { scope, type } = action;
  const actionType = String(type).toUpperCase();

  if (scope === "base") {
    switch (actionType) {
      case "RESULTS":
        return {
          ...state,
          base: {
            ...state.base,
            questionnaireList: action.questionnaireList ?? state.base.questionnaireList,
            questionnaires: action.questionnaires ?? [],
            questionnaireResponses: action.questionnaireResponses ?? [],
            exactMatchById: !!action.exactMatchById,
            summaries: action.summaries ?? state.base.summaries,
            complete: true,
            error: false,
            errorMessage: "",
          },
        };
      case "ERROR":
        return {
          ...state,
          base: {
            ...state.base,
            error: true,
            errorMessage: action.errorMessage ?? String(action.message ?? "Error occurred."),
            complete: true,
          },
        };
      case "RESET":
        return {
          ...state,
          base: {
            questionnaireList: [],
            questionnaires: [],
            questionnaireResponses: [],
            exactMatchById: state.base.exactMatchById,
            summaries: {},
            complete: false,
            error: false,
            errorMessage: "",
          },
        };
      default:
        return state;
    }
  }

  if (scope === "loader") {
    switch (actionType) {
      case "UPSERT_MANY": {
        const map = new Map(state.loader.map((r) => [r.id, r]));
        for (const it of action.items) map.set(it.id, { ...(map.get(it.id) || {}), ...it });
        return { ...state, loader: Array.from(map.values()) };
      }

      case "COMPLETE":
        // If SUMMARY row completed, mirror into base.summaries
        if (action.id === SUMMARY_DATA_KEY) {
          return {
            ...state,
            base: {
              ...state.base,
              summaries: action.data || {},
            },
            loader: state.loader.map((r) =>
              r.id === action.id ? { ...r, data: action.data ?? r.data, complete: true, error: false } : r,
            ),
          };
        }
        return {
          ...state,
          loader: state.loader.map((r) =>
            r.id === action.id ? { ...r, data: action.data ?? r.data, complete: true, error: false } : r,
          ),
        };

      // Completes multiple loader items in a single dispatch to avoid
      // intermediate renders between sequential COMPLETE calls.
      // If SUMMARY_DATA_KEY is in the batch, mirrors summaryData into base.summaries.
      case "COMPLETE_MANY": {
        const ids = new Set(action.ids ?? []);
        const updatedLoader = state.loader.map((r) =>
          ids.has(r.id)
            ? {
                ...r,
                data: r.id === SUMMARY_DATA_KEY ? (action.summaryData ?? r.data) : (action.data ?? r.data),
                complete: true,
                error: false,
              }
            : r,
        );
        if (ids.has(SUMMARY_DATA_KEY) && action.summaryData !== undefined) {
          return {
            ...state,
            base: { ...state.base, summaries: action.summaryData || {} },
            loader: updatedLoader,
          };
        }
        return { ...state, loader: updatedLoader };
      }

      case "ERROR":
        return {
          ...state,
          loader: state.loader.map((r) =>
            r.id === action.id
              ? {
                  ...r,
                  complete: true,
                  error: true,
                  errorMessage:
                    (r.errorMessage ? r.errorMessage + " | " : "") +
                    (action.errorMessage || String(action.reason || "fetch resource error")),
                }
              : r,
          ),
        };

      case "RESET":
        return { ...state, loader: [] };

      default:
        return state;
    }
  }

  if (scope === "bundle") {
    switch (actionType) {
      // Phase 1 seeds/replaces the base entry list (patient + QR + Q resources)
      case "SEED":
        return {
          ...state,
          bundle: { ...state.bundle, entry: action.entry ?? state.bundle.entry },
        };
      // Phase 2 appends additional resources and merges eval results
      case "APPEND":
        return {
          ...state,
          bundle: {
            entry: [...state.bundle.entry, ...(action.entry ?? [])],
            evalResults: { ...state.bundle.evalResults, ...(action.evalResults ?? {}) },
          },
        };
      case "RESET":
        return { ...state, bundle: { entry: [], evalResults: {} } };
      default:
        return state;
    }
  }

  // Combines base RESULTS + loader COMPLETE_MANY into a single state update,
  if (actionType === "RESULTS_AND_COMPLETE") {
    const ids = new Set(action.completeIds ?? []);
    const updatedLoader = state.loader.map((r) =>
      ids.has(r.id)
        ? {
            ...r,
            data: r.id === SUMMARY_DATA_KEY ? (action.summaryData ?? r.data) : (action.data ?? r.data),
            complete: true,
            error: false,
          }
        : r,
    );
    const newBase = {
      ...state.base,
      questionnaireList: action.questionnaireList ?? state.base.questionnaireList,
      questionnaires: action.questionnaires ?? [],
      questionnaireResponses: action.questionnaireResponses ?? [],
      exactMatchById: !!action.exactMatchById,
      summaries: ids.has(SUMMARY_DATA_KEY) ? action.summaryData || {} : state.base.summaries,
      complete: true,
      error: false,
      errorMessage: "",
    };
    return {
      ...state,
      base: newBase,
      loader: updatedLoader,
      extraTypes: action.extraTypes !== undefined ? action.extraTypes : state.extraTypes,
    };
  }

  if (actionType === "SET_EXTRA_TYPES") {
    return { ...state, extraTypes: action.extraTypes ?? [] };
  }

  if (actionType === "RESET_ALL") {
    if (action.initialState) return action.initialState;
    return {
      base: {
        questionnaireList: [],
        questionnaires: [],
        questionnaireResponses: [],
        exactMatchById: state.base.exactMatchById,
        summaries: {},
        complete: false,
        error: false,
        errorMessage: "",
      },
      loader: [],
      bundle: { entry: [], evalResults: {} },
      extraTypes: [],
    };
  }

  return state;
}

const INITIAL_BASE_STATE = {
  questionnaireList: [],
  questionnaires: [],
  questionnaireResponses: [],
  exactMatchById: String(getEnv("REACT_APP_EPIC_QUERIES")) === "true",
  summaries: {},
  complete: false,
  error: false,
  errorMessage: "",
};

function createInitialState(configuredTypeSet, plannedExtras, isFromEpic) {
  const items = [];
  const wantQ = shouldTrack(configuredTypeSet, QUESTIONNAIRE_DATA_KEY);
  const wantQR = shouldTrack(configuredTypeSet, QUESTIONNAIRE_RESPONSES_DATA_KEY);

  if (wantQ) items.push({ id: QUESTIONNAIRE_DATA_KEY, title: QUESTIONNAIRE_DATA_KEY, complete: false, error: false });
  if (wantQR) {
    items.push({ id: QUESTIONNAIRE_RESPONSES_DATA_KEY, title: QUESTIONNAIRE_RESPONSES_DATA_KEY, complete: false });
    items.push({ id: OBSERVATION_DATA_KEY, title: OBSERVATION_DATA_KEY, complete: false });
  }
  for (const t of plannedExtras) items.push({ id: t, title: t, complete: false, error: false });
  items.push({ id: SUMMARY_DATA_KEY, title: "Response Summary Data", complete: false, data: null });

  return {
    base: { ...INITIAL_BASE_STATE, exactMatchById: isFromEpic },
    loader: items,
    bundle: { entry: [], evalResults: {} },
    extraTypes: [],
  };
}

// -----------------------------------------------------------------------------
// Hook
// -----------------------------------------------------------------------------
export default function useFetchResources() {
  const ERROR_HELP_TEXT = useMemo(
    () =>
      `This patient does not yet have data reported from the CNICS PRO system. If the patient has indeed completed a CNICS PRO assessment, please write to <a href="mailto:${getEnvHelpEmail()}">${getEnvHelpEmail()}</a> for help.`,
    [],
  );
  const isFromEpic = String(getEnv("REACT_APP_EPIC_QUERIES")) === "true";
  // recompute configured types when mounted (config is static at runtime)
  const configuredTypesRaw = useMemo(() => getFHIRResourceTypesToLoad().flat().map(String).filter(Boolean), []);
  const configuredTypeSet = useMemo(() => new Set(configuredTypesRaw.map(normalizeType)), [configuredTypesRaw]);
  const plannedExtras = useMemo(() => computePlannedExtras(configuredTypesRaw), [configuredTypesRaw]);
  const { client, patient } = useContext(FhirClientContext);

  const queryClient = useQueryClient();
  const serverUrl = client?.state?.serverUrl ?? null;

  const [state, dispatch] = useReducer(reducer, undefined, () =>
    createInitialState(configuredTypeSet, plannedExtras, isFromEpic),
  );
  // stable scoped dispatchers
  const dispatchBase = useCallback((action) => dispatch({ ...action, scope: "base" }), [dispatch]);
  const dispatchLoader = useCallback((action) => dispatch({ ...action, scope: "loader" }), [dispatch]);
  const dispatchBundle = useCallback((action) => dispatch({ ...action, scope: "bundle" }), [dispatch]);

  const base = state.base;
  const toBeLoadedResources = state.loader;
  const extraTypes = state.extraTypes;

  const [cacheReady, setCacheReady] = useState(false);
  const [fatalError, setFatalError] = useState(null);
  // stable patient id
  const pid = useMemo(() => (isNonEmptyString(patient?.id) ? String(patient?.id) : null), [patient?.id]);
  // refresh bump controls recomputation of configured types
  const [bump, setBump] = useState(0);
  const runGenRef = useRef(0);

  // Invalidates in-flight runs and restores the initial loader rows.
  const resetRun = useCallback(() => {
    runGenRef.current += 1;
    setBump((x) => x + 1); // every reset gets a fresh phase1/phase2 key, never a reused one
    dispatch({
      type: "RESET_ALL",
      initialState: createInitialState(configuredTypeSet, plannedExtras, isFromEpic),
    });
    setFatalError(null);
  }, [configuredTypeSet, plannedExtras, isFromEpic]);

  // Patient switch: without this, base.complete stays true from the previous
  // patient, so phase 1 never runs for the new one, and old runs could still dispatch.
  const prevPidRef = useRef(pid);
  useEffect(() => {
    const prev = prevPidRef.current;
    prevPidRef.current = pid;
    if (prev === pid || prev == null) return; // first load: nothing in flight to invalidate
    resetRun();
  }, [pid, resetRun]);

  const refresh = useCallback(
    async (reloadQuestionnaires = false) => {
      setCacheReady(false); // keeps phase 1 off until the cache clear finishes
      if (pid && client) PHASE1_FLIGHTS.get(client)?.delete(`${pid}::${bump}`);
      resetRun();

      if (reloadQuestionnaires) {
        try {
          await clearQuestionnaireCache(queryClient);
        } catch (e) {
          console.warn("Questionnaire cache clear failed", e);
        }
      }

      setCacheReady(true);
    },
    [pid, bump, client, queryClient, resetRun],
  );

  // Fetches one Questionnaire query (a single id, or the whole list in the
  // non-exact-match branch) through TanStack Query so the persister can serve
  // it from IndexedDB. Throws on soft errors so a bad payload is never cached.
  const fetchQuestionnaireCached = useCallback(
    async ({ qid, questionnaireList, exactMatchById }) => {
      const qPath = getFHIRResourcePath(pid, QUESTIONNAIRE_DATA_KEY, {
        questionnaireList,
        exactMatchById,
      });
      return queryClient.query({
        queryKey: questionnaireQueryKey({ serverUrl, qid, exactMatchById }),
        queryFn: async () => {
          const acc = [];
          await requestWithTimeout(
            client,
            { url: qPath, header: NO_CACHE_HEADER },
            { pageLimit: 0, onPage: processPage(client, acc) },
          );
          const softErrs = extractSoftErrors(acc);
          if (softErrs.length) {
            const err = new Error(`Soft error(s) in Questionnaire ${qid}: ${softErrs.join("; ")}`);
            err.soft = true;
            throw err;
          }
          return acc;
        },
        persister: questionnairePersister.persisterFn,
        // Match maxAge so a restored entry isn't immediately refetched in the
        // background as "stale".
        staleTime: QUESTIONNAIRE_CACHE_MAX_AGE,
        gcTime: QUESTIONNAIRE_CACHE_MAX_AGE,
        retry: false,
      });
    },
    [client, pid, serverUrl, queryClient],
  );
  // Keep a ref so the queryFn closure inside phase1Query never goes stale.
  const fetchQuestionnaireCachedRef = useRef(fetchQuestionnaireCached);
  useEffect(() => {
    fetchQuestionnaireCachedRef.current = fetchQuestionnaireCached;
  }, [fetchQuestionnaireCached]);

  // ---------------------------------------------------------------------------
  // Phase 1
  // ---------------------------------------------------------------------------
  const phase1Key = useMemo(() => (pid ? `${pid}::${bump}` : null), [pid, bump]);
  const phase1KeyRef = useRef(phase1Key);
  useEffect(() => {
    phase1KeyRef.current = phase1Key;
  }, [phase1Key]);

  useEffect(() => {
    return () => {
      if (phase1Key) {
        PHASE1_FLIGHTS.get(client)?.delete(phase1Key);
      }
    };
  }, [phase1Key, client]);

  // Stable refs for callbacks used inside queryFn to avoid stale closures
  const dispatchLoaderRef = useRef(dispatchLoader);
  const dispatchBaseRef = useRef(dispatchBase);
  const dispatchBundleRef = useRef(dispatchBundle);
  const ERROR_HELP_TEXT_REF = useRef(ERROR_HELP_TEXT);
  useEffect(() => {
    dispatchLoaderRef.current = dispatchLoader;
  }, [dispatchLoader]);
  useEffect(() => {
    dispatchBaseRef.current = dispatchBase;
  }, [dispatchBase]);
  useEffect(() => {
    dispatchBundleRef.current = dispatchBundle;
  }, [dispatchBundle]);
  useEffect(() => {
    ERROR_HELP_TEXT_REF.current = ERROR_HELP_TEXT;
  }, [ERROR_HELP_TEXT]);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const url = new URL(window.location.href);
        if (url.searchParams.get(CLEAR_CACHE_PARAM) === "true") {
          await clearQuestionnaireCache(queryClient);
          // Consume the param so a reload doesn't clear again.
          url.searchParams.delete(CLEAR_CACHE_PARAM);
          window.history.replaceState(window.history.state, "", url.toString());
          console.log("Questionnaire cache cleared via URL param");
        }
      } catch (e) {
        console.warn("Questionnaire cache clear failed", e);
      } finally {
        if (!cancelled) setCacheReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [queryClient]);

  const phase1Query = useQuery({
    queryKey: [["phase1-qr-obs-q"], phase1Key],
    queryFn: async () => {
      if (!client || !isNonEmptyString(pid)) {
        const msg = "No FHIR client or patient ID provided.";
        setFatalError(msg);
        throw new Error(msg);
      }

      const runGen = runGenRef.current;
      const isLive = () => runGenRef.current === runGen;
      const loaderDispatch = (action) => {
        if (isLive()) dispatchLoaderRef.current(action);
      };
      const bundleDispatch = (action) => {
        if (isLive()) dispatchBundleRef.current(action);
      };

      return runPhase1Once(client, phase1Key, async () => {
        const preloadList = getEnvQuestionnaireList();
        const hasPreload = !isEmptyArray(preloadList);

        let qrResources = [];
        let obResources = [];
        let qResources = [];

        const wantQ =
          hasPreload ||
          shouldTrack(configuredTypeSet, QUESTIONNAIRE_DATA_KEY) ||
          shouldTrack(configuredTypeSet, QUESTIONNAIRE_RESPONSES_DATA_KEY);

        const phase1ExactMatchById = !hasPreload || isFromEpic;

        // --- Build phase-1 tasks (QR + Obs in parallel) ---
        const phase1Tasks = [];

        if (wantQ) {
          phase1Tasks.push({
            id: QUESTIONNAIRE_RESPONSES_DATA_KEY,
            promise: requestWithTimeout(
              client,
              { url: `QuestionnaireResponse?patient=${pid}`, header: NO_CACHE_HEADER },
              { pageLimit: 0, onPage: processPage(client, qrResources) },
            ),
            onErrorMessage: "QuestionnaireResponse request failed",
          });

          const obURLs = getFlowSheetObservationURLS(pid);
          obURLs.forEach((url) => {
            phase1Tasks.push({
              id: OBSERVATION_DATA_KEY,
              promise: requestWithTimeout(
                client,
                { url: url, header: NO_CACHE_HEADER },
                { pageLimit: 0, onPage: processPage(client, obResources) },
              ),
              onErrorMessage: `Observation request failed. URL ${url}`,
            });
          });
        }

        if (phase1Tasks.length) {
          const results = await Promise.allSettled(phase1Tasks.map((t) => t.promise));
          if (!isLive()) return null; // stale run — skip the rest of the work
          results.forEach((res, i) => {
            const { id, onErrorMessage } = phase1Tasks[i];
            if (res.status === "fulfilled") {
              loaderDispatch({ type: "COMPLETE", id });
            } else {
              console.log("Request error for", id, res.reason);
              loaderDispatch({
                type: "ERROR",
                id,
                errorMessage: res.reason?.message || onErrorMessage || `${id} request failed`,
              });
            }
          });

          const softErrorSources = [
            { id: QUESTIONNAIRE_RESPONSES_DATA_KEY, resources: qrResources },
            { id: OBSERVATION_DATA_KEY, resources: obResources },
          ];
          for (const { id, resources } of softErrorSources) {
            const softErrs = extractSoftErrors(resources);
            if (softErrs.length) {
              console.log("Soft errors found in resources for", id, softErrs);
              loaderDispatch({ type: "ERROR", id, errorMessage: ERROR_HELP_TEXT_REF.current });
            }
          }
        }
        // Filter matched QRs by Questionnaire/id presence
        let matchedQRs = !isEmptyArray(qrResources)
          ? qrResources.filter((it) => it && it.questionnaire && it.questionnaire.split("/")[1])
          : [];
        const qrQIds = matchedQRs.map((it) => it.questionnaire.split("/")[1]);

        // Configs obs-matching may consider, resolved up front so their
        // Questionnaires are loaded before matching reads item codes.
        const hasObs = wantQ && !isEmptyArray(obResources);
        const candidateCfgs = hasObs
          ? Object.entries(questionnaireConfigs || {}).filter(
              ([key, cfg]) => cfg && (!hasPreload || preloadList.find((q) => fuzzyMatch(q, key))),
            )
          : [];
        const cfgQIds = candidateCfgs.map(([, cfg]) => cfg.questionnaireId).filter(isNonEmptyString);

        // Required ids drive loader status; speculative ids exist only so
        // obs-matching can read item codes, and their failures are tolerated.
        const requiredQIds = hasPreload ? preloadList : [...new Set(qrQIds)];
        const speculativeQIds = hasPreload ? [] : [...new Set(cfgQIds)].filter((id) => !requiredQIds.includes(id));

        if (wantQ) {
          const fetchList = [...requiredQIds, ...speculativeQIds];
          if (isEmptyArray(fetchList)) {
            loaderDispatch({ type: "COMPLETE", id: QUESTIONNAIRE_DATA_KEY });
          } else {
            const qJobs = phase1ExactMatchById
              ? fetchList.map((qid) => ({
                  qid,
                  questionnaireList: [qid],
                  speculative: speculativeQIds.includes(qid),
                }))
              : [{ qid: [...fetchList].sort().join("+"), questionnaireList: fetchList, speculative: false }];

            const qResults = await Promise.allSettled(
              qJobs.map(({ speculative, ...job }) =>
                fetchQuestionnaireCachedRef.current({ ...job, exactMatchById: phase1ExactMatchById }),
              ),
            );
            if (!isLive()) return null;

            qResults.forEach((r, i) => {
              if (r.status === "fulfilled") qResources.push(...r.value);
              else if (qJobs[i].speculative) {
                console.log(`Config Questionnaire ${qJobs[i].qid} not loaded; falling back to questionLinkIds`);
              }
            });

            const counted = qResults.filter((_, i) => !qJobs[i].speculative);
            const softErr = counted.find((r) => r.status === "rejected" && r.reason?.soft);
            const anySuccess = counted.some((r) => r.status === "fulfilled");

            if (softErr) {
              console.log("Soft errors found in Questionnaire resources ", softErr.reason?.message);
              loaderDispatch({ type: "ERROR", id: QUESTIONNAIRE_DATA_KEY, errorMessage: ERROR_HELP_TEXT_REF.current });
            } else if (anySuccess || isEmptyArray(counted)) {
              loaderDispatch({ type: "COMPLETE", id: QUESTIONNAIRE_DATA_KEY });
            } else {
              const firstErr = counted.find((r) => r.status === "rejected");
              console.log("Questionnaire request errors ", firstErr?.reason?.message || firstErr);
              loaderDispatch({
                type: "ERROR",
                id: QUESTIONNAIRE_DATA_KEY,
                errorMessage: firstErr?.reason?.message || "Questionnaire request failed",
              });
            }
          }
        }

        // Obs-matching runs here — after Q fetch — so qResources is fully populated.
        const syntheticQs = [],
          syntheticQRs = [];

        if (hasObs) {
          const obsCodes = getCodeableCodesFromObservation(obResources);
          if (!isEmptyArray(obsCodes)) {
            for (const [, cfg] of candidateCfgs) {
              const matchedQResource = cfg.questionnaireId
                ? qResources.find((r) => (r?.resource?.id ?? r?.id) === cfg.questionnaireId)
                : null;
              const qItemCodes = matchedQResource
                ? (matchedQResource.resource?.item ?? matchedQResource.item ?? [])
                    .filter((item) => item.type !== "group" && item.type !== "display")
                    .flatMap((item) => item.code ?? [])
                    .map((c) => c.code)
                    .filter(Boolean)
                : [];
              const hit =
                qItemCodes.length > 0
                  ? qItemCodes.find((code) => obsCodes.includes(code))
                  : toStringArray([...(cfg.questionLinkIds ?? [])]).find((linkId) =>
                      obsCodes.includes(normalizeLinkId(linkId)),
                    );

              if (!hit) continue;

              const builtQ = buildQuestionnaire(obResources, cfg);
              const builtQRs = observationsToQuestionnaireResponses(obResources, cfg) || [];
              console.log("matching cfg ", cfg);
              console.log("builtQ ", builtQ);
              console.log("builtQRs ", builtQRs);
              syntheticQs.push(builtQ);
              syntheticQRs.push(...builtQRs);
            }
          }
        }

        matchedQRs = [...matchedQRs, ...syntheticQRs];

        const syntheticQIds = syntheticQs.map((q) => q.id);
        const qListToLoad = hasPreload ? preloadList : [...new Set([...qrQIds, ...syntheticQIds])];
        console.log("qListToLoad ", qListToLoad);

        let questionnaires = [
          ...getFhirResourcesFromQueryResult(syntheticQs),
          ...getFhirResourcesFromQueryResult(qResources),
        ];
        questionnaires = Array.from(new Map(questionnaires.map((item) => [item.resource.id, item])).values());
        const questionnaireResponses = getFhirResourcesFromQueryResult(matchedQRs);

        // seed bundle
        bundleDispatch({
          type: "SEED",
          entry: [{ resource: patient }, ...(questionnaireResponses ?? []), ...(questionnaires ?? [])],
        });

        // What the server sent, for the "FHIR source" line of the sections: the Observations
        // instead of the Questionnaires and responses built from them, and without
        // Questionnaires that were loaded only to look for matches.
        const sourceResources = [
          ...qrResources.filter((it) => matchedQRs.includes(it)),
          ...qResources
            .map((q) => q?.resource ?? q)
            .filter((q) => !speculativeQIds.includes(q?.id) || syntheticQIds.includes(q?.id)),
          ...(syntheticQRs.length ? obResources : []),
        ].filter((r) => ["Questionnaire", "QuestionnaireResponse", "Observation"].includes(r?.resourceType));

        return {
          sourceResources,
          questionnaires,
          questionnaireResponses,
          qListToLoad,
          exactMatchById: phase1ExactMatchById,
        };
      });
    },
    ...DEFAULT_QUERY_PARAMS,
    enabled: cacheReady && !!client && !!pid && !base.complete && !base.error && !!phase1Key,
  });

  // Handle phase 1 success — collapsed into a single dispatch to avoid
  // intermediate renders from sequential dispatchBase + dispatchLoader calls.
  useEffect(() => {
    if (!phase1Query.isSuccess || !phase1Query.data) return;
    if (phase1KeyRef.current !== phase1Key) return;

    const { questionnaires, questionnaireResponses, qListToLoad, exactMatchById } = phase1Query.data;

    const haveTypes = [
      ...new Set(getResourceTypesFromResources(questionnaires ?? []).map((r) => String(r).toLowerCase())),
      ...new Set(getResourceTypesFromResources(questionnaireResponses ?? []).map((r) => String(r).toLowerCase())),
      "patient",
    ];

    const extrasWanted = plannedExtras.filter((t) => !haveTypes.includes(normalizeType(t)));
    const extrasSkip = plannedExtras.filter((t) => !extrasWanted.find((w) => normalizeType(w) === normalizeType(t)));

    if (isEmptyArray(extrasWanted)) {
      const summaryData = getSummaries(state.bundle.entry);
      dispatch({
        type: "RESULTS_AND_COMPLETE",
        // base fields
        questionnaireList: qListToLoad,
        questionnaires,
        questionnaireResponses,
        exactMatchById,
        // loader fields — complete all skipped extras + summary in one shot
        completeIds: [...extrasSkip, SUMMARY_DATA_KEY],
        summaryData,
        data: [],
        extraTypes: [],
      });
      return;
    }

    // Phase 2 needed — complete base + skipped extras in one dispatch,
    // then drive phase-2 list via state
    dispatch({
      type: "RESULTS_AND_COMPLETE",
      // base fields
      questionnaireList: qListToLoad,
      questionnaires,
      questionnaireResponses,
      exactMatchById,
      // loader fields — only complete skipped extras (not summary yet)
      completeIds: extrasSkip,
      data: [],
      extraTypes: extrasWanted,
    });

    // Upsert the extras that ARE needed into the loader
    if (!isEmptyArray(extrasWanted)) {
      dispatchLoader({
        type: "UPSERT_MANY",
        items: extrasWanted.map((t) => ({ id: t, title: t, complete: false, error: false })),
      });
    }
  }, [phase1Query.isSuccess, phase1Query.data]); // eslint-disable-line react-hooks/exhaustive-deps

  // Handle phase 1 error
  useEffect(() => {
    if (!phase1Query.isError || !phase1Query.error) return;
    if (phase1KeyRef.current !== phase1Key) return;
    dispatchBase({ type: "ERROR", errorMessage: phase1Query.error?.message ?? String(phase1Query.error) });
  }, [phase1Query.isError, phase1Query.error]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------------------------------------------------------------------------
  // Phase 2
  // ---------------------------------------------------------------------------
  const readyForExtras =
    !!client &&
    !!pid &&
    base.complete &&
    !base.error &&
    !isEmptyArray(extraTypes) &&
    !isEmptyArray(toBeLoadedResources);

  const getFhirResources = useCallback(
    async (isLive = () => true) => {
      const paths = getFHIRResourcePaths(pid, extraTypes, {
        questionnaireList: base.questionnaireList,
        exactMatchById: base.exactMatchById,
      });
      if (!paths.length) return [];

      const requests = paths.map((p) => {
        const acc = []; // per-request: soft errors and results stay scoped to this path
        return requestWithTimeout(
          client,
          { url: p.resourcePath, header: NO_CACHE_HEADER },
          { pageLimit: 0, onPage: processPage(client, acc) },
        )
          .then(() => {
            if (!isLive()) return acc;
            const softErrs = extractSoftErrors(acc);
            console.log(`Loaded resources for ${p.resourceType} with ${softErrs.length} soft errors.`);
            if (softErrs.length) {
              dispatchLoader({ type: "ERROR", id: p.resourceType, errorMessage: ERROR_HELP_TEXT });
            } else {
              dispatchLoader({ type: "COMPLETE", id: p.resourceType });
            }
            return acc;
          })
          .catch((e) => {
            if (isLive()) dispatchLoader({ type: "ERROR", id: p.resourceType, errorMessage: e?.message });
            console.warn("FHIR resource retrieval error for", p.resourceType, e);
            return [];
          });
      });

      const settled = await Promise.allSettled(requests);
      return settled.flatMap((res) => (res.status === "fulfilled" ? getFhirResourcesFromQueryResult(res.value) : []));
    },
    [client, pid, extraTypes, base.questionnaireList, base.exactMatchById, dispatchLoader, ERROR_HELP_TEXT],
  );

  const phase2Query = useQuery({
    queryKey: [["extra-fhir-resources"], pid, extraTypes.join(","), bump],
    queryFn: async () => {
      const runGen = runGenRef.current;
      const isLive = () => runGenRef.current === runGen;

      const fhirData = await getFhirResources(isLive);
      if (!isLive()) return fhirData;

      const { default: FhirResultBuilder } = await import("@/models/resultBuilders/FhirResultBuilder");
      const evalResults = {};
      for (const t of extraTypes) {
        // One type that can't be processed must not block the others.
        try {
          evalResults[t] = new FhirResultBuilder(fhirData).build(t);
        } catch (e) {
          console.error(`Unable to process ${t} resources`, e);
          evalResults[t] = [];
          if (isLive()) {
            dispatchLoaderRef.current({
              type: "ERROR",
              id: t,
              errorMessage: `Unable to process data. ${e?.message ?? ""}`.trim(),
            });
          }
        }
      }
      console.log("Phase 2 evalResults", evalResults);

      if (isLive()) dispatchBundleRef.current({ type: "APPEND", entry: fhirData, evalResults });
      return fhirData;
    },
    ...DEFAULT_QUERY_PARAMS,
    enabled: readyForExtras,
  });

  // Handle phase 2 success — complete summary in one dispatch
  useEffect(() => {
    if (!phase2Query.isSuccess) return;
    dispatchLoader({
      type: "COMPLETE",
      id: SUMMARY_DATA_KEY,
      data: getSummaries(state.bundle.entry),
    });
  }, [phase2Query.isSuccess]); // eslint-disable-line react-hooks/exhaustive-deps

  // Handle phase 2 error
  useEffect(() => {
    if (!phase2Query.isError || !phase2Query.error) return;
    dispatchBase({ type: "ERROR", errorMessage: phase2Query.error?.message ?? String(phase2Query.error) });
  }, [phase2Query.isError, phase2Query.error]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------------------------------------------------------------------------
  // Derived helpers & return payload
  // ---------------------------------------------------------------------------

  // If no extras are needed, phase 2 is irrelevant — treat as done immediately.
  // This prevents toBeLoadedResources updates from oscillating isReady after
  // base.complete becomes true in the no-phase-2 path.
  const phase2DoneOrSkipped = useMemo(
    () =>
      isEmptyArray(extraTypes) ||
      isEmptyArray(toBeLoadedResources) ||
      !toBeLoadedResources.find((o) => !o.complete) ||
      !!fatalError,
    [toBeLoadedResources, fatalError, extraTypes],
  );

  // isReady is a one-way latch when extraTypes is empty:
  // once base.complete is true and no phase 2 is needed, isReady stays true
  // regardless of subsequent loader dispatches.
  const isReady = useMemo(() => {
    if (!base.complete || base.error) return false;
    if (isEmptyArray(extraTypes)) return true;
    return phase2DoneOrSkipped;
  }, [base.complete, base.error, phase2DoneOrSkipped, extraTypes]);

  const summaryDataItem = useMemo(
    () => toBeLoadedResources.find((r) => r.id === SUMMARY_DATA_KEY),
    [toBeLoadedResources],
  );

  const summaryData = useMemo(() => {
    if (!summaryDataItem || !summaryDataItem.data || summaryDataItem.error) return null;
    const keys = Object.keys(summaryDataItem.data);
    const hasAnyUseful = !!keys.find(
      (key) =>
        summaryDataItem.data[key] &&
        (summaryDataItem.data[key].error || !isEmptyArray(summaryDataItem.data[key].responseData)),
    );
    return hasAnyUseful ? summaryDataItem : null;
  }, [summaryDataItem]);

  const allChartData = useMemo(() => {
    if (!summaryData?.data) return null;
    const dataToUse = summaryData?.data;
    const keys = Object.keys(dataToUse);
    const rows = keys.flatMap((key) => {
      const d = dataToUse[key];
      if (!d || isEmptyArray(d.chartData?.data)) return [];
      // console.log("chartData for ", key, d.chartData?.data);
      return d.chartData.data.map((o) => ({
        ...o,
        key,
        [getDisplayQTitle(key)]: !isNaN(o.score) ? Number(o.score) : 0,
      }));
    });
    return rows.sort((a, b) => safeDateMs(a.date) - safeDateMs(b.date));
  }, [summaryData?.data]);

  const reportData = useMemo(() => {
    if (isDemoDataEnabled()) {
      return buildReportData({ summaryData: demoData });
    }
    return buildReportData({
      summaryData: summaryData?.data,
      bundle: state.bundle.entry,
    });
  }, [summaryData?.data, state.bundle.entry]);

  const allScoringSummaryData = useMemo(
    () =>
      Object.keys(summaryData?.data ?? {})
        .filter((key) => !!summaryData?.data[key]?.scoringSummaryData)
        .map((key) => ({
          key,
          ...summaryData?.data[key].scoringSummaryData,
        })),
    [summaryData?.data],
  );

  const chartKeys = useMemo(() => [...new Set(allChartData?.map((o) => getDisplayQTitle(o.key)))], [allChartData]);

  const loaderErrors = useMemo(() => state.loader.filter((r) => r?.error), [state.loader]);

  const errorMessages = useMemo(() => {
    const errors = [];
    if (base.error) errors.push(base.errorMessage);
    if (fatalError) errors.push(fatalError);
    for (const r of loaderErrors) {
      if (r.errorMessage && r.errorMessage.includes(" | ")) {
        const messages = r.errorMessage.split(" | ");
        for (const m of messages) {
          errors.push(`${r.title || r.id}: ${m || "Unknown error"}`);
        }
      } else {
        errors.push(`${r.title || r.id}: ${r.errorMessage || "Unknown error"}`);
      }
    }
    return errors;
  }, [base.error, base.errorMessage, fatalError, loaderErrors]);

  const hasError = errorMessages.length > 0;
  const errorSeverity = fatalError ? "error" : "warning";

  // Sourced directly from reducer state — no memo needed since the reference
  // only changes when the reducer actually updates it.
  const evalData = state.bundle.evalResults;
  const patientBundleEntries = state.bundle.entry;

  // Resources as the server sent them (see util/resources/sectionSources).
  const questionnaireSources = phase1Query.data?.sourceResources;
  const fhirSources = useMemo(
    () => ({
      questionnaires: questionnaireSources ?? [],
      records: patientBundleEntries
        .map((e) => e?.resource ?? e)
        .filter((r) => r && !["Questionnaire", "QuestionnaireResponse"].includes(r.resourceType)),
    }),
    [questionnaireSources, patientBundleEntries],
  );

  const summaryKeys = useMemo(() => Object.keys(base.summaries), [base.summaries]);

  if (isReady) {
    console.log("summaryData ", summaryData);
    console.log("reportData ", reportData);
  }

  return {
    ...evalData,
    isReady,
    errorMessages,
    errorSeverity,
    fatalError,
    hasError,
    summaryError: base.error,
    // to be loaded resources tracking
    toBeLoadedResources,

    // base (phase 1)
    questionnaireList: base.questionnaireList,
    questionnaires: base.questionnaires,
    questionnaireResponses: base.questionnaireResponses,
    summaries: base.summaries,
    summaryKeys,

    // phase 2
    evalData,

    // bundle
    patientBundle: patientBundleEntries,
    fhirSources,

    // summary data
    allScoringSummaryData,

    // chart
    allChartData,
    chartKeys,

    // reportData
    reportData,

    // controls
    refresh,
  };
}

export { reducer, normalizeType, SUMMARY_DATA_KEY, QUESTIONNAIRE_DATA_KEY, QUESTIONNAIRE_RESPONSES_DATA_KEY };
