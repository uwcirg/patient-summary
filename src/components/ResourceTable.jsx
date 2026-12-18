import * as React from "react";
import PropTypes from "prop-types";
import Alert from "@mui/material/Alert";
import Chip from "@mui/material/Chip";
import ErrorComponent from "@components/ErrorComponent";
import DataTable from "@/components/DataTable";
import ObservationValue from "@/components/ObservationValue";
import { isEmptyArray } from "@/util";

// A column may still pass its own `render` function; that always wins over `renderer`.
const cellRenderers = {
  statusChip: (row, column) => {
    const value = row?.[column.field];
    if (value == null || value === "") return column.emptyValue ?? "--";
    const isActive = String(value).toLowerCase() === "active";
    return (
      <Chip
        label={value}
        color={isActive ? "success" : "default"}
        size="small"
        sx={isActive ? { fontWeight: "bold" } : undefined}
      />
    );
  },
  observationValue: (row) => <ObservationValue row={row} />,
};

const resolveColumns = (columns = []) =>
  columns.map(({ renderer, ...column }) => {
    if (!renderer || column.render) return column;
    const renderCell = cellRenderers[renderer];
    if (!renderCell) {
      if (import.meta.env?.DEV) console.warn(`ResourceTable: unknown renderer "${renderer}" on "${column.field}"`);
      return column;
    }
    return { ...column, render: (row) => renderCell(row, column) };
  });

export default function ResourceTable({
  data,
  columns,
  defaultOrderBy,
  defaultOrder = "desc",
  emptyMessage = "No recorded data",
  emptyClassName,
}) {
  // Hooks run before the early returns. `columns` comes from module-level config,
  // so this resolves once per section, not on every render.
  const resolvedColumns = React.useMemo(() => resolveColumns(columns), [columns]);
  const rows = React.useMemo(() => (Array.isArray(data) ? data : []), [data]);

  if (data?.error) return <ErrorComponent message={data.error}></ErrorComponent>;

  if (isEmptyArray(rows))
    return (
      <Alert severity="warning" className={emptyClassName}>
        {emptyMessage}
      </Alert>
    );

  return (
    <DataTable
      columns={resolvedColumns}
      data={rows}
      containerSx={{ boxShadow: "none" }}
      defaultOrderBy={defaultOrderBy}
      defaultOrder={defaultOrder}
    />
  );
}

ResourceTable.propTypes = {
  data: PropTypes.oneOfType([PropTypes.array, PropTypes.object]),
  columns: PropTypes.arrayOf(PropTypes.object).isRequired,
  defaultOrderBy: PropTypes.string,
  defaultOrder: PropTypes.oneOf(["asc", "desc"]),
  emptyMessage: PropTypes.string,
  emptyClassName: PropTypes.string,
};
