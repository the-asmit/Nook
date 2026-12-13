import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { json, renderPage, stubFetch } from "../test/render";
import { AppsList } from "./AppsList";

const notFound = () =>
  json({ error: { code: "not_found", message: "workspace not found", request_id: "r" } }, 404);

describe("apps list", () => {
  it("shows the not-found page for a workspace the user cannot see, with no retry", async () => {
    stubFetch({
      "GET /api/v1/workspaces/someone-else": notFound,
      "GET /api/v1/workspaces/someone-else/apps": notFound,
    });
    renderPage(<AppsList />, { path: "/w/:ws", url: "/w/someone-else" });
    expect(await screen.findByRole("heading", { name: "Workspace not found" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
