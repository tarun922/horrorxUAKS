# Troubleshooting and errors

Start here, in this order:

1. `node bin/uaks.js doctor` checks Node, the master key, storage, Firebase and `cloudflared`.
2. The **Recent requests** table on the Overview page. A red line under a request says why it failed.
3. **Routes, Try** on the route that fails. It shows every attempt.
4. **Providers, Test** on a key you suspect.

## What your agent sees

| Response | Meaning | What to do |
|---|---|---|
| 401 `missing_api_key` or `invalid_api_key` | No client key, a wrong key, or the client is switched off. | Use an active `hx-...` key from the Clients page. |
| 403 `model_not_allowed` | This client key is limited to certain models. | Edit the client or use another key. |
| 404 `model_not_found` | UAKS does not know that model name. | Use a route name or `provider/model`, or set a fallback route in Settings. |
| 429 `all_keys_rate_limited` | Every key for that route is limited. It includes `Retry-After`. | Wait, add keys, or add another provider to the route. |
| 429 `client_rate_limited` | This client key hit its per-minute limit. | Raise the limit on the Clients page. |
| 503 `no_upstream_available` | Nothing is usable right now: all keys are off or cooling down. | Check the Providers page for disabled keys. |
| 400 `content_rejected` | Every provider tried refused the input on safety grounds. The error names them and quotes the reason. | Change the prompt, or put a provider with a looser filter first. Do not retry the same text. |
| 502 `all_upstreams_failed` | Every attempt failed. The error lists which provider and status. | Open the Recent requests row and use **Show all attempts**. |
| An upstream 4xx on a single model | The provider rejected the request itself. | The provider's message is passed through. Fix the request. |

## In the UI and CLI

| Problem | Fix |
|---|---|
| `input rejected by content safety screening` (or "content policy", "sensitive content") | **A provider's own safety filter refused the text.** UAKS has no content filter. On the Overview page, open the request's **Show all attempts**: it names the provider that said it. UAKS tries the next provider in the route, and if every provider refuses it returns `400 content_rejected`, which agents should not retry, because the same text gets the same answer. Fix it by changing or shortening the prompt (coding agents send large prompts, and a filter can trip on a single phrase or file), by putting a provider with a looser filter first, or by removing the strict provider from that route. A refusal never disables a key or cools a provider down. |
| A provider answers **404** | The base URL is wrong. Compare it with the provider's docs and edit it. It must end just before `/chat/completions`. |
| **Test** says there is no model list endpoint | Normal for some providers (Perplexity, for example). Type model names by hand. |
| A key shows **Disabled (HTTP 401)** | The provider rejected it: revoked, mistyped, or the wrong kind of key (for example a Coding Plan key on the general endpoint). Add the right key and delete the old one. |
| `A provider key could not be decrypted` | The master key is wrong, or a provider's base URL was changed outside UAKS. Use the original master key, or re-add the keys. |
| `UAKS_MASTER_KEY does not match the vault` | You started with a different master key than the one that created the vault. |
| `UAKS_MASTER_KEY is required with Firebase sync` | Run `node bin/uaks.js init`, and use the same value on every machine. |
| `UAKS_REQUIRE_FIREBASE=1 is set, but Firebase is not configured` | Configure Firebase (see [Firebase sync](firebase.md)) or unset the variable. |
| Everything disappeared after I switched to Firebase | Firebase is a separate, empty vault. Your keys are still in the local vault. UAKS imports them on start when Firebase is empty, or use **Settings, Import into Firebase**, or run `node bin/uaks.js migrate`. See [Firebase sync](firebase.md). |
| A local vault exists but "could not be unlocked" | It was made with another master key. Set `UAKS_LOCAL_MASTER_KEY` to that key and import again. |
| Streaming through the tunnel stops after about 100 seconds | The connection sat idle. Keep-alive is on by default (15 s, Settings). If you turned it off, set it back. |
| A stream returned `200` and then an error event | The request failed after keep-alive had started, so the status was already sent. The event holds the error. |
| `Could not reach Firebase within 20 s` | No internet, the wrong project, or Firestore is not created yet. |
| `PERMISSION_DENIED` from Firebase | The service account belongs to another project, or the Firestore API is not enabled. |
| `Firebase did not confirm the write` | Firebase cannot read the document back. Nothing was saved. Run `node bin/uaks.js verify`. |
| `firebase-admin` is missing | Run `npm install firebase-admin`. |
| `cloudflared not found` | Run `node bin/uaks.js tunnel install`. |
| The tunnel keeps restarting | The Overview page shows the last error. Often there is no internet or Cloudflare is unreachable. |
| The tunnel address keeps changing | You are on a quick tunnel. Use a named tunnel. |
| Port already in use | `node bin/uaks.js start --port 8788`. |
| The UI will not open through the tunnel | By design. Open it on the machine that runs UAKS. |
| Eight wrong admin tokens | Locked out for five minutes. Wait. |
| The base URL still contains `{ACCOUNT_ID}` | Replace the placeholder with your real value (Cloudflare presets need this). |

## Keys keep getting disabled or cooling down

- A **cooling down** key is working as designed. The countdown shows when it is used again.
- A key **disabled by HTTP 401** was rejected by the provider. Check it on the provider's site.
- Rate limits are often per model. UAKS cools a key down for one model first, so it can still serve others.
- If every key of a provider is limited constantly, add more keys, add another provider to the route, or use **Spread** so load is shared.

## Slow first token

- Lower **Wait for the first response** in Settings so a slow provider is abandoned sooner.
- Put your fastest provider first in the route.
- Check **Took** in the Recent requests table to see which provider is slow.

## Still stuck?

Open an issue and include: the output of `node bin/uaks.js doctor`, the failing row from Recent requests, and your UAKS version. **Remove any key before pasting.** See [Contributing](../CONTRIBUTING.md).
