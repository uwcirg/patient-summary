import { getCorrectedISODate, normalizeStr, toMaybeDate } from "@util";
import { conceptText } from "@/util/fhirUtil";
import { CVX_VACCINE_GROUPS, VACCINE_GROUP_LABELS } from "@/consts/cvxVaccineGroups";

const CVX_SYSTEM = "http://hl7.org/fhir/sid/cvx";

// Fallback grouping by vaccine name, for records without a mapped CVX code
// (other code systems, text only, or CVX codes newer than the CDC table copy).
// Checked in order; first match wins.
const NAME_GROUPS = [
  [/covid|sars-?cov-?2/, "COVID-19"],
  [/\brsv\b|respiratory syncytial/, "RSV"],
  [/tdap/, "TDAP"],
  [/\btd\b|tetanus.*diphtheria|diphtheria.*tetanus/, "Td"],
  [/dtap|\bdtp\b/, "DTAP"],
  [/influenza|\bflu\b/, "FLU"],
  [/hep(atitis)?\s*a\b/, "HepA"],
  [/hep(atitis)?\s*b\b/, "HepB"],
  [/zoster|shingles/, "ZOSTER"],
  [/varicella|chickenpox/, "VARICELLA"],
  [/\bmmr\b|measles/, "MMR"],
  [/\bhpv\b|papilloma/, "HPV"],
  [/pneumococcal.*polysaccharide|ppsv/, "PneumoPPV"],
  [/pneumococcal|\bpcv/, "PneumoPCV"],
  [/meningococcal b|menb/, "MeningB"],
  [/meningococcal|menacwy|mcv4/, "MENING"],
  [/polio|\bipv\b/, "POLIO"],
  [/\bhib\b|haemophilus/, "HIB"],
];

const unique = (list) => [...new Set(list.filter(Boolean))];
const toDay = (raw) => (raw ? (getCorrectedISODate(raw) ?? null) : null);
const qtyText = (q) => {
  if (q?.value == null) return null;
  const unit = q.unit ?? q.code;
  return unit ? `${q.value} ${unit}` : String(q.value);
};

const getCvx = (vaccineCode) => {
  const coding = (vaccineCode?.coding ?? []).find((c) => c?.system === CVX_SYSTEM && c?.code);
  if (!coding) return null;
  const code = String(coding.code).trim();
  return /^\d+$/.test(code) ? String(Number(code)) : code; // "03" -> "3", matching the table keys
};

// Vaccine groups for a dose: CDC groups by CVX, else by name, else the name itself.
const getGroups = (cvx, name) => {
  const fromCvx = cvx ? CVX_VACCINE_GROUPS[cvx] : null;
  if (fromCvx?.length) return fromCvx.map((key) => ({ key, label: VACCINE_GROUP_LABELS[key] ?? key }));
  const text = normalizeStr(name);
  const fromName = NAME_GROUPS.find(([re]) => re.test(text))?.[1];
  if (fromName) return [{ key: fromName, label: VACCINE_GROUP_LABELS[fromName] ?? fromName }];
  const label = name ?? "Unnamed vaccine";
  return [{ key: `name:${text || "unnamed"}`, label }];
};

// When the dose was given, for display, plus a time to sort by. occurrenceString
// ("Summer 2019") is shown as given and sorted by its year when it has one.
const getOccurrence = (I) => {
  if (I.occurrenceDateTime) {
    const day = toDay(I.occurrenceDateTime);
    return { dateText: day, sortTime: toMaybeDate(I.occurrenceDateTime)?.getTime() ?? null };
  }
  if (I.occurrenceString) {
    const year = String(I.occurrenceString).match(/\b(19|20)\d{2}\b/)?.[0];
    return {
      dateText: I.occurrenceString,
      sortTime: year ? new Date(`${year}-01-01T00:00:00`).getTime() : null,
    };
  }
  return { dateText: null, sortTime: null };
};

// "Dose 2 of 2", "Dose 1", "Booster", from protocolApplied (first entry).
const getDoseLabel = (protocol) => {
  if (!protocol) return null;
  const n = protocol.doseNumberPositiveInt ?? protocol.doseNumberString ?? null;
  const of = protocol.seriesDosesPositiveInt ?? protocol.seriesDosesString ?? null;
  if (n == null) return null;
  const isNumber = typeof n === "number" || /^\d+$/.test(String(n));
  if (!isNumber) return String(n); // e.g. "Booster"
  return of != null ? `Dose ${n} of ${of}` : `Dose ${n}`;
};

class Immunization {
  /**
   * Converts one FHIR R4 Immunization into a dose row.
   * Returns null for records whose status is entered-in-error.
   */
  static toObj(I) {
    if (!I) return null;
    const status = I.status ? String(I.status).toLowerCase() : null;
    if (status === "entered-in-error") return null;

    const name = conceptText(I.vaccineCode);
    const cvx = getCvx(I.vaccineCode);
    const protocol = Array.isArray(I.protocolApplied) ? I.protocolApplied[0] : null;
    const isNotDone = status === "not-done";
    const isSubpotent = I.isSubpotent === true;

    return {
      id: I.id ?? null,
      name,
      cvx,
      groups: getGroups(cvx, name),
      status,
      isNotDone,
      statusReason: conceptText(I.statusReason),
      ...getOccurrence(I),
      recorded: toDay(I.recorded),
      // Counts toward "doses given": completed and not subpotent.
      countsAsDose: status === "completed" && !isSubpotent,
      // primarySource false = recorded from another source (registry, patient, ...).
      isReported: I.primarySource === false,
      reportOrigin: conceptText(I.reportOrigin),
      isSubpotent,
      subpotentReasons: unique((I.subpotentReason ?? []).map((c) => conceptText(c))),
      doseLabel: getDoseLabel(protocol),
      series: protocol?.series ?? null,
      seriesAuthority: protocol?.authority?.display ?? null,
      targetDiseases: unique((I.protocolApplied ?? []).flatMap((p) => (p?.targetDisease ?? []).map((c) => conceptText(c)))),
      manufacturer: I.manufacturer?.display ?? I.manufacturer?.identifier?.value ?? null,
      lotNumber: I.lotNumber ?? null,
      expirationDate: toDay(I.expirationDate),
      site: conceptText(I.site),
      route: conceptText(I.route),
      doseQuantity: qtyText(I.doseQuantity),
      performers: unique(
        (I.performer ?? []).map((p) => {
          const who = p?.actor?.display ?? null;
          const role = conceptText(p?.function);
          return who ? (role ? `${who} (${role})` : who) : null;
        }),
      ),
      location: I.location?.display ?? null,
      reasons: unique([
        ...(I.reasonCode ?? []).map((c) => conceptText(c)),
        ...(I.reasonReference ?? []).map((r) => r?.display),
      ]),
      reactions: (I.reaction ?? [])
        .map((r) =>
          [r?.detail?.display ?? "Reaction", toDay(r?.date), r?.reported ? "patient reported" : null]
            .filter(Boolean)
            .join(", "),
        )
        .filter(Boolean),
      education: unique(
        (I.education ?? []).map((e) =>
          [e?.documentType, e?.reference, e?.publicationDate ? `published ${toDay(e.publicationDate)}` : null]
            .filter(Boolean)
            .join(", "),
        ),
      ),
      programEligibility: unique((I.programEligibility ?? []).map((c) => conceptText(c))).join(", ") || null,
      fundingSource: conceptText(I.fundingSource),
      note: unique((I.note ?? []).map((n) => n?.text)).join(" ") || null,
    };
  }

  /**
   * Dose rows, newest first (undated last). Accepts raw resources, bundle entries
   * ({ resource }) or rows that were already converted; an `{ error }` object is
   * passed through. Cached per input array.
   */
  static build(data) {
    if (!data) return [];
    if (!Array.isArray(data)) return data?.error ? data : [];
    if (buildCache.has(data)) return buildCache.get(data);

    const rows = [];
    for (const item of data) {
      if (!item) continue;
      const resource = item.resource ?? item;
      if (resource.resourceType === "Immunization") {
        const row = Immunization.toObj(resource);
        if (row) rows.push(row);
      } else if (!resource.resourceType) {
        rows.push(item); // already a row
      }
    }
    rows.sort((a, b) => {
      if (a.sortTime == null || b.sortTime == null) return (a.sortTime == null) - (b.sortTime == null);
      return b.sortTime - a.sortTime;
    });

    buildCache.set(data, rows);
    return rows;
  }

  /**
   * One row per vaccine group, alphabetical. A combination dose appears in each of
   * its groups. Each group row has:
   *   label, products   – group name and the product names given
   *   lastDoseText/Time – latest dose that counts (completed, not subpotent)
   *   doseCount         – number of doses that count
   *   notGiven          – the newest record when it is "not done" (e.g. declined)
   *   hasSubpotent, hasReported, hasReaction – any dose in the group
   *   doses             – every record in the group, newest first (detail panel)
   */
  static group(rows) {
    const list = Array.isArray(rows) ? rows : [];
    if (groupCache.has(list)) return groupCache.get(list);

    const byKey = new Map();
    for (const dose of list) {
      for (const g of dose.groups ?? []) {
        if (!byKey.has(g.key)) byKey.set(g.key, { key: g.key, label: g.label, doses: [] });
        byKey.get(g.key).doses.push(dose);
      }
    }

    const groups = [...byKey.values()]
      .map(({ key, label, doses }) => {
        const counted = doses.filter((d) => d.countsAsDose);
        const last = counted[0] ?? null; // doses are newest first
        const newest = doses[0];
        return {
          id: key,
          label,
          products: unique(doses.map((d) => d.name)),
          lastDoseText: last?.dateText ?? null,
          lastDoseTime: last?.sortTime ?? null,
          doseCount: counted.length,
          notGiven: newest?.isNotDone
            ? { reason: newest.statusReason, dateText: newest.dateText ?? newest.recorded ?? null }
            : null,
          hasSubpotent: doses.some((d) => d.isSubpotent),
          hasReported: doses.some((d) => d.isReported),
          hasReaction: doses.some((d) => d.reactions?.length),
          doses,
        };
      })
      .sort((a, b) => a.label.localeCompare(b.label));

    groupCache.set(list, groups);
    return groups;
  }
}

// Plain-text versions for the print table (no JSX, so the sections config can
// import them without pulling MUI into the main bundle).
export const vaccinePrintText = (group) =>
  [
    group.label,
    group.notGiven ? `not given${group.notGiven.reason ? `: ${group.notGiven.reason}` : ""}` : null,
    group.hasSubpotent ? "includes a subpotent dose" : null,
    group.hasReaction ? "reaction recorded" : null,
  ]
    .filter(Boolean)
    .join(" · ");

export const immunizationPrintDetail = (group) =>
  (group.doses ?? [])
    .map((d) =>
      [
        d.dateText ?? "Date unknown",
        d.name,
        d.doseLabel,
        d.isNotDone ? `not given${d.statusReason ? `: ${d.statusReason}` : ""}` : null,
        d.isSubpotent ? "subpotent" : null,
        d.isReported ? `reported${d.reportOrigin ? ` (${d.reportOrigin})` : ""}` : null,
        d.lotNumber ? `lot ${d.lotNumber}` : null,
      ]
        .filter(Boolean)
        .join(", "),
    )
    .join("; ");

const buildCache = new WeakMap();
const groupCache = new WeakMap();

export default Immunization;
