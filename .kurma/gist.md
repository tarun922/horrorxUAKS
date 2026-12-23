# Project Gist

## What this is
**horrorxUAKS** — HorrorX Unified API Key System. A zero-dependency Node.js API gateway (Node 18.17+) that puts one OpenAI-compatible endpoint in front of every AI provider key you own, with automatic key rotation, fallback routes, encrypted at-rest storage, Firebase sync, a web dashboard, and Cloudflare tunneling.

## Current state
- Version: 0.1.0
- License: MIT
- Repo: github.com/tarun922/horrorxUAKS
- 52 built-in provider presets across 7 groups (Gateways, Free tiers, Fast inference, Model makers, Asia makers, Local/self-hosted, Custom)
- No runtime dependencies; `firebase-admin` is optional (peer dep)
- Test suite: `npm test` (Node built-in runner, fake providers + fake Firestore)

## Key files
| File | Role |
|---|---|
| `bin/uaks.js` | CLI: init, start, doctor, verify, migrate, presets, provider/key/client commands |
| `src/app.js` (587 lines) | Core App: vault init, provider/key/client/route CRUD, auth, public views |
| `src/server.js` | HTTP server: OpenAI API proxy, compat handlers (Anthropic/Gemini), admin API, web UI |
| `src/core/router.js` | Model resolution, key rotation, fallback chains, streaming with keep-alive |
| `src/core/pool.js` | Key health: per-key cooldowns, circuit breakers, escalation |
| `src/core/stats.js` | Request log, per-client rate limiter, activity series |
| `src/crypto.js` | AES-256-GCM vault, scrypt key derivation, AAD-bound ciphertexts |
| `src/store/file.js` | Local JSON vault with file watcher |
| `src/store/firestore.js` | Firebase Firestore store with snapshot listeners |
| `src/auto/`, `src/multi/`, `src/agent/` | Multi-model orchestration: uaks/auto, uaks/multi, uaks/agent |
| `src/providers/presets.js` | 52 provider presets with base URLs, auth styles, free-tier flags |
| `web/` | Plain HTML/CSS/JS dashboard served at /ui/ |

## How it works
Agents → one client key → `horrorxUAKS /v1` → rotates through provider keys → falls back to next model/provider on failure. Keys are encrypted with AES-256-GCM (scrypt from `UAKS_MASTER_KEY`), bound to `keyId\|providerId\|baseUrl`. Client keys stored as SHA-256 hashes only. Prompts/replies never stored.

## Key features
- Key rotation (round-robin, least-used, random, priority) + per-key/model cooldowns
- Fallback routes; comma-separated model chains; fallback route for unknown names
- Streaming passthrough + simulated streaming for non-streaming providers
- Client keys with per-minute RPM limits and model pattern restrictions
- Firebase sync across machines; `uaks verify` proves keys are encrypted in cloud
- Cloudflare tunnel for public URL; admin API local-only by default
- Web dashboard at `/ui/` with strict CSP

## Commands
```
node bin/uaks.js init [--firebase]      # create .env with master key + admin token
node bin/uaks.js start [--tunnel]       # run gateway + web UI (port 8787)
node bin/uaks.js doctor                 # check Node, storage, Firebase, cloudflared
node bin/uaks.js verify                 # prove keys are in Firebase, encrypted
node bin/uaks.js migrate [--overwrite]  # copy local vault to Firebase
node bin/uaks.js presets                # list all providers
node bin/uaks.js status                 # providers, keys, clients at a glance
```

## Open issues / next steps
- Tests don't cover real Firebase, real Cloudflare tunnel, or real provider APIs
- `UAKS_REQUIRE_FIREBASE=1` mode requires Firebase configured
- `helo.md` exists as a placeholder (40 bytes)
