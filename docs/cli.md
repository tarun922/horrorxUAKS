# Command line

```text
node bin/uaks.js <command> [options]
```

Add `bin` to your path with `npm link` to type `uaks` instead.

## Commands

| Command | What it does |
|---|---|
| `init [--firebase]` | Creates `.env` with a master key and an admin token. With `--firebase` it also adds the Firebase lines. Never overwrites existing values. |
| `start [--tunnel] [--port N] [--host H] [--store S]` | Runs the gateway and web UI. `--tunnel` starts a Cloudflare tunnel. With Firebase, it first imports keys from this computer's local vault if Firebase is still empty (see [Firebase sync](firebase.md)). |
| `doctor` | Checks Node, master key, storage, Firebase (a live connection test plus a read-back of your keys) and `cloudflared`. |
| `verify` | Proves where your keys are stored. Reads them back from Firebase and checks each is ciphertext that decrypts. Exit code 1 if anything is wrong or keys are only local. |
| `migrate [--overwrite]` | Copies the local vault into Firebase, re-sealing keys, then runs `verify`. It finds the local master key by itself (`UAKS_LOCAL_MASTER_KEY`, `master.key`, then `UAKS_MASTER_KEY`). |
| `presets` | Lists every built-in provider with its key page. |
| `provider add <preset> [--name N] [--url U] [--keys "k1,k2"]` | Adds a provider, optionally with keys. |
| `provider list` | Lists providers and how many keys each has. |
| `key add <provider> <key...>` | Adds one or more keys to a provider. |
| `client new [label] [--rpm N]` | Creates a client key and prints it once. |
| `status` | Providers, active keys, routes and clients at a glance. |
| `tunnel install` | Downloads `cloudflared` into the data directory (Linux and Windows). |
| `help` | Shows the command list. |

## Examples

```bash
# first run
node bin/uaks.js init
node bin/uaks.js start

# add providers from a script
node bin/uaks.js provider add groq --keys "gsk_aaa,gsk_bbb"
node bin/uaks.js provider add xiaomi-mimo --keys "sk-..."
node bin/uaks.js provider add custom --name "My Kaggle" --url https://xyz.trycloudflare.com/v1 --keys "abc"

# add one more key later
node bin/uaks.js key add groq gsk_ccc

# create a client key with a limit
node bin/uaks.js client new "Buddy on laptop" --rpm 60

# Firebase
node bin/uaks.js init --firebase
node bin/uaks.js doctor
node bin/uaks.js migrate
node bin/uaks.js verify
```

## Notes

- Changes made with the CLI show up in a running server within a couple of seconds.
- Keys typed on a command line stay in your shell history. For anything sensitive use the web UI.
- `provider add` does not create routes. Routes are made in the web UI or through the [admin API](admin-api.md).
- Commands that open the vault need the same `UAKS_MASTER_KEY` that created it.

## Exit codes

| Code | Meaning |
|---|---|
| `0` | Success. |
| `1` | A check failed (`doctor`, `verify`, `migrate`), or an error occurred. |
