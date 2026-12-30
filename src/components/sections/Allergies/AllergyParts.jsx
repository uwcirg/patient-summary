import * as React from "react";
import PropTypes from "prop-types";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import Typography from "@mui/material/Typography";
import DetailsPanel, { presentDetails } from "@components/DetailsPanel";

/* ---------------------------------------------
 * Building blocks shared by the Allergies table and the compact Summary list.
 * Every flag shown here comes from the record itself (criticality, reaction
 * severity, verification status); nothing is inferred from reaction names.
 * --------------------------------------------- */

export function CriticalityChip({ value }) {
  if (value == null || value === "") return "--";
  if (String(value).toLowerCase() === "high")
    return <Chip label="High criticality" color="error" size="small" sx={{ fontWeight: 500 }} />;
  return value === "unable-to-assess"
    ? "Unable to assess"
    : String(value).charAt(0).toUpperCase() + String(value).slice(1);
}
CriticalityChip.propTypes = { value: PropTypes.string };

export function SevereChip() {
  return <Chip label="Severe" color="error" size="small" variant="outlined" sx={{ fontWeight: 500 }} />;
}

export function UnconfirmedChip() {
  return <Chip label="Unconfirmed" color="warning" size="small" variant="outlined" />;
}

// Shown in the panel under an opened row. Type, category and criticality are
// included here because those columns are switched off in the sections config.
const getDetails = (row) => [
  ["Type", row.typeLabel],
  ["Category", row.category],
  ["Criticality", row.criticality ? <CriticalityChip value={row.criticality} /> : null],
  ["Onset", row.onsetDate ?? row.onsetText],
  ["Last occurrence", row.lastOccurrence],
  ["Verification", row.verificationStatus],
  ["Note", row.note],
];

// Whether a row has anything for the panel (no arrow otherwise).
export const hasAllergyDetails = (row) => presentDetails(getDetails(row)).length > 0;

// Panel under an opened allergy row.
export function AllergyDetails({ row }) {
  return <DetailsPanel details={getDetails(row)} className="allergy-details" />;
}
AllergyDetails.propTypes = { row: PropTypes.object.isRequired };

// Allergen name and "Unconfirmed" when the record says so. Details (type, onset,
// verification, notes, ...) are in the row's expandable panel.
export function AllergenCell({ row }) {
  return (
    <Box sx={{ display: "flex", flexDirection: "column", alignItems: "flex-start", flexWrap: "wrap", gap: 1 }}>
      <Typography variant="body2" sx={{ fontWeight: 500 }}>
        {row.substance ?? "Unknown allergen"}
      </Typography>
      {row.isUnconfirmed && <UnconfirmedChip />}

      {/* {row.typeLabel && (
        <Typography variant="caption" color="text.secondary">
          {row.typeLabel}
        </Typography>
      )} */}
    </Box>
  );
}
AllergenCell.propTypes = { row: PropTypes.object.isRequired };

// Reactions first; "Severe" chip when the record's own severity is severe.
export function ReactionCell({ row }) {
  const text = (row.manifestations ?? []).join(", ");
  if (!text && !row.severity) return "--";
  return (
    <Box sx={{ display: "flex", flexDirection: "column", alignItems: "flex-start", flexWrap: "wrap", gap: 0.5 }}>
      {text && <span>{text}</span>}
      {row.severity === "severe" ? (
        <SevereChip />
      ) : (
        row.severity && (
          <Typography variant="caption" color="text.secondary">
            ({row.severity})
          </Typography>
        )
      )}
    </Box>
  );
}
ReactionCell.propTypes = { row: PropTypes.object.isRequired };

// "No known drug allergies (recorded 2024-01-01)". Shown as a warning when the
// same record set also lists a current allergy in that scope.
export function NoKnownStatement({ statement }) {
  const recorded = statement.dateText ? ` (recorded ${statement.dateText})` : "";
  return (
    <Alert severity={statement.conflicts ? "warning" : "info"} variant="outlined" sx={{ py: 0 }}>
      <strong>{statement.label}</strong>
      {recorded}
      {statement.conflicts && " — but current allergies are also recorded below; the records disagree."}
    </Alert>
  );
}
NoKnownStatement.propTypes = { statement: PropTypes.object.isRequired };
