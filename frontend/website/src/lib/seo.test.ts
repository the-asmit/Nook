import { describe, expect, it } from "vitest";

import { author, siteURL } from "../../site.config.mjs";
import { breadcrumbData, documentTitle, serialize, softwareData } from "./seo";

describe("documentTitle", () => {
  it("adds the site's name once", () => {
    expect(documentTitle("Sleep and wake")).toBe("Sleep and wake · Nook");
    expect(documentTitle("Nook: a private cloud")).toBe("Nook: a private cloud");
  });
});

describe("softwareData", () => {
  const graph = softwareData()["@graph"] as Record<string, unknown>[];
  const node = (type: string) => graph.find((n) => n["@type"] === type);

  it("names the author with every profile", () => {
    const person = node("Person");
    expect(person).toMatchObject({
      name: author.name,
      url: author.portfolio,
      sameAs: [author.linkedin, author.github, author.portfolio],
    });
    expect(node("SoftwareApplication")).toMatchObject({ author: { "@id": person?.["@id"] } });
  });
  it("claims no ratings or reviews", () => {
    expect(JSON.stringify(graph)).not.toMatch(/"(aggregateRating|review)"/);
  });
});

describe("breadcrumbData", () => {
  it("starts at the home page and numbers absolute addresses", () => {
    expect(breadcrumbData([{ name: "Docs", path: "/docs/" }])).toMatchObject({
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Nook", item: `${siteURL}/` },
        { "@type": "ListItem", position: 2, name: "Docs", item: `${siteURL}/docs/` },
      ],
    });
  });
});

describe("serialize", () => {
  it("cannot end the script element, and reads back the same", () => {
    const data = { name: "</script><b>" };
    expect(serialize(data)).not.toContain("<");
    expect(JSON.parse(serialize(data))).toEqual(data);
  });
});
