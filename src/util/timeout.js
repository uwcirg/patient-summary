import { getEnv, getEnvDashboardURL, fetchEnvData } from ".";

/* ------------------------------------------------------------------ *
 * Constants
 * ------------------------------------------------------------------ */
const DEFAULT_SESSION_LIFETIME_SEC = 1800; // used only when the token has no exp claim
const WARNING_THRESHOLD_SEC = 60; // warn + send back to patient search when this close to expiry
const CHECK_INTERVAL_MS = 15000;
const DOM_POLL_INTERVAL_MS = 50;
const CLEAR_SESSION_REDIRECT_DELAY_MS = 3000;
const STORAGE_KEY_PREFIX = "timeOnLoad_";

/**
 * Session timeout tracker.
 *
 * Expiry is tracked as an absolute timestamp:
 *  - token has `exp`  -> expires at exp (shared by every tab automatically)
 *  - no `exp`         -> expires DEFAULT_SESSION_LIFETIME_SEC after the first load
 *                        of this session (start time shared via localStorage)
 *
 * @param {Object}   [options]
 * @param {Function} [options.onAboutToExpire] called once when < WARNING_THRESHOLD_SEC remain
 * @returns {{ stop: Function }} call stop() to tear down timers (e.g. on unmount)
 */
const Timeout = function (options = {}) {
  const dashboardURL = getEnvDashboardURL();

  const state = {
    tokenInfo: null,
    sessionId: "",
    expiresAt: 0, // ms since epoch
    logoutLocation: "/",
    checkIntervalId: 0,
    domPollIntervalId: 0,
    warned: false,
    stopped: false,
  };

  /* ------------------------------------------------------------------ *
   * Debug helpers
   * ------------------------------------------------------------------ */
  function isProduction() {
    return !!dashboardURL && String(getEnv("REACT_APP_SYSTEM_TYPE")).toLowerCase() !== "development";
  }

  function debug(...args) {
    if (isProduction()) return;
    console.log("[Timeout]", ...args);
  }

  /* ------------------------------------------------------------------ *
   * Token
   * ------------------------------------------------------------------ */
  function decodeJwtPayload(token) {
    try {
      const base64 = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
      const json = decodeURIComponent(
        atob(base64)
          .split("")
          .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
          .join(""),
      );
      return JSON.parse(json);
    } catch (e) {
      debug("Unable to decode access token", e);
      return null;
    }
  }

  /*
   * Find the access token stored in sessionStorage and return its decoded payload.
   * As before, the last valid token found wins.
   */
  function readTokenInfo() {
    let info = null;
    Object.keys(sessionStorage).forEach((key) => {
      let item;
      try {
        item = JSON.parse(sessionStorage.getItem(key));
      } catch (e) {
        console.log("Unable to parse sessionStorage item", key, e);
        return; // not JSON, not ours
      }
      const accessToken = item?.tokenResponse?.access_token;
      if (!accessToken) return;
      const payload = decodeJwtPayload(accessToken);
      if (payload) info = payload;
    });
    debug("token info", info ? JSON.stringify(info) : "no token");
    return info;
  }

  function hasToken(info) {
    return !!info && Object.keys(info).length > 0;
  }

  /* ------------------------------------------------------------------ *
   * Session identity / storage
   * ------------------------------------------------------------------ */
  function createUUID() {
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === "x" ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  function resolveSessionId(info) {
    if (info.jti) return info.jti;
    if (info.client_id) return info.client_id + (info.iat || "");
    return createUUID();
  }

  function storageKey() {
    return STORAGE_KEY_PREFIX + state.sessionId;
  }

  function readStoredStart() {
    try {
      return Number(window.localStorage.getItem(storageKey())) || 0;
    } catch (e) {
      console.log("Unable to read from localStorage", e);
      return 0;
    }
  }

  function writeStoredStart(value) {
    try {
      window.localStorage.setItem(storageKey(), String(value));
    } catch (e) {
      console.log("Unable to write to localStorage", e);
    }
  }

  function removeStoredStart() {
    try {
      window.localStorage.removeItem(storageKey());
    } catch (e) {
      console.log("Unable to remove from localStorage", e);
    }
  }

  /*
   * Remove start-time entries left behind by sessions that have long since expired
   * (including entries written by the previous version of this file).
   */
  function cleanupStaleEntries() {
    try {
      const cutoff = Date.now() - DEFAULT_SESSION_LIFETIME_SEC * 1000;
      Object.keys(window.localStorage)
        .filter((key) => key.startsWith(STORAGE_KEY_PREFIX) && key !== storageKey())
        .forEach((key) => {
          const start = Number(window.localStorage.getItem(key));
          if (!start || start < cutoff) window.localStorage.removeItem(key);
        });
    } catch (e) {
      console.log("Unable to cleanup stale entries", e);
    }
  }

  /* ------------------------------------------------------------------ *
   * Expiry
   * ------------------------------------------------------------------ */
  function computeExpiresAt(info) {
    // JWT exp is seconds since epoch; JS wants milliseconds
    if (info && info.exp) return info.exp * 1000;

    // No exp claim: default lifetime measured from the first load of this session.
    // Only write the start time if it isn't already there, so reloads/new tabs don't extend it.
    let start = readStoredStart();
    if (!start) {
      start = Date.now();
      writeStoredStart(start);
    }
    return start + DEFAULT_SESSION_LIFETIME_SEC * 1000;
  }

  function secondsRemaining() {
    return (state.expiresAt - Date.now()) / 1000;
  }

  /* ------------------------------------------------------------------ *
   * Navigation
   * ------------------------------------------------------------------ */
  function buildLogoutLocation() {
    return dashboardURL ? dashboardURL + "/logout?timeout=true" : "/";
  }

  function redirectToLogout() {
    stop();
    removeStoredStart();
    debug("Redirecting to logout", state.logoutLocation);
    window.location = state.logoutLocation;
  }

  function redirectToClearSession() {
    if (!dashboardURL) return;
    setTimeout(() => {
      window.location = dashboardURL + "/clear_session";
    }, CLEAR_SESSION_REDIRECT_DELAY_MS);
  }

  function redirectToHome() {
    if (!dashboardURL) return;
    window.location = dashboardURL + "/home";
  }

  // kept global for existing callers
  window.redirectToLogout = redirectToLogout;

  /* ------------------------------------------------------------------ *
   * Timer
   * ------------------------------------------------------------------ */
  function checkTimeout() {
    if (state.stopped) return;
    const remaining = secondsRemaining();

    if (remaining <= 0) {
      debug("Session expired");
      redirectToLogout();
      return;
    }

    if (remaining < WARNING_THRESHOLD_SEC && !state.warned) {
      // fire once only: inform the user, then send them back to patient search
      state.warned = true;
      debug("Session about to expire, seconds remaining:", Math.round(remaining));
      if (typeof options.onAboutToExpire === "function") {
        options.onAboutToExpire();
      }
      redirectToClearSession();
    }
  }

  function startTimer() {
    clearInterval(state.checkIntervalId);
    state.expiresAt = computeExpiresAt(state.tokenInfo);
    debug(
      "Session expires at",
      new Date(state.expiresAt).toISOString(),
      "seconds remaining:",
      Math.round(secondsRemaining()),
    );

    // check right away so an already-expired token logs out immediately
    checkTimeout();
    if (state.stopped) return;
    state.checkIntervalId = setInterval(checkTimeout, CHECK_INTERVAL_MS);
  }

  function stop() {
    state.stopped = true;
    clearInterval(state.domPollIntervalId);
    clearInterval(state.checkIntervalId);
  }

  /* ------------------------------------------------------------------ *
   * Lifecycle
   * ------------------------------------------------------------------ */
  function setup() {
    if (state.stopped) return;
    state.logoutLocation = buildLogoutLocation();
    state.tokenInfo = readTokenInfo();

    if (!hasToken(state.tokenInfo)) {
      debug("No access token found");
      stop();
      redirectToHome();
      return;
    }

    state.sessionId = resolveSessionId(state.tokenInfo);
    debug("Session id", state.sessionId);
    cleanupStaleEntries();
    startTimer();
  }

  function isDOMReady() {
    // DOM root element; it could be an error element indicating null state
    return !!document.querySelector("#root");
  }

  function init() {
    if (!dashboardURL) return;

    state.domPollIntervalId = setInterval(() => {
      if (!isDOMReady()) return;
      clearInterval(state.domPollIntervalId);

      Promise.resolve()
        .then(fetchEnvData)
        .catch((err) => {
          // env data is not required to enforce the timeout, so keep going
          console.error("[Timeout] fetchEnvData failed; starting timeout with current settings", err);
        })
        .then(setup)
        .catch((err) => {
          // fail closed: if the timeout can't be set up, don't leave the session open indefinitely
          console.error("[Timeout] setup failed; logging out", err);
          redirectToLogout();
        });
    }, DOM_POLL_INTERVAL_MS);
  }

  init();

  return { stop };
};

export default Timeout;
