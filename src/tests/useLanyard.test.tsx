import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { useLanyard } from "../hooks/useLanyard";

type Listener = (event: { data?: string }) => void;

class MockWebSocket {
  readyState = 1;
  listeners = new Map<string, Listener[]>();

  addEventListener(type: string, listener: Listener) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }

  send() {}

  close() {}

  sendMessage(payload: unknown) {
    for (const listener of this.listeners.get("message") ?? []) {
      listener({ data: JSON.stringify(payload) });
    }
  }

  closeConnection() {
    this.readyState = 3;
    for (const listener of this.listeners.get("close") ?? []) {
      listener({});
    }
  }
}

const sockets: MockWebSocket[] = [];
const webSocketDescriptor = Object.getOwnPropertyDescriptor(
  globalThis,
  "WebSocket"
);
const originalDateNow = Date.now;
const originalFetch = globalThis.fetch;
const originalSetInterval = globalThis.setInterval;
const originalConsoleError = console.error;

beforeEach(() => {
  sockets.length = 0;
  Object.defineProperty(globalThis, "WebSocket", {
    configurable: true,
    value: class extends MockWebSocket {
      constructor() {
        super();
        sockets.push(this);
      }
    },
  });
});

afterEach(() => {
  cleanup();
  Date.now = originalDateNow;
  globalThis.fetch = originalFetch;
  globalThis.setInterval = originalSetInterval;
  console.error = originalConsoleError;
  if (webSocketDescriptor) {
    Object.defineProperty(globalThis, "WebSocket", webSocketDescriptor);
  }
});

describe("useLanyard", () => {
  it("marks an offline websocket presence live and refreshes its timestamp", () => {
    const { result } = renderHook(() => useLanyard("test-user"));
    const firstUpdate = Date.UTC(2026, 11, 6, 15, 0);
    const nextUpdate = Date.UTC(2026, 11, 6, 16, 0);

    Date.now = () => firstUpdate;
    act(() => {
      sockets[0].sendMessage({
        op: 0,
        t: "INIT_STATE",
        d: { discord_status: "offline", activities: [], spotify: null },
      });
    });

    expect(result.current.presenceState).toBe("live");
    expect(result.current.presence?.discord_status).toBe("offline");
    expect(result.current.lastUpdatedAt).toBe(firstUpdate);

    Date.now = () => nextUpdate;
    act(() => {
      sockets[0].sendMessage({
        op: 0,
        t: "PRESENCE_UPDATE",
        d: { discord_status: "offline", activities: [], spotify: null },
      });
    });

    expect(result.current.presenceState).toBe("live");
    expect(result.current.lastUpdatedAt).toBe(nextUpdate);
  });

  it("marks failed initial polling unavailable", async () => {
    globalThis.fetch = (async () =>
      ({
        ok: false,
        json: async () => ({ success: false }),
      }) as Response) as unknown as typeof fetch;
    console.error = () => {};
    const { result } = renderHook(() => useLanyard("test-user"));

    act(() => sockets[0].closeConnection());
    await waitFor(() => {
      expect(result.current.presenceState).toBe("unavailable");
      expect(result.current.loading).toBe(false);
    });
  });

  it("reconnects after a closed socket while using fallback polling", async () => {
    globalThis.fetch = (async () =>
      ({
        ok: false,
        json: async () => ({ success: false }),
      }) as Response) as unknown as typeof fetch;
    console.error = () => {};
    const { result } = renderHook(() => useLanyard("test-user"));

    act(() => sockets[0].closeConnection());
    await waitFor(() => {
      expect(result.current.presenceState).toBe("unavailable");
      expect(result.current.loading).toBe(false);
    });
    await waitFor(
      () => {
        expect(sockets).toHaveLength(2);
      },
      { timeout: 3000 }
    );
  });

  it("clears the last known presence after repeated failures exceed its stale lifetime", async () => {
    let pollCallback: (() => void) | null = null;
    const firstUpdate = originalDateNow();
    globalThis.setInterval = ((handler, timeout, ...args) => {
      if (timeout === 30000) {
        pollCallback = handler as () => void;
        return originalSetInterval(() => {}, 30000);
      }
      return originalSetInterval(handler, timeout, ...args);
    }) as typeof setInterval;
    globalThis.fetch = (async () =>
      ({
        ok: false,
        json: async () => ({ success: false }),
      }) as Response) as unknown as typeof fetch;
    console.error = () => {};
    Date.now = () => firstUpdate;

    const { result } = renderHook(() => useLanyard("test-user"));
    act(() => {
      sockets[0].sendMessage({
        op: 0,
        t: "INIT_STATE",
        d: {
          discord_status: "online",
          activities: [{ name: "Minecraft", type: 0 }],
          spotify: null,
        },
      });
      sockets[0].closeConnection();
    });

    await waitFor(() => expect(result.current.presenceState).toBe("stale"));
    expect(result.current.presence?.discord_status).toBe("online");

    await act(async () => {
      Date.now = () => firstUpdate + 2 * 60 * 1000 + 1;
      pollCallback?.();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(result.current.presenceState).toBe("unavailable");
    expect(result.current.presence).toBeNull();
  });

  it("does not start another REST request while a fallback poll is pending", async () => {
    let pollCallback: (() => void) | null = null;
    let resolveFetch!: (response: Response) => void;
    let fetchCalls = 0;
    globalThis.setInterval = ((handler, timeout, ...args) => {
      if (timeout === 30000) {
        pollCallback = handler as () => void;
        return originalSetInterval(() => {}, 30000);
      }
      return originalSetInterval(handler, timeout, ...args);
    }) as typeof setInterval;
    globalThis.fetch = (() => {
      fetchCalls++;
      return new Promise<Response>((resolve) => {
        resolveFetch = resolve;
      });
    }) as unknown as typeof fetch;
    const { result } = renderHook(() => useLanyard("test-user"));

    act(() => sockets[0].closeConnection());
    expect(fetchCalls).toBe(1);
    expect(pollCallback).not.toBeNull();
    act(() => {
      pollCallback?.();
      pollCallback?.();
    });
    expect(fetchCalls).toBe(1);

    await act(async () => {
      resolveFetch(
        new Response(
          JSON.stringify({
            success: true,
            data: { discord_status: "online", activities: [], spotify: null },
          }),
          { status: 200 }
        )
      );
    });
    await waitFor(() => {
      expect(result.current.presence?.discord_status).toBe("online");
    });
  });
});
