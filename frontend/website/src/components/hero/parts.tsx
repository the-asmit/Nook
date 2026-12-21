import { Button, Icon, lampClass, PageHeader, Panel, type Phase, PhaseBar, Plus } from "@nook/ui";

/*
 * The hero's pieces that take other components as props, which Astro
 * markup cannot pass to React: rendered at build time, never hydrated.
 */

/** The apps page's header, as AppsList draws it for the "team" workspace. */
export function AppsHeader() {
  return (
    <PageHeader
      titleAs="p"
      title="Apps"
      description="The internal tools running in team, each at its own private address"
      actions={
        <Button variant="primary" icon={<Icon icon={Plus} />}>
          Deploy an app
        </Button>
      }
    />
  );
}

type At = "queued" | "building" | "deploying" | "live";
const order = ["queued", "building", "deploying"] as const;
const timings = { queued: 1, building: 24, deploying: 7 };

/** The deploy timeline at one phase: done phases with their times, then the active one. */
function phases(at: At): Phase[] {
  const reached = at === "live" ? order.length : order.indexOf(at);
  return order.map((p, i) => ({
    label: p.charAt(0).toUpperCase() + p.slice(1),
    seconds: i < reached ? timings[p] : null,
    state: i < reached ? "done" : i === reached ? "active" : "waiting",
  }));
}

/**
 * leave-tracker's newest deployment, as its page shows it: a panel with its
 * status and the deploy timeline. Every phase is drawn here once and
 * scripts/hero.ts shows the current one; the markup shows #8, live.
 */
export function DeployPanel() {
  return (
    <Panel
      titleAs="p"
      title={
        <span>
          leave-tracker · Deployment{" "}
          <span className="font-mono" data-part="card-number">
            #8
          </span>
        </span>
      }
      actions={
        <span
          className="inline-flex items-center gap-2 text-sm whitespace-nowrap text-fg"
          data-part="card-status"
        >
          <span aria-hidden="true" className={lampClass("live")} />
          <span data-label>Live</span>
        </span>
      }
    >
      {(["queued", "building", "deploying", "live"] as const).map((s) => (
        <div key={s} className={`site-collapse ${s === "live" ? "" : "is-hidden"}`} data-part={`phase-${s}`}>
          <PhaseBar phases={phases(s)} live={s === "live"} label={`Deployment ${s}`} />
        </div>
      ))}
    </Panel>
  );
}
