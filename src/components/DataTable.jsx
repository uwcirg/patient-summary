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
import Collapse from "@mui/material/Collapse";
import IconButton from "@mui/material/IconButton";
import KeyboardArrowDownIcon from "@mui/icons-material/KeyboardArrowDown";
import KeyboardArrowUpIcon from "@mui/icons-material/KeyboardArrowUp";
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

// Expandable rows (optional):
//   renderDetail(row) – content shown under a row when its arrow is clicked; return
//                       null for rows with nothing to show (no arrow for those).
//   printDetail(row)  – plain text printed under the row in the print table.
//   detailLabel(row)  – accessible name of the arrow button.
export default function DataTable({
  columns,
  data,
  maxWidth,
  containerSx,
  defaultOrder,
  defaultOrderBy,
  renderDetail,
  printDetail,
  detailLabel,
}) {
  const theme = useTheme();
  const bgColor = theme?.palette?.lightest?.main ?? "#FFF";
  // const bgColor = "#76829a";
  // const cellColor = "#FFF";

  const [page, setPage] = React.useState(0);
  const [rowsPerPage, setRowsPerPage] = React.useState(10);
  const [orderBy, setOrderBy] = React.useState(defaultOrderBy || columns[0]?.field || "");
  const [order, setOrder] = React.useState(defaultOrder || "asc");
  // Keys of expanded rows. Keyed by row id, so a row stays open when sorting or paging.
  const [expanded, setExpanded] = React.useState(() => new Set());
  const hasDetail = typeof renderDetail === "function";
  const getRowKey = (row, index) => row?.id ?? `row_${index}`;
  const toggleRow = (key) =>
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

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
            {printRows.map((result, rowIndex) => {
              const detailText = typeof printDetail === "function" ? printDetail(result) : null;
              return (
                <React.Fragment key={`print_row_${result.id}_${rowIndex}`}>
                  <tr>
                    {displayColumns.map((column, index) => (
                      <td key={`print_cell_${index}`}>{getPrintValue(column, result)}</td>
                    ))}
                  </tr>
                  {detailText && (
                    <tr className="print-detail">
                      <td colSpan={displayColumns.length - 1}>{detailText}</td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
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
          <TableHead className="summary-header" sx={{ backgroundColor: bgColor }}>
            <TableRow>
              {hasDetail && <TableCell padding="checkbox" aria-label="Show details" />}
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
            {paginatedData.map((row, rowIndex) => {
              const key = getRowKey(row, currentPage * rowsPerPage + rowIndex);
              const detail = hasDetail ? renderDetail(row) : null;
              const isOpen = detail != null && expanded.has(key);
              const detailId = `detail_${String(key).replace(/[^\w-]/g, "_")}`;
              return (
                <React.Fragment key={`row_${key}_${rowIndex}`}>
                  <TableRow
                    // drop the divider between a row and its open detail panel
                    sx={
                      hasDetail
                        ? {
                            "& > td": { borderBottom: isOpen ? "unset" : undefined },
                            backgroundColor: isOpen ? "#f9f6f5" : "#FFF",
                          }
                        : undefined
                    }
                  >
                    {hasDetail && (
                      <TableCell padding="checkbox">
                        {detail != null && (
                          <IconButton
                            size="small"
                            aria-expanded={isOpen}
                            aria-controls={detailId}
                            aria-label={detailLabel ? detailLabel(row) : "Show details"}
                            title={detailLabel ? detailLabel(row) : "Show details"}
                            onClick={() => toggleRow(key)}
                          >
                            {isOpen ? <KeyboardArrowUpIcon color="primary" /> : <KeyboardArrowDownIcon />}
                          </IconButton>
                        )}
                      </TableCell>
                    )}
                    {visibleColumns.map((column, colIndex) => (
                      <TableCell
                        key={`cell_${key}_${rowIndex}_${colIndex}`}
                        className={column.cellClass ?? ""}
                        sx={column.cellStyle ?? {}}
                      >
                        {renderCellContent(column, row)}
                      </TableCell>
                    ))}
                  </TableRow>
                  {detail != null && (
                    <TableRow>
                      <TableCell
                        id={detailId}
                        colSpan={visibleColumns.length + 1}
                        sx={{ py: 0, ...(isOpen ? {} : { borderBottom: "none" }) }}
                      >
                        <Collapse in={isOpen} timeout="auto" unmountOnExit>
                          {detail}
                        </Collapse>
                      </TableCell>
                    </TableRow>
                  )}
                </React.Fragment>
              );
            })}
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
            overflow: "hidden"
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
  renderDetail: PropTypes.func,
  printDetail: PropTypes.func,
  detailLabel: PropTypes.func,
};
