# uaks/inline: fast autocomplete

Use `uaks/inline` as the model for inline suggestions in your editor (Continue, Cline autocomplete and others). It works on `/v1/completions` (with `suffix`) and on chat completions.

- **Fast models race.** The first good answer wins and the rest are cancelled.
- **No error while typing.** If nobody answers within the time limit, the editor gets an empty suggestion.
- **Clean output.** Code fences are removed, and text the model repeated from before or after the cursor is cut.
- **Instant repeats.** Recent suggestions are remembered.

**Add fast models first** at `/ui/auto` under uaks/inline: small ones (flash, mini, small, codestral) answer in under a second. Large models are too slow for typing. Each suggestion costs one request per racing model.
