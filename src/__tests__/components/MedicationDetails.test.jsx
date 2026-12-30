import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import ResourceTable from "@/components/ResourceTable";

const columns = [{ title: "Medication", field: "displayText" }];
const data = [
  { id: "1", displayText: "lisinopril", reasonText: "Hypertension", requester: "Dr. Kovacek" },
  { id: "2", displayText: "aspirin", reasonText: null, requester: null },
];

describe("Medication details", () => {
  it("shows reason and requester when a row is opened, with no arrow for rows without them", () => {
    render(<ResourceTable data={data} columns={columns} detailRenderer="medicationDetails" />);
    const buttons = screen.getAllByRole("button", { name: "Show details" });
    expect(buttons).toHaveLength(1);
    expect(screen.queryByText("Hypertension")).toBeNull();
    fireEvent.click(buttons[0]);
    const panel = document.querySelector(".medication-details");
    expect(within(panel).getByText("Hypertension")).toBeTruthy();
    expect(within(panel).getByText("Dr. Kovacek")).toBeTruthy();
  });
});
