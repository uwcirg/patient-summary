import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
// Loaded first: the models and result builders import each other.
import "@/models/resultBuilders/QuestionnaireScoringBuilder";
import Summary from "@/components/sections/Summary";

function Content() {
  const [open, setOpen] = React.useState(false);
  return <button onClick={() => setOpen(true)}>{open ? "document open" : "open document"}</button>;
}
const card = (id, summary) => ({ id, title: id, resources: [], summary, component: Content });
const column = (title) => {
  const paper = screen.getByRole("heading", { name: title }).closest(".summary-card");
  return getComputedStyle(paper).gridColumn.replace(/\s/g, "");
};

afterEach(() => {
  delete Element.prototype.scrollIntoView;
  delete Element.prototype.animate;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Full width cards", () => {
  it("scrolls to the card after each change of width, but not when the page opens", () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = function (options) {
      scroll(this.closest(".summary-card").querySelector("h2").textContent, options.block);
    };
    render(<Summary sections={[card("Documents", { order: 0 }), card("Labs", { order: 1 })]} />);
    expect(scroll).not.toHaveBeenCalled();
    const toggle = screen.getByRole("button", { name: "Full width: Labs", hidden: true });
    fireEvent.click(toggle);
    fireEvent.click(toggle);
    expect(scroll.mock.calls).toEqual([
      ["Labs", "start"],
      ["Labs", "start"],
    ]);
  });

  it("widens only the chosen card, keeps what is open in it, and can be undone", () => {
    render(<Summary sections={[card("Documents", { order: 0 }), card("Labs", { order: 1 })]} />);
    // jsdom's window is narrower than two columns, where the button is hidden
    const toggle = screen.getByRole("button", { name: "Full width: Documents", hidden: true });
    fireEvent.click(screen.getAllByText("open document")[0]);

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(column("Documents")).toBe("1/-1");
    expect(column("Labs")).toBe("auto");
    expect(screen.getByText("document open")).toBeInTheDocument();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    expect(column("Documents")).toBe("auto");
  });

  it("offers no button on a card that is always full width", () => {
    render(<Summary sections={[card("Vitals", { order: 0, fullWidth: true })]} />);
    expect(screen.queryByRole("button", { name: "Full width: Vitals", hidden: true })).toBeNull();
  });

  // jsdom has no layout: Labs starts on the right of Documents and moves below it, and
  // the page scrolls by 30.
  const showWithLayout = () => {
    const animated = [];
    Element.prototype.animate = function (keyframes, { pseudoElement = "" }) {
      const name = this.matches(".summary-card") ? this.querySelector("h2").textContent : this.className;
      animated.push([name + pseudoElement, keyframes]);
      return {};
    };
    let scrolled = 0;
    Element.prototype.scrollIntoView = () => (scrolled = 30);
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function () {
      const wide = !!document.querySelector('[aria-pressed="true"]');
      const rect = (left, top, width) => ({ left, top: top - scrolled, width, height: 50 });
      if (!this.matches(".summary-card")) return rect(0, 0, 200);
      if (this.querySelector("h2").textContent === "Documents") return rect(0, 0, wide ? 200 : 100);
      return wide ? rect(0, 50, 100) : rect(100, 0, 100);
    });
    render(
      <div className="summaries">
        <Summary sections={[card("Documents", { order: 0 }), card("Labs", { order: 1 })]} />
      </div>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Full width: Documents", hidden: true }));
    return animated;
  };

  it("animates the size of the card, the place of the others, and the scrolling", () => {
    const animated = Object.fromEntries(showWithLayout());
    const transforms = (name) => animated[name].map((k) => k.transform);
    expect(transforms("summaries")).toEqual(["translate(0px, 30px)", "translate(0px, 0px)"]);
    expect(transforms("Documents::before")).toEqual(["scale(0.5, 1)", "scale(1, 1)"]);
    expect(transforms("Labs")).toEqual(["translate(100px, -50px)", "translate(0px, 0px)"]);
    expect(animated["Labs::before"]).toBeUndefined();
    // nothing that makes the browser lay out the page on every frame
    Object.values(animated).forEach(([start]) => {
      expect(start).not.toHaveProperty("width");
      expect(start).not.toHaveProperty("height");
    });
  });

  it("doesn't animate when the system asks for reduced motion", () => {
    vi.stubGlobal("matchMedia", (query) => ({
      matches: query.includes("reduced-motion"),
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
    }));
    expect(showWithLayout()).toEqual([]);
  });
});
