import test from "node:test";
import assert from "node:assert/strict";
import { allTools } from "../src/tools/index.js";
import { cleanTools } from "../src/tools/config.js";
import { startGateway } from "../testkit/helpers.js";

test("tool switches decide which tools the agent gets", async () => {
  const gw = await startGateway();
  try {
    const names = async () => (await allTools(gw.app)).map((t) => t.name);
    assert.ok((await names()).includes("web_search"));
    await gw.app.updateSettings({ tools: { builtin: { web_search: false }, skills: false } });
    const off = await names();
    assert.ok(!off.includes("web_search") && !off.includes("search_skills") && off.includes("calculate"));
    await gw.app.updateSettings({ tools: { enabled: false } });
    assert.deepEqual(await names(), []);
    assert.equal(cleanTools({}).inject, true);
  } finally {
    await gw.close();
  }
});
