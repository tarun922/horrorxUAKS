import test from "node:test";
import assert from "node:assert/strict";
import { startGateway, mockUpstream, json, chatOk } from "../testkit/helpers.js";
import { cleanInsert } from "../src/inline/clean.js";

test("inline text cleaning", () => {
  assert.equal(cleanInsert("```js\nconst x = 1;\n```"), "const x = 1;");
  assert.equal(cleanInsert("foo(a, b)", "let y = foo("), "a, b)");
  assert.equal(cleanInsert("a + b);", "", ");\nnext"), "a + b");
});

test("uaks/inline: fast model wins, repeats are cached, a stall gives an empty suggestion", async () => {
  const gw = await startGateway();
  let calls = 0;
  const up = await mockUpstream(async (req, res, body) => {
    calls++;
    if (body.model === "slow") await new Promise((ok) => setTimeout(ok, 1500));
    if (body.model === "hang") return new Promise(() => {});
    json(res, 200, chatOk(body.model === "slow" ? "slow answer" : "```\nfast answer\n```"));
  });
  await gw.app.addProvider({ id: "p1", name: "P1", baseUrl: up.url });
  await gw.app.addKeys("p1", ["sk-upstream-aaaaaaaa"]);
  const ask = async (prompt) => (await (await gw.call("/v1/completions", { model: "uaks/inline", prompt, suffix: "" })).json());
  try {
    assert.equal((await gw.call("/v1/completions", { model: "uaks/inline", prompt: "x" })).status, 400); // no models yet
    await gw.app.updateSettings({ auto: { inline: { models: ["p1/slow", "p1/fast"], race: 2 } } });
    const a = await ask("const a = ");
    assert.equal(a.choices[0].text, "fast answer");
    const before = calls;
    assert.equal((await ask("const a = ")).choices[0].text, "fast answer");
    assert.equal(calls, before); // served from the cache
    await gw.app.updateSettings({ auto: { inline: { models: ["p1/hang"], race: 1, timeoutMs: 800 } } });
    assert.equal((await ask("const b = ")).choices[0].text, "");
  } finally {
    await gw.close();
    await up.close();
  }
});
