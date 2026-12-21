import { exports } from "cloudflare:workers";
import { expect, it } from "vite-plus/test";

const PROTOCOL_VERSION = "2026-07-28";

const requestMeta = {
	"io.modelcontextprotocol/protocolVersion": PROTOCOL_VERSION,
	"io.modelcontextprotocol/clientCapabilities": {},
};

function postMcp(body: unknown, headers: Record<string, string> = {}) {
	return exports.default.fetch("https://example.com/mcp", {
		method: "POST",
		headers: {
			"content-type": "application/json",
			accept: "application/json, text/event-stream",
			"MCP-Protocol-Version": PROTOCOL_VERSION,
			...headers,
		},
		body: JSON.stringify(body),
	});
}

it("answers MCP requests at /mcp", async () => {
	const response = await postMcp(
		{
			jsonrpc: "2.0",
			id: 1,
			method: "tools/list",
			params: { _meta: requestMeta },
		},
		{ "Mcp-Method": "tools/list" },
	);

	expect(response.status).toBe(200);
	const body = await response.text();
	expect(body).toContain("greet");
	expect(body).toContain("get_time");
});

it("keeps each concurrent greet call separate", async () => {
	const names = Array.from({ length: 20 }, (_, index) => `User ${index + 1}`);

	const responses = await Promise.all(
		names.map((name, index) =>
			postMcp(
				{
					jsonrpc: "2.0",
					id: index + 1,
					method: "tools/call",
					params: {
						name: "greet",
						arguments: { name },
						_meta: requestMeta,
					},
				},
				{ "Mcp-Method": "tools/call", "Mcp-Name": "greet" },
			),
		),
	);

	type ToolCallResponse = {
		id: number;
		result?: { structuredContent?: { message?: string } };
	};

	const results: ToolCallResponse[] = await Promise.all(
		responses.map(async (response) => {
			expect(response.status).toBe(200);
			return (await response.json()) as ToolCallResponse;
		}),
	);

	results.forEach((body, index) => {
		const name = names[index];
		expect(body.id).toBe(index + 1);
		expect(body.result?.structuredContent?.message).toBe(
			`Hello, ${name}! Welcome to Stockroom's MCP server.`,
		);
	});
});
