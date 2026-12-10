
const GRAPH_API_VERSION = "v27.0";

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...headers,
    },
  });
}

function html(content) {
  return new Response(content, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function cookieValue(request, name) {
  const cookies = request.headers.get("Cookie") || "";
  const match = cookies.match(
    new RegExp("(?:^|;\\s*)" + name + "=([^;]+)")
  );
  return match ? match[1] : null;
}

async function signSession(expiry, secret) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(String(expiry))
  );

  const bytes = new Uint8Array(signature);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);

  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

async function isAuthenticated(request, env) {
  if (!env.APP_PASSWORD) return false;

  const token = cookieValue(request, "kayen_session");
  if (!token) return false;

  const parts = token.split(".");
  if (parts.length !== 2) return false;

  const expiry = Number(parts[0]);
  if (!Number.isFinite(expiry) || expiry < Date.now()) return false;

  const expected = await signSession(expiry, env.APP_PASSWORD);
  return parts[1] === expected;
}

const PAGE = `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>KAYEN Inbox</title>
<style>
*{box-sizing:border-box}
body{margin:0;font-family:Arial,sans-serif;background:#f3f5f7;color:#17212b}
button,input{font:inherit}
button{cursor:pointer}
#login{max-width:390px;margin:12vh auto;background:white;padding:30px;border-radius:14px;box-shadow:0 5px 25px #0001}
h1{margin:0 0 8px;color:#087f65}
.muted{color:#6b7785;font-size:14px}
#login input{width:100%;padding:13px;border:1px solid #ccd3d9;border-radius:8px;margin:18px 0 12px}
.primary{background:#087f65;color:white;border:0;border-radius:8px;padding:12px 18px}
#login button{width:100%}
#error{color:#c0392b;margin-top:12px;font-size:14px}
#app{display:none;height:100vh;max-height:100vh}
header{height:62px;background:#087f65;color:white;display:flex;align-items:center;justify-content:space-between;padding:0 22px}
header h2{margin:0;font-size:21px}
header button{background:#ffffff20;color:white;border:1px solid #ffffff55;padding:8px 12px;border-radius:7px}
.layout{height:calc(100vh - 62px);display:grid;grid-template-columns:340px 1fr}
.sidebar{background:white;border-right:1px solid #dfe4e8;overflow:auto}
.side-title{padding:17px;font-weight:bold;border-bottom:1px solid #e8ecef}
.contact{padding:15px 17px;border-bottom:1px solid #edf0f2;cursor:pointer}
.contact:hover,.contact.active{background:#eaf5f2}
.contact strong{display:block;margin-bottom:6px}
.contact small{color:#697783}
.chat{display:flex;flex-direction:column;min-width:0}
.chat-title{padding:16px 20px;background:#fff;border-bottom:1px solid #e2e7eb;font-weight:bold}
#messages{flex:1;overflow:auto;padding:20px;background:#e9eff0}
.bubble{max-width:72%;padding:10px 13px;border-radius:10px;margin:8px 0;white-space:pre-wrap;overflow-wrap:anywhere;box-shadow:0 1px 2px #0001}
.inbound{background:white;margin-right:auto}
.outbound{background:#d8f5c8;margin-left:auto}
.bubble small{display:block;color:#65736c;font-size:11px;margin-top:6px}
.composer{display:flex;gap:10px;padding:13px;background:white}
.composer input{flex:1;min-width:0;border:1px solid #ccd3d9;border-radius:22px;padding:12px 16px}
.composer button{border-radius:22px}
#notice{padding:8px 15px;color:#64727d;font-size:12px;background:white}
.empty{padding:25px;color:#6b7785;text-align:center}
@media(max-width:700px){
 .layout{grid-template-columns:115px 1fr}
 .contact{padding:12px 8px;font-size:12px;overflow-wrap:anywhere}
 .side-title{padding:12px 8px;font-size:12px}
 .bubble{max-width:90%}
}
</style>
</head>
<body>
<section id="login">
<h1>KAYEN Inbox</h1>
<p class="muted">Connecte-toi à ta messagerie professionnelle.</p>
<form id="loginForm">
<input id="password" type="password" placeholder="Mot de passe" required>
<button class="primary" type="submit">Se connecter</button>
</form>
<div id="error"></div>
</section>

<section id="app">
<header>
<h2>KAYEN Inbox</h2>
<button id="logout">Déconnexion</button>
</header>
<div class="layout">
<aside class="sidebar">
<div class="side-title">CONVERSATIONS</div>
<div id="contacts"><div class="empty">Chargement...</div></div>
</aside>
<main class="chat">
<div class="chat-title" id="chatTitle">Sélectionne une conversation</div>
<div id="messages"><div class="empty">Tes messages apparaîtront ici.</div></div>
<div id="notice">Messagerie connectée à WhatsApp Cloud API</div>
<form class="composer" id="sendForm">
<input id="messageInput" placeholder="Écrire un message..." autocomplete="off" disabled>
<button class="primary" id="sendButton" disabled>Envoyer</button>
</form>
</main>
</div>
</section>

<script>
const $ = (id) => document.getElementById(id);
let selectedPhone = null;
let refreshTimer = null;

function escapeHtml(value) {
 return String(value ?? "").replace(/[&<>"']/g, c => ({
  "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
 }[c]));
}

async function api(url, options = {}) {
 const response = await fetch(url, {
  ...options,
  headers: {
   "Content-Type":"application/json",
   ...(options.headers || {})
  }
 });
 const data = await response.json().catch(() => ({}));
 if (!response.ok) throw new Error(data.error || "Une erreur est survenue.");
 return data;
}

function showApp() {
 $("login").style.display = "none";
 $("app").style.display = "block";
 loadContacts();
 if (refreshTimer) clearInterval(refreshTimer);
 refreshTimer = setInterval(() => {
  loadContacts();
  if (selectedPhone) loadMessages(selectedPhone);
 }, 8000);
}

async function checkLogin() {
 try {
  await api("/api/me");
  showApp();
 } catch {
  $("login").style.display = "block";
  $("app").style.display = "none";
 }
}

$("loginForm").addEventListener("submit", async (event) => {
 event.preventDefault();
 $("error").textContent = "";
 try {
  await api("/api/login", {
   method:"POST",
   body:JSON.stringify({password:$("password").value})
  });
  $("password").value = "";
  showApp();
 } catch (error) {
  $("error").textContent = error.message;
 }
});

$("logout").addEventListener("click", async () => {
 try { await api("/api/logout", {method:"POST"}); } catch {}
 if (refreshTimer) clearInterval(refreshTimer);
 selectedPhone = null;
 $("app").style.display = "none";
 $("login").style.display = "block";
});

async function loadContacts() {
 try {
  const data = await api("/api/contacts");
  const contacts = data.contacts || [];
  $("contacts").innerHTML = contacts.length
   ? contacts.map(contact => \`
    <div class="contact \${selectedPhone === contact.phone ? "active" : ""}"
      data-phone="\${escapeHtml(contact.phone)}">
      <strong>\${escapeHtml(contact.name || contact.phone)}</strong>
      <small>\${escapeHtml(contact.last_message || "Aucun message")}</small>
    </div>\`).join("")
   : '<div class="empty">Aucune conversation pour le moment.</div>';

  document.querySelectorAll(".contact").forEach(item => {
   item.addEventListener("click", () => selectContact(item.dataset.phone));
  });
 } catch (error) {
  $("notice").textContent = error.message;
 }
}

async function selectContact(phone) {
 selectedPhone = phone;
 $("chatTitle").textContent = phone;
 $("messageInput").disabled = false;
 $("sendButton").disabled = false;
 await loadContacts();
 await loadMessages(phone);
}

async function loadMessages(phone) {
 try {
  const data = await api("/api/messages?phone=" + encodeURIComponent(phone));
  const messages = data.messages || [];
  $("messages").innerHTML = messages.length
   ? messages.map(message => \`
    <div class="bubble \${message.direction === "outbound" ? "outbound" : "inbound"}">
     \${escapeHtml(message.message_text || "[" + message.message_type + "]")}
     <small>\${escapeHtml(message.created_at || "")} · \${escapeHtml(message.status || "")}</small>
    </div>\`).join("")
   : '<div class="empty">Aucun message dans cette conversation.</div>';
  $("messages").scrollTop = $("messages").scrollHeight;
 } catch (error) {
  $("notice").textContent = error.message;
 }
}

$("sendForm").addEventListener("submit", async (event) => {
 event.preventDefault();
 if (!selectedPhone) return;
 const message = $("messageInput").value.trim();
 if (!message) return;
 $("sendButton").disabled = true;
 try {
  await api("/api/send", {
   method:"POST",
   body:JSON.stringify({to:selectedPhone,message})
  });
  $("messageInput").value = "";
  await loadMessages(selectedPhone);
  await loadContacts();
  $("notice").textContent = "Message envoyé.";
 } catch (error) {
  $("notice").textContent = error.message;
 } finally {
  $("sendButton").disabled = false;
 }
});

checkLogin();
</script>
</body>
</html>`;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;

    if (path === "/" && method === "GET") {
      return html(PAGE);
    }

    if (path === "/webhook" && method === "GET") {
      const mode = url.searchParams.get("hub.mode");
      const token = url.searchParams.get("hub.verify_token");
      const challenge = url.searchParams.get("hub.challenge");

      if (
        mode === "subscribe" &&
        env.KAYEN_VERIFY_TOKEN &&
        token === env.KAYEN_VERIFY_TOKEN &&
        challenge !== null
      ) {
        return new Response(challenge, { status: 200 });
      }
      return new Response(JSON.stringify({
  modeOk: mode === "subscribe",
  secretConfigured: Boolean(env.KAYEN_VERIFY_TOKEN),
  envKeys: Object.keys(env),
  tokenMatches: Boolean(env.KAYEN_VERIFY_TOKEN) && token === env.KAYEN_VERIFY_TOKEN,
  challengePresent: challenge !== null
}), {
  status: 200,
  headers: { "Content-Type": "application/json" }
});
    }

    if (path === "/webhook" && method === "POST") {
      if (!env.DB) return json({ error: "D1 database is not connected." }, 500);

      let payload;
      try {
        payload = await request.json();
      } catch {
        return json({ error: "Invalid JSON body." }, 400);
      }

      try {
        const entries = payload.entry || [];

        for (const entry of entries) {
          for (const change of entry.changes || []) {
            const value = change.value || [];

            for (const contact of value.contacts || []) {
              const phone = contact.wa_id;
              const name = contact.profile?.name || null;
              if (phone) {
                await env.DB.prepare(
                  `INSERT INTO contacts (phone, name)
                   VALUES (?, ?)
                   ON CONFLICT(phone) DO UPDATE SET
                   name = COALESCE(excluded.name, contacts.name)`
                ).bind(phone, name).run();
              }
            }

            for (const message of value.messages || []) {
              const phone = message.from;
              if (!phone) continue;

              const type = message.type || "unknown";
              const messageText =
                type === "text"
                  ? message.text?.body || ""
                  : "[" + type + "]";

              await env.DB.prepare(
                `INSERT OR IGNORE INTO contacts (phone)
                 VALUES (?)`
              ).bind(phone).run();

              await env.DB.prepare(
                `INSERT OR IGNORE INTO messages
                 (whatsapp_message_id, contact_phone, direction,
                  message_type, message_text, status)
                 VALUES (?, ?, 'inbound', ?, ?, 'received')`
              ).bind(
                message.id || null,
                phone,
                type,
                messageText
              ).run();
            }

            for (const status of value.statuses || []) {
              if (status.id && status.status) {
                await env.DB.prepare(
                  `UPDATE messages SET status = ?
                   WHERE whatsapp_message_id = ?`
                ).bind(status.status, status.id).run();
              }
            }
          }
        }
      } catch (error) {
        console.error("Webhook database error:", error);
        return json({ error: "Unable to save webhook event." }, 500);
      }

      return new Response("EVENT_RECEIVED", { status: 200 });
    }

    if (path === "/api/login" && method === "POST") {
      if (!env.APP_PASSWORD) {
        return json({ error: "APP_PASSWORD is not configured." }, 500);
      }

      let body;
      try {
        body = await request.json();
      } catch {
        return json({ error: "Invalid JSON body." }, 400);
      }

      if (body.password !== env.APP_PASSWORD) {
        return json({ error: "Mot de passe incorrect." }, 401);
      }

      const expiry = Date.now() + 7 * 24 * 60 * 60 * 1000;
      const signature = await signSession(expiry, env.APP_PASSWORD);
      const cookie = `kayen_session=${expiry}.${signature}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=604800`;

      return json(
        { success: true },
        200,
        { "Set-Cookie": cookie }
      );
    }

    if (path === "/api/logout" && method === "POST") {
      return json(
        { success: true },
        200,
        { "Set-Cookie": "kayen_session=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0" }
      );
    }

    if (path.startsWith("/api/")) {
      if (!(await isAuthenticated(request, env))) {
        return json({ error: "Accès non autorisé. Connecte-toi." }, 401);
      }

      if (!env.DB) {
        return json({ error: "D1 database is not connected." }, 500);
      }

      if (path === "/api/me" && method === "GET") {
        return json({ authenticated: true });
      }

      if (path === "/api/contacts" && method === "GET") {
        const result = await env.DB.prepare(
          `SELECT c.phone, c.name,
            (SELECT m.message_text FROM messages m
             WHERE m.contact_phone = c.phone
             ORDER BY m.id DESC LIMIT 1) AS last_message
           FROM contacts c
           ORDER BY c.created_at DESC`
        ).all();

        return json({ contacts: result.results || [] });
      }

      if (path === "/api/messages" && method === "GET") {
        const phone = url.searchParams.get("phone");
        if (!phone) return json({ error: "Phone is required." }, 400);

        const result = await env.DB.prepare(
          `SELECT id, whatsapp_message_id, contact_phone, direction,
            message_type, message_text, status, created_at
           FROM messages
           WHERE contact_phone = ?
           ORDER BY id ASC
           LIMIT 500`
        ).bind(phone).all();

        return json({ messages: result.results || [] });
      }

      if (path === "/api/send" && method === "POST") {
        if (!env.WHATSAPP_TOKEN || !env.PHONE_NUMBER_ID) {
          return json({ error: "WhatsApp credentials are not configured." }, 500);
        }

        let body;
        try {
          body = await request.json();
        } catch {
          return json({ error: "Invalid JSON body." }, 400);
        }

        const to = typeof body.to === "string" ? body.to.replace(/\D/g, "") : "";
        const message = typeof body.message === "string" ? body.message.trim() : "";

        if (!to || !message) {
          return json({ error: "Destinataire et message obligatoires." }, 400);
        }

        try {
          const response = await fetch(
            `https://graph.facebook.com/${GRAPH_API_VERSION}/${env.PHONE_NUMBER_ID}/messages`,
            {
              method: "POST",
              headers: {
                Authorization: `Bearer ${env.WHATSAPP_TOKEN}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                messaging_product: "whatsapp",
                recipient_type: "individual",
                to,
                type: "text",
                text: { body: message },
              }),
            }
          );

          const responseData = await response.json();

          if (!response.ok) {
            console.error("WhatsApp API error:", responseData);
            return json(
              { error: responseData.error?.message || "Échec de l'envoi WhatsApp." },
              response.status
            );
          }

          const messageId = responseData.messages?.[0]?.id || null;

          await env.DB.prepare(
            `INSERT OR IGNORE INTO contacts (phone) VALUES (?)`
          ).bind(to).run();

          await env.DB.prepare(
            `INSERT INTO messages
             (whatsapp_message_id, contact_phone, direction,
              message_type, message_text, status)
             VALUES (?, ?, 'outbound', 'text', ?, 'sent')`
          ).bind(messageId, to, message).run();

          return json({ success: true, message_id: messageId });
        } catch (error) {
          console.error("WhatsApp send error:", error);
          return json({ error: "Impossible de contacter WhatsApp." }, 502);
        }
      }

      return json({ error: "API route not found." }, 404);
    }

    return json({ error: "Not found." }, 404);
  },
};
