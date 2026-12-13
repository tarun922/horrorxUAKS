# Changelog

All notable changes to this project are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [semantic versioning](https://semver.org/spec/v2.0.0.html).

## Unreleased

### Added

- **Streaming for providers that cannot stream.** When a client asks for `stream: true` and the provider answers with one finished completion, UAKS now sends it as a proper event stream (role, text pieces, tool calls, finish, optional usage, `[DONE]`) for `chat/completions` and `completions`, marked with `x-uaks-stream: simulated`.
- **Keep-alive for slow streams.** While a provider is slow or UAKS is trying the next key, a streaming request sends comment lines so Cloudflare tunnels and proxies do not cut the connection at about 100 seconds. A failure after that point is delivered as an error event. New setting "Keep streams alive while waiting" (default 15 seconds, 0 turns it off).
- **Import into Firebase from the dashboard.** Settings shows an **Import into Firebase** button and Overview a notice when keys from before Firebase are only on this computer. New admin endpoints `GET /admin/api/sync/local` and `POST /admin/api/sync/import-local`.
- `UAKS_NO_AUTO_IMPORT` and `UAKS_LOCAL_MASTER_KEY`.
- **Content-filter refusals are recognised.** When a provider's safety filter refuses the text, UAKS no longer reports a vague `502`. It tries the next target without holding the refusal against the key or the provider, and if every provider refuses it returns `400 content_rejected` naming them and quoting the reason, so agents do not retry.
- **The request log shows every attempt.** On the Overview page each request can be expanded to see which provider and key answered or failed, with the provider's own message. The route Try dialog shows the same.

### Fixed

- **Existing keys no longer seem to vanish when Firebase is switched on.** Firebase starts as an empty vault. UAKS now finds the local vault, imports it automatically when Firebase is empty (re-sealing every key), and otherwise reports what is missing. The local copy is left untouched. It tries `UAKS_LOCAL_MASTER_KEY`, the `master.key` file and `UAKS_MASTER_KEY` to unlock it.
- `uaks migrate` finds the local master key by itself.
- **A provider's message that quoted part of a rejected key could reach API clients.** For rejected-key, rate-limit, credit and access errors the client now gets a generic reason; the provider's text stays in the dashboard log.

## 0.1.0 - 2026-12-06

The first release.

### Added

- **Gateway.** One OpenAI-compatible endpoint: `chat/completions`, `completions`, `embeddings`, `images/generations`, `moderations` and `models`. Streaming, tool calls and vision pass through unchanged.
- **Key rotation.** Several keys per provider, with four strategies: take turns, least recently used, random and in the order added.
- **Rate-limit handling.** Per-key, per-model cooldowns that follow `Retry-After` and similar headers or back off exponentially. Escalation to the whole key, automatic disabling on HTTP 401, a one-hour cooldown on HTTP 402, and a circuit breaker for failing providers.
- **Fallback routes.** Named chains of provider and model targets, with a fallback route for unknown model names. Comma lists work as instant chains. Fallback also works while streaming, until the first byte, including errors hidden in a 200 response.
- **Client keys.** One per agent, stored as hashes, with a per-minute limit and allowed-model patterns.
- **Web UI.** A dashboard for providers, keys, routes, client keys, connection snippets and settings, with a live pulse line and a request log.
- **Providers.** 52 built-in presets in six groups, plus Custom for any OpenAI-compatible URL. 17 base URLs are checked against the providers' documentation.
- **Encrypted storage.** Provider keys sealed with AES-256-GCM and bound to their provider and base URL.
- **Firebase sync.** Keys and configuration shared between machines through your own Firestore. Every write is read back before it counts as saved.
- **Storage proof.** `uaks verify` and a button in Settings read the keys back from Firebase and check that each is ciphertext that decrypts. `UAKS_REQUIRE_FIREBASE` refuses to start without Firebase.
- **Migration.** `uaks migrate` copies a local vault into Firebase, re-sealing the keys.
- **Cloudflare tunnel.** `uaks start --tunnel` with a quick tunnel or a named tunnel, an installer for `cloudflared`, and automatic restarts. The UI and admin API are local-only while a tunnel is on.
- **Command line.** `init`, `start`, `doctor`, `verify`, `migrate`, `presets`, `provider`, `key`, `client`, `status` and `tunnel install`.
- **Admin API.** Everything the UI does is a JSON API under `/admin/api`.
- **Documentation and website.** A documentation set covering every feature, published as a website built from the same Markdown.

### Notes

- Zero runtime dependencies. `firebase-admin` is optional.
- Tested on Node.js 18, 20 and 22.

[Unreleased]: https://github.com/tarun922/horrorxUAKS/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/tarun922/horrorxUAKS/releases/tag/v0.1.0
