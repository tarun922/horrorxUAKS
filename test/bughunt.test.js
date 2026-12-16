import test from "node:test";
import assert from "node:assert/strict";
import { startGateway, mockUpstream, json } from "../testkit/helpers.js";
import { council } from "../src/auto/council.js";
import { toMessages } from "../src/upstream/anthropic.js";

test("bad compat bodies get a 400, not a 500", async () => {
  const gw = await startGateway();
  try {
    for (const [path, body] of [["/v1/messages", null], ["/v1/messages", { model: "x", messages: 5 }], ["/v1/responses", { model: "x", input: "hi", previous_response_id: "resp_1" }]]) {
      assert.equal((await gw.call(path, body ?? [])).status, 400, path);
    }
  } finally {
    await gw.close();
  }
});

test("council falling back to a draft still streams to a streaming client", async () => {
  let n = 0;
  const run = async () => {
    if (++n === 3) throw new Error("judge down");
    return { attempts: [], out: { wantsStream: false, buf: Buffer.from('{"choices":[{"message":{"content":"d"}}]}') } };
  };
  const r = await council({}, { stream: true, body: { messages: [{ role: "user", content: "q" }] } }, ["a/1", "a/2"], "", run);
  assert.equal(r.out.wantsStream, true);
});

test("empty turns are not sent to an Anthropic provider", () => {
  const m = toMessages({ messages: [{ role: "user", content: "a" }, { role: "assistant", content: "" }, { role: "user", content: "b" }] });
  assert.ok(m.messages.every((x) => x.content.length));
});

test("a client that leaves stops the upstream stream", async () => {
  const gw = await startGateway();
  let upstreamClosed = false;
  const up = await mockUpstream((req, res) => {
    res.writeHead(200, { "content-type": "text/event-stream" });
    const t = setInterval(() => res.write('data: {"choices":[{"delta":{"content":"x"}}]}\n\n'), 20);
    res.on("close", () => { upstreamClosed = true; clearInterval(t); });
    setTimeout(() => res.end(), 3000).unref();
  });
  await gw.app.addProvider({ id: "p1", name: "P1", baseUrl: up.url });
  await gw.app.addKeys("p1", ["sk-upstream-aaaaaaaa"]);
  try {
    const r = await gw.call("/v1/messages", { model: "p1/m", stream: true, messages: [{ role: "user", content: "hi" }] });
    const reader = r.body.getReader();
    await reader.read();
    await reader.cancel();
    await new Promise((ok) => setTimeout(ok, 600));
    assert.equal(upstreamClosed, true);
  } finally {
    await gw.close();
    await up.close();
  }
});
