import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import ProcedureList from "@/components/sections/Procedures/ProcedureList";
import Procedure, { PROCEDURE_GROUPS } from "@/models/Procedure";

const list = (rows) => <ProcedureList {...Procedure.forSummary(rows)} titles={PROCEDURE_GROUPS} />;

it("lists old and undated procedures, and only counts routine ones", () => {
  render(
    list([
      { id: "1", name: "Colonoscopy", groupKey: "clinical", sortTime: new Date("1990-01-01").getTime() },
      { id: "2", name: "Endoscopy", groupKey: "clinical", sortTime: null },
      { id: "3", name: "Diet education", groupKey: "routine" },
    ]),
  );
  expect(screen.getByText("Colonoscopy")).toBeTruthy();
  expect(screen.getByText("Endoscopy")).toBeTruthy();
  expect(screen.queryByText("Diet education")).toBeNull();
  expect(screen.getByText(/1 routine procedure not shown/)).toBeTruthy();
});

it("shows 10 procedures and counts the rest", () => {
  const { container } = render(
    list([
      ...Array.from({ length: 13 }, (_, i) => ({ id: `c${i}`, name: `Test ${i + 1}`, groupKey: "clinical" })),
      { id: "r1", name: "Diet education", groupKey: "routine" },
    ]),
  );
  expect(screen.getByText("Test 10")).toBeTruthy();
  expect(screen.queryByText("Test 11")).toBeNull();
  expect(container.textContent).toContain("3 more, 1 routine procedure not shown");
});

it("shows a repeated procedure once, with its other records in the details", () => {
  render(
    list(
      ["2023-03-01", "2021-02-01", "2019-01-01"].map((performedText, i) => ({
        id: `s${i}`,
        name: "Spirometry",
        groupKey: "clinical",
        performedText,
      })),
    ),
  );
  expect(screen.getAllByText("Spirometry")).toHaveLength(1);
  expect(screen.getByText("2023-03-01")).toBeTruthy();
  expect(screen.getByText("2 other records")).toBeTruthy(); // on its own line
  expect(screen.queryByText("2021-02-01")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Show details for Spirometry" }));
  expect(screen.getByText("2021-02-01")).toBeTruthy();
  expect(screen.getByText("2019-01-01")).toBeTruthy();
});
