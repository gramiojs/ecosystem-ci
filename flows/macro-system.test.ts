/**
 * Production-like flow: Macro system.
 * Tests .macro() registration → shorthand methods with options →
 * preHandler + derive chain execution order.
 */
import { describe, expect, it } from "bun:test";
import { TelegramTestEnvironment } from "@gramio/test";
import { Bot, Plugin } from "gramio";

describe("Macro system", () => {
	it("macro with preHandler runs before main handler", async () => {
		const order: string[] = [];

		const bot = new Bot("test_token")
			.macro("auth", {
				preHandler: [(ctx, next) => {
					order.push("auth-preHandler");
					return next();
				}],
			})
			.command("admin", (ctx) => {
				order.push("handler");
				return ctx.send("admin panel");
			}, { auth: true });

		const env = new TelegramTestEnvironment(bot);
		await env.createUser().sendCommand("admin");

		expect(order).toEqual(["auth-preHandler", "handler"]);
	});

	it("macro with derive injects context properties", async () => {
		const bot = new Bot("test_token")
			.macro("timing", {
				derive: () => ({ startedAt: Date.now() }),
			})
			.command("ping", (ctx) => {
				return ctx.send(`started at ${ctx.startedAt}`);
			}, { timing: true });

		const env = new TelegramTestEnvironment(bot);
		await env.createUser().sendCommand("ping");

		const call = env.lastApiCall("sendMessage");
		expect(call!.params.text).toMatch(/started at \d+/);
	});

	it("options.preHandler array runs in order before handler", async () => {
		const order: string[] = [];

		const guard1 = (ctx: any, next: any) => {
			order.push("guard1");
			return next();
		};
		const guard2 = (ctx: any, next: any) => {
			order.push("guard2");
			return next();
		};

		const bot = new Bot("test_token")
			.command("guarded", (ctx) => {
				order.push("handler");
				return ctx.send("ok");
			}, { preHandler: [guard1, guard2] });

		const env = new TelegramTestEnvironment(bot);
		await env.createUser().sendCommand("guarded");

		expect(order).toEqual(["guard1", "guard2", "handler"]);
	});

	it("preHandler can block handler by not calling next()", async () => {
		const order: string[] = [];

		const blockingGuard = (ctx: any, _next: any) => {
			order.push("blocked");
			return ctx.send("Access denied");
		};

		const bot = new Bot("test_token")
			.command("secret", (ctx) => {
				order.push("handler");
				return ctx.send("secret data");
			}, { preHandler: [blockingGuard] });

		const env = new TelegramTestEnvironment(bot);
		await env.createUser().sendCommand("secret");

		expect(order).toEqual(["blocked"]);
		expect(env.lastApiCall("sendMessage")!.params.text).toBe("Access denied");
	});

	it("macro from plugin propagates to bot", async () => {
		const order: string[] = [];

		const rateLimitPlugin = new Plugin("rate-limit-macro")
			.macro("rateLimit", {
				preHandler: [(ctx, next) => {
					order.push("rate-limit-check");
					return next();
				}],
			});

		const bot = new Bot("test_token")
			.extend(rateLimitPlugin)
			.command("limited", (ctx) => {
				order.push("handler");
				return ctx.send("ok");
			}, { rateLimit: true });

		const env = new TelegramTestEnvironment(bot);
		await env.createUser().sendCommand("limited");

		expect(order).toEqual(["rate-limit-check", "handler"]);
	});
});
