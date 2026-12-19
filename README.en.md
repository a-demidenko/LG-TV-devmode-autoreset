<div align="center">

<img src="docs/images/banner.webp" alt="LG-TV-devmode-autoreset" width="100%">

# LG TV Developer Mode — auto-renewal

A Cloudflare Worker that renews the Developer Mode session on non-rooted LG webOS TVs on a schedule.

[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-F38020?logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/workers/)
[![LG webOS](https://img.shields.io/badge/LG-webOS-A50034?logo=lg&logoColor=white)](https://webostv.developer.lge.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

🇷🇺 [Русский](README.md) · 🇬🇧 **English** · 🇨🇳 [中文](README.zh-CN.md)

</div>

---

LG Developer Mode is enabled for a limited time. When the session time runs out, the TV disables the mode after a
reboot and removes the apps installed in it ([LG documentation](https://webostv.developer.lge.com/develop/getting-started/developer-mode-app)).
Once a week the Worker sends the same request as the *Extend* button in the Developer Mode app — for all TVs at once.

## How it works

- **On schedule (Cron)** — for every `TOKEN_TV*` variable:
  `GET https://developer.lge.com/secure/ResetDevModeSession.dev?sessionToken=<token>`, all TVs in parallel,
  15 s timeout.
- **Success** — HTTP 2xx and `"result": "success"` in the response. Any failure, or no tokens at all, makes the Cron
  run fail; it is visible in the Worker metrics.
- **Log** — per TV: variable name, HTTP status, error category (`lg_rejected`, `invalid_json`, `timeout`,
  `network`). Tokens and response text are never logged.
- **An HTTP request to the Worker** only reports the configuration and renews nothing:

  ```json
  { "ok": true, "configured_tvs": 3, "reset_performed": false }
  ```

## What you need

1. **Developer Mode on the TV** — the *Developer Mode* app from the LG Content Store and an
   [LG Developer](https://webostv.developer.lge.com/develop/getting-started/developer-mode-app) account.
2. **The session token of each TV:**
   - the terminal in [webOS Dev Manager](https://github.com/webosbrew/dev-manager-desktop): `cat /var/luna/preferences/devmode_enabled`;
   - [webOS CLI](https://webostv.developer.lge.com/develop/tools/cli-introduction), where `tv` is the device name from `ares-setup-device`:
     `ares-novacom --device tv --run "cat /var/luna/preferences/devmode_enabled"`.
3. **Apps to install** — optional:
   - [webOS Dev Manager](https://github.com/webosbrew/dev-manager-desktop) — installs `.ipk` on a non-rooted TV;
   - [Homebrew Channel](https://github.com/webosbrew/webos-homebrew-channel) — unofficial app store for webOS;
   - community app catalogue — [webosbrew.org](https://www.webosbrew.org/).

## Deploy

### 1. Cloudflare dashboard

1. *Workers & Pages → Create* → *Hello World* → name `lg-tv-devmode-reset` → *Deploy*.
2. *Edit code* → paste [`worker.js`](worker.js) → *Deploy*.
3. *Settings → Variables and Secrets* → one secret per TV: `TOKEN_TV1`, `TOKEN_TV2`, … (type **Secret**).
4. *Settings → Triggers → Cron Triggers* → *Add* → e.g. `1 21 * * sun` (Sunday, 21:01 UTC).

A deploy from Git overwrites changes made in the dashboard.

### 2. Wrangler

Node.js 22.19+. Set your own `account_id` in [`wrangler.toml`](wrangler.toml) or delete the line.

```bash
git clone https://github.com/a-demidenko/LG-TV-devmode-autoreset.git
cd LG-TV-devmode-autoreset
npm ci
npx wrangler login
npx wrangler secret put TOKEN_TV1      # repeat for each TV
npx wrangler deploy                    # Cron comes from wrangler.toml
```

### 3. GitHub Actions

On push to `main`, [`deploy.yml`](.github/workflows/deploy.yml) runs the tests and `wrangler deploy` when
`worker.js`, `wrangler.toml`, `package.json` or `package-lock.json` change. Requires the repository secret
`CLOUDFLARE_API_TOKEN` (token template **Edit Cloudflare Workers**). Manual run: *Actions → Run workflow*, from `main` only. The
`TOKEN_TV*` secrets are set once in Cloudflare; deploys keep them.

## Checks

- Tests (no network, `fetch` is mocked): `npm test`.
- Open the Worker URL — `configured_tvs` equals the number of TVs.
- Renewal result — *Workers & Pages → lg-tv-devmode-reset → Observability → Logs* after a Cron run.

## Limitations

- Unofficial method: webOS Dev Manager sends the same request, but LG may change it without notice.
- Developer Mode must be enabled on the TV by hand; the Worker only renews a running session.
- If Developer Mode is enabled again, the token may change — update the secret.

## License

[MIT](LICENSE)
