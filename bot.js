import http from "http";

const BOT_TOKEN = process.env.BOT_TOKEN;
const GAME_URL =
  process.env.GAME_URL ||
  "https://jungle-treasure-lost-island-1084216047073.asia-south1.run.app/";
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_KEY;
const PORT = process.env.PORT || 3000;

async function savePlayerToSupabase(user, referralCode) {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_KEY");
    return;
  }
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/users?on_conflict=telegram_id`, {
      method: "POST",
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`,
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates",
      },
      body: JSON.stringify({
        telegram_id: user.id,
        first_name: user.first_name || "Explorer",
        username: user.username || null,
        referral_code: referralCode || null,
        updated_at: new Date().toISOString(),
      }),
    });
    const bodyText = await res.text();
    console.log("Supabase status:", res.status, bodyText);
  } catch (err) {
    console.error("Supabase save error:", err);
  }
}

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

  console.log("Received message:", msg.text, "from:", msg.from?.id);
  const chatId = msg.chat.id;
  const firstName = msg.from?.first_name || "Explorer";
  const text = msg.text.trim();

  if (text.startsWith("/start")) {
    const parts = text.split(/\s+/);
    const referralCode = parts[1] || null;

    if (msg.from) {
      await savePlayerToSupabase(msg.from, referralCode);
    }

    const welcomeText =
      `🌴 *Welcome to Jungle Treasure: Lost Island, ${firstName}!*\n\n` +
      `💎 Dig gems, evolve across 6 stages, open mystery chests & claim daily rewards.\n` +
      (referralCode ? `🎁 Referral code applied: \`${referralCode}\`\n\n` : `\n`) +
      `Tap *Play Game* below to start!`;

    const sent = await sendTelegram("sendMessage", {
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
    console.log("Telegram sendMessage ok:", sent.ok, sent.description || "");
  }
}

async function startPolling() {
  if (!BOT_TOKEN) {
    console.error("Missing BOT_TOKEN!");
    return;
  }
  await sendTelegram("deleteWebhook", { drop_pending_updates: false });
  let offset = 0;
  console.log("Bot polling started...");
  while (true) {
    try {
      const data = await sendTelegram("getUpdates", {
        offset,
        timeout: 25,
      });
      if (!data.ok) {
        console.error("getUpdates error:", data);
        await new Promise((r) => setTimeout(r, 5000));
        continue;
      }
      for (const item of data.result) {
        offset = item.update_id + 1;
        await handleUpdate(item);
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
