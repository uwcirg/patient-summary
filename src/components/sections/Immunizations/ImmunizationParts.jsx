import * as React from "react";
import PropTypes from "prop-types";
import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import Typography from "@mui/material/Typography";

/* ---------------------------------------------
 * Building blocks for the Immunizations table, its expandable dose panels and
 * the compact Summary list. Flags come from the records themselves; nothing
 * here says whether a vaccine is due.
 * --------------------------------------------- */

// Flags for a vaccine group row (summarised from its doses).
export function VaccineGroupFlags({ group }) {
  return (
    <>
      {group.notGiven && (
        <Chip
          label={`Not given${group.notGiven.reason ? `: ${group.notGiven.reason}` : ""}`}
          size="small"
          variant="outlined"
        />
      )}
      {group.hasSubpotent && <Chip label="Subpotent dose" size="small" color="warning" variant="outlined" />}
      {group.hasReaction && (
        <Chip label="Reaction" size="small" color="error" variant="outlined" sx={{ fontWeight: "bold" }} />
      )}
    </>
  );
}
VaccineGroupFlags.propTypes = { group: PropTypes.object.isRequired };

// Vaccine group name, its flags, and the product name(s) underneath.
export function VaccineCell({ row }) {
  const products = row.products ?? [];
  const productText =
    products.length > 2 ? `${products.slice(0, 2).join("; ")} and ${products.length - 2} more` : products.join("; ");
  return (
    <Box>
      <Box sx={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 0.5 }}>
        <Typography variant="body2" sx={{ fontWeight: 500 }}>
          {row.label}
        </Typography>
        <VaccineGroupFlags group={row} />
      </Box>
      {productText && productText !== row.label && (
        <Typography variant="caption" color="text.secondary" component="div">
          {productText}
        </Typography>
      )}
    </Box>
  );
}
VaccineCell.propTypes = { row: PropTypes.object.isRequired };

// Flags for one dose.
export function DoseFlags({ dose }) {
  return (
    <>
      {dose.isNotDone && <Chip label="Not given" size="small" variant="outlined" />}
      {dose.isSubpotent && <Chip label="Subpotent" size="small" color="warning" variant="outlined" />}
      {dose.isReported && <Chip label="Reported" size="small" variant="outlined" color="info" />}
      {dose.reactions?.length > 0 && (
        <Chip label="Reaction" size="small" color="error" variant="outlined" sx={{ fontWeight: "bold" }} />
      )}
    </>
  );
}
DoseFlags.propTypes = { dose: PropTypes.object.isRequired };

const getDoseDetails = (dose) =>
  [
    ["Reason not given", dose.isNotDone ? dose.statusReason : null],
    ["Subpotent because", dose.subpotentReasons?.join("; ")],
    ["Reported by", dose.isReported ? (dose.reportOrigin ?? "Another source") : null],
    ["Manufacturer", dose.manufacturer],
    ["Lot", dose.lotNumber],
    ["Expires", dose.expirationDate],
    ["Dose", dose.doseQuantity],
    ["Site", dose.site],
    ["Route", dose.route],
    ["Given by", dose.performers?.join("; ")],
    ["Location", dose.location],
    ["Reason", dose.reasons?.join("; ")],
    ["Reaction", dose.reactions?.join("; ")],
    ["Series", [dose.series, dose.seriesAuthority].filter(Boolean).join(", ")],
    ["Protects against", dose.targetDiseases?.join(", ")],
    ["Funding", dose.fundingSource],
    ["Eligibility", dose.programEligibility],
    ["Information given", dose.education?.join("; ")],
    ["Recorded", dose.recorded],
    ["Note", dose.note],
  ].filter(([, value]) => value != null && value !== "");

// Expanded panel under a vaccine row: every dose, newest first, with its details.
export function ImmunizationDoses({ doses }) {
  return (
    <Box component="ol" sx={{ listStyle: "none", m: 0, py: 1, pl: { xs: 0, sm: 1 }, display: "grid", gap: 1.5 }}>
      {doses.map((dose, index) => {
        const details = getDoseDetails(dose);
        return (
          <Box component="li" key={dose.id ?? index}>
            <Box sx={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 0.75 }}>
              <Typography variant="body2" sx={{ fontWeight: 500 }}>
                {dose.dateText ?? "Date unknown"}
              </Typography>
              {dose.doseLabel && (
                <Typography variant="body2" color="text.secondary">
                  · {dose.doseLabel}
                </Typography>
              )}
              <DoseFlags dose={dose} />
            </Box>
            {dose.name && (
              <Typography variant="body2" color="text.secondary">
                {dose.name}
              </Typography>
            )}
            {details.length > 0 && (
              <Box
                component="dl"
                sx={{
                  m: 0,
                  mt: 0.5,
                  display: "grid",
                  gridTemplateColumns: { xs: "max-content 1fr", md: "repeat(2, max-content 1fr)" },
                  columnGap: 1.5,
                  rowGap: 0.25,
                  fontSize: "0.8125rem",
                }}
              >
                {details.map(([label, value]) => (
                  <React.Fragment key={label}>
                    <Box component="dt" sx={{ color: "text.secondary" }}>
                      {label}
                    </Box>
                    <Box component="dd" sx={{ m: 0 }}>
                      {value}
                    </Box>
                  </React.Fragment>
                ))}
              </Box>
            )}
          </Box>
        );
      })}
    </Box>
  );
}
ImmunizationDoses.propTypes = { doses: PropTypes.arrayOf(PropTypes.object).isRequired };
