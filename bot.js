import http from "http";

const BOT_TOKEN = process.env.BOT_TOKEN;
const GAME_URL =
  process.env.GAME_URL ||
  "https://jungle-treasure-lost-island-f86021884972.lovable.app/index.html";
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_KEY;
const PORT = process.env.PORT || 10000;

async function safeParseJson(text, fallbackLabel = "response") {
  if (!text || !text.trim()) {
    return { ok: false, description: `Empty ${fallbackLabel}` };
  }
  try {
    return JSON.parse(text);
  } catch (err) {
    return {
      ok: false,
      description: `Invalid JSON in ${fallbackLabel}: ${text.slice(0, 200)}`,
    };
  }
}

async function syncPlayerToSupabase(user, referralCode) {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    console.warn("Missing SUPABASE_URL or SUPABASE_SERVICE_KEY");
    return;
  }

  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/players?on_conflict=telegram_id`,
      {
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
      }
    );

    const bodyText = await res.text();
    console.log("Supabase status:", res.status, bodyText);
  } catch (err) {
    console.error("Supabase sync error:", err);
  }
}

async function callTelegram(method, payload = {}) {
  if (!BOT_TOKEN) {
    return { ok: false, description: "Missing BOT_TOKEN" };
  }

  try {
    const res = await fetch(
      `https://api.telegram.org/bot${BOT_TOKEN}/${method}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }
    );

    const text = await res.text();
    const parsed = await safeParseJson(text, `Telegram ${method}`);

    if (!res.ok || parsed.ok === false) {
      return {
        ok: false,
        error_code: parsed.error_code || res.status,
        description: parsed.description || text,
      };
    }

    return parsed;
  } catch (err) {
    return {
      ok: false,
      description: `Network error calling ${method}: ${err.message}`,
    };
  }
}

async function ensureMenuButton() {
  const res = await callTelegram("setChatMenuButton", {
    menu_button: {
      type: "web_app",
      text: "Play",
      web_app: { url: GAME_URL },
    },
  });
  console.log("setChatMenuButton:", res.ok, res.description || "");
}

async function handleIncomingUpdate(update) {
  const msg = update?.message;
  if (!msg || !msg.text) return;

  console.log("Received message:", msg.text, "from:", msg.from?.id);
  const chatId = msg.chat.id;
  const firstName = msg.from?.first_name || "Explorer";
  const text = msg.text.trim();

  if (text.startsWith("/start")) {
    const parts = text.split(/\s+/);
    const referralCode = parts[1] || null;

    if (msg.from) {
      await syncPlayerToSupabase(msg.from, referralCode);
    }

    const welcomeText = [
      `🌴 Welcome to Jungle Treasure: Lost Island, ${firstName}!`,
      `💎 Dig gems, evolve across 6 stages, open mystery chests & claim daily rewards.`,
      referralCode ? `🎁 Referral code applied: ${referralCode}` : "",
      `Tap Play Game below to start!`,
    ]
      .filter(Boolean)
      .join("\n\n");

    const sent = await callTelegram("sendMessage", {
      chat_id: chatId,
      text: welcomeText,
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
    console.error("Missing BOT_TOKEN");
    return;
  }

  await callTelegram("deleteWebhook", { drop_pending_updates: false });
  await ensureMenuButton();

  let offset = 0;
  console.log("Bot polling started...");

  while (true) {
    try {
      const data = await callTelegram("getUpdates", {
        offset,
        timeout: 25,
      });

      if (!data.ok) {
        console.error("getUpdates error:", data);
        const waitMs = data.error_code === 409 ? 10000 : 3000;
        await new Promise((r) => setTimeout(r, waitMs));
        continue;
      }

      for (const item of data.result || []) {
        offset = item.update_id + 1;
        await handleIncomingUpdate(item);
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
