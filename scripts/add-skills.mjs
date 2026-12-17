/** node scripts/add-skills.mjs [owner/repo] [name filter] */
import { loadConfig } from "../src/config.js";
import { installSkills } from "../src/tools/install.js";

const [repo = "sickn33/agentic-awesome-skills", filter = ""] = process.argv.slice(2);
const { count, dest } = await installSkills(loadConfig().dataDir, repo, filter);
console.log(`Added ${count} skills to ${dest}. Check the repository's license and read skills before trusting them.`);
