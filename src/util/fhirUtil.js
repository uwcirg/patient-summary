import { getEnv, getSectionsToShow, isEmptyArray, isNil, hasValue, isNumber } from "./index.js";
import { DEFAULT_OBSERVATION_CATEGORIES, FLOWSHEET_SYSTEM, LOINC_SYSTEM, SOFT_ERROR_KEY } from "@/consts/index.js";

/*
 * @param client, FHIR client object
 * @param uri, path including search parameters if applicable, e.g. Patient?_sort=_lastUpdated
 * return re-constructed URL string including server url if applicable
 */
function getRequestURL(client, uri = "") {
  if (!client) return uri;
  let serverURL = "";
  if (client && client.state) {
    //e.g. https://backend.uwmedicine.cosri.app/fhir-router/4bc20310-8963-4440-b6aa-627ce6def3b9/
    //e.g. https://launch.smarthealthit.org/v/r4/fhir
    serverURL = client.state.serverUrl;
  }
  if (!serverURL) return "";
  let uriToUse = uri;
  if (uriToUse.startsWith("/")) uriToUse = uri.slice(1);
  return serverURL + (!serverURL.endsWith("/") ? "/" : "") + uriToUse;
}

export function processPage(client, resources = []) {
  return (bundle) => {
    if (bundle && typeof bundle[SOFT_ERROR_KEY] === "string") {
      resources.push(bundle);
      return;
    }
    if (bundle && bundle.link && bundle.link.some((l) => l.relation === "self" && l.url != null)) {
      bundle.link = bundle.link.map((o) => {
        if (!o.url) return o;
        let reuseURL = null;
        try {
          reuseURL = new URL(o.url);
        } catch (e) {
          console.log(`Unable to create URL object for ${o.url}`, e);
          reuseURL = null;
        }
        if (reuseURL) {
          const requestURL = getRequestURL(client, reuseURL.search);
          if (requestURL) o.url = requestURL;
        }
        // if (o.relation === "next")
        //   console.log("Next URL ", o.url)
        return o;
      });
    }
    // Add to the resources
    if (bundle.entry) {
      //prevent addition of null entry
      //each entry is not always wrapped in resource node
      bundle.entry.forEach((e) => {
        if (!e) return true;
        let resource = e.resource ? e.resource : e;
        resources.push(resource);
      });
    }
  };
}

export function getFHIRResourceTypesToLoad() {
  const sections = getSectionsToShow();
  const resourceTypes = sections
    .map((section) => section.resources)
    .filter((resource) => !!resource)
    .flat();
  return [...new Set(resourceTypes)];
}

export function getFHIRResourceQueryParams(resourceType, options) {
  if (!resourceType) return null;
  let paramsObj = {};
  const queryOptions = options ? options : {};
  const envCategory = getEnv("REACT_APP_FHIR_CAREPLAN_CATEGORY");
  const envObCategories = getEnv("REACT_APP_FHIR_OBSERVATION_CATEGORIES");
  const observationCategories = envObCategories ? envObCategories : DEFAULT_OBSERVATION_CATEGORIES;

  switch (String(resourceType).toLowerCase()) {
    case "careplan":
      if (queryOptions.patientId) {
        paramsObj["subject"] = `Patient/${queryOptions.patientId}`;
      }
      if (envCategory) {
        paramsObj["category:text"] = envCategory;
      }
      break;

    case "questionnaire": {
      const list = queryOptions.questionnaireList || [];
      if (!isEmptyArray(list)) {
        if (queryOptions.exactMatchById) {
          // Expect caller to give a single id; we use the first one.
          paramsObj["_id"] = list[0];
        } else {
          paramsObj["name:contains"] = list.join(",");
        }
      }
      break;
    }

    case "observation":
      paramsObj["category"] = observationCategories;
      if (queryOptions.patientId) {
        paramsObj["patient"] = `Patient/${queryOptions.patientId}`;
      }
      break;

    default:
      if (queryOptions.patientId) {
        paramsObj["patient"] = `Patient/${queryOptions.patientId}`;
      }
  }
  return paramsObj;
}

export function getFHIRResourcePath(patientId, resourceType, options) {
  if (!resourceType) return "";
  const { resourcePath } = getFHIRResourcePaths(patientId, [resourceType], options)[0];
  return resourcePath;
}

export function getFHIRResourcePaths(patientId, resourceTypesToLoad, options) {
  if (!patientId) return [];
  if (isEmptyArray(resourceTypesToLoad)) return [];

  return resourceTypesToLoad
    .filter((resource) => !!resource)
    .flatMap((resource) => {
      const resourceLower = String(resource).toLowerCase();

      // SPECIAL CASE: Questionnaire + exactMatchById -> build one path per id
      if (resourceLower === "questionnaire" && options?.exactMatchById && !isEmptyArray(options.questionnaireList)) {
        return options.questionnaireList.map((qid) => {
          let path = `/${resource}`;
          const paramsObj = getFHIRResourceQueryParams(resource, {
            ...options,
            questionnaireList: [qid], // single id
            patientId,
          });

          if (paramsObj && !isEmptyArray(Object.keys(paramsObj))) {
            const searchParams = new URLSearchParams(paramsObj);
            if (Array.from(searchParams).length) {
              path += "?" + searchParams.toString();
            }
          }

          return {
            resourceType: resource,
            resourcePath: path,
          };
        });
      }

      // default behavior for everything else
      let path = `/${resource}`;
      const paramsObj = getFHIRResourceQueryParams(resource, {
        ...(options ? options : {}),
        patientId,
      });

      if (paramsObj && !isEmptyArray(Object.keys(paramsObj))) {
        const searchParams = new URLSearchParams(paramsObj);
        if (searchParams && Array.from(searchParams).length) {
          path = path + "?" + searchParams.toString();
        }
      }

      return {
        resourceType: resource,
        resourcePath: path,
      };
    });
}

export function getResourcesByResourceType(patientBundle, resourceType) {
  if (isEmptyArray(patientBundle)) return null;
  if (!resourceType) return patientBundle;
  return patientBundle
    .filter((item) => {
      if (item.resource) return String(item.resource.resourceType).toLowerCase() === String(resourceType).toLowerCase();
      return String(item.resourceType).toLowerCase() === String(resourceType).toLowerCase();
    })
    .map((item) => (item.resource ? item.resource : item));
}

export function getResourceTypesFromResources(resources) {
  if (!resources) return [];
  return [...new Set(resources.map((o) => (o.resource ? o.resource.resourceType : o.resourceType)))];
}

export function getQuestionnairesByCarePlan(arrCarePlans) {
  if (isEmptyArray(arrCarePlans)) return [];
  let activities = [];
  arrCarePlans.forEach((item) => {
    if (item.resource.activity) {
      activities = [...activities, ...item.resource.activity];
    }
  });
  let qList = [];
  activities.forEach((a) => {
    if (a.detail && a.detail.instantiatesCanonical && a.detail.instantiatesCanonical.length) {
      const qId = a.detail.instantiatesCanonical[0].split("/")[1];
      if (qId && qList.indexOf(qId) === -1) qList.push(qId);
    }
  });
  return qList;
}

export function getFhirResourcesFromQueryResult(result) {
  let bundle = [];
  if (!result) return [];
  if (result.resourceType === "Bundle" && !isEmptyArray(result.entry)) {
    result.entry.forEach((o) => {
      if (o && o.resource) bundle.push({ resource: o.resource });
    });
  } else if (Array.isArray(result)) {
    result.forEach((o) => {
      if (o.resourceType) bundle.push({ resource: o });
    });
  } else {
    bundle.push({ resource: result });
  }
  return bundle;
}

export function normalizeLinkId(id) {
  return (id ?? "").toString().trim().replace(/^\//, "");
}
export function conceptCode(c) {
  if (!c || isEmptyArray(c.coding)) return null;
  const codings = c.coding;
  for (let i = 0; i < codings.length; i++) {
    const code = codings[i]?.code ?? (codings[i]?.code?.value ? codings[i]?.code?.value : null);
    if (code) return code;
  }
  return null;
}

export function conceptText(c) {
  if (!c) return null;
  if (typeof c.text === "string" && c.text.trim()) return c.text;
  if (c.text?.value) return c.text.value;
  if (c.code?.text) return c.code.text;
  const codings = !isEmptyArray(c.coding) ? c.coding : [];
  for (let i = 0; i < codings.length; i++) {
    const d = codings[i]?.display ?? (codings[i]?.display?.value ? codings[i]?.display?.value : "");
    if (d) return d;
  }
  for (let i = 0; i < codings.length; i++) {
    const code = codings[i]?.code ?? (codings[i]?.code?.value ? codings[i]?.code?.value : "");
    if (code) return code;
  }
  return null;
}

/**
 * linkId equality with optional matching mode
 * @param {'strict'|'fuzzy'} mode
 */
export function linkIdEquals(a, b, mode = "fuzzy") {
  const A = normalizeLinkId(a);
  const B = normalizeLinkId(b);
  if (mode === "strict") return A === B;
  return A && B && (A.includes(B) || B.includes(A));
}

// ---------- ranges / display ----------
export function getReferenceRangeDisplay(ranges = []) {
  if (isEmptyArray(ranges)) return null;
  const r = ranges[0];
  const low = r?.low,
    high = r?.high;
  if (low?.value != null && high?.value != null) {
    const unit = low.unit ?? low.code ?? high.unit ?? high.code ?? "";
    return `${low.value}–${high.value} ${unit}`.trim();
  }
  if (low?.value != null) return `≥${low.value} ${low.unit ?? low.code ?? ""}`.trim();
  if (high?.value != null) return `≤${high.value} ${high.unit ?? high.code ?? ""}`.trim();
  return r?.text ?? null;
}

export function formatValueQuantity({ value, unit }, fallbackText) {
  if (!isNil(value)) return unit ? `${value} ${unit}` : String(value);
  return !isNil(fallbackText) ? String(fallbackText) : null;
}

const qty = (q) => (q?.value == null ? "" : `${q.value}${(q.unit ?? q.code) ? " " + (q.unit ?? q.code) : ""}`);

export function getValueText(O) {
  if (!O) return null;
  if (!isNil(O.valueCodeableConcept)) return conceptText(O.valueCodeableConcept);
  if (!isNil(O.valueString)) return String(O.valueString);
  if (!isNil(O.valueInteger)) return String(O.valueInteger);
  if (!isNil(O.valueDecimal)) return String(O.valueDecimal); // not in R4 Observation; kept for older data
  if (!isNil(O.valueBoolean)) return O.valueBoolean ? "Yes" : "No";
  if (!isNil(O.valueDateTime)) return String(O.valueDateTime);
  if (!isNil(O.valueDate)) return String(O.valueDate);
  if (!isNil(O.valueTime)) return String(O.valueTime);
  if (!isNil(O.valueRange)) {
    const { low, high } = O.valueRange;
    if (low?.value != null && high?.value != null) return `${low.value}–${qty(high)}`;
    if (low?.value != null) return `≥ ${qty(low)}`;
    if (high?.value != null) return `≤ ${qty(high)}`;
  }
  if (!isNil(O.valueRatio)) {
    const { numerator: n, denominator: d } = O.valueRatio;
    if (n?.value != null) return d?.value != null ? `${qty(n)} / ${qty(d)}` : qty(n);
  }
  if (!isNil(O.valuePeriod)) {
    const { start, end } = O.valuePeriod;
    if (start || end) return `${start ?? "?"} – ${end ?? "ongoing"}`;
  }
  if (!isNil(O.valueSampledData)) return "Waveform data"; // not readable as text; link to a viewer if needed
  if (!isNil(O.dataAbsentReason)) return `No result: ${conceptText(O.dataAbsentReason) ?? "reason not given"}`;
  if (O.value && typeof O.value !== "object") return String(O.value);
  return null;
}

export const getValueFromResource = (resourceItem) => {
  const n = resourceItem?.valueQuantity ? Number(resourceItem?.valueQuantity?.value ?? undefined) : undefined;
  if (isFinite(n)) {
    return {
      valueQuantity: resourceItem["valueQuantity"],
    };
  }
  const key = [
    "valueCodeableConcept",
    "valueCoding",
    "valueString",
    "valueDecimal",
    "valueInteger",
    "valueDate",
    "valueDateTime",
    "valueBoolean",
    "valueReference",
    "valueUri",
  ].find((k) => !isNil(resourceItem?.[k]));

  return key ? { [key]: resourceItem[key] } : undefined;
};

export function getValueBlockFromQuantity(O) {
  if (!O) return { value: null, unit: null };
  const q = O.valueQuantity ?? (O.value && typeof O.value === "object" && "value" in O.value ? O.value : null);
  if (!q) return { value: null, unit: null };
  return { value: q.value ?? null, unit: q.unit ?? q.code ?? null };
}

export function getValueDisplayWithRef(valueStr, rangeSummary) {
  if (!valueStr && rangeSummary) return `(ref ${rangeSummary})`;
  if (valueStr && rangeSummary) return `${valueStr} (ref ${rangeSummary})`;
  return valueStr ?? null;
}

export function getComponentValues(components = []) {
  const list = !isEmptyArray(components) ? components : [];
  return list.map((c) => {
    const text = conceptText(c.code);

    const q = c.valueQuantity ?? (c.value && typeof c.value === "object" && "value" in c.value ? c.value : null);
    const value = q?.value ?? null;
    const unit = c.valueCodeableConcept ? null : q ? (q.unit ?? q.code ?? null) : null;

    let valueText = null;
    if (c.valueCodeableConcept) valueText = conceptText(c.valueCodeableConcept);
    else {
      valueText = getValueText(c);
    }

    const referenceRange = c.referenceRange ?? [];
    const referenceRangeSummary = getReferenceRangeDisplay(referenceRange);
    const displayValue = formatValueQuantity({ value, unit }, valueText);
    const displayValueWithRef = getValueDisplayWithRef(displayValue, referenceRangeSummary);

    return {
      text,
      value,
      valueText,
      unit,
      interpretation: conceptText(c.interpretation?.[0]) ?? null,
      interpretationCode: conceptCode(c.interpretation?.[0]) ?? null,
      loincCodes: conceptLoincCodes(c.code),
      referenceRange,
      referenceRangeSummary,
      displayValue,
      displayValueWithRef,
    };
  });
}

export function getDefaultQuestionItemText(linkId, index) {
  if (!linkId) return "";
  const codeBit = String(linkId).match(/(\d+-\d)$/)?.[1]; // grabs "44250-9" if present
  if (!codeBit || !isNumber(index)) return "";
  return (isNumber(index) ? `Question ${index}` : "") + (codeBit ? " " + codeBit : "");
}

export function getQuestionnaireItemByLinkId(questionnaire, linkId, mode = "strict") {
  if (!questionnaire) return null;
  if (isEmptyArray(questionnaire.item)) return null;
  return questionnaire.item?.find((o) => linkIdEquals(o.linkId, linkId, mode));
}

export function makeQuestionItem(linkId, text, answerOptions) {
  return {
    linkId: normalizeLinkId(linkId),
    type: !isEmptyArray(answerOptions) ? getQuestionItemType(answerOptions[0]) : "string",
    text: text,
    ...(!isEmptyArray(answerOptions) ? { answerOption: answerOptions } : {}),
  };
}

// infer a sensible FHIR item.type from one example answer option
export function getQuestionItemType(answerOption) {
  if (!answerOption) return "string";
  const key = Object.keys(answerOption).find((k) => k.startsWith("value"));
  return key ? key.slice(5).replace(/^[A-Z]/, (c) => c.toLowerCase()) : "string";
}

export const getFlowsheetSystem = () => {
  const envSystem = getEnv("REACT_APP_FLOWSHEET_SYSTEM");
  if (envSystem) return String(envSystem).trim();
  return FLOWSHEET_SYSTEM;
};

export const getFlowsheetIdFromOb = (item) => {
  const coding = item?.code?.coding;
  if (!coding) return null;
  const matchIds = getFlowsheetCodeIds();
  return coding.find((c) => matchIds.indexOf(c.code) !== -1)?.code;
};

export function getCodeableCodesFromObservation(obResources) {
  if (isEmptyArray(obResources)) return [];
  const matches = [];

  for (const obs of obResources) {
    if (!obs?.code?.coding) continue;

    for (const coding of obs.code.coding) {
      if (coding.code) {
        matches.push(coding.code);
      }
    }
  }

  return [...new Set(matches)];
}

export function getValidObservationsForQRs(obResources) {
  const systemCodes = getFlowsheetCodeIds();
  const flowsheetSystemKeys = [
    getFlowsheetSystem() ?? LOINC_SYSTEM,
    "flowsheetId",
    "flowsheet-id",
    "flowsheetCode",
    "flowsheet-code",
    "flowsheetIdentifier",
    "flowsheet-identifier",
  ];
  if (!isEmptyArray(systemCodes))
    return (
      obResources?.filter((o) =>
        o.code?.coding?.find(
          (item) => systemCodes.indexOf(item.code) !== -1 || flowsheetSystemKeys.includes(item.system),
        ),
      ) ?? []
    );
  return obResources?.filter((o) => o.code?.coding?.find((item) => flowsheetSystemKeys.includes(item.system))) ?? [];
}

export function getFlowsheetCodeIds() {
  const systemCodes = getEnv("REACT_APP_FLOWSHEET_CODE_IDS");
  if (systemCodes)
    return systemCodes
      .split(",")
      .filter((item) => hasValue(item))
      .map((item) => normalizeLinkId(item));
  return [];
  // return FLOWSHEET_CODE_IDS;
}

export function getFlowSheetObservationURLS(patientId) {
  if (!patientId) return [];
  const codeIds = getFlowsheetCodeIds();
  const queryCodes = codeIds?.map(encodeURIComponent)?.join(",");
  if (queryCodes) return [`Observation?patient=${patientId}&code=${queryCodes}`];
  return [`Observation?patient=${patientId}`];
}
export const codeableConceptText = (cc) =>
  cc?.text || cc?.coding?.find((c) => c.display)?.display || cc?.coding?.[0]?.code || "";

// LOINC codes of a CodeableConcept. A coding without a system is accepted;
// codings from other systems (e.g. Epic local codes) are not, so they can't collide.
export const conceptLoincCodes = (concept) =>
  (Array.isArray(concept?.coding) ? concept.coding : [])
    .filter((c) => c?.code && (!c.system || c.system === LOINC_SYSTEM))
    .map((c) => c.code);

/**
 * Codes on a processed row or component, or on a raw resource. Reads `loincCodes`
 * (added by Observation.toObj / getComponentValues), then `codes`, then `code`.
 * Each may be a string, an array of strings, codings ({ code }) or
 * CodeableConcepts ({ coding: [...] }).
 */
export function getItemCodes(item) {
  const raw = item?.loincCodes ?? item?.codes ?? item?.code;
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  return list
    .flatMap((entry) => {
      if (typeof entry === "string") return [entry];
      if (Array.isArray(entry?.coding)) return entry.coding.map((c) => c?.code);
      return [entry?.code];
    })
    .filter(Boolean);
}
