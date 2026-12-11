import { useToast } from "@nook/ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { client, unwrap } from "../api/client";
import { keys } from "./queries";

/** Starting, waking and stopping an app (any member). */
export function useRuntime(ws: string, slug: string) {
  const queryClient = useQueryClient();
  const notify = useToast();
  const path = { params: { path: { slug: ws, app: slug } } };
  const done = async (data: unknown, message: string) => {
    queryClient.setQueryData(keys.app(ws, slug), data);
    await queryClient.invalidateQueries({ queryKey: keys.apps(ws) });
    notify(message);
  };
  const start = useMutation({
    mutationFn: () => unwrap(client.POST("/api/v1/workspaces/{slug}/apps/{app}/start", path)),
    onSuccess: (data) => done(data, "The app is starting"),
  });
  const wake = useMutation({
    mutationFn: () => unwrap(client.POST("/api/v1/workspaces/{slug}/apps/{app}/wake", path)),
    onSuccess: (data) => done(data, "The app is waking up"),
  });
  const stop = async () => {
    const data = await unwrap(client.POST("/api/v1/workspaces/{slug}/apps/{app}/stop", path));
    await done(data, "The app was stopped");
  };
  return { start, wake, stop };
}
