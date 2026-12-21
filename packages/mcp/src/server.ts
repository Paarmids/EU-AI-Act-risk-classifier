// The Cited MCP server: four tools over the same engine, catalog and templates as the web
// app. Read-only and offline: it stores nothing and calls nothing.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { classifySystem, listDocuments, missingInputs, renderDoc, ToolError, RENDERABLE } from './tools.ts';
import { RULES } from '../../engine/src/engine.ts';

export const VERSION = '2.0.0';

export const INSTRUCTIONS = `Cited classifies an AI system under the EU AI Act (Regulation 2024/1689 as amended by Regulation 2026/1744, law reviewed ${RULES.law_reviewed}) and generates the documents it needs.

How to run an assessment:
1. Call get_missing_inputs with the answers you have (start with {}). Ask the user the returned questions in plain words. Never invent or assume an answer the user has not given; leave it out instead.
2. Put each answer under its input id, using only the option ids listed. Call get_missing_inputs again: earlier answers add or remove later questions.
3. Call classify_ai_system for the tier, the reasons and the obligations with their dates. Report them as the tool gives them, with the article references. If it lists unanswered classification inputs, say the result assumes the usual answer for them.
4. Call list_applicable_documents, then render_document for the ones the user wants.

The tools decide; you explain. Do not change a tier, an obligation, a date or a citation the tools give. Results are a screening aid, not legal advice.`;

const answers = z.record(z.string(), z.unknown()).optional().describe('Answers so far, keyed by catalog input id (for example {"org.roles": ["deployer"], "tr.triggers": ["chatbot"]}). Leave out what the user has not answered.');
const today = z.string().optional().describe('The date to assess on, YYYY-MM-DD. Defaults to today. Obligation statuses depend on it.');
const waves = z.array(z.enum(['A', 'B', 'C'])).optional().describe('Document sets: A deployer and SME documents (default), B provider pack for high-risk systems, C general-purpose AI model documents.');

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;

function reply(run: () => unknown) {
  try {
    return { content: [{ type: 'text' as const, text: JSON.stringify(run(), null, 2) }] };
  } catch (e) {
    if (e instanceof ToolError) return { isError: true, content: [{ type: 'text' as const, text: e.message }] };
    throw e;
  }
}

export function createServer(): McpServer {
  const server = new McpServer({ name: 'cited', version: VERSION }, { instructions: INSTRUCTIONS });

  server.registerTool('get_missing_inputs', {
    title: 'Questions still to ask',
    description: 'The next questions to ask the user, in order, for the classification and the applicable documents: each with its id, label, expected value, options (ids and labels), legal basis and what needs it. Call it first with the answers you have, and again after each batch.',
    inputSchema: {
      answers,
      document_id: z.string().optional().describe('Only the questions this document needs (an id from list_applicable_documents).'),
      waves,
      include_optional: z.boolean().optional().describe('Also list optional detail. Default false.'),
      limit: z.number().int().min(1).max(50).optional().describe('How many questions to return. Default 10.'),
      today,
    },
    annotations: READ_ONLY,
  }, args => reply(() => missingInputs(args)));

  server.registerTool('classify_ai_system', {
    title: 'Classify an AI system',
    description: 'Classifies the system under the EU AI Act from the answers: outside the Act, prohibited, high-risk, transparency obligations or minimal risk, plus the general-purpose AI model overlay. Returns the reasons and the obligations by role, each with its article and the date it applies from. Deterministic rules, no language model.',
    inputSchema: { answers, today },
    annotations: READ_ONLY,
  }, args => reply(() => classifySystem(args)));

  server.registerTool('list_applicable_documents', {
    title: 'Documents the system needs',
    description: 'The compliance documents that apply, each with why it applies, its legal basis, how complete it is, and the inputs still missing. A document applies exactly when the engine emits the obligation behind it.',
    inputSchema: { answers, waves, today },
    annotations: READ_ONLY,
  }, args => reply(() => listDocuments(args)));

  server.registerTool('render_document', {
    title: 'Generate a document',
    description: `Generates one document as Markdown from the answers. Missing answers appear as [Missing: ...]. Every article reference comes from the rules registry. Documents with templates: ${RENDERABLE.join(', ')}.`,
    inputSchema: { document_id: z.string().describe('A document id from list_applicable_documents.'), answers, today },
    annotations: READ_ONLY,
  }, args => reply(() => renderDoc(args)));

  return server;
}
