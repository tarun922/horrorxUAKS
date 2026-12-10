import test from "node:test";
import assert from "node:assert/strict";
import { startGateway, mockUpstream, json, chatOk } from "../testkit/helpers.js";
import { pieces, completionToChunks, textCompletionToChunks, toSse } from "../src/core/sse.js";
import { sleep } from "../src/util.js";

const events = (text) =>
  text
    .split("\n\n")
    .map((e) => e.trim())
    .filter(Boolean);
const dataOf = (text) => events(text).filter((e) => e.startsWith("data: ")).map((e) => e.slice(6));
const chunksOf = (text) => dataOf(text).filter((d) => d !== "[DONE]").map((d) => JSON.parse(d));
const joinContent = (chunks) => chunks.map((c) => c.choices?.[0]?.delta?.content || "").join("");

test("sse: text is split into small pieces at word boundaries and loses nothing", () => {
  const text = "The quick brown fox jumps over the lazy dog, again and again, until the sun goes down.";
  const p = pieces(text, 20);
  assert.equal(p.join(""), text);
  assert.ok(p.every((x) => x.length <= 20));
  assert.ok(p.length > 3);
  assert.deepEqual(pieces("short"), ["short"]);
  assert.equal(pieces("x".repeat(100), 30).join("").length, 100, "a single long word is still cut");
  assert.deepEqual(pieces(""), []);
});

test("sse: a chat completion becomes role, content, finish and optional usage chunks", () => {
  const c = chatOk("Hello there, this is a reasonably long answer that should be streamed in more than one piece.");
  const chunks = completionToChunks(c);
  assert.equal(chunks[0].choices[0].delta.role, "assistant");
  assert.equal(chunks.at(-1).choices[0].finish_reason, "stop");
  assert.equal(joinContent(chunks), c.choices[0].message.content);
  assert.ok(chunks.every((x) => x.object === "chat.completion.chunk" && x.id === "chatcmpl-test"));
  assert.ok(!chunks.some((x) => x.usage), "no usage unless it was asked for");
  const withUsage = completionToChunks(c, { includeUsage: true });
  assert.deepEqual(withUsage.at(-1).choices, []);
  assert.equal(withUsage.at(-1).usage.total_tokens, 5);
});

test("sse: tool calls, reasoning, several choices and legacy completions convert", () => {
  const tc = completionToChunks({
    id: "x", model: "m",
    choices: [
      { index: 0, message: { role: "assistant", content: null, reasoning_content: "thinking it over", tool_calls: [{ id: "call_1", type: "function", function: { name: "get_weather", arguments: '{"city":"Pune"}' } }] }, finish_reason: "tool_calls" },
      { index: 1, message: { role: "assistant", content: "second" }, finish_reason: "stop" },
    ],
  });
  const call = tc.find((x) => x.choices[0].delta.tool_calls);
  assert.equal(call.choices[0].delta.tool_calls[0].function.arguments, '{"city":"Pune"}');
  assert.equal(call.choices[0].delta.tool_calls[0].id, "call_1");
  assert.ok(tc.some((x) => x.choices[0].delta.reasoning_content === "thinking it over"));
  assert.equal(tc.filter((x) => x.choices[0]?.finish_reason).map((x) => x.choices[0].finish_reason).join(), "tool_calls,stop");
  assert.ok(tc.some((x) => x.choices[0].index === 1 && x.choices[0].delta.content === "second"));

  const legacy = textCompletionToChunks({ id: "c", model: "m", choices: [{ index: 0, text: "legacy text", finish_reason: "length" }] });
  assert.equal(legacy.map((x) => x.choices[0].text).join(""), "legacy text");
  assert.equal(legacy.at(-1).choices[0].finish_reason, "length");

  assert.equal(toSse("not json", { path: "/chat/completions" }), null);
  assert.equal(toSse(JSON.stringify({ data: [1] }), { path: "/embeddings" }), null);
  assert.match(toSse(JSON.stringify(chatOk("hi")), { path: "/chat/completions" }), /data: \[DONE\]\n\n$/);
});

test("streaming: stream_options and the stream flag reach the provider untouched", async () => {
  const gw = await startGateway();
  const up = await mockUpstream((req, res) => {
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: "hi" } }] })}\n\n`);
    res.end("data: [DONE]\n\n");
  });
  await gw.app.addProvider({ id: "p1", name: "P1", baseUrl: up.url });
  await gw.app.addKeys("p1", ["sk-aaaaaaaa"]);
  try {
    const r = await gw.chat("p1/m", { stream: true, stream_options: { include_usage: true } });
    await r.text();
    assert.equal(up.calls[0].body.stream, true);
    assert.deepEqual(up.calls[0].body.stream_options, { include_usage: true });
  } finally {
    await gw.close();
    await up.close();
  }
});

test("streaming: a provider that ignores stream:true still gets a proper event stream", async () => {
  const gw = await startGateway();
  const up = await mockUpstream((req, res) => json(res, 200, chatOk("This answer came back as one finished JSON body, but the client asked for a stream.")));
  await gw.app.addProvider({ id: "p1", name: "P1", baseUrl: up.url });
  await gw.app.addKeys("p1", ["sk-aaaaaaaa"]);
  try {
    let r = await gw.chat("p1/m", { stream: true });
    assert.equal(r.status, 200);
    assert.match(r.headers.get("content-type"), /text\/event-stream/);
    assert.equal(r.headers.get("x-uaks-stream"), "simulated");
    assert.equal(r.headers.get("x-uaks-provider"), "p1");
    const text = await r.text();
    const chunks = chunksOf(text);
    assert.equal(joinContent(chunks), "This answer came back as one finished JSON body, but the client asked for a stream.");
    assert.ok(chunks.filter((c) => c.choices[0]?.delta?.content).length >= 2, "more than one content piece");
    assert.ok(text.trim().endsWith("data: [DONE]"));
    assert.ok(!chunks.some((c) => c.usage));

    r = await gw.chat("p1/m", { stream: true, stream_options: { include_usage: true } });
    const withUsage = chunksOf(await r.text());
    assert.equal(withUsage.at(-1).usage.total_tokens, 5);

    r = await gw.chat("p1/m");
    assert.equal((await r.json()).choices[0].message.content.startsWith("This answer"), true, "without stream the JSON is returned as before");
    assert.equal(r.headers.get("x-uaks-stream"), null);
  } finally {
    await gw.close();
    await up.close();
  }
});

test("streaming: simulated tool-call streams keep the arguments intact", async () => {
  const gw = await startGateway();
  const up = await mockUpstream((req, res) =>
    json(res, 200, { id: "t", object: "chat.completion", model: "m", choices: [{ index: 0, message: { role: "assistant", content: null, tool_calls: [{ id: "call_9", type: "function", function: { name: "lookup", arguments: '{"q":"uaks"}' } }] }, finish_reason: "tool_calls" }] })
  );
  await gw.app.addProvider({ id: "p1", name: "P1", baseUrl: up.url });
  await gw.app.addKeys("p1", ["sk-aaaaaaaa"]);
  try {
    const chunks = chunksOf(await (await gw.chat("p1/m", { stream: true, tools: [{ type: "function", function: { name: "lookup" } }] })).text());
    const call = chunks.find((c) => c.choices[0]?.delta?.tool_calls);
    assert.equal(call.choices[0].delta.tool_calls[0].function.name, "lookup");
    assert.equal(call.choices[0].delta.tool_calls[0].function.arguments, '{"q":"uaks"}');
    assert.equal(chunks.at(-1).choices[0].finish_reason, "tool_calls");
  } finally {
    await gw.close();
    await up.close();
  }
});

test("streaming: legacy /v1/completions streams too", async () => {
  const gw = await startGateway();
  const up = await mockUpstream((req, res) => json(res, 200, { id: "c", object: "text_completion", model: "m", choices: [{ index: 0, text: "legacy completion text", finish_reason: "stop" }] }));
  await gw.app.addProvider({ id: "p1", name: "P1", baseUrl: up.url });
  await gw.app.addKeys("p1", ["sk-aaaaaaaa"]);
  try {
    const r = await gw.call("/v1/completions", { model: "p1/m", prompt: "hi", stream: true });
    const chunks = chunksOf(await r.text());
    assert.equal(chunks.map((c) => c.choices[0].text).join(""), "legacy completion text");
  } finally {
    await gw.close();
    await up.close();
  }
});

test("streaming: keep-alive comments flow while a slow provider thinks, then the answer arrives", async () => {
  const gw = await startGateway();
  const up = await mockUpstream(async (req, res) => {
    await sleep(1700);
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: "finally" } }] })}\n\n`);
    res.end("data: [DONE]\n\n");
  });
  await gw.app.addProvider({ id: "p1", name: "P1", baseUrl: up.url });
  await gw.app.addKeys("p1", ["sk-aaaaaaaa"]);
  await gw.app.updateSettings({ streamKeepAliveSeconds: 1 });
  try {
    const r = await gw.chat("p1/m", { stream: true });
    assert.equal(r.status, 200);
    const text = await r.text();
    assert.match(text, /^: uaks is waiting for a provider/);
    assert.match(text, /: uaks provider=p1 model=m attempts=1/);
    assert.equal(joinContent(chunksOf(text)), "finally");
    assert.ok(text.trim().endsWith("data: [DONE]"));
  } finally {
    await gw.close();
    await up.close();
  }
});

test("streaming: a failure after keep-alive started is delivered as an event, not lost", async () => {
  const gw = await startGateway();
  const up = await mockUpstream(async (req, res) => {
    await sleep(1400);
    json(res, 500, { error: { message: "boom" } });
  });
  await gw.app.addProvider({ id: "p1", name: "P1", baseUrl: up.url });
  await gw.app.addKeys("p1", ["sk-aaaaaaaa"]);
  await gw.app.updateSettings({ streamKeepAliveSeconds: 1 });
  try {
    const r = await gw.chat("p1/m", { stream: true });
    assert.equal(r.status, 200, "the status was committed when keep-alive started");
    const text = await r.text();
    const errors = chunksOf(text).filter((c) => c.error);
    assert.equal(errors.length, 1);
    assert.equal(errors[0].error.code, "all_upstreams_failed");
    assert.ok(text.trim().endsWith("data: [DONE]"));
    assert.equal(gw.app.stats.list(1)[0].status, 502, "the request log still records the real outcome");
  } finally {
    await gw.close();
    await up.close();
  }
});

test("streaming: fast failures still return a real HTTP error status, with keep-alive on or off", async () => {
  const gw = await startGateway();
  const up = await mockUpstream((req, res) => json(res, 500, { error: { message: "boom" } }));
  await gw.app.addProvider({ id: "p1", name: "P1", baseUrl: up.url });
  await gw.app.addKeys("p1", ["sk-aaaaaaaa"]);
  try {
    let r = await gw.chat("p1/m1", { stream: true });
    assert.equal(r.status, 502, "default keep-alive waits 15 s, so a quick failure is an ordinary error response");
    assert.equal((await r.json()).error.code, "all_upstreams_failed");
    await gw.app.updateSettings({ streamKeepAliveSeconds: 0 });
    r = await gw.chat("p1/m2", { stream: true }); // another model: the first one is cooling down on this key
    assert.equal(r.status, 502);
  } finally {
    await gw.close();
    await up.close();
  }
});

test("settings: the keep-alive interval is clamped to 0 to 120 seconds", async () => {
  const gw = await startGateway();
  try {
    assert.equal(gw.app.settings.streamKeepAliveSeconds, 15);
    assert.equal((await gw.app.updateSettings({ streamKeepAliveSeconds: 999 })).streamKeepAliveSeconds, 120);
    assert.equal((await gw.app.updateSettings({ streamKeepAliveSeconds: -5 })).streamKeepAliveSeconds, 0);
    assert.equal((await gw.app.updateSettings({ streamKeepAliveSeconds: "30" })).streamKeepAliveSeconds, 30);
    const r = await gw.admin("PUT", "/settings", { streamKeepAliveSeconds: 20 });
    assert.equal((await r.json()).settings.streamKeepAliveSeconds, 20);
  } finally {
    await gw.close();
  }
});

test("streaming: a client that leaves during keep-alive cancels the attempt quietly", async () => {
  const gw = await startGateway();
  let upstreamSawClose;
  const closed = new Promise((r) => (upstreamSawClose = r));
  const up = await mockUpstream(async (req, res) => {
    req.on("close", () => {});
    res.on("close", upstreamSawClose);
    await sleep(5000);
    res.end();
  });
  await gw.app.addProvider({ id: "p1", name: "P1", baseUrl: up.url });
  await gw.app.addKeys("p1", ["sk-aaaaaaaa"]);
  await gw.app.updateSettings({ streamKeepAliveSeconds: 1 });
  try {
    const ac = new AbortController();
    const r = await fetch(gw.base + "/v1/chat/completions", { method: "POST", signal: ac.signal, headers: { "content-type": "application/json", authorization: `Bearer ${gw.key}` }, body: JSON.stringify({ model: "p1/m", stream: true, messages: [] }) });
    const reader = r.body.getReader();
    const first = await reader.read();
    assert.match(new TextDecoder().decode(first.value), /^: uaks is waiting/);
    ac.abort();
    await Promise.race([closed, sleep(3000).then(() => { throw new Error("the provider request was not cancelled"); })]);
  } finally {
    await gw.close();
    await up.close();
  }
});
