/**
 * Production-like flow: format + keyboards used together in send calls.
 * Verifies @gramio/format template literals work with the Bot API types
 * and can be combined with InlineKeyboard in a single ctx.send().
 */
import { describe, expect, it } from "bun:test";
import {
	format,
	bold,
	italic,
	code,
	link,
	spoiler,
} from "@gramio/format";
import { InlineKeyboard } from "@gramio/keyboards";
import { TelegramTestEnvironment } from "@gramio/test";
import { Bot } from "gramio";

describe("Format + Keyboards integration", () => {
	it("sends formatted message with inline keyboard", async () => {
		const bot = new Bot("test_token")
			.command("info", (ctx) => {
				return ctx.send(
					format`${bold("Welcome!")} This is ${italic("GramIO")}.
Use ${code("/help")} to get started.`,
					{
						reply_markup: new InlineKeyboard()
							.text("Help", "help")
							.url("Docs", "https://gramio.dev"),
					},
				);
			});

		const env = new TelegramTestEnvironment(bot);
		await env.createUser().sendCommand("info");

		const call = env.lastApiCall("sendMessage");
		expect(call).toBeDefined();
		// format returns FormattableString — use String() for assertions
		expect(String(call!.params.text)).toContain("Welcome!");
		expect(call!.params.reply_markup).toBeDefined();
	});

	it("format template literal produces correct entities/HTML", () => {
		const msg = format`${bold("Hello")} ${italic("world")}`;
		const text = msg.toString();
		// Should contain the formatted text
		expect(text).toContain("Hello");
		expect(text).toContain("world");
	});

	it("nested formatting: bold inside italic", () => {
		const msg = format`${italic(`This is ${bold("important")}`)}`;
		const text = msg.toString();
		expect(text).toContain("important");
	});

	it("code formatting", () => {
		const msg = format`Run: ${code("bun test")}`;
		const text = msg.toString();
		expect(text).toContain("bun test");
	});

	it("link formatting", () => {
		const msg = format`Visit ${link("GramIO", "https://gramio.dev")}`;
		const text = msg.toString();
		expect(text).toContain("GramIO");
	});

	it("spoiler formatting", () => {
		const msg = format`Secret: ${spoiler("hidden text")}`;
		const text = msg.toString();
		expect(text).toContain("hidden text");
	});

	it("format integrates with ctx.send without errors", async () => {
		const bot = new Bot("test_token")
			.on("message", (ctx) => {
				return ctx.send(format`${bold("Bold")} and ${italic("italic")}`);
			});

		const env = new TelegramTestEnvironment(bot);
		await env.createUser().sendMessage("test");

		const call = env.lastApiCall("sendMessage");
		expect(call).toBeDefined();
		// Text is a FormattableString, converted by preRequest hook before actual API call
		expect(String(call!.params.text)).toContain("Bold");
		expect(String(call!.params.text)).toContain("italic");
	});
});
