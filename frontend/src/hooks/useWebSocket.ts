import { useEffect, useRef, useState } from "react";
import type { ServerEvent } from "../types";

type UseWebSocketOptions = {
  onMessage: (message: ServerEvent) => void;
};

const WS_URL = import.meta.env.VITE_WS_URL ?? "ws://localhost:8000/ws";

export function useWebSocket({ onMessage }: UseWebSocketOptions) {
  const socketRef = useRef<WebSocket | null>(null);
  const onMessageRef = useRef(onMessage);
  const [isConnected, setIsConnected] = useState(false);

  onMessageRef.current = onMessage;

  useEffect(() => {
    let reconnectTimer: number | null = null;
    let shouldReconnect = true;

    const connect = () => {
      const socket = new WebSocket(WS_URL);
      socketRef.current = socket;

      socket.addEventListener("open", () => {
        setIsConnected(true);
      });

      socket.addEventListener("close", () => {
        setIsConnected(false);
        if (shouldReconnect) {
          reconnectTimer = window.setTimeout(connect, 1200);
        }
      });

      socket.addEventListener("message", (event) => {
        try {
          const payload = JSON.parse(event.data) as ServerEvent;
          onMessageRef.current(payload);
        } catch (error) {
          console.error("Failed to parse websocket payload", error);
        }
      });
    };

    connect();

    return () => {
      shouldReconnect = false;
      if (reconnectTimer) {
        window.clearTimeout(reconnectTimer);
      }
      socketRef.current?.close();
      socketRef.current = null;
    };
  }, []);

  return { isConnected };
}
