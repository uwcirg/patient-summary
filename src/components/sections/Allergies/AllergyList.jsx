import * as React from "react";
import PropTypes from "prop-types";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import ErrorComponent from "@components/ErrorComponent";
import {
  AllergyDetails,
  CriticalityChip,
  hasAllergyDetails,
  NoKnownStatement,
  SevereChip,
  UnconfirmedChip,
} from "./AllergyParts";
import CompactRow from "@/components/CompactRow";

// Compact allergy list for the Summary card: one line per current allergy,
// most dangerous first, e.g.
//   Penicillin G     Medication allergy · Anaphylaxis, hives  [Severe] [High criticality]
// Inactive records are only counted; the full Allergies section lists them.
export default function AllergyList({
  statements = [],
  active = [],
  inactive = [],
  error,
  emptyMessage = "No recorded allergy",
}) {
  if (error) return <ErrorComponent message={error}></ErrorComponent>;

  if (!statements.length && !active.length && !inactive.length)
    return (
      <Alert severity="info" className="allergy-no-data">
        {emptyMessage}
      </Alert>
    );

  return (
    <Stack spacing={2} className="allergy-list">
      {statements.map((statement) => (
        <NoKnownStatement key={statement.id ?? statement.noKnownScope} statement={statement} />
      ))}

      {!active.length && !statements.length && (
        <Typography variant="body2" color="text.secondary">
          No current allergy recorded
        </Typography>
      )}

      <Box component="ul" sx={{ listStyle: "none", m: 0, p: 0, display: "grid", gap: 0.75 }}>
        {active.map((row) => {
          const kind = [row.category, row.typeLabel?.toLowerCase()].filter(Boolean).join(" ");
          const reactions = (row.manifestations ?? []).join(", ");
          return (
            <CompactRow
              key={row.id ?? row.substance}
              label={row.substance ?? "Unknown allergen"}
              details={[kind, reactions]}
              panel={hasAllergyDetails(row) ? <AllergyDetails row={row} /> : null}
              panelLabel={`Show details for ${row.substance ?? "this allergy"}`}
            >
              {row.severity === "severe" && <SevereChip />}
              {row.criticality === "high" && <CriticalityChip value="high" />}
              {row.isUnconfirmed && <UnconfirmedChip />}
            </CompactRow>
          );
        })}
      </Box>

      {inactive.length > 0 && (
        <Typography variant="body2" color="text.secondary">
          {inactive.length} inactive or resolved not shown
        </Typography>
      )}
    </Stack>
  );
}

AllergyList.propTypes = {
  // from AllergyIntolerance.group()
  statements: PropTypes.arrayOf(PropTypes.object),
  active: PropTypes.arrayOf(PropTypes.object),
  inactive: PropTypes.arrayOf(PropTypes.object),
  error: PropTypes.oneOfType([PropTypes.string, PropTypes.object]),
  emptyMessage: PropTypes.string,
};
