/**
 * Production-like flow: Inline query handling.
 * User sends inline query → bot responds with results → user chooses result.
 */
import { describe, expect, it } from "bun:test";
import { TelegramTestEnvironment } from "@gramio/test";
import { Bot } from "gramio";

describe("Inline query flow", () => {
	it("handles inline query and answers with results", async () => {
		const bot = new Bot("test_token")
			.inlineQuery(/.*/, (ctx) => {
				return ctx.answer([
					{
						type: "article",
						id: "1",
						title: `Result for: ${ctx.query}`,
						input_message_content: {
							message_text: `You searched: ${ctx.query}`,
						},
					},
				]);
			});

		const env = new TelegramTestEnvironment(bot);
		const user = env.createUser({ first_name: "Searcher" });

		await user.sendInlineQuery("hello");

		const call = env.lastApiCall("answerInlineQuery");
		expect(call).toBeDefined();
		expect(call!.params.results).toHaveLength(1);

		const result = (call!.params.results as any[])[0];
		expect(result.title).toBe("Result for: hello");
	});

	it("inline query with string match", async () => {
		const bot = new Bot("test_token")
			.inlineQuery("specific", (ctx) => {
				return ctx.answer([
					{
						type: "article",
						id: "match",
						title: "Exact match",
						input_message_content: { message_text: "Matched!" },
					},
				]);
			});

		const env = new TelegramTestEnvironment(bot);
		await env.createUser().sendInlineQuery("specific");

		const call = env.lastApiCall("answerInlineQuery");
		expect(call).toBeDefined();
	});

	it("chosen inline result triggers handler", async () => {
		let chosenId = "";

		const bot = new Bot("test_token")
			.on("chosen_inline_result", (ctx) => {
				chosenId = ctx.resultId;
			});

		const env = new TelegramTestEnvironment(bot);
		await env.createUser().chooseInlineResult("article-42", "test query");

		expect(chosenId).toBe("article-42");
	});
});
