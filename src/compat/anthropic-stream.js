import { sse, uid } from "./util.js";

export function anthropicStream(res, model) {
  let index = -1;
  let open = null;
  res.write(sse("message_start", { message: { id: uid("msg_"), type: "message", role: "assistant", model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 0, output_tokens: 0 } } }));
  const close = () => open !== null && res.write(sse("content_block_stop", { index }));
  const start = (key, content_block) => {
    close();
    open = key;
    res.write(sse("content_block_start", { index: ++index, content_block }));
  };
  const delta = (d) => res.write(sse("content_block_delta", { index, delta: d }));
  return {
    add(e) {
      if (e.text) {
        if (open !== "text") start("text", { type: "text", text: "" });
        delta({ type: "text_delta", text: e.text });
      }
      if (e.tool) {
        const key = `tool${e.tool.index}`;
        if (open !== key) start(key, { type: "tool_use", id: e.tool.id || uid("toolu_"), name: e.tool.name, input: {} });
        if (e.tool.args) delta({ type: "input_json_delta", partial_json: e.tool.args });
      }
    },
    end(msg) {
      close();
      res.write(sse("message_delta", { delta: { stop_reason: msg.stop_reason, stop_sequence: null }, usage: msg.usage }));
      res.end(sse("message_stop", {}));
    },
  };
}
