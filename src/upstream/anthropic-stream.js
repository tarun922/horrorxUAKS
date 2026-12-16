/** reads a native Anthropic event stream and hands it on as Chat Completions chunks */
export const cite = (c) => ({ type: "url_citation", url_citation: { url: c.url, title: c.title || c.url } });

export function chatReader(reader) {
  const dec = new TextDecoder();
  const tools = new Set();
  let buf = "";
  let input = 0;
  const chunk = (delta, extra = {}) => `data: ${JSON.stringify({ object: "chat.completion.chunk", choices: [{ index: 0, delta, finish_reason: null, ...extra }] })}\n\n`;

  function convert(e) {
    const i = e.index;
    if (e.type === "message_start") input = e.message.usage?.input_tokens || 0;
    if (e.type === "content_block_start" && e.content_block.type === "tool_use") {
      tools.add(i);
      return chunk({ tool_calls: [{ index: i, id: e.content_block.id, type: "function", function: { name: e.content_block.name, arguments: "" } }] });
    }
    if (e.type === "content_block_delta") {
      const d = e.delta;
      if (d.type === "text_delta") return chunk({ content: d.text });
      if (d.type === "input_json_delta" && tools.has(i)) return chunk({ tool_calls: [{ index: i, function: { arguments: d.partial_json } }] });
      if (d.type === "citations_delta" && d.citation?.url) return chunk({ annotations: [cite(d.citation)] });
    }
    if (e.type === "message_delta") {
      const out = e.usage?.output_tokens || 0;
      const why = e.delta.stop_reason === "tool_use" ? "tool_calls" : e.delta.stop_reason === "max_tokens" ? "length" : "stop";
      return `data: ${JSON.stringify({ choices: [{ index: 0, delta: {}, finish_reason: why }], usage: { prompt_tokens: input, completion_tokens: out, total_tokens: input + out } })}\n\n`;
    }
    if (e.type === "message_stop") return "data: [DONE]\n\n";
    if (e.type === "error") return `data: ${JSON.stringify({ error: { message: e.error?.message, code: e.error?.type === "overloaded_error" ? 529 : 502 } })}\n\n`;
    return "";
  }

  return {
    async read() {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) return { done };
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop();
        let out = "";
        for (const l of lines) if (l.startsWith("data:")) out += convert(JSON.parse(l.slice(5)));
        if (out) return { done: false, value: Buffer.from(out) };
      }
    },
    cancel: () => reader.cancel(),
  };
}
