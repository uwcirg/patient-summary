import { expect, it } from "vitest";
import Procedure from "@/models/Procedure";

it("groups procedures whatever their date", () => {
  const rows = [
    { id: "recent", groupKey: "clinical", sortTime: Date.now() },
    { id: "old", groupKey: "clinical", sortTime: new Date("1990-01-01").getTime() },
    { id: "undated", groupKey: "clinical", sortTime: null },
    { id: "surgery", groupKey: "surgical" },
    { id: "counselling", groupKey: "routine" },
  ];
  const { surgical, clinical, routine } = Procedure.group(rows);
  expect(clinical.map((r) => r.id)).toEqual(["recent", "old", "undated"]);
  expect(surgical.map((r) => r.id)).toEqual(["surgery"]);
  expect(routine.map((r) => r.id)).toEqual(["counselling"]);
});

const other = (id, extra) => ({ id, name: id, groupKey: "clinical", ...extra });
const ids = (rows) => rows.map((r) => r.id);

it("limits the Summary to 10 in total, keeping pending ones, implants and surgery", () => {
  const rows = [
    other("planned", { pendingLabel: "Planned" }),
    ...Array.from({ length: 12 }, (_, i) => other(`test ${i + 1}`)), // newest first
    other("pacemaker", { implants: ["Pacemaker"] }),
    { id: "surgery", name: "surgery", groupKey: "surgical" },
  ];
  const { surgical, clinical, more } = Procedure.forSummary(rows);
  expect(ids(surgical)).toEqual(["surgery"]);
  expect(ids(clinical)).toEqual(["planned", ...Array.from({ length: 7 }, (_, i) => `test ${i + 1}`), "pacemaker"]);
  expect(more).toBe(5);
});

it("merges repeats into the latest record, except other body sites and flagged records", () => {
  const rows = [
    other("a", { name: "Knee injection", bodySiteText: "Left knee" }),
    other("b", { name: "knee injection", bodySiteText: "Left knee" }),
    other("c", { name: "Knee injection", bodySiteText: "Right knee" }),
    other("d", { name: "Knee injection", bodySiteText: "Left knee", complications: ["Infection"] }),
    other("e", { name: "Knee injection", bodySiteText: "Left knee" }),
    other("f", { name: null }),
    other("g", { name: null }),
  ];
  const merged = Procedure.mergeRepeats(rows);
  expect(ids(merged)).toEqual(["a", "c", "d", "f", "g"]);
  expect(ids(merged[0].earlier)).toEqual(["b", "e"]);
  expect(rows[0].earlier).toBeUndefined();
});

it("groups by category only, whatever the procedure code", () => {
  const groupKey = (category) =>
    Procedure.toObj({ status: "completed", code: { coding: [{ code: "82078001" }] }, category }).groupKey;
  expect(groupKey(undefined)).toBe("clinical");
  expect(groupKey({ coding: [{ code: "409073007" }] })).toBe("routine");
  expect(groupKey({ coding: [{ code: "387713003" }] })).toBe("surgical");
});
