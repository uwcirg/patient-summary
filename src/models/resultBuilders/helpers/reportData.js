import dayjs from "dayjs";
import { isEmptyArray } from "@util";
import { CUT_OFF_TIMESTAMP_ON_GRAPH, getDateDomain } from "@/config/chart_config";
import { getProcessedQuestionnaireData } from "@/config/questionnaire_config";
import { report_config } from "@/config/report_config";

/* ---------------------------------------------
 * PRO report data assembly
 * --------------------------------------------- */

export function buildReportData({ summaryData = {}, bundle = [] }) {
  const skeleton = Object.assign({}, report_config);
  if (!skeleton || !skeleton.sections || !Array.isArray(skeleton.sections)) {
    console.error("buildReportData: Invalid report_config structure");
    return skeleton || { sections: [] };
  }
  for (const section of skeleton.sections) {
    const tables = section.tables;
    if (isEmptyArray(tables)) {
      console.warn("buildReportData: No tables found in section", section);
      continue;
    }
    const keysToMatch = tables.map((table) => table.dataKeysToMatch ?? []).flat();
    const arrDates = keysToMatch.flatMap((key) => {
      const d = summaryData ? summaryData[key] : null;
      if (!d || isEmptyArray(d.chartData?.data)) return [];
      return d.chartData.data.map((o) => o.date);
    });
    const dates = !isEmptyArray(arrDates) ? [...new Set(arrDates)] : [];
    const datesToUse = dates.filter((item) => {
      const timestamp = item instanceof Date ? item.getTime() : new Date(item).getTime();
      return timestamp > CUT_OFF_TIMESTAMP_ON_GRAPH;
    });
    const hasOlderData = !!dates.find((item) => {
      const timestamp = item instanceof Date ? item.getTime() : new Date(item).getTime();
      return timestamp < CUT_OFF_TIMESTAMP_ON_GRAPH;
    });
    let truncationTimestamp;
    if (hasOlderData && datesToUse.length > 0) {
      const minTimestamp = Math.min(...datesToUse.map((d) => new Date(d).getTime()));
      truncationTimestamp = dayjs(minTimestamp).subtract(2, "month").valueOf();
    } else if (hasOlderData) {
      // fallback: truncate relative to cutoff or last date
      truncationTimestamp = dayjs(CUT_OFF_TIMESTAMP_ON_GRAPH).subtract(2, "month").valueOf();
    }
    let xDomain = getDateDomain(dates, {
      padding: dates.length <= 2 ? 0.25 : 0.05,
    });
    tables.forEach((table) => {
      const dataKeysToMatch = table.dataKeysToMatch;
      let rows = [];
      let charts = [];
      if (isEmptyArray(dataKeysToMatch)) {
        return true;
      }
      dataKeysToMatch.forEach((key) => {
        const matchData = summaryData[key];
        const processedData = getProcessedQuestionnaireData(key, { summaryData, bundle });
        let currentData = matchData && matchData.scoringSummaryData ? matchData.scoringSummaryData : null;
        if (!currentData) {
          currentData = processedData?.scoringSummaryData;
        }
        const chartData =
          summaryData[key] && summaryData[key].chartData ? summaryData[key].chartData : processedData?.chartData;
        if (!currentData) {
          console.warn(`buildReportData: No scoringSummaryData found for key "${key}"`);
        }
        rows.push({
          ...(currentData ?? {}),
        });
        if (chartData) {
          charts.push({
            ...(chartData ?? {}),
            truncationTimestamp,
            xDomain,
          });
        }
      });
      table.rows = rows;
      table.charts = charts;
    });
  }
  return skeleton;
}
