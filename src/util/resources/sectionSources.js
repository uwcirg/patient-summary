/* ---------------------------------------------
 * The FHIR resources behind a section, as the server sent them
 * --------------------------------------------- */
const QUESTIONNAIRE_TYPES = new Set(["Questionnaire", "QuestionnaireResponse"]);

const uniqueResources = (resources) => {
  const seen = new Set();
  return resources.filter((r) => {
    if (!r?.id) return !!r;
    const key = `${r.resourceType}/${r.id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

/**
 * `data`: the props sections get. Its `fhirSources` (from useFetchResources) holds
 *   questionnaires – Questionnaires, their responses, and Observations turned into responses
 *   records        – every other loaded resource
 * Returns { types, resources }.
 *
 * A section showing only some of a type (`getData`) gets only the resources behind its
 * rows; `getSourceRows(data)` overrides which rows those are. `getLinkedSources(resources,
 * records)` adds resources of other types that the section reads from.
 */
export const getSectionSources = (section, data) => {
  const declared = section?.resources ?? [];
  const { questionnaires = [], records = [] } = data?.fhirSources ?? {};
  let resources;
  if (declared.some((type) => QUESTIONNAIRE_TYPES.has(type))) {
    resources = questionnaires;
  } else {
    resources = records.filter((r) => declared.includes(r?.resourceType));
    const getRows = section?.getSourceRows ?? section?.getData;
    if (getRows) {
      const rows = getRows(data);
      const ids = new Set((Array.isArray(rows) ? rows : []).map((row) => row?.id).filter(Boolean));
      resources = resources.filter((r) => ids.has(r.id));
    }
    if (section?.getLinkedSources) resources = [...resources, ...section.getLinkedSources(resources, records)];
  }
  resources = uniqueResources(resources);
  return { types: [...new Set([...declared, ...resources.map((r) => r.resourceType)])], resources };
};

// Conditions that the Procedures name as their reason.
export const getReasonConditions = (procedures, records) => {
  const ids = new Set(
    procedures.flatMap((p) => p.reasonReference ?? []).map((ref) => String(ref?.reference ?? "").split("/").pop()),
  );
  return records.filter((r) => r?.resourceType === "Condition" && r.id && ids.has(r.id));
};
