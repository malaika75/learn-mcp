import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "learn-mcp-step-03",
		compatibilityDate: "2026-12-21",
		entrypoint,
		observability: {
			enabled: true,
			logs: { enabled: true },
			traces: { enabled: true, headSamplingRate: 0.05 },
			issues: { enabled: true },
		},
		env: {
			// Notes live in Workers KV so they survive across requests and isolates.
			// Step 03 has no auth yet, so every caller shares these notes.
			NOTES: bindings.kv({ id: "52e8766d281b402d9eb497332b98cc81" }),
		},
	},
});
