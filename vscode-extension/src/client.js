/** the request to UAKS and how to read its answer; no editor code here */
const SECRET_FILE = /(^|[\\/])(\.env[^\\/]*|id_rsa[^\\/]*|[^\\/]+\.(pem|key|p12|pfx)|secrets?\.[^\\/]+|credentials[^\\/]*)$/i;

/** files that often hold secrets are never sent */
const isSecretFile = (path) => SECRET_FILE.test(path || "");

const endpoint = (base) => String(base).replace(/\/+$/, "").replace(/\/v1$/, "") + "/v1/completions";

const buildBody = (prefix, suffix, model, maxTokens) => ({ model, prompt: prefix, suffix, max_tokens: maxTokens, temperature: 0.2, stream: false });

const readText = (json) => (typeof json?.choices?.[0]?.text === "string" ? json.choices[0].text : "");

/** the key is sent in every request, so plain http is only allowed to this computer */
const isSafeUrl = (base) => /^https:\/\//i.test(base) || /^http:\/\/(localhost|127(\.\d+){3}|\[::1\])(:\d+)?(\/|$)/i.test(base);

async function complete({ base, key, model, prefix, suffix, maxTokens, signal, fetchImpl = fetch }) {
  if (!isSafeUrl(base)) throw new Error("uaks.baseUrl must be https, or http on this computer, because your key is sent with every request.");
  const res = await fetchImpl(endpoint(base), {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify(buildBody(prefix, suffix, model, maxTokens)),
    signal,
  });
  if (!res.ok) {
    const j = await res.json().catch(() => ({}));
    throw new Error(j.error?.message || `UAKS answered HTTP ${res.status}`);
  }
  return readText(await res.json());
}

module.exports = { isSafeUrl, isSecretFile, endpoint, buildBody, readText, complete };
