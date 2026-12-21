import { env, exports } from "cloudflare:workers";
import { beforeEach, expect, it } from "vite-plus/test";

const PROTOCOL_VERSION = "2026-07-28";

const requestMeta = {
	"io.modelcontextprotocol/protocolVersion": PROTOCOL_VERSION,
	"io.modelcontextprotocol/clientCapabilities": {},
};

type ToolResult = {
	content?: { type?: string; text?: string }[];
	structuredContent?: Record<string, unknown>;
	isError?: boolean;
};

type JsonRpcResponse = {
	id?: number;
	result?: ToolResult;
	error?: { code: number; message: string };
};

type ListedTool = {
	name: string;
	description?: string;
	inputSchema?: {
		required?: string[];
		properties?: Record<string, unknown>;
	};
	annotations?: {
		title?: string;
		readOnlyHint?: boolean;
		destructiveHint?: boolean;
		idempotentHint?: boolean;
		openWorldHint?: boolean;
	};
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

async function callTool(name: string, args: Record<string, unknown>) {
	const response = await postMcp(
		{
			jsonrpc: "2.0",
			id: 1,
			method: "tools/call",
			params: {
				name,
				arguments: args,
				_meta: requestMeta,
			},
		},
		{ "Mcp-Method": "tools/call", "Mcp-Name": name },
	);

	expect(response.status).toBe(200);
	return (await response.json()) as JsonRpcResponse;
}

function errorText(body: JsonRpcResponse): string {
	return (body.result?.content ?? []).map((block) => block.text ?? "").join("\n");
}

beforeEach(async () => {
	let cursor: string | undefined;
	do {
		const page = await env.NOTES.list({ prefix: "note:", cursor });
		await Promise.all(page.keys.map((key) => env.NOTES.delete(key.name)));
		cursor = page.list_complete ? undefined : page.cursor;
	} while (cursor !== undefined);
});

it("lists the four notes tools with their schemas and annotations", async () => {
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
	const body = (await response.json()) as {
		result?: { tools?: ListedTool[] };
	};
	const tools = body.result?.tools ?? [];
	const byName = new Map(tools.map((tool) => [tool.name, tool]));

	expect([...byName.keys()].sort()).toEqual([
		"create_note",
		"delete_note",
		"get_note",
		"list_notes",
	]);

	expect(byName.get("list_notes")?.annotations?.readOnlyHint).toBe(true);
	expect(byName.get("get_note")?.annotations?.readOnlyHint).toBe(true);
	expect(byName.get("create_note")?.annotations?.readOnlyHint).toBe(false);
	expect(byName.get("delete_note")?.annotations?.destructiveHint).toBe(true);
	expect(byName.get("delete_note")?.annotations?.readOnlyHint).toBe(false);

	expect(byName.get("get_note")?.inputSchema?.required).toEqual(["note_id"]);
	expect(byName.get("delete_note")?.inputSchema?.required).toEqual(["note_id"]);
	expect(byName.get("create_note")?.inputSchema?.required).toEqual(["title", "body"]);
});

it("lists notes as resources and reads a note's text by URI", async () => {
	const created = await callTool("create_note", {
		title: "Karachi Foods price list follow-up",
		body: "Called Ali at Karachi Foods; he wants the new price list on Friday.",
		category: "sales",
	});
	const noteId = (created.result?.structuredContent?.note as { id: string }).id;

	const listed = await postMcp(
		{ jsonrpc: "2.0", id: 1, method: "resources/list", params: { _meta: requestMeta } },
		{ "Mcp-Method": "resources/list" },
	);
	expect(listed.status).toBe(200);
	const listBody = (await listed.json()) as {
		result?: {
			resources?: {
				uri: string;
				name: string;
				description?: string;
				mimeType?: string;
			}[];
		};
	};
	const resources = listBody.result?.resources ?? [];
	expect(resources).toHaveLength(1);
	expect(resources[0].uri).toBe(`note://${noteId}`);
	expect(resources[0].name).toBe("Karachi Foods price list follow-up");
	expect(resources[0].mimeType).toBe("text/markdown");

	const templates = await postMcp(
		{
			jsonrpc: "2.0",
			id: 2,
			method: "resources/templates/list",
			params: { _meta: requestMeta },
		},
		{ "Mcp-Method": "resources/templates/list" },
	);
	const templatesBody = (await templates.json()) as {
		result?: { resourceTemplates?: { name: string; uriTemplate: string }[] };
	};
	expect(templatesBody.result?.resourceTemplates).toEqual([
		expect.objectContaining({ name: "note", uriTemplate: "note://{id}" }),
	]);

	const read = await postMcp(
		{
			jsonrpc: "2.0",
			id: 3,
			method: "resources/read",
			params: { uri: `note://${noteId}`, _meta: requestMeta },
		},
		{ "Mcp-Method": "resources/read", "Mcp-Name": `note://${noteId}` },
	);
	expect(read.status).toBe(200);
	const readBody = (await read.json()) as {
		result?: { contents?: { uri: string; mimeType?: string; text?: string }[] };
	};
	const contents = readBody.result?.contents ?? [];
	expect(contents).toHaveLength(1);
	expect(contents[0].uri).toBe(`note://${noteId}`);
	expect(contents[0].mimeType).toBe("text/markdown");
	expect(contents[0].text).toContain("# Karachi Foods price list follow-up");
	expect(contents[0].text).toContain("Category: sales");
	expect(contents[0].text).toContain(
		"Called Ali at Karachi Foods; he wants the new price list on Friday.",
	);
});

it("returns a not-found protocol error when a resource has no note", async () => {
	const missingId = crypto.randomUUID();
	const response = await postMcp(
		{
			jsonrpc: "2.0",
			id: 1,
			method: "resources/read",
			params: { uri: `note://${missingId}`, _meta: requestMeta },
		},
		{ "Mcp-Method": "resources/read", "Mcp-Name": `note://${missingId}` },
	);
	expect(response.status).toBe(200);
	const body = (await response.json()) as {
		result?: unknown;
		error?: { code: number; message: string };
	};
	expect(body.result).toBeUndefined();
	expect(body.error?.code).toBe(-32602);
	expect(body.error?.message).toContain(`No note was found with ID ${missingId}`);
});

it("lists the summarize_notes prompt and returns its messages", async () => {
	const listed = await postMcp(
		{
			jsonrpc: "2.0",
			id: 1,
			method: "prompts/list",
			params: { _meta: requestMeta },
		},
		{ "Mcp-Method": "prompts/list" },
	);
	expect(listed.status).toBe(200);
	const listBody = (await listed.json()) as {
		result?: {
			prompts?: {
				name: string;
				title?: string;
				description?: string;
				arguments?: { name: string; description?: string; required?: boolean }[];
			}[];
		};
	};
	const prompts = listBody.result?.prompts ?? [];
	expect(prompts.map((prompt) => prompt.name)).toEqual(["summarize_notes"]);
	expect(prompts[0]?.title).toBe("Summarize account notes");
	expect(prompts[0]?.arguments).toEqual([expect.objectContaining({ name: "tag" })]);
	// The tag is optional, so the host must not insist on a value.
	expect(prompts[0]?.arguments?.[0]?.required).not.toBe(true);

	const withTag = await postMcp(
		{
			jsonrpc: "2.0",
			id: 2,
			method: "prompts/get",
			params: {
				name: "summarize_notes",
				arguments: { tag: "sales" },
				_meta: requestMeta,
			},
		},
		{ "Mcp-Method": "prompts/get", "Mcp-Name": "summarize_notes" },
	);
	expect(withTag.status).toBe(200);
	const taggedBody = (await withTag.json()) as {
		result?: {
			description?: string;
			messages?: { role: string; content: { type: string; text?: string } }[];
		};
	};
	expect(taggedBody.result?.description).toBe('Summarize account notes tagged "sales"');
	expect(taggedBody.result?.messages).toHaveLength(1);
	expect(taggedBody.result?.messages?.[0]?.role).toBe("user");
	expect(taggedBody.result?.messages?.[0]?.content.type).toBe("text");
	const taggedText = taggedBody.result?.messages?.[0]?.content.text ?? "";
	expect(taggedText).toContain('the Stockroom account notes tagged "sales"');
	expect(taggedText).toContain("list_notes");
	expect(taggedText).toContain("get_note");
	expect(taggedText).toContain("note://<id>");
	expect(taggedText).toContain('category matches "sales"');

	const withoutTag = await postMcp(
		{
			jsonrpc: "2.0",
			id: 3,
			method: "prompts/get",
			params: { name: "summarize_notes", arguments: {}, _meta: requestMeta },
		},
		{ "Mcp-Method": "prompts/get", "Mcp-Name": "summarize_notes" },
	);
	expect(withoutTag.status).toBe(200);
	const untaggedBody = (await withoutTag.json()) as {
		result?: {
			description?: string;
			messages?: { role: string; content: { type: string; text?: string } }[];
		};
	};
	expect(untaggedBody.result?.description).toBe("Summarize all account notes");
	const untaggedText = untaggedBody.result?.messages?.[0]?.content.text ?? "";
	expect(untaggedText).toContain("all Stockroom account notes");
	expect(untaggedText).toContain("list_notes");
	expect(untaggedText).toContain("get_note");
	expect(untaggedText).not.toContain("category matches");
});

it("creates, lists, gets and deletes a note", async () => {
	const created = await callTool("create_note", {
		title: "Karachi Foods price list follow-up",
		body: "Called Ali at Karachi Foods; he wants the new price list on Friday.",
		category: "sales",
	});

	expect(created.result?.isError).not.toBe(true);
	const createdNote = created.result?.structuredContent?.note as {
		id: string;
		title: string;
		body: string;
		category: string;
		created_at: string;
		updated_at: string;
	};
	expect(createdNote.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
	expect(createdNote.title).toBe("Karachi Foods price list follow-up");
	expect(createdNote.category).toBe("sales");
	expect(createdNote.body).toContain("Called Ali at Karachi Foods");
	expect(createdNote.created_at).toBe(createdNote.updated_at);
	expect(errorText(created)).toContain("Created note");
	expect(errorText(created)).toContain(createdNote.id);

	const listed = await callTool("list_notes", {});
	const page = listed.result?.structuredContent as {
		notes: {
			id: string;
			title: string;
			category: string;
			updated_at: string;
			body?: string;
		}[];
		next_cursor: string | null;
	};
	expect(page.notes).toHaveLength(1);
	expect(page.notes[0].id).toBe(createdNote.id);
	expect(page.notes[0].title).toBe(createdNote.title);
	expect(page.notes[0].category).toBe("sales");
	expect(page.notes[0].body).toBeUndefined();
	expect(page.next_cursor).toBeNull();
	expect(errorText(listed)).toContain(createdNote.id);

	const fetched = await callTool("get_note", { note_id: createdNote.id });
	expect(fetched.result?.isError).not.toBe(true);
	expect(fetched.result?.structuredContent?.note).toEqual(createdNote);
	expect(errorText(fetched)).toContain(createdNote.body);

	const deleted = await callTool("delete_note", {
		note_id: createdNote.id,
	});
	expect(deleted.result?.isError).not.toBe(true);
	expect(deleted.result?.structuredContent).toMatchObject({
		deleted: true,
		note: {
			id: createdNote.id,
			title: createdNote.title,
			category: "sales",
		},
	});
	expect(errorText(deleted)).toContain("Deleted note");

	const afterDelete = await callTool("list_notes", {});
	expect(
		(
			afterDelete.result?.structuredContent as {
				notes: unknown[];
				next_cursor: string | null;
			}
		).notes,
	).toHaveLength(0);
});

it("defaults a new note's category to general", async () => {
	const created = await callTool("create_note", {
		title: "Warehouse stock check",
		body: "Confirm the Lahore warehouse count before Monday.",
	});

	expect(created.result?.isError).not.toBe(true);
	expect((created.result?.structuredContent?.note as { category: string }).category).toBe(
		"general",
	);
});

it("paginates list_notes with limit and cursor", async () => {
	const ids: string[] = [];
	for (let index = 1; index <= 3; index += 1) {
		const created = await callTool("create_note", {
			title: `Account note ${index}`,
			body: `Follow-up number ${index}.`,
		});
		ids.push((created.result?.structuredContent?.note as { id: string }).id);
	}

	const first = await callTool("list_notes", { limit: 2 });
	const firstPage = first.result?.structuredContent as {
		notes: { id: string }[];
		next_cursor: string | null;
	};
	expect(firstPage.notes).toHaveLength(2);
	expect(firstPage.next_cursor).toEqual(expect.any(String));

	const second = await callTool("list_notes", {
		limit: 2,
		cursor: firstPage.next_cursor ?? "",
	});
	const secondPage = second.result?.structuredContent as {
		notes: { id: string }[];
		next_cursor: string | null;
	};
	expect(secondPage.notes).toHaveLength(1);
	expect(secondPage.next_cursor).toBeNull();

	const pagedIds = [
		...firstPage.notes.map((note) => note.id),
		...secondPage.notes.map((note) => note.id),
	];
	expect(new Set(pagedIds)).toEqual(new Set(ids));

	const tooSmall = await callTool("list_notes", { limit: 0 });
	expect(tooSmall.result?.isError).toBe(true);
	expect(errorText(tooSmall)).toContain("Input validation error");
});

it("returns recoverable errors when a note is missing", async () => {
	const missingId = crypto.randomUUID();

	const fetched = await callTool("get_note", { note_id: missingId });
	expect(fetched.result?.isError).toBe(true);
	expect(errorText(fetched)).toContain(`No note was found with ID ${missingId}`);
	expect(errorText(fetched)).toContain("list_notes");

	const deleted = await callTool("delete_note", { note_id: missingId });
	expect(deleted.result?.isError).toBe(true);
	expect(errorText(deleted)).toContain(`No note was found with ID ${missingId}`);
	expect(errorText(deleted)).toContain("list_notes");
});

it("returns a recoverable error for an invalid cursor", async () => {
	const listed = await callTool("list_notes", { cursor: "not-a-cursor" });
	expect(listed.result?.isError).toBe(true);
	expect(errorText(listed)).toContain("cursor is not valid");
	expect(errorText(listed)).toContain("without a cursor");
});

it("rejects invalid inputs before the handler runs", async () => {
	const cases: {
		tool: string;
		args: Record<string, unknown>;
		mentions: string;
	}[] = [
		{ tool: "create_note", args: { body: "Missing title" }, mentions: "title" },
		{
			tool: "create_note",
			args: { title: "Blank body", body: "   " },
			mentions: "body",
		},
		{
			tool: "create_note",
			args: { title: "x".repeat(121), body: "Too long a title" },
			mentions: "title",
		},
		{
			tool: "create_note",
			args: { title: "Bad category", body: "Body", category: "urgent" },
			mentions: "category",
		},
		{ tool: "get_note", args: { note_id: "not-a-uuid" }, mentions: "note_id" },
		{
			tool: "delete_note",
			args: { note_id: "not-a-uuid" },
			mentions: "note_id",
		},
		{
			tool: "list_notes",
			args: { limit: 51 },
			mentions: "limit",
		},
		{
			tool: "list_notes",
			args: { cursor: "x".repeat(501) },
			mentions: "cursor",
		},
	];

	for (const testCase of cases) {
		const result = await callTool(testCase.tool, testCase.args);
		expect(result.result?.isError, `${testCase.tool} ${JSON.stringify(testCase.args)}`).toBe(true);
		expect(errorText(result)).toContain("Input validation error");
		expect(errorText(result)).toContain(testCase.mentions);
	}

	const listed = await callTool("list_notes", {});
	expect(
		(
			listed.result?.structuredContent as {
				notes: unknown[];
				next_cursor: string | null;
			}
		).notes,
	).toHaveLength(0);
});

it("keeps each concurrent note creation separate", async () => {
	const titles = Array.from({ length: 10 }, (_, index) => `Concurrent note ${index + 1}`);

	const responses = await Promise.all(
		titles.map((title, index) =>
			postMcp(
				{
					jsonrpc: "2.0",
					id: index + 1,
					method: "tools/call",
					params: {
						name: "create_note",
						arguments: {
							title,
							body: `Body for ${title}`,
						},
						_meta: requestMeta,
					},
				},
				{ "Mcp-Method": "tools/call", "Mcp-Name": "create_note" },
			),
		),
	);

	const results: JsonRpcResponse[] = await Promise.all(
		responses.map(async (response) => {
			expect(response.status).toBe(200);
			return (await response.json()) as JsonRpcResponse;
		}),
	);

	const savedTitles = new Set(
		results.map((result) => (result.result?.structuredContent?.note as { title: string }).title),
	);
	expect(savedTitles).toEqual(new Set(titles));

	const listed = await callTool("list_notes", { limit: 50 });
	const notes = (
		listed.result?.structuredContent as {
			notes: { title: string }[];
		}
	).notes;
	expect(notes).toHaveLength(10);
	expect(new Set(notes.map((note) => note.title))).toEqual(new Set(titles));
});
