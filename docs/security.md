# Security

How horrorxUAKS protects your keys, what it does not protect against, and how to report a problem. See also the [security policy](../SECURITY.md).

## What is protected, and how

| Asset | Protection |
|---|---|
| **Provider keys** | AES-256-GCM, key derived from `UAKS_MASTER_KEY` with scrypt. Stored and synced only as ciphertext. Each ciphertext is bound to its record id, provider and base URL. |
| **Client keys** | Stored as SHA-256 hashes. The full key is shown once. |
| **Admin token** | Compared in constant time. Eight failures from one address lock it out for five minutes. |
| **Prompts and replies** | Never stored. The request log keeps only time, client, model, status, duration and token count, in memory. |
| **Firebase data** | Ciphertext for keys. Lock-everything rules mean nobody but your service account can read it. |

The admin API never returns a provider key and errors never contain one.

## The web UI

- Served with `script-src 'self'`, no inline code, no outside requests, `frame-ancestors 'none'`.
- Built without a framework: all text is inserted as text, never as HTML.
- While a tunnel is on, the UI and admin API are local-only.

## Tampering with the stored configuration

A key's ciphertext is authenticated together with its provider id and base URL. If someone with **write access to your Firestore** points a provider at their own server, decryption fails and the key is **never sent** there. Editing a base URL through UAKS re-seals the keys automatically.

## Who can do what

| If an attacker has... | They can... | They cannot... |
|---|---|---|
| A client key | Use your providers within that key's limits until you turn it off. | See provider keys. Change configuration. |
| The admin token | Manage everything. That includes changing a provider's base URL to a server they control, which would send that provider's keys there. | Read a key back through the API: no endpoint returns one. |
| Your Firebase service account only | Read ciphertext, change routes and settings, disable keys. | Decrypt keys or redirect them to another server. |
| The service account **and** your master key | Decrypt provider keys. | |
| Your master key only | Nothing without the stored ciphertext. | |

## Recommendations

- Keep `UAKS_MASTER_KEY` in a password manager. Keep it out of the repository and the notebook.
- Never commit `.env`, `firebase-service-account.json` or `vault.json` (the shipped `.gitignore` excludes them).
- Use one client key per agent and a per-minute limit for anything shared.
- Treat the admin token like the master key: whoever has it can repoint a provider and receive its keys. Use a long one and keep the UI local; do not set `UAKS_ADMIN_VIA_TUNNEL=1` unless you need it.
- Set `UAKS_REQUIRE_FIREBASE=1` if you depend on keys being in Firebase.
- Rotate the Firebase service account if its JSON leaks.
- Keep the shipped Firestore rules (deny all client access).

## Known limits

- Anyone with write access to your Firebase project can change **configuration** (routes, settings) even though they cannot steal keys. Signed configuration is on the roadmap.
- If you lose the master key, stored provider keys cannot be recovered.
- Cooldown state is per process.
- A provider key is decrypted in memory while a request is made, as any gateway must.

## Reporting a vulnerability

Please do not open a public issue for a security problem. Follow the instructions in the [security policy](../SECURITY.md).
