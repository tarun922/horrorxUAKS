# Firebase sync

Without Firebase, everything lives in an encrypted file at `~/.horrorx-uaks/vault.json`. With Firebase, every machine you run UAKS on (laptop, Kaggle, a server) shares one live configuration. Add a key in the UI on one machine and it is usable on all of them within a second or so. Your keys also survive losing a laptop.

You use **your own** Firebase project. There is no hosted horrorxUAKS service.

## Set it up

1. Open the [Firebase console](https://console.firebase.google.com) and **Add project**. Analytics can stay off.
2. **Build, Firestore Database, Create database.** Pick a location and **production mode**.
3. Open the **Rules** tab, replace the rules with the lock-everything version below, and **Publish**. UAKS uses the Admin SDK, which ignores rules, so this only blocks everyone else:

   ```text
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /{document=**} { allow read, write: if false; }
     }
   }
   ```

4. **Gear icon, Project settings, Service accounts, Generate new private key.** A JSON file downloads. Save it as `firebase-service-account.json` in the UAKS folder. Treat it like a password and never commit it (`.gitignore` already skips it).
5. Install the one optional dependency and configure:

   ```bash
   npm install firebase-admin
   node bin/uaks.js init --firebase
   node bin/uaks.js doctor
   ```

   `doctor` should print a line like `connected to Firestore project my-project in 600 ms`.
6. Start as usual. The Settings page now says **Firebase**.

## Check that your keys are really in Firebase

Do not take it on faith. There are four ways to see it.

1. **The start banner.** It prints either `Keys stored  Firebase project my-project, namespace default, encrypted` or `Keys stored  this computer only, NOT in Firebase`.
2. **`node bin/uaks.js verify`.** It writes a test document, reads everything back **from the Firebase servers** (not from a local copy) and lists every provider key with its Firestore path, whether it is encrypted and whether it decrypts with your master key. It exits with an error if anything is wrong, including a plain-text copy of a key anywhere in the cloud data.
3. **The web UI.** Settings, then **Verify where my keys are stored**: the same check as a table.
4. **The Firebase console.** Firestore Database, Data, collection `uaks_default_keys` (the namespace is part of the name). Open a document: `sealed` starts with `v1:` and is unreadable. Your real key must not appear anywhere.

Every time you add or change a key, UAKS asks Firebase to hand the document back before it says "saved". If Firebase does not confirm, you get an error and nothing is saved. So "saved to Firebase" in the UI is a confirmed write.

To make sure UAKS can never silently fall back to storing keys only on your computer, put `UAKS_REQUIRE_FIREBASE=1` in `.env`. UAKS then refuses to start unless Firebase is configured.

## You already had keys before turning on Firebase

Without Firebase your keys live in a **local vault** on your computer. A Firebase vault is a different, separate vault, and it starts **empty**. Nothing is deleted when you switch, but the dashboard would look empty, as if everything had disappeared. UAKS takes care of this for you:

- **On start, UAKS looks for the local vault.** If Firebase is still empty, it imports everything automatically (providers, provider keys, client keys, routes and settings), re-sealing each key for Firebase, and prints what it did:

  ```text
  Imported your existing keys from this computer into Firebase: 7 keys, 3 providers, 2 client keys, 1 routes.
  ```

- **If Firebase already has data**, UAKS does not merge anything on its own. It tells you how many keys are only on this computer, and the dashboard shows a notice in **Settings** (and a line on Overview) with an **Import into Firebase** button. Importing adds only what Firebase does not have yet and never overwrites.
- **The local copy is left exactly as it was**, as a backup. Delete `~/.horrorx-uaks/vault.json` yourself once you have checked everything is in Firebase (`node bin/uaks.js verify`).
- To turn the automatic import off, set `UAKS_NO_AUTO_IMPORT=1`. You can still import by hand.

**Which master key opens the local vault?** UAKS tries, in order, `UAKS_LOCAL_MASTER_KEY`, the `master.key` file in the data folder (made automatically when you ran UAKS without any setup), and your current `UAKS_MASTER_KEY`. That covers the usual case: you ran UAKS locally with no `.env`, then ran `init --firebase`, which made a new master key. If the local vault was made with a key UAKS cannot find, it says so and you set `UAKS_LOCAL_MASTER_KEY` to the old key.

Importing from the command line is the same thing:

```bash
node bin/uaks.js migrate              # add --overwrite to replace items that already exist in Firebase
```

It finishes by running `verify`, so you see each key's Firestore path and that it is ciphertext.

## A second machine

Copy exactly three things:

1. the same `UAKS_MASTER_KEY`,
2. the service-account JSON (or its base64 in `UAKS_FIREBASE_CREDENTIALS_B64`; make it with `base64 -w0 firebase-service-account.json`, handy for Kaggle and Colab secrets),
3. the same `UAKS_NAMESPACE` (default `default`).

UAKS refuses to start with a wrong master key instead of reading garbage. Disabling a key (for example after a 401) syncs too. Cooldown timers and the request log stay per machine.

## What Firebase holds

| In Firestore | Form |
|---|---|
| Provider keys | AES-256-GCM ciphertext. The master key never leaves your machines. |
| Client keys | SHA-256 hashes. The full key was shown once, when created. |
| Providers, routes, settings | Plain configuration: names, base URLs, model names. |
| Prompts and replies | **Never stored anywhere.** |

Collections are named `uaks_<namespace>_<section>`: `providers`, `keys`, `clients`, `aliases`, `settings` and `meta`. Different namespaces are separate vaults inside one Firebase project.

A key's ciphertext is also bound to its provider id and base URL. If someone with write access to your Firestore points a provider at their own server, decryption fails and the key is never sent. Editing a base URL through UAKS re-seals the keys for you.

Firestore's free tier is far above what key management needs: writes happen only when you change configuration.

## Gateways sharing a vault

With Firebase and a tunnel, each machine publishes its current public address. **Settings, Gateways sharing this vault** lists them.

## Troubleshooting

| Message | Meaning |
|---|---|
| `Could not reach Firebase within 20 s` | No internet, the wrong project, or Firestore is not created yet (step 2). |
| `PERMISSION_DENIED` | The service account belongs to another project, or the Firestore API is not enabled. |
| `UAKS_MASTER_KEY does not match the vault` | You started with a different master key than the one that created the vault. |
| My keys are gone after switching to Firebase | They are still in the local vault. See [You already had keys](#you-already-had-keys-before-turning-on-firebase). UAKS imports them on start, or use the **Import** button in Settings. |
| `Firebase did not confirm the write` | Firebase accepted the request but cannot read the document back. Nothing was saved. Run `node bin/uaks.js verify`. |
| `firebase-admin package` is missing | Run `npm install firebase-admin`. |

If you lose the master key the stored keys cannot be recovered. Start a new vault with a new `UAKS_NAMESPACE` and add the keys again.
