import { useSearchParams } from "react-router";

/**
 * A dialog that a link can open: it is open while the URL has ?name=1, so
 * the command palette reaches it and Back closes it.
 */
export function useFlag(name: string): [boolean, (open: boolean) => void] {
  const [params, setParams] = useSearchParams();
  const set = (open: boolean) => {
    setParams(
      (p) => {
        if (open) p.set(name, "1");
        else p.delete(name);
        return p;
      },
      { replace: !open },
    );
  };
  return [params.has(name), set];
}
