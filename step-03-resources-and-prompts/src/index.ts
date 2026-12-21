import { McpServer, ResourceNotFoundError, ResourceTemplate } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { z } from "zod";
import {
	InvalidCursorError,
	createNote,
	deleteNote,
	getNote,
	listAllNotes,
	listNotes,
} from "./note-store";
import {
	CreateNoteInput,
	CreateNoteOutput,
	DeleteNoteInput,
	DeleteNoteOutput,
	GetNoteInput,
	GetNoteOutput,
	ListNotesInput,
	ListNotesOutput,
	type Note,
} from "./schemas";

// Each note is also published as a resource at this address, so a host can
// attach one note to a conversation without the model calling a tool.
const NOTE_RESOURCE_MIME_TYPE = "text/markdown";

function noteUri(id: string): string {
	return `note://${id}`;
}

// A resource's text is what the host puts in front of the model, so it has to
// stand on its own: the note's metadata first, then the full body.
function noteResourceText(note: Note): string {
	return `# ${note.title}

Category: ${note.category}
Created: ${note.created_at}
Updated: ${note.updated_at}

${note.body}`;
}

// Notes live in Workers KV, not in this Worker's memory, because Cloudflare
// may answer the next request with a different copy of the Worker.
// The handler calls this function once per request, so each request gets its
// own server and no request data lives at module scope.
function createServer(): McpServer {
	const server = new McpServer({
		name: "learn-mcp-step-03",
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
			// A new note is a new resource. Publish a list-changed event on the
			// handler's bus: every open subscriptions/listen stream on this
			// handler that asked for resource list changes hears it. Clients
			// without such a stream still see the note on their next
			// resources/list, so this is a hint, not the source of truth.
			handler.notify.resourcesChanged();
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

			// The note's resource is gone now, so the resource list changed.
			handler.notify.resourcesChanged();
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

	// The notes tools above are model-controlled: the model decides to call
	// them. A resource is host-controlled instead: it has a fixed address that
	// the client can list and read, and the host decides when to attach it.
	server.registerResource(
		"note",
		new ResourceTemplate("note://{id}", {
			// resources/list is built from this callback, so every stored note
			// shows up in the client's resource list.
			list: async () => ({
				resources: (await listAllNotes()).map((note) => ({
					uri: noteUri(note.id),
					name: note.title,
					title: note.title,
					description: `${note.category} note, updated ${note.updated_at}`,
					mimeType: NOTE_RESOURCE_MIME_TYPE,
				})),
			}),
		}),
		{
			title: "Account note",
			description: "A Stockroom account note, addressed by its ID as note://<id>.",
			mimeType: NOTE_RESOURCE_MIME_TYPE,
			// Notes are small and read-mostly. A later step makes them per-user,
			// so only the requesting client may cache them, never a shared cache.
			cacheHint: { ttlMs: 60_000, cacheScope: "private" },
		},
		async (uri, variables) => {
			const id = String(variables.id);
			const note = await getNote(id);
			if (note === null) {
				// resources/read has no "isError" result like a tool has, so a
				// missing note becomes a protocol error the client can show.
				throw new ResourceNotFoundError(uri.href, `No note was found with ID ${id}.`);
			}

			return {
				contents: [
					{
						uri: uri.href,
						mimeType: NOTE_RESOURCE_MIME_TYPE,
						text: noteResourceText(note),
					},
				],
			};
		},
	);

	// A prompt is user-controlled: the host shows it in a menu, the person
	// picks it and fills in its arguments. The model does not choose it the way
	// it chooses a tool, so a prompt suits a repeatable task a rep starts.
	server.registerPrompt(
		"summarize_notes",
		{
			title: "Summarize account notes",
			description:
				"Summarize Stockroom's account notes, optionally only notes with a given tag, using the notes tools and resources.",
			argsSchema: z.object({
				tag: z
					.string()
					.trim()
					.min(1)
					.max(40)
					.optional()
					.describe(
						"Optional tag to narrow the summary, matched against each note's category: general, sales, pricing, follow_up or issue.",
					),
			}),
		},
		({ tag }) => {
			const scope =
				tag === undefined
					? "all Stockroom account notes"
					: `the Stockroom account notes tagged "${tag}"`;
			// A tag is matched against the note's category. Saying what to do
			// when nothing matches keeps the model from quietly widening the
			// search and summarizing unrelated notes.
			const tagFilter =
				tag === undefined
					? ""
					: `\n   Only include notes whose category matches "${tag}" (ignore case); if none match, say so instead of widening the search.`;

			return {
				description:
					tag === undefined
						? "Summarize all account notes"
						: `Summarize account notes tagged "${tag}"`,
				messages: [
					{
						role: "user",
						content: {
							type: "text",
							text: `Summarize ${scope} for the sales rep.

Work from this server's data, not from memory:
1. Call list_notes to see each note's ID, title, category and last-updated time, and page with next_cursor until you have them all.${tagFilter}
2. Read each note's full text: prefer its resource at note://<id> when the host lets you read resources, and otherwise call get_note with the note's ID.
3. Group the notes by category, and call out the newest activity, open follow-ups, pricing changes and unresolved issues.
4. Cite each point with the note's title and ID. If there are no notes to summarize, say so plainly and do not invent any.

Keep the summary under 200 words and finish with three suggested next actions for the rep.`,
						},
					},
				],
			};
		},
	);

	return server;
}

// Created once per isolate. The handler holds no request data; the factory
// builds a fresh McpServer for every request. Its `notify` controls publish
// change events on an in-process bus, so only subscriptions/listen streams open
// on this handler in this isolate receive them.
const handler = createMcpHandler(createServer, { route: "/mcp" });

export default {
	fetch(request, env, ctx) {
		return handler(request, env, ctx);
	},
} satisfies ExportedHandler;
