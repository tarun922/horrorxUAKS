# Routes and fallback

A route gives every agent one stable model name that survives rate limits and outages.

## Create one

1. **Routes**, then **Create route**.
2. Give it a name: letters, digits, dot, dash, colon or underscore, up to 64 characters, no slashes. Example: `auto`.
3. Choose a strategy:
   - **Try targets in order**: always start with target 1 and fall through to the next on failure.
   - **Spread requests across targets**: rotate which target goes first, so load is shared.
4. Add targets. A target is a provider and a model name. After **Refresh models**, the model field suggests names.
5. Save, then press **Try**.

## How a request travels through a route

For each target, in order:

1. If the provider is turned off, skip it.
2. If its circuit breaker is open (repeated server failures), skip it.
3. Take the provider's usable keys in the order of the key strategy. A key that is cooling down for this model, or disabled, is not usable.
4. Try up to **Keys to try per provider** keys (default 3):
   - success: return the answer,
   - 429, 401, 402, 403: mark the key and try the next one,
   - 5xx or a timeout: after two such failures, give up on this provider,
   - 400, 404, 422: the request is the problem, so move to the next target.
5. If no target worked, return `429`, `503` or `502` (see [How it works](concepts.md)).

A route with a single target and a request the provider rejects returns the provider's own error unchanged.

## Without a route

The model field also accepts:

| Form | Meaning |
|---|---|
| `groq/llama-3.3-70b-versatile` | A specific provider and model. |
| `groq/a,xai/b` | A comma list: an instant fallback chain. |

A comma list may mix provider/model entries and route names.

## Fallback route for unknown names

In **Settings**, choose **Route for unknown model names**. Any model name UAKS cannot place goes to that route, so agents that insist on `gpt-4o` still work.

If you leave it empty, an unknown name returns `404 model_not_found` and the message lists your routes and providers.

## Route design tips

- Put the provider with the best limits first; keep the most expensive last.
- Put targets from **different providers** next to each other. Two models on one provider share that provider's outage.
- Keep routes short. Three or four targets cover almost everything; every extra target only adds latency to a failure.
- Use **Spread** when several providers host the same model and none should be burned first.
- Use **Try targets in order** when you have a clear preference.

## Editing and removing

**Edit** reopens the editor (the name cannot change). **Remove** deletes it; agents that use that name then get `model_not_found` unless a fallback route catches it.

Routes sync like everything else when you use [Firebase](firebase.md).
