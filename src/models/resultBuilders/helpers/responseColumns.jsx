import React from "react";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { isEmptyArray, normalizeStr, normalizeHTMLStr } from "@util";
import Scoring from "@components/Score";
import Meaning from "@components/Meaning";
import { EMPTY_CELL_STRING, IS_QUESTION_COLUMN_KEYWORDS } from "@/consts";

/* ---------------------------------------------
 * Column definitions for the responses-by-date table
 * --------------------------------------------- */

export function getResponseColumns(data) {
  if (isEmptyArray(data)) return [];
  const dates = data ?? [];

  // tiny safe normalizer to avoid raw objects rendering
  const normalize = (v) => {
    if (v == null || String(v) === "" || String(v) === "null" || String(v) === "undefined") return EMPTY_CELL_STRING;
    if (typeof v === "string" || typeof v === "number") {
      if (String(v).toLowerCase() === "tbd") return EMPTY_CELL_STRING;
      return v;
    }
    if (React.isValidElement(v)) return v;
    if (Array.isArray(v)) return v.join(", ");
    return EMPTY_CELL_STRING;
  };

  return [
    {
      title: "",
      field: "question",
      filtering: false,
      sorting: false,
      cellStyle: {
        position: "sticky",
        left: 0,
        backgroundColor: "#FFF",
        borderRight: "1px solid rgba(224, 224, 224, 1)",
        minWidth: "240px",
      },
      render: (rowData) => {
        const q = rowData?.question ?? "";
        const config = rowData?.config;
        const normalizedClean = normalizeHTMLStr(q);
        const isQuestion =
          rowData?.isWeightedLabel ||
          normalizeStr(q) === normalizeStr(config?.title) ||
          (IS_QUESTION_COLUMN_KEYWORDS.some(
            (keyword) => normalizedClean === keyword || normalizedClean.includes(keyword),
          ) &&
            normalizedClean.length < 50);

        if (typeof q === "string" && isQuestion) {
          return (
            <Stack
              className={`${isQuestion ? "question-row" : ""}`}
              sx={{
                flexDirection: "column",
                gap: 0.25,
              }}
            >
              <div>
                <b>{q}</b>
              </div>
              {rowData.subtitle && <Typography variant="caption">{rowData.subtitle}</Typography>}
            </Stack>
          );
        }
        // // fall back to normalized string if not a plain string
        if (typeof q !== "string") return normalize(q);
        return q;
      },
    },
    ...dates.map((item, index) => {
      const cellClass = `${item.readOnly ? "readOnly" : ""}`;
      return {
        id: `date_${item.id}_${index}`,
        title: item.columnDisplayDate,
        source: item.source,
        field: item.id, // the row is expected to have row[item.id]
        cellStyle: {
          minWidth: "148px",
          borderRight: "1px solid #ececec",
          padding: "6px 8px",
        },
        cellClass: cellClass,
        render: (rowData) => {
          const rowDataItem = rowData?.[item.id];
          // explicit placeholders prevent React from trying to render objects
          if (
            rowDataItem == null ||
            String(rowDataItem) === "" ||
            String(rowDataItem) === "null" ||
            String(rowDataItem) === "undefined"
          )
            return EMPTY_CELL_STRING;
          if (rowDataItem.isQuestionRow) {
            return <span className="question-cell"></span>;
          }
          const { key, ...rest } = rowDataItem;
          if (rowDataItem.hasMeaningOnly) {
            if (!rowDataItem.meaning) return EMPTY_CELL_STRING;
            return <Meaning {...rest}></Meaning>;
          }
          // numeric score path
          if (rowDataItem.score != null) {
            return (
              <Stack
                className="score-wrapper"
                sx={{
                  gap: 1,
                }}
              >
                <Scoring
                  // instrumentId is optional; provide if we have it on the cell
                  instrumentId={rowDataItem.instrumentId}
                  score={rowDataItem.score}
                  // pass only the params object; Scoring already expects an object here
                  scoreParams={{ ...rowDataItem }}
                />
                <Meaning {...rest}></Meaning>
              </Stack>
            );
          }
          return normalize(rowDataItem);
        },
      };
    }),
  ];
}
