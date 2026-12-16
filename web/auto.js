const box = document.getElementById("cfg");
const msg = document.getElementById("msg");

async function api(path, method = "GET", body) {
  const token = sessionStorage.getItem("uaks-admin") || "";
  const res = await fetch("/admin/api" + path, {
    method,
    headers: { authorization: "Bearer " + token, "content-type": "application/json" },
    body: body && JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(res.status === 401 ? "Sign in on the dashboard first." : data.error?.message);
  return data;
}

const show = (auto) => (box.value = JSON.stringify(auto, null, 2));

api("/auto").then((d) => show(d.auto)).catch((e) => (msg.textContent = e.message));

document.getElementById("save").addEventListener("click", async () => {
  try {
    const d = await api("/settings", "PUT", { auto: JSON.parse(box.value) });
    show(d.settings.auto);
    msg.textContent = "Saved.";
  } catch (e) {
    msg.textContent = e.message;
  }
});
