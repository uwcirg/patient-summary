import React, { lazy, Suspense, useMemo, useState } from "react";
import PropTypes from "prop-types";
import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import { getSectionSources } from "@/util/resources/sectionSources";

const FhirJsonDialog = lazy(() => import("./FhirJsonDialog"));

// Line at the bottom of a section: the FHIR resource types it is built from, and a link
// to their JSON, e.g.  FHIR source: MedicationRequest, MedicationStatement · View JSON (12)
export default function FhirSource({ section, data }) {
  const [open, setOpen] = useState(false);
  const { types, resources } = useMemo(() => getSectionSources(section, data), [section, data]);
  if (section.hideSource || !types.length) return null;
  return (
    <Box className="source-container fhir-source">
      FHIR source: {types.join(", ")}
      {resources.length > 0 && (
        <span className="print-hidden">
          {" · "}
          <Link
            component="button"
            type="button"
            underline="hover"
            aria-label={`View FHIR JSON: ${section.title}`}
            onClick={() => setOpen(true)}
            sx={{ fontSize: "inherit", verticalAlign: "baseline" }}
          >
            View JSON ({resources.length})
          </Link>
        </span>
      )}
      {open && (
        <Suspense fallback={null}>
          <FhirJsonDialog title={section.title} resources={resources} onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </Box>
  );
}

FhirSource.propTypes = {
  section: PropTypes.object.isRequired,
  data: PropTypes.object,
};
