# The web UI

The dashboard is served by the gateway itself at `/ui/`, for example <http://127.0.0.1:8787/ui/>. It needs no build step and makes no outside requests. Sign in with the admin token (`UAKS_ADMIN_TOKEN`).

![The Overview page: endpoint, key counts, live pulse line and recent requests](images/overview.png)

Provider keys are never sent to the browser. The UI sees only the last four characters of each.

## Overview

- Your **unified endpoint**: the local address, plus the public tunnel address when a tunnel is running. Each has a Copy button.
- How many keys are ready, cooling down and disabled.
- A **pulse line** across the top. It draws a beat for every second that served requests, and shows errors in red. It is a live view of traffic.
- A **recent requests** table: time, client, the model asked for, who answered, status, duration and tries. A failed request shows why on the line below.

If your keys are only on this computer (not in Firebase) a note says so.

## Providers

![The Providers page with expanded key tables](images/providers.png)

A row per provider. Open it to see its keys.

- **Add provider**: choose from 52 presets, grouped by kind. The note under the list says where to get a key, whether it has a free tier, and whether the base URL was checked against the provider's docs.
- **Add keys**: paste many at once, one per line. Duplicates are skipped.
- **Test** a key: a cheap live check against the provider's model list.
- **Turn off** or **Remove** a key.
- **Refresh models**: asks the provider which models it serves.
- **Edit**: name, base URL, authentication style, extra headers, a manual model list, and request fields to drop.

Key states:

| State | Meaning |
|---|---|
| Active | Will be used. |
| Cooling down 1:25 | The provider limited it. UAKS skips it until the timer ends. |
| Disabled | Switched off by you, or the provider rejected it (HTTP 401). |

![The Add provider dialog](images/add-provider.png)

## Routes

![The Routes page](images/routes.png)

Build fallback chains. Each route has a strategy (**Try targets in order** or **Spread requests across targets**) and an ordered list of targets (a provider and a model name). Press **Try** to send a test message and see every attempt. See [Routes](routes.md).

## Clients

The keys your agents use. Create one per agent, set an optional per-minute limit and allowed models, turn it off, remove it. A new key is shown **once**, in a dialog with a Copy button.

## Connect an agent

Ready-made snippets for curl, Python, Node.js, environment variables and Buddy, filled with your real address. Choose between the local and public address.

## Settings

![The Settings page with sync status](images/settings.png)

| Setting | Meaning |
|---|---|
| How to pick a key | The key strategy. |
| Keys to try per provider | How many keys to try before moving to the next target. |
| Wait for the first response | Timeout for the first byte, in seconds. |
| Wait for a full reply | Timeout for non-streaming replies, in seconds. |
| Route for unknown model names | The fallback route. |
| Browser origins allowed | CORS for browser-based callers. |

The **Sync** panel shows where your keys live. **Verify where my keys are stored** reads them back from Firebase and shows a table proving each one is encrypted and decryptable. See [Firebase sync](firebase.md).

![The storage verification dialog](images/verify.png)

## On a phone

The layout adapts to small screens: the navigation becomes a scrolling bar and tables scroll sideways.

## Local only while a tunnel is on

Through a Cloudflare tunnel the UI and admin API answer **only local requests**. Open the UI on the machine that runs UAKS. To manage it remotely anyway, set `UAKS_ADMIN_VIA_TUNNEL=1` and use a long admin token. See [Cloudflare tunnel](cloudflare-tunnel.md).
