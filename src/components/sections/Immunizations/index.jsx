import * as React from "react";
import PropTypes from "prop-types";
import Alert from "@mui/material/Alert";
import ErrorComponent from "@components/ErrorComponent";
import ResourceTable from "@/components/ResourceTable";

// Immunizations section: one row per vaccine (CDC vaccine group), with last dose
// and number of doses. Each row's arrow opens every dose with its details.
// Columns and the detail panel come from the sections config.
export default function Immunizations({ groups = [], error, emptyMessage, emptyClassName, ...tableConfig }) {
  if (error) return <ErrorComponent message={error}></ErrorComponent>;

  if (!groups.length)
    return (
      <Alert severity="info" className={emptyClassName}>
        {emptyMessage}
      </Alert>
    );

  return <ResourceTable data={groups} {...tableConfig} />;
}

Immunizations.propTypes = {
  // from Immunization.group()
  groups: PropTypes.arrayOf(PropTypes.object),
  error: PropTypes.oneOfType([PropTypes.string, PropTypes.object]),
  columns: PropTypes.arrayOf(PropTypes.object).isRequired,
  defaultOrderBy: PropTypes.string,
  defaultOrder: PropTypes.oneOf(["asc", "desc"]),
  detailRenderer: PropTypes.string,
  printDetail: PropTypes.func,
  detailLabel: PropTypes.func,
  emptyMessage: PropTypes.string,
  emptyClassName: PropTypes.string,
};
