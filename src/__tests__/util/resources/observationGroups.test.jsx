import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
// Loaded first: the models and result builders import each other.
import "@/models/resultBuilders/QuestionnaireScoringBuilder";
import ObservationValue from "@/components/sections/Observations/ObservationValue";
import ObservationList from "@/components/sections/Observations/ObservationList";
import Summary from "@/components/sections/Summary";
import { sections } from "@/config/sections_config";
import Observation from "@/models/Observation";
import { groupByTest, groupObservations, hasMoreResults, summarizeTests } from "@/util/resources/observationGroups";

const make = (id, category) =>
  Observation.toObj({ id, category, code: { text: id }, valueQuantity: { value: 1, unit: "u" } });
const coded = (code) => ({ coding: [{ code }] });
const rows = [
  make("pulse", [coded("vital-signs")]),
  make("sodium", [{ text: "Panel" }, coded("laboratory")]), // not the first category
  make("temp", [{ text: "Vital Signs" }]), // name only
  make("smoking", [coded("social-history")]),
  make("none", undefined),
];
const ids = (list) => list.map((r) => r.id);

describe("groupObservations", () => {
  it("puts every row in a group", () => {
    const { vitals, laboratory, other } = groupObservations(rows);
    expect(ids(vitals)).toEqual(["pulse", "temp"]);
    expect(ids(laboratory)).toEqual(["sodium"]);
    expect(ids(other)).toEqual(["smoking", "none"]);
  });
  it("leaves out results entered in error or cancelled", () => {
    const withStatus = (status, category) => ({ ...make(status, [coded(category)]), status });
    const { vitals, laboratory, other } = groupObservations([
      withStatus("final", "laboratory"),
      ...["laboratory", "vital-signs", "social-history"].flatMap((category) => [
        withStatus("entered-in-error", category),
        withStatus("cancelled", category),
      ]),
    ]);
    expect([ids(vitals), ids(laboratory), ids(other)]).toEqual([[], ["final"], []]);
  });
  it("gives the same arrays for the same input, and passes errors through", () => {
    expect(groupObservations(rows)).toBe(groupObservations(rows));
    expect(groupObservations({ error: "failed" }).vitals).toEqual({ error: "failed" });
    expect(groupObservations(undefined).laboratory).toEqual([]);
  });
});

it("Summary cards count only the rows their section shows", () => {
  const cards = sections
    .filter((s) => ["observations", "labs"].includes(s.id))
    .map((s) => ({ ...s, summary: {}, component: () => null, summaryComponent: undefined }));
  render(<Summary sections={cards} Observation={rows} />);
  const chip = (title) => screen.getByText(title).parentElement.querySelector(".MuiChip-label").textContent;
  expect(chip("Other Observations")).toBe("2");
  expect(chip("Laboratory Results")).toBe("1");
});

it("shows blood pressure as one reading", () => {
  const part = (code, value) => ({
    code: { coding: [{ system: "http://loinc.org", code }] },
    valueQuantity: { value, unit: "mmHg" },
  });
  const row = Observation.toObj({ code: { text: "BP" }, component: [part("8462-4", 80), part("8480-6", 120)] });
  expect(render(<ObservationValue row={row} />).container.textContent).toBe("120/80 mmHg");
});

describe("compact list: one line per test", () => {
  const result = (id, name, date, value, extra) =>
    Observation.toObj({
      id,
      status: "final",
      code: { text: name },
      effectiveDateTime: date,
      valueQuantity: { value, unit: "mmol/L" },
      ...extra,
    });
  const labs = [
    result("1", "Sodium", "2020-01-02", 138),
    result("2", "Sodium", "2023-01-02", 141),
    result("3", "Sodium", "2024-01-02", 999, { status: "entered-in-error" }),
    result("4", "Glucose", "2024-05-06", 5),
    result("5", "Potassium", "2021-01-02", 6.5, { interpretation: [{ coding: [{ code: "H" }] }] }),
  ];

  it("keeps the latest valid result, with flagged tests first", () => {
    expect(groupByTest(labs).map((t) => [t.label, t.latest.id, t.earlier.length])).toEqual([
      ["Potassium", "5", 0],
      ["Glucose", "4", 0],
      ["Sodium", "2", 1],
    ]);
  });

  it.each(["RR", "WR", "H>", "L<", "HX", "LX", "NS"])("puts a test flagged %s first", (code) => {
    const flagged = result("6", "HIV screen", "2019-01-02", 1, { interpretation: [{ coding: [{ code }] }] });
    expect(groupByTest([labs[3], flagged])[0].label).toBe("HIV screen");
  });

  it("knows when results are left out", () => {
    expect(hasMoreResults(labs)).toBe(false);
    expect(hasMoreResults(labs, 2)).toBe(true);
    const many = Array.from({ length: 12 }, (_, i) => result(`${i}`, "Sodium", `2020-01-${i + 10}`, 140));
    expect(hasMoreResults(many)).toBe(true);
  });

  it("lists tests up to the limit, and opens earlier results", () => {
    const { rerender } = render(<ObservationList {...summarizeTests(labs, 2)} />);
    expect(screen.queryByText("Sodium")).toBeNull();
    expect(screen.getByText(/^1 more test /)).toBeTruthy();
    rerender(<ObservationList {...summarizeTests(labs)} />);
    expect(screen.queryByText("138 mmol/L")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show earlier results for Sodium" }));
    expect(screen.getByText("138 mmol/L")).toBeTruthy();
  });
});
