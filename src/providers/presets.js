// Starting points for the "Add provider" form. Every field stays editable in the UI.
//
// baseUrl is chosen so that  baseUrl + "/chat/completions"  is the endpoint the provider documents.
// verified: true  means the base URL was checked against the provider's own documentation on CHECKED_ON.
// Everything else is from memory of the provider's docs: if a request returns 404, compare with their docs and edit the URL.
// free: true      means the provider has a free tier or free models (limits change often, check their page).

export const CHECKED_ON = "2026-12-04";

export const GROUPS = [
  "Gateways and routers",
  "Free tiers and credits",
  "Fast inference",
  "Model makers",
  "Asia model makers",
  "Local and self-hosted",
  "Custom",
];

const P = (group, id, name, baseUrl, o = {}) => ({ id, name, group, baseUrl, verified: false, free: false, ...o });

export const PRESETS = [
  // ---- gateways and routers: one key, many models ----
  P("Gateways and routers", "aihubmix", "AIHubMix", "https://aihubmix.com/v1", {
    verified: true, free: true, example: "gpt-4o-mini", keyUrl: "https://console.aihubmix.com/",
    note: "One key for OpenAI, Claude, Gemini, Grok, Kimi, MiMo and more. A few models are listed as free; their limits are small.",
  }),
  P("Gateways and routers", "openrouter", "OpenRouter", "https://openrouter.ai/api/v1", {
    verified: true, free: true, headers: { "X-Title": "horrorxUAKS" }, example: "openrouter/auto", keyUrl: "https://openrouter.ai/keys",
    note: "Hundreds of models behind one key. Model ids ending in :free cost nothing, with daily limits that depend on your account.",
  }),
  P("Gateways and routers", "vercel", "Vercel AI Gateway", "https://ai-gateway.vercel.sh/v1", {
    example: "openai/gpt-4o-mini", keyUrl: "https://vercel.com/dashboard", note: "Model ids look like openai/gpt-4o-mini. Create the key under AI Gateway in your Vercel dashboard.",
  }),
  P("Gateways and routers", "requesty", "Requesty", "https://router.requesty.ai/v1", { example: "openai/gpt-4o-mini", keyUrl: "https://app.requesty.ai/" }),
  P("Gateways and routers", "huggingface", "Hugging Face Inference Providers", "https://router.huggingface.co/v1", {
    free: true, example: "meta-llama/Llama-3.3-70B-Instruct", keyUrl: "https://huggingface.co/settings/tokens",
    note: "Use a token that is allowed to call Inference Providers. Accounts get a small monthly credit.",
  }),
  P("Gateways and routers", "cloudflare-aig", "Cloudflare AI Gateway (unified API)", "https://gateway.ai.cloudflare.com/v1/{ACCOUNT_ID}/{GATEWAY_ID}/compat", {
    example: "openai/gpt-4o-mini", keyUrl: "https://dash.cloudflare.com/",
    needs: "Replace {ACCOUNT_ID} and {GATEWAY_ID} in the Base URL. Cloudflare marks this endpoint as legacy for plain chat; the Workers AI preset uses the newer one.",
  }),

  // ---- free tiers and credits ----
  P("Free tiers and credits", "groq", "Groq", "https://api.groq.com/openai/v1", {
    free: true, example: "llama-3.3-70b-versatile", keyUrl: "https://console.groq.com/keys", note: "Very fast. The free tier has per-model rate limits, which is exactly what UAKS key rotation is for.",
  }),
  P("Free tiers and credits", "gemini", "Google Gemini (OpenAI-compatible)", "https://generativelanguage.googleapis.com/v1beta/openai", {
    free: true, example: "gemini-2.5-flash", keyUrl: "https://aistudio.google.com/apikey", note: "Create the key in Google AI Studio. The free tier has per-minute and per-day limits.",
  }),
  P("Free tiers and credits", "github", "GitHub Models", "https://models.github.ai/inference", {
    free: true, example: "openai/gpt-4.1-mini", keyUrl: "https://github.com/settings/personal-access-tokens",
    note: "Use a GitHub personal access token with the models permission. Free use is rate limited.",
  }),
  P("Free tiers and credits", "nvidia", "NVIDIA NIM", "https://integrate.api.nvidia.com/v1", {
    verified: true, free: true, example: "meta/llama-3.3-70b-instruct", keyUrl: "https://build.nvidia.com", note: "Free credits for developers. Pick a model on build.nvidia.com, then use its id.",
  }),
  P("Free tiers and credits", "cloudflare", "Cloudflare Workers AI", "https://api.cloudflare.com/client/v4/accounts/{ACCOUNT_ID}/ai/v1", {
    verified: true, free: true, example: "@cf/meta/llama-3.3-70b-instruct-fp8-fast", keyUrl: "https://dash.cloudflare.com/profile/api-tokens",
    needs: "Replace {ACCOUNT_ID} in the Base URL with your Cloudflare account id. Create an API token with the Workers AI permission.",
    note: "Open models on Cloudflare's network with a free daily allowance. Model ids start with @cf/.",
  }),
  P("Free tiers and credits", "cerebras", "Cerebras", "https://api.cerebras.ai/v1", { free: true, example: "llama-3.3-70b", keyUrl: "https://cloud.cerebras.ai", note: "Extremely fast inference with a free tier." }),
  P("Free tiers and credits", "sambanova", "SambaNova", "https://api.sambanova.ai/v1", { free: true, example: "Meta-Llama-3.3-70B-Instruct", keyUrl: "https://cloud.sambanova.ai/apis" }),
  P("Free tiers and credits", "mistral", "Mistral", "https://api.mistral.ai/v1", { free: true, example: "mistral-small-latest", keyUrl: "https://console.mistral.ai/api-keys", note: "Has a free experimentation tier with low limits." }),
  P("Free tiers and credits", "cohere", "Cohere (compatibility API)", "https://api.cohere.ai/compatibility/v1", { free: true, example: "command-r-plus", keyUrl: "https://dashboard.cohere.com/api-keys", note: "Trial keys are free but rate limited and not for production." }),
  P("Free tiers and credits", "siliconflow", "SiliconFlow (international)", "https://api.siliconflow.com/v1", { free: true, example: "Qwen/Qwen2.5-7B-Instruct", keyUrl: "https://cloud.siliconflow.com/account/ak", note: "Some small models are free. Accounts on siliconflow.com and siliconflow.cn are separate." }),
  P("Free tiers and credits", "novita", "Novita AI", "https://api.novita.ai/openai/v1", {
    verified: true, free: true, example: "deepseek/deepseek-v3.2", keyUrl: "https://novita.ai/settings/key-management", note: "New accounts get free credits. Model ids look like vendor/model.",
  }),

  // ---- fast and cheap inference hosts ----
  P("Fast inference", "together", "Together AI", "https://api.together.xyz/v1", { example: "meta-llama/Llama-3.3-70B-Instruct-Turbo", keyUrl: "https://api.together.ai/settings/api-keys" }),
  P("Fast inference", "fireworks", "Fireworks AI", "https://api.fireworks.ai/inference/v1", { example: "accounts/fireworks/models/llama-v3p3-70b-instruct", keyUrl: "https://fireworks.ai/account/api-keys" }),
  P("Fast inference", "deepinfra", "DeepInfra", "https://api.deepinfra.com/v1/openai", { example: "meta-llama/Llama-3.3-70B-Instruct", keyUrl: "https://deepinfra.com/dash/api_keys" }),
  P("Fast inference", "hyperbolic", "Hyperbolic", "https://api.hyperbolic.xyz/v1", { example: "meta-llama/Llama-3.3-70B-Instruct", keyUrl: "https://app.hyperbolic.xyz/settings" }),
  P("Fast inference", "chutes", "Chutes", "https://llm.chutes.ai/v1", { example: "deepseek-ai/DeepSeek-V3", keyUrl: "https://chutes.ai/" }),
  P("Fast inference", "featherless", "Featherless", "https://api.featherless.ai/v1", { example: "meta-llama/Meta-Llama-3.1-8B-Instruct", keyUrl: "https://featherless.ai/" }),
  P("Fast inference", "venice", "Venice", "https://api.venice.ai/api/v1", { example: "llama-3.3-70b", keyUrl: "https://venice.ai/settings/api" }),
  P("Fast inference", "lambda", "Lambda Inference", "https://api.lambda.ai/v1", { example: "llama3.3-70b-instruct-fp8", keyUrl: "https://cloud.lambda.ai/api-keys" }),
  P("Fast inference", "scaleway", "Scaleway Generative APIs", "https://api.scaleway.ai/v1", { example: "llama-3.3-70b-instruct", keyUrl: "https://console.scaleway.com/iam/api-keys" }),
  P("Fast inference", "inception", "Inception (Mercury)", "https://api.inceptionlabs.ai/v1", { example: "mercury-coder", keyUrl: "https://platform.inceptionlabs.ai/" }),
  P("Fast inference", "perplexity", "Perplexity (Sonar)", "https://api.perplexity.ai", { example: "sonar", keyUrl: "https://www.perplexity.ai/settings/api", note: "Search-grounded answers. This API has no model list endpoint, so type model names by hand." }),

  // ---- model makers ----
  P("Model makers", "openai", "OpenAI", "https://api.openai.com/v1", { example: "gpt-4o-mini", keyUrl: "https://platform.openai.com/api-keys" }),
  P("Model makers", "anthropic", "Anthropic (OpenAI-compatible layer)", "https://api.anthropic.com/v1", {
    example: "claude-sonnet-4-5", keyUrl: "https://console.anthropic.com/settings/keys", note: "Anthropic's OpenAI compatibility layer is meant for testing and does not support every feature. Fine for plain chat.",
  }),
  P("Model makers", "xai", "xAI (Grok)", "https://api.x.ai/v1", { verified: true, example: "grok-4.1-fast", keyUrl: "https://console.x.ai", note: "Create the key in the xAI console." }),
  P("Model makers", "deepseek", "DeepSeek", "https://api.deepseek.com", { verified: true, example: "deepseek-chat", keyUrl: "https://platform.deepseek.com/api_keys", note: "Pay as you go and very cheap." }),

  // ---- Asia model makers ----
  P("Asia model makers", "xiaomi-mimo", "Xiaomi MiMo (pay as you go)", "https://api.xiaomimimo.com/v1", {
    verified: true, example: "mimo-v2.6-pro", keyUrl: "https://platform.xiaomimimo.com/#/console/api-keys",
    note: "Sign in with a Xiaomi account, then create a key under API Keys (it starts with sk-). Accepts Authorization: Bearer.",
  }),
  P("Asia model makers", "xiaomi-mimo-plan", "Xiaomi MiMo (Token Plan subscription)", "https://token-plan-cn.xiaomimimo.com/v1", {
    verified: true, example: "mimo-v2.6-pro", keyUrl: "https://platform.xiaomimimo.com/#/console/plan-manage",
    needs: "Token Plan keys (tp-... or ttp-...) come with their own Base URL on the Token Plan page. If yours differs from this one, paste yours.",
  }),
  P("Asia model makers", "zai", "Z.ai GLM (general API)", "https://api.z.ai/api/paas/v4", {
    verified: true, example: "glm-5.2", keyUrl: "https://z.ai/", note: "Pay-as-you-go key from the Z.ai console. Do not use a Coding Plan key here.",
  }),
  P("Asia model makers", "zai-coding", "Z.ai GLM Coding Plan", "https://api.z.ai/api/coding/paas/v4", {
    verified: true, example: "glm-5.2", keyUrl: "https://z.ai/", note: "For keys that come with a GLM Coding Plan subscription. These are separate from general API keys.",
  }),
  P("Asia model makers", "zai-cn", "Zhipu BigModel (mainland China)", "https://open.bigmodel.cn/api/paas/v4", { verified: true, example: "glm-5.2", keyUrl: "https://open.bigmodel.cn/" }),
  P("Asia model makers", "moonshot", "Moonshot Kimi (international)", "https://api.moonshot.ai/v1", { example: "kimi-k2.6", keyUrl: "https://platform.moonshot.ai/", note: "International and mainland accounts and keys are separate." }),
  P("Asia model makers", "moonshot-cn", "Moonshot Kimi (mainland China)", "https://api.moonshot.cn/v1", { verified: true, example: "kimi-k2.6", keyUrl: "https://platform.moonshot.cn/" }),
  P("Asia model makers", "minimax", "MiniMax", "https://api.minimax.io/v1", {
    verified: true, example: "MiniMax-M3", keyUrl: "https://platform.minimax.io/", note: "Pay-as-you-go keys and Token Plan keys (sk-cp-...) both work here. Clear stray OPENAI_API_KEY variables in tools that also read them.",
  }),
  P("Asia model makers", "dashscope", "Alibaba Qwen via Model Studio (international)", "https://dashscope-intl.aliyuncs.com/compatible-mode/v1", { example: "qwen-plus", keyUrl: "https://modelstudio.console.alibabacloud.com/", note: "Also called DashScope or Bailian." }),
  P("Asia model makers", "dashscope-cn", "Alibaba Qwen via Bailian (mainland China)", "https://dashscope.aliyuncs.com/compatible-mode/v1", { verified: true, example: "qwen-plus", keyUrl: "https://bailian.console.aliyun.com/" }),
  P("Asia model makers", "stepfun", "StepFun", "https://api.stepfun.com/v1", { verified: true, example: "step-3.5-flash", keyUrl: "https://platform.stepfun.com/" }),
  P("Asia model makers", "volcengine", "Volcengine Ark (Doubao)", "https://ark.cn-beijing.volces.com/api/v3", {
    verified: true, example: "doubao-1-5-pro-256k-250115", keyUrl: "https://console.volcengine.com/ark", note: "Some accounts must use an endpoint id (ep-...) as the model name instead of the model name.",
  }),
  P("Asia model makers", "siliconflow-cn", "SiliconFlow (mainland China)", "https://api.siliconflow.cn/v1", { free: true, example: "Qwen/Qwen2.5-7B-Instruct", keyUrl: "https://cloud.siliconflow.cn/account/ak" }),

  // ---- local and self-hosted ----
  P("Local and self-hosted", "ollama", "Ollama (this machine)", "http://127.0.0.1:11434/v1", { authStyle: "none", free: true, example: "llama3.2", note: "Install Ollama, run ollama pull llama3.2, no key needed." }),
  P("Local and self-hosted", "lmstudio", "LM Studio (this machine)", "http://127.0.0.1:1234/v1", { authStyle: "none", free: true, example: "local-model", note: "Start the local server in LM Studio's Developer tab." }),
  P("Local and self-hosted", "llamacpp", "llama.cpp server", "http://127.0.0.1:8080/v1", { authStyle: "none", free: true, example: "local-model", note: "Run llama-server -m model.gguf" }),
  P("Local and self-hosted", "vllm", "vLLM server", "http://127.0.0.1:8000/v1", { authStyle: "none", free: true, example: "meta-llama/Llama-3.1-8B-Instruct", note: "If you started vLLM with --api-key, switch Authentication to Bearer key and add that key." }),
  P("Local and self-hosted", "jan", "Jan", "http://127.0.0.1:1337/v1", { authStyle: "none", free: true, example: "local-model" }),
  P("Local and self-hosted", "litellm", "LiteLLM proxy", "http://127.0.0.1:4000/v1", { example: "gpt-4o", note: "Your own LiteLLM proxy. Use its master or virtual key as the API key." }),

  // ---- custom ----
  P("Custom", "custom", "Custom (any OpenAI-compatible URL)", "", {
    note: "Anything that exposes /chat/completions: a friend's gateway, your Kaggle or Colab notebook behind a tunnel, a company proxy. Use the address that ends just before /chat/completions.",
  }),
];
