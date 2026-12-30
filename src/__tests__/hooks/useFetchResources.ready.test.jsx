import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const control = vi.hoisted(() => ({ failType: null, hangUrl: null }));

vi.mock("@util/fhirUtil", async (importOriginal) => ({
  ...(await importOriginal()),
  getFHIRResourceTypesToLoad: () => ["QuestionnaireResponse", "Condition", "Procedure"],
}));
vi.mock("@/consts", async (importOriginal) => ({ ...(await importOriginal()), FHIR_REQUEST_TIMEOUT_MS: 50 }));
vi.mock("@/models/resultBuilders/FhirResultBuilder", () => ({
  default: class {
    build(type) {
      if (type === control.failType) throw new Error("bad data");
      return [{ id: `${type}-row` }];
    }
  },
}));

import useFetchResources from "@/hooks/useFetchResources";
import { FhirClientContext } from "@/context/FhirClientContext";

const makeWrapper = () => {
  const queryClient = new QueryClient();
  const client = {
    state: { serverUrl: "http://fhir.test" },
    request: vi.fn(async (req, opts) => {
      if (control.hangUrl && req.url.includes(control.hangUrl)) return new Promise(() => {});
      opts?.onPage?.({ resourceType: "Bundle", entry: [] });
    }),
  };
  const value = { client, patient: { resourceType: "Patient", id: "p1" } };
  return function Wrapper({ children }) {
    return (
      <QueryClientProvider client={queryClient}>
        <FhirClientContext.Provider value={value}>{children}</FhirClientContext.Provider>
      </QueryClientProvider>
    );
  };
};

describe("useFetchResources isReady", () => {
  beforeEach(() => {
    control.failType = null;
    control.hangUrl = null;
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("becomes ready when everything loads", async () => {
    const { result } = renderHook(() => useFetchResources(), { wrapper: makeWrapper() });
    await waitFor(() => expect(result.current.isReady).toBe(true));
    expect(result.current.hasError).toBe(false);
  });

  it("becomes ready, with an error, when one resource type cannot be processed", async () => {
    control.failType = "Condition";
    const { result } = renderHook(() => useFetchResources(), { wrapper: makeWrapper() });
    await waitFor(() => expect(result.current.isReady).toBe(true));
    expect(result.current.errorMessages.join()).toContain("Condition");
    expect(result.current.evalData.Procedure).toEqual([{ id: "Procedure-row" }]);
  });

  it.each(["Procedure", "QuestionnaireResponse"])("becomes ready, with an error, when %s never responds", async (type) => {
    control.hangUrl = type;
    const { result } = renderHook(() => useFetchResources(), { wrapper: makeWrapper() });
    await waitFor(() => expect(result.current.isReady).toBe(true));
    expect(result.current.errorMessages.join()).toContain("No response from the server");
  });
});
