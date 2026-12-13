# Security policy

horrorxUAKS handles API keys, so security reports matter a lot to us. Thank you for taking the time to report one responsibly.

## Reporting a vulnerability

**Please do not open a public issue, discussion or pull request for a security problem.**

Report it privately through GitHub:

1. Open the repository's **Security** tab.
2. Choose **Report a vulnerability**, or go directly to <https://github.com/tarun922/horrorxUAKS/security/advisories/new>.
3. Describe the problem.

Please include:

- what you found and why it matters (for example, "a client key can read provider keys"),
- the version (`node bin/uaks.js help` prints it) and how you run UAKS (local file or Firebase, with or without a tunnel),
- steps to reproduce it, ideally the smallest set of requests that shows it,
- any suggestion for a fix.

**Never include real keys.** Use throwaway values.

## What to expect

These are targets, not guarantees, because this is a volunteer project:

| Step | Target |
|---|---|
| We confirm we received your report | within 7 days |
| We tell you whether we can reproduce it | within 14 days |
| We ship a fix or a mitigation for a confirmed issue | as soon as we can, usually within 30 days |
| We publish an advisory and credit you (if you want) | when the fix is released |

We ask for a reasonable window to fix the issue before anything is made public.

## Supported versions

Only the latest release receives security fixes. While the project is below 1.0, please update to the newest release before reporting.

## What counts as a vulnerability

In scope, for example:

- a way to read, log or exfiltrate **provider keys**, the **master key** or the **admin token**,
- an authentication or authorization bypass on the API, the admin API or the web UI,
- reaching the web UI or admin API through the tunnel when `UAKS_ADMIN_VIA_TUNNEL` is off,
- a flaw in the encryption of stored keys, or a way to make UAKS send a key to a server the owner did not choose,
- cross-site scripting or request forgery in the web UI,
- path traversal or arbitrary file access through any endpoint,
- prompts or replies being written to disk or logs.

Usually **not** in scope:

- an attacker who already has both your Firebase service account and your master key (this is documented: they can decrypt your keys),
- rate limits or outages at the AI providers themselves,
- a client key being misused within its configured limits before you turn it off,
- findings that need physical access to your machine or a malicious local administrator,
- social engineering, or issues in third-party services (Firebase, Cloudflare, the providers),
- missing security headers on a page that has no sensitive content,
- reports from automated scanners without a demonstrated impact.

## How the project protects keys

A short version is below; the [security documentation](docs/security.md) has the full model and a table of what an attacker with each kind of access can and cannot do.

- Provider keys are encrypted with AES-256-GCM and are stored and synced only as ciphertext, bound to their provider and base URL.
- Client keys are stored as SHA-256 hashes.
- No API endpoint returns a provider key. Errors never contain one.
- Prompts and replies are never stored.
- The web UI and admin API answer only local requests while a tunnel is on.

## Safe harbor

If you act in good faith, follow this policy, avoid harming other people's data or services, and give us a reasonable time to respond, we will not take action against you for your research.

## Keeping your own installation safe

- Keep `UAKS_MASTER_KEY` in a password manager, and never commit `.env`, `vault.json` or a Firebase service-account JSON.
- Treat the admin token like the master key.
- Give each agent its own client key and a per-minute limit.
- Keep the shipped Firestore rules that deny all client access.
- Update to new releases. Read the [changelog](CHANGELOG.md).
