import dayjs from "dayjs";
import { isEmptyArray, isNumber } from "@util";

// Local calendar day of a row's date ("YYYY-MM-DD"), or null when it has none or
// it isn't a valid date. Local, to match how dates are shown to the user.
const getLocalDayKey = (date) => {
  if (date == null || date === "") return null;
  const d = dayjs(date);
  return d.isValid() ? d.format("YYYY-MM-DD") : null;
};

/* ---------------------------------------------
 * Response rows: ordering and picking current / previous
 * --------------------------------------------- */

export const dedupeByDateLatest = (arr) => {
  if (isEmptyArray(arr)) return [];
  const map = new Map();
  arr.forEach((item) => map.set(item.date, item));
  return [...map.values()];
};

/**
 * Sorts response data by newest date first
 *
 * @param {Array<Object>} rdata - Array of response objects with date property
 * @returns {Array<Object>} Sorted copy of response array
 */
export function sortResponsesNewestFirst(rdata = []) {
  return [...rdata].sort((a, b) => {
    const dateA = a?.date ? new Date(a.date).getTime() : 0;
    const dateB = b?.date ? new Date(b.date).getTime() : 0;
    return dateB - dateA;
  });
}

/**
 * Gets the most recent response row from response data
 *
 * @param {Array<Object>} rdata - Response data array
 * @returns {Object|null} Most recent response or null if empty
 */
export function getMostRecentResponseRow(rdata = []) {
  return sortResponsesNewestFirst(rdata)[0] || null;
}

/**
 * Gets the previous response row that has a valid score
 * Skips responses from the same calendar day as the current one, so two
 * responses from the same day are never compared with each other
 *
 * @param {Array<Object>} rdata - Response data array
 * @returns {Object|null} Previous response with score or null if not found
 */
export function getPreviousResponseRowWithScore(rdata = []) {
  const rows = sortResponsesNewestFirst(rdata);
  if (isEmptyArray(rows) || rows.length < 2) return null;

  let prev = null;
  const currentItem = rows[0];
  const currentDay = getLocalDayKey(currentItem?.date);

  for (let i = 1; i < rows.length; i++) {
    const item = rows[i];
    if (currentDay && getLocalDayKey(item?.date) === currentDay) {
      continue;
    }
    if (isNumber(item?.score)) {
      prev = item;
      break;
    }
  }

  return prev;
}
