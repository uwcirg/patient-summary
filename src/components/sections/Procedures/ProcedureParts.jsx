import * as React from "react";
import PropTypes from "prop-types";
import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import Typography from "@mui/material/Typography";
import DetailsPanel, { presentDetails } from "@/components/DetailsPanel";

/* ---------------------------------------------
 * Building blocks shared by the Procedures table and the compact Summary list.
 * Every flag comes from the record itself: status, outcome, complication and
 * focalDevice. Nothing is inferred from procedure names.
 * --------------------------------------------- */

// Status, implant, complication and outcome chips for one procedure.
export function ProcedureFlags({ row }) {
  return (
    <>
      {row.isNotDone && <Chip label="Not done" size="small" variant="outlined" />}
      {row.isStopped && <Chip label="Stopped" size="small" color="warning" variant="outlined" />}
      {row.pendingLabel && <Chip label={row.pendingLabel} size="small" color="info" variant="outlined" />}
      {(row.implants ?? []).map((name) => (
        <Chip key={name} label={`Implant: ${name}`} size="small" variant="outlined" />
      ))}
      {row.complications?.length > 0 && (
        <Chip label="Complication" size="small" color="error" variant="outlined" sx={{ fontWeight: "bold" }} />
      )}
      {row.outcomeFlag && <Chip label={row.outcomeFlag} size="small" color="warning" variant="outlined" />}
    </>
  );
}
ProcedureFlags.propTypes = { row: PropTypes.object.isRequired };

// Shown in the panel under an opened row. Body site is included here because that
// column is switched off in the sections config.
const getDetails = (row) => [
  ["Body site", row.bodySiteText],
  ["Category", row.category],
  ["Status reason", row.statusReason],
  ["Performed by", row.performers?.join("; ")],
  ["Location", row.location],
  ["Outcome", row.outcome],
  ["Complications", row.complications?.join("; ")],
  ["Implants", row.implants?.join("; ")],
  ["Other devices", row.otherDevices?.join("; ")],
  ["Used", row.usedItems?.join("; ")],
  ["Reports", row.reports?.join("; ")],
  ["Follow-up", row.followUp?.join("; ")],
  ["Note", row.note],
];

// Whether a row has anything for the panel (no arrow otherwise).
export const hasProcedureDetails = (row) => presentDetails(getDetails(row)).length > 0;

// Panel under an opened procedure row.
export function ProcedureDetails({ row }) {
  return <DetailsPanel details={getDetails(row)} className="procedure-details" />;
}
ProcedureDetails.propTypes = { row: PropTypes.object.isRequired };

// Procedure name (×n for collapsed duplicates), flags and "not done" reason.
// Details (performer, location, outcome, devices, ...) are in the row's expandable panel.
export function ProcedureCell({ row }) {
  return (
    <Box>
      <Box sx={{ display: "flex", flexDirection: "column", alignItems: "flex-start", flexWrap: "wrap", gap: 1 }}>
        <Box sx={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 1 }}>
          <Typography variant="body2" sx={{ fontWeight: 500 }}>
            {row.name ?? "Unnamed procedure"}
          </Typography>
          {row.count > 1 && (
            <Typography variant="caption" color="text.secondary" title={`${row.count} records for the same day`}>
              x{row.count}
            </Typography>
          )}
          <ProcedureFlags row={row} />
        </Box>
      </Box>
      {(row.isNotDone || row.isStopped) && row.statusReason && (
        <Typography variant="caption" color="text.secondary">
          {row.statusReason}
        </Typography>
      )}
    </Box>
  );
}
ProcedureCell.propTypes = { row: PropTypes.object.isRequired };
