const APPS = [[/claude-cli|claude-code/i, "Claude Code"], [/codex/i, "Codex"], [/GeminiCLI|gemini-cli/i, "Gemini CLI"], [/GitHubCopilot/i, "VS Code Copilot"], [/cursor/i, "Cursor"], [/\bzed\b/i, "Zed"], [/zcode/i, "ZCode"], [/continue/i, "Continue"], [/cline|roo|kilo/i, "Cline family"], [/opencode/i, "OpenCode"], [/aider/i, "Aider"], [/goose/i, "Goose"], [/OpenAI\//i, "OpenAI SDK"]];

/** which app is calling, from its User-Agent; shown in the request log */
export const detectApp = (req) => APPS.find(([re]) => re.test(req.headers["user-agent"] || ""))?.[1] || null;
