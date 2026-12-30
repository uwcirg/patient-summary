import React, { useState } from "react";
import PropTypes from "prop-types";
import Accordion from "@mui/material/Accordion";
import AccordionDetails from "@mui/material/AccordionDetails";
import AccordionSummary from "@mui/material/AccordionSummary";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import { conceptText } from "@/util/fhirUtil";

const PAGE_SIZE = 50;
const MAX_TEXT_LENGTH = 2000;

const toJson = (value) => JSON.stringify(value, null, 2);

// For display only: long texts, e.g. an embedded PDF, would freeze the page. Copying gives the full text.
const toDisplayJson = (value) =>
  JSON.stringify(
    value,
    (key, v) =>
      typeof v === "string" && v.length > MAX_TEXT_LENGTH
        ? `${v.slice(0, 100)}… (${v.length - 100} more characters, included when copied)`
        : v,
    2,
  );

const getName = (r) =>
  conceptText(r.code ?? r.vaccineCode ?? r.medicationCodeableConcept ?? r.type) ??
  r.title ??
  r.name ??
  r.questionnaire ??
  r.description ??
  null;

function CopyButton({ value, label }) {
  const [text, setText] = useState(label);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(toJson(value));
      setText("Copied");
    } catch (e) {
      // e.g. not allowed inside the EHR's frame
      console.warn("Unable to copy the JSON", e);
      setText("Copy failed");
    }
    setTimeout(() => setText(label), 2000);
  };
  return (
    <Button size="small" onClick={copy} variant="outlined">
      {text}
    </Button>
  );
}
CopyButton.propTypes = {
  value: PropTypes.oneOfType([PropTypes.array, PropTypes.object]).isRequired,
  label: PropTypes.string.isRequired,
};

// The FHIR resources of a section, one collapsed row each. The JSON of a row is only
// worked out while it is open.
export default function FhirJsonDialog({ title, resources, onClose }) {
  const [shown, setShown] = useState(PAGE_SIZE);
  return (
    <Dialog open onClose={onClose} maxWidth="md" fullWidth className="print-hidden" aria-labelledby="fhir-json-title">
      <DialogTitle id="fhir-json-title">FHIR JSON: {title}</DialogTitle>
      <DialogContent dividers>
        {resources.slice(0, shown).map((resource, index) => (
          <Accordion
            key={`${resource.resourceType}/${resource.id ?? index}`}
            disableGutters
            slotProps={{ transition: { unmountOnExit: true } }}
          >
            <AccordionSummary expandIcon={<ExpandMoreIcon />}>
              <Typography variant="body2" sx={{ overflowWrap: "anywhere" }}>
                {[getName(resource), `${resource.resourceType}/${resource.id ?? "(no id)"}`]
                  .filter(Boolean)
                  .join(" · ")}
              </Typography>
            </AccordionSummary>
            <AccordionDetails>
              <Stack spacing="1" sx={{ flexDirection: "column", rowGap: 1 }}>
                <Box>
                  <CopyButton value={resource} label={"Copy"}/>
                </Box>
                <JsonText resource={resource} />
              </Stack>
            </AccordionDetails>
          </Accordion>
        ))}
        {resources.length > shown && (
          <Button size="small" sx={{ mt: 1 }} onClick={() => setShown((n) => n + PAGE_SIZE)}>
            Show more ({resources.length - shown} left)
          </Button>
        )}
      </DialogContent>
      <DialogActions>
        <CopyButton value={resources} label="Copy all" variant="outlined" />
        <Button onClick={onClose} size="small" variant="outlined">
          Close
        </Button>
      </DialogActions>
    </Dialog>
  );
}
FhirJsonDialog.propTypes = {
  title: PropTypes.string,
  resources: PropTypes.arrayOf(PropTypes.object).isRequired,
  onClose: PropTypes.func.isRequired,
};

// Its own component, so the text isn't built for rows that are closed.
function JsonText({ resource }) {
  return (
    <Box
      component="pre"
      sx={{
        m: 0,
        p: 1,
        fontSize: "0.75rem",
        whiteSpace: "pre-wrap",
        overflowWrap: "anywhere",
        bgcolor: "action.hover",
      }}
    >
      {toDisplayJson(resource)}
    </Box>
  );
}
JsonText.propTypes = { resource: PropTypes.object.isRequired };
