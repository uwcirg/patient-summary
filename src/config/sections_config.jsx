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
const Conditions = lazy(() => import("../components/sections/Conditions"));
const renderConditions = (props) => {
  return (
    <Suspense fallback={renderLoader()}>
      <Conditions data={props?.Condition}></Conditions>
    </Suspense>
  );
};
const Observation = lazy(() => import("../components/sections/Observations"));
const renderObservations = (props) => {
  return (
    <Suspense fallback={renderLoader()}>
      <Observation data={props?.Observation}></Observation>
    </Suspense>
  );
};
const Medications = lazy(() => import("../components/sections/Medications"));
const renderMedications = (props) => {
  const combinedData = [
    ...new Set(props?.MedicationRequest || []),
    ...new Set(props?.MedicationStatement || []),
  ].filter(Boolean);
  return (
    <Suspense fallback={renderLoader()}>
      <Medications data={combinedData}></Medications>
    </Suspense>
  );
};

const ResponseSummaries = lazy(() => import("../components/sections/ResponseSummaries"));
const renderResponseSummaries = (props) => {
  return <Suspense fallback={renderLoader()}>{<ResponseSummaries {...props}></ResponseSummaries>}</Suspense>;
};

const Summary = lazy(() => import("../components/sections/Summary"));
const DEFAULT_RESOURCES = ["Questionnaire", "QuestionnaireResponse"];

const baseSections = [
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
    component: (props) => renderConditions(props),
    summary: { order: 1, limit: 200 },
    //default: true,
  },
  {
    id: "observations",
    title: "Clinical Measurements, Labs, and Vitals",
    resources: ["Observation"],
    icon: (props) => <FactCheckIcon fontSize="medium" color="primary" {...props}></FactCheckIcon>,
    component: (props) => renderObservations(props),
    summary: { order: 4, limit: 200, fullWidth: true },
    //default: true,
  },
  {
    id: "medications",
    title: "Medications",
    // More than one resource type in a single section:
    resources: ["MedicationRequest", "MedicationStatement"],
    icon: (props) => <MedicationIcon fontSize="medium" color="primary" {...props}></MedicationIcon>,
    component: (props) => renderMedications(props),
    summary: { order: 2, limit: 200 },
    //default: true,
  },
];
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
