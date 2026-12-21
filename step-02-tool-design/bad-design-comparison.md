# Bad design vs good design: `do_stuff` and `create_note`

The live server exposes the good `create_note` tool from `src/index.ts`. The deliberately bad `do_stuff` tool in `src/bad-tools.ts` is kept out of `createServer()` and is not part of the live `/mcp` endpoint. Both would save a note; the good version is called correctly far more often.

|              | Good: `create_note`                                                                                            | Bad: `do_stuff`                                   |
| ------------ | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Name         | Uses the user's words: create + note                                                                           | Says nothing about notes or creating              |
| Input schema | `title` (1–120 chars), `body` (1–4000 chars), `category` enum with a default                                   | Free-form `data: any` and optional `options: any` |
| Description  | Explains what it does, when to use it and what it returns                                                      | None                                              |
| Annotations  | `readOnlyHint: false`, `destructiveHint: false`, `idempotentHint: false`, `openWorldHint: false`, plus a title | None                                              |

## Name clarity

Clients such as claude.ai search a connector's tools for words from the user's request. `create_note` matches words like "create", "add", "write" and "note", so it is found and surfaced to the model. `do_stuff` matches nothing useful: a request to save a note about a customer call never brings it up, and even when the model sees it, its name does not say why it exists.

## Schema tightness

`create_note` gives the model a small, named target: a required `title`, a required `body` with limits, and `category` as an enum of five known values with a default of `general`. The JSON Schema tells the model exactly what to send, and Zod rejects missing fields, over-long text and unknown categories before the handler runs.

`do_stuff` accepts anything. The model has to guess field names and structure, may send `{ text: "..." }` or `{ title, text }`, and the loose schema accepts it all. Bad calls then fail deep in the handler, or save a note with the wrong fields, which wastes a round trip and weakens the user's trust.

## Descriptions

The model chooses tools from their descriptions as well as their names. `create_note`'s description says it creates an account note about a customer call or follow-up, when to use it (when the user asks to add, save, write or record a note), and what it returns (the saved note with its ID). A model reading it knows whether it is the right tool.

`do_stuff` has no description, so the model can only guess from the name and the vague schema. It cannot tell what the tool does, whether a note is stored, or whether another tool is a better fit, so it picks it less often or calls it with the wrong purpose.

## Annotations

Annotations tell the host about side effects. `create_note` declares it changes data (`readOnlyHint: false`), is not destructive, is not idempotent and touches no outside services (`openWorldHint: false`), and carries a human title. Hosts use these hints for permission and confirmation choices.

`do_stuff` has no annotations. The host gets no signal about what it changes, and MCP's defaults assume the worst for unknown tools: a host may block it, ask for extra confirmation on every call, or show no useful title. That makes it less likely to be called and harder to trust.

## Bottom line

The good tool tells the model and the host what it is, when to use it, what to send and what will happen. That is why it is selected for the right requests and called with the right arguments, while the bad tool is missed, misused or refused.
