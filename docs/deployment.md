# Deployment

How to keep horrorxUAKS running all the time, on a laptop, a notebook, or a server.

## Requirements

- Node.js 18.17 or newer.
- A place to run it: your computer, a small VPS, or a Kaggle/Colab session.
- Optional: [Firebase](firebase.md) for sync, [cloudflared](cloudflare-tunnel.md) for a public address.

There is nothing to build and no database to run.

## Run in the foreground

```bash
node bin/uaks.js start --tunnel
```

Leave it in a terminal. Stop with Ctrl+C.

## Run in the background

**nohup**

```bash
nohup node bin/uaks.js start --tunnel > uaks.log 2>&1 &
```

**pm2**

```bash
pm2 start bin/uaks.js --name uaks -- start --tunnel
pm2 save
```

**systemd** (an example: adjust the paths and user)

```ini
[Unit]
Description=horrorxUAKS
After=network-online.target

[Service]
WorkingDirectory=/opt/horrorx-uaks
EnvironmentFile=/opt/horrorx-uaks/.env
ExecStart=/usr/bin/node bin/uaks.js start --tunnel
Restart=always
User=uaks

[Install]
WantedBy=multi-user.target
```

These examples are not covered by the project's tests.

## Kaggle and Colab

Keep the master key, Firebase credentials and admin token in the platform's secrets, not in the notebook.

```bash
npm install firebase-admin
node bin/uaks.js tunnel install
UAKS_INSTANCE=kaggle node bin/uaks.js start --tunnel
```

Print the public endpoint from the logs and use it from your other machines. With [Firebase sync](firebase.md) your keys and routes are already there.

A notebook session ends eventually. A quick tunnel gets a new address on every start, so anything that stores the address needs updating. A named tunnel avoids that.

## A server

Listen on all interfaces only if you need to:

```bash
UAKS_HOST=0.0.0.0 node bin/uaks.js start
```

Prefer keeping the default `127.0.0.1` and exposing it through a tunnel or a reverse proxy.

**Behind a reverse proxy.** Requests that arrive with proxy headers (`X-Forwarded-For`, `Cf-Connecting-Ip`) are treated as remote, so the web UI and admin API stay local-only. This is deliberate. Use the UI from the server itself (for example over an SSH port forward), or set `UAKS_ADMIN_VIA_TUNNEL=1` with a long admin token.

## What survives a restart

| Survives | Lost |
|---|---|
| Provider keys, routes, client keys, settings | Cooldown timers |
| | The request log |

A restart simply starts with every key available again.

## Backups

- Keep `UAKS_MASTER_KEY` in a password manager.
- With Firebase your configuration already lives in the cloud.
- Without Firebase, back up `~/.horrorx-uaks/vault.json` **together with** the master key. One without the other is useless.

## Updating

Replace the folder with the new version and keep `.env` and your data folder. Read the [changelog](../CHANGELOG.md) first.

## Run several instances

Several machines can share one vault through [Firebase](firebase.md). Give each a name with `UAKS_INSTANCE`.
