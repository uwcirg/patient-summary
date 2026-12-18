import * as React from "react";
import PropTypes from "prop-types";
import Alert from "@mui/material/Alert";
import Chip from "@mui/material/Chip";
import Error from "@/components/ErrorComponent";
import DataTable from "@/components/DataTable";
import { isEmptyArray } from "@/util";

export default function Conditions(props) {
  const { data } = props;
  const columns = [
    {
      title: "ID",
      field: "id",
      hidden: true,
    },
    {
      title: "Date",
      field: "recordedDate",
      cellStyle: { minWidth: { lg: 120 } },
    },
    {
      title: "Condition",
      field: "condition",
    },
    // {
    //   title: "Onset Date",
    //   field: "onsetDateTime",
    // },
    {
      title: "Status",
      field: "clinicalStatus",
      emptyText: "--",
      render: (rowData) =>
        String(rowData.clinicalStatus).toLowerCase() === "active" ? (
          <Chip label={rowData.clinicalStatus} color="success" sx={{ fontWeight: "bold" }} size="small" />
        ) : (
          <Chip label={rowData.clinicalStatus} color="default" size="small" />
        ),
    },
  ];

  if (data?.error) {
    return <Error message={data.error}></Error>;
  }

  if (isEmptyArray(data))
    return (
      <Alert severity="warning" className="condition-no-data">
        No recorded condition
      </Alert>
    );

  return (
    <DataTable
      columns={columns}
      data={data}
      containerSx={{ boxShadow: "none" }}
      defaultOrderBy="recordedDate"
      defaultOrder="desc"
    />
  );
}

Conditions.propTypes = {
  data: PropTypes.array,
};
