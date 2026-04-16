/**
 * Production-like flow: Complete scene lifecycle.
 * Enter scene via command → multi-step conversation → exit.
 * Tests session + scenes + contexts working together.
 */
import { describe, expect, it } from "bun:test";
import { Scene, scenes } from "@gramio/scenes";
import { TelegramTestEnvironment } from "@gramio/test";
import { Bot } from "gramio";

describe("Scenes full flow", () => {
	it("enters scene → processes steps → exits", async () => {
		const registrationScene = new Scene("registration")
			.step("message", (ctx) => {
				if (ctx.scene.step.firstTime) {
					return ctx.send("What is your name?");
				}
				ctx.scene.update({ name: ctx.text });
			})
			.step("message", (ctx) => {
				if (ctx.scene.step.firstTime) {
					return ctx.send("What is your age?");
				}
				ctx.scene.exit();
				return ctx.send(`Registered: ${ctx.scene.state.name}`);
			});

		const bot = new Bot("test_token")
			.extend(scenes([registrationScene]))
			.command("register", (ctx) => {
				return ctx.scene.enter(registrationScene);
			});

		const env = new TelegramTestEnvironment(bot);
		const user = env.createUser({ first_name: "Alice" });

		// Enter the scene
		await user.sendCommand("register");
		expect(env.lastApiCall("sendMessage")!.params.text).toBe(
			"What is your name?",
		);

		// Provide name (advances to next step)
		env.clearApiCalls();
		await user.sendMessage("Alice");
		expect(env.lastApiCall("sendMessage")!.params.text).toBe(
			"What is your age?",
		);

		// Provide age (exits scene)
		env.clearApiCalls();
		await user.sendMessage("25");
		expect(env.lastApiCall("sendMessage")!.params.text).toContain(
			"Registered: Alice",
		);
	});

	it("onEnter callback fires on scene entry", async () => {
		let enterFired = false;

		const scene = new Scene("with-enter")
			.onEnter(() => {
				enterFired = true;
			})
			.step("message", (ctx) => {
				if (ctx.scene.step.firstTime) return ctx.send("In scene");
			});

		const bot = new Bot("test_token")
			.extend(scenes([scene]))
			.on("message", (ctx) => ctx.scene.enter(scene));

		const env = new TelegramTestEnvironment(bot);
		await env.createUser().sendMessage("go");

		expect(enterFired).toBe(true);
	});

	it("scene with params passes data on enter", async () => {
		const scene = new Scene("with-params")
			.params<{ greeting: string }>()
			.step("message", (ctx) => {
				if (ctx.scene.step.firstTime) {
					return ctx.send(ctx.scene.params.greeting);
				}
			});

		const bot = new Bot("test_token")
			.extend(scenes([scene]))
			.command("hi", (ctx) => {
				return ctx.scene.enter(scene, { greeting: "Hello there!" });
			});

		const env = new TelegramTestEnvironment(bot);
		await env.createUser().sendCommand("hi");

		expect(env.lastApiCall("sendMessage")!.params.text).toBe("Hello there!");
	});
});
