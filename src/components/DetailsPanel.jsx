import * as React from "react";
import PropTypes from "prop-types";
import Box from "@mui/material/Box";

// Keeps only the [label, value] pairs that have a value.
export const presentDetails = (details) =>
  (details ?? []).filter(([, value]) => value != null && value !== "" && !(Array.isArray(value) && !value.length));

// "Label  value" list shown under an expanded table row. Renders nothing when no
// detail has a value. Two label/value columns side by side on wide screens.
export default function DetailsPanel({ details, className }) {
  const items = presentDetails(details);
  if (!items.length) return null;
  return (
    <Box
      component="dl"
      className={className}
      sx={{
        m: 0,
        py: 1.5,
        pl: { xs: 0, sm: 1, md: 0.5 },
        display: "grid",
        // gridTemplateColumns: { xs: "max-content 1fr", md: "repeat(2, max-content 1fr)" },
        gridTemplateColumns: "max-content 1fr",
        columnGap: 1.5,
        rowGap: 1,
        fontSize: "0.8125rem",
      }}
    >
      {items.map(([label, value]) => (
        <React.Fragment key={label}>
          <Box component="dt" sx={{ color: "text.secondary" }}>
            {label}
          </Box>
          <Box component="dd" sx={{ m: 0 }}>
            {value}
          </Box>
        </React.Fragment>
      ))}
    </Box>
  );
}

DetailsPanel.propTypes = {
  details: PropTypes.arrayOf(PropTypes.array),
  className: PropTypes.string,
};
