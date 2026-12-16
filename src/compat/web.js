/** did the client ask for a hosted web search tool? */
export const wantsWeb = (body) => (body.tools || []).some((t) => /web_search/.test(t.type || "") || t.googleSearch || t.google_search);
