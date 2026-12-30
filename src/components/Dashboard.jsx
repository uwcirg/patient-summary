import React, { useContext, useEffect, useMemo, useRef } from "react";
import PropTypes from "prop-types";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import ErrorIcon from "@mui/icons-material/ErrorOutlined";
import { getAppHeight, getListedSections, getSectionsToShow, isEmptyArray, isStillLoading, saveHTMLToFHIR } from "@util";
import ErrorComponent from "./ErrorComponent";
import HiddenSectionsNotice from "./HiddenSectionsNotice";
import HideableSection from "./HideableSection";
import ProgressIndicator from "./ProgressIndicator";
import Section from "./Section";
import FloatingNavButton from "./FloatingNavButton";
import RefreshButton from "./RefreshButton";
import useFetchResources, {
  normalizeType,
  SUMMARY_DATA_KEY,
  QUESTIONNAIRE_DATA_KEY,
  QUESTIONNAIRE_RESPONSES_DATA_KEY,
} from "@/hooks/useFetchResources";
import { FhirClientContext } from "@/context/FhirClientContext";
import { SectionCountsContext } from "@/context/SectionCountsContext";
import { SectionOrderContext, SECTIONS_GROUP } from "@/context/SectionOrderContext";
import { getSectionCount } from "@/config/sections_config";

const APP_HEIGHT = getAppHeight();

const MAIN_STACK_STYLE = {
  position: "relative",
  maxWidth: "1200px",
  minHeight: APP_HEIGHT,
  margin: "0 auto 52px auto",
};

const SECTION_STYLE = { minHeight: APP_HEIGHT };

const ERROR_SECTION_BASE = {
  id: "applicationError",
  title: "Application Errors",
  sx: {
    "& .MuiAccordionSummary-root": {
      backgroundColor: "error.main",
    },
  },
  icon: () => <ErrorIcon />,
};

// Sections whose resources array includes either of these are also gated on
// SUMMARY_DATA_KEY completing — their props (allChartData, reportData, etc.)
// are derived from summaryData, which resolves after these resources do.
const SUMMARY_DEPENDENT_IDS = new Set([QUESTIONNAIRE_DATA_KEY, QUESTIONNAIRE_RESPONSES_DATA_KEY].map(normalizeType));

function buildSectionReadyMap(sectionsToShow, toBeLoadedResources) {
  const byId = new Map(toBeLoadedResources.map((r) => [normalizeType(r.id), r]));
  const map = new Map();
  for (const section of sectionsToShow) {
    const resourceIds = section.resources ?? [];
    const needsSummary = resourceIds.some((r) => SUMMARY_DEPENDENT_IDS.has(normalizeType(r)));
    const ids = needsSummary ? [...resourceIds, SUMMARY_DATA_KEY] : resourceIds;
    const ready = isEmptyArray(ids) ? true : ids.every((id) => byId.get(normalizeType(id))?.complete);
    map.set(section.id, ready);
  }
  return map;
}

const NO_COUNTS = {};

// Counts for the section list. A section whose data is still loading, or failed to load,
// has none: "0" would say that the patient has no such records.
function buildSectionCounts(sectionsToShow, toBeLoadedResources, data) {
  const listed = getListedSections(sectionsToShow);
  const readyMap = buildSectionReadyMap(listed, toBeLoadedResources);
  const failed = new Set(toBeLoadedResources.filter((r) => r.error).map((r) => normalizeType(r.id)));
  const counts = {};
  for (const { id, resources } of listed) {
    if (!readyMap.get(id) || (resources ?? []).some((type) => failed.has(normalizeType(type)))) continue;
    try {
      counts[String(id).toLowerCase()] = getSectionCount(id, data);
    } catch (e) {
      console.error(`Unable to count the records of section "${id}"`, e);
    }
  }
  return counts;
}

// ---------------------------------------------------------------------------
// MemoizedSection
// ---------------------------------------------------------------------------
const MemoizedSection = React.memo(function MemoizedSection({ section, data, ready }) {
  return <Section section={section} data={data} ready={ready} />;
});

MemoizedSection.propTypes = {
  section: PropTypes.object,
  data: PropTypes.object,
  ready: PropTypes.bool,
};

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------
export default function Dashboard() {
  const {
    // status
    isReady,
    hasError,
    errorMessages,
    errorSeverity,
    fatalError,
    summaryError,
    toBeLoadedResources,

    // named values sections consume explicitly
    allScoringSummaryData,
    allChartData,
    chartKeys,
    reportData,
    questionnaires,
    questionnaireResponses,
    summaries,

    // dynamic evalResults keys (Condition, Observation, etc.)
    evalData,
    fhirSources,
    refresh,
  } = useFetchResources();

  const { client, patient } = useContext(FhirClientContext);

  const hasSavedSnapshot = useRef(false);
  const sectionsRef = useRef(null);
  const debounceTimerRef = useRef(null);

  // Stable flat object passed into every Section — only recomputes when a
  // constituent value changes, not on every render.
  // evalData is memoized in the hook so it won't cause unnecessary recomputes.
  const data = useMemo(
    () => ({
      allScoringSummaryData,
      allChartData,
      chartKeys,
      reportData,
      questionnaires,
      questionnaireResponses,
      summaries,
      fhirSources, // raw resources, for the "FHIR source" line of each section
      // spread dynamic keys last so named keys above take precedence
      ...evalData,
    }),
    [
      allScoringSummaryData,
      allChartData,
      chartKeys,
      reportData,
      questionnaires,
      questionnaireResponses,
      summaries,
      fhirSources,
      evalData,
    ],
  );

  // Section config is static at runtime — compute once
  const sectionsToShow = useMemo(() => getSectionsToShow(), []);

  // Per-section readiness, derived from which resource types have completed.
  // Recomputes only when the loader list or section config actually changes.
  const sectionReadyMap = useMemo(
    () => buildSectionReadyMap(sectionsToShow, toBeLoadedResources),
    [sectionsToShow, toBeLoadedResources],
  );

  const { setCounts } = useContext(SectionCountsContext);
  const sectionCounts = useMemo(
    () => (isReady && !fatalError ? buildSectionCounts(sectionsToShow, toBeLoadedResources, data) : NO_COUNTS),
    [isReady, fatalError, sectionsToShow, toBeLoadedResources, data],
  );
  useEffect(() => setCounts(sectionCounts), [setCounts, sectionCounts]);

  const { orderSections } = useContext(SectionOrderContext);
  const orderedSections = useMemo(
    () => orderSections(SECTIONS_GROUP, sectionsToShow),
    [orderSections, sectionsToShow],
  );

  // Memoize rendered sections — avoids re-running map when data hasn't changed
  const sectionElements = useMemo(() => {
    if (isEmptyArray(sectionsToShow)) {
      return <Alert severity="warning">No section to show.</Alert>;
    }
    return orderedSections.map((section) => (
      <HideableSection id={section.id} key={`section_${section.id}`}>
        <MemoizedSection section={section} data={data} ready={sectionReadyMap.get(section.id)} />
      </HideableSection>
    ));
  }, [sectionsToShow, orderedSections, data, sectionReadyMap]);

  // Memoize error section config — body only changes when messages/severity change
  const errorSection = useMemo(
    () => ({
      ...ERROR_SECTION_BASE,
      body: (
        <ErrorComponent
          message={errorMessages}
          severity={errorSeverity}
          sx={(theme) => ({ padding: theme.spacing(0, 2) })}
          icon={false}
        />
      ),
    }),
    [errorMessages, errorSeverity],
  );

  // Memoize rendered error element — avoids re-creating JSX on unrelated renders
  const errorSectionElement = useMemo(
    () => (hasError ? <Section section={errorSection} /> : null),
    [hasError, errorSection],
  );

  useEffect(() => {
    if (!refresh) return;
    const handleKeyDown = (event) => {
      if (event.shiftKey && event.code === "KeyR") {
        console.log("Shift + r pressed to refresh data!");
        refresh(true);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    // Clean up listener on component unmount
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [refresh]);

  useEffect(() => {
    if (!isReady || fatalError || hasSavedSnapshot.current || !sectionsRef.current) return;
    const container = sectionsRef.current;

    // Saves once every section has loaded and the page has been quiet for 500ms. While
    // something is still loading it does nothing: replacing the loader is a DOM change,
    // which starts the wait again.
    const scheduleSnapshot = () => {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = setTimeout(() => {
        if (hasSavedSnapshot.current || isStillLoading(container)) return;
        hasSavedSnapshot.current = true;
        observer.disconnect();
        saveHTMLToFHIR(client, patient?.id).catch(console.error);
      }, 500);
    };

    const observer = new MutationObserver(scheduleSnapshot);
    observer.observe(container, {
      childList: true, // watches for sections being added
      subtree: true, // watches all descendants (charts, table rows, etc.)
      attributes: false,
    });
    scheduleSnapshot(); // in case everything is already in the page

    return () => {
      clearTimeout(debounceTimerRef.current);
      observer.disconnect();
    };
  }, [isReady, fatalError, client, patient]);

  return (
    <Box className={`app ${!isReady && !summaryError ? "app-loading" : ""}`}>
      <FloatingNavButton />
      {(isReady || summaryError) && <RefreshButton onClick={() => refresh(true)} />}
      <Stack className="summaries" sx={MAIN_STACK_STYLE}>
        {/* isReady stays false after a failed load, so show the error in place of the loader */}
        {!isReady && summaryError && errorSectionElement}
        {!isReady && !summaryError && (
          <ProgressIndicator
            resources={toBeLoadedResources}
            sx={(theme) => ({
              position: "relative",
              padding: theme.spacing(0, 2),
            })}
          />
        )}
        {isReady && (
          <section ref={sectionsRef} style={SECTION_STYLE}>
            {errorSectionElement}
            {!fatalError && <HiddenSectionsNotice />}
            {!fatalError && sectionElements}
          </section>
        )}
      </Stack>
    </Box>
  );
}
