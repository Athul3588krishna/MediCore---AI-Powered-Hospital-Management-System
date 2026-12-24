import { useEffect, useRef } from "react";
import api from "../services/api";

const MAX_RETRIES = 6;

/**
 * Subscribe to real-time backend domain events using short-lived WS tickets with
 * exponential-backoff reconnection and graceful SSE fallback.
 */
export function useRealtime(onEvent) {
  const callbackRef = useRef(onEvent);
  callbackRef.current = onEvent;

  useEffect(() => {
    const token = localStorage.getItem("medicore_token");
    if (!token) return undefined;

    let cancelled = false;
    let socket = null;
    let sseAbort = null;
    let retryTimer = null;
    let attempt = 0;

    const handleMessage = (rawData) => {
      try {
        const parsed = JSON.parse(rawData);
        if (parsed?.type && parsed.type !== "connected") {
          callbackRef.current?.(parsed);
        }
      } catch {
        // Ignore malformed frame
      }
    };

    const startSseFallback = async () => {
      if (cancelled) return;
      sseAbort = new AbortController();
      const base = (import.meta.env.VITE_API_URL || "/api").replace(/\/$/, "");
      try {
        const res = await fetch(`${base}/events/stream`, {
          headers: { Authorization: `Bearer ${localStorage.getItem("medicore_token") || ""}` },
          signal: sseAbort.signal,
        });
        if (!res.ok || !res.body) return;
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        while (!cancelled) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const parts = buffer.split("\n\n");
          buffer = parts.pop() || "";
          for (const part of parts) {
            const line = part.split("\n").find((l) => l.startsWith("data: "));
            if (line) handleMessage(line.slice(6));
          }
        }
      } catch {
        // Connection aborted or offline
      }
    };

    const scheduleReconnect = () => {
      if (cancelled) return;
      attempt += 1;
      if (attempt > MAX_RETRIES) {
        startSseFallback();
        return;
      }
      const delayMs = Math.min(1000 * 2 ** (attempt - 1), 15000);
      retryTimer = setTimeout(connectWs, delayMs);
    };

    const connectWs = async () => {
      if (cancelled || !localStorage.getItem("medicore_token")) return;
      try {
        const res = await api.post("/auth/ws-ticket");
        const ticket = res.data?.ticket;
        if (cancelled || !ticket) {
          scheduleReconnect();
          return;
        }
        const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
        const wsUrl = `${protocol}//${window.location.host}/ws?ticket=${encodeURIComponent(ticket)}`;
        socket = new WebSocket(wsUrl);
        socket.onopen = () => {
          attempt = 0;
        };
        socket.onmessage = (event) => handleMessage(event.data);
        socket.onclose = () => {
          if (!cancelled) scheduleReconnect();
        };
        socket.onerror = () => {
          if (socket && socket.readyState === WebSocket.OPEN) {
            socket.close();
          }
        };
      } catch {
        scheduleReconnect();
      }
    };

    connectWs();

    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
      if (sseAbort) sseAbort.abort();
      if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
        socket.close();
      }
    };
  }, []);
}
