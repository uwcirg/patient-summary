import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
// Loaded first: the models and result builders import each other.
import "@/models/resultBuilders/QuestionnaireScoringBuilder";
import SectionList from "@/components/SectionList";
import Summary from "@/components/sections/Summary";
import SectionOrderProvider, { applyOrder, SECTION_ORDER_KEY } from "@/context/SectionOrderProvider";

const card = (id, order) => ({ id, title: id, resources: [], summary: { order }, component: () => <p>{id}</p> });
const cards = [card("Vitals", 0), card("Conditions", 1), card("Labs", 2)];
const sections = [{ id: "scores", title: "Scores" }, { id: "summary", title: "Summary", subSections: cards }];

const show = (props = {}) =>
  render(
    <SectionOrderProvider>
      <SectionList list={sections} expanded={true} {...props} />
      <Summary sections={cards} />
    </SectionOrderProvider>,
  );
const navOrder = () =>
  within(screen.getByRole("list", { name: "sections list" }))
    .getAllByRole("heading")
    .map((h) => h.textContent);
const cardOrder = () => [...document.querySelectorAll(".summary-card h2")].map((h) => h.textContent);
const handle = (title) => screen.getByRole("button", { name: `Move ${title}` });

// jsdom has no layout: give each row of the list a place.
let rects;
beforeEach(() => {
  sessionStorage.clear();
  Element.prototype.scrollIntoView = vi.fn();
  rects = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function () {
    const row = this.closest("li");
    const top = row ? [...row.parentElement.children].indexOf(row) * 50 : 0;
    return { x: 0, y: top, top, left: 0, width: 200, height: 50, right: 200, bottom: top + 50 };
  });
});
afterEach(() => {
  cleanup();
  rects.mockRestore();
  delete Element.prototype.scrollIntoView;
});

const press = async (element, code) => {
  fireEvent.keyDown(element, { code });
  await act(() => new Promise((resolve) => setTimeout(resolve, 60)));
};
const moveDown = async (title, steps = 1) => {
  handle(title).focus();
  await press(handle(title), "Space");
  for (let i = 0; i < steps; i++) await press(handle(title), "ArrowDown");
  await press(handle(title), "Space");
};

describe("applyOrder", () => {
  const list = ["a", "summary", "b", "c"].map((id) => ({ id }));
  const ids = (order) => applyOrder(list, order).map((s) => s.id);
  it("keeps the place of sections that are not in the order, and ignores unknown ids", () => {
    expect(ids(["c", "gone", "a", "b"])).toEqual(["c", "summary", "a", "b"]);
    expect(applyOrder(list, undefined)).toBe(list);
  });
});

describe("Changing the order of the sections", () => {
  it("moves the card with the section, remembers it for the session, and can be reset", async () => {
    show();
    expect(navOrder()).toEqual(["Scores", "Vitals", "Conditions", "Labs"]);
    expect(screen.queryByText("Reset order")).toBeNull();

    await moveDown("Vitals");
    await waitFor(() => expect(navOrder()).toEqual(["Scores", "Conditions", "Vitals", "Labs"]));
    expect(cardOrder()).toEqual(["Conditions", "Vitals", "Labs"]);

    cleanup(); // as after a reload
    show();
    expect(navOrder()).toEqual(["Scores", "Conditions", "Vitals", "Labs"]);
    expect(cardOrder()).toEqual(["Conditions", "Vitals", "Labs"]);

    fireEvent.click(screen.getByText("Reset order"));
    expect(cardOrder()).toEqual(["Vitals", "Conditions", "Labs"]);
    expect(sessionStorage.getItem(SECTION_ORDER_KEY)).toBeNull();
  });

  it("offers the reset only while the order differs from the default", async () => {
    show();
    await moveDown("Vitals");
    await waitFor(() => expect(screen.getByText("Reset order")).toBeTruthy());
    await moveDown("Conditions"); // back to where they were
    await waitFor(() => expect(cardOrder()).toEqual(["Vitals", "Conditions", "Labs"]));
    expect(screen.queryByText("Reset order")).toBeNull();
  });

  it("does not scroll to the section or close the menu when a handle is clicked", () => {
    const onClickEvent = vi.fn();
    show({ onClickEvent });
    fireEvent.click(handle("Labs"));
    expect(onClickEvent).not.toHaveBeenCalled();
  });

  it("has no handles when collapsed, or for a section with nothing to swap with", () => {
    show();
    expect(screen.queryByRole("button", { name: "Move Scores" })).toBeNull();
    cleanup();
    show({ expanded: false });
    expect(screen.queryByRole("button", { name: /^Move/ })).toBeNull();
  });

  it("uses the default order when the saved one can't be read", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    sessionStorage.setItem(SECTION_ORDER_KEY, "not json");
    show();
    expect(cardOrder()).toEqual(["Vitals", "Conditions", "Labs"]);
  });
});
