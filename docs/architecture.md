# Architecture

A tour of how horrorxUAKS is built, for contributors and the curious.

## The pieces

```text
bin/uaks.js        command line
src/app.js         providers, keys, clients, routes, auth, vault
src/core/router.js model resolution, key rotation, fallback, streaming
src/core/pool.js   key health: cooldowns, escalation, circuit breaker
src/core/stats.js  request log, activity series, per-client rate limiter
src/store/         file store and Firestore store
src/server.js      HTTP server: OpenAI API, web UI, admin API
src/admin.js       admin API handlers
src/tunnel.js      cloudflared supervisor and installer
src/migrate.js     local vault to Firebase
src/crypto.js      AES-256-GCM vault, hashing
src/providers/     the preset list
web/               the dashboard (plain HTML, CSS, JS)
test/, testkit/    tests, fakes and a demo seeder
```

There are no runtime dependencies. `firebase-admin` is optional and loaded only when Firebase is used.

## Life of a request

1. **server.js** receives `POST /v1/chat/completions`. CORS and routing are decided by path.
2. **Auth.** The client key is hashed and looked up. The client's per-minute limit and model patterns are checked.
3. **Resolve.** `resolveChain` turns the `model` string into an ordered list of `{provider, model}` targets: a route, `provider/model`, a comma list, or the fallback route.
4. **Dispatch.** For each target: skip it if the provider is off or its circuit breaker is open; ask the **pool** for usable keys in strategy order; try up to `maxKeyAttempts` of them.
5. **Try once.** The key is decrypted in memory, the request is sent with the real model name and the provider's auth header. For streams the **first chunk is read before committing** so an error hidden in a 200 can still trigger fallback.
6. **Classify.** The answer becomes `ok`, `ratelimit`, `auth`, `quota`, `forbidden`, `server`, `network`, `client` or `local` (a key that could not be decrypted). The pool records it.
7. **Respond.** On success the body (or event stream) is copied to the client with the `x-uaks-*` headers. On failure `buildFailure` returns `429`, `503` or `502`, or passes a single target's 4xx through.
8. **Log.** One entry goes to the in-memory request log, with no prompt or reply.

## The key pool

State is per key, in memory:

| Situation | Effect |
|---|---|
| 429 | Cooldown for that key and model: `Retry-After` (or the reset headers), else `15 s * 2^(n-1)` up to 15 minutes; a "daily" message cools for 30 minutes. Limited to between 1 second and 6 hours. Three different models limited within two minutes cools the whole key. |
| 401 | The key is disabled and persisted through the store, so every machine knows. |
| 402 | The whole key cools for an hour. |
| 403 | That key and model cool for ten minutes. |
| 5xx, 408, 425, network | Cooldown `2 s * 2^(n-1)` up to 60 seconds. After three consecutive failures on a provider a circuit breaker opens for `15 s * 2^(n-3)`, up to five minutes. |
| 400, 404, 422 | The key is not blamed; the next target is tried. |
| success | The consecutive-failure count resets. |

Strategies for ordering usable keys: round robin (a cursor per provider), least recently used, random, and priority (the order added).

## Data model

Five kinds of document, stored by id:

| Section | Holds |
|---|---|
| `providers` | id, name, base URL, preset, auth style, extra headers, dropped fields, manual models, enabled |
| `keys` | id, provider id, label, `sealed` ciphertext, last four characters, fingerprint, enabled, reason |
| `clients` | id, label, SHA-256 hash, prefix, enabled, per-minute limit, model patterns |
| `aliases` (routes) | id, targets, strategy, description, enabled |
| `settings` | the single `main` document |

plus `meta` (the vault's salt and check value, and the public addresses of gateways).

## The vault

`UAKS_MASTER_KEY` is stretched with scrypt (N=2^15, r=8, p=1) and a random salt stored in `meta/vault`, giving a 256-bit key. Each provider key is sealed with AES-256-GCM. The associated data is `keyId|providerId|baseUrl`, so a ciphertext cannot be moved to another record or provider, and changing a provider's address makes its keys undecryptable until UAKS re-seals them. A check value in `meta/vault` makes a wrong master key fail loudly.

## Stores

Both stores keep a synchronous in-memory snapshot. Reads are instant; writes go through.

| Store | Notes |
|---|---|
| **FileStore** | One JSON file, atomic writes (temp file and rename). A watcher picks up edits made by another process, such as the CLI. |
| **FirestoreStore** | One collection per section, named `uaks_<namespace>_<section>`, kept live with snapshot listeners. Every write is read back before it counts as saved. `verify()` reads straight from the servers. Startup gives up after 20 seconds with a clear message. |

## The web UI

`web/` is plain HTML, CSS and JavaScript served by `server.js` with a strict content-security policy. It talks to the admin API. State is polled every five seconds and the pulse line every two.

## The tunnel

`tunnel.js` starts `cloudflared`, parses the public address from its output and restarts it with backoff if it exits. Requests that arrive through Cloudflare carry `Cf-Connecting-Ip`, and the server answers the UI and admin API to local requests only.

## Tests

`npm test` runs everything with the built-in `node --test`. Tests start real HTTP servers acting as fake providers and run the real gateway against them. A small in-memory Firestore stand-in (`testkit/fake-firestore.js`) lets two gateways sync without a network. `testkit/seed.mjs` starts a demo gateway used for browser testing of the UI.
