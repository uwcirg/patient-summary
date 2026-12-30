import * as React from "react";
import PropTypes from "prop-types";
import Box from "@mui/material/Box";
import Collapse from "@mui/material/Collapse";
import IconButton from "@mui/material/IconButton";
import Typography from "@mui/material/Typography";
import KeyboardArrowDownIcon from "@mui/icons-material/KeyboardArrowDown";
import KeyboardArrowUpIcon from "@mui/icons-material/KeyboardArrowUp";

// One line of a compact Summary list: the name on the left, its details on the right.
//   details  – texts joined with " · "; empty ones are skipped
//   children – chips shown after the details
//   panel    – optional content opened with the arrow, rendered only while open;
//              a row without one has no arrow
//   panelLabel – accessible name of the arrow
// Column widths are the same in every row, so names and details line up.
export default function CompactRow({ label, details = [], children, panel, panelLabel = "Show details" }) {
  const text = details.filter(Boolean).join(" · ");
  const [open, setOpen] = React.useState(false);
  const panelId = React.useId();
  const ArrowIcon = open ? KeyboardArrowUpIcon : KeyboardArrowDownIcon;
  return (
    <Box
      component="li"
      sx={{
        display: "grid",
        // The arrow's column is kept for rows without one, so all names line up.
        gridTemplateColumns: "20px minmax(0, 2fr) minmax(0, 3fr)",
        columnGap: 1.5,
        alignItems: "start",
        pb: 0.75,
        borderBottom: 1,
        borderColor: "divider",
      }}
    >
      {panel ? (
        <IconButton
          size="small"
          className="print-hidden"
          sx={{ p: 0 }}
          aria-expanded={open}
          aria-controls={panelId}
          aria-label={panelLabel}
          title={panelLabel}
          onClick={() => setOpen((current) => !current)}
        >
          <ArrowIcon fontSize="small" color={open ? "primary" : "inherit"} />
        </IconButton>
      ) : (
        <span />
      )}
      <Typography variant="body2" sx={{ fontWeight: 500, overflowWrap: "anywhere" }}>
        {label}
      </Typography>
      <Box
        sx={{
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-start",
          flexWrap: "wrap",
          columnGap: 1,
          rowGap: 1,
        }}
      >
        {text && (
          <Typography variant="body2" color="text.secondary">
            {text}
          </Typography>
        )}
        <Box sx={{ display: "flex", flexWrap: "wrap", rowGap: 1, columnGap: 0.5 }}>{children}</Box>
      </Box>
      {panel && (
        // One label/value pair per line: these cards can be half the page wide.
        <Box
          id={panelId}
          sx={{ gridColumn: "2 / -1", minWidth: 0, "& dl": { gridTemplateColumns: "max-content minmax(0, 1fr)" } }}
        >
          <Collapse in={open} timeout="auto" unmountOnExit>
            {panel}
          </Collapse>
        </Box>
      )}
    </Box>
  );
}

CompactRow.propTypes = {
  label: PropTypes.node.isRequired,
  details: PropTypes.array,
  children: PropTypes.node,
  panel: PropTypes.node,
  panelLabel: PropTypes.string,
};
