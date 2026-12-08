# Providers

Every provider below is a built-in preset in the **Add provider** form (or `node bin/uaks.js provider add <preset>`). This page is generated from `src/providers/presets.js`; do not edit it by hand.

- **Checked** means the base URL was compared with the provider's own documentation on 2026-12-04. **From memory** means it was not re-checked: if requests return 404, open the provider's docs, copy the base URL, and edit it in the UI.
- A base URL is the address that comes right before `/chat/completions`.
- **Free** means a free tier or free models exist. Limits change often, so read the provider's page before you rely on it.
- Example model names are only hints. Use **Refresh models** in the UI to see what a provider really serves.

52 presets, 20 with a free tier, 17 with a checked base URL.

## Gateways and routers

| Preset | Provider | Base URL | Get a key | Example model | Free | URL |
|---|---|---|---|---|---|---|
| `aihubmix` | AIHubMix | `https://aihubmix.com/v1` | [page](https://console.aihubmix.com/) | `gpt-4o-mini` | yes | checked |
| `openrouter` | OpenRouter | `https://openrouter.ai/api/v1` | [page](https://openrouter.ai/keys) | `openrouter/auto` | yes | checked |
| `vercel` | Vercel AI Gateway | `https://ai-gateway.vercel.sh/v1` | [page](https://vercel.com/dashboard) | `openai/gpt-4o-mini` | no | from memory |
| `requesty` | Requesty | `https://router.requesty.ai/v1` | [page](https://app.requesty.ai/) | `openai/gpt-4o-mini` | no | from memory |
| `huggingface` | Hugging Face Inference Providers | `https://router.huggingface.co/v1` | [page](https://huggingface.co/settings/tokens) | `meta-llama/Llama-3.3-70B-Instruct` | yes | from memory |
| `cloudflare-aig` | Cloudflare AI Gateway (unified API) | `https://gateway.ai.cloudflare.com/v1/{ACCOUNT_ID}/{GATEWAY_ID}/compat` | [page](https://dash.cloudflare.com/) | `openai/gpt-4o-mini` | no | from memory |

- **AIHubMix:** One key for OpenAI, Claude, Gemini, Grok, Kimi, MiMo and more. A few models are listed as free; their limits are small.
- **OpenRouter:** Hundreds of models behind one key. Model ids ending in :free cost nothing, with daily limits that depend on your account.
- **Vercel AI Gateway:** Model ids look like openai/gpt-4o-mini. Create the key under AI Gateway in your Vercel dashboard.
- **Hugging Face Inference Providers:** Use a token that is allowed to call Inference Providers. Accounts get a small monthly credit.
- **Cloudflare AI Gateway (unified API):** Replace {ACCOUNT_ID} and {GATEWAY_ID} in the Base URL. Cloudflare marks this endpoint as legacy for plain chat; the Workers AI preset uses the newer one.

## Free tiers and credits

| Preset | Provider | Base URL | Get a key | Example model | Free | URL |
|---|---|---|---|---|---|---|
| `groq` | Groq | `https://api.groq.com/openai/v1` | [page](https://console.groq.com/keys) | `llama-3.3-70b-versatile` | yes | from memory |
| `gemini` | Google Gemini (OpenAI-compatible) | `https://generativelanguage.googleapis.com/v1beta/openai` | [page](https://aistudio.google.com/apikey) | `gemini-2.5-flash` | yes | from memory |
| `github` | GitHub Models | `https://models.github.ai/inference` | [page](https://github.com/settings/personal-access-tokens) | `openai/gpt-4.1-mini` | yes | from memory |
| `nvidia` | NVIDIA NIM | `https://integrate.api.nvidia.com/v1` | [page](https://build.nvidia.com) | `meta/llama-3.3-70b-instruct` | yes | checked |
| `cloudflare` | Cloudflare Workers AI | `https://api.cloudflare.com/client/v4/accounts/{ACCOUNT_ID}/ai/v1` | [page](https://dash.cloudflare.com/profile/api-tokens) | `@cf/meta/llama-3.3-70b-instruct-fp8-fast` | yes | checked |
| `cerebras` | Cerebras | `https://api.cerebras.ai/v1` | [page](https://cloud.cerebras.ai) | `llama-3.3-70b` | yes | from memory |
| `sambanova` | SambaNova | `https://api.sambanova.ai/v1` | [page](https://cloud.sambanova.ai/apis) | `Meta-Llama-3.3-70B-Instruct` | yes | from memory |
| `mistral` | Mistral | `https://api.mistral.ai/v1` | [page](https://console.mistral.ai/api-keys) | `mistral-small-latest` | yes | from memory |
| `cohere` | Cohere (compatibility API) | `https://api.cohere.ai/compatibility/v1` | [page](https://dashboard.cohere.com/api-keys) | `command-r-plus` | yes | from memory |
| `siliconflow` | SiliconFlow (international) | `https://api.siliconflow.com/v1` | [page](https://cloud.siliconflow.com/account/ak) | `Qwen/Qwen2.5-7B-Instruct` | yes | from memory |
| `novita` | Novita AI | `https://api.novita.ai/openai/v1` | [page](https://novita.ai/settings/key-management) | `deepseek/deepseek-v3.2` | yes | checked |

- **Groq:** Very fast. The free tier has per-model rate limits, which is exactly what UAKS key rotation is for.
- **Google Gemini (OpenAI-compatible):** Create the key in Google AI Studio. The free tier has per-minute and per-day limits.
- **GitHub Models:** Use a GitHub personal access token with the models permission. Free use is rate limited.
- **NVIDIA NIM:** Free credits for developers. Pick a model on build.nvidia.com, then use its id.
- **Cloudflare Workers AI:** Open models on Cloudflare's network with a free daily allowance. Model ids start with @cf/. Replace {ACCOUNT_ID} in the Base URL with your Cloudflare account id. Create an API token with the Workers AI permission.
- **Cerebras:** Extremely fast inference with a free tier.
- **Mistral:** Has a free experimentation tier with low limits.
- **Cohere (compatibility API):** Trial keys are free but rate limited and not for production.
- **SiliconFlow (international):** Some small models are free. Accounts on siliconflow.com and siliconflow.cn are separate.
- **Novita AI:** New accounts get free credits. Model ids look like vendor/model.

## Fast inference

| Preset | Provider | Base URL | Get a key | Example model | Free | URL |
|---|---|---|---|---|---|---|
| `together` | Together AI | `https://api.together.xyz/v1` | [page](https://api.together.ai/settings/api-keys) | `meta-llama/Llama-3.3-70B-Instruct-Turbo` | no | from memory |
| `fireworks` | Fireworks AI | `https://api.fireworks.ai/inference/v1` | [page](https://fireworks.ai/account/api-keys) | `accounts/fireworks/models/llama-v3p3-70b-instruct` | no | from memory |
| `deepinfra` | DeepInfra | `https://api.deepinfra.com/v1/openai` | [page](https://deepinfra.com/dash/api_keys) | `meta-llama/Llama-3.3-70B-Instruct` | no | from memory |
| `hyperbolic` | Hyperbolic | `https://api.hyperbolic.xyz/v1` | [page](https://app.hyperbolic.xyz/settings) | `meta-llama/Llama-3.3-70B-Instruct` | no | from memory |
| `chutes` | Chutes | `https://llm.chutes.ai/v1` | [page](https://chutes.ai/) | `deepseek-ai/DeepSeek-V3` | no | from memory |
| `featherless` | Featherless | `https://api.featherless.ai/v1` | [page](https://featherless.ai/) | `meta-llama/Meta-Llama-3.1-8B-Instruct` | no | from memory |
| `venice` | Venice | `https://api.venice.ai/api/v1` | [page](https://venice.ai/settings/api) | `llama-3.3-70b` | no | from memory |
| `lambda` | Lambda Inference | `https://api.lambda.ai/v1` | [page](https://cloud.lambda.ai/api-keys) | `llama3.3-70b-instruct-fp8` | no | from memory |
| `scaleway` | Scaleway Generative APIs | `https://api.scaleway.ai/v1` | [page](https://console.scaleway.com/iam/api-keys) | `llama-3.3-70b-instruct` | no | from memory |
| `inception` | Inception (Mercury) | `https://api.inceptionlabs.ai/v1` | [page](https://platform.inceptionlabs.ai/) | `mercury-coder` | no | from memory |
| `perplexity` | Perplexity (Sonar) | `https://api.perplexity.ai` | [page](https://www.perplexity.ai/settings/api) | `sonar` | no | from memory |

- **Perplexity (Sonar):** Search-grounded answers. This API has no model list endpoint, so type model names by hand.

## Model makers

| Preset | Provider | Base URL | Get a key | Example model | Free | URL |
|---|---|---|---|---|---|---|
| `openai` | OpenAI | `https://api.openai.com/v1` | [page](https://platform.openai.com/api-keys) | `gpt-4o-mini` | no | from memory |
| `anthropic` | Anthropic (OpenAI-compatible layer) | `https://api.anthropic.com/v1` | [page](https://console.anthropic.com/settings/keys) | `claude-sonnet-4-5` | no | from memory |
| `xai` | xAI (Grok) | `https://api.x.ai/v1` | [page](https://console.x.ai) | `grok-4.1-fast` | no | checked |
| `deepseek` | DeepSeek | `https://api.deepseek.com` | [page](https://platform.deepseek.com/api_keys) | `deepseek-chat` | no | checked |

- **Anthropic (OpenAI-compatible layer):** Anthropic's OpenAI compatibility layer is meant for testing and does not support every feature. Fine for plain chat.
- **xAI (Grok):** Create the key in the xAI console.
- **DeepSeek:** Pay as you go and very cheap.

## Asia model makers

| Preset | Provider | Base URL | Get a key | Example model | Free | URL |
|---|---|---|---|---|---|---|
| `xiaomi-mimo` | Xiaomi MiMo (pay as you go) | `https://api.xiaomimimo.com/v1` | [page](https://platform.xiaomimimo.com/#/console/api-keys) | `mimo-v2.6-pro` | no | checked |
| `xiaomi-mimo-plan` | Xiaomi MiMo (Token Plan subscription) | `https://token-plan-cn.xiaomimimo.com/v1` | [page](https://platform.xiaomimimo.com/#/console/plan-manage) | `mimo-v2.6-pro` | no | checked |
| `zai` | Z.ai GLM (general API) | `https://api.z.ai/api/paas/v4` | [page](https://z.ai/) | `glm-5.2` | no | checked |
| `zai-coding` | Z.ai GLM Coding Plan | `https://api.z.ai/api/coding/paas/v4` | [page](https://z.ai/) | `glm-5.2` | no | checked |
| `zai-cn` | Zhipu BigModel (mainland China) | `https://open.bigmodel.cn/api/paas/v4` | [page](https://open.bigmodel.cn/) | `glm-5.2` | no | checked |
| `moonshot` | Moonshot Kimi (international) | `https://api.moonshot.ai/v1` | [page](https://platform.moonshot.ai/) | `kimi-k2.6` | no | from memory |
| `moonshot-cn` | Moonshot Kimi (mainland China) | `https://api.moonshot.cn/v1` | [page](https://platform.moonshot.cn/) | `kimi-k2.6` | no | checked |
| `minimax` | MiniMax | `https://api.minimax.io/v1` | [page](https://platform.minimax.io/) | `MiniMax-M3` | no | checked |
| `dashscope` | Alibaba Qwen via Model Studio (international) | `https://dashscope-intl.aliyuncs.com/compatible-mode/v1` | [page](https://modelstudio.console.alibabacloud.com/) | `qwen-plus` | no | from memory |
| `dashscope-cn` | Alibaba Qwen via Bailian (mainland China) | `https://dashscope.aliyuncs.com/compatible-mode/v1` | [page](https://bailian.console.aliyun.com/) | `qwen-plus` | no | checked |
| `stepfun` | StepFun | `https://api.stepfun.com/v1` | [page](https://platform.stepfun.com/) | `step-3.5-flash` | no | checked |
| `volcengine` | Volcengine Ark (Doubao) | `https://ark.cn-beijing.volces.com/api/v3` | [page](https://console.volcengine.com/ark) | `doubao-1-5-pro-256k-250115` | no | checked |
| `siliconflow-cn` | SiliconFlow (mainland China) | `https://api.siliconflow.cn/v1` | [page](https://cloud.siliconflow.cn/account/ak) | `Qwen/Qwen2.5-7B-Instruct` | yes | from memory |

- **Xiaomi MiMo (pay as you go):** Sign in with a Xiaomi account, then create a key under API Keys (it starts with sk-). Accepts Authorization: Bearer.
- **Xiaomi MiMo (Token Plan subscription):** Token Plan keys (tp-... or ttp-...) come with their own Base URL on the Token Plan page. If yours differs from this one, paste yours.
- **Z.ai GLM (general API):** Pay-as-you-go key from the Z.ai console. Do not use a Coding Plan key here.
- **Z.ai GLM Coding Plan:** For keys that come with a GLM Coding Plan subscription. These are separate from general API keys.
- **Moonshot Kimi (international):** International and mainland accounts and keys are separate.
- **MiniMax:** Pay-as-you-go keys and Token Plan keys (sk-cp-...) both work here. Clear stray OPENAI_API_KEY variables in tools that also read them.
- **Alibaba Qwen via Model Studio (international):** Also called DashScope or Bailian.
- **Volcengine Ark (Doubao):** Some accounts must use an endpoint id (ep-...) as the model name instead of the model name.

## Local and self-hosted

| Preset | Provider | Base URL | Get a key | Example model | Free | URL |
|---|---|---|---|---|---|---|
| `ollama` | Ollama (this machine) | `http://127.0.0.1:11434/v1` | no key | `llama3.2` | yes | from memory |
| `lmstudio` | LM Studio (this machine) | `http://127.0.0.1:1234/v1` | no key | `local-model` | yes | from memory |
| `llamacpp` | llama.cpp server | `http://127.0.0.1:8080/v1` | no key | `local-model` | yes | from memory |
| `vllm` | vLLM server | `http://127.0.0.1:8000/v1` | no key | `meta-llama/Llama-3.1-8B-Instruct` | yes | from memory |
| `jan` | Jan | `http://127.0.0.1:1337/v1` | no key | `local-model` | yes | from memory |
| `litellm` | LiteLLM proxy | `http://127.0.0.1:4000/v1` | - | `gpt-4o` | no | from memory |

- **Ollama (this machine):** Install Ollama, run ollama pull llama3.2, no key needed.
- **LM Studio (this machine):** Start the local server in LM Studio's Developer tab.
- **llama.cpp server:** Run llama-server -m model.gguf
- **vLLM server:** If you started vLLM with --api-key, switch Authentication to Bearer key and add that key.
- **LiteLLM proxy:** Your own LiteLLM proxy. Use its master or virtual key as the API key.

## Custom

| Preset | Provider | Base URL | Get a key | Example model | Free | URL |
|---|---|---|---|---|---|---|
| `custom` | Custom (any OpenAI-compatible URL) | `your own URL` | - | - | no | from memory |

- **Custom (any OpenAI-compatible URL):** Anything that exposes /chat/completions: a friend's gateway, your Kaggle or Colab notebook behind a tunnel, a company proxy. Use the address that ends just before /chat/completions.

## Something missing?

Pick **Custom**, paste the base URL and your keys. Anything that serves `/chat/completions` in the OpenAI format works: another gateway, a company proxy, or your own notebook behind a tunnel. Providers that only speak their own protocol (for example Azure OpenAI with its deployment paths, or native Anthropic `/v1/messages`) are not supported yet.
