import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it } from "vitest";
import CompactRow from "@/components/CompactRow";

it("puts the name in one column, and the details and chips in the other", () => {
  const { container } = render(
    <CompactRow label="Penicillin" details={["medication allergy", null, "hives"]}>
      <b>Severe</b>
    </CompactRow>,
  );
  const [, name, details] = container.querySelector("li").children;
  expect(name.textContent).toBe("Penicillin");
  expect(details.textContent).toBe("medication allergy · hivesSevere");
});

it("opens and closes the panel with the arrow", async () => {
  render(<CompactRow label="Penicillin" panel={<p>Onset 2010</p>} panelLabel="Show details for Penicillin" />);
  const arrow = screen.getByRole("button", { name: "Show details for Penicillin" });
  expect(screen.queryByText("Onset 2010")).toBeNull();
  fireEvent.click(arrow);
  expect(screen.getByText("Onset 2010")).toBeTruthy();
  expect(arrow.getAttribute("aria-expanded")).toBe("true");
  fireEvent.click(arrow);
  await waitFor(() => expect(screen.queryByText("Onset 2010")).toBeNull());
});

it("has no arrow without a panel", () => {
  render(<CompactRow label="Dust" panel={null} />);
  expect(screen.queryByRole("button")).toBeNull();
});
