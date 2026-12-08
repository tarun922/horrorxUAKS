## What does this change?

<!-- A sentence or two. Link the issue it closes, if any: "Closes #123". -->

## How did you test it?

<!-- Commands you ran, or the behaviour you checked. -->

## Checklist

- [ ] `npm test` passes
- [ ] I added or updated tests for the behaviour I changed
- [ ] I updated the docs (`docs/`) and `CHANGELOG.md` under **Unreleased**
- [ ] If I added a provider: I ran `node scripts/gen-providers-doc.mjs`, and I set `verified: true` only after comparing the base URL with the provider's own docs
- [ ] No keys, tokens, `.env` files or service-account JSON are included
- [ ] This adds no runtime dependency
