import { createContext, Fragment, type ReactNode, use, useEffect, useState } from "react";

import { exitMs, reducedMotion } from "./motion";

const Leaving = createContext(false);

/** Whether the surrounding Presence is playing its content's exit. */
export function useLeaving(): boolean {
  return use(Leaving);
}

/**
 * Keeps content mounted for its exit animation after the parent stops
 * rendering it: <Presence>{open ? <Dialog /> : null}</Presence>. Content
 * learns that it is leaving from useLeaving. Opening again always mounts
 * fresh content, even while the previous one is still leaving.
 */
export function Presence({ children }: { children: ReactNode }) {
  const present = children !== null && children !== undefined && children !== false;
  const [state, setState] = useState({ node: children, present, shown: present, generation: 0 });
  // Derived during render, so the content never misses a frame.
  if (present !== state.present || (present && children !== state.node)) {
    setState({
      node: present ? children : state.node,
      present,
      shown: true,
      generation: present && !state.present ? state.generation + 1 : state.generation,
    });
  }
  const leaving = state.shown && !state.present;
  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(
      () => {
        setState((s) => (s.present ? s : { ...s, node: null, shown: false }));
      },
      reducedMotion() ? 0 : exitMs,
    );
    return () => {
      clearTimeout(t);
    };
  }, [leaving]);
  if (!state.shown) return null;
  return (
    <Leaving value={leaving}>
      <Fragment key={state.generation}>{state.node}</Fragment>
    </Leaving>
  );
}
