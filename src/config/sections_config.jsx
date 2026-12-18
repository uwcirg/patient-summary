import React, { lazy, Suspense } from "react";
import BallotIcon from "@mui/icons-material/Ballot";
import MedicalInformationIcon from "@mui/icons-material/MedicalInformationOutlined";
import FactCheckIcon from "@mui/icons-material/FactCheckOutlined";
import SummarizeIcon from "@mui/icons-material/SummarizeOutlined";
import MedicationIcon from "@mui/icons-material/MedicationOutlined";
import DashboardIcon from "@mui/icons-material/DashboardOutlined";
import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import { isEmptyArray } from "@util";
import Loader from "@components/Loader";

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
  section.getData
    ? section.getData(props)
    : mergeResources(...(section.resources ?? []).map((type) => props?.[type]));

const ResourceTable = lazy(() => import("../components/ResourceTable"));
const renderTableSection = (section, props) => (
  <Suspense fallback={renderLoader()}>
    <ResourceTable data={getSectionData(section, props)} {...section.table}></ResourceTable>
  </Suspense>
);

const Summary = lazy(() => import("../components/sections/Summary"));
const DEFAULT_RESOURCES = ["Questionnaire", "QuestionnaireResponse"];

const sectionDefinitions = [
  {
    id: "scoreSummary",
    title: "Score Summary",
    resources: DEFAULT_RESOURCES,
    icon: (props) => <SummarizeIcon fontSize="medium" color="primary" {...props}></SummarizeIcon>,
    component: (props) => renderScoringSummary(props),
    // summary: { order: 2, fullWidth: true },
    //default: true,
  },
  {
    id: "proReport",
    title: "PRO Report",
    resources: DEFAULT_RESOURCES,
    icon: (props) => <BallotIcon fontSize="medium" color="primary" {...props}></BallotIcon>,
    component: (props) => renderProReport(props),
    standalone: true,
    default: true,
  },
  {
    id: "questionnaireResponses",
    title: "Questionnaire Responses",
    resources: DEFAULT_RESOURCES,
    icon: (props) => <BallotIcon fontSize="medium" color="primary" {...props}></BallotIcon>,
    component: (props) => renderResponseSummaries(props),
    //summary: { order: 3, fullWidth: true },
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
        { title: "Condition", field: "condition" },
        // { title: "Onset Date", field: "onsetDateTime" },
        { title: "Status", field: "clinicalStatus", emptyValue: "--", renderer: "statusChip" },
      ],
      defaultOrderBy: "recordedDate",
      defaultOrder: "desc",
      emptyMessage: "No recorded condition",
      emptyClassName: "condition-no-data",
    },
    summary: { order: 1, limit: 200 },
    //default: true,
  },
  {
    id: "observations",
    title: "Clinical Measurements, Labs, and Vitals",
    resources: ["Observation"],
    icon: (props) => <FactCheckIcon fontSize="medium" color="primary" {...props}></FactCheckIcon>,
    table: {
      columns: [
        { title: "ID", field: "id", hidden: true },
        { title: "Date", field: "dateText", emptyValue: "--", cellStyle: { minWidth: { lg: 120 } } },
        { title: "Type", field: "displayText", emptyValue: "--" },
        // resultText is plain text, used for sorting/search; the cell renders ObservationValue
        { title: "Result", field: "resultText", renderer: "observationValue" },
        { title: "Category", field: "category", emptyValue: "--" },
        // { title: "Status", field: "status", emptyValue: "--" },
      ],
      defaultOrderBy: "dateText",
      defaultOrder: "desc",
      emptyMessage: "No recorded observation",
      emptyClassName: "observation-no-data",
    },
    summary: { order: 4, limit: 200, fullWidth: true },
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
        { title: "Medication", field: "displayText", emptyValue: "--" },
        // { title: "Source", field: "sourceLabel", emptyValue: "--" },
        { title: "Status", field: "status", emptyValue: "--", renderer: "statusChip" },
      ],
      defaultOrderBy: "dateText",
      defaultOrder: "desc",
      emptyMessage: "No recorded medication",
      emptyClassName: "medication-no-data",
    },
    summary: { order: 2, limit: 200 },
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

// Summary: one section that shows a card for each section with a `summary` field.
//   order     – position of the card in the Summary
//   limit     – keep only the newest N resources of each type (leave it off for
//               Questionnaire-based sections: trimming Questionnaire definitions
//               would break the response and score lookups)
//   fullWidth – card spans both columns (wide components such as charts)
// Its resource list is derived from the other sections, so new sections are covered.
// PRO Report is left out because it is a full-page (standalone) view.
const summaryResources = [...new Set(baseSections.filter((s) => s.summary).flatMap((s) => s.resources))];
const summarySection = {
  id: "summary",
  title: "Summary",
  resources: summaryResources,
  standalone: true,
  showSidebar: true,
  subSections: baseSections
    .filter((s) => s.summary)
    .map((s) => ({
      id: s.id,
      title: s.title,
      icon: s.icon,
      resources: s.resources,
    })),
  icon: (props) => <DashboardIcon fontSize="medium" color="primary" {...props}></DashboardIcon>,
  component: (props) => (
    <Suspense fallback={renderLoader()}>
      {/* includeUnclaimed: also list resource types no section covers */}
      <Summary {...props} sections={baseSections} includeUnclaimed={false}></Summary>
    </Suspense>
  ),
  //default: true,
};

export const sections = [...new Set([...baseSections, summarySection])].sort((a, b) =>
  (a.title ?? "").localeCompare(b.title ?? ""),
);
//export const sections = baseSections;

const DEFAULT_SECTIONS = sections.filter((item) => !!item.default);
export default DEFAULT_SECTIONS;
