import { part, type Scene, setStatus, show } from "./scene";

/*
 * The home page's scenes. Each explains one thing, in under five seconds,
 * and each "still" is the state its markup already shows.
 */

const lines = ["l1", "l2", "l3", "l4", "l5"];

/** nook deploy: the lines it prints, one after another, ending live. */
export const deploy: Scene = {
  start(root) {
    for (const l of lines) show(part(root, l), false);
  },
  steps: lines.map((l, i) => [
    [300, 500, 700, 1100, 900][i] ?? 500,
    (root) => {
      show(part(root, l), true);
    },
  ]),
  still(root) {
    for (const l of lines) show(part(root, l), true);
  },
};

/** One app's sleep and wake, and the memory it gives back meanwhile. */
function sleeping(root: HTMLElement, asleep: boolean) {
  setStatus(part(root, "status"), asleep ? "sleep" : "ok", asleep ? "Sleeping" : "Running");
  show(part(root, "detail"), asleep);
  part(root, "memory").textContent = asleep ? "Released while asleep" : "128 MB";
  part(root, "row").classList.toggle("nook-resting", asleep);
  part(root, "total").textContent = asleep ? "128 MB" : "256 MB";
  show(part(root, "bar-awake"), !asleep);
  show(part(root, "bar-asleep"), asleep);
}

function chip(root: HTMLElement, text: string | null, visit = false) {
  show(part(root, "chip"), text !== null);
  if (text !== null) part(root, "chip-text").textContent = text;
  part(root, "chip-dot").classList.toggle("is-visit", visit);
}

export const sleep: Scene = {
  start(root) {
    sleeping(root, false);
    chip(root, null);
  },
  steps: [
    [
      400,
      (root) => {
        chip(root, "No visits for 15 minutes");
      },
    ],
    [
      1100,
      (root) => {
        sleeping(root, true);
      },
    ],
    [
      1500,
      (root) => {
        chip(root, "Someone opens hello-node", true);
      },
    ],
    [
      400,
      (root) => {
        setStatus(part(root, "status"), "busy", "Waking");
      },
    ],
    [
      1300,
      (root) => {
        sleeping(root, false);
        chip(root, null);
      },
    ],
  ],
  still(root) {
    sleeping(root, true);
    chip(root, "No visits for 15 minutes");
  },
};

/** An email grant lets a guest who is not a member open the app. */
const guest = "sam@contractor.example";

function granted(root: HTMLElement, yes: boolean) {
  show(part(root, "empty"), !yes);
  show(part(root, "row"), yes);
  show(part(root, "denied"), !yes);
  show(part(root, "app"), yes);
}

export const access: Scene = {
  start(root) {
    granted(root, false);
    part(root, "input").textContent = "";
  },
  steps: [
    [700, (root) => (part(root, "input").textContent = guest.slice(0, 4))],
    [200, (root) => (part(root, "input").textContent = guest.slice(0, 14))],
    [200, (root) => (part(root, "input").textContent = guest)],
    [
      500,
      (root) => {
        part(root, "grant").classList.add("is-pressed");
      },
    ],
    [
      300,
      (root) => {
        part(root, "grant").classList.remove("is-pressed");
        part(root, "input").textContent = "";
        show(part(root, "empty"), false);
        show(part(root, "row"), true);
      },
    ],
    [
      1000,
      (root) => {
        show(part(root, "denied"), false);
        show(part(root, "app"), true);
      },
    ],
  ],
  still(root) {
    granted(root, true);
    part(root, "input").textContent = "";
  },
};

/** A worker stops answering; its apps start on the others. */
const lost = ["hello-go", "notes-go"];

function failed(root: HTMLElement, dead: boolean) {
  setStatus(part(root, "node"), dead ? "bad" : "ok", dead ? "Dead" : "Ready");
  part(root, "beat").textContent = dead ? "41 s ago" : "2 s ago";
  for (const a of lost) {
    show(part(root, `lost-${a}`), !dead);
    const moved = part(root, `moved-${a}`);
    show(moved, dead);
    setStatus(moved, "ok", a);
  }
}

export const failover: Scene = {
  start(root) {
    failed(root, false);
  },
  steps: [
    [600, (root) => (part(root, "beat").textContent = "12 s ago")],
    [
      700,
      (root) => {
        setStatus(part(root, "node"), "warn", "Suspect");
        part(root, "beat").textContent = "18 s ago";
      },
    ],
    [
      1200,
      (root) => {
        setStatus(part(root, "node"), "bad", "Dead");
        part(root, "beat").textContent = "31 s ago";
        for (const a of lost) show(part(root, `lost-${a}`), false);
      },
    ],
    [
      600,
      (root) => {
        for (const a of lost) {
          const moved = part(root, `moved-${a}`);
          setStatus(moved, "busy", a);
          show(moved, true);
        }
      },
    ],
    [
      900,
      (root) => {
        part(root, "beat").textContent = "41 s ago";
        for (const a of lost) setStatus(part(root, `moved-${a}`), "ok", a);
      },
    ],
  ],
  still(root) {
    failed(root, true);
  },
};

/** The database's changes reach storage one segment after another. */
function slots(root: HTMLElement): HTMLElement[] {
  return Array.from(part(root, "strip").children) as HTMLElement[];
}

function fill(root: HTMLElement, done: number) {
  slots(root).forEach((s, i) => (s.dataset["state"] = i < done ? "done" : "empty"));
}

function archive(slot: number, ms: number): [number, (root: HTMLElement) => void][] {
  return [
    [
      ms,
      (root) => {
        const s = slots(root)[slot];
        if (s) s.dataset["state"] = "sending";
      },
    ],
    [
      600,
      (root) => {
        const s = slots(root)[slot];
        if (s) s.dataset["state"] = "done";
        part(root, "age").textContent = "just now";
      },
    ],
  ];
}

export const backups: Scene = {
  start(root) {
    fill(root, 7);
    part(root, "age").textContent = "48 s ago";
  },
  steps: [...archive(7, 500), ...archive(8, 700), ...archive(9, 700)],
  still(root) {
    fill(root, 10);
    part(root, "age").textContent = "just now";
  },
};

/** A rollback is a new deployment of an earlier image. */
function rolledBack(root: HTMLElement, done: boolean) {
  show(part(root, "d10"), done);
  setStatus(part(root, "d10-status"), "live", "Live");
  setStatus(part(root, "d9-status"), done ? "off" : "live", done ? "Superseded" : "Live");
}

export const rollback: Scene = {
  start(root) {
    rolledBack(root, false);
  },
  steps: [
    [
      700,
      (root) => {
        part(root, "rollback").classList.add("is-pressed");
      },
    ],
    [
      400,
      (root) => {
        part(root, "rollback").classList.remove("is-pressed");
        setStatus(part(root, "d10-status"), "busy", "Deploying");
        show(part(root, "d10"), true);
      },
    ],
    [
      1500,
      (root) => {
        setStatus(part(root, "d10-status"), "live", "Live");
        setStatus(part(root, "d9-status"), "off", "Superseded");
      },
    ],
  ],
  still(root) {
    rolledBack(root, true);
  },
};

export const scenes: Record<string, Scene> = { deploy, sleep, access, failover, backups, rollback };
