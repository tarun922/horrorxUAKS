import test from "node:test";
import assert from "node:assert/strict";
import { startGateway } from "../testkit/helpers.js";
import { autoDispatch } from "../src/auto/index.js";
import { adaptPayload } from "../src/core/adapt.js";

test("council drafts, then the judge answers", async () => {
  const seen = [];
  const run = async (_app, { body }) => {
    seen.push(body.model);
    return { attempts: [1], out: { buf: Buffer.from(JSON.stringify({ choices: [{ message: { content: "draft" } }] })) } };
  };
  const auto = { enabled: true, judge: "p/judge", categories: [{ name: "general", keywords: [], targets: ["p/a", "p/b"], mode: "council" }] };
  const r = await autoDispatch({ settings: { auto }, aliases: new Map() }, { path: "/chat/completions", body: { model: "uaks/auto", messages: [{ role: "user", content: "hi" }] } }, run);
  assert.deepEqual(seen, ["p/a", "p/b", "p/judge,p/a,p/b"]);
  assert.equal(r.attempts.length, 3);
});

test("refused reasoning parameters are removed", () => {
  assert.deepEqual(adaptPayload({ model: "m", reasoning: {} }, 400, "Reasoning is mandatory for this endpoint"), { model: "m" });
  assert.equal(adaptPayload({ model: "m" }, 400, "Unsupported parameter(s): x"), null);
});

test("admin: the editor loads, previews and rejects unknown targets", async () => {
  const gw = await startGateway();
  try {
    const bad = { categories: [{ name: "general", keywords: [], targets: ["nope/x"] }] };
    await assert.rejects(gw.app.updateSettings({ auto: bad }), /unknown target/);
    for (const f of ["auto", "auto/main.js", "auto/card.js"]) assert.equal((await fetch(`${gw.base}/ui/${f}`)).status, 200);
  } finally {
    await gw.close();
  }
});
