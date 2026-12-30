import * as React from "react";
import PropTypes from "prop-types";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import ErrorComponent from "@components/ErrorComponent";
import { hasMedicationDetails, MedicationDetails } from "./MedicationParts";
import CompactRow from "@/components/CompactRow";

// "on-hold" -> "On hold"
const statusLabel = (status) => {
  const text = String(status).replace(/-/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
};

// Compact medications for the Summary card: one line per current medication, active
// first, then newest first, e.g.
//   lisinopril 10 MG Oral Tablet     Dose: 1, once daily · ordered 2020-01-02
// Past ones (completed, stopped, cancelled, not taken) are only counted; the full
// Medications section lists them.
export default function MedicationList({ current = [], past = 0, error, emptyMessage = "No recorded medication" }) {
  if (error) return <ErrorComponent message={error}></ErrorComponent>;

  if (!current.length && !past)
    return (
      <Alert severity="warning" className="medication-no-data">
        {emptyMessage}
      </Alert>
    );

  return (
    <Stack spacing={1} className="medication-list">
      {!current.length && (
        <Typography variant="body2" color="text.secondary">
          No current medication recorded
        </Typography>
      )}
      <Box component="ul" sx={{ listStyle: "none", m: 0, p: 0, display: "grid", gap: 0.75 }}>
        {current.map((row, index) => (
          <CompactRow
            key={row.id ?? index}
            label={row.displayText}
            details={[row.dosage, row.dateText && `${row.sourceLabel} ${row.dateText}`]}
            panel={hasMedicationDetails(row) ? <MedicationDetails row={row} /> : null}
            panelLabel={`Show details for ${row.displayText}`}
          >
            {row.status && String(row.status).toLowerCase() !== "active" && (
              <Chip label={statusLabel(row.status)} size="small" variant="outlined" color="info" />
            )}
          </CompactRow>
        ))}
      </Box>
      {past > 0 && (
        <Typography variant="body2" color="text.secondary">
          {past} past medication{past === 1 ? "" : "s"} not shown
        </Typography>
      )}
    </Stack>
  );
}

MedicationList.propTypes = {
  // from summarizeCurrent()
  current: PropTypes.arrayOf(PropTypes.object),
  past: PropTypes.number,
  error: PropTypes.oneOfType([PropTypes.string, PropTypes.object]),
  emptyMessage: PropTypes.string,
};
