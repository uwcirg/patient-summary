import * as React from "react";
import PropTypes from "prop-types";
import Alert from "@mui/material/Alert";
import ErrorComponent from "@components/ErrorComponent"; // renamed: `Error` shadowed the global Error
import DataTable from "@/components/DataTable";
import ObservationValue from "@/components/ObservationValue";
import { isEmptyArray } from "@/util";

const columns = [
  { title: "ID", field: "id", hidden: true },
  { title: "Date", field: "dateText", emptyValue: "--", cellStyle: { minWidth: { lg: 120 } } },
  { title: "Type", field: "displayText", emptyValue: "--" },
  // {
  //   title: "Result",
  //   field: "displayValueWithRef",
  //   emptyValue: "--",
  //   render: (rowData) =>
  //     rowData.displayValueWithRef ?? rowData.displayValue ?? rowData.valueText ?? "--",
  // },
  {
    title: "Result",
    field: "resultText", // plain text, used for sorting/search
    render: (rowData) => <ObservationValue row={rowData} />,
  },
  { title: "Category", field: "category", emptyValue: "--" },
  // {
  //   title: "Status",
  //   field: "status",
  //   emptyValue: "--",
  //   render: (rowData) => (
  //     <span className={rowData.status === "final" ? "text-success" : "text-warning"}>{rowData.status}</span>
  //   ),
  // },
];

const toRows = (data) => {
  if (!Array.isArray(data)) return [];
  return data;
};

export default function Observations({ data }) {
  const rows = React.useMemo(() => toRows(data), [data]);

  if (data?.error) return <ErrorComponent message={data.error}></ErrorComponent>;

  if (isEmptyArray(rows))
    return (
      <Alert severity="warning" className="observation-no-data">
        No recorded observation
      </Alert>
    );

  return (
    <DataTable
      columns={columns}
      data={rows}
      containerSx={{ boxShadow: "none" }}
      defaultOrderBy="dateText"
      defaultOrder="desc"
    />
  );
}

Observations.propTypes = {
  data: PropTypes.oneOfType([PropTypes.array, PropTypes.object]),
};
