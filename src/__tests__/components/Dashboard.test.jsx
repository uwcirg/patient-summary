import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const hook = vi.hoisted(() => ({ value: {} }));
vi.mock("@/hooks/useFetchResources", async (importOriginal) => ({
  ...(await importOriginal()),
  default: () => hook.value,
}));

vi.mock("@/components/FloatingNavButton", () => ({ default: () => null }));

import Dashboard from "@/components/Dashboard";
import { FhirClientContext } from "@/context/FhirClientContext";

afterEach(cleanup);

describe("Dashboard", () => {
  it("shows the error instead of the loading indicator when loading fails", () => {
    hook.value = {
      isReady: false,
      summaryError: true,
      hasError: true,
      errorMessages: ["Load failed"],
      errorSeverity: "warning",
      toBeLoadedResources: [{ id: "summaryData", title: "Summary", complete: false }],
      evalData: {},
      refresh: vi.fn(),
    };
    render(
      <FhirClientContext.Provider value={{ client: {}, patient: { id: "p1" } }}>
        <Dashboard />
      </FhirClientContext.Provider>,
    );
    expect(screen.queryByText("Loading Resources...")).toBeNull();
    expect(screen.getByText(/Load failed/)).toBeTruthy();
  });
});
