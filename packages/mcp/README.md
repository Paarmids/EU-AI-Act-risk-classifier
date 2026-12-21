# Cited MCP server

Lets an AI assistant (Claude Code, Claude Desktop or any MCP client) run an EU AI Act assessment with the same engine, catalog and templates as the web app. The assistant asks the questions and explains; the tools decide the classification, the obligations, the dates and the citations.

It is read-only and offline: it stores nothing, logs nothing and makes no network calls. Answers stay in the conversation with the assistant you use.

## Install

You need Node 20 or later. The server is one file, `dist/cited-mcp.mjs`, with everything bundled in.

1. Download it:

   ```bash
   curl -fLo cited-mcp.mjs https://raw.githubusercontent.com/Paarmids/EU-AI-Act-risk-classifier/main/packages/mcp/dist/cited-mcp.mjs
   ```

   Or use the copy in a clone of this repository.

2. Add it to your assistant, with the file's full path.

   **Claude Code:**

   ```bash
   claude mcp add cited -- node /full/path/to/cited-mcp.mjs
   ```

   **Claude Desktop:** in Settings, Developer, Edit Config, add it to `claude_desktop_config.json`, then restart Claude Desktop:

   ```json
   {
     "mcpServers": {
       "cited": { "command": "node", "args": ["/full/path/to/cited-mcp.mjs"] }
     }
   }
   ```

3. Ask, for example: *"Use Cited to assess our customer support chatbot under the EU AI Act, then write the chatbot disclosure notice."*

## Tools

| Tool | What it does |
| --- | --- |
| `get_missing_inputs` | The next questions to ask, in order, each with its id, the expected value, the options (ids and labels), the legal basis and what needs it. Optionally only those one document needs. |
| `classify_ai_system` | The tier, the reasons and the obligations by role, each with its article and the date it applies from. Lists unanswered classification questions, whose usual answer it assumed. |
| `list_applicable_documents` | The documents that apply, why, their legal basis, how complete they are and what is missing. |
| `render_document` | One document as Markdown. Missing answers appear as **[Missing: ...]**. |

All four take `answers`, an object keyed by catalog input id, and an optional `today` (YYYY-MM-DD). Answers are checked against the catalog. An unknown id or a wrong value is returned as an error that says what is expected, so the assistant can correct it. For a multiple-choice question, `[]` means "none of these apply", which counts as an answer.

The server also gives the assistant instructions: ask the questions in plain words, never invent an answer, and report the tools' results without changing them.

## Develop

```bash
npm run build -w packages/mcp
```

```bash
npm test -w packages/mcp
```

The tests run a complete chatbot assessment over MCP with a scripted client, from no answers to a complete chatbot notice, and start the bundled file over stdio. CI fails if `dist/` is out of date.
