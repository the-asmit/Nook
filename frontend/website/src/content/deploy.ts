/**
 * What `nook deploy` printed for examples/hello-go on a development install
 * (deployment #8, recorded for this site). Only the BuildKit output in the
 * middle is left out, and the page says how many lines.
 */
export type Line =
  | { kind: "cmd"; text: string }
  | { kind: "status"; text: string; phase?: "queued" | "building" | "deploying" | "live" }
  | { kind: "log"; text: string }
  | { kind: "omitted"; count: number }
  | { kind: "blank" };

const registry =
  "registry:5000/01a20972-faf9-7477-ac3e-5012ab5a578a/01a215c9-e836-7630-ac94-62b68911a47a@sha256:9704bf304736599e14379247f0031db7f132add43dca9e0694370830375183bb";

export const transcript: Line[] = [
  { kind: "cmd", text: "nook deploy" },
  { kind: "status", text: "Updated the settings of hello-go from nook.toml." },
  { kind: "status", text: "Packed 4 files into 1.5 KiB (sha256 410bc0014a3e)." },
  { kind: "status", text: "Uploaded 1.5 KiB." },
  { kind: "status", text: "Deployment #8 queued.", phase: "queued" },
  { kind: "log", text: "[nook] attempt 1 on node dev-node" },
  { kind: "log", text: "[nook] downloading source (1578 bytes)" },
  { kind: "log", text: "[nook] building with BuildKit" },
  { kind: "log", text: "#1 [internal] load build definition from Dockerfile" },
  { kind: "status", text: "Deployment #8 is building.", phase: "building" },
  { kind: "omitted", count: 194 },
  { kind: "log", text: `[nook] pushed ${registry}` },
  { kind: "log", text: "[nook] releasing deployment #8" },
  { kind: "log", text: "[nook] placed on node dev-node" },
  { kind: "status", text: "Deployment #8 is deploying.", phase: "deploying" },
  { kind: "log", text: "[nook] deployment #8 is live on node dev-node (127.0.0.1:45153)" },
  { kind: "blank" },
  { kind: "status", text: "Deployment #8 of hello-go is live.", phase: "live" },
  { kind: "status", text: "URL:   http://hello-go--alice.apps.localhost:8090/" },
  { kind: "status", text: `Image: ${registry}` },
];

/** How long each phase of deployment #8 took (from its timestamps). */
export const phases = { queued: 0, building: 44, deploying: 2 };
