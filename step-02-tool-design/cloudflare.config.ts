import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "learn-mcp-step-02",
		compatibilityDate: "2026-12-20",
		entrypoint,
		observability: {
			enabled: true,
			logs: { enabled: true },
			traces: { enabled: true, headSamplingRate: 0.05 },
			issues: { enabled: true },
		},
		env: {
			// Notes live in Workers KV so they survive across requests and isolates.
			// Step 02 has no auth yet, so every caller shares these notes.
			NOTES: bindings.kv({ id: "5019e502aaab4e82a93859ff73ca984a" }),
		},
	},
});
