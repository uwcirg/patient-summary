import * as React from "react";
import PropTypes from "prop-types";
import Alert from "@mui/material/Alert";
import Chip from "@mui/material/Chip";
import ErrorComponent from "@components/ErrorComponent"; // renamed: `Error` shadowed the global Error
import DataTable from "@/components/DataTable";
import { isEmptyArray } from "@/util";

const columns = [
  { title: "ID", field: "id", hidden: true },
  { title: "Date", field: "dateText", emptyValue: "--", cellStyle: { minWidth: { lg: 120 } } },
  { title: "Medication", field: "displayText", emptyValue: "--" },
  // { title: "Source", field: "sourceLabel", emptyValue: "--" },
  {
    title: "Status",
    field: "status",
    emptyValue: "--",
    render: (rowData) =>
      String(rowData.status).toLowerCase() === "active" ? (
        <Chip label={rowData.status} color="success" sx={{ fontWeight: "bold" }} size="small" />
      ) : (
        <Chip label={rowData.status} color="default" size="small" />
      ),
  },
];
//const printColumns = columns.filter((c) => !c.hidden);

export default function Medications({ data }) {
  const rows = React.useMemo(() => {
    if (!Array.isArray(data)) return [];
    return data;
  }, [data]);

  if (data?.error) return <ErrorComponent message={data.error}></ErrorComponent>;

  if (isEmptyArray(rows))
    return (
      <Alert severity="warning" className="medication-no-data">
        No recorded medication
      </Alert>
    );

  return (
    <DataTable
      columns={columns}
      data={rows}
      containerSx={{ boxShadow: "none" }}
      defaultOrder="desc"
      defaultOrderBy="dateText"
    />
  );
}

Medications.propTypes = {
  data: PropTypes.oneOfType([PropTypes.array, PropTypes.object]),
};
