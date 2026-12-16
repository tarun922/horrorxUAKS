# uaks/auto: multi-model orchestration

UAKS includes Fugu-like multi-model orchestration behind one model name, `uaks/auto`. It reads each request, picks a category, and sends the work to the models you chose for it.

| Mode | What happens |
| --- | --- |
| `single` | The category's targets are tried in order, with the usual key rotation and fallback. |
| `council` | Up to three targets draft in parallel, then the `judge` model writes the final answer. |

Council mode costs up to four requests per message. Requests with tools always use `single`.

Edit everything at `http://127.0.0.1:8787/ui/auto`, or send `PUT /admin/api/settings` with an `auto` object. A category with no targets uses all your enabled routes.

Categories are picked by keyword matches; short messages go to the category with `maxChars`, and the rest to `general`.
