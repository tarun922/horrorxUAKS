# Admin API

Everything the web UI does is a plain JSON API under `/admin/api`. Use it to script setup.

## Authentication

```text
Authorization: Bearer <admin token>
```

`x-admin-token: <admin token>` also works. The admin token is `UAKS_ADMIN_TOKEN`. Eight wrong tokens from one address lock it out for five minutes.

While a [tunnel](cloudflare-tunnel.md) is on, these endpoints answer only local requests (`403 admin_local_only` otherwise).

Provider keys are **write-only**: no endpoint returns one.

## Read

| Request | Returns |
|---|---|
| `GET /admin/api/state` | Providers (with their keys' state), routes, clients, settings, storage and tunnel status, shared gateways and the preset list. |
| `GET /admin/api/stats?limit=50` | `series` (90 one-second buckets), `lastMinute`, `totals` and the `recent` requests (up to 200). |

## Providers

| Request | Body | Returns |
|---|---|---|
| `POST /admin/api/providers` | `preset`, `name`, `baseUrl`, `authStyle`, `headers`, `dropParams`, `models`, `keys`, `label` | `201 { provider, keys }` |
| `PATCH /admin/api/providers/:id` | any of `name`, `baseUrl`, `authStyle`, `headers`, `dropParams`, `models`, `enabled` | `{ provider }` |
| `DELETE /admin/api/providers/:id` | | `{}` (also deletes its keys) |
| `POST /admin/api/providers/:id/models/refresh` | | `{ count, at }` |

`keys` may be one string or an array; lines, commas and spaces separate keys. `authStyle` is `bearer`, `x-api-key` or `none`.

```bash
curl -X POST http://127.0.0.1:8787/admin/api/providers \
  -H "Authorization: Bearer $UAKS_ADMIN_TOKEN" -H "Content-Type: application/json" \
  -d '{"preset": "groq", "keys": "gsk_aaa\ngsk_bbb", "label": "main account"}'
```

## Provider keys

| Request | Body | Returns |
|---|---|---|
| `POST /admin/api/providers/:id/keys` | `keys`, `label` | `201 { added, duplicates, invalid, ids }` |
| `PATCH /admin/api/keys/:id` | `label`, `enabled` | `{ key }` |
| `DELETE /admin/api/keys/:id` | | `{}` |
| `POST /admin/api/keys/:id/test` | | `{ ok, status, ms, message }` |

## Clients

| Request | Body | Returns |
|---|---|---|
| `POST /admin/api/clients` | `label`, `rpm`, `models` | `201 { client, key }`: the only time `key` is returned |
| `PATCH /admin/api/clients/:id` | `label`, `enabled`, `rpm`, `models` | `{ client }` |
| `DELETE /admin/api/clients/:id` | | `{}` |

## Routes

| Request | Body | Returns |
|---|---|---|
| `PUT /admin/api/aliases/:name` | `targets`, `strategy`, `description`, `enabled` | `{ alias }` |
| `DELETE /admin/api/aliases/:name` | | `{}` |

```bash
curl -X PUT http://127.0.0.1:8787/admin/api/aliases/auto \
  -H "Authorization: Bearer $UAKS_ADMIN_TOKEN" -H "Content-Type: application/json" \
  -d '{"strategy": "fallback", "targets": [
        {"provider": "groq", "model": "llama-3.3-70b-versatile"},
        {"provider": "gemini", "model": "gemini-2.5-flash"}]}'
```

`strategy` is `fallback` (in order) or `balance` (spread). A route has up to 12 targets and every target's provider must exist.

## Settings

`PUT /admin/api/settings` with any of `keyStrategy`, `maxKeyAttempts`, `firstByteTimeoutMs`, `totalTimeoutMs`, `streamKeepAliveSeconds`, `fallbackAlias`, `cors`. Returns `{ settings }`. See [Configuration](configuration.md).

## Try and verify

| Request | Body | Returns |
|---|---|---|
| `POST /admin/api/try` | `model`, `prompt` | `{ ok, text, provider, model, ms, attempts }`, or `{ ok: false, error, status, attempts }` |
| `POST /admin/api/sync/verify` | | The storage verification result (see [Firebase sync](firebase.md)). |
| `GET /admin/api/sync/local` | | `{ applicable, found, missing, counts, error }`: what this computer's local vault holds that Firebase does not have. `{ applicable: false }` when Firebase is not in use. |
| `POST /admin/api/sync/import-local` | optional `overwrite` | Imports the local vault into Firebase and returns `{ ran, result, message }`. `400` when Firebase is not in use, `409` when the local vault cannot be unlocked. |

## Errors

Admin errors use the same JSON shape as the [HTTP API](http-api.md):

```json
{ "error": { "message": "Provider \"x\" not found.", "type": "invalid_request_error", "code": null } }
```

`400` for invalid input, `401` for a wrong token, `404` for a missing item, `409` when a provider id already exists, `429` during lockout.
