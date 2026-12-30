import React, { lazy, Suspense } from "react";
import BallotIcon from "@mui/icons-material/Ballot";
import MedicalInformationIcon from "@mui/icons-material/MedicalInformationOutlined";
import HealingIcon from "@mui/icons-material/HealingOutlined";
import FactCheckIcon from "@mui/icons-material/FactCheckOutlined";
import SummarizeIcon from "@mui/icons-material/SummarizeOutlined";
import MedicationIcon from "@mui/icons-material/MedicationOutlined";
import DashboardIcon from "@mui/icons-material/DashboardOutlined";
import MonitorHeartIcon from "@mui/icons-material/MonitorHeartOutlined";
import AllergyIcon from "@mui/icons-material/LocalFloristOutlined";
import VaccinesIcon from "@mui/icons-material/VaccinesOutlined";
import DescriptionIcon from "@mui/icons-material/DescriptionOutlined";
import ScienceIcon from "@mui/icons-material/ScienceOutlined";
import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { getEnv, isEmptyArray } from "@util";
import Loader from "@components/Loader";
import { SUMMARY_HISTORY_COUNT, SUMMARY_ITEM_COUNT } from "@/consts";
import AllergyIntolerance from "@/models/AllergyIntolerance";
import { summarizeCurrent } from "@/util/resources/currentRecords";
import { groupObservations, hasMoreResults, summarizeTests } from "@/util/resources/observationGroups";
import Procedure, { PROCEDURE_GROUPS, procedurePrintText } from "@/models/Procedure";
import Immunization, { immunizationPrintDetail, vaccinePrintText } from "@/models/Immunization";
import { getReasonConditions } from "@/util/resources/sectionSources";
import { buildVitalsSummary } from "@/util/resources/vitalsSummary";
import DocumentReference, { documentPrintText } from "@/models/DocumentReference";

const renderLoader = (isFullScreen) => (
  <Loader message="Loading Section ..." variant={isFullScreen ? "fullScreen" : "inline"}></Loader>
);
const ScoreSummary = lazy(() => import("../components/sections/ScoringSummary"));
const ChartSummary = lazy(() => import("../components/graphs/SummaryChart"));
const renderScoringSummary = ({ allScoringSummaryData, allChartData, chartKeys }) => {
  return (
    <Suspense fallback={renderLoader()}>
      <Stack
        spacing={1}
        direction={`${!isEmptyArray(allChartData) && allChartData.length < 20 ? "row" : "column"}`}
        className="score-summary-wrapper"
        sx={[
          {
            alignItems: "top",
            flexWrap: "wrap",
          },
          (theme) => ({
            gap: theme.spacing(1),
            marginLeft: theme.spacing(1),
            marginRight: theme.spacing(1),
          }),
        ]}
      >
        {!isEmptyArray(allChartData) && chartKeys.length > 1 && (
          <Box
            sx={{
              flex: {
                xs: "auto",
                sm: "auto",
                md: "auto",
                lg: 2,
              },
              width: "100%",
            }}
            className="chart-container-wrapper"
          >
            <ChartSummary data={allChartData} keys={chartKeys}></ChartSummary>
          </Box>
        )}
        <Box
          sx={{
            flex: {
              xs: "auto",
              sm: "auto",
              md: "auto",
              lg: 2.5,
            },
          }}
        >
          <ScoreSummary data={allScoringSummaryData} disableLinks={true}></ScoreSummary>
        </Box>
      </Stack>
    </Suspense>
  );
};
const ProReport = lazy(() => import("../components/sections/PROReport"));
const renderProReport = (props) => {
  return (
    <Suspense fallback={renderLoader(true)}>
      <ProReport {...props}></ProReport>
    </Suspense>
  );
};

const ResponseSummaries = lazy(() => import("../components/sections/ResponseSummaries"));
const renderResponseSummaries = (props) => {
  return <Suspense fallback={renderLoader()}>{<ResponseSummaries {...props}></ResponseSummaries>}</Suspense>;
};

// ---------------------------------------------------------------------------
// Table sections
//   A section with a `table` field is rendered by the generic ResourceTable.
//   table.columns         – DataTable column defs. Use `renderer: "<key>"` for a
//                           shared cell renderer in ResourceTable (statusChip,
//                           observationValue), or `render: (row) => …` for a one-off.
//   table.defaultOrderBy  – field to sort by initially
//   table.defaultOrder    – "asc" | "desc"
//   table.emptyMessage    – text of the no-data Alert
//   table.emptyClassName  – class on the no-data Alert
//   getData(props)        – optional; picks/shapes the rows from the fetched
//                           resources. Defaults to every type in `resources`,
//                           merged.
//   getView(rows, props)  – optional; what the section's own component renders, as props
//                           (e.g. rows in groups). The grouping rules are in the models.
//                           Return the same arrays for the same rows (the models cache
//                           them), so tables don't sort again on every render.
//   getSummaryView(rows, props) – optional; the same for its `summaryComponent`, when different.
//   getCount(rows, props) – optional; number shown next to the title in the section list and
//                           Summary card, when it isn't the number of rows.
//   showNavCount – false hides the number in the section list (shown by default). For the
//                           Summary card, use `summary.showCount`.
//   getSourceRows, getLinkedSources, hideSource – optional; for the "FHIR source" line
//                           under the section. See util/resources/sectionSources.
// ---------------------------------------------------------------------------

// Merges the lists for several resource types. `new Set([...obj])` would throw if a
// list were an `{ error }` object, so non-arrays are skipped; if every list failed,
// the first error is returned so ResourceTable can show it.
// A single list is returned as is (same reference), so the useMemo hooks in
// ResourceTable and DataTable don't re-run, and re-sort, on every render.
const mergeResources = (...lists) => {
  const arrays = lists.filter(Array.isArray);
  if (!arrays.length) return lists.find((list) => list?.error) ?? [];
  if (arrays.length === 1) return arrays[0];
  return [...new Set(arrays.flat())].filter(Boolean);
};

const getSectionData = (section, props) =>
  section.getData ? section.getData(props) : mergeResources(...(section.resources ?? []).map((type) => props?.[type]));

const ResourceTable = lazy(() => import("../components/ResourceTable"));
const renderTableSection = (section, props) => (
  <Suspense fallback={renderLoader()}>
    <ResourceTable data={getSectionData(section, props)} {...section.table}></ResourceTable>
  </Suspense>
);

// Components of sections with a `getView` or `getSummaryView` only render what they are
// given: the view of their rows (or `error`, when loading them failed) and settings
// from their `table`.
// `compact`: the version for a Summary card, which gets `getSummaryView` if there is one.
const renderSectionView = (Component, sectionId, props, compact = false) => {
  const section = sectionDefinitions.find((s) => s.id === sectionId);
  const rows = getSectionData(section, props);
  const toView = (compact && section.getSummaryView) || section.getView;
  const view = rows?.error ? { error: rows.error } : toView(rows, props);
  const { emptyMessage, emptyClassName } = section.table ?? {};
  const settings = compact ? { emptyMessage, emptyClassName } : section.table;
  return (
    <Suspense fallback={renderLoader()}>
      <Component {...settings} {...view}></Component>
    </Suspense>
  );
};

const VitalsOverview = lazy(() => import("../components/sections/VitalsOverview"));
const ConditionList = lazy(() => import("../components/sections/Conditions/ConditionList"));
const Allergies = lazy(() => import("../components/sections/Allergies"));
const AllergyList = lazy(() => import("../components/sections/Allergies/AllergyList"));
const MedicationList = lazy(() => import("../components/sections/Medications/MedicationList"));
const Procedures = lazy(() => import("../components/sections/Procedures"));
const ProcedureList = lazy(() => import("../components/sections/Procedures/ProcedureList"));
const ObservationList = lazy(() => import("../components/sections/Observations/ObservationList"));
const Immunizations = lazy(() => import("../components/sections/Immunizations"));
const ImmunizationList = lazy(() => import("../components/sections/Immunizations/ImmunizationList"));
const Documents = lazy(() => import("../components/sections/DocumentReferences"));
const DocumentList = lazy(() => import("../components/sections/DocumentReferences/DocumentList"));

const Summary = lazy(() => import("../components/sections/Summary"));
const DEFAULT_RESOURCES = ["Questionnaire", "QuestionnaireResponse"];

// Onset and, for conditions that are no longer active, abatement date.
const conditionDatesText = (row) =>
  [
    row.onsetDateTime && `Onset: ${row.onsetDateTime}`,
    row.abatementLabel && row.abatementDateTime && `${row.abatementLabel}: ${row.abatementDateTime}`,
  ]
    .filter(Boolean)
    .join(" · ");

// Every vital-signs reading, listed under the cards of the full Vitals section.
const VITALS_READINGS_TABLE = {
  columns: [
    { title: "ID", field: "id", hidden: true },
    { title: "Date", field: "dateText", emptyValue: "--", cellStyle: { minWidth: { lg: 120 } } },
    { title: "Vital sign", field: "displayText", emptyValue: "--" },
    // resultText is plain text, used for sorting/search; the cell renders ObservationValue
    { title: "Result", field: "resultText", renderer: "observationValue" },
  ],
  defaultOrderBy: "dateText",
  defaultOrder: "desc",
};

const sectionDefinitions = [
  {
    id: "scoreSummary",
    title: "Score Summary",
    resources: DEFAULT_RESOURCES,
    icon: (props) => <SummarizeIcon fontSize="medium" color="primary" {...props}></SummarizeIcon>,
    component: (props) => renderScoringSummary(props),
    getCount: (rows, props) => props?.allScoringSummaryData?.length ?? 0,
    // summary: { order: 2, fullWidth: true },
    //default: true,
  },
  {
    id: "proReport",
    title: "PRO Report",
    resources: DEFAULT_RESOURCES,
    icon: (props) => <BallotIcon fontSize="medium" color="primary" {...props}></BallotIcon>,
    component: (props) => renderProReport(props),
    showNavCount: false, // a report, not a list
    standalone: true,
    default: true,
  },
  {
    id: "questionnaireResponses",
    title: "Questionnaire Responses",
    resources: DEFAULT_RESOURCES,
    icon: (props) => <BallotIcon fontSize="medium" color="primary" {...props}></BallotIcon>,
    component: (props) => renderResponseSummaries(props),
    // Questionnaires with at least one response.
    getCount: (rows, props) =>
      Object.values(props?.summaries ?? {}).filter((summary) => summary?.responseData?.length).length,
    //summary: { order: 3, fullWidth: true },
    //default: true,
  },
  {
    id: "vitalsOverview",
    title: "Vitals Overview",
    showNavCount: false,
    resources: ["Observation"],
    icon: (props) => <MonitorHeartIcon fontSize="medium" color="primary" {...props}></MonitorHeartIcon>,
    // Every vital-signs reading. The cards look for the main vitals in all Observations.
    getData: (props) => groupObservations(props?.Observation).vitals,
    getSourceRows: (props) => {
      const { vitals } = groupObservations(props?.Observation);
      const shown = buildVitalsSummary(props?.Observation).flatMap((v) => [v.latest, v.previous]);
      return [...(Array.isArray(vitals) ? vitals : []), ...shown];
    },
    getView: (rows, props) => ({
      vitals: buildVitalsSummary(props?.Observation),
      readings: rows,
      table: VITALS_READINGS_TABLE,
    }),
    getSummaryView: (rows, props) => ({ vitals: buildVitalsSummary(props?.Observation), readings: rows }),
    component: (props) => renderSectionView(VitalsOverview, "vitalsOverview", props),
    // In the Summary: the cards only, with "View all" when there are readings they don't show.
    summaryComponent: (props) => renderSectionView(VitalsOverview, "vitalsOverview", props, true),
    summaryHasMore: (rows, props) => {
      const shown = new Set(buildVitalsSummary(props?.Observation).flatMap((v) => [v.latest?.id, v.previous?.id]));
      return rows.some((row) => !shown.has(row.id));
    },
    // No `limit` here: the comparison needs the previous reading of each vital. If
    // Summary trims Observations to the newest N (observations section, limit 200),
    // a long lab history can push older vitals out — check how the limit is applied.
    summary: { order: 0, fullWidth: true, showCount: false },
    //default: true,
  },
  {
    id: "conditions",
    title: "Conditions",
    resources: ["Condition"],
    icon: (props) => <MedicalInformationIcon fontSize="medium" color="primary" {...props}></MedicalInformationIcon>,
    table: {
      columns: [
        { title: "ID", field: "id", hidden: true },
        { title: "Date", field: "recordedDate", cellStyle: { minWidth: { lg: 120 } } },
        {
          title: "Condition",
          field: "condition",
          sortField: "condition",
          printValue: (row) => [row.condition, conditionDatesText(row)].filter(Boolean).join(" - "),
          render: (row) => {
            if (!row.condition) return "--";
            return (
              <Stack direction="column" spacing={1} sx={{ alignItems: "flex-start" }}>
                <Typography component="span" variant="body2" sx={{ fontWeight: 500, lineHeight: 1.5 }}>
                  {row.condition}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {conditionDatesText(row)}
                </Typography>
              </Stack>
            );
          },
        },
        // { title: "Onset Date", field: "onsetDateTime" },
        { title: "Status", field: "clinicalStatus", sortField: "statusRank", emptyValue: "--", renderer: "statusChip" },
      ],
      defaultOrderBy: "statusOrder",
      defaultOrder: "asc",
      emptyMessage: "No recorded condition",
      emptyClassName: "condition-no-data",
    },
    getSummaryView: (rows) => summarizeCurrent(rows),
    summaryComponent: (props) => renderSectionView(ConditionList, "conditions", props, true),
    // The list only counts past records.
    summaryHasMore: (rows) => summarizeCurrent(rows).past > 0,
    summary: { order: 1 },
    //default: true,
  },
  {
    id: "allergies",
    title: "Allergies",
    resources: ["AllergyIntolerance"],
    icon: (props) => <AllergyIcon fontSize="medium" color="primary" {...props}></AllergyIcon>,
    // No getData: FhirResultBuilder already turns AllergyIntolerance resources into rows
    // (AllergyIntolerance.build, most dangerous first), so props.AllergyIntolerance is used as is.
    table: {
      columns: [
        { title: "ID", field: "id", hidden: true },
        { title: "Date", field: "dateText", emptyValue: "--", cellStyle: { minWidth: { lg: 120 } } },
        {
          title: "Allergen",
          field: "substance",
          renderer: "allergenCell",
          printValue: (row) =>
            [row.substance ?? "Unknown allergen", row.typeLabel, row.isUnconfirmed ? "unconfirmed" : null]
              .filter(Boolean)
              .join(" · "),
        },
        // Sorting by Reaction / Criticality puts the most severe first when ascending.
        {
          title: "Reaction",
          field: "reactionText",
          sortField: "severityRank",
          emptyValue: "--",
          renderer: "reactionCell",
        },
        // {
        //   title: "Criticality",
        //   field: "criticality",
        //   sortField: "criticalityRank",
        //   emptyValue: "--",
        //   renderer: "criticalityChip",
        //   printValue: (row) =>
        //     ({ high: "High", low: "Low", "unable-to-assess": "Unable to assess" })[row.criticality] ?? null,
        // },
        // { title: "Category", field: "category", emptyValue: "--" },
        // Only in the inactive group, where the status varies (Inactive, Resolved, Refuted).
        { title: "Status", field: "statusText", emptyValue: "--", renderer: "statusChip", inactiveOnly: true },
      ],
      // Each row's arrow opens its details (type, category, criticality, onset, notes, ...).
      detailRenderer: "allergyDetails",
      detailLabel: (row) => `Show details for ${row.substance ?? "this allergy"}`,
      // riskRank isn't a column: current first, then criticality, severity, category.
      defaultOrderBy: "riskRank",
      defaultOrder: "asc",
      // An empty list means nothing is recorded, not "no known allergies".
      emptyMessage: "No recorded allergy",
      emptyClassName: "allergy-no-data",
    },
    getView: (rows) => AllergyIntolerance.group(rows),
    // Without statements such as "No known allergies", which are rows too.
    getCount: (rows) => {
      const { active, inactive } = AllergyIntolerance.group(rows);
      return active.length + inactive.length;
    },
    component: (props) => renderSectionView(Allergies, "allergies", props),
    // Compact list for the Summary card (see the Summary notes below).
    summaryComponent: (props) => renderSectionView(AllergyList, "allergies", props, true),
    // The list only counts inactive records.
    summaryHasMore: (rows) => AllergyIntolerance.group(rows).inactive.length > 0,
    summary: { order: 2, limit: 200 },
    //default: true,
  },
  {
    id: "medications",
    title: "Medications",
    // More than one resource type in a single section:
    resources: ["MedicationRequest", "MedicationStatement"],
    icon: (props) => <MedicationIcon fontSize="medium" color="primary" {...props}></MedicationIcon>,
    table: {
      columns: [
        { title: "ID", field: "id", hidden: true },
        { title: "Date", field: "dateText", emptyValue: "--", cellStyle: { minWidth: { lg: 120 } } },
        {
          title: "Medication",
          field: "displayText",
          printValue: (row) => [row.displayText, row.dosage].filter(Boolean).join(" - "),
          render: (row) => (
            <Stack direction="column" spacing={0.5} sx={{ alignItems: "flex-start" }}>
              <Typography component="span" variant="body2" sx={{ fontWeight: 500, lineHeight: 1.5 }}>
                {row.displayText}
              </Typography>
              {row.dosage && (
                <Typography variant="caption" color="text.secondary">
                  {row.dosage}
                </Typography>
              )}
            </Stack>
          ),
        },
        // { title: "Source", field: "sourceLabel", emptyValue: "--" },
        // Sorting by Status uses the clinical order (active, on hold, ... stopped), not A–Z.
        { title: "Status", field: "status", sortField: "statusRank", emptyValue: "--", renderer: "statusChip" },
      ],
      // Each row's arrow opens its details (reason, requester).
      detailRenderer: "medicationDetails",
      detailLabel: (row) => `Show details for ${row.displayText ?? "this medication"}`,
      printDetail: (row) =>
        [row.reasonText && `Reason: ${row.reasonText}`, row.requester && `Requester: ${row.requester}`]
          .filter(Boolean)
          .join(" · "),
      // statusOrder isn't a column: active first, then newest first within each status.
      defaultOrderBy: "statusOrder",
      defaultOrder: "asc",
      emptyMessage: "No recorded medication",
      emptyClassName: "medication-no-data",
    },
    getSummaryView: (rows) => summarizeCurrent(rows),
    summaryComponent: (props) => renderSectionView(MedicationList, "medications", props, true),
    // The list only counts past records.
    summaryHasMore: (rows) => summarizeCurrent(rows).past > 0,
    // No limit: it would make the count of past medications too low.
    summary: { order: 3 },
    //default: true,
  },
  {
    id: "immunizations",
    title: "Immunizations",
    resources: ["Immunization"],
    icon: (props) => <VaccinesIcon fontSize="medium" color="primary" {...props}></VaccinesIcon>,
    // No getData: FhirResultBuilder turns Immunization resources into dose rows
    // (Immunization.build); the section groups them into one row per vaccine.
    table: {
      // Columns describe the per-vaccine rows from Immunization.group().
      columns: [
        { title: "ID", field: "id", hidden: true },
        { title: "Vaccine", field: "label", renderer: "vaccineCell", printValue: vaccinePrintText },
        {
          title: "Last dose",
          field: "lastDoseText",
          sortField: "lastDoseTime",
          emptyValue: "--",
          cellStyle: { minWidth: { lg: 120 } },
        },
        { title: "Doses", field: "doseCount" },
      ],
      // Each row's arrow opens every dose with its details (lot, site, given by, ...).
      detailRenderer: "immunizationDoses",
      detailLabel: (row) => `Show doses for ${row.label}`,
      printDetail: immunizationPrintDetail,
      defaultOrderBy: "label",
      defaultOrder: "asc",
      emptyMessage: "No recorded immunization",
      emptyClassName: "immunization-no-data",
    },
    getView: (rows) => ({ groups: Immunization.group(rows) }),
    getCount: (rows) => Immunization.group(rows).length, // vaccines, as listed; the rows are doses
    component: (props) => renderSectionView(Immunizations, "immunizations", props),
    summaryComponent: (props) => renderSectionView(ImmunizationList, "immunizations", props, true),
    // No summaryHasMore: the list has every vaccine, and its arrows open every dose.
    // No count: it would be the number of doses, while the list has one line per vaccine.
    summary: { order: 4, showCount: false },
    //default: true,
  },
  {
    id: "procedures",
    title: "Procedures",
    resources: ["Procedure"],
    getLinkedSources: getReasonConditions,
    icon: (props) => <HealingIcon fontSize="medium" color="primary" {...props}></HealingIcon>,
    // No getData: FhirResultBuilder already turns Procedure resources into rows
    // (Procedure.build, with the bundle's Conditions naming linked reasons), so
    // props.Procedure is used as is.
    table: {
      columns: [
        { title: "ID", field: "id", hidden: true },
        {
          title: "Date",
          field: "performedText",
          sortField: "sortTime",
          emptyValue: "--",
          cellStyle: { minWidth: { lg: 120 } },
        },
        { title: "Procedure", field: "name", renderer: "procedureCell", printValue: procedurePrintText },
        // { title: "Body site", field: "bodySiteText", emptyValue: "--" },
        // Partial dates ("2005", "Age 12") are shown as recorded; sorting uses sortTime.
        { title: "Reason", field: "reasonText", emptyValue: "--" },
      ],
      // Each row's arrow opens its details (body site, performer, outcome, devices, ...).
      detailRenderer: "procedureDetails",
      detailLabel: (row) => `Show details for ${row.name ?? "this procedure"}`,
      // orderTime isn't a column: planned / in progress first, then newest first.
      defaultOrderBy: "orderTime",
      defaultOrder: "desc",
      emptyMessage: "No recorded procedure",
      emptyClassName: "procedure-no-data",
    },
    getView: (rows) => ({ ...Procedure.group(rows), titles: PROCEDURE_GROUPS }),
    getSummaryView: (rows) => ({ ...Procedure.forSummary(rows), titles: PROCEDURE_GROUPS }),
    component: (props) => renderSectionView(Procedures, "procedures", props),
    summaryComponent: (props) => renderSectionView(ProcedureList, "procedures", props, true),
    // The list only counts routine procedures, those over the limit and, for a
    // repeated procedure, its oldest records.
    summaryHasMore: (rows) => {
      const { surgical, clinical, more, routine } = Procedure.forSummary(rows);
      return (
        more > 0 || routine > 0 || [...surgical, ...clinical].some((r) => r.earlier.length > SUMMARY_HISTORY_COUNT)
      );
    },
    // No count: it would be the number of records, while the list has one line per procedure.
    summary: { order: 5, showCount: false },
    //default: true,
  },
  {
    // Results with their flag (High, Low, ...) and reference range, when recorded.
    // TODO: organize these by panels   
    id: "labs",
    title: "Laboratory Results",
    resources: ["Observation"],
    getData: (props) => groupObservations(props?.Observation).laboratory,
    icon: (props) => <ScienceIcon fontSize="medium" color="primary" {...props}></ScienceIcon>,
    table: {
      columns: [
        { title: "ID", field: "id", hidden: true },
        { title: "Date", field: "dateText", emptyValue: "--", cellStyle: { minWidth: { lg: 120 } } },
        { title: "Test", field: "displayText", emptyValue: "--" },
        // resultText is plain text, used for sorting/search; the cell renders ObservationValue
        { title: "Result", field: "resultText", renderer: "observationValue" },
      ],
      defaultOrderBy: "dateText",
      defaultOrder: "desc",
      emptyMessage: "No recorded laboratory result",
      emptyClassName: "labs-no-data",
    },
    // Latest result of each test, flagged ones first; the arrows open earlier ones.
    getSummaryView: (rows) => summarizeTests(rows, SUMMARY_ITEM_COUNT),
    summaryComponent: (props) => renderSectionView(ObservationList, "labs", props, true),
    summaryHasMore: (rows) => hasMoreResults(rows, SUMMARY_ITEM_COUNT),
    // Not in the Summary by default; add "labs" to REACT_APP_SUMMARY_SECTIONS to show it.
    summary: { order: 7, default: false },
    //summary: { order: 7 },
    //default: true,
  },
  {
    // What is neither a vital nor a lab: smoking status, survey scores, exam findings, ...
    // Not in the Summary by default; add "observations" to REACT_APP_SECTIONS or
    // REACT_APP_SUMMARY_SECTIONS to show it.
    id: "observations",
    title: "Other Observations",
    resources: ["Observation"],
    getData: (props) => groupObservations(props?.Observation).other,
    icon: (props) => <FactCheckIcon fontSize="medium" color="primary" {...props}></FactCheckIcon>,
    table: {
      columns: [
        { title: "ID", field: "id", hidden: true },
        { title: "Date", field: "dateText", emptyValue: "--", cellStyle: { minWidth: { lg: 120 } } },
        { title: "Name", field: "displayText", emptyValue: "--" },
        // resultText is plain text, used for sorting/search; the cell renders ObservationValue
        { title: "Result", field: "resultText", renderer: "observationValue" },
        { title: "Category", field: "category", emptyValue: "--" },
      ],
      defaultOrderBy: "dateText",
      defaultOrder: "desc",
      emptyMessage: "No other recorded observation",
      emptyClassName: "observation-no-data",
    },
    //default: true,
  },
  {
    id: "documents",
    title: "Documents",
    resources: ["DocumentReference"],
    icon: (props) => <DescriptionIcon fontSize="medium" color="primary" {...props}></DescriptionIcon>,
    // No getData: FhirResultBuilder turns DocumentReference resources into rows
    // (DocumentReference.build). The note itself is loaded when a row is opened.
    table: {
      columns: [
        { title: "ID", field: "id", hidden: true },
        {
          title: "Date",
          field: "dateText",
          sortField: "sortTime",
          emptyValue: "--",
          cellStyle: { minWidth: { lg: 120 } },
        },
        { title: "Document", field: "title", renderer: "documentCell", printValue: documentPrintText },
        { title: "Author", field: "authorText", emptyValue: "--" },
        { title: "Organization", field: "custodian", emptyValue: "--" },
      ],
      detailRenderer: "documentContent",
      detailLabel: (row) => `Open ${row.title}`,
      defaultOrderBy: "sortTime",
      defaultOrder: "desc",
      emptyMessage: "No recorded document",
      emptyClassName: "document-no-data",
    },
    getView: (rows) => DocumentReference.group(rows),
    getSummaryView: (rows) => DocumentReference.forSummary(rows),
    component: (props) => renderSectionView(Documents, "documents", props),
    summaryComponent: (props) => renderSectionView(DocumentList, "documents", props, true),
    summaryHasMore: (rows) => {
      const { more, superseded } = DocumentReference.forSummary(rows);
      return more > 0 || superseded > 0;
    },
    summary: { order: 8 },
    //default: true,
  },
];

// Table sections get their `component` generated, so Summary and the section
// views keep calling `section.component(props)` as before.
const baseSections = sectionDefinitions.map((section) =>
  section.table && !section.component
    ? { ...section, component: (props) => renderTableSection(section, props) }
    : section,
);

// Summary: one section that shows a card for each section with a `summary` field, or
// for the sections listed in REACT_APP_SUMMARY_SECTIONS, in that order.
//   order     – position of the card in the Summary (not used with that setting)
//   limit     – keep only the newest N resources of each type (leave it off for
//               Questionnaire-based sections: trimming Questionnaire definitions
//               would break the response and score lookups)
//   fullWidth – card spans both columns (wide components such as charts)
//   default   – false leaves the section out unless REACT_APP_SUMMARY_SECTIONS lists it
//   showCount – false hides the number of records next to the title (shown by default)
// A section's `summaryComponent`, when it has one, is shown in the card instead of
// its `component` (e.g. a compact list instead of the full table). `summaryHasMore(rows, props)`
// says whether that version leaves any records out; if so, the card has a "View all" link.
// Its resource list is derived from the other sections, so new sections are covered.
// PRO Report is left out because it is a full-page (standalone) view.
const DEFAULT_SUMMARY_SECTIONS = baseSections.filter(
  (s) => s.summary && s.summary.default !== false && !s.standalone,
);

const buildSummarySections = (setting) => {
  const ids = [...new Set(setting.split(",").map((id) => id.trim().toLowerCase()))].filter(Boolean);
  const chosen = ids.flatMap((id) => {
    const section = baseSections.find((s) => !s.standalone && s.id.toLowerCase() === id);
    if (!section) {
      console.warn(`REACT_APP_SUMMARY_SECTIONS: "${id}" is not a section the Summary can show`);
      return [];
    }
    // Sections without `summary` have no compact version, so they get the full width.
    // Without a table (e.g. Score Summary), the number of raw resources means little.
    const summary = section.summary ?? { fullWidth: true, showCount: !!section.table };
    return [{ ...section, summary }];
  });
  if (!chosen.length) return DEFAULT_SUMMARY_SECTIONS;
  return chosen.map((s, index) => ({ ...s, summary: { ...s.summary, order: index } }));
};

// The sections shown in the Summary. Read when used, not when this file loads: deployed
// settings come from env.json, which is fetched later. The result is kept until the
// setting changes, so that the cards get the same objects on each render.
let summaryCache = { setting: null, sections: DEFAULT_SUMMARY_SECTIONS };
export const getSummarySections = () => {
  const setting = String(getEnv("REACT_APP_SUMMARY_SECTIONS") ?? "");
  if (summaryCache.setting !== setting) summaryCache = { setting, sections: buildSummarySections(setting) };
  return summaryCache.sections;
};

const summarySection = {
  id: "summary",
  title: "Summary",
  hideSource: true, // each card names its own
  // Getters, for the same reason: what to load and the sidebar follow the setting.
  get resources() {
    return [...new Set(getSummarySections().flatMap((s) => s.resources))];
  },
  standalone: true,
  showSidebar: true,
  get subSections() {
    return getSummarySections().map((s) => ({
      id: s.id,
      title: s.title,
      icon: s.icon,
      resources: s.resources,
    }));
  },
  icon: (props) => <DashboardIcon fontSize="medium" color="primary" {...props}></DashboardIcon>,
  component: (props) => (
    <Suspense fallback={renderLoader()}>
      {/* includeUnclaimed: also list resource types none of these sections cover */}
      <Summary {...props} sections={getSummarySections()} includeUnclaimed={false}></Summary>
    </Suspense>
  ),
  //default: true,
};

// Number of records in a section for the section list, or null when it has none to show
// (`showNavCount: false`, or loading failed).
export const getSectionCount = (id, props) => {
  const section = baseSections.find((s) => s.id.toLowerCase() === String(id).toLowerCase());
  if (!section || section.showNavCount === false) return null;
  const rows = getSectionData(section, props);
  if (rows?.error) return null;
  return section.getCount ? section.getCount(rows, props) : rows.length;
};

export const sections = [...new Set([...baseSections, summarySection])].sort((a, b) =>
  (a.title ?? "").localeCompare(b.title ?? ""),
);
//export const sections = baseSections;

const DEFAULT_SECTIONS = sections.filter((item) => !!item.default);
export default DEFAULT_SECTIONS;
