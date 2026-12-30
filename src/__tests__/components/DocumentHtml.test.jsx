import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { DocumentContent } from "@/components/sections/DocumentReferences/DocumentParts";
import { captureFullHTML } from "@/util";

const rowWith = (html) => ({
  title: "Note",
  attachments: [{ kind: "html", contentType: "text/html", data: btoa(html) }],
});

describe("HTML documents", () => {
  it("keeps the document's markup out of the page", () => {
    const { container } = render(
      <DocumentContent row={rowWith('<p id="note" class="section-hidden" style="color: red">Hello</p>')} />,
    );
    expect(container.querySelector("#note")).toBeNull();
    const note = container.querySelector(".document-html").shadowRoot.querySelector("#note");
    expect(note).toHaveTextContent("Hello");
    expect(note.style.color).toBe("red");
  });

  it("still sanitizes, and shows the new document when it changes", () => {
    const { container, rerender } = render(
      <DocumentContent
        row={rowWith(
          '<script>1</script><link rel="preload" as="script" href="x.js"><form><button class="header" onclick="1">Labs</button></form><p onclick="1">First</p>',
        )}
      />,
    );
    const root = container.querySelector(".document-html").shadowRoot;
    expect(root.querySelector("script")).toBeNull();
    expect(root.querySelector("link")).toBeNull();
    expect(root.querySelector("p")).not.toHaveAttribute("onclick");
    expect(root.querySelector("form")).toBeNull();
    expect(root.querySelector("button.header")).not.toHaveAttribute("onclick");
    rerender(<DocumentContent row={rowWith("<p>Second</p>")} />);
    expect(root.querySelectorAll("p")).toHaveLength(1);
    expect(root.querySelector("p")).toHaveTextContent("Second");
  });

  it("keeps the document's own styles, inside its container", () => {
    const { container } = render(
      <DocumentContent
        row={rowWith(
          `<html><head><style><!-- @import url("https://example.org/a.css;b"); :root { --c: red } p { color: red } --></style></head>
           <body class="note" style="margin: 9px"><p>Hello</p></body></html>`,
        )}
      />,
    );
    const root = container.querySelector(".document-html").shadowRoot;
    const css = root.querySelector("head style").textContent;
    expect(css).toContain("p { color: red }");
    expect(css).toContain("html { --c: red }");
    expect(css).not.toContain("example.org");
    expect(root.querySelector("body.note").style.margin).toBe("9px");
    expect(container.querySelector("style")).toBeNull();
  });

  it("keeps only stylesheet links to the app's own address", () => {
    const { origin } = window.location;
    const { container } = render(
      <DocumentContent
        row={rowWith(
          `<html><head><base href="${origin}/app/"><link rel="stylesheet" href="a.css">
           <link rel="stylesheet" href="https://example.org/b.css"><link rel="stylesheet" href="//example.org/c.css">
           <link rel="modulepreload" href="d.js"><link rel="icon" href="e.ico"></head><body><p>Hello</p></body></html>`,
        )}
      />,
    );
    const root = container.querySelector(".document-html").shadowRoot;
    const links = [...root.querySelectorAll("link")].map((link) => link.getAttribute("href"));
    expect(links).toEqual([`${origin}/app/a.css`]);
    expect(root.querySelector("base")).toBeNull();
  });

  it("keeps a style block that contains something like a tag", () => {
    const css = '@property --p { syntax: "<length>"; inherits: false; initial-value: 0px; } p { color: red }';
    const { container } = render(<DocumentContent row={rowWith(`<style>${css}</style><p>Hello</p>`)} />);
    const root = container.querySelector(".document-html").shadowRoot;
    expect(root.querySelector("head style").textContent).toContain("p { color: red }");
  });
});

describe("captureFullHTML", () => {
  it("includes only the app's own scripts and stylesheets", () => {
    const added = [
      ["link", { rel: "preload", as: "style", href: "/own.css" }],
      ["link", { rel: "preload", as: "style", href: "https://example.org/other.css" }],
      ["script", { type: "text/plain", src: "/own.js" }],
      ["script", { type: "text/plain", src: "https://example.org/other.js" }],
    ].map(([tag, attrs]) => {
      const el = document.createElement(tag);
      Object.entries(attrs).forEach(([name, value]) => el.setAttribute(name, value));
      document.head.append(el);
      return el;
    });
    const html = captureFullHTML();
    added.forEach((el) => el.remove());
    expect(html).toContain(`${window.location.origin}/own.css`);
    expect(html).toContain(`${window.location.origin}/own.js`);
    expect(html).not.toContain("example.org");
  });
});
