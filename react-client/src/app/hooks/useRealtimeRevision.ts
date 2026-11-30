import { invalidateServerData, queryClient } from "../../shared/api/queryClient";
import { realtimeClientId as clientId } from "../../shared/api/client";
import { useEffect, useRef, useState } from "react";
import { API_HEADERS, API_URL } from "../../config/api";
import { getToken } from "../../shared/lib/token";

type ChangeEvent = { revision: number; path: string; clientId: string | null };

/** One server-sent event block: its "event:" name and its "data:" lines joined. */
function parseEvent(block: string) {
  const lines = block.split("\n");
  const event = lines.find(line => line.startsWith("event:"))?.slice(6).trim();
  const data = lines.filter(line => line.startsWith("data:")).map(line => line.slice(5).trimStart()).join("\n");
  return { event, data };
}

/** Support inbox and appeal lists, the pages whose changes may predate the first stream. */
const isInboxQuery = (query: { queryKey: readonly unknown[] }) => {
  const path = String(query.queryKey[2]).split("?")[0];
  return query.queryKey[0] === "api" && (path.startsWith("/support/inbox") || path === "/appeals/my" || path === "/admin/appeals");
};



export function useRealtimeRevision(enabled: boolean) {
  const [revision, setRevision] = useState(0);
  const lastServerRevision = useRef<number | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let retryMs = 1_000;

    const refresh = (apiPath?: string) => {
      invalidateServerData(apiPath);
      if (!apiPath || /\/(users?|accounts?|auth)(\/|$)/.test(apiPath) || /\/schools\/[^/]+(?:\/(?:activate|deactivate))?$/.test(apiPath))
        setRevision(value => value + 1);
    };

    const onReady = (serverRevision: number) => {
      // Catch inbox changes made before the first stream was ready, without reloading unrelated pages.
      if (lastServerRevision.current === null) void queryClient.invalidateQueries({ predicate: isInboxQuery });
      else if (serverRevision !== lastServerRevision.current) refresh();
      lastServerRevision.current = serverRevision;
    };

    const onChange = (change: ChangeEvent) => {
      lastServerRevision.current = change.revision;
      if (change.clientId !== clientId) refresh(change.path);
    };

    const handleBlock = (block: string) => {
      const { event, data } = parseEvent(block);
      if (event === "ready") onReady(Number(data));
      else if (event === "change") onChange(JSON.parse(data) as ChangeEvent);
    };

    const readStream = async (body: ReadableStream<Uint8Array>) => {
      const reader = body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (!controller.signal.aborted) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true }).replaceAll("\r", "");
        let boundary = buffer.indexOf("\n\n");
        while (boundary >= 0) {
          const block = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          handleBlock(block);
          boundary = buffer.indexOf("\n\n");
        }
      }
    };

    const consume = async () => {
      while (!controller.signal.aborted) {
        try {
          const token = getToken();
          if (!token) return;
          const response = await fetch(`${API_URL}/realtime/events`, {
            headers: { ...API_HEADERS, Accept: "text/event-stream", Authorization: `Bearer ${token}` },
            cache: "no-store",
            signal: controller.signal,
          });
          if (!response.ok || !response.body) throw new Error(`Realtime stream returned ${response.status}`);
          retryMs = 1_000;
          await readStream(response.body);
        } catch (error) {
          if (controller.signal.aborted) return;
          console.warn("Realtime connection interrupted; reconnecting.", error);
        }
        await new Promise(resolve => globalThis.setTimeout(resolve, retryMs));
        retryMs = Math.min(retryMs * 2, 15_000);
      }
    };
    void consume();
    return () => controller.abort();
  }, [enabled]);

  return revision;
}
