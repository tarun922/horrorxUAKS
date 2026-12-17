import test from "node:test";
import assert from "node:assert/strict";
import { startGateway, mockUpstream, json, chatOk } from "../testkit/helpers.js";

test("free models: tools are emulated, long chats are trimmed, gone models are skipped", async () => {
  const gw = await startGateway();
  const seen = [];
  const up = await mockUpstream((req, res, body) => {
    seen.push(body.model);
    if (body.model === "gone") return json(res, 404, { error: { message: "This model is unavailable for free." } });
    if (body.tools) return json(res, 400, { error: { message: "Tools are not supported by this model" } });
    if (body.messages.some((m) => m.content === "old")) return json(res, 400, { error: { message: "maximum context length exceeded" } });
    json(res, 200, chatOk('<tool_call>{"name":"ls","arguments":{"d":"."}}</tool_call>'));
  });
  await gw.app.addProvider({ id: "p1", name: "P1", baseUrl: up.url });
  await gw.app.addKeys("p1", ["sk-upstream-aaaaaaaa"]);
  const body = { model: "p1/gone,p1/m", tools: [{ type: "function", function: { name: "ls", parameters: { type: "object" } } }], messages: [{ role: "user", content: "old" }, { role: "assistant", content: "a" }, { role: "user", content: "new" }] };
  try {
    const r = await (await gw.call("/v1/chat/completions", body)).json();
    assert.equal(r.choices[0].message.tool_calls[0].function.name, "ls");
    seen.length = 0;
    await gw.call("/v1/chat/completions", body);
    assert.ok(!seen.includes("gone"));
  } finally {
    await gw.close();
    await up.close();
  }
});
