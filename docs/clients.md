# Client keys

A **client key** is what an agent uses to call horrorxUAKS. It starts with `hx-`. Your real provider keys stay on the server, so you can hand a client key to any agent, share one with a friend, and revoke it later without touching anything else.

## Create one

**Clients**, then **New client key** (or `node bin/uaks.js client new "Buddy on laptop"`).

| Field | Meaning |
|---|---|
| Name | Shown in the request log. Name it after the agent. |
| Requests per minute | Optional limit. Empty or `0` means no limit. |
| Allowed models or routes | Optional patterns, one per line. `*` is a wildcard. Empty allows everything. |

The full key is shown **once**, in a dialog with a Copy button. After that only its first characters (`hx-ab12...`) are visible. UAKS stores a SHA-256 hash, not the key, so it cannot show it again.

## Using a client key

Either header works:

```text
Authorization: Bearer hx-YOUR_CLIENT_KEY
x-api-key: hx-YOUR_CLIENT_KEY
```

## Limits

**Per-minute limit.** A sliding 60-second window per client key. Over the limit, the request gets `429` with code `client_rate_limited` and a `Retry-After` header.

**Allowed models.** The patterns are matched against the `model` field. For a comma list every part must be allowed. Examples:

| Pattern | Allows |
|---|---|
| `auto` | Only the route `auto`. |
| `groq/*` | Any model on the provider `groq`. |
| `groq/*`, `auto` | Both. |

A request outside the patterns gets `403` with code `model_not_allowed`.

## Manage

| Action | Effect |
|---|---|
| **Turn off** | The key stops working immediately. You can turn it back on. |
| **Remove** | Deletes it for good. |

The table shows when each key was last used and how many requests it made since UAKS started. Those counters are per process and not synced.

## Good habits

- One key per agent or machine.
- A low per-minute limit for anything you hand to other people.
- Never put a client key in a public repository. If it leaks, turn it off and create a new one. Provider keys are unaffected.

With [Firebase sync](firebase.md), client keys work on every machine that shares the vault.
