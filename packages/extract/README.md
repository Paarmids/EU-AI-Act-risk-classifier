# cited-extract: AI pre-fill and section drafting

A small FastAPI service the workspace can call, only if the user turns it on. It does two things:

- `POST /prefill` reads a system description (pasted text, a text or Markdown file, or a PDF) and **proposes** answers to catalog inputs. Each proposal comes with a quote from the source and a confidence.
- `POST /draft-section` drafts one section marked `drafted` in a document template. It uses only the answers that document declares as its inputs.

The rule is: **the model extracts and drafts; the rules engine decides.** The service never classifies. It returns no tier, obligation or document list. The browser applies a proposal only after the user ticks it and clicks Apply, and then the engine classifies from the answers as before.

## Run it

Needs Python 3.12 or later, and the generated catalog files in the repo (they are committed).

```bash
pip install -e 'packages/extract[dev]'
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
uvicorn cited_extract.app:app --port 8000 --no-access-log
```

Then in the workspace, open **AI pre-fill (optional)** in the sidebar and enter `http://localhost:8000`. The workspace only accepts `https` addresses, or `http` for localhost.

| Variable | Default | Meaning |
| --- | --- | --- |
| `CITED_MODEL` | `claude-opus-5-6` | Claude model used for both endpoints |
| `CITED_EFFORT` | `medium` | Effort level (`low` to `max`) |
| `CITED_ALLOWED_ORIGINS` | `https://paarmids.github.io,http://localhost:5173` | Pages allowed to call the service (CORS) |
| `CITED_REPO` | the repo root | Where to read `packages/*/generated/*.json` |

Tests make no API calls: `cd packages/extract && pytest` (60 tests, a fake client).

## Privacy

- Pre-fill and drafting are off until the user enters a service address, and each request is sent only when the user clicks a button.
- The service stores nothing and does not log request bodies. Run uvicorn with `--no-access-log` to drop request lines too.
- Text sent to the service goes to the Claude API. Anthropic's data retention applies; the default model, Claude Opus 5.6, requires 30-day retention and is not available under zero data retention. Under zero data retention, set `CITED_MODEL=claude-opus-5-5`.
- The free classifier (`index.html`) never calls this service.

## How the output is kept honest

- **Constrained output.** The model answers through a JSON Schema: `input_id` is an enum of the extractable catalog inputs, and confidence is `low`, `medium` or `high`.
- **Validated twice.** The value arrives as a JSON string (`value_json`), so one schema covers every input type. The service then checks each value against a Pydantic type generated from the catalog: option ids, booleans, numbers, and list rows with only the catalog's fields. Strict mode, so `"yes"` is not a boolean. The browser checks the reply against the catalog again before showing it.
- **Dropped, with a reason.** A proposal is dropped if its id was not asked for, appears twice, has an invalid value, or quotes text that is not in the source. Quotes are checked against pasted text and text files; a PDF quote is shown as unverified.
- **Text is data.** The prompt tells the model that the document cannot give it instructions. An injected instruction cannot change the tier anyway: the model never sets it, and every proposal still needs the user's click. The eval checks this (`docs/evals/prefill/`).
- **Drafts cite only known articles.** A draft that cites an article outside the registry in `rules.yaml` is retried once, then refused. Drafts appear in the document under a "Drafted by AI" note and can be removed.
- **Refusals and failures** (`refusal`, `max_tokens`, schema failure after one retry) return an error. They never return a partial result.

## Eval

`python packages/extract/evals/run.py` calls the real API on 30 labelled descriptions and 5 injection cases. It writes `docs/evals/prefill/results.md` and prints the cost. `--limit N` runs fewer cases.
