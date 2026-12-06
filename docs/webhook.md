# Discord webhook notifications

The site can send notifications to a Discord webhook. Set `DISCORD_WEBHOOK_URL` as a Worker secret to enable them. The deployment setup command offers this optional secret; local development can set it in `.env`.

If the variable is missing, the app skips webhook notifications.

## Events

The site sends notifications for:

- New blog comments.
- New visitor registrations.
- New guestbook entries and replies.
- Failed admin or visitor logins after the fourth attempt in the current one-hour window.

Login counters expire after one hour and clear after a successful login. Notifications can contain usernames, message text, and the request IP address. Use a webhook channel with access limited to people who should see that information.

## Configure locally

```env
DISCORD_WEBHOOK_URL="https://discord.com/api/webhooks/<webhook-id>/<webhook-token>"
```

Treat the complete webhook URL as a secret. Do not commit it or paste it into public logs.
