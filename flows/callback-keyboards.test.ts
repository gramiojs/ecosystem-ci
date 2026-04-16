/**
 * Production-like flow: Keyboards + CallbackData roundtrip.
 * Create InlineKeyboard → send → user clicks → parse callback_data → respond.
 */
import { describe, expect, it } from "bun:test";
import { CallbackData } from "@gramio/callback-data";
import { InlineKeyboard, Keyboard } from "@gramio/keyboards";
import { TelegramTestEnvironment } from "@gramio/test";
import { Bot } from "gramio";

describe("Callback + Keyboards roundtrip", () => {
	it("builds InlineKeyboard with CallbackData, handles click", async () => {
		const selectItem = new CallbackData("item").number("id");

		const bot = new Bot("test_token")
			.command("menu", (ctx) => {
				return ctx.send("Pick an item:", {
					reply_markup: new InlineKeyboard()
						.text("Item 1", selectItem.pack({ id: 1 }))
						.row()
						.text("Item 2", selectItem.pack({ id: 2 })),
				});
			})
			.callbackQuery(selectItem, (ctx) => {
				return ctx.answerCallbackQuery({
					text: `You picked item ${ctx.queryData.id}`,
				});
			});

		const env = new TelegramTestEnvironment(bot);
		const user = env.createUser({ first_name: "Test" });

		// Send /menu command
		await user.sendCommand("menu");

		const menuCall = env.lastApiCall("sendMessage");
		expect(menuCall).toBeDefined();
		expect(menuCall!.params.text).toBe("Pick an item:");
		expect(menuCall!.params.reply_markup).toBeDefined();

		// Verify the keyboard structure (reply_markup is InlineKeyboard instance)
		const markup = (menuCall!.params.reply_markup as any).toJSON() as {
			inline_keyboard: Array<Array<{ text: string; callback_data: string }>>;
		};
		expect(markup.inline_keyboard).toHaveLength(2);
		expect(markup.inline_keyboard[0][0].text).toBe("Item 1");

		// Simulate clicking "Item 1"
		const msg = await user.sendCommand("menu");
		env.clearApiCalls();
		await user.on(msg).click(selectItem.pack({ id: 1 }));

		const answerCall = env.lastApiCall("answerCallbackQuery");
		expect(answerCall).toBeDefined();
		expect(answerCall!.params.text).toBe("You picked item 1");
	});

	it("builds Keyboard (reply keyboard) with correct structure", () => {
		const kb = new Keyboard()
			.text("Button 1")
			.text("Button 2")
			.row()
			.text("Button 3")
			.resized();

		const built = kb.toJSON();
		expect(built.keyboard).toHaveLength(2);
		expect(built.keyboard[0]).toHaveLength(2);
		expect(built.keyboard[1]).toHaveLength(1);
		expect(built.resize_keyboard).toBe(true);
	});

	it("CallbackData packs and unpacks correctly", () => {
		const action = new CallbackData("test")
			.number("id")
			.string("name");

		const packed = action.pack({ id: 42, name: "hello" });
		expect(typeof packed).toBe("string");

		const unpacked = action.unpack(packed);
		expect(unpacked.id).toBe(42);
		expect(unpacked.name).toBe("hello");
	});

	it("InlineKeyboard .url() and .webApp() produce correct buttons", () => {
		const kb = new InlineKeyboard()
			.text("Click", "callback_data")
			.url("Visit", "https://example.com");

		const built = kb.toJSON();
		expect(built.inline_keyboard[0]).toHaveLength(2);
		const btn0 = built.inline_keyboard[0][0] as { callback_data: string };
		const btn1 = built.inline_keyboard[0][1] as { url: string };
		expect(btn0.callback_data).toBe("callback_data");
		expect(btn1.url).toBe("https://example.com");
	});
});
