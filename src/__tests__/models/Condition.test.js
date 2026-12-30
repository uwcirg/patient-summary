import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
// Loaded first: the models and result builders import each other.
import "@/models/resultBuilders/QuestionnaireScoringBuilder";
import Condition from "@/models/Condition";
import { sections } from "@/config/sections_config";

const make = (code, extra) =>
  Condition.toObj({
    code: { text: "Sinusitis" },
    clinicalStatus: { coding: [{ code }] },
    onsetDateTime: "2020-01-02",
    ...extra,
  });
const column = sections.find((s) => s.id === "conditions").table.columns.find((c) => c.field === "condition");
const caption = (row) => render(column.render(row)).container.textContent;

describe("Condition abatement", () => {
  it.each([
    ["resolved", "Resolved"],
    ["remission", "In remission since"],
    ["inactive", "Ended"],
  ])("shows the date on screen and in print when %s", (code, label) => {
    const row = make(code, { abatementDateTime: "2020-02-03" });
    expect(caption(row)).toBe(`SinusitisOnset: 2020-01-02 · ${label}: 2020-02-03`);
    expect(column.printValue(row)).toBe(`Sinusitis - Onset: 2020-01-02 · ${label}: 2020-02-03`);
  });
  it("uses the end of an abatement period", () => {
    expect(make("resolved", { abatementPeriod: { start: "2020-02-01", end: "2020-02-03" } }).abatementDateTime).toBe("2020-02-03");
  });
  it("doesn't show it for other statuses, or when there is none", () => {
    expect(caption(make("active", { abatementDateTime: "2020-02-03" }))).toBe("SinusitisOnset: 2020-01-02");
    expect(caption(make("resolved"))).toBe("SinusitisOnset: 2020-01-02");
  });
});
