import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { RetryNote } from "./RetryNote";

/** A query that fails, then (retried) waits until release is called. */
function Failing({ attempts }: { attempts: { release?: (fail: boolean) => void; count: number } }) {
  useQuery({
    queryKey: ["failing"],
    queryFn: () =>
      new Promise((resolve, reject) => {
        attempts.count++;
        if (attempts.count === 1) {
          reject(new Error("server error"));
          return;
        }
        attempts.release = (fail) => {
          if (fail) reject(new Error("server error"));
          else resolve("ok");
        };
      }),
    retry: 1,
    retryDelay: 0,
  });
  return null;
}

describe("RetryNote", () => {
  it("shows while a failed request is tried again, and goes when it settles", async () => {
    const client = new QueryClient();
    const attempts: { release?: (fail: boolean) => void; count: number } = { count: 0 };
    render(
      <QueryClientProvider client={client}>
        <Failing attempts={attempts} />
        <RetryNote />
      </QueryClientProvider>,
    );
    expect(await screen.findByText(/^Still trying\.\.\./)).toBeInTheDocument();
    expect(attempts.count).toBe(2);
    attempts.release?.(true);
    await waitFor(() => {
      expect(screen.queryByText(/^Still trying/)).toBeNull();
    });
  });

  it("says nothing while requests simply load", () => {
    const client = new QueryClient();
    client.getQueryCache().build(client, { queryKey: ["slow"], queryFn: () => new Promise(() => undefined) });
    render(
      <QueryClientProvider client={client}>
        <RetryNote />
      </QueryClientProvider>,
    );
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });
});
