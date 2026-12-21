import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

// Deliberately bad example for comparison only. This tool is never registered
// in createServer(), so it is not exposed on the live /mcp endpoint.

// Vague name, loose input, no descriptions and no annotations.
const DoStuffInput = z.object({
	data: z.any(),
	options: z.any().optional(),
});

export function registerBadTools(server: McpServer): void {
	server.registerTool(
		"do_stuff",
		{
			inputSchema: DoStuffInput,
		},
		async (input) => {
			return {
				content: [
					{
						type: "text",
						text: `Did stuff with ${JSON.stringify(input)}`,
					},
				],
			};
		},
	);
}
