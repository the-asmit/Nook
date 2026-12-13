import { EmptyArt } from "@nook/ui";
import { Link } from "react-router";

import { useTitle } from "../lib/session";

/** Unknown routes, and resources the API reports as not found. */
export function NotFound({ message }: { message?: string }) {
  useTitle("Not found");
  return (
    <div className="mx-auto max-w-md animate-fade-in py-16 text-center">
      <EmptyArt name="search" className="mx-auto mb-4" />
      <p className="text-sm text-muted">Not found</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-title text-fg">
        {message ?? "There is nothing here"}
      </h1>
      <p className="mt-2 text-base text-secondary">
        It may have been deleted, or you may not have access to it.
      </p>
      <Link to="/" className="mt-6 inline-block text-base text-link hover:underline">
        Go to your apps
      </Link>
    </div>
  );
}
