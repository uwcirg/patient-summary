import * as React from "react";
import PropTypes from "prop-types";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import ErrorComponent from "@components/ErrorComponent";
import { ImmunizationDoses, VaccineGroupFlags } from "./ImmunizationParts";
import CompactRow from "@/components/CompactRow";

// Compact immunizations for the Summary card: one line per vaccine with its last
// dose and number of doses, in two aligned columns, e.g.
//   COVID-19     last dose 2023-10-02 · 3 doses
export default function ImmunizationList({ groups = [], error, emptyMessage = "No recorded immunization" }) {
  if (error) return <ErrorComponent message={error}></ErrorComponent>;

  if (!groups.length)
    return (
      <Alert severity="info" className="immunization-no-data">
        {emptyMessage}
      </Alert>
    );

  return (
    <Box component="ul" className="immunization-list" sx={{ listStyle: "none", m: 0, p: 0, display: "grid", gap: 1 }}>
      {groups.map((group) => (
        <CompactRow
          key={group.id}
          label={group.label}
          details={[
            group.lastDoseText && `last dose ${group.lastDoseText}`,
            group.doseCount > 0 && `${group.doseCount} dose${group.doseCount === 1 ? "" : "s"}`,
          ]}
          panel={group.doses?.length ? <ImmunizationDoses doses={group.doses} /> : null}
          panelLabel={`Show doses for ${group.label}`}
        >
          <VaccineGroupFlags group={group} />
        </CompactRow>
      ))}
    </Box>
  );
}

ImmunizationList.propTypes = {
  // from Immunization.group()
  groups: PropTypes.arrayOf(PropTypes.object),
  error: PropTypes.oneOfType([PropTypes.string, PropTypes.object]),
  emptyMessage: PropTypes.string,
};
