/**
 * Production-like flow: Error handling with hooks.
 * Tests onError hook catching handler errors, custom error types,
 * and error context availability.
 */
import { describe, expect, it } from "bun:test";
import { TelegramTestEnvironment } from "@gramio/test";
import { Bot } from "gramio";

describe("Error handling flow", () => {
	it("onError hook catches handler exceptions", async () => {
		const caughtErrors: string[] = [];

		const bot = new Bot("test_token")
			.onError(({ error }) => {
				caughtErrors.push(
					error instanceof Error ? error.message : String(error),
				);
			})
			.on("message", () => {
				throw new Error("handler-boom");
			});

		const env = new TelegramTestEnvironment(bot);
		await env.createUser().sendMessage("trigger error");

		expect(caughtErrors).toEqual(["handler-boom"]);
	});

	it("onError receives context and kind for the errored update", async () => {
		let errorContext: any = null;
		let errorKind = "";

		const bot = new Bot("test_token")
			.onError((data) => {
				errorContext = data.context;
				errorKind = data.kind;
			})
			.on("message", () => {
				throw new Error("oops");
			});

		const env = new TelegramTestEnvironment(bot);
		await env.createUser({ first_name: "Eve" }).sendMessage("test");

		expect(errorContext).toBeDefined();
		expect(errorKind).toBe("UNKNOWN");
	});

	it("custom error kind via .error() registers and is caught", async () => {
		class AppError extends Error {
			code: number;
			constructor(message: string, code: number) {
				super(message);
				this.code = code;
			}
		}

		let caughtKind: string | undefined;

		const bot = new Bot("test_token")
			.error("APP", AppError)
			.onError(({ kind }) => {
				caughtKind = kind;
			})
			.on("message", () => {
				throw new AppError("App failure", 500);
			});

		const env = new TelegramTestEnvironment(bot);
		await env.createUser().sendMessage("trigger");

		expect(caughtKind).toBe("APP");
	});

	it("multiple onError hooks all fire", async () => {
		const log: string[] = [];

		const bot = new Bot("test_token")
			.onError(() => {
				log.push("hook1");
			})
			.onError(() => {
				log.push("hook2");
			})
			.on("message", () => {
				throw new Error("multi");
			});

		const env = new TelegramTestEnvironment(bot);
		await env.createUser().sendMessage("test");

		expect(log).toEqual(["hook1", "hook2"]);
	});

	it("error in derive is caught by onError", async () => {
		let caught = false;

		const bot = new Bot("test_token")
			.onError(() => {
				caught = true;
			})
			.derive((): Record<string, never> => {
				throw new Error("derive-error");
			})
			.on("message", (ctx) => {
				return ctx.send("should not reach");
			});

		const env = new TelegramTestEnvironment(bot);
		await env.createUser().sendMessage("test");

		expect(caught).toBe(true);
		expect(env.filterApiCalls("sendMessage")).toHaveLength(0);
	});
});
