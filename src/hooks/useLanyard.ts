import { useEffect, useState } from "react";
import { DISCORD_ID } from "../lib/discord";
import { LanyardPresence } from "../@types/discord-status.type";

const LANYARD_SOCKET = "wss://api.lanyard.rest/socket";
const STALE_PRESENCE_TTL_MS = 2 * 60 * 1000;

export function useLanyard(userId: string = DISCORD_ID) {
  const [presence, setPresence] = useState<LanyardPresence | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);
  const [presenceState, setPresenceState] = useState<
    "connecting" | "live" | "stale" | "unavailable"
  >("connecting");

  useEffect(() => {
    let socket: WebSocket | null = null;
    let heartbeat: NodeJS.Timeout | null = null;
    let heartbeatSocket: WebSocket | null = null;
    let fallbackPoll: NodeJS.Timeout | null = null;
    let reconnectTimeout: NodeJS.Timeout | null = null;
    let reconnectAttempts = 0;
    let disposed = false;
    let pollInFlight = false;
    let hasSuccessfulPresence = false;
    let lastSuccessfulAt = 0;

    const applyPresence = (
      data: LanyardPresence,
      source: "socket" | "poll"
    ) => {
      if (!data || typeof data.discord_status !== "string") return false;

      hasSuccessfulPresence = true;
      lastSuccessfulAt = Date.now();
      setPresence(data);
      setLastUpdatedAt(lastSuccessfulAt);
      setPresenceState("live");
      setLoading(false);

      if (source === "socket" && fallbackPoll) {
        clearInterval(fallbackPoll);
        fallbackPoll = null;
      }
      if (source === "socket") {
        reconnectAttempts = 0;
        if (reconnectTimeout) clearTimeout(reconnectTimeout);
        reconnectTimeout = null;
      }

      return true;
    };

    const fetchStatus = async () => {
      if (pollInFlight || disposed) return;
      pollInFlight = true;
      try {
        const statusRes = await fetch(
          `https://api.lanyard.rest/v1/users/${userId}`,
          { signal: AbortSignal.timeout(25000) }
        );
        const { success, data } = await statusRes.json();
        if (!statusRes.ok || !success || !applyPresence(data, "poll")) {
          throw new Error("Lanyard returned no current presence.");
        }
      } catch (error) {
        console.error("Failed to fetch activity data:", error);
        const stillRecent =
          hasSuccessfulPresence &&
          Date.now() - lastSuccessfulAt < STALE_PRESENCE_TTL_MS;
        if (stillRecent) {
          setPresenceState("stale");
        } else {
          setPresence(null);
          setPresenceState("unavailable");
        }
        setLoading(false);
      } finally {
        pollInFlight = false;
      }
    };

    const startPolling = () => {
      const stillRecent =
        hasSuccessfulPresence &&
        Date.now() - lastSuccessfulAt < STALE_PRESENCE_TTL_MS;
      setPresenceState(stillRecent ? "stale" : "connecting");
      if (fallbackPoll) return;

      void fetchStatus();
      fallbackPoll = setInterval(fetchStatus, 30000);
    };

    const scheduleReconnect = () => {
      if (disposed || reconnectTimeout) return;
      startPolling();
      const delay = Math.min(1000 * 2 ** Math.min(reconnectAttempts, 6), 60000);
      reconnectAttempts = Math.min(reconnectAttempts + 1, 6);
      reconnectTimeout = setTimeout(() => {
        reconnectTimeout = null;
        connect();
      }, delay);
    };

    const connect = () => {
      if (disposed) return;
      try {
        const connection = new WebSocket(LANYARD_SOCKET);
        socket = connection;

        connection.addEventListener("message", (event) => {
          if (socket !== connection) return;
          try {
            const payload = JSON.parse(event.data);

            if (payload.op === 1) {
              const heartbeatInterval = payload.d?.heartbeat_interval ?? 30000;
              if (heartbeat) clearInterval(heartbeat);
              heartbeatSocket = connection;
              heartbeat = setInterval(() => {
                if (connection.readyState === WebSocket.OPEN) {
                  connection.send(JSON.stringify({ op: 3 }));
                }
              }, heartbeatInterval);

              connection.send(
                JSON.stringify({ op: 2, d: { subscribe_to_id: userId } })
              );
              return;
            }

            if (
              payload.op === 0 &&
              ["INIT_STATE", "PRESENCE_UPDATE"].includes(payload.t)
            ) {
              applyPresence(payload.d, "socket");
            }
          } catch (e) {
            console.error("Failed to parse Lanyard WS message:", e);
          }
        });

        connection.addEventListener("error", (e) => {
          if (socket !== connection) return;
          console.error("Lanyard socket error:", e);
          scheduleReconnect();
          connection.close();
        });

        connection.addEventListener("close", () => {
          if (heartbeatSocket === connection) {
            if (heartbeat) clearInterval(heartbeat);
            heartbeat = null;
            heartbeatSocket = null;
          }
          if (socket === connection) {
            socket = null;
            scheduleReconnect();
          }
        });
      } catch (error) {
        console.error("Failed to connect to Lanyard websocket:", error);
        scheduleReconnect();
      }
    };

    connect();

    return () => {
      disposed = true;
      if (heartbeat) clearInterval(heartbeat);
      heartbeatSocket = null;
      if (fallbackPoll) clearInterval(fallbackPoll);
      if (reconnectTimeout) clearTimeout(reconnectTimeout);
      socket?.close();
    };
  }, [userId]);

  return { presence, loading, presenceState, lastUpdatedAt };
}
