import { mock, describe, expect, it, beforeEach, afterEach } from "bun:test";
import { render, screen, waitFor } from '@testing-library/react';
import TimeWeather, {
  getAwakeStatusText,
  shouldShowAwakeStatus,
} from '../components/TimeWeather';
import {
  describeDiscordActivity,
  hasActiveDiscordActivity,
} from '../lib/discord';

const sample = {
  time: '2026-06-16T17:45',
  temperature: 26,
  feelsLike: 30,
  weatherCode: 800,
  weatherDescription: 'Clear sky',
  isDay: false,
  city: 'Jakarta',
  country: 'Indonesia',
  timezone: 'Asia/Jakarta',
  locationUpdatedAt: '2026-06-16T17:45:00.000Z',
};

describe('TimeWeather', () => {
  let originalFetch: typeof fetch;

  beforeEach(() => {
    originalFetch = global.fetch;
    // mock fetch
    global.fetch = mock(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve(sample),
      } as Response)
    ) as unknown as typeof fetch;
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('overrides sleeping hours for active Discord activities', () => {
    const active = hasActiveDiscordActivity({
      activities: [{ name: 'Playing a game', type: 0 }],
      spotify: null,
    });

    expect(shouldShowAwakeStatus(2, active)).toBe(true);
    expect(shouldShowAwakeStatus(2, false)).toBe(false);
    expect(getAwakeStatusText(2, active)).toBe("I'm doing something on Discord.");
    expect(getAwakeStatusText(2, active, "playing a game")).toBe(
      "I'm on Discord, playing a game."
    );
    expect(getAwakeStatusText(14, active, "playing a game")).toBe(
      "I'm on Discord, playing a game."
    );
    expect(getAwakeStatusText(2, false)).toBe("I'm probably asleep right now.");
    expect(
      hasActiveDiscordActivity({
        activities: [{ name: 'Custom Status', type: 4 }],
        spotify: null,
      })
    ).toBe(false);
  });

  it('treats Spotify listening as an active Discord activity', () => {
    const presence = {
      activities: [],
      spotify: {
        album: 'Album',
        album_art_url: '',
        artist: 'Artist',
        song: 'Song',
      },
    };
    expect(
      hasActiveDiscordActivity(presence)
    ).toBe(true);
    expect(describeDiscordActivity(presence)).toBe('listening to Song');
  });

  it('describes the active Discord activity in the awake tooltip', () => {
    expect(
      describeDiscordActivity({
        activities: [{ name: 'YouTube', type: 3 }],
        spotify: null,
      })
    ).toBe('watching YouTube');
    expect(
      describeDiscordActivity({
        activities: [{ name: 'Kindle', type: 0 }],
        spotify: null,
      })
    ).toBe('reading on Kindle');
    expect(
      describeDiscordActivity({
        activities: [{ name: 'Minecraft', type: 0 }],
        spotify: null,
      })
    ).toBe('playing Minecraft');
    expect(
      describeDiscordActivity({
        activities: [{ name: null as unknown as string, type: 0 }],
        spotify: null,
      })
    ).toBeNull();
  });

  it("describes multiple active activities without hiding Spotify", () => {
    expect(
      describeDiscordActivity({
        activities: [
          { name: "Minecraft", type: 0 },
          { name: "YouTube", details: "Video title", type: 3 },
          { name: "Spotify", type: 2 },
        ],
        spotify: {
          album: "Album",
          album_art_url: "",
          artist: "Artist",
          song: "Song",
        },
      })
    ).toBe("playing Minecraft and watching Video title and listening to Song");
  });

  it('renders moon for time and weather when API reports isDay false (night)', async () => {
    render(<TimeWeather />);

    // wait for mounted and fetch to settle
    await waitFor(() => expect(screen.getByTestId('time-icon')).toBeInTheDocument());

    const timeIcon = screen.getByTestId('time-icon');

    // when night, status icon uses 'text-indigo-300' class
    expect(timeIcon).toHaveClass('text-indigo-300');

    // WeatherIcon should be Moon/Cloud when code 800 and isDay false -> we expect no 'text-amber-400'
    expect(timeIcon).not.toHaveClass('text-amber-400');
  });

  it('keeps location tooltip accessible and constrained to mobile width', async () => {
    render(<TimeWeather />);

    const location = await screen.findByRole('button', { name: 'Jakarta' });
    expect(location).toHaveAttribute('aria-describedby', 'location-tooltip');
    expect(location.parentElement).toHaveClass('relative', 'inline-flex');
    expect(location.parentElement).toContainElement(
      document.getElementById('location-tooltip')
    );
    expect(document.getElementById('location-tooltip')).toHaveClass(
      'max-w-[calc(100vw-2rem)]',
      'whitespace-normal'
    );

    location.focus();
    expect(document.activeElement).toBe(location);
  });
});
