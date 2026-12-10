# Contributing

Thanks for helping make horrorxUAKS better. Bug reports, new providers, documentation fixes and code are all welcome. This page explains how to work on the project and what a good contribution looks like.

By taking part you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Ways to help

| You want to... | Do this |
|---|---|
| Report a bug | Open an issue with the **Bug report** form. Include the output of `node bin/uaks.js doctor`. **Remove every key first.** |
| Ask for a feature | Open an issue with the **Feature request** form. Describe the problem before the solution. |
| Add or fix a provider | Open a **Provider request** issue, or send a pull request (see below). |
| Fix the docs | Edit the page under `docs/` and open a pull request. Every docs page has an "Edit this page" link on the website. |
| Report a security problem | **Do not open a public issue.** Follow the [security policy](SECURITY.md). |
| Ask a question | Read the [FAQ](docs/faq.md) and [troubleshooting](docs/troubleshooting.md) first, then see [SUPPORT.md](SUPPORT.md). |

## Ground rules

These keep the project small, safe and easy to trust.

1. **No runtime dependencies.** The gateway runs on Node's standard library. `firebase-admin` is the only optional package and is loaded only for Firebase sync. A new dependency needs a very strong reason.
2. **Never log or store prompts, replies or keys.** Not in files, not in the request log, not in errors, not in test snapshots.
3. **Provider keys are write-only.** No API endpoint, page, log line or error may return one.
4. **Stay OpenAI-compatible.** UAKS changes the model name and the key and forwards the rest unchanged.
5. **Every behaviour change needs a test**, and every user-visible change needs a docs update and a line in the [changelog](CHANGELOG.md).

## Set up

You need Node.js 18.17 or newer and git.

```bash
git clone https://github.com/tarun922/horrorxUAKS.git
cd horrorxUAKS
npm test                       # the whole suite, no install needed
node testkit/seed.mjs          # demo gateway with fake providers, prints its address and a client key
```

The demo gateway's admin token is `admin-secret`. Open its address plus `/ui/` to try the dashboard against fake providers.

Run the real thing from source with `node bin/uaks.js init` and `node bin/uaks.js start`.

The code layout is described in [Architecture](docs/architecture.md).

## Tests

```bash
npm test                                   # everything (node --test)
node --test test/gateway.test.js           # one file
```

- Tests use Node's built-in runner. There is nothing to install.
- Tests start **real HTTP servers acting as fake providers** (`testkit/helpers.js`) and run the real gateway against them. Prefer this over mocking internals.
- `testkit/fake-firestore.js` is an in-memory stand-in for Firestore, so Firebase behaviour is tested without a network.
- Write tests that fail when the behaviour breaks. A good habit: break the code on purpose and check the test goes red.
- The suite must pass on Node 18, 20 and 22. CI checks all three.

## Adding a provider

Most contributions are a single entry in `src/providers/presets.js`.

1. Find the provider's documented **chat completions endpoint**. Remove `/chat/completions` from the end. What is left is the `baseUrl`. (Example: `https://api.groq.com/openai/v1/chat/completions` gives `https://api.groq.com/openai/v1`.)
2. Add the entry in the right group:

   ```js
   P("Fast inference", "example", "Example AI", "https://api.example.com/v1", {
     free: false,                       // true only if it has a free tier or free models
     example: "example-large",          // a model name, shown as a hint
     keyUrl: "https://example.com/keys",// the page where people create a key (https)
     note: "Anything people should know, in one or two sentences.",
   }),
   ```

3. Set `verified: true` **only** if you compared the base URL with the provider's own documentation, and say where you checked in the pull request. Otherwise leave it out. Update `CHECKED_ON` when you verify.
4. If the base URL needs the user's own value, put it in braces (`{ACCOUNT_ID}`) and add a `needs:` sentence. UAKS refuses a URL that still contains braces.
5. Regenerate the providers page and run the tests:

   ```bash
   node scripts/gen-providers-doc.mjs
   npm test
   ```

The tests check that ids are unique and valid, every key page is `https`, every preset can be added, and the generated page is up to date.

Providers that only speak their own protocol (not `/chat/completions` in the OpenAI format) are not supported yet and need a design discussion first.

## Documentation and website

The documentation lives in `docs/` and the website is built from it, so there is one source of truth.

- Edit `docs/*.md`. Keep a single `# Title` at the top, short paragraphs, and tables for reference material.
- Link to other pages with relative links (`routes.md`, `../CONTRIBUTING.md`). The website build fails on a broken link.
- `docs/providers.md` is generated. Do not edit it by hand.
- To add a page, create the Markdown file and list it in `site/nav.mjs`.
- Preview the site:

  ```bash
  npm ci --prefix site
  node site/build.mjs
  npx --yes serve site/dist
  ```

Write for someone who is setting this up for the first time. Prefer plain words, show the command, and say what they should see.

## Code style

- ES modules, no build step, no transpiler.
- Two spaces, double quotes, semicolons. `.editorconfig` covers the basics.
- Small functions with clear names. Comments explain **why**, not what.
- Validate input at the edges (the admin API, the CLI) and return clear messages that say what to do next.
- Handle failures the user can cause (a wrong key, no internet) with a plain-language message, not a stack trace.

## Commits and pull requests

- One logical change per pull request. Smaller is easier to review.
- Write commit messages in the imperative: `Add Cerebras preset`, `Fix cooldown after 429`.
- Fill in the pull request template. Tell us **how you tested it**.
- Make sure `npm test` passes and, if you touched docs, that `node site/build.mjs` succeeds.
- Update [CHANGELOG.md](CHANGELOG.md) under **Unreleased**.
- Do not include keys, tokens, `.env` files or service-account JSON, even expired ones.

## Reviews

A maintainer will review your pull request. Expect questions: they are about the change, not about you. Small fixes can be merged quickly; larger ones may need a discussion in an issue first, so open one before you spend a weekend on it.

## License

By contributing you agree that your contribution is licensed under the project's [license](LICENSE).

Maintainers: see [Maintaining the repository](docs/maintaining.md).
