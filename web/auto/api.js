export async function api(path, method = "GET", body) {
  let res;
  try {
    res = await fetch("/admin/api" + path, {
      method,
      headers: { authorization: "Bearer " + (sessionStorage.getItem("uaks-admin") || ""), "content-type": "application/json" },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(120000),
    });
  } catch {
    throw new Error("UAKS is not responding. Check that it is running.");
  }
  if (res.status === 401) throw new Error("Sign in on the dashboard first, then reload this page.");
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error?.message || `Request failed (HTTP ${res.status}).`);
  return data;
}
