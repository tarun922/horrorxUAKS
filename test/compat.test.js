import test from "node:test";
import assert from "node:assert/strict";
import { startGateway, mockUpstream, json, chatOk } from "../testkit/helpers.js";

test("Anthropic and Responses clients work, streamed and plain", async () => {
  const gw = await startGateway();
  const up = await mockUpstream((req, res) => json(res, 200, chatOk("hello")));
  await gw.app.addProvider({ id: "p1", name: "P1", baseUrl: up.url });
  await gw.app.addKeys("p1", ["sk-upstream-aaaaaaaa"]);
  try {
    let r = await gw.call("/v1/messages?beta=true", { model: "p1/m", max_tokens: 9, messages: [{ role: "user", content: "hi" }] });
    assert.equal((await r.json()).content[0].text, "hello");
    r = await gw.call("/v1/responses", { model: "p1/m", input: "hi", stream: true });
    assert.match(await r.text(), /event: response\.completed/);
  } finally {
    await gw.close();
    await up.close();
  }
});

test("Gemini format and live Anthropic streaming", async () => {
  const gw = await startGateway();
  const up = await mockUpstream((req, res) => {
    if (!req.url.includes("chat")) return json(res, 404, {});
    res.writeHead(200, { "content-type": "text/event-stream" });
    for (const content of ["hel", "lo"]) res.write(`data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`);
    res.end("data: [DONE]\n\n");
  });
  await gw.app.addProvider({ id: "p1", name: "P1", baseUrl: up.url });
  await gw.app.addKeys("p1", ["sk-upstream-aaaaaaaa"]);
  try {
    let r = await gw.call("/v1beta/models/p1/m:streamGenerateContent?alt=sse", { contents: [{ role: "user", parts: [{ text: "hi" }] }] });
    assert.match(await r.text(), /"text":"hel"[\s\S]*"text":"lo"/);
    r = await gw.call("/v1/messages", { model: "p1/m", stream: true, messages: [{ role: "user", content: "hi" }] });
    assert.match(await r.text(), /"text":"hel"[\s\S]*"text":"lo"[\s\S]*message_stop/);
  } finally {
    await gw.close();
    await up.close();
  }
});
