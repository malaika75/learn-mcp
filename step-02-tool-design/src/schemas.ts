import { z } from "zod";

// One schema per value: the same definition gives TypeScript types, a runtime
// check and the JSON Schema the model sees.

export const NoteId = z
	.uuid()
	.describe("The note's ID, in UUID format, as returned by list_notes or create_note.");

export const NoteCategory = z
	.enum(["general", "sales", "pricing", "follow_up", "issue"])
	.describe("The note's category: general, sales, pricing, follow_up or issue.");

export const NoteSummarySchema = z.object({
	id: NoteId,
	title: z.string().describe("Short title of the note."),
	category: NoteCategory,
	updated_at: z.string().describe("When the note was last changed, in ISO 8601 UTC format."),
});

export const NoteSchema = z.object({
	id: NoteId,
	title: z.string().describe("Short title of the note."),
	body: z.string().describe("The full text of the note."),
	category: NoteCategory,
	created_at: z.string().describe("When the note was created, in ISO 8601 UTC format."),
	updated_at: z.string().describe("When the note was last changed, in ISO 8601 UTC format."),
});

export const ListNotesInput = z.object({
	limit: z
		.number()
		.int()
		.min(1)
		.max(50)
		.default(20)
		.describe("How many note summaries to return in one page (1 to 50). Defaults to 20."),
	cursor: z
		.string()
		.min(1)
		.max(500)
		.optional()
		.describe(
			"The opaque next_cursor value from an earlier list_notes result. Omit it for the first page.",
		),
});

export const ListNotesOutput = z.object({
	notes: z.array(NoteSummarySchema).describe("Up to limit note summaries, newest first."),
	next_cursor: z
		.string()
		.nullable()
		.describe("Pass this as cursor to get the next page, or null when there are no more notes."),
});

export const GetNoteInput = z.object({
	note_id: NoteId,
});

export const GetNoteOutput = z.object({
	note: NoteSchema,
});

export const CreateNoteInput = z.object({
	title: z
		.string()
		.trim()
		.min(1)
		.max(120)
		.describe("Short title, for example 'Karachi Foods price list follow-up'."),
	body: z
		.string()
		.trim()
		.min(1)
		.max(4000)
		.describe("The note text: the customer or contact, what happened, and next steps."),
	category: NoteCategory.default("general"),
});

export const CreateNoteOutput = z.object({
	note: NoteSchema,
});

export const DeleteNoteInput = z.object({
	note_id: NoteId,
});

export const DeleteNoteOutput = z.object({
	deleted: z.literal(true).describe("True once the note has been removed."),
	note: NoteSummarySchema.describe("A summary of the note that was deleted."),
});

export type NoteCategory = z.infer<typeof NoteCategory>;
export type NoteSummary = z.infer<typeof NoteSummarySchema>;
export type Note = z.infer<typeof NoteSchema>;
