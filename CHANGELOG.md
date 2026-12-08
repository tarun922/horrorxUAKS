# Changelog

All notable changes to this project are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [semantic versioning](https://semver.org/spec/v2.0.0.html).

## Unreleased

Nothing yet.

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
