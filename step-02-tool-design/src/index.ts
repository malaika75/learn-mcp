import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { InvalidCursorError, createNote, deleteNote, getNote, listNotes } from "./note-store";
import {
	CreateNoteInput,
	CreateNoteOutput,
	DeleteNoteInput,
	DeleteNoteOutput,
	GetNoteInput,
	GetNoteOutput,
	ListNotesInput,
	ListNotesOutput,
} from "./schemas";

// Notes live in Workers KV, not in this Worker's memory, because Cloudflare
// may answer the next request with a different copy of the Worker.
// The handler calls this function once per request, so each request gets its
// own server and no request data lives at module scope.
function createServer(): McpServer {
	const server = new McpServer({
		name: "learn-mcp-step-02",
		version: "1.0.0",
	});

	server.registerTool(
		"list_notes",
		{
			description:
				"List account notes for Stockroom's sales reps, newest first, as short summaries with each note's ID, title, category and last-updated time. Use this when the user asks to see, browse, find or catch up on account notes. Summaries leave out the note's full text: call get_note with a note's ID to read it.",
			inputSchema: ListNotesInput,
			outputSchema: ListNotesOutput,
			annotations: {
				title: "List account notes",
				readOnlyHint: true,
				destructiveHint: false,
				idempotentHint: true,
				openWorldHint: false,
			},
		},
		async ({ limit, cursor }) => {
			try {
				const { notes, next_cursor } = await listNotes(limit, cursor);
				const text =
					notes.length === 0
						? "No account notes found."
						: `Found ${notes.length} account note${notes.length === 1 ? "" : "s"}${next_cursor === null ? "" : " on this page (more available; pass next_cursor as cursor to see the next page)"}:\n${notes
								.map(
									(note) =>
										`- ${note.id}: ${note.title} [${note.category}] (updated ${note.updated_at})`,
								)
								.join("\n")}`;
				return {
					content: [{ type: "text", text }],
					structuredContent: { notes, next_cursor },
				};
			} catch (error) {
				if (error instanceof InvalidCursorError) {
					return {
						isError: true,
						content: [
							{
								type: "text",
								text: "That cursor is not valid. Call list_notes without a cursor to start from the first page.",
							},
						],
					};
				}
				throw error;
			}
		},
	);

	server.registerTool(
		"get_note",
		{
			description:
				"Get one account note's full title and text by its ID. Use this when the user wants to read a specific note, or after list_notes has shown the note they mean. If you do not know the note's ID, call list_notes first.",
			inputSchema: GetNoteInput,
			outputSchema: GetNoteOutput,
			annotations: {
				title: "Get an account note",
				readOnlyHint: true,
				destructiveHint: false,
				idempotentHint: true,
				openWorldHint: false,
			},
		},
		async ({ note_id }) => {
			const note = await getNote(note_id);
			if (note === null) {
				return {
					isError: true,
					content: [
						{
							type: "text",
							text: `No note was found with ID ${note_id}. Call list_notes to see available note IDs.`,
						},
					],
				};
			}

			return {
				content: [
					{
						type: "text",
						text: `Note "${note.title}" [${note.category}] (updated ${note.updated_at}):\n\n${note.body}`,
					},
				],
				structuredContent: { note },
			};
		},
	);

	server.registerTool(
		"create_note",
		{
			description:
				"Create and save a new account note about a customer call, follow-up or account detail. Use this when the user asks to add, save, write or record a note. Include a short title, the note text, and an optional category. Returns the saved note with its ID.",
			inputSchema: CreateNoteInput,
			outputSchema: CreateNoteOutput,
			annotations: {
				title: "Create an account note",
				readOnlyHint: false,
				destructiveHint: false,
				idempotentHint: false,
				openWorldHint: false,
			},
		},
		async ({ title, body, category }) => {
			const note = await createNote({ title, body, category });
			return {
				content: [
					{
						type: "text",
						text: `Created note ${note.id}: "${note.title}" [${note.category}].`,
					},
				],
				structuredContent: { note },
			};
		},
	);

	server.registerTool(
		"delete_note",
		{
			description:
				"Permanently delete one account note by its ID. Use this only when the user explicitly asks to remove or delete a specific note. If you do not know the note's ID, call list_notes first. This cannot be undone.",
			inputSchema: DeleteNoteInput,
			outputSchema: DeleteNoteOutput,
			annotations: {
				title: "Delete an account note",
				readOnlyHint: false,
				destructiveHint: true,
				idempotentHint: true,
				openWorldHint: false,
			},
		},
		async ({ note_id }) => {
			const deleted = await deleteNote(note_id);
			if (deleted === null) {
				return {
					isError: true,
					content: [
						{
							type: "text",
							text: `No note was found with ID ${note_id}. Call list_notes to see available note IDs.`,
						},
					],
				};
			}

			return {
				content: [
					{
						type: "text",
						text: `Deleted note ${deleted.id}: "${deleted.title}".`,
					},
				],
				structuredContent: { deleted: true, note: deleted },
			};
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
