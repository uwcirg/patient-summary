import * as React from "react";
import PropTypes from "prop-types";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import ErrorComponent from "@components/ErrorComponent";
import ObservationValue from "./ObservationValue";
import CompactRow from "@/components/CompactRow";
import ViewAllLink from "@/components/ViewAllLink";
import { SUMMARY_HISTORY_COUNT } from "@/consts";

// Earlier results of one test, newest first.
function History({ rows }) {
  const more = rows.length - SUMMARY_HISTORY_COUNT;
  return (
    <Box sx={{ py: 1 }}>
      <Typography variant="caption" color="text.secondary" component="div">
        Earlier results
      </Typography>
      <Box component="ul" sx={{ listStyle: "none", m: 0, p: 0, display: "grid", gap: 0.25 }}>
        {rows.slice(0, SUMMARY_HISTORY_COUNT).map((row, index) => (
          <Box
            component="li"
            key={row.id ?? index}
            sx={{ display: "grid", gridTemplateColumns: "100px minmax(0, 1fr)", columnGap: 1.5, fontSize: "0.8125rem" }}
          >
            <Box sx={{ color: "text.secondary" }}>{row.dateText ?? "Date unknown"}</Box>
            <ObservationValue row={row} />
          </Box>
        ))}
      </Box>
      {more > 0 && (
        <Typography variant="body2" color="text.secondary">
          {more} older — shown in <ViewAllLink />
        </Typography>
      )}
    </Box>
  );
}
History.propTypes = { rows: PropTypes.array.isRequired };

// Compact laboratory results for the Summary card: one line per test with
// its latest result, e.g.  Sodium     140 mmol/L (ref 135–145) · 2023-10-02
// Flagged results come first. The arrow opens the earlier results of that test.
// `more`: number of tests not listed.
export default function ObservationList({
  tests = [],
  more = 0,
  error,
  emptyMessage = "No recorded result",
  emptyClassName,
}) {
  if (error) return <ErrorComponent message={error}></ErrorComponent>;

  if (!tests.length)
    return (
      <Alert severity="warning" className={emptyClassName}>
        {emptyMessage}
      </Alert>
    );

  return (
    <Stack spacing={0.75} className="observation-list">
      <Box component="ul" sx={{ listStyle: "none", m: 0, p: 0, display: "grid", gap: 0.75 }}>
        {tests.map(({ key, label, latest, earlier }) => (
          <CompactRow
            key={key}
            label={label}
            panel={earlier.length > 0 ? <History rows={earlier} /> : null}
            panelLabel={`Show earlier results for ${label}`}
          >
            <Typography variant="body2" component="div">
              <ObservationValue row={latest} />
            </Typography>
            <Typography variant="body2" color="text.secondary">
              · {latest.dateText ?? "date unknown"}
            </Typography>
          </CompactRow>
        ))}
      </Box>
      {more > 0 && (
        <Typography variant="caption" color="text.secondary">
          {more} more test{more === 1 ? "" : "s"} not shown
        </Typography>
      )}
    </Stack>
  );
}

ObservationList.propTypes = {
  // from summarizeTests()
  tests: PropTypes.arrayOf(PropTypes.object),
  more: PropTypes.number,
  error: PropTypes.oneOfType([PropTypes.string, PropTypes.object]),
  emptyMessage: PropTypes.string,
  emptyClassName: PropTypes.string,
};
