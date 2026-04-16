/**
 * Production-like flow: Webhook handler creation.
 * Verifies that webhookHandler() correctly initializes with current Bot version
 * and framework adapters are importable.
 */
import { describe, expect, it } from "bun:test";
import { Bot, webhookHandler } from "gramio";

describe("Webhook handler", () => {
	it("creates a webhook handler for std/http framework", () => {
		const bot = new Bot("test_token")
			.on("message", (ctx) => ctx.send("webhook response"));

		const handler = webhookHandler(bot, "std/http");
		expect(typeof handler).toBe("function");
	});

	it("creates a webhook handler with secret token", () => {
		const bot = new Bot("test_token");
		const handler = webhookHandler(bot, "std/http", "my-secret-token");
		expect(typeof handler).toBe("function");
	});

	it("creates a webhook handler with options object", () => {
		const bot = new Bot("test_token");
		const handler = webhookHandler(bot, "std/http", {
			secretToken: "my-secret",
			shouldWait: true,
		});
		expect(typeof handler).toBe("function");
	});

	it("webhook handler for node http is also available", () => {
		const bot = new Bot("test_token");
		const handler = webhookHandler(bot, "http");
		expect(typeof handler).toBe("function");
	});
});
