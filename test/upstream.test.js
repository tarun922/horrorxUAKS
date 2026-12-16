import test from "node:test";
import assert from "node:assert/strict";
import { startGateway, mockUpstream } from "../testkit/helpers.js";
import { toMessages, fromMessage } from "../src/upstream/anthropic.js";

test("chat <-> Anthropic provider", () => {
  const m = toMessages({ model: "c", messages: [{ role: "system", content: "s" }, { role: "user", content: "hi" }] });
  assert.equal(m.system, "s");
  assert.equal(m.messages.length, 1);
  assert.equal(fromMessage({ content: [{ type: "text", text: "yo" }] }).choices[0].message.content, "yo");
});

test("native Anthropic stream reaches a Responses client live, with sources and tool arguments", async () => {
  const gw = await startGateway();
  const up = await mockUpstream((req, res) => {
    res.writeHead(200, { "content-type": "text/event-stream" });
    const send = (o) => res.write(`data: ${JSON.stringify(o)}\n\n`);
    send({ type: "message_start", message: { usage: { input_tokens: 2 } } });
    send({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "hey" } });
    send({ type: "content_block_delta", index: 0, delta: { type: "citations_delta", citation: { url: "https://example.com", title: "Ex" } } });
    send({ type: "content_block_start", index: 1, content_block: { type: "tool_use", id: "t1", name: "ls" } });
    send({ type: "content_block_delta", index: 1, delta: { type: "input_json_delta", partial_json: "{}" } });
    send({ type: "message_delta", delta: { stop_reason: "tool_use" }, usage: { output_tokens: 3 } });
    res.end(`data: ${JSON.stringify({ type: "message_stop" })}\n\n`);
  });
  await gw.app.addProvider({ id: "a1", name: "A1", baseUrl: up.url + "/anthropic" });
  await gw.app.addKeys("a1", ["sk-upstream-aaaaaaaa"]);
  try {
    const r = await gw.call("/v1/responses", { model: "a1/c", input: "hi", stream: true });
    const t = await r.text();
    assert.match(t, /"delta":"hey"/);
    assert.match(t, /function_call_arguments\.delta/);
    assert.match(t, /url_citation/);
  } finally {
    await gw.close();
    await up.close();
  }
});
