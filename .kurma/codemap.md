# Code Map
_Generated 2026-12-19T07:13:17Z (145 files)_

## /
- `CHANGELOG.md` — Changelog, Unreleased, 0.1.0 - 2026-12-06
- `CODE_OF_CONDUCT.md` — Contributor Covenant Code of Conduct, Our Pledge, Our Standards, Enforcement Responsibilities, Scope, Enforcement, Enforcement Guidelines, Attribution
- `CONTRIBUTING.md` — Contributing, Ways to help, Ground rules, Set up, Tests, Adding a provider, Documentation and website, Code style, Commits and pull requests, Reviews, License
- `README.md` — horrorxUAKS, Multi-model orchestration, Why, Quick start, What it does, Documentation, Contributing, Tests, License
- `SECURITY.md` — Security policy, Reporting a vulnerability, What to expect, Supported versions, What counts as a vulnerability, How the project protects keys, Safe harbor, Keeping your own installation safe
- `SUPPORT.md` — Getting help, Still stuck?
- `helo.md` — Hello
- `run.kurma`

## bin
- `uaks.js` — openApp, main, init, start, doctor, printVerify, verifyCmd, migrateCmd, reportLocalVault, presets, providerCmd, keyCmd, clientCmd, status

## docs
- `GUIDE.md` — horrorxUAKS guide, 1. The four words you need, 2. Install and first start, 3. Get provider keys, 4. Add providers and keys, 5. Make routes (fallback chains), 6. Create a client key and connect an agent, 7. Sync with Firebase, 8. Get a public URL with Cloudflare, 9. Keep it running, 10. When something goes wrong, 11. Looking after your keys
- `PROVIDERS.md` — Providers, Gateways and routers, Free tiers and credits, Fast inference, Model makers, Asia model makers, Local and self-hosted, Custom, Something missing?
- `README.md` — Documentation
- `admin-api.md` — Admin API, Authentication, Read, Providers, Provider keys, Clients, Routes, Settings, Try and verify, Errors
- `agent.md` — uaks/agent: tools, skills and MCP, Skills, MCP servers
- `agents.md` — Connect any CLI or agent, Claude Code, Codex CLI (`~/.codex/config.toml`), Other OpenAI-compatible tools, Gemini CLI, Any format, any provider, Limits
- `architecture.md` — Architecture, The pieces, Life of a request, The key pool, Data model, The vault, Stores, The web UI, The tunnel, Tests
- `auto-route.md` — uaks/auto: multi-model orchestration, Client key limits, Free models
- `cli.md` — Command line, Commands, Examples, first run, add providers from a script, add one more key later, create a client key with a limit, Firebase, Notes, Exit codes
- `clients.md` — Client keys, Create one, Using a client key, Limits, Manage, Good habits
- `cloudflare-tunnel.md` — Cloudflare tunnel, Quick tunnel or named tunnel, What `uaks` does for you, What is exposed, Troubleshooting
- `concepts.md` — How it works, The four words, Which model does a request use?, What happens when something goes wrong, Key selection, What is stored, and where, Response headers
- `configuration.md` — Configuration, Environment variables, Settings (web UI), Files in the data directory, Limits, Presets
- `connect-agents.md` — Connect an agent, SDKs, Environment variables, Tools, Local or public address?, What is supported, Check it from a terminal
- `deployment.md` — Deployment, Requirements, Run in the foreground, Run in the background, Kaggle and Colab, A server, What survives a restart, Backups, Updating, Run several instances
- `faq.md` — FAQ, Basics, Using it, Keys and security, Setup, Behaviour, Contributing
- `firebase.md` — Firebase sync, Set it up, Check that your keys are really in Firebase, You already had keys before turning on Firebase, A second machine, What Firebase holds, Gateways sharing a vault, Troubleshooting
- `getting-started.md` — Getting started, What you need, 1. Get the code and start it, 2. Add a provider and its keys, 3. Make a route, 4. Point an agent at it, 5. Check your setup, Where to go next
- `http-api.md` — HTTP API, Authentication, Endpoints, The model field, Streaming, Response headers, Errors, `GET /v1/models`, `GET /.well-known/uaks`, CORS, Example, Not supported
- `maintaining.md` — Maintaining the repository, First-time setup, The website, Keeping the providers page current, Making a release, Dependabot
- `multi-route.md` — uaks/multi: several models, one task
- `providers.md` — Providers, Gateways and routers, Free tiers and credits, Fast inference, Model makers, Asia model makers, Local and self-hosted, Custom, Something missing?
- `recipes.md` — Recipes: make any agent work infinitely, Free first, paid last, Many accounts, one provider, The same open model on three hosts, Coding agent, Agents that hard-code a model name, One client key per agent, Keep it up when your laptop sleeps, Chain models without setup, Local model as the last resort
- `routes.md` — Routes and fallback, Create one, How a request travels through a route, Without a route, Fallback route for unknown names, Route design tips, Editing and removing
- `security.md` — Security, What is protected, and how, The web UI, Tampering with the stored configuration, Who can do what, Recommendations, Known limits, Reporting a vulnerability
- `troubleshooting.md` — Troubleshooting and errors, What your agent sees, In the UI and CLI, Keys keep getting disabled or cooling down, Slow first token, Still stuck?
- `web-ui.md` — The web UI, Overview, Providers, Routes, Clients, Connect an agent, Settings, On a phone, Local only while a tunnel is on

## scripts
- `add-skills.mjs`
- `capture-screenshots.py` — shot
- `gen-providers-doc.mjs` — render
- `set-repo.mjs` — setRepo

## site
- `build.mjs` — describe, render, head, topbar, footer, sidebar, docPage, searchEntries
- `landing.mjs` — landingBody
- `nav.mjs`

## site/assets
- `site.js` — fallback, select, load, esc, search, snippet, show, open

## src
- `admin.js` — modelList, readObject, handleAdmin
- `app.js` — cleanBaseUrl, App
- `config.js` — loadEnvFile, loadConfig, bootstrap
- `crypto.js` — Vault, safeEqual
- `http.js` — sendJson, readJson
- `index.js`
- `migrate.js` — migrate, missingIn, openLocalVault, inspectLocalVault, importLocalVault
- `server.js` — corsHeaders, listModels, handleProxy, serveUi, createServer
- `tunnel.js` — findCloudflared, installCloudflared, Tunnel
- `util.js` — HttpError, clip, safeJson, parseDuration, globToRegExp

## src/agent
- `index.js` — agentDispatch

## src/auto
- `classify.js` — lastUserText, classify
- `config.js` — cleanAuto
- `council.js` — council
- `index.js` — autoDispatch
- `plan.js` — plan
- `validate.js` — validateAuto

## src/compat
- `anthropic-in.js` — fromAnthropic
- `anthropic-out.js` — toAnthropic
- `anthropic-stream.js` — anthropicStream
- `events.js` — collector
- `gemini.js` — fromGemini, toGemini, geminiStream
- `handler.js` — handleCompat
- `model.js`
- `responses-in.js` — fromResponses
- `responses-out.js` — toResponses
- `responses-stream.js` — responsesStream, text, tool
- `util.js`
- `web.js`

## src/core
- `access.js` — narrow
- `adapt.js` — adaptPayload
- `idle.js` — idleReader
- `pool.js` — cooldownFromHeaders, Pool
- `router.js` — resolveChain, isContentRejection, classify, failure, sniffError, usageOf, tryOnce, dispatch, dispatchChain, runChain, buildFailure, pumpStream
- `sse.js` — pieces, completionToChunks, textCompletionToChunks, toSse
- `stats.js` — Stats, Limiter

## src/free
- `dead.js` — markDead
- `repair.js` — repair
- `tools.js` — emulate, parseCalls
- `trim.js` — trim

## src/multi
- `advisors.js` — askAdvisors
- `brief.js` — withBrief
- `check.js` — looksBroken
- `config.js`
- `history.js` — plainHistory
- `index.js` — multiDispatch
- `review.js` — review

## src/providers
- `presets.js`

## src/store
- `base.js` — CachedStore
- `file.js` — FileStore
- `firestore.js` — FirestoreStore
- `index.js` — createStore

## src/tools
- `calc.js` — calculate
- `index.js` — allTools
- `install.js` — installSkills
- `jobs.js` — startInstall
- `manage.js` — writeServers, managePlugins
- `mcp.js` — start, readServers, reloadMcp, connect, mcpTools
- `skills.js` — listSkills, readAll, searchSkills, readSkill
- `web.js` — parseDuck, webSearch, assertPublic, fetchPage

## src/upstream
- `anthropic-stream.js` — chatReader, convert
- `anthropic.js` — toMessages, fromMessage

## test
- `access.test.js`
- `agent.test.js`
- `auto.test.js`
- `bughunt.test.js`
- `bughunt2.test.js`
- `compat.test.js`
- `content.test.js`
- `core.test.js` — makePool
- `free.test.js`
- `gateway.test.js`
- `localvault.test.js` — makeLocal
- `mcp.test.js`
- `multi.test.js`
- `plugins.test.js`
- `presets.test.js`
- `repo.test.js`
- `site.test.js`
- `store.test.js`
- `streaming.test.js`
- `upstream.test.js`
- `verify.test.js`

## testkit
- `fake-firestore.js` — FakeCloud
- `helpers.js` — mockUpstream, startGateway
- `seed.mjs`

## web
- `app.js` — h, ago, countdown, toast, copyText, api, modal, showLogin, showShell, refresh, head, keyChip, statusChip, drawPulse, pollStats, endpoints, triesBlock, recentTable
- `auto.js` — api

## web/auto
- `api.js` — api
- `card.js` — card
- `catalog.js`
- `chips.js` — chips
- `dom.js` — h, say
- `main.js` — draw, setModels
- `multi.js` — drawMulti, bindMulti
- `picker.js` — picker, render
- `tools.js` — exportFile, importFile

## web/plugins
- `main.js` — load
- `mcp.js` — drawServers, bindMcp
- `skills.js` — drawSkills, show, follow, bindSkills
- `toast.js` — toast, busy
