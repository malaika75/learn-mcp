Live MCP URL: https://learn-mcp-step-03.malaika57680.workers.dev/mcp

## Run locally

From `step-03-resources-and-prompts/`:

```powershell
D:\Dev\npx.cmd cf dev
```

Then point MCP Inspector at the local `/mcp` URL that `cf dev` prints.

## Test

```powershell
D:\Dev\npm.cmd run test
```

11 Vitest tests cover the tool list, the create → list → get → delete flow, pagination, missing-note errors, invalid inputs, annotations, concurrency, `resources/list` + resource templates, `resources/read` for present and missing notes, and the `summarize_notes` prompt. Also tested with MCP Inspector against the live `/mcp` URL.

## Deploy

```powershell
D:\Dev\npx.cmd cf deploy
```

## Tools

From step 2: `list_notes`, `get_note`, `create_note`, `delete_note`.

## Resources

Each note is exposed at `note://{id}` through a resource template. `resources/list` returns all note summaries; `resources/read` returns the note as `text/markdown`. The resource sets `cacheHint` with `ttlMs: 60000` and `cacheScope: "private"`.

## List-changed notification

`handler.notify.resourcesChanged()` fires after `create_note` and `delete_note`. It reaches only clients holding an open `subscriptions/listen` stream on the same isolate; clients without that stream still see changes on their next `resources/list`, because KV is the source of truth. That is fine for this step.

## Prompt

`summarize_notes` takes an optional `tag` argument that maps to a note's category. It returns a user message telling the model to use `list_notes` and the `note://` resources. Prompts are user-controlled (picked from a menu), unlike tools, which the model chooses.

## Storage

Cloudflare Workers KV namespace `learn-mcp-step-03-notes` (id `52e8766d281b402d9eb497332b98cc81`), bound as `NOTES`. KV is eventually consistent.

## Stateless

`createMcpHandler` is created at module level, and its `createServer` factory builds a fresh `McpServer` per request. No note data is kept in module scope.

## Annotations

`list_notes` and `get_note` have `readOnlyHint: true`; `delete_note` has `destructiveHint: true`.

## Bad design comparison

`src/bad-tools.ts` (an unregistered `do_stuff` tool) plus `bad-design-comparison.md` from step 2 remain in the folder as reference.

## Client behavior observed

Claude (free plan) shows the tools and a write-approval popup, but does not surface a resource-attach UI or a prompt menu for a custom connector. The ChatGPT custom MCP server shows tools only. Resources and prompts were verified with the MCP Inspector instead: the Resources tab read a note, and the Prompts tab rendered `summarize_notes` with `tag=pricing`. This matches the step's allowance to record how clients show resources and prompts today and use Inspector evidence.

Screenshots: `claude.png`, `chatgpt.png`, `inspector-resources.png`, `inspector-prompts.png`.

## Practice

Practice: (fill in after answering the 15 questions in README.md)

## Reflection

- What I learned: I learned the three MCP primitives and who controls each — the model picks tools, the app or user attaches resources, and the user picks prompts — plus resource templates, list-changed notifications, and why skills over MCP have mostly replaced prompts for reusable procedures.
- What was hard and how I got past it: Neither Claude free nor ChatGPT showed resources or prompts in their UI, so I wasn't sure if my server was broken; reading the README's note that client support varies and verifying with the MCP Inspector confirmed the server works and the gap is a client limitation.
- What I will learn next on my own: I will learn authentication with Better Auth and D1 in Step 4, and how to scope notes per user.
