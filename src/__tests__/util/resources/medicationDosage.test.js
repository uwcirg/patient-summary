import { describe, expect, it } from "vitest";
import { getDosagesText, getDosageText } from "@/util/resources/medicationDosage";
// Loaded first: the models and result builders import each other, and starting from Medication fails.
import "@/models/resultBuilders/QuestionnaireScoringBuilder";
import Medication from "@/models/Medication";

const repeat = (r) => getDosageText({ timing: { repeat: r } });

describe("getDosageText", () => {
  it("uses the recorded text when there is one", () => {
    expect(
      getDosageText({ text: "Every six hours (qualifier value)", doseAndRate: [{ doseQuantity: { value: 1 } }] }),
    ).toBe("Every six hours");
  });

  it("builds text from all the structured fields", () => {
    expect(
      getDosageText({
        doseAndRate: [
          { type: { coding: [{ code: "calculated" }] }, doseQuantity: { value: 9, unit: "mg" } },
          { type: { coding: [{ code: "ordered" }] }, doseQuantity: { value: 10, unit: "mg" } },
        ],
        route: { text: "oral" },
        timing: { repeat: { frequency: 2, period: 1, periodUnit: "d", boundsDuration: { value: 10, code: "d" } } },
        asNeededCodeableConcept: { text: "pain" },
        maxDosePerPeriod: { numerator: { value: 40, unit: "mg" }, denominator: { value: 24, code: "h" } },
        additionalInstruction: [{ text: "with food" }],
      }),
    ).toBe("10 mg, oral, twice daily, for 10 days, as needed for pain, max 40 mg per 24 hours, with food");
  });

  it.each([
    [{ frequency: 1, period: 1, periodUnit: "d" }, "Once daily"],
    [{ frequency: 4, period: 1, periodUnit: "d" }, "4 times daily"],
    [{ frequency: 1, frequencyMax: 2, period: 1, periodUnit: "d" }, "1-2 times daily"],
    [{ frequency: 1, period: 3, periodUnit: "d" }, "Every 3 days"],
    [{ frequency: 1, period: 4, periodMax: 6, periodUnit: "h" }, "Every 4-6 hours"],
    [{ frequency: 1, period: 1, periodUnit: "wk", dayOfWeek: ["mon"] }, "Every week on Mon"],
    [{ frequency: 3, period: 1, periodUnit: "wk" }, "3 times per week"],
    [{ when: ["HS"] }, "At bedtime"],
  ])("describes timing %j", (r, expected) => expect(repeat(r)).toBe(expected));

  it("falls back to the timing code", () => {
    expect(getDosageText({ timing: { code: { text: "BID" } } })).toBe("BID");
  });

  it("returns null when there is nothing to show", () => {
    expect(getDosageText({ sequence: 1, asNeededBoolean: false })).toBeNull();
    expect(getDosagesText(undefined)).toBeNull();
  });

  it("lists several instructions in sequence order", () => {
    expect(
      getDosagesText([
        { sequence: 2, text: "5 mg daily" },
        { sequence: 1, text: "10 mg daily" },
      ]),
    ).toBe("10 mg daily; 5 mg daily");
  });
});

describe("Medication.toObj", () => {
  it("adds dosage, reason and requester", () => {
    const row = Medication.toObj({
      resourceType: "MedicationRequest",
      status: "stopped",
      medicationCodeableConcept: { text: "lisinopril 10 MG Oral Tablet" },
      requester: { display: "Dr. Test1 Test2" },
      reasonReference: [{ reference: "urn:uuid:x", display: "Essential hypertension (disorder)" }],
      dosageInstruction: [
        {
          sequence: 1,
          timing: { repeat: { frequency: 1, period: 1.0, periodUnit: "d" } },
          asNeededBoolean: false,
          doseAndRate: [{ type: { coding: [{ code: "ordered" }] }, doseQuantity: { value: 1.0 } }],
        },
      ],
    });
    expect(row).toMatchObject({
      dosage: "Dose: 1, once daily",
      reasonText: "Essential hypertension (disorder)",
      requester: "Dr. Test1 Test2",
    });
  });
});
