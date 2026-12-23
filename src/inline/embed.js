/** uaks/embed: /v1/embeddings through the models you chose, for code indexing in editors */
import { HttpError } from "../util.js";
import { DEFAULT_INLINE } from "./config.js";

export const EMBED_MODEL = "uaks/embed";
const known = new WeakMap(); // app -> { first, size }: the vector size the first model sets

const sizeOf = (r) => {
  try {
    return JSON.parse(r.out.buf.toString("utf8")).data?.[0]?.embedding?.length || 0;
  } catch {
    return 0;
  }
};

/** the first model sets the vector size; a fallback is used only if it gives the same size, so an index never mixes sizes */
export async function embedDispatch(app, args, run) {
  const models = (app.settings.auto?.inline || DEFAULT_INLINE).embedModels || [];
  if (!models.length) throw new HttpError(400, "uaks/embed has no models. Add embedding models at /ui/auto.", { code: "embed_not_configured" });
  if (known.get(app)?.first !== models[0]) known.set(app, { first: models[0], size: 0 });
  const state = known.get(app);
  let last;
  for (const [i, m] of models.entries()) {
    try {
      const r = await run(app, { ...args, body: { ...args.body, model: m } });
      const n = sizeOf(r);
      if (i === 0 && n) state.size = n;
      if (i > 0 && (!state.size || (n && n !== state.size))) {
        last = new HttpError(502, `${m} gave vectors of size ${n}, but this route uses ${state.size || "a size not known yet"}. It was skipped so your index is not mixed.`, { code: "embed_size_mismatch" });
        continue;
      }
      return r;
    } catch (e) {
      if (args.signal?.aborted) throw e;
      last = e;
    }
  }
  throw last;
}
