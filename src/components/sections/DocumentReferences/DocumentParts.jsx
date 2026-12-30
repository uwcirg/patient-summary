import * as React from "react";
import PropTypes from "prop-types";
import DOMPurify from "dompurify";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
import Stack from "@mui/material/Stack";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Typography from "@mui/material/Typography";
import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import {
  base64ToBytes,
  baseContentType,
  bytesToBase64,
  bytesToText,
  rtfToText,
} from "@/util/resources/documentReferenceAttachments";
import { isSameOrigin } from "@/util";

/* ---------------------------------------------
 * Building blocks for the Documents table: the document cell, and the panel under
 * an opened row that loads and shows the document (inline data or a linked url).
 * --------------------------------------------- */

// Loads `attachment.url` content: async (url, { contentType, signal }) => ({ contentType, bytes }).
// The Documents section provides it (see createAttachmentFetcher).
export const AttachmentFetcherContext = React.createContext(null);

const FORMAT_LABELS = { html: "Formatted (HTML)", text: "Text", rtf: "RTF", pdf: "PDF", image: "Image", file: "File" };

// Tags that could embed other pages or submit data are removed; scripts and event
// handlers are always removed by DOMPurify. The document's own <style> blocks and
// stylesheet links to the app's own address are kept: IsolatedHtml keeps them from reaching the app. Buttons are kept
// for their look (snapshots of this app use them as headers); without scripts or forms they do nothing.
const SANITIZE_OPTIONS = {
  WHOLE_DOCUMENT: true, // keeps <head> styles and the attributes of <body>
  ADD_TAGS: ["link"], // sanitizeHtml leaves only stylesheet links
  FORBID_TAGS: ["meta", "base", "form", "input", "textarea", "select", "iframe", "object", "embed"],
};

export function DocumentFlags({ row }) {
  return (
    <>
      {row.docStatusLabel && (
        <Chip
          label={row.docStatusLabel}
          size="small"
          variant="outlined"
          color={row.docStatus === "preliminary" ? "warning" : "info"}
        />
      )}
      {row.isSuperseded && <Chip label="Superseded" size="small" variant="outlined" />}
      {!row.hasContent && <Chip label="No content" size="small" variant="outlined" />}
    </>
  );
}
DocumentFlags.propTypes = { row: PropTypes.object.isRequired };

// Title, flags, and the type / category underneath.
export function DocumentCell({ row }) {
  const sub = unique([row.typeText !== row.title ? row.typeText : null, row.category]).join(" · ");
  return (
    <Box>
      <Box sx={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 0.5 }}>
        <Typography variant="body2" sx={{ fontWeight: 500 }}>
          {row.title}
        </Typography>
        <DocumentFlags row={row} />
      </Box>
      {sub && (
        <Typography variant="caption" color="text.secondary" component="div">
          {sub}
        </Typography>
      )}
    </Box>
  );
}
DocumentCell.propTypes = { row: PropTypes.object.isRequired };

function unique(list) {
  return [...new Set(list.filter(Boolean))];
}

// Defaults only: `:where` has no specificity, so any rule of the document wins.
const ISOLATED_HTML_CSS = `
  :where(table:not([cellspacing])) { border-collapse: collapse; }
  :where(table:not([cellpadding])) :where(td, th) { padding: 4px; }
`;

const CSS_IMPORT = /@import\s+(?:url\([^)]*\)|"[^"]*"|'[^']*')[^;]*;?/gi;

// Sanitizes a document's HTML, keeping its <style> blocks and stylesheet links.
const sanitizeHtml = (raw) => {
  const doc = new DOMParser().parseFromString(raw, "text/html");
  doc.querySelectorAll("style").forEach((style) => {
    style.textContent = style.textContent
      // Old-style comment wrappers, common in Word exports.
      .replace(/<!--|-->/g, "")
      // DOMPurify drops a whole block if anything in it looks like a tag, e.g. MUI's
      // `syntax: "<length-percentage>"`. The CSS escape means the same.
      .replace(/<(?=[/\w!])/g, "\\3c ")
      .replace(CSS_IMPORT, "")
      // :root never matches inside a shadow root.
      .replace(/:root\b/g, "html");
  });
  doc.querySelectorAll("link").forEach((link) => {
    // Only stylesheets from the app's own address, so opening a document contacts no other server for them.
    const isOwnStylesheet = link.rel.trim().toLowerCase() === "stylesheet" && isSameOrigin(link.href);
    if (!isOwnStylesheet) link.remove();
    // Made absolute here because the document's <base> is removed.
    else link.setAttribute("href", link.href);
  });
  return DOMPurify.sanitize(doc.documentElement.outerHTML, SANITIZE_OPTIONS);
};

// Shows a document's HTML with its own styles, in a shadow root so that its styles, classes
// and ids can't meet the app's (in either direction). The outer box is out of the document's
// reach, and its `contain` keeps in content positioned with e.g. position: fixed.
// `html` must already be sanitized (see sanitizeHtml).
function IsolatedHtml({ html }) {
  const boxRef = React.useRef(null);
  const hostRef = React.useRef(null);

  React.useLayoutEffect(() => {
    const box = boxRef.current;
    const host = hostRef.current;
    const root = host.shadowRoot ?? host.attachShadow({ mode: "open" });
    const defaults = document.createElement("style");
    defaults.textContent = ISOLATED_HTML_CSS;
    // Added as real <html> and <body> elements, so rules like `body { … }` still match.
    const content = new DOMParser().parseFromString(html ?? "", "text/html").documentElement;
    root.replaceChildren(defaults, document.adoptNode(content));
    // Absolutely positioned content adds no height of its own; make room for it.
    const fitHeight = () => {
      box.style.minHeight = "";
      if (box.scrollHeight > box.clientHeight) box.style.minHeight = `${box.scrollHeight}px`;
    };
    fitHeight();
    // Linked stylesheets arrive later and can change the layout.
    root.querySelectorAll("link").forEach((link) => link.addEventListener("load", fitHeight));
  }, [html]);

  return (
    <Box ref={boxRef} sx={{ contain: "layout paint", overflow: "auto" }}>
      <div ref={hostRef} className="document-html" />
    </Box>
  );
}
IsolatedHtml.propTypes = { html: PropTypes.string };

// Renders decoded content by kind.
function ContentBody({ kind, text, html, imageSrc, title }) {
  if (kind === "html") return <IsolatedHtml html={html} />;
  if (kind === "image")
    return <Box component="img" src={imageSrc} alt={title ?? "Document image"} sx={{ maxWidth: "100%" }} />;
  return (
    <>
      {kind === "rtf" && (
        <Typography variant="caption" color="text.secondary" component="div" sx={{ mb: 0.5 }}>
          Shown as plain text (converted from RTF; formatting is not shown).
        </Typography>
      )}
      <Box
        component="pre"
        sx={{ whiteSpace: "pre-wrap", wordBreak: "break-word", fontFamily: "inherit", fontSize: "0.875rem", m: 0 }}
      >
        {text}
      </Box>
    </>
  );
}
ContentBody.propTypes = {
  kind: PropTypes.string.isRequired,
  text: PropTypes.string,
  html: PropTypes.string,
  imageSrc: PropTypes.string,
  title: PropTypes.string,
};

// Turns bytes into what ContentBody needs.
const decode = (kind, bytes, contentType) => {
  if (kind === "image") return { imageSrc: `data:${baseContentType(contentType)};base64,${bytesToBase64(bytes)}` };
  const raw = bytesToText(bytes, contentType);
  if (kind === "html") return { html: sanitizeHtml(raw) };
  if (kind === "rtf") return { text: rtfToText(raw) };
  return { text: raw };
};

// Content shown inside the panel (text, HTML, RTF, image). PDFs and other files are
// opened on request instead, so nothing is downloaded until asked for.
const SHOWN_INLINE = new Set(["text", "html", "rtf", "image"]);

function AttachmentView({ attachment }) {
  const fetcher = React.useContext(AttachmentFetcherContext);
  const { kind, contentType, data, url, title } = attachment;
  const inline = SHOWN_INLINE.has(kind);

  // Inline data: decoded during render (cheap, no request).
  const decodedInline = React.useMemo(() => {
    if (!inline || !data) return null;
    try {
      return decode(kind, base64ToBytes(data), contentType);
    } catch {
      return { error: "The document's content couldn't be read." };
    }
  }, [inline, data, kind, contentType]);

  // Linked content: fetched when the panel opens. State is keyed by url, so a
  // result for another attachment is never shown while this one loads.
  const [fetched, setFetched] = React.useState({ url: null });
  const needsFetch = inline && !data && !!url && !!fetcher;
  React.useEffect(() => {
    if (!needsFetch) return undefined;
    const controller = new AbortController();
    fetcher(url, { contentType, signal: controller.signal })
      .then((result) => setFetched({ url, ...decode(kind, result.bytes, result.contentType || contentType) }))
      .catch((error) => {
        if (!controller.signal.aborted)
          setFetched({ url, error: error?.message ?? "The document couldn't be loaded." });
      });
    return () => controller.abort();
  }, [needsFetch, fetcher, url, contentType, kind]);

  const [opening, setOpening] = React.useState(false);
  const [openError, setOpenError] = React.useState(null);

  // PDFs / files: open in a new tab. The tab is opened during the click (so popup
  // blockers allow it) and pointed at the content once loaded; if the browser
  // blocks it, the file is downloaded instead.
  const handleOpen = async () => {
    setOpenError(null);
    const tab = window.open("", "_blank");
    setOpening(true);
    try {
      const bytes = data ? base64ToBytes(data) : (await fetcher(url, { contentType })).bytes;
      const objectUrl = URL.createObjectURL(
        new Blob([bytes], { type: baseContentType(contentType) || "application/octet-stream" }),
      );
      if (tab) {
        tab.location.href = objectUrl;
      } else {
        const link = document.createElement("a");
        link.href = objectUrl;
        link.download = title ?? "document";
        link.click();
      }
      setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
    } catch (error) {
      tab?.close();
      setOpenError(error?.message ?? "The document couldn't be opened.");
    } finally {
      setOpening(false);
    }
  };

  if (!data && url && !fetcher)
    return <Alert severity="info">This document is linked, but the app has no FHIR connection here to load it.</Alert>;

  if (!inline)
    return (
      <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
        <Button
          size="small"
          variant="outlined"
          startIcon={opening ? <CircularProgress size={14} /> : <OpenInNewIcon />}
          onClick={handleOpen}
          disabled={opening}
        >
          Open {FORMAT_LABELS[kind] === "File" ? "document" : FORMAT_LABELS[kind]}
        </Button>
        {openError && (
          <Alert severity="error" sx={{ py: 0 }}>
            {openError}
          </Alert>
        )}
      </Stack>
    );

  const content = data ? decodedInline : fetched.url === url ? fetched : null;
  if (!content)
    return (
      <Stack direction="row" spacing={1} sx={{ alignItems: "center", color: "text.secondary" }}>
        <CircularProgress size={16} />
        <Typography variant="body2">Loading document…</Typography>
      </Stack>
    );
  if (content.error) return <Alert severity="error">{content.error}</Alert>;
  return <ContentBody kind={kind} title={title} {...content} />;
}
AttachmentView.propTypes = { attachment: PropTypes.object.isRequired };

const getMetadata = (row) =>
  [
    ["Author", row.authorText],
    ["Signed by", row.authenticator],
    ["Organization", row.custodian],
    ["Visit", row.period],
    ["Setting", [row.facilityType, row.practiceSetting].filter(Boolean).join(", ")],
    ["Also coded as", row.typeAlternatives?.join("; ")],
    ["Description", row.description !== row.title ? row.description : null],
    ["Related", row.relatesTo?.join("; ")],
  ].filter(([, value]) => value);

// Panel under an opened document row: details, a format switch when the same
// document comes in several formats, and the document itself.
export function DocumentContent({ row }) {
  const attachments = row.attachments ?? [];
  const [selected, setSelected] = React.useState(0);
  const attachment = attachments[Math.min(selected, attachments.length - 1)];
  const metadata = getMetadata(row);

  return (
    <Box sx={{ py: 1.5, pl: { xs: 0, sm: 1 } }} className="document-content">
      {metadata.length > 0 && (
        <Box
          component="dl"
          sx={{
            m: 0,
            mb: 1,
            display: "grid",
            gridTemplateColumns: "max-content 1fr",
            columnGap: 1.5,
            rowGap: 0.25,
            fontSize: "0.8125rem",
          }}
        >
          {metadata.map(([label, value]) => (
            <React.Fragment key={label}>
              <Box component="dt" sx={{ color: "text.secondary" }}>
                {label}
              </Box>
              <Box component="dd" sx={{ m: 0 }}>
                {value}
              </Box>
            </React.Fragment>
          ))}
        </Box>
      )}
      {attachments.length > 1 && (
        <ToggleButtonGroup
          color="primary"
          size="small"
          exclusive
          value={Math.min(selected, attachments.length - 1)}
          onChange={(event, value) => value != null && setSelected(value)}
          aria-label="Document format"
          sx={{ mt: 1, mb: 1 }}
        >
          {attachments.map((a, index) => (
            <ToggleButton key={`${a.contentType}-${index}`} value={index} sx={{ py: 0.25, textTransform: "none" }}>
              {FORMAT_LABELS[a.kind] ?? a.contentType}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      )}
      {attachment ? (
        <Box sx={{ maxHeight: "60vh", overflow: "auto", pr: 1 }}>
          <AttachmentView key={`${attachment.url ?? ""}-${selected}`} attachment={attachment} />
        </Box>
      ) : (
        <Typography variant="body2" color="text.secondary">
          This document has no content to show.
        </Typography>
      )}
    </Box>
  );
}
DocumentContent.propTypes = { row: PropTypes.object.isRequired };
