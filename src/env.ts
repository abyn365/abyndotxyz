import { defineEnvVars } from "@sveltejs/kit/env";

export const variables = defineEnvVars({
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: {
    public: true,
    schema: (value) => value ?? "",
  },
});
