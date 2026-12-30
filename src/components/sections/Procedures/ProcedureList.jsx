import * as React from "react";
import PropTypes from "prop-types";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import ErrorComponent from "@components/ErrorComponent";
import { hasProcedureDetails, ProcedureDetails, ProcedureFlags } from "./ProcedureParts";
import CompactRow from "@/components/CompactRow";
import ViewAllLink from "@/components/ViewAllLink";
import { SUMMARY_HISTORY_COUNT } from "@/consts";

// Other records of the same procedure, newest first.
function History({ rows }) {
  const more = rows.length - SUMMARY_HISTORY_COUNT;
  return (
    <Box className="procedure-history" sx={{ py: 1 }}>
      <Typography variant="caption" color="text.secondary" component="div">
        Other records
      </Typography>
      <Box component="ul" sx={{ listStyle: "none", m: 0, p: 0, display: "grid", gap: 0.25 }}>
        {rows.slice(0, SUMMARY_HISTORY_COUNT).map((row, index) => (
          <Box
            component="li"
            key={row.id ?? index}
            sx={{
              display: "grid",
              gridTemplateColumns: "minmax(100px, max-content) minmax(0, 1fr)",
              columnGap: 1.5,
              fontSize: "0.8125rem",
            }}
          >
            <Box sx={{ color: "text.secondary" }}>{row.performedText ?? "Date unknown"}</Box>
            <Box>
              {[row.reasonText && `for ${row.reasonText}`, row.performers?.join("; "), row.location]
                .filter(Boolean)
                .join(" · ")}
            </Box>
          </Box>
        ))}
      </Box>
      {more > 0 && (
        <Typography variant="caption" color="text.secondary">
          {more} older — shown in <ViewAllLink />
        </Typography>
      )}
    </Box>
  );
}
History.propTypes = { rows: PropTypes.array.isRequired };

function ProcedureLine({ row }) {
  const earlier = row.earlier ?? [];
  const when = row.performedText ?? (row.pendingLabel || row.isNotDone ? null : "date unknown");
  return (
    <CompactRow
      label={row.name ?? "Unnamed procedure"}
      details={[
        row.bodySiteText,
        when,
        row.reasonText && `for ${row.reasonText}`,
      ]}
      panel={
        hasProcedureDetails(row) || earlier.length > 0 ? (
          <>
            <ProcedureDetails row={row} />
            {earlier.length > 0 && <History rows={earlier} />}
          </>
        ) : null
      }
      panelLabel={`Show details for ${row.name ?? "this procedure"}`}
    >
      <ProcedureFlags row={row} />
      {/* On its own line: it's about the other records, not this one. */}
      {earlier.length > 0 && (
        <Typography variant="body2" color="text.secondary" sx={{ flexBasis: "100%" }}>
          {`${earlier.length} other record${earlier.length === 1 ? "" : "s"}`}
        </Typography>
      )}
    </CompactRow>
  );
}
ProcedureLine.propTypes = { row: PropTypes.object.isRequired };

function Group({ title, rows }) {
  if (!rows.length) return null;
  return (
    <Box>
      <Typography variant="caption" color="text.secondary" component="h4" sx={{ fontWeight: 400, mb: 0.75 }}>
        {title}
      </Typography>
      <Box component="ul" sx={{ listStyle: "none", m: 0, p: 0, display: "grid", gap: 1 }}>
        {rows.map((row) => (
          <ProcedureLine key={row.id ?? `${row.name}-${row.performedText}`} row={row} />
        ))}
      </Box>
    </Box>
  );
}
Group.propTypes = { title: PropTypes.string.isRequired, rows: PropTypes.array.isRequired };

// Compact procedures for the Summary card: surgical history, then other procedures,
// up to SUMMARY_ITEM_COUNT in total. A repeated procedure is one line; its arrow
// opens the other records. The rest and routine ones are only counted; the full
// Procedures section lists every record.
export default function ProcedureList({
  surgical = [],
  clinical = [],
  more = 0,
  routine = 0,
  titles,
  error,
  emptyMessage = "No recorded procedure",
}) {
  if (error) return <ErrorComponent message={error}></ErrorComponent>;

  if (!surgical.length && !clinical.length && !routine)
    return (
      <Alert severity="warning" className="procedure-no-data">
        {emptyMessage}
      </Alert>
    );

  return (
    <Stack spacing={3} className="procedure-list">
      <Group title={titles.surgical} rows={surgical} />
      <Group title={titles.clinical} rows={clinical} />
      {!surgical.length && !clinical.length && (
        <Typography variant="body2" color="text.secondary">
          No surgical history or clinical procedures
        </Typography>
      )}
      {(more > 0 || routine > 0) && (
        <Typography variant="body2" color="text.secondary">
          {[
            more > 0 ? `${more} more` : null,
            routine > 0 ? `${routine} routine procedure${routine === 1 ? "" : "s"}` : null,
          ]
            .filter(Boolean)
            .join(", ")}{" "}
          not shown
        </Typography>
      )}
    </Stack>
  );
}

ProcedureList.propTypes = {
  // from Procedure.forSummary()
  surgical: PropTypes.arrayOf(PropTypes.object),
  clinical: PropTypes.arrayOf(PropTypes.object),
  more: PropTypes.number,
  routine: PropTypes.number,
  titles: PropTypes.objectOf(PropTypes.string).isRequired, // of the groups
  error: PropTypes.oneOfType([PropTypes.string, PropTypes.object]),
  emptyMessage: PropTypes.string,
};
