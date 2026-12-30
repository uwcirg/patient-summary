import * as React from "react";
import PropTypes from "prop-types";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import ErrorComponent from "@components/ErrorComponent";
import { AttachmentFetcherContext, DocumentContent, DocumentFlags } from "./DocumentParts";
import CompactRow from "@/components/CompactRow";
import { FhirClientContext } from "@/context/FhirClientContext";
import { createAttachmentFetcher } from "@/util/resources/documentReferenceAttachments";

// Compact documents for the Summary card: the most recent current documents,
// e.g. "History and physical note     2022-01-14 · Dr. A. Example".
export default function DocumentList({
  shown = [],
  more = 0,
  superseded = 0,
  error,
  emptyMessage = "No recorded document",
}) {
  const { client } = React.useContext(FhirClientContext);
  // Loads documents linked by url, only when a row is opened.
  const fetcher = React.useMemo(() => createAttachmentFetcher(client), [client]);

  if (error) return <ErrorComponent message={error}></ErrorComponent>;

  if (!shown.length && !superseded)
    return (
      <Alert severity="info" className="document-no-data">
        {emptyMessage}
      </Alert>
    );

  return (
    <AttachmentFetcherContext.Provider value={fetcher}>
      <Box className="document-list" sx={{ display: "flex", flexDirection: "column", rowGap: 1.5 }}>
        <Box component="ul" sx={{ listStyle: "none", m: 0, p: 0, display: "grid", gap: 1 }}>
          {shown.map((row) => (
            <CompactRow
              key={row.id ?? `${row.title}-${row.dateText}`}
              label={row.title}
              details={[row.dateText ?? "Date unknown", row.authorText]}
              panel={<DocumentContent row={row} />}
              panelLabel={`Open ${row.title}`}
            >
              <DocumentFlags row={row} />
            </CompactRow>
          ))}
        </Box>
        {!shown.length && (
          <Typography variant="body2" color="text.secondary">
            No current documents
          </Typography>
        )}
        {(more > 0 || superseded > 0) && (
          <Typography variant="body2" color="text.secondary">
            {[
              more > 0 ? `${more} more` : null,
              superseded ? `${superseded} earlier version${superseded === 1 ? "" : "s"}` : null,
            ]
              .filter(Boolean)
              .join(", ")}{" "}
            not shown
          </Typography>
        )}
      </Box>
    </AttachmentFetcherContext.Provider>
  );
}

DocumentList.propTypes = {
  // from DocumentReference.forSummary()
  shown: PropTypes.arrayOf(PropTypes.object),
  more: PropTypes.number,
  superseded: PropTypes.number,
  error: PropTypes.oneOfType([PropTypes.string, PropTypes.object]),
  emptyMessage: PropTypes.string,
};
