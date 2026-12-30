import React from "react";
import PropTypes from "prop-types";
import Box from "@mui/material/Box";
import { isEmptyArray } from "@/util";

const SYSTOLIC = "8480-6";
const DIASTOLIC = "8462-4";

// HL7 interpretation codes -> label. The label is shown as text, so the flag
// doesn't rely on colour alone.
const FLAGS = {
  H: "High",
  HH: "Critical high",
  HU: "Significantly high",
  L: "Low",
  LL: "Critical low",
  LU: "Significantly low",
  A: "Abnormal",
  AA: "Critical abnormal",
};

function Flag({ code, text }) {
  const label = FLAGS[code] ?? (code && code !== "N" ? (text ?? code) : null);
  if (!label) return null;
  const critical = ["HH", "LL", "AA"].includes(code);
  return (
    <Box
      component="span"
      sx={{ ml: 0.75, fontWeight: 600, color: critical ? "error.main" : "warning.main", whiteSpace: "nowrap" }}
    >
      {label}
    </Box>
  );
}
Flag.propTypes = { code: PropTypes.string, text: PropTypes.string };

const Ref = ({ summary }) =>
  summary ? (
    <Box component="span" sx={{ ml: 0.75, color: "text.secondary" }}>
      (ref {summary})
    </Box>
  ) : null;
Ref.propTypes = { summary: PropTypes.string };

export default function ObservationValue({ row, showRef = true }) {
  const comps = row?.componentValues ?? [];

  // Single-value observation
  if (isEmptyArray(comps)) {
    if (!row?.displayValue) return "--";
    return (
      <span>
        {row.displayValue}
        <Flag code={row.interpretationCode} text={row.interpretation} />
        {showRef && <Ref summary={row.referenceRangeSummary} />}
      </span>
    );
  }

  // Blood pressure: show as 120/80 mmHg
  const sys = comps.find((c) => c.loincCodes?.includes(SYSTOLIC));
  const dia = comps.find((c) => c.loincCodes?.includes(DIASTOLIC));
  if (sys && dia && comps.length === 2) {
    return (
      <span>
        {sys.value ?? "?"}/{dia.value ?? "?"} {sys.unit ?? dia.unit ?? ""}
        <Flag code={sys.interpretationCode ?? dia.interpretationCode} text={sys.interpretation ?? dia.interpretation} />
      </span>
    );
  }

  // Any other multi-component observation: a label/value list
  return (
    <Box component="dl" sx={{ m: 0, display: "grid", gridTemplateColumns: "auto 1fr", columnGap: 1.5, rowGap: 0.25 }}>
      {comps.map((c, i) => (
        <React.Fragment key={c.code ?? i}>
          <Box component="dt" sx={{ color: "text.secondary" }}>
            {c.text ?? `Component ${i + 1}`}
          </Box>
          <Box component="dd" sx={{ m: 0 }}>
            {c.displayValue ?? "--"}
            <Flag code={c.interpretationCode} text={c.interpretation} />
            {showRef && <Ref summary={c.referenceRangeSummary} />}
          </Box>
        </React.Fragment>
      ))}
    </Box>
  );
}

ObservationValue.propTypes = { row: PropTypes.object, showRef: PropTypes.bool };
