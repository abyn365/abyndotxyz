import { afterEach, describe, expect, it } from "bun:test";
import { cleanup, render, screen } from "@testing-library/react";
import type { StatusData } from "../@types/discord-status.type";
import DiscordStatus from "../components/Misc/DiscordStatus.misc";

afterEach(cleanup);

describe("DiscordStatus", () => {
  it("distinguishes a live offline presence from no activity", () => {
    render(
      <DiscordStatus
        status={{}}
        discordStatus="offline"
        presenceState="live"
        presenceUpdatedAt={Date.UTC(2026, 11, 6, 16, 0)}
      />
    );

    expect(screen.getByText("Offline on Discord.")).toBeInTheDocument();
    expect(screen.getByText("Live")).toBeInTheDocument();
    expect(
      screen.queryByText("Not doing anything right now.")
    ).not.toBeInTheDocument();
  });

  it("distinguishes unavailable data from a stale offline snapshot", () => {
    const { rerender } = render(
      <DiscordStatus status={null} presenceState="unavailable" />
    );

    expect(screen.getByText("Could not verify Discord status.")).toBeInTheDocument();
    expect(screen.getByText("Presence unavailable")).toBeInTheDocument();
    expect(
      screen.queryByText("Not doing anything right now.")
    ).not.toBeInTheDocument();

    rerender(
      <DiscordStatus
        status={{}}
        discordStatus="offline"
        presenceState="stale"
        presenceUpdatedAt={Date.UTC(2026, 11, 6, 15, 0)}
      />
    );

    expect(screen.getByText("Last reported offline on Discord.")).toBeInTheDocument();
    expect(screen.getByText("Presence stale")).toBeInTheDocument();
    expect(screen.getByText("Last updated", { exact: false })).toBeInTheDocument();
  });

  it("shows a newer timestamp when fresh presence arrives", () => {
    const firstUpdate = Date.UTC(2026, 11, 6, 15, 0);
    const nextUpdate = Date.UTC(2026, 11, 6, 16, 0);
    const { container, rerender } = render(
      <DiscordStatus
        status={{}}
        discordStatus="offline"
        presenceState="live"
        presenceUpdatedAt={firstUpdate}
      />
    );

    expect(container.querySelector("time")?.getAttribute("datetime")).toBe(
      new Date(firstUpdate).toISOString()
    );

    rerender(
      <DiscordStatus
        status={{}}
        discordStatus="offline"
        presenceState="live"
        presenceUpdatedAt={nextUpdate}
      />
    );

    expect(container.querySelector("time")?.getAttribute("datetime")).toBe(
      new Date(nextUpdate).toISOString()
    );
  });

  it("renders live progress for provided video and Spotify timestamps", () => {
    const now = Date.now();
    const status: StatusData = {
      activity: {
        name: "Video player",
        type: 3,
        details: "A video",
        timestamps: { start: now - 30_000, end: now + 30_000 },
      },
      spotify: {
        album: "Album",
        albumArtUrl: "",
        artist: "Artist",
        song: "Song",
        timestamps: { start: now - 30_000, end: now + 30_000 },
      },
    };

    render(<DiscordStatus status={status} />);

    for (const name of ["Activity progress", "Track progress"]) {
      const progress = screen.getByRole("progressbar", { name });
      const value = Number(progress.getAttribute("aria-valuenow"));
      expect(value).toBeGreaterThan(0);
      expect(value).toBeLessThan(60_000);
      expect(progress).toHaveAttribute("aria-valuemax", "60000");
    }
    expect(screen.getAllByText(/\d+:\d{2} \/ 1:00/)).toHaveLength(2);
  });
});
