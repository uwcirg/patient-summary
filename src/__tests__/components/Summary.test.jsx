import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
// Loaded first: the models and result builders import each other.
import "@/models/resultBuilders/QuestionnaireScoringBuilder";
import Summary from "@/components/sections/Summary";
import ViewAllLink from "@/components/ViewAllLink";
import { sections } from "@/config/sections_config";
import Condition from "@/models/Condition";
import DocumentReference from "@/models/DocumentReference";
import Immunization from "@/models/Immunization";
import Medication from "@/models/Medication";
import Observation from "@/models/Observation";

const show = (ids, data) => render(<Summary sections={sections.filter((s) => ids.includes(s.id))} {...data} />);
const wait = { timeout: 15000 };

describe("Summary cards", () => {
  it("shows the compact lists instead of the full tables", async () => {
    const { container } = show(["allergies", "immunizations", "procedures", "documents"], {
      AllergyIntolerance: [
        { id: "a1", substance: "Penicillin", isActive: true, date: new Date("2001-01-01") },
        { id: "a2", substance: "Dust", isActive: true, date: new Date("2020-01-01") },
      ],
      Immunization: [],
      Procedure: [{ id: "p1", name: "Appendectomy", groupKey: "surgical", performedText: "2010-05-06" }],
      DocumentReference: [{ id: "d1", title: "Progress note", dateText: "2022-01-14" }],
    });
    await screen.findByText("Penicillin", {}, wait);
    await screen.findByText("Appendectomy", {}, wait);
    await screen.findByText(/Progress note/, {}, wait);
    await screen.findByText("No recorded immunization", {}, wait);
    expect(container.querySelector("table")).toBeNull();
    // rows arrive most dangerous first; the older one must stay on top
    const items = [...container.querySelectorAll(".allergy-list li")].map((li) => li.textContent);
    expect(items[0]).toContain("Penicillin");
  }, 30000);

  it("lists current conditions and medications, and counts past ones", async () => {
    const condition = (id, code, verification = "confirmed") =>
      Condition.toObj({
        id,
        code: { text: id },
        clinicalStatus: code && { coding: [{ code }] },
        verificationStatus: { coding: [{ code: verification }] },
        recordedDate: "2020-01-02",
      });
    const med = (id, status, resourceType, authoredOn) =>
      Medication.toObj({
        id, status, resourceType, authoredOn,
        medicationCodeableConcept: { text: id },
        requester: { display: `Dr. ${id}` },
        dosageInstruction: [{ text: "daily" }],
      });
    const { container } = show(["conditions", "medications"], {
      Condition: [
        condition("asthma", "active"),
        condition("nostatus"),
        condition("flu", "resolved"),
        condition("ruledout", "active", "refuted"),
        condition("maybe", "active", "provisional"),
      ],
      MedicationRequest: [med("held", "on-hold", "MedicationRequest"), med("old", "stopped", "MedicationRequest")],
      MedicationStatement: [med("current", "active", "MedicationStatement", "2020-01-02")],
    });
    await screen.findByText("asthma", {}, wait);
    await screen.findByText("current", {}, wait);
    const names = (list) => [...container.querySelectorAll(`${list} li`)].map((li) => li.textContent);
    expect(names(".condition-list")).toEqual(["asthma", "maybeProvisional", "nostatus"]);
    expect(names(".medication-list")).toEqual(["currentdaily · reported 2020-01-02", "helddailyOn hold"]);
    expect(screen.getByText(/^2 past conditions/)).toBeTruthy();
    expect(screen.getByText(/^1 past medication /)).toBeTruthy();
    const viewAlls = screen.getAllByRole("button", { name: /^View all/ });
    expect(viewAlls.map((b) => b.getAttribute("aria-label"))).toEqual(["View all 5: Conditions", "View all 3: Medications"]);
    fireEvent.click(screen.getByRole("button", { name: "Show details for current" }));
    expect(screen.getByText("Dr. current")).toBeTruthy();
  }, 30000);

  it("opens every vital-signs reading under the Vitals Overview cards", async () => {
    const vital = (id, code, name, value, unit, date) =>
      Observation.toObj({
        id,
        status: "final",
        category: [{ coding: [{ code: "vital-signs" }] }],
        code: { coding: [{ system: "http://loinc.org", code }], text: name },
        valueQuantity: { value, unit },
        effectiveDateTime: date,
      });
    const pulse = vital("v1", "8867-4", "Heart rate", 72, "/min", "2023-01-02");
    const pain = vital("v2", "72514-3", "Pain severity", 3, "{score}", "2023-01-02");
    const { container, unmount } = show(["vitalsOverview"], { Observation: [pulse, pain] });
    await waitFor(() => expect(container.querySelector(".vital-card")).not.toBeNull(), wait);
    expect(screen.queryByText("Pain severity")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^View all/ }));
    expect((await screen.findAllByText("Pain severity", {}, wait)).length).toBeGreaterThan(0);
    expect(container.querySelector(".vital-card")).not.toBeNull();
    unmount();
    // nothing beyond the cards: no link
    show(["vitalsOverview"], { Observation: [pulse] });
    expect(screen.queryByRole("button", { name: /^View all/ })).toBeNull();
  }, 30000);

  it("hides the count when showCount is false", () => {
    const count = (summary) => {
      const section = { id: "x", title: "X", resources: ["Thing"], summary, component: () => null };
      const { container, unmount } = render(<Summary sections={[section]} Thing={[{}, {}]} />);
      const text = container.querySelector(".MuiChip-label")?.textContent ?? null;
      unmount();
      return text;
    };
    expect(count({})).toBe("2");
    expect(count({ showCount: false })).toBeNull();
    expect(sections.find((s) => s.id === "immunizations").summary.showCount).toBe(false);
    expect(sections.find((s) => s.id === "procedures").summary.showCount).toBe(false);
  });

  it("has no View all when the compact list shows everything", () => {
    const allergy = { id: "a1", substance: "Penicillin", isActive: true };
    const procedure = { id: "p1", name: "Appendectomy", groupKey: "surgical" };
    const docs = (n) => Array.from({ length: n }, (_, i) => ({ id: `d${i}`, title: `Note ${i}` }));
    const viewAll = (id, data) => {
      const { unmount } = show([id], data);
      const found = screen.queryByRole("button", { name: /^View all/ }) !== null;
      unmount();
      return found;
    };
    expect(viewAll("allergies", { AllergyIntolerance: [allergy] })).toBe(false);
    expect(viewAll("allergies", { AllergyIntolerance: [allergy, { id: "a2", isActive: false }] })).toBe(true);
    expect(viewAll("immunizations", { Immunization: [{ id: "i1" }] })).toBe(false);
    expect(viewAll("procedures", { Procedure: [procedure] })).toBe(false);
    expect(viewAll("procedures", { Procedure: [procedure, { id: "p2", groupKey: "routine" }] })).toBe(true);
    const others = (n) => Array.from({ length: n }, (_, i) => ({ id: `c${i}`, groupKey: "clinical" }));
    expect(viewAll("procedures", { Procedure: others(10) })).toBe(false);
    expect(viewAll("procedures", { Procedure: others(11) })).toBe(true);
    expect(viewAll("documents", { DocumentReference: docs(10) })).toBe(false);
    expect(viewAll("documents", { DocumentReference: docs(11) })).toBe(true);
  });

  it("opens the details of a row in each compact list", async () => {
    show(["allergies", "immunizations", "procedures", "documents"], {
      AllergyIntolerance: [{ id: "a1", substance: "Penicillin", isActive: true, note: "Avoid cephalosporins" }],
      Immunization: Immunization.build([
        {
          resourceType: "Immunization",
          id: "i1",
          status: "completed",
          vaccineCode: { coding: [{ system: "http://hl7.org/fhir/sid/cvx", code: "140" }], text: "Influenza shot" },
          occurrenceDateTime: "2023-09-15",
          lotNumber: "LOT42",
        },
      ]),
      Procedure: [{ id: "p1", name: "Appendectomy", groupKey: "surgical", location: "General Hospital" }],
      DocumentReference: DocumentReference.build([
        {
          resourceType: "DocumentReference",
          id: "d1",
          status: "current",
          type: { text: "Progress note" },
          content: [{ attachment: { contentType: "text/plain", data: btoa("Patient is well") } }],
        },
      ]),
    });
    for (const [name, text] of [
      [/for Penicillin/, "Avoid cephalosporins"],
      [/Show doses for/, "LOT42"],
      [/for Appendectomy/, "General Hospital"],
      [/Open Progress note/, "Patient is well"],
    ]) {
      const arrow = await screen.findByRole("button", { name }, wait);
      expect(screen.queryByText(text)).toBeNull();
      fireEvent.click(arrow);
      expect(screen.getByText(text)).toBeTruthy();
    }
  }, 30000);

  it("keeps the first rows, in order, when over the limit", () => {
    let received;
    const section = {
      id: "x", title: "X", resources: ["Thing"], summary: { limit: 2 },
      component: (props) => { received = props.Thing.map((t) => t.id); return null; },
    };
    const rows = ["2001", "2020", "2010"].map((y) => ({ id: y, date: new Date(`${y}-01-01`) }));
    render(<Summary sections={[section]} Thing={rows} />);
    expect(received).toEqual(["2001", "2020"]);
  });

  it("opens the full section in the card with View all, and closes it again", async () => {
    const { container } = show(["procedures"], {
      Procedure: [
        { id: "p1", name: "Appendectomy", groupKey: "surgical", performedText: "2010-05-06" },
        { id: "p2", name: "Diet education", groupKey: "routine", performedText: "2011-05-06" },
      ],
    });
    await screen.findByText("Appendectomy", {}, wait);
    expect(screen.queryByText("Diet education")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "View all: Procedures" }));
    expect((await screen.findAllByText("Diet education", {}, wait)).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Show less: Procedures" }));
    expect(container.querySelector(".procedure-list")).not.toBeNull();
    expect(screen.queryByText("Diet education")).toBeNull();
  }, 30000);

  it("moves the focus to the top of the card after View all", async () => {
    show(["procedures"], {
      Procedure: [
        { id: "p1", name: "Appendectomy", groupKey: "surgical" },
        { id: "p2", name: "Diet education", groupKey: "routine" },
      ],
    });
    fireEvent.click(await screen.findByRole("button", { name: "View all: Procedures" }, wait));
    expect((await screen.findAllByText("Diet education", {}, wait)).length).toBeGreaterThan(0);
    // Focus goes to the top of the card, so that Tab continues into the records.
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Procedures" }));
    expect(screen.getByRole("button", { name: "Show less: Procedures" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^View all/ })).toBeNull();
  }, 30000);

  it("offers View all only when the card leaves something out, and then passes every row", () => {
    const Rows = (props) => <p>{props.Thing.length} rows</p>;
    const card = (limit) => ({ id: "x", title: "X", resources: ["Thing"], summary: { limit }, component: Rows });
    const { rerender } = render(<Summary sections={[card(3)]} Thing={[{}, {}, {}]} />);
    expect(screen.queryByRole("button", { name: /^View all/ })).toBeNull();
    rerender(<Summary sections={[card(2)]} Thing={[{}, {}, {}]} />);
    expect(screen.getByText("2 rows")).toBeTruthy();
    const cardElement = document.querySelector(".summary-card");
    const styles = cardElement.className;
    fireEvent.click(screen.getByRole("button", { name: "View all 3: X" }));
    expect(screen.getByText("3 rows")).toBeTruthy();
    expect(cardElement.className).toBe(styles); // same width, so the card stays where it is
  });

  it("keeps View all at the bottom of the card, and goes back to the top of the card after Show less", () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    const Compact = ({ note }) => <p>{note === "none" ? "list" : <ViewAllLink />}</p>;
    const card = (note) => ({
      id: "x",
      title: "X",
      resources: ["Thing"],
      summary: {},
      summaryHasMore: () => true,
      summaryComponent: () => <Compact note={note} />,
      component: () => <p>everything</p>,
    });
    const names = () => screen.getAllByRole("button", { name: /^View all/ }).map((b) => b.getAttribute("aria-label"));
    const { rerender } = render(<Summary sections={[card("none")]} Thing={[{}, {}]} />);
    expect(names()).toEqual(["View all 2: X"]);
    rerender(<Summary sections={[card("row")]} Thing={[{}, {}]} />);
    expect(names()).toEqual([null, "View all 2: X"]); // the one in the row is about that row
    expect(scroll).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "View all" })); // the row's link opens the card too
    fireEvent.click(screen.getByRole("button", { name: "Show less: X" }));
    expect(scroll).toHaveBeenCalledTimes(2);
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "X" }));
    expect(names()).toEqual([null, "View all 2: X"]);
    delete Element.prototype.scrollIntoView;
  });
});
