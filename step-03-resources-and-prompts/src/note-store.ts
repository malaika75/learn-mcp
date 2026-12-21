import { env } from "cloudflare:workers";
import type { Note, NoteCategory, NoteSummary } from "./schemas";

// Every note is stored under its own key as JSON, with summary fields copied
// into KV metadata so list_notes does not have to fetch every note body.
const NOTE_PREFIX = "note:";

type NoteMetadata = {
	title: string;
	category: NoteCategory;
	created_at: string;
	updated_at: string;
};

export type NotePage = {
	notes: NoteSummary[];
	next_cursor: string | null;
};

export class InvalidCursorError extends Error {
	constructor() {
		super("Invalid notes cursor");
		this.name = "InvalidCursorError";
	}
}

function noteKey(id: string): string {
	return `${NOTE_PREFIX}${id}`;
}

function summaryFrom(id: string, metadata: NoteMetadata): NoteSummary {
	return {
		id,
		title: metadata.title,
		category: metadata.category,
		updated_at: metadata.updated_at,
	};
}

// Cursors are just an encoded offset. Notes are few, so listing all keys and
// sorting them in memory keeps pagination simple and stable.
function encodeCursor(offset: number): string {
	return btoa(String(offset));
}

function decodeCursor(cursor: string): number {
	let text: string;
	try {
		text = atob(cursor);
	} catch {
		throw new InvalidCursorError();
	}
	if (!/^\d+$/.test(text)) {
		throw new InvalidCursorError();
	}
	return Number(text);
}

async function listNoteKeys(): Promise<{ name: string; metadata: NoteMetadata }[]> {
	const keys: { name: string; metadata: NoteMetadata }[] = [];
	let cursor: string | undefined;

	do {
		const page = await env.NOTES.list<NoteMetadata>({
			prefix: NOTE_PREFIX,
			cursor,
		});
		for (const key of page.keys) {
			if (key.metadata !== undefined) {
				keys.push({ name: key.name, metadata: key.metadata });
			}
		}
		cursor = page.list_complete ? undefined : page.cursor;
	} while (cursor !== undefined);

	return keys;
}

export async function createNote(input: {
	title: string;
	body: string;
	category: NoteCategory;
}): Promise<Note> {
	const id = crypto.randomUUID();
	const now = new Date().toISOString();
	const note: Note = {
		id,
		title: input.title,
		body: input.body,
		category: input.category,
		created_at: now,
		updated_at: now,
	};
	const metadata: NoteMetadata = {
		title: note.title,
		category: note.category,
		created_at: note.created_at,
		updated_at: note.updated_at,
	};

	await env.NOTES.put(noteKey(id), JSON.stringify(note), { metadata });
	return note;
}

// KV lists keys lexicographically, so sort by creation time to show the newest
// notes first, with the key name as a stable tie-breaker.
async function sortedNoteKeys(): Promise<{ name: string; metadata: NoteMetadata }[]> {
	const keys = await listNoteKeys();
	keys.sort((a, b) => {
		const byCreated = b.metadata.created_at.localeCompare(a.metadata.created_at);
		return byCreated !== 0 ? byCreated : a.name.localeCompare(b.name);
	});
	return keys;
}

export async function listNotes(limit: number, cursor?: string): Promise<NotePage> {
	const offset = cursor === undefined ? 0 : decodeCursor(cursor);
	const keys = await sortedNoteKeys();

	const page = keys.slice(offset, offset + limit);
	const notes = page.map((key) => summaryFrom(key.name.slice(NOTE_PREFIX.length), key.metadata));
	const nextOffset = offset + limit;
	const next_cursor = nextOffset < keys.length ? encodeCursor(nextOffset) : null;

	return { notes, next_cursor };
}

// resources/list has no cursor of its own, so the resource list shows every
// note. Notes are few; if they ever grow, list only the newest page instead.
export async function listAllNotes(): Promise<NoteSummary[]> {
	const keys = await sortedNoteKeys();
	return keys.map((key) => summaryFrom(key.name.slice(NOTE_PREFIX.length), key.metadata));
}

export async function getNote(id: string): Promise<Note | null> {
	return await env.NOTES.get<Note>(noteKey(id), "json");
}

export async function deleteNote(id: string): Promise<NoteSummary | null> {
	const note = await getNote(id);
	if (note === null) {
		return null;
	}

	await env.NOTES.delete(noteKey(id));
	return {
		id: note.id,
		title: note.title,
		category: note.category,
		updated_at: note.updated_at,
	};
}
