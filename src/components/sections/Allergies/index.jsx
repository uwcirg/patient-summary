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
import { NoKnownStatement } from "@/components/sections/Allergies/AllergyParts";
import ResourceTable from "@/components/ResourceTable";

// Full Allergies section:
//   1. "No known allergy" statements (warning if they disagree with listed allergies)
//   2. current allergies, most dangerous first
//   3. inactive / resolved / refuted records, collapsed
// Columns and the other table settings (sorting, detail panel) come from the sections
// config; `inactiveOnly` columns (Status) are only shown in the inactive group, where
// the status actually varies.
export default function Allergies({
  statements = [],
  active = [],
  inactive = [],
  error,
  columns,
  emptyMessage,
  emptyClassName,
  ...tableSettings
}) {
  const activeColumns = React.useMemo(
    () => columns.filter((c) => !c.inactiveOnly).map(({ inactiveOnly: _omit, ...c }) => c),
    [columns],
  );
  const inactiveColumns = React.useMemo(() => columns.map(({ inactiveOnly: _omit, ...c }) => c), [columns]);

  if (error) return <ErrorComponent message={error}></ErrorComponent>;

  if (!statements.length && !active.length && !inactive.length)
    return (
      <Alert severity="info" className={emptyClassName}>
        {emptyMessage}
      </Alert>
    );

  const tableProps = tableSettings; // defaultOrderBy, defaultOrder, detailRenderer, detailLabel, printDetail

  return (
    <Stack spacing={1} className="allergies">
      {statements.map((statement) => (
        <NoKnownStatement key={statement.id ?? statement.noKnownScope} statement={statement} />
      ))}

      {active.length > 0 ? (
        <ResourceTable data={active} columns={activeColumns} {...tableProps} />
      ) : (
        !statements.length && (
          <Alert severity="info" className="allergy-no-active">
            No current allergy recorded
          </Alert>
        )
      )}

      {inactive.length > 0 && (
        <Accordion disableGutters variant="outlined" className="allergies-inactive">
          <AccordionSummary
            expandIcon={<ExpandMoreIcon />}
            // Keep the expand icon right next to the label instead of at the far right:
            // the label area normally stretches (flex-grow: 1) and pushes the icon over.
            sx={{
              justifyContent: "flex-start",
              [`& .${accordionSummaryClasses.content}`]: { flexGrow: 0, mr: 0.5 },
            }}
          >
            <Typography variant="body2">Inactive / resolved ({inactive.length})</Typography>
          </AccordionSummary>
          <AccordionDetails sx={{ p: 0 }}>
            <ResourceTable data={inactive} columns={inactiveColumns} {...tableProps} />
          </AccordionDetails>
        </Accordion>
      )}
    </Stack>
  );
}

Allergies.propTypes = {
  // from AllergyIntolerance.group()
  statements: PropTypes.arrayOf(PropTypes.object),
  active: PropTypes.arrayOf(PropTypes.object),
  inactive: PropTypes.arrayOf(PropTypes.object),
  error: PropTypes.oneOfType([PropTypes.string, PropTypes.object]),
  columns: PropTypes.arrayOf(PropTypes.object).isRequired,
  defaultOrderBy: PropTypes.string,
  defaultOrder: PropTypes.oneOf(["asc", "desc"]),
  detailRenderer: PropTypes.string,
  detailLabel: PropTypes.func,
  printDetail: PropTypes.func,
  emptyMessage: PropTypes.string,
  emptyClassName: PropTypes.string,
};
