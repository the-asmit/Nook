// The docs' one Markdown step, a hast plugin for Astro's Markdown processor
// (Sätteri; no extra dependencies): placeholders become their configured
// addresses, code blocks get a caption bar with a copy button, and tables
// scroll on their own on narrow screens instead of widening the page.
import { fill } from "./placeholders.mjs";

/** Names shown in a code block's bar for its fence language. */
const languages = {
  sh: "Shell",
  shell: "Shell",
  bash: "Shell",
  toml: "TOML",
  dockerfile: "Dockerfile",
  yaml: "YAML",
  json: "JSON",
  sql: "SQL",
  ini: "Environment",
  text: "Output",
};

/**
 * The bar's label: a title="..." in the fence's meta wins, then the
 * language's name.
 *
 * @param {any} code the <code> element inside <pre>
 * @returns {string}
 */
export function codeLabel(code) {
  const meta = [code.data?.meta, code.properties?.metastring, code.properties?.dataMeta].find(
    (m) => typeof m === "string",
  );
  const title = meta ? /title="([^"]+)"/.exec(meta)?.[1] : undefined;
  if (title) return title;
  const classes = [code.properties?.className ?? []].flat().map(String);
  const lang = classes.find((c) => c.startsWith("language-"));
  if (!lang) return "Code";
  const name = lang.slice("language-".length);
  return languages[/** @type {keyof typeof languages} */ (name)] ?? name;
}

const text = (value) => ({ type: "text", value });
const el = (tagName, properties, children) => ({ type: "element", tagName, properties, children });

/**
 * A code block in its figure. The copy button stays hidden until the docs
 * script gives it its icon: without scripts it could not copy.
 */
export function codeBlock(pre, code) {
  return el("figure", { className: ["site-codeblock"] }, [
    el("figcaption", { className: ["site-codeblock-bar"] }, [
      el("span", {}, [text(codeLabel(code))]),
      el(
        "button",
        {
          type: "button",
          className: ["site-codeblock-copy"],
          dataCopyCode: "",
          ariaLabel: "Copy the code",
          title: "Copy",
          hidden: true,
        },
        [],
      ),
    ]),
    { ...pre, properties: { ...pre.properties, tabIndex: 0 } },
  ]);
}

/**
 * Fills the placeholders of a link target. Markdown percent-encodes the
 * braces of `[text]({{license}})`, so the encoded form counts too.
 *
 * @param {string} href
 * @returns {string}
 */
export function fillHref(href) {
  const decoded = href.replace(/%7B%7B([a-z]+)%7D%7D/gi, "{{$1}}");
  return decoded.includes("{{") ? fill(decoded) : href;
}

/**
 * The class for a table cell's column alignment (`:----:`), which Markdown
 * writes as an inline style: the site's Content-Security-Policy blocks those.
 *
 * @param {Record<string, unknown> | undefined} properties
 * @returns {string | undefined}
 */
export function alignClass(properties) {
  const align = properties?.align ?? /text-align:\s*(\w+)/.exec(String(properties?.style ?? ""))?.[1];
  return align === "center" || align === "right" ? `site-cell-${align}` : undefined;
}

/** The plugin, for `satteri({ hastPlugins: [docsPlugin] })`. */
export const docsPlugin = {
  name: "nook-docs",
  text(node, ctx) {
    if (node.value.includes("{{")) ctx.replaceNode(node, text(fill(node.value)));
  },
  element: {
    filter: ["a", "pre", "table", "th", "td"],
    visit(node, ctx) {
      if (node.tagName === "a") {
        const href = node.properties?.href;
        if (typeof href === "string") {
          const filled = fillHref(href);
          if (filled !== href) ctx.setProperty(node, "href", filled);
        }
      } else if (node.tagName === "pre") {
        const code = node.children.find((c) => c.type === "element" && c.tagName === "code");
        if (code) ctx.replaceNode(node, codeBlock(node, code));
      } else if (node.tagName !== "table") {
        const name = alignClass(node.properties);
        if (name) {
          ctx.setProperty(node, "align", undefined);
          ctx.setProperty(node, "style", undefined);
          ctx.setProperty(node, "className", [name]);
        }
      } else {
        ctx.wrapNode(node, el("div", { className: ["site-prose-table"], tabIndex: 0 }, []));
      }
    },
  },
};
