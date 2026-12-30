import * as React from "react";
import PropTypes from "prop-types";
import Box from "@mui/material/Box";
import IconButton from "@mui/material/IconButton";
import Tooltip from "@mui/material/Tooltip";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";

// Info icon with a "Label: value" list in its tooltip. Renders nothing when there
// are no details. `details`: array of [label, value]; empty values are skipped.
export default function DetailsTooltip({ details, label }) {
  const items = (details ?? []).filter(([, value]) => value != null && value !== "");
  if (!items.length) return null;
  return (
    <Tooltip
      slotProps={{
        tooltip: {
          sx: {
            bgcolor: "background.paper",
            color: "text.primary",
            border: 1,
            borderColor: "divider",
            boxShadow: 1,
            fontSize: "0.8125rem",
            maxWidth: 360,
            padding: 1,
          },
        },
      }}
      title={
        <Box component="dl" sx={{ m: 0 }}>
          {items.map(([itemLabel, value]) => (
            <Box key={itemLabel} sx={{ display: "flex", gap: 1.25 }}>
              <Box component="dt" sx={{ fontWeight: 500, flexShrink: 0 }}>
                {itemLabel}:
              </Box>
              <Box component="dd" sx={{ m: 0, fontWeight: 400 }}>
                {value}
              </Box>
            </Box>
          ))}
        </Box>
      }
    >
      <IconButton size="small" aria-label={label} sx={{ p: 0.25 }}>
        <InfoOutlinedIcon fontSize="inherit" />
      </IconButton>
    </Tooltip>
  );
}

DetailsTooltip.propTypes = {
  details: PropTypes.arrayOf(PropTypes.array),
  label: PropTypes.string.isRequired,
};
