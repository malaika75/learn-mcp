import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vite-plus";

export default defineConfig({
	plugins: [cloudflareTest({ config: true })],
	test: {
		// The first request after a cold start can take several seconds while
		// workerd starts and the tool schemas are prepared, so allow extra time.
		testTimeout: 20_000,
	},
});
