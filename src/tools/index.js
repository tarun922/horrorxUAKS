import path from "node:path";
import { webSearch, fetchPage } from "./web.js";
import { searchSkills, readSkill } from "./skills.js";
import { calculate } from "./calc.js";
import { mcpTools } from "./mcp.js";

const tool = (name, description, props, run) => ({ name, description, parameters: { type: "object", properties: Object.fromEntries(props.map((p) => [p, { type: "string" }])), required: props }, run });

export async function allTools(app) {
  const skills = path.join(app.config.dataDir, "skills");
  return [
    tool("web_search", "Search the web with DuckDuckGo.", ["query"], webSearch),
    tool("fetch_page", "Read the text of a public web page.", ["url"], fetchPage),
    tool("calculate", "Evaluate arithmetic with + - * / % ** and parentheses.", ["expression"], ({ expression }) => calculate(expression)),
    tool("current_time", "Current date and time (UTC).", [], () => new Date().toISOString()),
    tool("search_skills", "Find instruction guides (skills) for a kind of task.", ["query"], ({ query }) => searchSkills(skills, query)),
    tool("read_skill", "Read one skill by name.", ["name"], ({ name }) => readSkill(skills, name)),
    ...(await mcpTools(app.config.dataDir)),
  ];
}
