/** sends text and function call arguments as they arrive; custom tool calls go out once complete */
import { sse, uid } from "./util.js";

export function responsesStream(res, custom = new Set()) {
  let seq = 0;
  let next = 0;
  let message = null;
  const calls = new Map(); // call_id -> { at, id }
  const send = (name, data) => res.write(sse(name, { sequence_number: seq++, ...data }));
  send("response.created", { response: { id: uid("resp_"), object: "response", status: "in_progress", output: [] } });

  function text(delta) {
    if (!message) {
      message = { at: next++, id: uid("msg_") };
      send("response.output_item.added", { output_index: message.at, item: { type: "message", id: message.id, role: "assistant", status: "in_progress", content: [] } });
    }
    send("response.output_text.delta", { output_index: message.at, content_index: 0, item_id: message.id, delta });
  }

  function tool(t) {
    let c = calls.get(t.id);
    if (!c) {
      if (!t.name || custom.has(t.name)) return;
      c = { at: next++, id: uid("fc_") };
      calls.set(t.id, c);
      send("response.output_item.added", { output_index: c.at, item: { type: "function_call", id: c.id, call_id: t.id, name: t.name, arguments: "", status: "in_progress" } });
    }
    if (t.args) send("response.function_call_arguments.delta", { output_index: c.at, item_id: c.id, delta: t.args });
  }

  return {
    add(e) {
      if (e.text) text(e.text);
      if (e.tool) tool(e.tool);
    },
    end(response) {
      const ordered = response.output.map((item) => {
        const live = item.type === "message" ? message : calls.get(item.call_id);
        const at = live ? live.at : next++;
        if (live) item.id = live.id;
        else send("response.output_item.added", { output_index: at, item });
        return { at, item };
      });
      ordered.sort((a, b) => a.at - b.at);
      for (const { at, item } of ordered) {
        if (item.type === "function_call") send("response.function_call_arguments.done", { output_index: at, item_id: item.id, arguments: item.arguments });
        send("response.output_item.done", { output_index: at, item });
      }
      send("response.completed", { response: { ...response, output: ordered.map((o) => o.item) } });
      res.end();
    },
  };
}
