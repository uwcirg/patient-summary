import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { requestWithTimeout } from "@/util/fhirRequest";

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

describe("requestWithTimeout", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("returns the result and leaves no timer behind", async () => {
    const client = { request: vi.fn(async () => "ok") };
    await expect(requestWithTimeout(client, { url: "a" }, {}, 1000)).resolves.toBe("ok");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("passes request errors through", async () => {
    const client = { request: vi.fn(async () => Promise.reject(new Error("404"))) };
    await expect(requestWithTimeout(client, { url: "a" }, {}, 1000)).rejects.toThrow("404");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("fails and aborts the request when the server never responds", async () => {
    const client = { request: vi.fn(() => new Promise(() => {})) };
    const check = expect(requestWithTimeout(client, { url: "a" }, {}, 1000)).rejects.toThrow(
      "No response from the server after 1 seconds",
    );
    await vi.advanceTimersByTimeAsync(1000);
    await check;
    expect(client.request.mock.calls[0][0].signal.aborted).toBe(true);
  });

  it("restarts the limit on each page, and ignores pages after a timeout", async () => {
    const onPage = vi.fn();
    const client = {
      request: async (_req, options) => {
        await wait(800);
        await options.onPage("page 1");
        await wait(800); // 1600ms in total, but only 800ms since page 1
        await options.onPage("page 2");
        await wait(5000);
        await options.onPage("too late");
      },
    };
    const check = expect(requestWithTimeout(client, { url: "a" }, { onPage }, 1000)).rejects.toThrow("No response");
    await vi.advanceTimersByTimeAsync(10000);
    await check;
    expect(onPage.mock.calls.flat()).toEqual(["page 1", "page 2"]);
  });
});
