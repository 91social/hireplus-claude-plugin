import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");
const contract = JSON.parse(await read("contracts/hyrewyse-integration.v2.json"));
const mcpConfig = JSON.parse(await read("plugins/hireplus/.mcp.json"));
const docs = [
  await read("README.md"),
  await read("plugins/hireplus/skills/hyrewyse-recruiting/references/tool-reference.md"),
].join("\n");
const errors = [];

if (mcpConfig.mcpServers?.hyrewyse?.url !== contract.mcp.productionUrl) {
  errors.push("MCP endpoint differs from the HyreWyse contract");
}

for (const { name } of contract.mcp.tools) {
  if (!docs.includes(`\`${name}\``)) errors.push(`documentation is missing tool ${name}`);
}

for (const legacy of [
  "get_workflow_status",
  "mcp:workflows.read",
  "get_interview_questions",
  "generate_interview_questions",
]) {
  if (docs.includes(legacy)) errors.push(`documentation still references ${legacy}`);
}

if (errors.length) {
  for (const error of errors) console.error(`contract: ${error}`);
  process.exit(1);
}

console.log(`HyreWyse integration contract ${contract.contractVersion} is valid.`);
