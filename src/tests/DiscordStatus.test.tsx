import { afterEach, describe, expect, it } from "bun:test";
import { cleanup, render, screen } from "@testing-library/react";
import type { StatusData } from "../@types/discord-status.type";
import DiscordStatus from "../components/Misc/DiscordStatus.misc";

afterEach(cleanup);

describe("DiscordStatus", () => {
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
