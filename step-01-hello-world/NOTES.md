Live MCP URL: https://learn-mcp-step-01.malaika57680.workers.dev/mcp

## Run locally

```bash
npx cf dev
```

## Test

Use the MCP Inspector against the local `/mcp` URL that `npx cf dev` prints, and run the Vitest suite:

```bash
npm run test
```

## Deploy

```bash
npx cf deploy
```

## Tools

- `greet`: takes a required `name` string and returns a friendly greeting.
- `get_time`: takes an optional IANA timezone, defaults to UTC, and returns the current time.

## Stateless

`createMcpHandler` is created once at module level, and its `createServer` factory builds a fresh `McpServer` for every request. No request data is kept in module scope.

## Reflection

- What I learned: I learned how to build a remote MCP server in TypeScript on Cloudflare Workers and connect it to both Claude and ChatGPT over a live /mcp URL.
- What was hard and how I got past it: The workers.dev subdomain setup and the ChatGPT OAuth error were confusing, but I fixed them by registering the subdomain and using "Create as a plugin" to skip auth.
- What I will learn next on my own: I will learn tool design in Step 2 and how to add authentication in Step 4.
