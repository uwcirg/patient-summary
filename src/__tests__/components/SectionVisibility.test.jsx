import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
// Loaded first: the models and result builders import each other.
import "@/models/resultBuilders/QuestionnaireScoringBuilder";
import { captureFullHTML } from "@util";
import HiddenSectionsNotice from "@/components/HiddenSectionsNotice";
import HideableSection from "@/components/HideableSection";
import SectionList from "@/components/SectionList";
import Summary from "@/components/sections/Summary";
import SectionVisibilityProvider from "@/context/SectionVisibilityProvider";

const card = (id, title) => ({ id, title, resources: [], summary: {}, component: () => <p>{`${title} content`}</p> });
const cards = [card("conditions", "Conditions"), card("labs", "Labs")];
const sections = [
  { id: "summary", title: "Summary", subSections: cards },
  { id: "scoreSummary", title: "Scores" },
];

const show = (list = sections, props = {}) =>
  render(
    <SectionVisibilityProvider sections={list}>
      <SectionList list={list} expanded={true} {...props} />
      <HiddenSectionsNotice />
      <Summary sections={cards} />
      <HideableSection id="scoreSummary">
        <div id="anchor_scoresummary">Scores content</div>
      </HideableSection>
    </SectionVisibilityProvider>,
    { container: document.body.appendChild(Object.assign(document.createElement("div"), { id: "root" })) },
  );
const click = (name) => fireEvent.click(screen.getByRole("button", { name }));
const box = (title) => screen.getByRole("checkbox", { name: `Show ${title}` });
const toggle = (title) => fireEvent.click(box(title));
const isHidden = (text) => screen.getByText(text).closest(".section-hidden") !== null;

const scroll = vi.fn();
beforeEach(() => {
  scroll.mockReset();
  Element.prototype.scrollIntoView = scroll;
});
afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
  delete Element.prototype.scrollIntoView;
});

describe("Showing and hiding sections", () => {
  it("hides and shows Summary cards and whole sections, without scrolling or closing the menu", () => {
    const onClickEvent = vi.fn();
    show(sections, { onClickEvent });
    toggle("Conditions");
    toggle("Scores");
    expect(isHidden("Conditions content")).toBe(true);
    expect(isHidden("Scores content")).toBe(true);
    expect(isHidden("Labs content")).toBe(false);
    expect(box("Conditions").checked).toBe(false);
    expect(box("Labs").checked).toBe(true);
    expect(screen.getByText("Hidden from view: Conditions, Scores")).toBeTruthy();
    toggle("Conditions");
    expect(isHidden("Conditions content")).toBe(false);
    click("Show all");
    expect(isHidden("Scores content")).toBe(false);
    expect(screen.queryByText(/Hidden from view/)).toBeNull();
    expect(scroll).not.toHaveBeenCalled();
    expect(onClickEvent).not.toHaveBeenCalled();
  });

  it("shows a hidden section before scrolling to it", () => {
    show();
    toggle("Scores");
    let hiddenAtScroll;
    scroll.mockImplementation(() => (hiddenAtScroll = isHidden("Scores content")));
    click("Scores");
    expect(hiddenAtScroll).toBe(false);
  });

  it("saves the full report in the snapshot, whatever is hidden", () => {
    show();
    toggle("Conditions");
    const body = captureFullHTML().split("<body>")[1];
    expect(body).toContain("Conditions content");
    expect(body).not.toContain("section-hidden");
    expect(body).not.toContain("Hidden from view");
    expect(isHidden("Conditions content")).toBe(true); // the page itself is unchanged
  });

  it("has no checkboxes for a single section, or in the collapsed list", () => {
    const { unmount } = show([sections[1]]);
    expect(screen.queryByRole("checkbox")).toBeNull();
    unmount();
    show(sections, { expanded: false });
    expect(screen.queryByRole("checkbox")).toBeNull();
  });
});
