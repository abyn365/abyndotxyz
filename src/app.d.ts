import type { CloudflareBindings } from "./lib/cloudflare";

declare global {
  namespace App {
    interface Platform {
      env: CloudflareBindings;
    }
  }

  interface Window {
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
