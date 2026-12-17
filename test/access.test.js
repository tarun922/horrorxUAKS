import test from "node:test";
import assert from "node:assert/strict";
import { dispatch } from "../src/core/router.js";
import { startGateway, mockUpstream, json, chatOk } from "../testkit/helpers.js";

test("uaks/auto and uaks/multi stay inside a key's allowed models", async () => {
  const gw = await startGateway();
  const used = [];
  const up = await mockUpstream((req, res, body) => {
    used.push(body.model);
    json(res, 200, chatOk("ok"));
  });
  await gw.app.addProvider({ id: "p1", name: "P1", baseUrl: up.url });
  await gw.app.addKeys("p1", ["sk-upstream-aaaaaaaa"]);
  await gw.app.updateSettings({ auto: { judge: "p1/secret", categories: [{ name: "general", keywords: [], targets: ["p1/secret", "p1/open"], mode: "council" }], multi: { models: ["p1/secret", "p1/open"], lead: "p1/secret" } } });
  const body = (model) => ({ model, messages: [{ role: "user", content: "hi" }] });
  try {
    for (const m of ["uaks/auto", "uaks/multi"]) await dispatch(gw.app, { path: "/chat/completions", body: body(m), allowed: ["uaks/*", "p1/open"] });
    assert.ok(used.length && used.every((m) => m === "open"), used.join());
    used.length = 0;
    await dispatch(gw.app, { path: "/chat/completions", body: body("uaks/auto"), allowed: ["uaks/auto"] });
    assert.ok(used.includes("secret")); // a key that lists only uaks/ names is not narrowed
  } finally {
    await gw.close();
    await up.close();
  }
});
