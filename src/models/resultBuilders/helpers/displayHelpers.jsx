import Divider from "@mui/material/Divider";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import HorizontalRuleIcon from "@mui/icons-material/HorizontalRule";
import NorthIcon from "@mui/icons-material/North";
import SouthIcon from "@mui/icons-material/South";
import { getDisplayQTitle, getLocaleDateStringFromDate, isEmptyArray, isNumber } from "@util";

/* ---------------------------------------------
 * Display helpers for summary rows (icons, ranges, titles, placeholders)
 * --------------------------------------------- */

export function getComparisonDisplayIconByRow(row, iconProps = {}) {
  const comparison = row?.comparison;
  const comparisonToAlert = row?.comparisonToAlert;
  if (!comparison) return null;
  if (comparison === "equal") return <HorizontalRuleIcon aria-label="No change" {...iconProps} />;
  if (comparisonToAlert === "lower") {
    if (comparison === "lower") return <SouthIcon color="error" aria-label="Change to worse" {...iconProps} />;
    if (comparison === "higher") return <NorthIcon color="info" aria-label="Change to better" {...iconProps} />;
    return comparison;
  } else {
    if (comparison === "higher") return <NorthIcon color="error" aria-label="Change to worse" {...iconProps} />;
    if (comparison === "lower") return <SouthIcon color="info" aria-label="Change to better" {...iconProps} />;
    return comparison;
  }
}

export function getScoreRangeDisplayByRow(row) {
  if (!row) return null;
  const { responses, minScore, maxScore, minimumScore, maximumScore, score } = row;
  if (!responses || isEmptyArray(responses)) return "";
  if (score == null) return "";
  const minScoreToUse = isNumber(minScore) ? minScore : isNumber(minimumScore) ? minimumScore : 0;
  const maxScoreToUse = isNumber(maxScore) ? maxScore : isNumber(maximumScore) ? maximumScore : 0;
  if (!isNumber(minScoreToUse) || !isNumber(maxScoreToUse)) return "";
  if (minScoreToUse === maxScoreToUse) return "";
  return `( ${minScoreToUse} - ${maxScoreToUse} )`;
}

export function getNumAnsweredDisplayByRow(row) {
  if (!row) return null;
  const { responses, totalItems, totalAnsweredItems } = row;
  if (!responses || isEmptyArray(responses)) return "No";
  if (!totalItems && !totalAnsweredItems) return "No";
  if (totalItems === 1 && totalAnsweredItems === 1) return "Yes";
  if (isNumber(totalAnsweredItems) && isNumber(totalItems))
    return (
      <Stack
        spacing={0.4}
        aria-label={`${totalAnsweredItems} of ${totalItems} items answered`}
        role="img"
        sx={{
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Typography variant="body2">{totalAnsweredItems}</Typography>
        <Divider flexItem sx={{ width: 24, alignSelf: "auto", backgroundColor: "rgba(132, 129, 129, 0.6)" }} />
        <Typography variant="body2">{totalItems}</Typography>
      </Stack>
    );
  if (totalAnsweredItems) return "Yes";
  return "No";
}

export function getTitleByRow(row) {
  if (!row) return "Untitled Measure";
  let title = "";
  if (row.title) {
    title = row.title;
  } else if (row.instrumentName) {
    title = row.instrumentName;
  } else if (row.key) {
    title = row.key;
  } else {
    if (row.questionnaire && row.questionnaire.title) {
      title = row.questionnaire.title;
    }
  }
  if (title) return getDisplayQTitle(title);
  return "Untitled Measure";
}

export function getNormalizedRowTitleDisplay(text, row) {
  if (!text) return "";
  return text.replace("{date}", row?.date ? getLocaleDateStringFromDate(row?.date) : "most recent");
}

export function getNoDataDisplay() {
  return <span className="no-data-wrapper">-</span>;
}
