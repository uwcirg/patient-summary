import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
// Loaded first: the models and result builders import each other.
import "@/models/resultBuilders/QuestionnaireScoringBuilder";
import { getSummarySections, sections } from "@/config/sections_config";
import { getFHIRResourceTypesToLoad } from "@/util/fhirUtil";

const summary = sections.find((s) => s.id === "summary");
const DEFAULT_IDS = [
  "vitalsOverview", "conditions", "allergies", "medications", "immunizations", "procedures", "documents",
];
// Set after the config has loaded, as env.json is.
const configure = (setting) => {
  window.appConfig = { REACT_APP_SECTIONS: "summary", REACT_APP_SUMMARY_SECTIONS: setting };
};
const ids = () => summary.subSections.map((s) => s.id);

describe("REACT_APP_SUMMARY_SECTIONS", () => {
  afterEach(() => {
    delete window.appConfig;
    vi.restoreAllMocks();
  });

  it("shows the default sections when not set", () => {
    configure("");
    expect(ids()).toEqual(DEFAULT_IDS);
  });

  it("uses the listed sections, in order, and loads only what they need", () => {
    configure(" Medications, conditions,medications,");
    expect(ids()).toEqual(["medications", "conditions"]);
    expect(getFHIRResourceTypesToLoad().sort()).toEqual([
      "Condition", "MedicationRequest", "MedicationStatement",
    ]);
    expect(getSummarySections()).toBe(getSummarySections());
  });

  it("shows Laboratory Results as its usual half-width card when listed", () => {
    configure("labs");
    expect(ids()).toEqual(["labs"]);
    expect(getSummarySections()[0].summary.fullWidth).toBeUndefined();
  });

  it("ignores standalone and unknown sections, with a warning", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    configure("proReport,summary,typo,labs");
    expect(ids()).toEqual(["labs"]);
    expect(warn).toHaveBeenCalledTimes(3);
    configure("typo");
    expect(ids()).toEqual(DEFAULT_IDS);
  });

  it("renders the cards in the listed order, including sections not there by default", async () => {
    configure("observations,scoreSummary,conditions");
    render(summary.component({ Observation: [], Condition: [] }));
    await screen.findByRole("heading", { name: "Conditions" }, { timeout: 15000 });
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "Other Observations", "Score Summary", "Conditions",
    ]);
  }, 30000);
});
