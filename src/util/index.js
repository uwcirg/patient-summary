import dayjs from "dayjs";
import ChartConfig from "@config/chart_config";
import defaultSections, { sections } from "@config/sections_config";
import { CONVERSIONS, DEFAULT_TOOLBAR_HEIGHT, QUESTIONNAIRE_ANCHOR_ID_PREFIX, queryNeedPatientBanner } from "@/consts";

export const shortDateRE = /^\d{4}-\d{2}-\d{2}$/; // matches '2012-04-05'
export const dateREZ =
  /^(?:(?:19|20)\d{2}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|02-(?:0[1-9]|1\d|2[0-8]))|(?:(?:19|20)(?:[02468][048]|[13579][26])-02-29))T([01]\d|2[0-3]):[0-5]\d:[0-5]\dZ$/; //match '2023-11-10T18:30:49Z' with required UTC

/*
 * return Date object for a given input date string
 * @params input date string to be converted
 */
export function getDateObjectInLocalDateTime(input) {
  if (!input) return null;
  if (shortDateRE.test(input)) {
    // If input is in short ISO date (YYYY-MM-DD), appending "T00:00:00" to allow correct conversion to local date/time
    return new Date(input + "T00:00:00");
  }
  if (dateREZ.test(input)) {
    // If input is already a full ISO 8601 timestamp, pass it as-is
    // a date string with a Z designator will result in a local date/time when passed to Date object
    return new Date(input);
  }
  return new Date(input);
}

export function getCorrectedISODate(dateString) {
  if (!dateString || dateString instanceof Date) return dateString;
  let correctedDate = getDateObjectInLocalDateTime(dateString);
  return correctedDate.toISOString().split("T")[0]; // just the date portion
}

export function getDisplayQTitle(questionnaireId) {
  if (!questionnaireId) return "";
  return String(questionnaireId.replace(/cirg-/gi, "").replace(/_/g, " "));
}

export function isValidDate(date) {
  // If it's already a Date object, check if it's valid
  if (Object.prototype.toString.call(date) === "[object Date]") {
    return !isNaN(date);
  }

  // If it's a string, try to parse it
  if (typeof date === "string") {
    const parsed = new Date(date);
    return !isNaN(parsed);
  }

  return false;
}

/**
 * Validates and formats datetime string to minute precision
 *
 * @param {string} dtString - ISO datetime string
 * @returns {string} Formatted datetime (YYYY-MM-DDTHH:MM) or original if invalid
 */
export function trimToMinutes(dtString) {
  // date validation
  if (!dtString) return dtString;
  const d = new Date(dtString);
  if (isNaN(d.getTime())) {
    console.warn(`trimToMinutes: Invalid date string "${dtString}"`);
    return dtString;
  }
  //return d.toISOString().slice(0, 16);
  return dayjs(dtString).format("YYYY-MM-DDTHH:mm");
}

export function getChartConfig(questionnaireId) {
  if (!questionnaireId) return ChartConfig["default"];
  const qChartConfig = ChartConfig[questionnaireId.toLowerCase()];
  if (qChartConfig) return { ...ChartConfig["default"], ...qChartConfig };
  const matchItems = Object.values(ChartConfig);
  const matchConfig = matchItems.find((item) => {
    if (!item.keys || isEmptyArray(item.keys)) return false;
    const arrMatches = item.keys.map((key) => key.toLowerCase());
    return arrMatches.indexOf(questionnaireId.toLowerCase()) !== -1;
  });
  if (matchConfig) return { ...ChartConfig["default"], ...matchConfig };
  return ChartConfig["default"];
}

export function getEnvAboutContent() {
  return getEnv("REACT_APP_ABOUT_CONTENT");
}

export function getEnvAppTitle() {
  return getEnv("REACT_APP_TITLE") || "CNICS HIV Patient Reported Outcomes Summary";
}

export function getEnvQuestionnaireList() {
  const configList = getEnv("REACT_APP_QUESTIONNAIRES");
  if (configList)
    return [
      ...new Set(
        configList
          .split(",")
          .filter((item) => item)
          .map((item) => item.trim()),
      ),
    ];
  return [];
}

export function getSectionsToShow() {
  const configSections = getEnv("REACT_APP_SECTIONS");
  if (!configSections) return defaultSections;
  let sectionsToShow = [];
  const targetSections = configSections.split(",").map((item) => {
    if (!item) return null;
    item = String(item).trim().toLowerCase();
    return item;
  });
  sections.forEach((section) => {
    if (targetSections.indexOf(section.id.toLowerCase()) !== -1) {
      sectionsToShow.push(section);
    }
  });
  if (!isEmptyArray(sectionsToShow)) return sectionsToShow;
  return defaultSections;
}
export function imageOK(img) {
  if (!img) {
    return false;
  }
  if (!img.getAttribute("src")) {
    return false;
  }
  if (!img.complete) {
    return false;
  }
  if (typeof img.naturalWidth !== "undefined" && img.naturalWidth === 0) {
    return false;
  }
  return true;
}

export function injectFaviconByProject() {
  let faviconEl = document.querySelector("link[rel*='icon']");
  if (!faviconEl) return;
  const projectId = getEnv("REACT_APP_PROJECT_ID");
  if (!projectId) return;
  faviconEl.href = `/assets/${projectId}/img/favicon.ico`;
}

export function isInViewport(element) {
  if (!element) return false;
  const rect = element.getBoundingClientRect();
  return (
    rect.top >= 0 &&
    rect.left >= 0 &&
    rect.bottom <= (window.innerHeight || document.documentElement.clientHeight) &&
    rect.right <= (window.innerWidth || document.documentElement.clientWidth)
  );
}

export function hasData(arrObj) {
  return !isEmptyArray(arrObj?.data);
}

export function getTomorrow() {
  return new Date(Date.now() + 24 * 60 * 60 * 1000);
}

export function callback(callbackFunc, params) {
  if (!callbackFunc || typeof callbackFunc !== "function") return;
  callbackFunc(params);
}

export function toAbsoluteUrl(path) {
  try {
    const base =
      (typeof window !== "undefined" && window.location?.origin) ||
      (typeof document !== "undefined" && document.baseURI) ||
      (typeof import.meta !== "undefined" && import.meta.env?.BASE_URL) ||
      "http://localhost"; // test fallback
    return new URL(path, base).toString();
  } catch {
    // Absolute already or cannot resolve — just return as-is
    return path;
  }
}
export async function fetchEnvData() {
  return new Promise((resolve) => {
    const nodeEnvs = getNodeProcessEnvs();
    if (window && window["appConfig"] && !isEmptyArray(Object.keys(window["appConfig"]))) {
      console.log("Window config variables added. ");
      resolve({
        ...window["appConfig"],
        ...nodeEnvs,
      });
    }
    const url = "/env.json";
    if (window) window["appConfig"] = {};
    fetch(url)
      .then((response) => response.json())
      .catch((e) => {
        console.log(e);
        resolve(nodeEnvs);
      })
      .then((results) => {
        // assign window process env variables for access by app
        // won't be overridden when Node initializing env variables
        const envObj = results ? results : {};
        if (window) {
          for (let key in envObj) {
            window["appConfig"][key] = envObj[key];
          }
        }
        resolve({
          ...envObj,
          ...nodeEnvs,
        });
      })
      .catch((e) => {
        console.log(e);
        resolve(nodeEnvs);
      });
  });
}

export function getEnv(key) {
  //window application global variables
  if (window && window["appConfig"] && window["appConfig"][key]) return window["appConfig"][key];
  const envDefined = typeof import.meta.env !== "undefined" && import.meta.env;
  //enviroment variables as defined in Node
  if (envDefined && import.meta.env[key]) return import.meta.env[key];
  return "";
}

export function getNodeProcessEnvs() {
  return typeof import.meta.env !== "undefined" && import.meta.env ? import.meta.env : {};
}

export function getEnvs() {
  const appConfig = window && window["appConfig"] ? window["appConfig"] : {};
  return {
    ...appConfig,
    ...getNodeProcessEnvs(),
  };
}

export function scrollToAnchor(anchorElementId) {
  const targetElement = document.querySelector(`#${QUESTIONNAIRE_ANCHOR_ID_PREFIX}_${anchorElementId}`);
  if (!targetElement) return;
  targetElement.scrollIntoView();
}

export function scrollToElement(elementId) {
  if (!elementId) return;
  const targetElement = document.querySelector(`#${elementId}`);
  if (!targetElement) return;
  targetElement.scrollIntoView();
}

export function range(start, end) {
  const startToUse = start == null || isNaN(start) || start > end ? 0 : Math.ceil(start);
  const endToUse = end == null || isNaN(end) ? 50 : Math.floor(end);
  if (startToUse > endToUse) return [];
  return new Array(endToUse - startToUse + 1).fill(undefined).map((_, i) => i + startToUse);
}

/*
 * @param client is a SoF frontend client
 * return the state key property of the client
 */
export function getClientSessionKey(client) {
  if (!client) return null;
  return client.getState().key;
}

export function getEnvProjectId() {
  return getEnv("REACT_APP_PROJECT_ID");
}

export function getEnvSystemType() {
  return getEnv("REACT_APP_SYSTEM_TYPE");
}

export function getEnvDashboardURL() {
  return getEnv("REACT_APP_DASHBOARD_URL");
}

export function getEnvHelpEmail() {
  return getEnv("REACT_APP_HELP_EMAIL") || "cnics-pros@uw.edu";
}

export function isNumber(target) {
  if (target == null || target === "") return false;
  return !isNaN(Number(target));
}

export function objectToString(value) {
  if (typeof value === "object" && value !== null) {
    // If it's a plain object, stringify it
    if (Object.prototype.toString.call(value) === "[object Object]") {
      return JSON.stringify(value);
    } else {
      // Handle other object types (e.g., Array, Date) if needed
      return value.toString(); // Fallback to default toString for other objects
    }
  }
  return value;
}

export function shouldShowPatientInfo(client) {
  // from query string
  if (sessionStorage.getItem(queryNeedPatientBanner) !== null) {
    return String(sessionStorage.getItem(queryNeedPatientBanner)) === "true";
  }
  const clientState = client ? client.getState() : null;
  if (clientState) {
    if (clientState.need_patient_banner !== undefined) {
      return String(clientState.need_patient_banner).toLowerCase() === "true";
    }
    if (clientState.tokenResponse && clientState.tokenResponse.need_patient_banner !== undefined) {
      return String(clientState.tokenResponse.need_patient_banner).toLowerCase() === "true";
    }
    if (clientState["token_data"] && clientState["token_data"].need_patient_banner !== undefined) {
      return String(clientState["token_data"].need_patient_banner).toLowerCase() === "true";
    }
  }
  return String(getEnv("REACT_APP_DISABLE_HEADER")).toLowerCase() !== "true";
}
export function shouldShowNav() {
  const sections = getSectionsToShow();
  if (sections?.length === 1 && sections[0]?.showSidebar) return true;
  if (isEmptyArray(sections) || sections.length === 1) return false;
  return String(getEnv("REACT_APP_DISABLE_NAV")).toLowerCase() !== "true";
}
// The sections as the section list shows them: one with subSections (the Summary) is
// replaced by those.
export function getListedSections(sections) {
  return (sections ?? []).flatMap((s) => (s.subSections?.length ? s.subSections : s));
}
export function getNavSections(sections) {
  if (!sections) return [];
  return [new Set(...sections, ...sections.flatMap((s) => s.subSections ?? []))].flat();
}
export function getAppHeight() {
  return `calc(100vh - ${DEFAULT_TOOLBAR_HEIGHT * 4}px)`;
}
export function getUserId(client) {
  if (!client) return null;
  if (client.user && client.user.id) return client.user.id;
  const accessToken = parseJwt(client.getState("tokenResponse.access_token"));
  if (!accessToken) return null;
  if (accessToken.profile) return accessToken.profile;
  if (accessToken.fhirUser) return accessToken.fhirUser;
  if (accessToken) return accessToken["preferred_username"];
  return null;
}
export function parseJwt(token) {
  if (!token) return null;
  var base64Url = token.split(".")[1];
  var base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
  var jsonPayload = decodeURIComponent(
    atob(base64)
      .split("")
      .map(function (c) {
        return "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2);
      })
      .join(""),
  );
  return JSON.parse(jsonPayload);
}
export function addMatomoTracking(userId) {
  if (document.querySelector("#matomoScript")) return;
  const siteId = getEnv("REACT_APP_MATOMO_SITE_ID");
  // no site ID specified, not proceeding
  if (!siteId) return;
  window._paq = [];
  window._paq.push(["trackPageView"]);
  window._paq.push(["enableLinkTracking"]);
  window._paq.push(["setSiteId", siteId]);

  if (userId) {
    window._paq.push(["setUserId", userId]);
  }

  let u = "https://piwik.cirg.washington.edu/";
  window._paq.push(["setTrackerUrl", u + "matomo.php"]);
  let d = document,
    g = d.createElement("script"),
    headElement = document.querySelector("head");
  g.type = "text/javascript";
  g.async = true;
  g.defer = true;
  g.setAttribute("src", u + "matomo.js");
  g.setAttribute("id", "matomoScript");
  headElement.appendChild(g);
}

export function getLocaleDateStringFromDate(dateString, format) {
  if (!dateString) return "";
  const dateFormat = format ? format : "YYYY-MM-DD";
  if (!dayjs(dateString).isValid()) return dateString;
  return dayjs(dateString).format(dateFormat);
}

export function hasValue(value) {
  return value != null && String(value) !== "" && typeof value !== "undefined";
}

export function isEmptyArray(o) {
  return !o || !Array.isArray(o) || !o.length;
}

export function isNil(v) {
  return v == null || v === "";
}

export function isNonEmptyString(v) {
  return typeof v === "string" && v.trim() !== "";
}
export function hasContent(v) {
  if (Array.isArray(v)) return v.length > 0;
  if (v && typeof v === "object") return Object.keys(v).length > 0;
  return v != null && (!isNonEmptyString(v) ? v !== "" : true);
}
export function firstNonEmpty(...vals) {
  return vals.find((v) => isNonEmptyString(v));
}

export function coalesce(...vals) {
  return vals.find((v) => !isNil(v));
}

export function toMaybeDate(s) {
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Strict numeric coercion, returns number or null (never NaN). */
export function toFiniteNumber(v) {
  if (v == null) return null;
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? n : null;
}

/**
 * Timestamp in ms from a Date, an ISO string or a number.
 * Returns null when missing or invalid (unlike toMillis, which returns 0 and so
 * would sort an invalid date as 1970).
 */
export function toTimestamp(v) {
  if (v == null || v === "") return null;
  const t = v instanceof Date ? v.getTime() : typeof v === "number" ? v : Date.parse(v);
  return Number.isFinite(t) ? t : null;
}

/**
 * Formats a number in the user's locale with at most `decimals` fraction digits.
 * Returns null for anything that isn't a finite number (strings included, unlike isNumber).
 */
export function formatNumber(value, decimals = 0) {
  return typeof value === "number" && Number.isFinite(value)
    ? value.toLocaleString(undefined, { maximumFractionDigits: decimals })
    : null;
}

/**
 * Converts a value between two units of the same dimension in CONVERSIONS
 * ("mass" | "length"), e.g. convertUnit(154, "[lb_av]", "kg", "mass").
 * Returns null when the value isn't numeric or either unit is unknown.
 */
export function convertUnit(value, fromUnit, toUnit, dimension) {
  const table = CONVERSIONS[dimension];
  const n = toFiniteNumber(value);
  if (!table || n == null || !(fromUnit in table) || !(toUnit in table)) return null;
  return (n * table[fromUnit]) / table[toUnit];
}

export function toMillis(s) {
  if (!s) return 0;
  const t = Date.parse(s);
  return Number.isFinite(t) ? t : 0;
}

export function normalizeHTMLStr(s) {
  return stripHtmlTags((s ?? "").toString().trim().toLowerCase());
}

export function normalizeStr(s) {
  return String(s ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function fuzzyMatch(a, b) {
  const A = normalizeStr(a);
  const B = normalizeStr(b);
  return A && B ? A.includes(B) || B.includes(A) : false;
}

export async function isImagefileExist(url) {
  try {
    const response = await fetch(url);
    const contentType = response.headers.get("content-type");
    return response.ok && contentType && contentType.startsWith("image/"); // Returns true if status is 200-299
  } catch (error) {
    console.log(error);
    return false; // Request failed or URL is invalid
  }
}
// https://stackoverflow.com/questions/105034/how-do-i-create-a-guid-uuid
export function generateUUID() {
  // Public Domain/MIT
  var d = new Date().getTime(); //Timestamp
  var d2 = (typeof performance !== "undefined" && performance.now && performance.now() * 1000) || 0; //Time in microseconds since page-load or 0 if unsupported
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) {
    var r = Math.random() * 16; //random number between 0 and 16
    if (d > 0) {
      //Use timestamp until depleted
      r = ((d + r) % 16) | 0;
      d = Math.floor(d / 16);
    } else {
      //Use microseconds since page-load if supported
      r = ((d2 + r) % 16) | 0;
      d2 = Math.floor(d2 / 16);
    }
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export function debounce(fn, delay) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}

// shallow check for plain objects
export const isPlainObject = (v) =>
  v != null && !Array.isArray(v) && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype;

// deep merge that preserves functions and arrays (arrays are replaced by override)
export function deepMerge(base = {}, override = {}) {
  const out = { ...(base ?? {}) };
  for (const key of Object.keys(override ?? {})) {
    const bv = out[key];
    const ov = override[key];
    if (isPlainObject(bv) && isPlainObject(ov)) out[key] = deepMerge(bv, ov);
    else out[key] = ov; // functions, arrays, primitives: take override by reference/value
  }
  return out;
}

export function removeParentheses(text) {
  return text.replace(/\s*\([^)]*\)/g, "").trim();
}

export function isDemoDataEnabled() {
  // TODO FIX this
  // if (String(getEnv("REACT_APP_CONF_API_URL")).toLowerCase().includes("dev")) return true;
  return String(getEnv("REACT_APP_ENABLE_DEMO_DATA")).toLowerCase() === "true";
}

const domParser = new DOMParser();
export function hasHtmlTags(text) {
  if (!text) return false;
  const doc = domParser.parseFromString(text, "text/html");
  // Check if the body contains any child elements (excluding script tags)
  return doc.body.children.length > 0;
}
export function stripHtmlTags(html) {
  if (!html) return html;
  if (!html.includes("<")) return html; // no markup present, nothing to parse
  const doc = domParser.parseFromString(html, "text/html");
  return doc.body.textContent || "";
}
export function removeNullValuesFromObject(obj) {
  if (!obj) return null;
  const filtered = Object.fromEntries(Object.entries(obj).filter(([_, value]) => value !== null));
  return Object.keys(filtered).length === 0 ? null : filtered;
}
export function chunkArray(array, size = 3) {
  if (!array) return [];
  const chunks = [];
  for (let i = 0; i < array.length; i += size) {
    chunks.push(array.slice(i, i + size));
  }
  return chunks;
}

export function capitalizeFirstLetterSafe(text) {
  if (!text) return "";
  if (typeof text !== "string" || text.length === 0) return text;
  const textStr = String(text).replace(/"/g, "").trim();
  return textStr.charAt(0).toUpperCase() + textStr.slice(1).toLowerCase();
}

// Whether anything in `container` is still loading: data (skeletons) or a section's code
// (loaders). Content that loads only when scrolled to doesn't count.
export function isStillLoading(container) {
  return [...container.querySelectorAll('[aria-busy="true"]')].some((el) => !el.closest("[data-waiting-for-scroll]"));
}

// Whether `url` (relative or absolute) is at the app's own address.
export function isSameOrigin(url) {
  try {
    return new URL(url, window.location.href).origin === window.location.origin;
  } catch {
    return false;
  }
}

export function captureFullHTML() {
  // A copy with every section shown: the snapshot is the full report, whatever the user hid.
  const rootEl = document.getElementById("root")?.cloneNode(true);
  rootEl?.querySelectorAll(".section-hidden").forEach((el) => el.classList.remove("section-hidden"));
  rootEl?.querySelectorAll(".hidden-sections-notice").forEach((el) => el.remove());
  // Loaders of closed pop-ups that weren't scrolled to yet.
  rootEl?.querySelectorAll("[data-waiting-for-scroll]").forEach((el) => el.remove());
  const origin = window.location.origin;
  const baseHref = `${origin}/`;

  // Collect styles
  const styles = Array.from(document.styleSheets)
    .flatMap((sheet) => {
      try {
        return Array.from(sheet.cssRules).map((r) => r.cssText);
      } catch {
        return [];
      }
    })
    .join("\n");

  // Collect <script> tags — rewrite relative src to absolute. Only the app's own files.
  const scripts = Array.from(document.scripts)
    .filter((script) => !script.src || isSameOrigin(script.src))
    .map((script) => {
      if (script.src) {
        const absoluteSrc = new URL(script.src, baseHref).href;
        const attrs = [
          `src="${absoluteSrc}"`,
          script.type ? `type="${script.type}"` : "",
          script.defer ? "defer" : "",
          script.async ? "async" : "",
          script.noModule ? "nomodule" : "",
          script.crossOrigin != null ? `crossorigin="${script.crossOrigin}"` : "",
        ]
          .filter(Boolean)
          .join(" ");
        return `<script ${attrs}></script>`;
      } else if (script.textContent.trim()) {
        const type = script.type ? `type="${script.type}"` : "";
        return `<script ${type}>${script.textContent}</script>`;
      }
      return null;
    })
    .filter(Boolean)
    .join("\n");

  // Collect <link rel="modulepreload"> and <link rel="stylesheet"> tags
  // rewrite relative href to absolute. Only the app's own files.
  const links = Array.from(
    document.querySelectorAll("link[rel='modulepreload'], link[rel='stylesheet'], link[rel='preload']"),
  )
    .filter((link) => isSameOrigin(link.href))
    .map((link) => {
      const absoluteHref = new URL(link.href, baseHref).href;
      const attrs = [
        `rel="${link.rel}"`,
        `href="${absoluteHref}"`,
        link.crossOrigin != null ? `crossorigin="${link.crossOrigin}"` : "",
        link.as ? `as="${link.as}"` : "",
        link.type ? `type="${link.type}"` : "",
      ]
        .filter(Boolean)
        .join(" ");
      return `<link ${attrs}>`;
    })
    .join("\n");

  const html = `<!DOCTYPE html>
<html>
  <head>
    <base href="${baseHref}">
    <style>
      ${styles}
      .print-chunks-history { display: block !important; }
      .print-table-chunk { display: block !important; }
      .MuiDrawer-root { display: none !important;}
    </style>
    ${links}
    ${scripts}
  </head>
  <body>${rootEl?.innerHTML ?? ""}</body>
</html>`;

  return html;
}

export function getSnapshotDocRefId(patientId) {
  return `proreport-snapshot-${patientId}`;
}

export async function saveHTMLToFHIR(client, patientId) {
  if (!client || !patientId) return null;
  const html = captureFullHTML();
  const encoded = btoa(unescape(encodeURIComponent(html)));
  const resourceId = getSnapshotDocRefId(patientId);

  const docRef = {
    resourceType: "DocumentReference",
    id: resourceId, // required for PUT
    status: "current",
    subject: { reference: `Patient/${patientId}` },
    date: new Date().toISOString(),
    description: "PRO report UI snapshot",
    content: [
      {
        attachment: {
          contentType: "text/html",
          data: encoded,
          title: "Report HTML Snapshot",
          creation: new Date().toISOString(),
        },
      },
    ],
  };
  // PUT will create-or-update in place — no duplicate resources
  return await client.update(docRef);
}
