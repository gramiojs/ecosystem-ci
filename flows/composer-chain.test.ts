/**
 * Production-like flow: Middleware composition chain.
 * Tests .use() → .derive() → .on() with filters → handler.
 * Verifies execution order, next() propagation, and chain interruption.
 */
import { describe, expect, it } from "bun:test";
import { TelegramTestEnvironment } from "@gramio/test";
import { Bot } from "gramio";

describe("Composer middleware chain", () => {
	it("executes middleware → derive → handler in order", async () => {
		const order: string[] = [];

		const bot = new Bot("test_token")
			.use((ctx, next) => {
				order.push("middleware-1");
				return next();
			})
			.derive(() => {
				order.push("derive");
				return { role: "user" as const };
			})
			.use((ctx, next) => {
				order.push("middleware-2");
				return next();
			})
			.on("message", (ctx) => {
				order.push("handler");
				return ctx.send(`role=${ctx.role}`);
			});

		const env = new TelegramTestEnvironment(bot);
		await env.createUser().sendMessage("test");

		expect(order).toEqual([
			"middleware-1",
			"derive",
			"middleware-2",
			"handler",
		]);

		const call = env.lastApiCall("sendMessage");
		expect(call!.params.text).toBe("role=user");
	});

	it("middleware can short-circuit by not calling next()", async () => {
		const order: string[] = [];

		const bot = new Bot("test_token")
			.use((ctx, next) => {
				order.push("guard");
				// Don't call next() — blocks the chain
				return (ctx as any).send("blocked");
			})
			.on("message", (ctx) => {
				order.push("handler");
				return ctx.send("should not reach");
			});

		const env = new TelegramTestEnvironment(bot);
		await env.createUser().sendMessage("test");

		expect(order).toEqual(["guard"]);

		const calls = env.filterApiCalls("sendMessage");
		expect(calls).toHaveLength(1);
		expect(calls[0].params.text).toBe("blocked");
	});

	it("chained .derive() accumulates context properties", async () => {
		const bot = new Bot("test_token")
			.derive(() => ({ a: 1 }))
			.derive((ctx) => ({ b: ctx.a + 1 }))
			.derive((ctx) => ({ c: ctx.a + ctx.b }))
			.on("message", (ctx) => {
				return ctx.send(`${ctx.a},${ctx.b},${ctx.c}`);
			});

		const env = new TelegramTestEnvironment(bot);
		await env.createUser().sendMessage("test");

		expect(env.lastApiCall("sendMessage")!.params.text).toBe("1,2,3");
	});

	it("multiple .on() handlers only first matching runs (with next)", async () => {
		const order: string[] = [];

		const bot = new Bot("test_token")
			.on("message", (ctx, next) => {
				order.push("handler-1");
				return next();
			})
			.on("message", (ctx) => {
				order.push("handler-2");
				return ctx.send("done");
			});

		const env = new TelegramTestEnvironment(bot);
		await env.createUser().sendMessage("test");

		expect(order).toEqual(["handler-1", "handler-2"]);
	});
});
