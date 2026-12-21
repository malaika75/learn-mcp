import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { z } from "zod";

const GreetInput = z.object({
	name: z.string().min(1).max(100).describe("The name of the person to greet"),
});

const GreetOutput = z.object({
	message: z.string().describe("The friendly greeting"),
});

const GetTimeInput = z.object({
	timezone: z
		.string()
		.min(1)
		.max(100)
		.optional()
		.describe(
			"IANA timezone name, such as Asia/Karachi or America/New_York. Defaults to UTC.",
		),
});

const GetTimeOutput = z.object({
	timezone: z.string().describe("The IANA timezone used"),
	iso: z.string().describe("The current time in ISO 8601 format (UTC)"),
	formatted: z.string().describe("The current time formatted for people"),
});

// The handler calls this once per request, so each request gets its own server
// and no request data lives at module scope.
function createServer(): McpServer {
	const server = new McpServer({
		name: "learn-mcp-step-01",
		version: "1.0.0",
	});

	server.registerTool(
		"greet",
		{
			description:
				"Return a friendly greeting for a person's name. Use this when the user wants to say hello or asks for a greeting.",
			inputSchema: GreetInput,
			outputSchema: GreetOutput,
			annotations: { readOnlyHint: true },
		},
		async ({ name }) => {
			const message = `Hello, ${name}! Welcome to Stockroom's MCP server.`;
			return {
				content: [{ type: "text", text: message }],
				structuredContent: { message },
			};
		},
	);

	server.registerTool(
		"get_time",
		{
			description:
				"Return the current date and time in an IANA timezone, such as Asia/Karachi or America/New_York. Use this when the user asks what time or date it is. Defaults to UTC when no timezone is given.",
			inputSchema: GetTimeInput,
			outputSchema: GetTimeOutput,
			annotations: { readOnlyHint: true },
		},
		async ({ timezone }) => {
			const zone = timezone ?? "UTC";
			try {
				const now = new Date();
				const formatted = new Intl.DateTimeFormat("en-US", {
					timeZone: zone,
					dateStyle: "full",
					timeStyle: "long",
				}).format(now);
				return {
					content: [{ type: "text", text: `${formatted} (${zone})` }],
					structuredContent: {
						timezone: zone,
						iso: now.toISOString(),
						formatted,
					},
				};
			} catch (error) {
				if (!(error instanceof RangeError)) throw error;
				return {
					isError: true,
					content: [
						{
							type: "text",
							text: `Unknown timezone "${zone}". Use an IANA timezone name such as Asia/Karachi or America/New_York.`,
						},
					],
				};
			}
		},
	);

	return server;
}

// Created once per isolate. The handler holds no request data; the factory
// builds a fresh McpServer for every request.
const handler = createMcpHandler(createServer, { route: "/mcp" });

export default {
	fetch(request, env, ctx) {
		return handler(request, env, ctx);
	},
} satisfies ExportedHandler;
