# Cloudflare tunnel

A public address lets agents on other machines, or hosted tools, reach your horrorxUAKS without opening any port on your router.

```bash
node bin/uaks.js tunnel install     # downloads cloudflared (macOS: brew install cloudflared)
node bin/uaks.js start --tunnel
```

After a few seconds the terminal prints:

```text
Public endpoint  https://something.trycloudflare.com/v1
```

Use that as the base URL. The address also shows on the Overview page.

## Quick tunnel or named tunnel

| | Quick tunnel | Named tunnel |
|---|---|---|
| Needs | Nothing | A Cloudflare account and a domain |
| Address | **New every time you start** | Stable, on your own domain |
| Use for | Testing, notebooks | Anything you rely on |

### Set up a named tunnel

1. In the Cloudflare Zero Trust dashboard create a tunnel and copy its token.
2. Point a public hostname (for example `api.yourdomain.com`) at `http://localhost:8787`.
3. Start with:

   ```bash
   UAKS_TUNNEL_TOKEN=eyJ...  UAKS_PUBLIC_URL=https://api.yourdomain.com  node bin/uaks.js start --tunnel
   ```

## What `uaks` does for you

- Finds `cloudflared` (your `UAKS_CLOUDFLARED` path, the data directory, or your `PATH`).
- Starts it, reads the public address from its output and shows it.
- Restarts it if it exits, with a growing delay up to 30 seconds.
- With [Firebase sync](firebase.md) it publishes the address so your other machines can see it (**Settings, Gateways sharing this vault**).

`node bin/uaks.js tunnel install` downloads the official binary from Cloudflare's GitHub releases for Linux and Windows. On macOS use `brew install cloudflared`.

## What is exposed

Only the API. Every call needs a client key, so knowing the address is not enough to use your providers.

While a tunnel is on, **the web UI and admin API answer only local requests.** Requests that arrive through Cloudflare carry the `Cf-Connecting-Ip` header and get a 404 (UI) or 403 (admin API). Open the UI on the machine that runs UAKS.

To manage it remotely anyway, set `UAKS_ADMIN_VIA_TUNNEL=1` and use a long admin token. Eight wrong admin tokens from one address lock it out for five minutes.

Good practice:

- one client key per agent, so you can revoke one,
- a per-minute limit on keys you hand to other people,
- a named tunnel if the address ends up in other people's configuration.

## Troubleshooting

| Problem | Fix |
|---|---|
| `cloudflared not found` | `node bin/uaks.js tunnel install`, or install it yourself and set `UAKS_CLOUDFLARED`. |
| Tunnel keeps restarting | The Overview page shows the last error. Often there is no internet, or Cloudflare's service is unreachable from your network. |
| The address keeps changing | You are on a quick tunnel. Use a named tunnel. |
| The UI will not open through the tunnel | By design. Open it on the machine that runs UAKS. |
| An editor cannot reach `127.0.0.1` | It calls from the vendor's servers. Use the public address. |
