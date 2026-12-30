import React from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ hook: {}, sections: [] }));
vi.mock("@/hooks/useFetchResources", async (importOriginal) => ({
  ...(await importOriginal()),
  default: () => mocks.hook,
}));
vi.mock("@util", async (importOriginal) => ({ ...(await importOriginal()), getSectionsToShow: () => mocks.sections }));
vi.mock("@/components/FloatingNavButton", () => ({ default: () => null }));

import Dashboard from "@/components/Dashboard";
import SectionList from "@/components/SectionList";
import { getSectionCount, sections } from "@/config/sections_config";
import SectionCountsProvider from "@/context/SectionCountsProvider";
import AllergyIntolerance from "@/models/AllergyIntolerance";
import Immunization from "@/models/Immunization";

afterEach(cleanup);

describe("getSectionCount", () => {
  it("does not count a no-known-allergies statement as an allergy", () => {
    const allergy = (id, code) => ({
      resourceType: "AllergyIntolerance",
      id,
      clinicalStatus: { coding: [{ code: "active" }] },
      code,
    });
    const none = allergy("n", { coding: [{ system: "http://snomed.info/sct", code: "716186003" }], text: "No known allergy" });
    const dust = allergy("d", { text: "Dust" });
    expect(getSectionCount("allergies", { AllergyIntolerance: AllergyIntolerance.build([none]) })).toBe(0);
    expect(getSectionCount("allergies", { AllergyIntolerance: AllergyIntolerance.build([dust]) })).toBe(1);
  });

  it("counts vaccines, not doses", () => {
    const dose = (id, date) => ({
      resourceType: "Immunization",
      id,
      status: "completed",
      vaccineCode: { coding: [{ system: "http://hl7.org/fhir/sid/cvx", code: "140" }], text: "Influenza" },
      occurrenceDateTime: date,
    });
    const rows = Immunization.build([dose("1", "2022-10-01"), dose("2", "2023-10-01")]);
    expect(rows).toHaveLength(2);
    expect(getSectionCount("immunizations", { Immunization: rows })).toBe(1);
  });

  it("has none for sections with showNavCount: false, or when loading failed", () => {
    expect(getSectionCount("proReport", {})).toBeNull();
    expect(getSectionCount("vitalsOverview", { Observation: [] })).toBeNull();
    expect(getSectionCount("labs", { Observation: [] })).toBe(0);
    expect(getSectionCount("conditions", { Condition: { error: "failed" } })).toBeNull();
  });
});

describe("Section list", () => {
  const nav = () => within(screen.getByRole("list", { name: "sections list" }));
  const show = (toBeLoadedResources) => {
    mocks.sections = sections
      .filter((s) => ["conditions", "medications"].includes(s.id))
      .map((s) => ({ ...s, component: () => null }));
    mocks.hook = {
      isReady: true,
      errorMessages: [],
      toBeLoadedResources,
      evalData: { Condition: [{ id: "a" }, { id: "b" }], MedicationRequest: [], MedicationStatement: [] },
    };
    render(
      <SectionCountsProvider>
        <SectionList list={mocks.sections} expanded={true} />
        <Dashboard />
      </SectionCountsProvider>,
    );
  };
  const loaded = ["Condition", "MedicationRequest", "MedicationStatement"].map((id) => ({ id, complete: true }));

  it("shows the counts from the loaded data, zero included", () => {
    show(loaded);
    expect(nav().getByRole("button", { name: "Conditions 2" })).toBeTruthy();
    expect(nav().getByRole("button", { name: "Medications 0" })).toBeTruthy();
  });

  it("shows no number for a section that failed to load", () => {
    show(loaded.map((r) => (r.id === "MedicationRequest" ? { ...r, error: true } : r)));
    expect(nav().getByRole("button", { name: "Conditions 2" })).toBeTruthy();
    expect(nav().getByRole("button", { name: "Medications" })).toBeTruthy();
  });
});
