import * as React from "react";
import PropTypes from "prop-types";
import { useTheme } from "@mui/material/styles";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TablePagination from "@mui/material/TablePagination";
// import TableSortLabel, { tableSortLabelClasses } from "@mui/material/TableSortLabel";
import TableSortLabel from "@mui/material/TableSortLabel";
import Paper from "@mui/material/Paper";
import { isEmptyArray } from "@/util";

const isEmptyValue = (value) => value === null || value === undefined || value === "";

const getEmptyText = (column) => column.emptyValue || column.emptyText || "";

// The key a column sorts by: `sortField` when set (e.g. a raw ISO date behind a
// formatted `dateText`), otherwise the displayed `field`.
const getSortKey = (columns, orderBy) => {
  if (!orderBy) return "";
  const column = columns.find((c) => c.field === orderBy);
  // defaultOrderBy may also name a raw field that isn't a column; sort by it directly.
  return column?.sortField || orderBy;
};

// numeric: true so "10" sorts after "9" in text values such as "10 mg".
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

const compareValues = (a, b) => {
  if (typeof a === "string" && typeof b === "string") return collator.compare(a, b);
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
};

const sortRows = (rows, sortKey, order) => {
  if (!sortKey) return rows;
  const direction = order === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const aValue = a?.[sortKey];
    const bValue = b?.[sortKey];
    const aEmpty = isEmptyValue(aValue);
    const bEmpty = isEmptyValue(bValue);
    // Empty values always go last, in both directions. 0 and false are real values.
    if (aEmpty || bEmpty) return aEmpty === bEmpty ? 0 : aEmpty ? 1 : -1;
    return compareValues(aValue, bValue) * direction;
  });
};

// Plain-text value for the print table: `printValue(row)` when a column needs one,
// otherwise the field value, falling back to the column's empty text.
const getPrintValue = (column, row) => {
  const value = column.printValue ? column.printValue(row) : row?.[column.field];
  return isEmptyValue(value) ? getEmptyText(column) : value;
};

export default function DataTable({ columns, data, maxWidth, containerSx, defaultOrder, defaultOrderBy }) {
  const theme = useTheme();
  const bgColor = theme?.palette?.lightest?.main ?? "#FFF";
  // const bgColor = "#76829a";
  // const cellColor = "#FFF";

  const [page, setPage] = React.useState(0);
  const [rowsPerPage, setRowsPerPage] = React.useState(10);
  const [orderBy, setOrderBy] = React.useState(defaultOrderBy || columns[0]?.field || "");
  const [order, setOrder] = React.useState(defaultOrder || "asc");

  const rows = React.useMemo(() => (Array.isArray(data) ? data : []), [data]);
  const sortKey = getSortKey(columns, orderBy);
  const sortedData = React.useMemo(() => sortRows(rows, sortKey, order), [rows, sortKey, order]);

  // If the data shrinks while a later page is open, show the last page that exists
  // instead of an empty one. Worked out during render rather than with a setState in
  // an effect, so there is no extra render and no empty frame.
  const lastPage = Math.max(0, Math.ceil(rows.length / rowsPerPage) - 1);
  const currentPage = Math.min(page, lastPage);

  const handleChangePage = (event, newPage) => {
    setPage(newPage);
  };

  const handleChangeRowsPerPage = (event) => {
    setRowsPerPage(parseInt(event.target.value, 10));
    setPage(0);
  };

  const handleRequestSort = (columnField) => {
    const isAsc = orderBy === columnField && order === "asc";
    setOrder(isAsc ? "desc" : "asc");
    setOrderBy(columnField);
    setPage(0);
  };

  const renderCellContent = (column, rowData) => {
    if (column.render) {
      return column.render(rowData);
    }
    const value = rowData[column.field];
    return value ?? getEmptyText(column);
  };

  const renderPrintView = (displayColumns, printRows) => {
    return (
      <div className="print-only">
        <table>
          <thead>
            <tr>
              {displayColumns.map((column, index) => (
                <th key={`print_head_${index}`}>{column.title}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {printRows.map((result, rowIndex) => (
              <tr key={`print_row_${result.id}_${rowIndex}`}>
                {displayColumns.map((column, index) => (
                  <td key={`print_cell_${index}`}>{getPrintValue(column, result)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  if (isEmptyArray(rows)) return null;

  const visibleColumns = columns.filter((column) => !column.hidden);
  const paginatedData = sortedData.slice(currentPage * rowsPerPage, currentPage * rowsPerPage + rowsPerPage);

  return (
    <>
      <TableContainer
        component={Paper}
        className="print-hidden"
        sx={{
          maxWidth: maxWidth || {
            xs: "460px",
            sm: "100%",
          },
          ...containerSx,
        }}
      >
        <Table size="small">
          <TableHead sx={{ backgroundColor: bgColor }}>
            <TableRow>
              {visibleColumns.map((column, index) => (
                <TableCell
                  key={`header_${index}`}
                  sortDirection={orderBy === column.field ? order : false}
                  sx={{
                    // color: cellColor,
                    ...column.cellStyle,
                  }}
                >
                  <TableSortLabel
                    active={orderBy === column.field}
                    direction={orderBy === column.field ? order : "asc"}
                    onClick={() => handleRequestSort(column.field)}
                    // sx={{
                    //   color: cellColor,
                    //   "&:hover, &:focus": { color: cellColor },
                    //   [`&.${tableSortLabelClasses.active}`]: { color: cellColor },
                    //   [`& .${tableSortLabelClasses.icon}`]: { color: `${cellColor} !important` },
                    // }}
                  >
                    {column.title}
                  </TableSortLabel>
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {paginatedData.map((row, rowIndex) => (
              <TableRow key={`row_${row.id}_${rowIndex}`}>
                {visibleColumns.map((column, colIndex) => (
                  <TableCell
                    key={`cell_${row.id}_${rowIndex}_${colIndex}`}
                    className={column.cellClass ?? ""}
                    sx={column.cellStyle ?? {}}
                  >
                    {renderCellContent(column, row)}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <TablePagination
          rowsPerPageOptions={[5, 10, 25]}
          component="div"
          count={rows.length}
          rowsPerPage={rowsPerPage}
          page={currentPage}
          onPageChange={handleChangePage}
          onRowsPerPageChange={handleChangeRowsPerPage}
          showFirstButton
          showLastButton
          sx={{
            "& .MuiTablePagination-toolbar": {
              flexWrap: "wrap",
              gap: theme.spacing(1),
            },
          }}
        />
      </TableContainer>
      {/* Print the full list in the same order as on screen */}
      {renderPrintView(visibleColumns, sortedData)}
    </>
  );
}

DataTable.propTypes = {
  columns: PropTypes.arrayOf(
    PropTypes.shape({
      title: PropTypes.string.isRequired,
      field: PropTypes.string.isRequired,
      sortField: PropTypes.string,
      printValue: PropTypes.func,
      hidden: PropTypes.bool,
      cellStyle: PropTypes.object,
      cellClass: PropTypes.string,
      emptyValue: PropTypes.string,
      emptyText: PropTypes.string,
      render: PropTypes.func,
    }),
  ).isRequired,
  data: PropTypes.array.isRequired,
  maxWidth: PropTypes.oneOfType([PropTypes.string, PropTypes.object]),
  containerSx: PropTypes.object,
  defaultOrderBy: PropTypes.string,
  defaultOrder: PropTypes.oneOf(["asc", "desc"]),
};
