import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
// Loaded first: the models and result builders import each other.
import "@/models/resultBuilders/QuestionnaireScoringBuilder";
import { sections } from "@/config/sections_config";

afterEach(cleanup);

const wait = { timeout: 15000 };
const find = (id) => sections.find((s) => s.id === id);
const doc = (id, isSuperseded = false) => ({ id, title: `Note ${id}`, isSuperseded });
const dose = {
  id: "i1",
  name: "Flu shot",
  countsAsDose: true,
  dateText: "2023-09-15",
  sortTime: 1,
  groups: [{ key: "flu", label: "Influenza" }],
};

// The sections config groups the rows; these components only render the result.
describe.each(["component", "summaryComponent"])("Section views: %s", (version) => {
  it("renders the groups made from the rows", async () => {
    render(find("immunizations")[version]({ Immunization: [dose] }));
    expect((await screen.findAllByText("Influenza", {}, wait)).length).toBeGreaterThan(0);
    render(find("documents")[version]({ DocumentReference: [doc("a"), doc("b", true)] }));
    expect((await screen.findAllByText("Note a", {}, wait)).length).toBeGreaterThan(0);
    expect(
      screen.getByText(version === "component" ? "Earlier versions (1)" : "1 earlier version not shown"),
    ).toBeTruthy();
  }, 30000);

  it.each([
    ["immunizations", "Immunization"],
    ["documents", "DocumentReference"],
    ["allergies", "AllergyIntolerance"],
    ["procedures", "Procedure"],
    ["conditions", "Condition"],
    ["medications", "MedicationRequest"],
    ["labs", "Observation"],
    ["vitalsOverview", "Observation"],
  ])(
    "shows the error, or that nothing is recorded: %s",
    async (id, type) => {
      render(find(id)[version]({ [type]: { error: "Load failed" } }));
      expect(await screen.findByText(/Load failed/, {}, wait)).toBeTruthy();
      render(find(id)[version]({ [type]: [] }));
      expect(await screen.findByText(find(id).table?.emptyMessage ?? "No recorded vitals", {}, wait)).toBeTruthy();
    },
    30000,
  );
});

it("gives tables the same arrays for the same rows, so they don't sort again", () => {
  const rows = [doc("a"), doc("b", true)];
  expect(find("documents").getView(rows).current).toBe(find("documents").getView(rows).current);
  const doses = [dose];
  expect(find("immunizations").getView(doses).groups).toBe(find("immunizations").getView(doses).groups);
});

it("shows vitals recorded without a category, and offers View all for a reading not on the cards", () => {
  const { getView, summaryHasMore } = find("vitalsOverview");
  const reading = (id, day) => ({
    id,
    displayText: "Body weight",
    date: `${day}T10:00:00Z`,
    dateText: day,
    value: { value: 70, unit: "kg" },
  });
  // Only the oldest has the vital-signs category; the cards show the two newest.
  const oldest = reading("w1", "2020-01-01");
  const Observation = [reading("w3", "2022-01-01"), reading("w2", "2021-01-01"), oldest];
  const weight = getView([oldest], { Observation }).vitals.find((v) => v.latest);
  expect([weight.latest.id, weight.previous.id]).toEqual(["w3", "w2"]);
  expect(summaryHasMore([oldest], { Observation })).toBe(true);
});
