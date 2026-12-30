import React, { lazy, Suspense } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ hook: {}, sections: [], save: vi.fn(async () => {}) }));
vi.mock("@/hooks/useFetchResources", async (importOriginal) => ({
  ...(await importOriginal()),
  default: () => mocks.hook,
}));
vi.mock("@util", async (importOriginal) => ({
  ...(await importOriginal()),
  getSectionsToShow: () => mocks.sections,
  saveHTMLToFHIR: mocks.save,
}));
vi.mock("@/components/FloatingNavButton", () => ({ default: () => null }));

import Dashboard from "@/components/Dashboard";
import Loader from "@/components/Loader";
import { FhirClientContext } from "@/context/FhirClientContext";

const context = { client: {}, patient: { id: "p1" } };
const page = () => (
  <FhirClientContext.Provider value={context}>
    <Dashboard />
  </FhirClientContext.Provider>
);
const hookValue = (complete) => ({
  isReady: true,
  errorMessages: [],
  toBeLoadedResources: [{ id: "Condition", complete }],
  evalData: {},
  refresh: vi.fn(),
});
const wait = (ms) => act(() => vi.advanceTimersByTimeAsync(ms));

describe("report snapshot", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mocks.save.mockClear();
    mocks.hook = hookValue(true);
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("waits for the code of every section, then saves once", async () => {
    let finish;
    const Slow = lazy(() => new Promise((resolve) => (finish = resolve)));
    mocks.sections = [
      { id: "fast", title: "Fast", component: () => <p>fast</p> },
      {
        id: "slow",
        title: "Slow",
        component: () => (
          <Suspense fallback={<Loader variant="inline" />}>
            <Slow />
          </Suspense>
        ),
      },
    ];
    render(page());
    await wait(5000);
    expect(mocks.save).not.toHaveBeenCalled();
    await act(async () => finish({ default: () => <p>slow content</p> }));
    expect(screen.getByText("slow content")).toBeTruthy();
    await wait(1000);
    expect(mocks.save).toHaveBeenCalledTimes(1);
    await wait(5000);
    expect(mocks.save).toHaveBeenCalledTimes(1);
  });

  it("waits for the data of every section", async () => {
    mocks.sections = [{ id: "c", title: "C", resources: ["Condition"], component: () => <p>rows</p> }];
    mocks.hook = hookValue(false);
    const { rerender } = render(page());
    await wait(5000);
    expect(mocks.save).not.toHaveBeenCalled();
    mocks.hook = hookValue(true);
    rerender(page());
    await wait(1000);
    expect(mocks.save).toHaveBeenCalledTimes(1);
  });

  it("does not wait for content that loads only when scrolled to", async () => {
    mocks.sections = [
      { id: "s", title: "S", component: () => <div data-waiting-for-scroll=""><Loader variant="inline" /></div> },
    ];
    render(page());
    await wait(1000);
    expect(mocks.save).toHaveBeenCalledTimes(1);
  });
});
