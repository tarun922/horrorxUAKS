import test from "node:test";
import assert from "node:assert/strict";
import { multiDispatch } from "../src/multi/index.js";

const reply = (content) => ({ attempts: [1], out: { buf: Buffer.from(JSON.stringify({ choices: [{ message: { content } }] })) } });
const app = { settings: { auto: { multi: { models: ["p/a", "p/b"], lead: "p/l", waitSeconds: 5 } } }, aliases: new Map() };
const args = { path: "/chat/completions", body: { model: "uaks/multi", tools: undefined, messages: [{ role: "user", content: "code it" }] } };

test("drafts go to the lead; a cut-off answer falls back to a complete draft", async () => {
  const seen = [];
  const run = async (_a, { body }) => {
    seen.push(body.model);
    return reply(body.model.startsWith("p/l") ? "```js\nbroken" : "fine");
  };
  const r = await multiDispatch(app, args, run);
  assert.deepEqual(seen, ["p/a", "p/b", "p/l,p/a,p/b"]);
  assert.match(r.out.buf.toString(), /fine/);
});
