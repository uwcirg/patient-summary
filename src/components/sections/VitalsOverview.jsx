import * as React from "react";
import PropTypes from "prop-types";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import ArrowUpwardIcon from "@mui/icons-material/ArrowUpward";
import ArrowDownwardIcon from "@mui/icons-material/ArrowDownward";
import RemoveIcon from "@mui/icons-material/Remove";
import ErrorComponent from "@components/ErrorComponent";
import { describeChange, formatReading } from "@/util/resources/vitalsSummary";
import ResourceTable from "@/components/ResourceTable";

const DIRECTION_ICONS = {
  up: ArrowUpwardIcon,
  down: ArrowDownwardIcon,
  same: RemoveIcon,
};
const DIRECTION_WORDS = { up: "up", down: "down", same: "no change" };

// Changes are shown in a neutral colour on purpose: a rise in weight or blood
// pressure isn't good or bad by itself. If flags are wanted later, base them on
// the Observation's interpretation / referenceRange, not on the direction.
function ChangeLine({ vital }) {
  const { latest, previous, delta, keys, decimals, unitLabel } = vital;
  if (!latest) return null;
  if (!previous) {
    return (
      <Typography variant="caption" color="text.secondary">
        No earlier reading
      </Typography>
    );
  }

  const changes = keys.map((key) => describeChange(delta?.[key], decimals));

  return (
    <Typography
      variant="caption"
      color="text.secondary"
      component="div"
      sx={{ display: "flex", alignItems: "center", flexWrap: "wrap", columnGap: 0.5 }}
    >
      {changes.map((change, index) => {
        const separator = index > 0 ? <span aria-hidden="true">/</span> : null;
        if (!change)
          return (
            <React.Fragment key={keys[index]}>
              {separator}
              <span>--</span>
            </React.Fragment>
          );
        const Icon = DIRECTION_ICONS[change.direction];
        return (
          <React.Fragment key={keys[index]}>
            {separator}
            <Box
              component="span"
              sx={{ display: "inline-flex", alignItems: "center" }}
              aria-label={`${DIRECTION_WORDS[change.direction]} ${change.direction === "same" ? "" : change.amount}`.trim()}
            >
              <Icon fontSize="inherit" aria-hidden="true" />
              {change.direction !== "same" && <span aria-hidden="true">{change.amount}</span>}
            </Box>
          </React.Fragment>
        );
      })}
      <span>
        {unitLabel} since {previous.dateText} ({formatReading(vital, previous)})
      </span>
    </Typography>
  );
}

ChangeLine.propTypes = {
  vital: PropTypes.object.isRequired,
};

function VitalCard({ vital }) {
  const { label, latest, unitLabel } = vital;
  return (
    <Paper
      variant="outlined"
      sx={{ p: 1.5, display: "flex", flexDirection: "column", gap: 1.5 }}
      className="vital-card"
    >
      <Typography variant="overline" color="text.secondary" sx={{ lineHeight: 1.5 }}>
        {label}
      </Typography>
      {latest ? (
        <>
          <Box>
            <Typography variant="h5" component="div" sx={{ fontWeight: 600 }}>
              {formatReading(vital, latest)}{" "}
              <Typography component="span" variant="body2" color="text.secondary">
                {unitLabel}
              </Typography>
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {latest.dateText}
            </Typography>
          </Box>
          <ChangeLine vital={vital} />
        </>
      ) : (
        <Typography variant="body2" color="text.secondary">
          No recorded value
        </Typography>
      )}
    </Paper>
  );
}

VitalCard.propTypes = {
  vital: PropTypes.object.isRequired,
};

// Cards for the main vitals (latest reading and change). With `table` (ResourceTable
// settings), every vital-signs reading in `readings` is also listed under the cards.
export default function VitalsOverview({ vitals = [], readings = [], table, error }) {
  if (error) return <ErrorComponent message={error}></ErrorComponent>;

  const hasReadings = readings.length > 0;
  const cards = vitals.some((vital) => vital.latest) ? (
    <Box
      className="vitals-overview"
      sx={{
        display: "grid",
        gap: 1,
        gridTemplateColumns: { xs: "1fr", sm: "repeat(2, 1fr)", lg: "repeat(4, 1fr)" },
      }}
    >
      {vitals.map((vital) => (
        <VitalCard key={vital.id} vital={vital} />
      ))}
    </Box>
  ) : (
    <Alert severity={hasReadings ? "info" : "warning"} className="vitals-no-data">
      {hasReadings ? "None of the main vitals are recorded" : "No recorded vitals"}
    </Alert>
  );

  if (!table || !hasReadings) return cards;
  return (
    <Stack spacing={2}>
      {cards}
      <section className="vitals-all">
        <Typography variant="subtitle2" component="h3" sx={{ mt: 1.5, mb: 0.5, pl: 0.5 }}>
          All ({readings.length})
        </Typography>
        <ResourceTable data={readings} {...table} />
      </section>
    </Stack>
  );
}

VitalsOverview.propTypes = {
  vitals: PropTypes.arrayOf(PropTypes.object), // from buildVitalsSummary()
  readings: PropTypes.arrayOf(PropTypes.object),
  table: PropTypes.object,
  error: PropTypes.oneOfType([PropTypes.string, PropTypes.object]),
};
