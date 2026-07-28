import { readdir, readFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const EXPECTED_MCP_ENDPOINT = "https://hireplus.91social.net/mcp";
const EXPECTED_TOOL_COUNT = 15;
const LEGACY_CONTRACT_TOKENS = [
  "get_workflow_status",
  "get_interview_questions",
  "generate_interview_questions",
  "mcp:workflows.read",
];

const projectRoot = fileURLToPath(new URL("../", import.meta.url));
const contractPath = join(projectRoot, "contracts", "hyrewyse-integration.v2.json");
const mcpConfigPath = join(projectRoot, "plugins", "hireplus", ".mcp.json");
const toolReferencePath = join(
  projectRoot,
  "plugins",
  "hireplus",
  "skills",
  "hyrewyse-recruiting",
  "references",
  "tool-reference.md",
);
const errors = [];

const parseArguments = (arguments_) => {
  let canonicalPath;

  for (let index = 0; index < arguments_.length; index += 1) {
    const argument = arguments_[index];
    if (argument !== "--canonical") {
      errors.push(`unknown argument ${argument}`);
      continue;
    }

    const value = arguments_[index + 1];
    if (!value || value.startsWith("--")) {
      errors.push("--canonical requires a JSON file path");
      continue;
    }

    if (canonicalPath) errors.push("--canonical may only be specified once");
    canonicalPath = resolve(process.cwd(), value);
    index += 1;
  }

  return { canonicalPath };
};

const readJsonDocument = async (path, label) => {
  try {
    const raw = await readFile(path, "utf8");
    return { raw, value: JSON.parse(raw) };
  } catch (error) {
    errors.push(`cannot read ${label}: ${error.message}`);
    return undefined;
  }
};

const canonicalize = (value) => {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, canonicalize(value[key])]),
    );
  }
  return value;
};

const semanticJson = (value) => JSON.stringify(canonicalize(value));
const normalizedText = (value) => value.replace(/\r\n/g, "\n");

const collectMarkdown = async (directory) => {
  const markdown = [];
  const entries = await readdir(directory, { withFileTypes: true });

  for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      markdown.push(...(await collectMarkdown(path)));
    } else if (entry.isFile() && entry.name.endsWith(".md")) {
      markdown.push({ path, content: await readFile(path, "utf8") });
    }
  }

  return markdown;
};

const exactTokenPattern = (token) => {
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^A-Za-z0-9_])${escaped}(?=$|[^A-Za-z0-9_])`, "m");
};

const parseToolScopeMap = (markdown) => {
  const headings = [...markdown.matchAll(/^## OAuth scope map\s*$/gm)];
  if (headings.length !== 1) {
    errors.push(`tool reference must contain exactly one "## OAuth scope map" section`);
    return [];
  }

  const sectionStart = headings[0].index + headings[0][0].length;
  const remainder = markdown.slice(sectionStart);
  const nextHeading = remainder.search(/^##\s+/m);
  const section = nextHeading === -1 ? remainder : remainder.slice(0, nextHeading);
  const tableLines = section
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith("|"));

  if (tableLines.length < 3) {
    errors.push("OAuth scope map must be a Markdown table with one row per tool");
    return [];
  }

  const cellsFor = (line) =>
    line
      .slice(1, -1)
      .split("|")
      .map((cell) => cell.trim());

  const header = cellsFor(tableLines[0]);
  if (header.length !== 2 || header[0] !== "Tool" || header[1] !== "Required scope") {
    errors.push('OAuth scope map header must be exactly "| Tool | Required scope |"');
  }
  if (!/^\|\s*:?-+:?\s*\|\s*:?-+:?\s*\|$/.test(tableLines[1])) {
    errors.push("OAuth scope map must have exactly two columns");
  }

  const rows = [];
  for (const line of tableLines.slice(2)) {
    const cells = cellsFor(line);
    if (cells.length !== 2) {
      errors.push(`OAuth scope map row must have exactly two columns: ${line}`);
      continue;
    }

    const tool = cells[0].match(/^`([^`]+)`$/)?.[1];
    const scope = cells[1].match(/^`([^`]+)`$/)?.[1];
    if (!tool || !scope) {
      errors.push(`OAuth scope map values must be exact code spans: ${line}`);
      continue;
    }
    rows.push({ tool, scope });
  }

  return rows;
};

const { canonicalPath } = parseArguments(process.argv.slice(2));
const contractDocument = await readJsonDocument(contractPath, "contract snapshot");
const mcpConfigDocument = await readJsonDocument(mcpConfigPath, "MCP configuration");
const contract = contractDocument?.value;
const mcpConfig = mcpConfigDocument?.value;

if (contractDocument && canonicalPath) {
  const canonicalDocument = await readJsonDocument(canonicalPath, "canonical platform contract");
  if (
    canonicalDocument &&
    semanticJson(contract) !== semanticJson(canonicalDocument.value)
  ) {
    errors.push(
      `contract snapshot differs semantically from canonical platform contract ${canonicalPath}`,
    );
  }
  if (
    canonicalDocument &&
    normalizedText(contractDocument.raw) !== normalizedText(canonicalDocument.raw)
  ) {
    errors.push(
      `contract snapshot is not an exact normalized-newline copy of ${canonicalPath}`,
    );
  }
}

if (contract?.mcp?.productionUrl !== EXPECTED_MCP_ENDPOINT) {
  errors.push(`contract production URL must be exactly ${EXPECTED_MCP_ENDPOINT}`);
}
if (mcpConfig?.mcpServers?.hyrewyse?.type !== "http") {
  errors.push('MCP server "hyrewyse" must use type "http"');
}
if (mcpConfig?.mcpServers?.hyrewyse?.url !== EXPECTED_MCP_ENDPOINT) {
  errors.push(`MCP server endpoint must be exactly ${EXPECTED_MCP_ENDPOINT}`);
}

const contractTools = contract?.mcp?.tools;
const expectedByTool = new Map();
if (!Array.isArray(contractTools)) {
  errors.push("contract must define mcp.tools");
} else {
  if (contractTools.length !== EXPECTED_TOOL_COUNT) {
    errors.push(`contract must define exactly ${EXPECTED_TOOL_COUNT} MCP tools`);
  }
  for (const entry of contractTools) {
    if (
      !entry ||
      typeof entry.name !== "string" ||
      typeof entry.scope !== "string" ||
      !entry.name ||
      !entry.scope
    ) {
      errors.push("every contract MCP tool must have non-empty name and scope strings");
      continue;
    }
    if (expectedByTool.has(entry.name)) {
      errors.push(`contract has duplicate MCP tool ${entry.name}`);
    } else {
      expectedByTool.set(entry.name, entry.scope);
    }
  }
}

const toolReference = await readFile(toolReferencePath, "utf8");
const documentedRows = parseToolScopeMap(toolReference);
if (documentedRows.length !== EXPECTED_TOOL_COUNT) {
  errors.push(`OAuth scope map must contain exactly ${EXPECTED_TOOL_COUNT} tool rows`);
}

const documentedByTool = new Map();
for (const { tool, scope } of documentedRows) {
  if (documentedByTool.has(tool)) {
    errors.push(`OAuth scope map has duplicate tool ${tool}`);
    continue;
  }
  documentedByTool.set(tool, scope);
}

for (const [tool, scope] of expectedByTool) {
  if (!documentedByTool.has(tool)) {
    errors.push(`OAuth scope map is missing tool ${tool}`);
  } else if (documentedByTool.get(tool) !== scope) {
    errors.push(
      `OAuth scope map assigns ${tool} to ${documentedByTool.get(tool)}; expected ${scope}`,
    );
  }
}
for (const tool of documentedByTool.keys()) {
  if (!expectedByTool.has(tool)) errors.push(`OAuth scope map has extra tool ${tool}`);
}

const pluginMarkdown = await collectMarkdown(join(projectRoot, "plugins", "hireplus"));
const readme = {
  path: join(projectRoot, "README.md"),
  content: await readFile(join(projectRoot, "README.md"), "utf8"),
};
for (const document of [...pluginMarkdown, readme]) {
  for (const legacyToken of LEGACY_CONTRACT_TOKENS) {
    if (exactTokenPattern(legacyToken).test(document.content)) {
      errors.push(
        `${relative(projectRoot, document.path)} references legacy contract token ${legacyToken}`,
      );
    }
  }
}

if (!readme.content.includes(`"url": "${EXPECTED_MCP_ENDPOINT}"`)) {
  errors.push("README must document the exact production MCP endpoint");
}

if (errors.length) {
  for (const error of errors) console.error(`contract: ${error}`);
  process.exit(1);
}

const canonicalMessage = canonicalPath ? " and matches the canonical platform JSON" : "";
console.log(
  `HyreWyse integration contract ${contract.contractVersion} is valid${canonicalMessage}: ` +
    `${EXPECTED_TOOL_COUNT} exact tool/scope rows, endpoint ${EXPECTED_MCP_ENDPOINT}.`,
);
