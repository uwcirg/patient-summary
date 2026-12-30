import { conceptText } from "@/util/fhirUtil";

/* ---------------------------------------------
 * Readable text for FHIR Dosage (MedicationRequest.dosageInstruction,
 * MedicationStatement.dosage). The prescriber's own text is used when there is
 * one; otherwise the text is put together from the structured fields.
 * Nothing is inferred: a dose recorded without a unit is shown without one.
 * --------------------------------------------- */

const UNITS = { s: "second", min: "minute", h: "hour", d: "day", wk: "week", mo: "month", a: "year" };

const WHEN = {
  MORN: "in the morning",
  "MORN.early": "in the early morning",
  "MORN.late": "in the late morning",
  NOON: "at noon",
  AFT: "in the afternoon",
  "AFT.early": "in the early afternoon",
  "AFT.late": "in the late afternoon",
  EVE: "in the evening",
  "EVE.early": "in the early evening",
  "EVE.late": "in the late evening",
  NIGHT: "at night",
  PHS: "after sleep",
  HS: "at bedtime",
  WAKE: "upon waking",
  C: "with meals",
  CM: "with breakfast",
  CD: "with lunch",
  CV: "with dinner",
  AC: "before meals",
  ACM: "before breakfast",
  ACD: "before lunch",
  ACV: "before dinner",
  PC: "after meals",
  PCM: "after breakfast",
  PCD: "after lunch",
  PCV: "after dinner",
};

const joinParts = (parts, separator) => parts.filter(Boolean).join(separator) || null;
// SNOMED names can carry a tag that means nothing to a reader.
const clean = (text) => (text ? String(text).replace(/\s*\(qualifier value\)/gi, "").trim() || null : null);
const cleanConcept = (concept) => clean(conceptText(concept));
const span = (low, high) => (high != null && high !== low ? `${low}-${high}` : `${low}`);
const plural = (count, word) => (Number(count) === 1 ? word : `${word}s`);

// UCUM annotations such as "{tablet}" lose their braces; "1" means "no unit".
const unitText = (q) => {
  const unit = String(q?.unit ?? q?.code ?? "").replace(/[{}]/g, "").trim();
  return unit === "1" ? "" : unit;
};
const quantityText = (q) => (q?.value != null ? joinParts([`${q.comparator ?? ""}${q.value}`, unitText(q)], " ") : null);
const rangeText = (range) => {
  const { low, high } = range ?? {};
  if (low?.value != null && high?.value != null) {
    const lowUnit = unitText(low);
    return !lowUnit || lowUnit === unitText(high)
      ? `${low.value}-${quantityText(high)}`
      : `${quantityText(low)} - ${quantityText(high)}`;
  }
  if (low?.value != null) return `at least ${quantityText(low)}`;
  if (high?.value != null) return `up to ${quantityText(high)}`;
  return null;
};
const ratioText = (ratio) => {
  const top = quantityText(ratio?.numerator);
  const bottom = ratio?.denominator;
  if (!top || bottom?.value == null) return top;
  const unit = UNITS[bottom.code] ?? UNITS[bottom.unit] ?? unitText(bottom);
  if (Number(bottom.value) === 1 && unit) return `${top} per ${unit}`;
  return `${top} per ${bottom.value}${unit ? ` ${UNITS[bottom.code] || UNITS[bottom.unit] ? plural(bottom.value, unit) : unit}` : ""}`;
};

const doseText = (dosage) => {
  const list = dosage.doseAndRate ?? [];
  // "ordered" and "calculated" amounts can both be listed; the ordered one is the instruction.
  const entry = list.find((d) => d?.type?.coding?.some((c) => c?.code === "ordered")) ?? list[0];
  if (!entry) return null;
  const dose = quantityText(entry.doseQuantity) ?? rangeText(entry.doseRange);
  const hasUnit = unitText(entry.doseQuantity) || unitText(entry.doseRange?.high) || unitText(entry.doseRange?.low);
  const rate = quantityText(entry.rateQuantity) ?? rangeText(entry.rateRange) ?? ratioText(entry.rateRatio);
  return joinParts([dose && !hasUnit ? `Dose: ${dose}` : dose, rate && `at ${rate}`], " ");
};

const frequencyText = ({ frequency, frequencyMax, period, periodMax, periodUnit }) => {
  const unit = UNITS[periodUnit];
  if (period == null || !unit) {
    return frequency != null ? `${span(frequency, frequencyMax)} ${plural(frequencyMax ?? frequency, "time")}` : null;
  }
  const count = frequency ?? 1; // FHIR default
  const isOnce = count === 1 && (frequencyMax ?? 1) === 1;
  const times = `${span(count, frequencyMax)} times`;
  if (period === 1 && (periodMax ?? 1) === 1) {
    if (unit === "day") {
      if (isOnce) return "once daily";
      return count === 2 && (frequencyMax ?? 2) === 2 ? "twice daily" : `${times} daily`;
    }
    return isOnce ? `every ${unit}` : `${times} per ${unit}`;
  }
  const every = `every ${span(period, periodMax)} ${plural(periodMax ?? period, unit)}`;
  return isOnce ? every : `${times} ${every}`;
};

const timingText = (timing) => {
  const repeat = timing?.repeat ?? {};
  const days = (repeat.dayOfWeek ?? []).map((d) => d.charAt(0).toUpperCase() + d.slice(1));
  const times = (repeat.timeOfDay ?? []).map((t) => String(t).slice(0, 5));
  const schedule = joinParts(
    [
      frequencyText(repeat),
      joinParts([repeat.offset && `${repeat.offset} minutes`, (repeat.when ?? []).map((w) => WHEN[w] ?? w).join(" and ")], " "),
      days.length > 0 && `on ${days.join(", ")}`,
      times.length > 0 && `at ${times.join(", ")}`,
    ],
    " ",
  );
  const bounds = repeat.boundsDuration;
  const boundsUnit = UNITS[bounds?.code] ?? UNITS[bounds?.unit];
  return joinParts(
    [
      schedule ?? cleanConcept(timing?.code), // e.g. "BID"
      bounds?.value != null && `for ${boundsUnit ? `${bounds.value} ${plural(bounds.value, boundsUnit)}` : quantityText(bounds)}`,
      repeat.count != null && `${span(repeat.count, repeat.countMax)} ${plural(repeat.countMax ?? repeat.count, "time")} in total`,
    ],
    ", ",
  );
};

const asNeededText = (dosage) => {
  // R4: asNeededCodeableConcept; R5: asNeededFor
  const reasons = [dosage.asNeededCodeableConcept, ...(dosage.asNeededFor ?? [])].map(cleanConcept).filter(Boolean);
  if (reasons.length) return `as needed for ${reasons.join(", ")}`;
  return dosage.asNeededBoolean || dosage.asNeeded ? "as needed" : null;
};

/** Text for one Dosage, or null when it has nothing to show. */
export const getDosageText = (dosage) => {
  if (!dosage) return null;
  const text = clean(dosage.text);
  if (text) return text;
  const maxDose = [dosage.maxDosePerPeriod ?? []].flat().map(ratioText).filter(Boolean); // one in R4, a list in R5
  const built = joinParts(
    [
      doseText(dosage),
      cleanConcept(dosage.route),
      cleanConcept(dosage.site),
      timingText(dosage.timing),
      asNeededText(dosage),
      maxDose.length > 0 && `max ${maxDose.join(", ")}`,
      ...(dosage.additionalInstruction ?? []).map(cleanConcept),
      clean(dosage.patientInstruction),
    ],
    ", ",
  );
  return built ? built.charAt(0).toUpperCase() + built.slice(1) : null;
};

/** Text for a list of Dosages (e.g. the steps of a taper), in `sequence` order. */
export const getDosagesText = (dosages) =>
  joinParts(
    [...(Array.isArray(dosages) ? dosages : [])]
      .sort((a, b) => (a?.sequence ?? 0) - (b?.sequence ?? 0))
      .map(getDosageText),
    "; ",
  );
