import React, { useMemo } from "react";
import PropTypes from "prop-types";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import Link from "@mui/material/Link";
import Chip from "@mui/material/Chip";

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

// Keep only the newest `limit` resources of each type the section uses.
// Other props (e.g. allScoringSummaryData) pass through unchanged.
const trimForSummary = (props, section) => {
  const limit = section.summary?.limit;
  if (!limit) return props;
  const trimmed = { ...props };
  section.resources.forEach((type) => {
    if (Array.isArray(props?.[type])) {
      trimmed[type] = [...props[type]].sort(newestFirst).slice(0, limit);
    }
  });
  return trimmed;
};

const countResources = (props, types) =>
  types.reduce((n, t) => n + (Array.isArray(props?.[t]) ? props[t].length : 0), 0);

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

function SummaryCard({ section, data, onNavigate }) {
  const SectionIcon = section.icon;
  const SectionContent = section.component;
  const total = countResources(data, section.resources);
  const limit = section.summary?.limit;
  const sectionProps = useMemo(() => trimForSummary(data, section), [data, section]);

  return (
    <Paper
      // variant="outlined"
      className="summary-card"
      elevation={1}
      sx={{
        p: 2,
        minWidth: 0,
        gridColumn: section.summary?.fullWidth ? "1 / -1" : "auto",
      }}
    >
      <div
        id={`anchor_${String(section.id).toLowerCase()}`}
        style={{ display: "block", position: "relative", top: "-80px", visibility: "hidden" }}
        aria-hidden="true"
      ></div>
      <Stack direction="row" sx={{ mb: 2, justifyContent: "space-between" }}>
        <Stack direction="row" spacing={1}>
          {SectionIcon && <SectionIcon sx={{ alignSelf: "center" }} />}
          <Typography variant="h6" component="h2">
            {section.title}
          </Typography>
          {total > 0 && <Chip size="small" label={total} sx={{ alignSelf: "center" }} />}
        </Stack>
        {onNavigate && (
          <Link component="button" variant="body2" onClick={() => onNavigate(section.id)}>
            {limit && total > limit ? `View all ${total}` : "Open"}
          </Link>
        )}
      </Stack>
      <SectionErrorBoundary sectionId={section.id} title={section.title}>
        <SectionContent {...sectionProps} />
      </SectionErrorBoundary>
    </Paper>
  );
}
SummaryCard.propTypes = {
  section: PropTypes.object.isRequired,
  data: PropTypes.object.isRequired,
  onNavigate: PropTypes.func,
};

export default function Summary({ sections = [], includeUnclaimed = true, ...props }) {
  // onNavigate stays in props so section components still receive it
  const { onNavigate } = props;

  const cards = useMemo(
    () =>
      sections
        .filter((s) => s.summary && typeof s.component === "function")
        .sort((a, b) => (a.summary?.order ?? 99) - (b.summary?.order ?? 99)),
    [sections],
  );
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
        gap: 2,
        m: 1,
      }}
    >
      {cards.map((section) => (
        <SummaryCard key={section.id} section={section} data={props} onNavigate={onNavigate} />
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
  onNavigate: PropTypes.func,
};
