import { Link } from "react-router";

import { useTitle } from "../lib/session";

/** Unknown routes, and resources the API reports as not found. */
export function NotFound({ message }: { message?: string }) {
  useTitle("Not found");
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <p className="text-sm text-muted">Not found</p>
      <h1 className="mt-2 text-xl font-medium text-fg">{message ?? "There is nothing here"}</h1>
      <p className="mt-2 text-base text-secondary">
        It may have been deleted, or you may not have access to it.
      </p>
      <Link to="/" className="mt-6 inline-block text-base text-link hover:underline">
        Go to your apps
      </Link>
    </div>
  );
}
