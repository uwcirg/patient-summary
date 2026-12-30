import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import Procedures from "@/components/sections/Procedures";
import Procedure, { PROCEDURE_GROUPS } from "@/models/Procedure";

const columns = [{ title: "Procedure", field: "name" }];
const row = (name, groupKey) => ({ id: name, name, groupKey });
const show = (data) => render(<Procedures {...Procedure.group(data)} titles={PROCEDURE_GROUPS} columns={columns} />);

describe("Procedures group headings", () => {
  it.each(["surgical", "clinical", "routine"])("shows only the table when all are %s", (groupKey) => {
    const { container } = show([row("One", groupKey), row("Two", groupKey)]);
    expect(screen.getAllByText("One").length).toBeGreaterThan(0);
    expect(container.querySelector("h3, .procedures-routine")).toBeNull();
  });

  it("shows headings with counts when there are several groups", () => {
    show([row("One", "surgical"), row("Two", "clinical"), row("Three", "clinical")]);
    expect(screen.getByText(`${PROCEDURE_GROUPS.surgical} (1)`)).toBeTruthy();
    expect(screen.getByText(`${PROCEDURE_GROUPS.clinical} (2)`)).toBeTruthy();
  });
});
