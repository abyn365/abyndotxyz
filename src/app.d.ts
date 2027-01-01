import type { CloudflareBindings } from "./lib/cloudflare";

declare global {
  namespace App {
    interface Platform {
      env: CloudflareBindings;
    }
  }

  interface Window {
    onYouTubeIframeAPIReady?: () => void;
    YT?: {
      Player: new (
        container: HTMLElement,
        options: {
          videoId: string;
          playerVars?: Record<string, string | number>;
          events?: {
            onReady?: () => void;
            onStateChange?: (event: { data: number }) => void;
            onAutoplayBlocked?: () => void;
            onError?: () => void;
          };
        }
      ) => {
        cueVideoById(videoId: string | { videoId: string; startSeconds?: number }): void;
        loadVideoById(videoId: string | { videoId: string; startSeconds?: number }): void;
        playVideo(): void;
        pauseVideo(): void;
        seekTo(seconds: number, allowSeekAhead?: boolean): void;
        setVolume(volume: number): void;
        getCurrentTime(): number;
        getDuration(): number;
        destroy(): void;
      };
    };
    turnstile?: {
      render(
        container: HTMLElement,
        options: {
          sitekey: string;
          callback: (token: string) => void;
          "expired-callback"?: () => void;
          "error-callback"?: () => void;
        }
      ): string | number;
      remove(widgetId: string | number): void;
    };
  }
}

export {};
