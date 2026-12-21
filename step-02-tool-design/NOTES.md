Live MCP URL: https://learn-mcp-step-02.malaika57680.workers.dev/mcp

## Run locally

From `step-02-tool-design/`:

```powershell
D:\Dev\npx.cmd cf dev
```

Then point MCP Inspector at the local `/mcp` URL that `cf dev` prints.

## Test

```powershell
D:\Dev\npm.cmd run test
```

8 Vitest tests cover the tool list and annotations, the create → list → get → delete flow, cursor pagination, missing-note errors, invalid inputs, and concurrent note creation. Also test the local server with MCP Inspector against the local `/mcp` URL.

## Deploy

```powershell
D:\Dev\npx.cmd cf deploy
```

## Tools

- `list_notes`: returns short note summaries with cursor pagination.
- `get_note`: returns one note's full text by its UUID.
- `create_note`: takes a title, body and category enum, defaulting to `general`.
- `delete_note`: destructive and needs confirmation.

## Storage

Cloudflare Workers KV namespace `learn-mcp-step-02-notes` (id `5019e502aaab4e82a93859ff73ca984a`), bound as `NOTES`. KV is eventually consistent.

## Stateless

`createMcpHandler` is created at module level, and its `createServer` factory builds a fresh `McpServer` per request. No note data is kept in module scope.

## Annotations

`list_notes` and `get_note` have `readOnlyHint: true`; `delete_note` has `destructiveHint: true`. Hosts use these hints for confirmation prompts.

## Bad design comparison

`src/bad-tools.ts` defines a deliberately poor `do_stuff` tool (vague name, `z.any()` schema, no description, no annotations) kept out of `createServer()`. See `bad-design-comparison.md`.

## Client testing

Claude showed "Searched available tools" then requested approval before `create_note`; ChatGPT showed a confirmation popup before `delete_note`. Negative case: Claude answered using its built-in weather tool; no notes tool from stockroom-step-02 was invoked.

## Practice

Practice: 1 B, 2 A, 3 B, 4 B, 5 A, 6 B, 7 C, 8 B, 9 B, 10 D, 11 A, 12 D, 13 D, 14 C, 15 B

## Reflection

- What I learned: I learned how to design tool names, descriptions, Zod schemas and annotations so a model picks the right tool without being told its name.
- What was hard and how I got past it: Setting up the KV namespace binding and understanding why module-level memory fails across Worker copies took time; reading the README's key concepts and the bad-design comparison made it click.
- What I will learn next on my own: I will learn Resources and Prompts in Step 3, and how authentication works in Step 4.
