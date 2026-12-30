import { coalesce, getCorrectedISODate, toMaybeDate } from "@util";
import { SUMMARY_ITEM_COUNT } from "@/consts";
import { conceptText } from "@/util/fhirUtil";
import { contentKind, rankAttachments } from "@/util/resources/documentReferenceAttachments";

const unique = (list) => [...new Set(list.filter(Boolean))];
const toDay = (raw) => (raw ? (getCorrectedISODate(raw) ?? null) : null);

// docStatus values worth flagging; "final" is the normal case and gets no chip.
const DOC_STATUS_LABELS = { preliminary: "Preliminary", amended: "Amended", "entered-in-error": "Entered in error" };

// Display name of a type: its text, else the first coding's display. conceptText
// would do the same, but types often carry several codings; the first is shown and
// the rest kept in `typeAlternatives`.
const typeNames = (type) => {
  const first = type?.text ?? type?.coding?.find((c) => c?.display)?.display ?? conceptText(type);
  const all = unique([type?.text, ...(type?.coding ?? []).map((c) => c?.display)]);
  return { typeText: first ?? null, typeAlternatives: all.filter((t) => t !== first) };
};

class DocumentReference {
  /**
   * Converts one FHIR R4 DocumentReference into a row. The content itself isn't
   * decoded here: the attachments are kept (best format first) and loaded when the
   * row is opened. Returns null for records whose status is entered-in-error.
   */
  static toObj(D) {
    if (!D) return null;
    const status = D.status ? String(D.status).toLowerCase() : null;
    if (status === "entered-in-error") return null;

    const allAttachments = (D.content ?? []).map((c) => c?.attachment).filter(Boolean);
    const attachments = rankAttachments(allAttachments);
    const primary = attachments[0] ?? null;
    // Title from the attachment that will be shown, else any attachment (even one with nothing to load).
    const attachmentTitle = primary?.title ?? allAttachments.find((a) => a.title)?.title ?? null;
    const { typeText, typeAlternatives } = typeNames(D.type);
    const dateRaw = coalesce(D.date, D.context?.period?.start, primary?.creation);
    const docStatus = D.docStatus ? String(D.docStatus).toLowerCase() : null;
    const periodStart = toDay(D.context?.period?.start);
    const periodEnd = toDay(D.context?.period?.end);

    return {
      id: D.id ?? null,
      // What a clinician would call it: the attachment title, the description, or the type.
      title: attachmentTitle ?? D.description ?? typeText ?? "Untitled document",
      typeText,
      typeAlternatives,
      category: unique((D.category ?? []).map((c) => conceptText(c))).join(", ") || null,
      status, // current | superseded
      isSuperseded: status === "superseded",
      docStatus, // preliminary | final | amended
      docStatusLabel: DOC_STATUS_LABELS[docStatus] ?? null,
      description: D.description ?? null,
      dateText: toDay(dateRaw),
      date: toMaybeDate(dateRaw) ?? dateRaw ?? null,
      sortTime: toMaybeDate(dateRaw)?.getTime() ?? null,
      authors: unique((D.author ?? []).map((a) => a?.display)),
      authorText: unique((D.author ?? []).map((a) => a?.display)).join(", ") || null,
      authenticator: D.authenticator?.display ?? null,
      custodian: D.custodian?.display ?? null,
      period: periodStart ? (periodEnd && periodEnd !== periodStart ? `${periodStart} – ${periodEnd}` : periodStart) : null,
      facilityType: conceptText(D.context?.facilityType),
      practiceSetting: conceptText(D.context?.practiceSetting),
      events: unique((D.context?.event ?? []).map((c) => conceptText(c))),
      relatesTo: unique(
        (D.relatesTo ?? []).map((r) => (r?.code ? `${r.code} ${r?.target?.display ?? r?.target?.reference ?? ""}`.trim() : null)),
      ),
      securityLabels: unique((D.securityLabel ?? []).map((c) => conceptText(c))),
      // Attachments with data or a url, most readable first (HTML, text, RTF, PDF, image).
      attachments: attachments.map((a) => ({
        contentType: a.contentType ?? null,
        kind: contentKind(a.contentType),
        data: a.data ?? null,
        url: a.url ?? null,
        title: a.title ?? null,
        size: a.size ?? null,
        language: a.language ?? null,
        creation: toDay(a.creation),
      })),
      hasContent: attachments.length > 0,
    };
  }

  /**
   * Document rows, newest first (undated last). Accepts raw resources, bundle
   * entries ({ resource }) or rows that were already converted; an `{ error }`
   * object is passed through. Cached per input array.
   */
  static build(data) {
    if (!data) return [];
    if (!Array.isArray(data)) return data?.error ? data : [];
    if (buildCache.has(data)) return buildCache.get(data);

    const rows = [];
    for (const item of data) {
      if (!item) continue;
      const resource = item.resource ?? item;
      if (resource.resourceType === "DocumentReference") {
        const row = DocumentReference.toObj(resource);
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

  /** current documents, and earlier (superseded) versions, each newest first. */
  static group(rows) {
    const list = Array.isArray(rows) ? rows : [];
    if (groupCache.has(list)) return groupCache.get(list);
    const groups = { current: list.filter((r) => !r.isSuperseded), superseded: list.filter((r) => r.isSuperseded) };
    groupCache.set(list, groups);
    return groups;
  }

  /**
   * What the compact Summary list shows: the newest `count` current documents.
   *   more       – current documents left out
   *   superseded – earlier versions, which are only counted
   */
  static forSummary(rows, count = SUMMARY_ITEM_COUNT) {
    const { current, superseded } = DocumentReference.group(rows);
    const shown = current.slice(0, count);
    return { shown, more: current.length - shown.length, superseded: superseded.length };
  }
}

// Plain-text version of the Document cell, for the print table. The note text
// itself isn't printed: it's only loaded when a row is opened.
export const documentPrintText = (row) =>
  [row.title, row.typeText !== row.title ? row.typeText : null, row.docStatusLabel?.toLowerCase(), row.isSuperseded ? "superseded" : null]
    .filter(Boolean)
    .join(" · ");

const buildCache = new WeakMap();
const groupCache = new WeakMap();

export default DocumentReference;
