/**
 * Production-like flow: Bot assembled with multiple plugins.
 * Verifies that session + scenes + auto-answer-callback-query all compose
 * correctly through `.extend()` chain and that generics propagate.
 */
import { describe, expect, it } from "bun:test";
import { autoAnswerCallbackQuery } from "@gramio/auto-answer-callback-query";
import { CallbackData } from "@gramio/callback-data";
import { format, bold } from "@gramio/format";
import { InlineKeyboard } from "@gramio/keyboards";
import { Scene, scenes } from "@gramio/scenes";
import { session } from "@gramio/session";
import { TelegramTestEnvironment } from "@gramio/test";
import { Bot } from "gramio";

describe("Bot with multiple plugins", () => {
	it("assembles bot with session + scenes + auto-answer + derive", async () => {
		const greetScene = new Scene("greet")
			.step("message", (ctx) => {
				if (ctx.scene.step.firstTime) {
					return ctx.send("What is your name?");
				}
				ctx.scene.exit();
			});

		const bot = new Bot("test_token")
			.extend(session({ key: "data", initial: () => ({ visits: 0 }) }))
			.extend(scenes([greetScene]))
			.extend(autoAnswerCallbackQuery())
			.derive(() => ({ appName: "TestBot" }))
			.command("start", (ctx) => {
				ctx.data.visits++;
				return ctx.send(
					format`${bold("Welcome")} to ${ctx.appName}! Visit #${String(ctx.data.visits)}`,
				);
			})
			.command("greet", (ctx) => {
				return ctx.scene.enter(greetScene);
			});

		const env = new TelegramTestEnvironment(bot);
		const user = env.createUser({ first_name: "Alice" });

		// Test /start command
		await user.sendCommand("start");
		const startCall = env.lastApiCall("sendMessage");
		expect(startCall).toBeDefined();
		const text = String(startCall!.params.text);
		expect(text).toContain("Welcome");
		expect(text).toContain("Visit #1");

		// Second visit increments
		env.clearApiCalls();
		await user.sendCommand("start");
		const secondCall = env.lastApiCall("sendMessage");
		expect(String(secondCall!.params.text)).toContain("Visit #2");
	});

	it("session persists across messages for same user", async () => {
		const bot = new Bot("test_token")
			.extend(session({ key: "counter", initial: () => ({ n: 0 }) }))
			.on("message", (ctx) => {
				ctx.counter.n++;
				return ctx.send(`Count: ${ctx.counter.n}`);
			});

		const env = new TelegramTestEnvironment(bot);
		const user = env.createUser({ first_name: "Bob" });

		await user.sendMessage("a");
		await user.sendMessage("b");
		await user.sendMessage("c");

		const calls = env.filterApiCalls("sendMessage");
		expect(calls).toHaveLength(3);
		expect(calls[2].params.text).toBe("Count: 3");
	});

	it("different users have independent sessions", async () => {
		const bot = new Bot("test_token")
			.extend(session({ key: "sess", initial: () => ({ count: 0 }) }))
			.on("message", (ctx) => {
				ctx.sess.count++;
				return ctx.send(`${ctx.sess.count}`);
			});

		const env = new TelegramTestEnvironment(bot);
		const alice = env.createUser({ first_name: "Alice" });
		const bob = env.createUser({ first_name: "Bob" });

		await alice.sendMessage("hi");
		await alice.sendMessage("hi");
		await bob.sendMessage("hi");

		const calls = env.filterApiCalls("sendMessage");
		// Alice: 1, 2; Bob: 1
		expect(calls[0].params.text).toBe("1");
		expect(calls[1].params.text).toBe("2");
		expect(calls[2].params.text).toBe("1");
	});
});
