# Configuration

horrorxUAKS is configured with environment variables (this page) and, for routing behaviour, the **Settings** page of the web UI.

Variables are read from the process environment, then from `.env` in the working directory, then from `<data dir>/.env`. A value already in the environment wins. `node bin/uaks.js init` creates a `.env` for you.

## Environment variables

| Variable | Default | Meaning |
|---|---|---|
| `UAKS_MASTER_KEY` | created locally | Encrypts provider keys. **Required with Firebase.** Back it up. |
| `UAKS_ADMIN_TOKEN` | created locally | Password for the web UI and admin API. |
| `UAKS_PORT` | `8787` | Port to listen on. |
| `UAKS_HOST` | `127.0.0.1` | Address to listen on. Use `0.0.0.0` for all interfaces. |
| `UAKS_DATA_DIR` | `~/.horrorx-uaks` | Where the local vault and helper files live. |
| `UAKS_STORE` | `file`, or `firestore` when Firebase variables are set | Where configuration is stored. |
| `UAKS_FIREBASE_CREDENTIALS` | | Path to the service-account JSON. |
| `UAKS_FIREBASE_CREDENTIALS_B64` | | The same JSON, base64-encoded. For platform secrets. |
| `UAKS_FIREBASE_PROJECT_ID` | from the JSON | Override the Firebase project id. |
| `UAKS_NAMESPACE` | `default` | Separate vaults inside one Firebase project. |
| `UAKS_REQUIRE_FIREBASE` | off | `1`: refuse to start unless Firebase is configured. |
| `UAKS_INSTANCE` | hostname | The name shown for this machine. |
| `UAKS_TUNNEL` | off | `1` or `true`: same as `start --tunnel`. |
| `UAKS_TUNNEL_TOKEN` | | Named-tunnel token (stable address). |
| `UAKS_PUBLIC_URL` | | The public address of a named tunnel. |
| `UAKS_CLOUDFLARED` | | Path to the `cloudflared` binary. |
| `UAKS_ADMIN_VIA_TUNNEL` | off | `1`: allow the web UI and admin API through a tunnel. |
| `UAKS_LOCAL_MASTER_KEY` | | The master key of the old local vault, if it differs from `UAKS_MASTER_KEY`. Used when importing local keys into Firebase. |
| `UAKS_NO_AUTO_IMPORT` | off | `1`: do not import this computer's local vault into an empty Firebase vault on start. |

Standard Firebase variables also apply: `FIRESTORE_EMULATOR_HOST` points UAKS at a local Firestore emulator, and `GOOGLE_APPLICATION_CREDENTIALS` is used when `UAKS_STORE=firestore` and no UAKS credentials are set.

### Command line flags

`start` also accepts `--port N`, `--host H`, `--store file|firestore` and `--tunnel`. They override the variables above.

## Settings (web UI)

These are stored in the vault and synced like everything else.

| Setting | Default | Range | Meaning |
|---|---|---|---|
| How to pick a key | Take turns | take turns, least recently used, random, in the order added | The key strategy inside a provider. |
| Keys to try per provider | 3 | 1 to 10 | How many keys to try before moving to the next target. |
| Wait for the first response | 60 s | 1 to 600 s | Timeout until the first byte of a response. |
| Wait for a full reply | 300 s | 5 to 1800 s | Timeout for a non-streaming reply. |
| Keep streams alive while waiting | 15 s | 0 to 120 s | A streaming request sends a keep-alive comment this often while a provider is slow, so tunnels do not cut it. 0 turns it off. See [HTTP API](http-api.md#streaming). |
| Route for unknown model names | none | any route | Answers for model names UAKS does not know. |
| Browser origins allowed | `*` | `*` or a comma-separated list | CORS for callers in a browser. |

## Files in the data directory

| File | What it is |
|---|---|
| `vault.json` | The local vault: configuration with provider keys as ciphertext. Present when using the local store. |
| `master.key` | An auto-generated master key. Only created for the local store when `UAKS_MASTER_KEY` is not set. |
| `admin-token` | An auto-generated admin token, when `UAKS_ADMIN_TOKEN` is not set. |
| `bin/cloudflared` | Downloaded by `tunnel install`. |
| `.env` | Optional extra environment file. |

Files are created readable only by you.

## Limits

| Limit | Value |
|---|---|
| Request body | 25 MB |
| Provider key length | 8 to 600 characters, no spaces |
| Routes | up to 12 targets each |
| Request log | the last 500 requests, in memory |

## Presets

The Add provider form and `node bin/uaks.js presets` come from `src/providers/presets.js`. See [Providers](providers.md).
