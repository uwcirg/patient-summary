import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
// Loaded first: the models and result builders import each other.
import "@/models/resultBuilders/QuestionnaireScoringBuilder";
import FhirSource from "@/components/FhirSource";
import Summary from "@/components/sections/Summary";
import { sections } from "@/config/sections_config";
import Observation from "@/models/Observation";
import { getSectionSources } from "@/util/resources/sectionSources";

afterEach(cleanup);
const section = (id) => sections.find((s) => s.id === id);
const observation = (id, category) => ({
  resourceType: "Observation",
  id,
  status: "final",
  code: { text: id },
  category: [{ coding: [{ code: category }] }],
  valueQuantity: { value: 1, unit: "x" },
  effectiveDateTime: "2024-01-01",
});

describe("getSectionSources", () => {
  it("gives each Observation section only its own resources", () => {
    const records = [observation("pulse", "vital-signs"), observation("glucose", "laboratory")];
    const data = { fhirSources: { records }, Observation: records.map((o) => Observation.toObj(o)) };
    const ids = (id) => getSectionSources(section(id), data).resources.map((r) => r.id);
    expect(ids("vitalsOverview")).toEqual(["pulse"]);
    expect(ids("labs")).toEqual(["glucose"]);
    expect(ids("observations")).toEqual([]);
  });

  it("adds only the Conditions that Procedures link to", () => {
    const records = [
      { resourceType: "Procedure", id: "p1", reasonReference: [{ reference: "Condition/c1" }] },
      { resourceType: "Condition", id: "c1" },
      { resourceType: "Condition", id: "c2" },
    ];
    const { types, resources } = getSectionSources(section("procedures"), { fhirSources: { records } });
    expect(types).toEqual(["Procedure", "Condition"]);
    expect(resources.map((r) => r.id)).toEqual(["p1", "c1"]);
  });

  it("names Observation when questionnaire answers came from Observations", () => {
    const data = { fhirSources: { questionnaires: [observation("phq9", "survey")] } };
    expect(getSectionSources(section("scoreSummary"), data).types).toContain("Observation");
  });
});

describe("FhirSource", () => {
  it("shows the types, and the JSON of a resource when opened", async () => {
    const records = [{ resourceType: "Condition", id: "c1", code: { text: "Asthma" }, note: [{ text: "z".repeat(5000) }] }];
    render(<FhirSource section={section("conditions")} data={{ fhirSources: { records } }} />);
    expect(screen.getByText(/FHIR source: Condition/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "View FHIR JSON: Conditions" }));
    const row = await screen.findByText("Asthma · Condition/c1", {}, { timeout: 15000 });
    expect(document.querySelector("pre")).toBeNull();
    fireEvent.click(row);
    expect(document.querySelector("pre").textContent).toContain('"id": "c1"');
    expect(document.querySelector("pre").textContent).toContain("4900 more characters");
  }, 20000);

  it("has no JSON link without resources, and nothing for the Summary itself", () => {
    const { container, rerender } = render(<FhirSource section={section("conditions")} data={{}} />);
    expect(screen.queryByRole("button")).toBeNull();
    rerender(<FhirSource section={section("summary")} data={{}} />);
    expect(container.textContent).toBe("");
  });
});

describe("Summary cards", () => {
  it("each end with their source line", () => {
    const cards = sections.filter((s) => s.summary);
    const { container } = render(<Summary sections={cards} />);
    const rendered = [...container.querySelectorAll(".summary-card")];
    expect(rendered).toHaveLength(cards.length);
    rendered.forEach((card) => expect(card.lastElementChild.textContent).toMatch(/^FHIR source: /));
  });
});
