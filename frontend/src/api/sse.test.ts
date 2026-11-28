import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "./client";
import { followEvents, parseEventBlock, type StreamEvent } from "./sse";

afterEach(() => {
  vi.unstubAllGlobals();
});

function streamOf(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const c of chunks) controller.enqueue(encoder.encode(c));
      controller.close();
    },
  });
}

describe("parseEventBlock", () => {
  it("reads named events and ignores comments", () => {
    expect(parseEventBlock('event: line\ndata: {"text":"hi"}')).toEqual({
      event: "line",
      data: '{"text":"hi"}',
    });
    expect(parseEventBlock(": keepalive")).toBeNull();
    expect(parseEventBlock("data: a\ndata: b")).toEqual({ event: "message", data: "a\nb" });
  });
});

describe("followEvents", () => {
  it("delivers events split across chunks, with CRLF line ends", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          new Response(
            streamOf([
              ': keepalive\r\n\r\nevent: line\r\ndata: {"te',
              'xt":"one"}\r\n\r\nevent: end\ndata: {}\n\n',
            ]),
            {
              headers: { "Content-Type": "text/event-stream" },
            },
          ),
        ),
      ),
    );
    const events: StreamEvent[] = [];
    await followEvents("/x", (e) => events.push(e), new AbortController().signal);
    expect(events).toEqual([
      { event: "line", data: '{"text":"one"}' },
      { event: "end", data: "{}" },
    ]);
  });

  it("reports the error envelope of a refused stream", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          new Response(
            JSON.stringify({
              error: { code: "rate_limited", message: "too many log requests", request_id: "r-1" },
            }),
            {
              status: 429,
            },
          ),
        ),
      ),
    );
    const err = await followEvents("/x", () => undefined, new AbortController().signal).catch(
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 429, code: "rate_limited", requestId: "r-1" });
  });
});
