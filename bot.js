import http from "http";

const BOT_TOKEN = process.env.BOT_TOKEN || "YOUR_BOT_TOKEN_HERE";
const GAME_URL =
  process.env.GAME_URL ||
  "https://jungle-treasure-lost-island-1084216047073.asia-south1.run.app/";
const PORT = process.env.PORT || 3000;

async function sendTelegram(method, payload) {
  const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return res.json();
}

async function handleUpdate(update) {
  const msg = update.message;
  if (!msg || !msg.text) return;

  const chatId = msg.chat.id;
  const firstName = msg.from?.first_name || "Explorer";
  const text = msg.text.trim();

  if (text.startsWith("/start")) {
    const parts = text.split(/\s+/);
    const referralCode = parts[1] || null;

    const welcomeText =
      `🌴 *Welcome to Jungle Treasure: Lost Island, ${firstName}!*\n\n` +
      `💎 Dig gems, evolve across 6 stages, open mystery chests & claim daily rewards.\n` +
      (referralCode ? `🎁 Referral code applied: \`${referralCode}\`\n\n` : `\n`) +
      `Tap *Play Game* below to start!`;

    await sendTelegram("sendMessage", {
      chat_id: chatId,
      text: welcomeText,
      parse_mode: "Markdown",
      reply_markup: {
        inline_keyboard: [
          [
            {
              text: "🌴 Play Game",
              web_app: { url: GAME_URL },
            },
          ],
        ],
      },
    });
  }
}

async function startPolling() {
  let offset = 0;
  console.log("Bot polling started...");
  while (true) {
    try {
      const data = await sendTelegram("getUpdates", {
        offset,
        timeout: 25,
      });
      if (data.ok && Array.isArray(data.result)) {
        for (const item of data.result) {
          offset = item.update_id + 1;
          await handleUpdate(item);
        }
      }
    } catch (err) {
      console.error("Polling error:", err);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}

http
  .createServer((req, res) => {
    res.writeHead(200, { "Content-Type": "text/plain" });
    res.end("Jungle Treasure Bot is running");
  })
  .listen(PORT, () => {
    console.log(`Server listening on port ${PORT}`);
    startPolling();
  });
