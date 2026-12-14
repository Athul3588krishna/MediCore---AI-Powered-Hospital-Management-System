import { useEffect, useRef } from "react";

/**
 * Subscribe to real-time backend domain events over WebSocket (/ws).
 */
export function useRealtime(onEvent) {
  const callbackRef = useRef(onEvent);
  callbackRef.current = onEvent;

  useEffect(() => {
    const token = localStorage.getItem("medicore_token");
    if (!token) return undefined;

    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = `${protocol}//${window.location.host}/ws?token=${encodeURIComponent(token)}`;
    let socket;
    let closedByCleanup = false;

    try {
      socket = new WebSocket(wsUrl);
      socket.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data);
          if (parsed?.type && parsed.type !== "connected") {
            callbackRef.current?.(parsed);
          }
        } catch {
          // Ignore malformed frame
        }
      };
    } catch {
      return undefined;
    }

    return () => {
      closedByCleanup = true;
      if (socket && closedByCleanup && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
        socket.close();
      }
    };
  }, []);
}
