import { invalidateChanges, queryClient } from "../../shared/api/queryClient";
import { realtimeClientId as clientId } from "../../shared/api/client";
import { useEffect, useRef, useState } from "react";
import { API_HEADERS, API_URL } from "../../config/api";
import { getToken } from "../../shared/lib/token";

/** Changes are gathered for a moment: a class handing in together is one reading, and not all pages ask at the same instant. */
const GATHER_MS = 400;
const SPREAD_MS = 1_200;
/** The server speaks at least every 15 seconds; quiet for longer than this, the line is dead even if nobody said so. */
const SILENCE_MS = 40_000;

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

    const waiting = new Set<string | undefined>();
    let timer: ReturnType<typeof globalThis.setTimeout> | undefined;
    const touchesAccount = (path?: string) => !path || /\/(users?|accounts?|auth)(\/|$)/.test(path) || /\/schools\/[^/]+(?:\/(?:activate|deactivate))?$/.test(path);
    const flush = () => {
      timer = undefined;
      // a page in a hidden tab reads again when it is looked at
      if (document.hidden || !waiting.size) return;
      const paths = [...waiting];
      waiting.clear();
      invalidateChanges(paths);
      if (paths.some(touchesAccount)) setRevision(value => value + 1);
    };
    const refresh = (apiPath?: string) => {
      waiting.add(apiPath);
      // a changed account or licence is acted on at once
      if (touchesAccount(apiPath)) { globalThis.clearTimeout(timer); flush(); return; }
      timer ??= globalThis.setTimeout(flush, GATHER_MS + Math.random() * SPREAD_MS);
    };
    document.addEventListener("visibilitychange", flush);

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
      // something that does not concern this account
      else if (event === "revision") lastServerRevision.current = Number(data);
    };

    const readStream = async (body: ReadableStream<Uint8Array>, heard: () => void) => {
      const reader = body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (!controller.signal.aborted) {
        const { done, value } = await reader.read();
        if (done) break;
        heard();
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
        // a server restart, a sleeping laptop or a changed network can leave the line open with nothing on it
        const line = new AbortController();
        let lastHeard = Date.now();
        const heard = () => { lastHeard = Date.now(); };
        const hangUp = () => line.abort();
        const watch = globalThis.setInterval(() => { if (Date.now() - lastHeard > SILENCE_MS) hangUp(); }, 5_000);
        controller.signal.addEventListener("abort", hangUp);
        try {
          const token = getToken();
          if (!token) return;
          heard();
          const response = await fetch(`${API_URL}/realtime/events`, {
            headers: { ...API_HEADERS, Accept: "text/event-stream", Authorization: `Bearer ${token}` },
            cache: "no-store",
            signal: line.signal,
          });
          if (!response.ok || !response.body) throw new Error(`Realtime stream returned ${response.status}`);
          retryMs = 1_000;
          await readStream(response.body, heard);
        } catch (error) {
          if (controller.signal.aborted) return;
          console.warn("Realtime connection interrupted; reconnecting.", error);
        } finally {
          globalThis.clearInterval(watch);
          controller.signal.removeEventListener("abort", hangUp);
        }
        await new Promise(resolve => globalThis.setTimeout(resolve, retryMs));
        retryMs = Math.min(retryMs * 2, 15_000);
      }
    };
    void consume();
    return () => {
      controller.abort();
      globalThis.clearTimeout(timer);
      document.removeEventListener("visibilitychange", flush);
    };
  }, [enabled]);

  return revision;
}
