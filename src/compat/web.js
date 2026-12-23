/** did the client ask for a hosted web search tool? */
export const wantsWeb = (body) => Array.isArray(body.tools) && body.tools.some((t) => t && (/web_search/.test(t.type || "") || t.googleSearch || t.google_search));
