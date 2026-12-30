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
import ResourceTable from "@/components/ResourceTable";

function GroupHeading({ title, count }) {
  return (
    <Typography variant="subtitle2" component="h3" sx={{ mt: 0.5 }}>
      {title} ({count})
    </Typography>
  );
}
GroupHeading.propTypes = { title: PropTypes.string.isRequired, count: PropTypes.number.isRequired };

// Full Procedures section:
//   1. Surgical history
//   2. Other procedures (diagnostic, therapeutic, uncategorized)
//   3. Counselling, education and other routine procedures, collapsed
// Each group is newest first; columns and the other table settings (sorting,
// detail panel) come from the sections config. When there is only one group, its
// table is shown alone: a heading would just repeat the section's title and count.
export default function Procedures({
  surgical = [],
  clinical = [],
  routine = [],
  titles,
  error,
  emptyMessage,
  emptyClassName,
  ...tableSettings
}) {
  if (error) return <ErrorComponent message={error}></ErrorComponent>;

  if (!surgical.length && !clinical.length && !routine.length)
    return (
      <Alert severity="info" className={emptyClassName}>
        {emptyMessage}
      </Alert>
    );

  const tableProps = tableSettings; // columns, defaultOrderBy, defaultOrder, detailRenderer, detailLabel, printDetail

  const filledGroups = [surgical, clinical, routine].filter((rows) => rows.length > 0);
  if (filledGroups.length === 1)
    return (
      <div className="procedures">
        <ResourceTable data={filledGroups[0]} {...tableProps} />
      </div>
    );

  return (
    <Stack spacing={1} className="procedures">
      {surgical.length > 0 && (
        <section className="procedures-surgical">
          <GroupHeading title={titles.surgical} count={surgical.length} />
          <ResourceTable data={surgical} {...tableProps} />
        </section>
      )}

      {clinical.length > 0 && (
        <section className="procedures-other">
          <GroupHeading title={titles.clinical} count={clinical.length} />
          <ResourceTable data={clinical} {...tableProps} />
        </section>
      )}

      {routine.length > 0 && (
        <Accordion disableGutters variant="outlined" className="procedures-routine">
          <AccordionSummary
            expandIcon={<ExpandMoreIcon />}
            // Expand icon right next to the label (see the Allergies section).
            sx={{
              justifyContent: "flex-start",
              [`& .${accordionSummaryClasses.content}`]: { flexGrow: 0, mr: 0.5 },
            }}
          >
            <Typography variant="body2">
              {titles.routine} ({routine.length})
            </Typography>
          </AccordionSummary>
          <AccordionDetails sx={{ p: 0 }}>
            <ResourceTable data={routine} {...tableProps} />
          </AccordionDetails>
        </Accordion>
      )}
    </Stack>
  );
}

Procedures.propTypes = {
  // from Procedure.group()
  surgical: PropTypes.arrayOf(PropTypes.object),
  clinical: PropTypes.arrayOf(PropTypes.object),
  routine: PropTypes.arrayOf(PropTypes.object),
  titles: PropTypes.objectOf(PropTypes.string).isRequired, // of the groups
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
