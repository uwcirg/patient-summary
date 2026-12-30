/* ---------------------------------------------
 * Attachment helpers for DocumentReference content: choosing which attachment to
 * show, decoding inline data, fetching linked content, and a basic RTF reader.
 * --------------------------------------------- */

// Most readable first. A document often carries the same note in several formats.
const FORMAT_RANK = [
  [/^text\/html/, 0],
  [/^application\/xhtml\+xml/, 0],
  [/^text\/plain/, 1],
  [/^text\/markdown/, 1],
  [/^(text|application)\/rtf/, 2],
  [/^application\/pdf/, 3],
  [/^image\//, 4],
];
const formatRank = (contentType) =>
  FORMAT_RANK.find(([re]) => re.test(String(contentType ?? "").toLowerCase()))?.[1] ?? 9;

export const baseContentType = (contentType) =>
  String(contentType ?? "")
    .split(";")[0]
    .trim()
    .toLowerCase();

// How the content is shown: "html" | "text" | "rtf" | "image" | "pdf" | "file".
export const contentKind = (contentType) => {
  const type = baseContentType(contentType);
  if (type === "text/html" || type === "application/xhtml+xml") return "html";
  if (type === "text/rtf" || type === "application/rtf") return "rtf";
  if (type.startsWith("text/")) return "text";
  if (type.startsWith("image/")) return "image";
  if (type === "application/pdf") return "pdf";
  return "file";
};

// Attachments with something to load (data or url), most readable first.
export const rankAttachments = (attachments = []) =>
  attachments
    .filter((a) => a && (a.data || a.url))
    .map((a, index) => ({ a, index }))
    .sort((x, y) => formatRank(x.a.contentType) - formatRank(y.a.contentType) || x.index - y.index)
    .map(({ a }) => a);

const charsetOf = (contentType) => /charset=([^;]+)/i.exec(String(contentType ?? ""))?.[1]?.trim() || "utf-8";

export const base64ToBytes = (base64) => {
  const binary = atob(String(base64).replace(/\s+/g, ""));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
};

// Bytes to text using the charset in the content type (UTF-8 by default), so
// accented characters survive. Unknown charsets fall back to UTF-8.
export const bytesToText = (bytes, contentType) => {
  try {
    return new TextDecoder(charsetOf(contentType)).decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
};

export const bytesToBase64 = (bytes) => {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(binary);
};

// fhirclient always decodes raw text responses as UTF-8, which garbles other charsets.
// For text, prefer a FHIR Binary resource: its base64 data keeps the original bytes.
const acceptFor = (contentType) => {
  const type = baseContentType(contentType);
  if (type.startsWith("text/")) return `application/fhir+json, ${type};q=0.5, */*;q=0.1`;
  return [type, "application/fhir+json;q=0.5", "*/*;q=0.1"].filter(Boolean).join(", ");
};

/**
 * Fetcher for `attachment.url`, using a SMART on FHIR client (fhirclient).
 * Relative URLs ("Binary/123") are resolved against the FHIR server.
 * `client.request` sends the access token to any absolute URL, so a URL on
 * another host is refused here rather than given the token.
 * Returns async (url, { contentType, signal }) => ({ contentType, bytes }).
 */
export function createAttachmentFetcher(client) {
  const serverUrl = client?.state?.serverUrl;
  if (!serverUrl) return null;
  const base = serverUrl.endsWith("/") ? serverUrl : `${serverUrl}/`;
  const serverOrigin = new URL(base).origin;

  return async (url, { contentType, signal } = {}) => {
    const target = new URL(url, base);
    if (target.origin !== serverOrigin) {
      throw new Error("This document is stored outside the FHIR server, so it can't be opened here.");
    }
    const { body, response } = await client
      .request({ url: target.href, headers: { Accept: acceptFor(contentType) }, signal, includeResponse: true })
      .catch((error) => {
        // fhirclient's message includes the URL and response body; show a short one instead
        if (error?.status) throw new Error(`The document couldn't be loaded (HTTP ${error.status}).`, { cause: error });
        throw error;
      });
    const responseType = response.headers.get("content-type") ?? contentType ?? "";

    // fhirclient parses JSON and text bodies; for anything else the response is still unread.
    if (body === undefined) {
      return { contentType: responseType, bytes: new Uint8Array(await response.arrayBuffer()) };
    }
    if (typeof body === "string") {
      // Already decoded, so the bytes are UTF-8 whatever charset the server named.
      return { contentType: `${baseContentType(responseType)}; charset=utf-8`, bytes: new TextEncoder().encode(body) };
    }
    // Some servers answer with a FHIR Binary resource (JSON) instead of the raw content.
    if (body?.resourceType === "Binary" && body.data) {
      return { contentType: body.contentType ?? contentType, bytes: base64ToBytes(body.data) };
    }
    return { contentType: "application/json", bytes: new TextEncoder().encode(JSON.stringify(body, null, 2)) };
  };
}

/* ---------- RTF ---------- */

// Destinations whose text isn't part of the note (fonts, colours, metadata, pictures).
const SKIP_DESTINATIONS = new Set([
  "fonttbl",
  "colortbl",
  "stylesheet",
  "info",
  "pict",
  "header",
  "footer",
  "headerl",
  "headerr",
  "footerl",
  "footerr",
  "listtable",
  "listoverridetable",
  "rsidtbl",
  "generator",
  "xmlnstbl",
  "themedata",
  "colorschememapping",
  "latentstyles",
  "datastore",
  "object",
  "fldinst",
]);
const cp1252 = new TextDecoder("windows-1252");

/**
 * Plain text from RTF: keeps paragraphs, line breaks, tabs and special characters
 * (\'hh and \uN escapes); drops fonts, colours, pictures and other formatting.
 * Good enough to read a note, not a faithful rendering.
 */
export function rtfToText(rtf) {
  const input = String(rtf ?? "");
  let out = "";
  const stack = [];
  let skipping = false; // inside a destination we ignore
  let ucSkip = 1; // fallback characters to drop after \uN
  let pendingSkip = 0;
  let i = 0;

  const emit = (text) => {
    if (skipping) return;
    if (pendingSkip > 0) {
      const drop = Math.min(pendingSkip, text.length);
      pendingSkip -= drop;
      text = text.slice(drop);
    }
    out += text;
  };

  while (i < input.length) {
    const ch = input[i];
    if (ch === "{") {
      stack.push({ skipping, ucSkip });
      i += 1;
      // {\* ...} marks an optional destination; skip it if we don't know it
      if (input.startsWith("\\*", i)) skipping = true;
      continue;
    }
    if (ch === "}") {
      const state = stack.pop();
      if (state) ({ skipping, ucSkip } = state);
      i += 1;
      continue;
    }
    if (ch === "\\") {
      const next = input[i + 1];
      if (next === "\\" || next === "{" || next === "}") {
        emit(next);
        i += 2;
        continue;
      }
      if (next === "'") {
        const hex = input.slice(i + 2, i + 4);
        emit(cp1252.decode(new Uint8Array([parseInt(hex, 16) || 0])));
        i += 4;
        continue;
      }
      if (next === "~") {
        emit("\u00a0");
        i += 2;
        continue;
      }
      if (next === "-" || next === "_") {
        i += 2;
        continue;
      }
      if (next === "*") {
        skipping = true;
        i += 2;
        continue;
      }
      if (next === "\n" || next === "\r") {
        emit("\n");
        i += 2;
        continue;
      }
      const m = /^([a-zA-Z]+)(-?\d+)? ?/.exec(input.slice(i + 1));
      if (!m) {
        i += 1;
        continue;
      }
      const [whole, word, arg] = m;
      i += 1 + whole.length;
      if (SKIP_DESTINATIONS.has(word)) {
        skipping = true;
        continue;
      }
      switch (word) {
        case "par":
        case "line":
        case "sect":
        case "page":
          emit("\n");
          break;
        case "tab":
          emit("\t");
          break;
        case "cell":
          emit("\t");
          break;
        case "row":
          emit("\n");
          break;
        case "emdash":
          emit("—");
          break;
        case "endash":
          emit("–");
          break;
        case "bullet":
          emit("•");
          break;
        case "lquote":
          emit("‘");
          break;
        case "rquote":
          emit("’");
          break;
        case "ldblquote":
          emit("“");
          break;
        case "rdblquote":
          emit("”");
          break;
        case "uc":
          ucSkip = Number(arg ?? 1);
          break;
        case "u": {
          let code = Number(arg ?? 0);
          if (code < 0) code += 65536;
          emit(String.fromCharCode(code));
          pendingSkip = ucSkip;
          break;
        }
        default:
          break; // other formatting words are ignored
      }
      continue;
    }
    if (ch === "\r" || ch === "\n") {
      i += 1;
      continue;
    } // raw line breaks aren't text in RTF
    emit(ch);
    i += 1;
  }
  return out
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
