import { afterEach, describe, expect, it, vi } from "vitest";
import Client from "fhirclient/Client";
import { bytesToText, createAttachmentFetcher } from "@/util/resources/documentReferenceAttachments";

const serverUrl = "https://fhir.example.org/r4";

// Real fhirclient Client, with only the network stubbed.
const setup = (body, init) => {
  const fetchMock = vi.fn(async () => new Response(body, init));
  vi.stubGlobal("fetch", fetchMock);
  const client = new Client({}, { serverUrl, tokenResponse: { access_token: "tok" } });
  return { fetchMock, fetcher: createAttachmentFetcher(client) };
};
const typed = (type) => ({ headers: { "content-type": type } });

afterEach(() => vi.unstubAllGlobals());

describe("createAttachmentFetcher", () => {
  it("returns null without a FHIR server", () => {
    expect(createAttachmentFetcher(null)).toBeNull();
  });

  it("resolves relative URLs and sends the token, Accept header and signal", async () => {
    const { fetchMock, fetcher } = setup("%PDF", typed("application/pdf"));
    const { signal } = new AbortController();
    await fetcher("Binary/1", { contentType: "application/pdf", signal });
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe(`${serverUrl}/Binary/1`);
    expect(options.headers.authorization).toBe("Bearer tok");
    expect(options.headers.accept).toMatch(/^application\/pdf,/);
    expect(options.signal).toBe(signal);
  });

  it("refuses other hosts without making a request", async () => {
    const { fetchMock, fetcher } = setup("x");
    await expect(fetcher("https://evil.example.com/a")).rejects.toThrow(/outside the FHIR server/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns binary content unchanged", async () => {
    const bytes = new Uint8Array([0, 255, 128, 10]);
    const { fetcher } = setup(bytes, typed("application/pdf"));
    const result = await fetcher("Binary/1", { contentType: "application/pdf" });
    expect([...result.bytes]).toEqual([...bytes]);
  });

  it("returns raw text as UTF-8 and asks for a Binary resource first", async () => {
    const { fetchMock, fetcher } = setup("café", typed("text/plain"));
    const result = await fetcher("Binary/1", { contentType: "text/plain; charset=windows-1252" });
    expect(bytesToText(result.bytes, result.contentType)).toBe("café");
    expect(fetchMock.mock.calls[0][1].headers.accept).toMatch(/^application\/fhir\+json,/);
  });

  it("unwraps a FHIR Binary, keeping its charset", async () => {
    const binary = { resourceType: "Binary", contentType: "text/plain; charset=windows-1252", data: btoa("caf\xe9") };
    const { fetcher } = setup(JSON.stringify(binary), typed("application/fhir+json"));
    const result = await fetcher("Binary/1", { contentType: "text/plain" });
    expect(bytesToText(result.bytes, result.contentType)).toBe("café");
  });

  it("reports HTTP errors with a short message", async () => {
    const { fetcher } = setup("stack trace", { status: 404, ...typed("text/plain") });
    await expect(fetcher("Binary/1")).rejects.toThrow("The document couldn't be loaded (HTTP 404).");
  });
});
