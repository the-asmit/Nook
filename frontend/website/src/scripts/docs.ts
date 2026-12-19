import { highlight, type Result, search, terms, type Entry } from "./search";

/** What the docs pages do in the browser: search, copying code, the current section. */
export function initDocs() {
  initSearch();
  initCodeCopy();
  initToc();
}

function initSearch() {
  const dialog = document.querySelector<HTMLDialogElement>("[data-search]");
  const input = dialog?.querySelector<HTMLInputElement>("[data-search-input]");
  const list = dialog?.querySelector<HTMLElement>("[data-search-results]");
  const note = dialog?.querySelector<HTMLElement>("[data-search-note]");
  const status = dialog?.querySelector<HTMLElement>("[data-search-status]");
  if (!dialog || !input || !list || !note || !status) return;

  let index: Promise<Entry[]> | undefined;
  const load = () =>
    (index ??= fetch("/search.json").then((r) => {
      if (!r.ok) throw new Error(`search index: ${String(r.status)}`);
      return r.json() as Promise<Entry[]>;
    }));
  let results: Result[] = [];
  let active = 0;

  const show = (message: string) => {
    list.replaceChildren();
    note.textContent = message;
    note.hidden = false;
    input.removeAttribute("aria-activedescendant");
  };
  const select = (i: number) => {
    active = i;
    for (const [n, el] of [...list.children].entries()) el.setAttribute("aria-selected", String(n === i));
    const current = list.children[i];
    if (current) {
      input.setAttribute("aria-activedescendant", current.id);
      current.scrollIntoView({ block: "nearest" });
    }
  };
  const render = (query: string) => {
    const words = terms(query);
    list.replaceChildren(
      ...results.map((r, i) => {
        const a = document.createElement("a");
        a.href = r.entry.url;
        a.id = `docs-search-${String(i)}`;
        a.setAttribute("role", "option");
        a.className = "site-search-result";
        a.addEventListener("mousemove", () => {
          if (active !== i) select(i);
        });
        const title = document.createElement("span");
        title.className = "block truncate text-sm font-medium text-fg";
        title.textContent = r.entry.section === r.entry.page ? r.entry.page : r.entry.section;
        const where = document.createElement("span");
        where.className = "block truncate text-xs text-muted";
        where.textContent = r.entry.section === r.entry.page ? "Docs" : r.entry.page;
        const text = document.createElement("span");
        text.className = "mt-1 line-clamp-2 block text-sm leading-5";
        for (const piece of highlight(r.snippet, words)) {
          if (piece.match) {
            const mark = document.createElement("mark");
            mark.textContent = piece.text;
            text.append(mark);
          } else text.append(piece.text);
        }
        a.append(where, title, text);
        return a;
      }),
    );
    note.hidden = true;
    select(0);
  };
  const run = () => {
    const query = input.value;
    if (terms(query).length === 0) {
      results = [];
      show("Search the installation, concepts, guides and both references.");
      status.textContent = "";
      return;
    }
    load().then(
      (entries) => {
        if (input.value !== query) return;
        results = search(entries, query);
        if (results.length === 0) show(`Nothing matches "${query}"`);
        else render(query);
        status.textContent =
          results.length === 0
            ? "No results"
            : `${String(results.length)} result${results.length === 1 ? "" : "s"}`;
      },
      () => {
        show("The search index could not be loaded. Check the connection and try again.");
        index = undefined;
      },
    );
  };

  const open = () => {
    if (dialog.open) return;
    dialog.showModal();
    input.select();
    void load().catch(() => undefined);
  };
  input.addEventListener("input", run);
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (results.length > 0)
        select((active + (e.key === "ArrowDown" ? 1 : -1) + results.length) % results.length);
    } else if (e.key === "Enter") {
      const target = results[active];
      if (target) {
        e.preventDefault();
        dialog.close();
        location.assign(target.entry.url);
      }
    }
  });
  // A result on this page only moves the hash, so close the dialog too.
  list.addEventListener("click", (e) => {
    if ((e.target as Element).closest("a")) dialog.close();
  });
  dialog.addEventListener("click", (e) => {
    if (e.target === dialog) dialog.close();
  });

  const mac = /Mac|iPhone|iPad/.test(navigator.userAgent);
  for (const key of document.querySelectorAll("[data-search-key]")) key.textContent = mac ? "⌘ K" : "Ctrl K";
  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-search-open]")) {
    button.hidden = false;
    button.addEventListener("click", () => {
      document.querySelector<HTMLElement>("#docs-menu")?.hidePopover();
      open();
    });
    button.addEventListener("pointerenter", () => void load().catch(() => undefined), { once: true });
  }
  document.addEventListener("keydown", (e) => {
    const typing =
      e.target instanceof HTMLElement && e.target.closest("input, textarea, select, [contenteditable]");
    if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      open();
    } else if (e.key === "/" && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      open();
    }
  });
}

function initCodeCopy() {
  const copyIcon = document.querySelector<HTMLTemplateElement>("template[data-icon-copy]");
  const copiedIcon = document.querySelector<HTMLTemplateElement>("template[data-icon-copied]");
  const status = document.querySelector<HTMLElement>("[data-copy-status]");
  if (!copyIcon || !copiedIcon || !status) return;
  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-copy-code]")) {
    const code = button.closest("figure")?.querySelector("pre");
    if (!code) continue;
    button.replaceChildren(copyIcon.content.cloneNode(true));
    button.hidden = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    button.addEventListener("click", () => {
      navigator.clipboard.writeText(code.textContent.replace(/\n$/, "")).then(
        () => {
          button.replaceChildren(copiedIcon.content.cloneNode(true));
          button.title = "Copied";
          status.textContent = "Copied to the clipboard";
          clearTimeout(timer);
          timer = setTimeout(() => {
            button.replaceChildren(copyIcon.content.cloneNode(true));
            button.title = "Copy";
            status.textContent = "";
          }, 1500);
        },
        () => {
          status.textContent = "The browser did not allow copying; select the text instead";
        },
      );
    });
  }
}

/** Marks the section being read in "On this page": the last heading above the top fifth of the screen. */
function initToc() {
  const links = new Map(
    [...document.querySelectorAll<HTMLAnchorElement>("[data-toc-link]")].map((a) => [
      a.dataset["tocLink"] ?? "",
      a,
    ]),
  );
  if (links.size === 0) return;
  const headings = [...links.keys()]
    .map((id) => document.getElementById(id))
    .filter((h): h is HTMLElement => h !== null);
  let current: HTMLAnchorElement | undefined;
  let queued = false;
  const update = () => {
    queued = false;
    const line = window.innerHeight / 5;
    let found = headings[0];
    for (const h of headings) {
      if (h.getBoundingClientRect().top <= line) found = h;
      else break;
    }
    const link = found ? links.get(found.id) : undefined;
    if (link === current) return;
    current?.classList.remove("is-current");
    current?.removeAttribute("aria-current");
    link?.classList.add("is-current");
    link?.setAttribute("aria-current", "location");
    current = link;
  };
  const queue = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(update);
  };
  addEventListener("scroll", queue, { passive: true });
  addEventListener("resize", queue, { passive: true });
  update();
}
