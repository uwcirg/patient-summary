import { FHIR_REQUEST_TIMEOUT_MS } from "@/consts";

/**
 * client.request() that fails if the server goes quiet, instead of waiting forever.
 * The limit applies to each page: it restarts whenever a page arrives, so a long
 * multi-page result is not cut off while it is still loading.
 */
export function requestWithTimeout(client, requestOptions, fhirOptions = {}, timeoutMs = FHIR_REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  let timer;

  const timedOut = new Promise((_, reject) => {
    // Rejecting here too, as abort alone relies on the client honoring the signal.
    controller.signal.addEventListener("abort", () => reject(controller.signal.reason), { once: true });
  });
  const startTimer = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      controller.abort(new Error(`No response from the server after ${Math.round(timeoutMs / 1000)} seconds`));
    }, timeoutMs);
  };

  const options = { ...fhirOptions };
  if (fhirOptions.onPage) {
    options.onPage = async (...args) => {
      if (controller.signal.aborted) return; // page arrived after we gave up
      startTimer();
      await fhirOptions.onPage(...args);
    };
  }

  startTimer();
  const request = client.request({ ...requestOptions, signal: controller.signal }, options);
  return Promise.race([request, timedOut]).finally(() => clearTimeout(timer));
}
