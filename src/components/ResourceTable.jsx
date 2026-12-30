import * as React from "react";
import PropTypes from "prop-types";
import Alert from "@mui/material/Alert";
import Chip from "@mui/material/Chip";
import ErrorComponent from "@components/ErrorComponent";
import DataTable from "@/components/DataTable";
import ObservationValue from "@/components/sections/Observations/ObservationValue";
import {
  AllergenCell,
  AllergyDetails,
  CriticalityChip,
  hasAllergyDetails,
  ReactionCell,
} from "@/components/sections/Allergies/AllergyParts";
import { hasMedicationDetails, MedicationDetails } from "@/components/sections/Medications/MedicationParts";
import { hasProcedureDetails, ProcedureCell, ProcedureDetails } from "@/components/sections/Procedures/ProcedureParts";
import { ImmunizationDoses, VaccineCell } from "@/components/sections/Immunizations/ImmunizationParts";
import { DocumentCell, DocumentContent } from "@/components/sections/DocumentReferences/DocumentParts";
import { isEmptyArray } from "@/util";

// Named cell renderers the sections config refers to by key (`renderer: "statusChip"`).
// Keeping JSX here rather than in the config means Chip / ObservationValue stay in this
// lazy chunk instead of being pulled into the main bundle with the config.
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
  // Allergy cells (see AllergyParts): flags come from the record itself.
  criticalityChip: (row, column) => {
    const value = row?.[column.field];
    if (value == null || value === "") return column.emptyValue ?? "--";
    return <CriticalityChip value={value} />;
  },
  allergenCell: (row) => <AllergenCell row={row} />,
  reactionCell: (row) => <ReactionCell row={row} />,
  // Procedure cell (see ProcedureParts): status, implant, complication and outcome flags.
  procedureCell: (row) => <ProcedureCell row={row} />,
  // Vaccine group cell (see ImmunizationParts).
  vaccineCell: (row) => <VaccineCell row={row} />,
  // Document title, type and status chips (see DocumentParts).
  documentCell: (row) => <DocumentCell row={row} />,
};

// Named detail panels for expandable rows (`detailRenderer: "<key>"` in the config).
// Like the cell renderers, the JSX stays here so the config remains plain data.
// Return null for a row with nothing to show: it then gets no arrow.
const detailRenderers = {
  allergyDetails: (row) => (hasAllergyDetails(row) ? <AllergyDetails row={row} /> : null),
  medicationDetails: (row) => (hasMedicationDetails(row) ? <MedicationDetails row={row} /> : null),
  procedureDetails: (row) => (hasProcedureDetails(row) ? <ProcedureDetails row={row} /> : null),
  immunizationDoses: (row) => (row?.doses?.length ? <ImmunizationDoses doses={row.doses} /> : null),
  // Loads and shows the document when the row is opened (needs AttachmentFetcherContext for urls).
  documentContent: (row) => <DocumentContent row={row} />,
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
  detailRenderer,
  printDetail,
  detailLabel,
}) {
  // Hooks run before the early returns. `columns` comes from module-level config,
  // so this resolves once per section, not on every render.
  const resolvedColumns = React.useMemo(() => resolveColumns(columns), [columns]);
  const rows = React.useMemo(() => (Array.isArray(data) ? data : []), [data]);
  const renderDetail = detailRenderer ? detailRenderers[detailRenderer] : undefined;
  if (detailRenderer && !renderDetail && import.meta.env?.DEV)
    console.warn(`ResourceTable: unknown detailRenderer "${detailRenderer}"`);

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
      renderDetail={renderDetail}
      printDetail={printDetail}
      detailLabel={detailLabel}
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
  detailRenderer: PropTypes.string,
  printDetail: PropTypes.func,
  detailLabel: PropTypes.func,
};
