import * as React from "react";
import PropTypes from "prop-types";
import Accordion from "@mui/material/Accordion";
import AccordionDetails from "@mui/material/AccordionDetails";
import AccordionSummary, { accordionSummaryClasses } from "@mui/material/AccordionSummary";
import Alert from "@mui/material/Alert";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import ErrorComponent from "@components/ErrorComponent";
import { AttachmentFetcherContext } from "./DocumentParts";
import ResourceTable from "@/components/ResourceTable";
import { createAttachmentFetcher } from "@/util/resources/documentReferenceAttachments";
import { FhirClientContext } from "@/context/FhirClientContext";

// Documents section: current documents newest first; each row's arrow opens the
// document (loaded only then). Superseded versions are in a collapsed group.
// Documents linked by url are loaded with the SMART on FHIR client from the context.
// `fetchAttachment`: optional custom loader instead (same signature as
// createAttachmentFetcher's result).
export default function Documents({
  current = [],
  superseded = [],
  error,
  fetchAttachment,
  emptyMessage,
  emptyClassName,
  ...tableConfig
}) {
  const { client } = React.useContext(FhirClientContext);
  const fetcher = React.useMemo(() => fetchAttachment ?? createAttachmentFetcher(client), [fetchAttachment, client]);

  if (error) return <ErrorComponent message={error}></ErrorComponent>;

  if (!current.length && !superseded.length)
    return (
      <Alert severity="info" className={emptyClassName}>
        {emptyMessage}
      </Alert>
    );

  return (
    <AttachmentFetcherContext.Provider value={fetcher}>
      <Stack spacing={1} className="documents">
        {current.length > 0 ? (
          <ResourceTable data={current} {...tableConfig} />
        ) : (
          <Alert severity="info">No current documents</Alert>
        )}
        {superseded.length > 0 && (
          <Accordion disableGutters variant="outlined" className="documents-superseded">
            <AccordionSummary
              expandIcon={<ExpandMoreIcon />}
              sx={{ justifyContent: "flex-start", [`& .${accordionSummaryClasses.content}`]: { flexGrow: 0, mr: 0.5 } }}
            >
              <Typography variant="body2">Earlier versions ({superseded.length})</Typography>
            </AccordionSummary>
            <AccordionDetails sx={{ p: 0 }}>
              <ResourceTable data={superseded} {...tableConfig} />
            </AccordionDetails>
          </Accordion>
        )}
      </Stack>
    </AttachmentFetcherContext.Provider>
  );
}

Documents.propTypes = {
  // from DocumentReference.group()
  current: PropTypes.arrayOf(PropTypes.object),
  superseded: PropTypes.arrayOf(PropTypes.object),
  error: PropTypes.oneOfType([PropTypes.string, PropTypes.object]),
  fetchAttachment: PropTypes.func,
  columns: PropTypes.arrayOf(PropTypes.object).isRequired,
  defaultOrderBy: PropTypes.string,
  defaultOrder: PropTypes.oneOf(["asc", "desc"]),
  detailRenderer: PropTypes.string,
  printDetail: PropTypes.func,
  detailLabel: PropTypes.func,
  emptyMessage: PropTypes.string,
  emptyClassName: PropTypes.string,
};
