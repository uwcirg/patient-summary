import * as React from "react";
import PropTypes from "prop-types";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import ErrorComponent from "@components/ErrorComponent";
import CompactRow from "@/components/CompactRow";
import DetailsPanel, { presentDetails } from "@/components/DetailsPanel";

const capitalize = (text) => String(text).charAt(0).toUpperCase() + String(text).slice(1);

const getDetails = (row) => [
  ["Recorded", row.recordedDate],
  ["Verification", row.status ? capitalize(row.status) : null],
];

// Compact conditions for the Summary card: one line per current condition, newest
// first, e.g.  Essential hypertension     onset 2010-05-06
// Past ones (resolved, inactive, in remission, refuted) are only counted; the full
// Conditions section lists them.
export default function ConditionList({ current = [], past = 0, error, emptyMessage = "No recorded condition" }) {
  if (error) return <ErrorComponent message={error}></ErrorComponent>;

  if (!current.length && !past)
    return (
      <Alert severity="warning" className="condition-no-data">
        {emptyMessage}
      </Alert>
    );

  return (
    <Stack spacing={1.5} className="condition-list">
      {!current.length && (
        <Typography variant="body2" color="text.secondary">
          No current condition recorded
        </Typography>
      )}
      <Box component="ul" sx={{ listStyle: "none", m: 0, p: 0, display: "grid", gap: 1 }}>
        {current.map((row, index) => (
          <CompactRow
            key={row.id ?? index}
            label={row.condition}
            details={[row.onsetDateTime && `onset ${row.onsetDateTime}`]}
            panel={presentDetails(getDetails(row)).length ? <DetailsPanel details={getDetails(row)} /> : null}
            panelLabel={`Show details for ${row.condition}`}
          >
            {/* Active and confirmed are the normal case; anything else is flagged. */}
            {row.clinicalStatus && row.clinicalStatusCode !== "active" && (
              <Chip label={capitalize(row.clinicalStatus)} size="small" variant="outlined" color="info" />
            )}
            {row.status && String(row.verificationStatusCode).toLowerCase() !== "confirmed" && (
              <Chip label={capitalize(row.status)} size="small" variant="outlined" color="warning" />
            )}
          </CompactRow>
        ))}
      </Box>
      {past > 0 && (
        <Typography variant="body2" color="text.secondary">
          {past} past condition{past === 1 ? "" : "s"} not shown
        </Typography>
      )}
    </Stack>
  );
}

ConditionList.propTypes = {
  // from summarizeCurrent()
  current: PropTypes.arrayOf(PropTypes.object),
  past: PropTypes.number,
  error: PropTypes.oneOfType([PropTypes.string, PropTypes.object]),
  emptyMessage: PropTypes.string,
};
