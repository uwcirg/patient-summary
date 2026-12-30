import * as React from "react";
import PropTypes from "prop-types";
import DetailsPanel, { presentDetails } from "@/components/DetailsPanel";

// Shown in the panel under an opened medication row.
const getDetails = (row) => [
  ["Reason", row.reasonText],
  ["Requester", row.requester],
];

// Whether a row has anything for the panel (no arrow otherwise).
export const hasMedicationDetails = (row) => presentDetails(getDetails(row)).length > 0;

export function MedicationDetails({ row }) {
  return <DetailsPanel details={getDetails(row)} className="medication-details" />;
}
MedicationDetails.propTypes = { row: PropTypes.object.isRequired };
