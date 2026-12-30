import React, { useCallback, useContext, useLayoutEffect, useMemo, useRef, useState } from "react";
import PropTypes from "prop-types";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import IconButton from "@mui/material/IconButton";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import Link from "@mui/material/Link";
import Chip from "@mui/material/Chip";
import Tooltip from "@mui/material/Tooltip";
import CloseFullscreenIcon from "@mui/icons-material/CloseFullscreen";
import OpenInFullIcon from "@mui/icons-material/OpenInFull";
import FhirSource from "@/components/FhirSource";
import { CARDS_GROUP, SectionOrderContext } from "@/context/SectionOrderContext";
import { SectionVisibilityContext } from "@/context/SectionVisibilityContext";
import { ViewAllContext } from "@/context/ViewAllContext";
import { animateCards, CARD_ANIMATION_SX, measureCards, prefersReducedMotion } from "@/util/cardAnimation";

// Best available date on a resource, used to keep the newest items in the summary.
const resourceDate = (r) =>
  String(
    r?.effectiveDateTime ??
      r?.effectivePeriod?.start ??
      r?.authoredOn ??
      r?.authored ??
      r?.recordedDate ??
      r?.onsetDateTime ??
      r?.period?.start ??
      r?.occurrenceDateTime ??
      r?.date ??
      r?.meta?.lastUpdated ??
      "",
  );

const newestFirst = (a, b) => resourceDate(b).localeCompare(resourceDate(a));

// Keep only the first `limit` items of each type the section uses. Converted rows are
// already in clinical order (active or most dangerous first), which is kept; raw
// resources are sorted newest first.
// Other props (e.g. allScoringSummaryData) pass through unchanged.
const trimForSummary = (props, section) => {
  const limit = section.summary?.limit;
  if (!limit) return props;
  const trimmed = { ...props };
  section.resources.forEach((type) => {
    const list = props?.[type];
    if (!Array.isArray(list) || list.length <= limit) return;
    trimmed[type] = (list[0]?.resourceType ? [...list].sort(newestFirst) : list).slice(0, limit);
  });
  return trimmed;
};

// Every record a section covers. One with getData shows only some of its resources.
const getRows = (props, section) => {
  const lists = section.getData ? [section.getData(props)] : section.resources.map((type) => props?.[type]);
  const arrays = lists.filter(Array.isArray);
  return arrays.length === 1 ? arrays[0] : arrays.flat();
};

// Resource arrays in the data that no section claims (e.g. Immunization, Encounter).
const findUnclaimed = (props, sections) => {
  const claimed = new Set(sections.flatMap((s) => s.resources));
  return Object.entries(props ?? {})
    .filter(([key, value]) => Array.isArray(value) && value[0]?.resourceType === key && !claimed.has(key))
    .map(([type, list]) => ({ type, count: list.length }));
};

// Catches an error in one section so the rest of the Summary still renders,
// and names the section that failed.
class SectionErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidCatch(error, info) {
    console.error(`Summary: section "${this.props.sectionId}" failed to render`, error, info?.componentStack);
  }
  render() {
    if (this.state.error) {
      return (
        <Alert severity="error">
          {this.props.title} could not be displayed. ({String(this.state.error?.message ?? this.state.error)})
        </Alert>
      );
    }
    return this.props.children;
  }
}
SectionErrorBoundary.propTypes = {
  sectionId: PropTypes.string.isRequired,
  title: PropTypes.string.isRequired,
  children: PropTypes.node,
};

// "View all" opens the full section (all rows, not trimmed) inside the card. It is
// offered only when the card leaves records out: its compact version does
// (`summaryHasMore`), or there are more rows than its limit. It is always at the bottom
// left of the card, where "Show less" then takes its place.
// A half-width card can also be made full width, whatever it is showing.
function SummaryCard({ section, data }) {
  const [expanded, setExpanded] = useState(false);
  const { isHidden } = useContext(SectionVisibilityContext);
  const titleRef = useRef(null);
  const headerRef = useRef(null);
  const alwaysWide = !!section.summary?.fullWidth;
  const [wide, setWide] = useState(false);
  const cardRef = useRef(null);
  // Where the cards were when the width button was clicked.
  const cardsBefore = useRef(null);
  const toggleWide = () => {
    cardsBefore.current = measureCards(cardRef.current.parentElement);
    setWide((current) => !current);
  };
  // The card can move to another row when its width changes: bring its top back into view.
  useLayoutEffect(() => {
    if (!cardsBefore.current) return;
    animateCards(cardsBefore.current, cardRef.current, () =>
      headerRef.current?.scrollIntoView?.({ behavior: "instant", block: "start" }),
    );
    cardsBefore.current = null;
  }, [wide]);
  const openAll = useCallback(() => setExpanded(true), []);
  // The clicked link is below the list, or gone with it: go back to the top of the card,
  // both the keyboard focus and, when the title is out of view, the page.
  const wasExpanded = useRef(false);
  useLayoutEffect(() => {
    if (wasExpanded.current === expanded) return;
    wasExpanded.current = expanded;
    titleRef.current?.focus({ preventScroll: true });
    headerRef.current?.scrollIntoView?.({
      behavior: prefersReducedMotion() ? "instant" : "smooth",
      block: "nearest",
    });
  }, [expanded]);
  const SectionIcon = section.icon;
  // A compact version for the Summary, when the section has one.
  const SectionContent = expanded ? section.component : (section.summaryComponent ?? section.component);
  const rows = useMemo(() => getRows(data, section), [data, section]);
  const total = section.getCount ? section.getCount(rows, data) : rows.length;
  const limit = section.summary?.limit;
  const showCount = section.summary?.showCount ?? true;
  const hasMore = useMemo(
    () => (!!limit && rows.length > limit) || !!section.summaryHasMore?.(rows, data),
    [limit, rows, data, section],
  );
  const viewAllText = showCount && total > 0 ? `View all ${total}` : "View all";
  const toggleText = expanded ? "Show less" : viewAllText;
  const sectionProps = useMemo(() => (expanded ? data : trimForSummary(data, section)), [expanded, data, section]);

  return (
    <Paper
      ref={cardRef}
      // variant="outlined"
      className={`summary-card${isHidden(section.id) ? " section-hidden" : ""}`}
      elevation={1}
      sx={{
        p: 2,
        minWidth: 0,
        ...CARD_ANIMATION_SX,
        // Column, so the source line can sit at the bottom of a card stretched to its row's height.
        display: "flex",
        flexDirection: "column",
        // "View all" doesn't change the width, as that can move the card to another row; the width button does.
        gridColumn: alwaysWide || wide ? "1 / -1" : "auto",
      }}
    >
      <div
        id={`anchor_${String(section.id).toLowerCase()}`}
        style={{ display: "block", position: "relative", top: "-80px", visibility: "hidden" }}
        aria-hidden="true"
      ></div>
      <Stack
        ref={headerRef}
        data-card-header=""
        direction="row"
        sx={{ mb: 2, justifyContent: "space-between", scrollMarginTop: "80px" }}
      >
        <Stack direction="row" spacing={1}>
          {SectionIcon && <SectionIcon sx={{ alignSelf: "center" }} />}
          <Typography ref={titleRef} variant="h6" component="h2" tabIndex={-1}>
            {section.title}
          </Typography>
          {showCount && total > 0 && <Chip size="small" label={total} sx={{ alignSelf: "center" }} />}
        </Stack>
        {!alwaysWide && (
          <Tooltip title={wide ? "Shrink" : "Full width"}>
            <IconButton
              size="small"
              className="print-hidden"
              aria-label={`Full width: ${section.title}`}
              aria-pressed={wide}
              onClick={toggleWide}
              // With a single column every card is already full width.
              sx={{ display: { xs: "none", lg: "inline-flex" }, flexShrink: 0, alignSelf: "center" }}
            >
              {wide ? <CloseFullscreenIcon fontSize="inherit" /> : <OpenInFullIcon fontSize="inherit" />}
            </IconButton>
          </Tooltip>
        )}
      </Stack>
      <SectionErrorBoundary key={expanded ? "full" : "summary"} sectionId={section.id} title={section.title}>
        <ViewAllContext.Provider value={openAll}>
          <SectionContent {...sectionProps} />
        </ViewAllContext.Provider>
      </SectionErrorBoundary>
      <Stack
        direction="row"
        sx={{ mt: "auto", pt: 1.75, pl: 0.25, flexWrap: "wrap", alignItems: "baseline", columnGap: 2, rowGap: 0.5 }}
      >
        {(expanded || hasMore) && (
          <Link
            component="button"
            type="button"
            variant="body2"
            underline="none"
            className="print-hidden"
            aria-expanded={expanded}
            aria-label={`${toggleText}: ${section.title}`}
            onClick={() => setExpanded((current) => !current)}
          >
            {toggleText}
          </Link>
        )}
        <Box sx={{ ml: "auto" }}>
          <FhirSource section={section} data={data} />
        </Box>
      </Stack>
    </Paper>
  );
}
SummaryCard.propTypes = {
  section: PropTypes.object.isRequired,
  data: PropTypes.object.isRequired,
};

export default function Summary({ sections = [], includeUnclaimed = true, ...props }) {
  const { orderSections } = useContext(SectionOrderContext);
  const defaultCards = useMemo(
    () =>
      sections
        .filter((s) => s.summary && typeof s.component === "function")
        .sort((a, b) => (a.summary?.order ?? 99) - (b.summary?.order ?? 99)),
    [sections],
  );
  const cards = useMemo(() => orderSections(CARDS_GROUP, defaultCards), [orderSections, defaultCards]);
  const unclaimed = useMemo(
    () => (includeUnclaimed ? findUnclaimed(props, sections) : []),
    [includeUnclaimed, props, sections],
  );

  return (
    <Box
      className="summary-section"
      sx={{
        display: "grid",
        gridTemplateColumns: { xs: "1fr", lg: "repeat(2, minmax(0, 1fr))" },
        // The next half-width card fills the space left beside one when a full-width card follows it.
        gridAutoFlow: "row dense",
        gap: 2,
        m: 1,
      }}
    >
      {cards.map((section) => (
        <SummaryCard key={section.id} section={section} data={props} />
      ))}

      {unclaimed.length > 0 && (
        <Paper variant="outlined" sx={{ p: 2, gridColumn: "1 / -1" }}>
          <Typography variant="h6" component="h2" sx={{ mb: 1 }}>
            Other records
          </Typography>
          <Stack direction="row" flexWrap="wrap" gap={1}>
            {unclaimed.map(({ type, count }) => (
              <Chip key={type} variant="outlined" label={`${type} (${count})`} sx={{ alignSelf: "center" }} />
            ))}
          </Stack>
        </Paper>
      )}
    </Box>
  );
}
Summary.propTypes = {
  sections: PropTypes.array,
  includeUnclaimed: PropTypes.bool,
};
