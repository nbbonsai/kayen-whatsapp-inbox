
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
:root{--ink:#25231f;--muted:#827d75;--line:#ece8e1;--paper:#fff;--canvas:#f5f3ef;--brown:#8d6c50;--brown-dark:#6f523b;--sand:#eee7de;--green:#dcebdc;--shadow:0 8px 30px rgba(50,40,28,.06)}
*{box-sizing:border-box}body{margin:0;font-family:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",Arial,sans-serif;background:var(--canvas);color:var(--ink)}button,input{font:inherit}button{cursor:pointer;transition:.18s ease}button:disabled{opacity:.5;cursor:not-allowed}
#login{max-width:410px;margin:12vh auto;background:white;padding:34px;border:1px solid var(--line);border-radius:20px;box-shadow:var(--shadow)}h1{margin:0 0 8px;color:var(--brown-dark);letter-spacing:.08em;font-size:27px}.muted{color:var(--muted);font-size:14px}#login input{width:100%;padding:14px;border:1px solid var(--line);border-radius:10px;margin:18px 0 12px;outline-color:var(--brown)}.primary{background:var(--brown);color:white;border:0;border-radius:10px;padding:12px 18px;font-weight:650}.primary:hover{background:var(--brown-dark)}#login button{width:100%}#error{color:#b64035;margin-top:12px;font-size:14px}
#app{display:none;height:100vh;max-height:100vh;padding:16px;gap:14px;grid-template-rows:64px 1fr}header{background:var(--paper);border:1px solid var(--line);border-radius:16px;display:flex;align-items:center;justify-content:space-between;padding:0 22px;box-shadow:var(--shadow)}header h2{margin:0;font-size:19px;letter-spacing:.11em;color:var(--brown-dark)}.brand-sub{font-size:11px;color:var(--muted);letter-spacing:.12em;text-transform:uppercase;margin-top:3px}header button{background:white;color:var(--brown-dark);border:1px solid var(--line);padding:9px 13px;border-radius:9px}
.layout{min-height:0;display:grid;grid-template-columns:310px minmax(320px,1fr) 245px;gap:14px}.sidebar,.chat,.profile{background:var(--paper);border:1px solid var(--line);border-radius:16px;overflow:hidden;box-shadow:var(--shadow)}.sidebar{display:flex;flex-direction:column}.side-head{padding:19px 17px 14px;border-bottom:1px solid var(--line)}.side-head-top{display:flex;align-items:center;justify-content:space-between;margin-bottom:13px}.side-title{font-size:12px;font-weight:750;letter-spacing:.12em;color:var(--muted)}.count{font-size:11px;background:var(--sand);color:var(--brown-dark);padding:4px 8px;border-radius:20px}.search-wrap{position:relative}.search-wrap input{width:100%;padding:11px 12px 11px 34px;border:1px solid var(--line);background:#faf9f7;border-radius:10px;outline-color:var(--brown);font-size:13px}.search-wrap:before{content:'⌕';position:absolute;left:12px;top:5px;color:var(--muted);font-size:22px}.filter-row{display:flex;gap:6px;padding:10px 12px;border-bottom:1px solid var(--line)}.filter-chip{border:1px solid var(--line);background:white;color:var(--muted);padding:6px 9px;border-radius:20px;font-size:11px}.filter-chip.active{background:var(--sand);color:var(--brown-dark);border-color:#e4d7c8}.contact-list{overflow:auto;flex:1}.contact{padding:14px 15px;border-bottom:1px solid #f1eee9;cursor:pointer;display:flex;gap:11px;align-items:center}.contact:hover,.contact.active{background:#f8f5f1}.avatar{width:38px;height:38px;border-radius:50%;background:var(--sand);color:var(--brown-dark);display:grid;place-items:center;font-weight:750;font-size:13px;flex:none}.contact-copy{min-width:0;flex:1}.contact strong{display:block;margin-bottom:5px;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.contact small{display:block;color:var(--muted);font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.chat{display:flex;flex-direction:column;min-width:0}.chat-title{padding:15px 20px;background:#fff;border-bottom:1px solid var(--line);font-weight:700;min-height:69px;display:flex;align-items:center;gap:11px}.chat-title .title-meta{font-size:11px;color:var(--muted);font-weight:400;margin-top:3px}#messages{flex:1;overflow:auto;padding:22px;background:#f7f6f3}.bubble{max-width:72%;padding:12px 14px;border-radius:14px;margin:9px 0;white-space:pre-wrap;overflow-wrap:anywhere;box-shadow:0 2px 8px #00008;font-size:13px;line-height:1.5}.inbound{background:white;margin-right:auto;border:1px solid #f0ede8;border-bottom-left-radius:4px}.outbound{background:var(--green);margin-left:auto;border-bottom-right-radius:4px}.bubble small{display:block;color:#758174;font-size:10px;margin-top:7px}.composer{display:flex;gap:10px;padding:14px;background:white;border-top:1px solid var(--line);align-items:center}.attach-btn{width:42px;height:42px;flex:none;border:1px solid var(--line);border-radius:50%;background:#faf9f7;color:var(--brown-dark);font-size:22px}.attach-btn:hover{background:var(--sand)}#fileInput{display:none}#fileName{font-size:11px;color:var(--muted);padding:0 14px;background:white}.composer input{flex:1;min-width:0;border:1px solid var(--line);border-radius:24px;padding:12px 16px;outline-color:var(--brown);background:#faf9f7;font-size:13px}.composer button{border-radius:24px;padding:0 20px}#notice{padding:7px 16px;color:var(--muted);font-size:11px;background:white}.profile{padding:19px 15px}.profile h3{font-size:11px;letter-spacing:.12em;color:var(--muted);margin:0 0 18px}.profile-card{text-align:center;padding:10px 0 18px;border-bottom:1px solid var(--line)}.profile-avatar{width:58px;height:58px;border-radius:50%;margin:0 auto 10px;background:var(--sand);display:grid;place-items:center;color:var(--brown-dark);font-size:19px;font-weight:750}.profile-card strong{display:block;font-size:13px}.profile-card small{display:block;color:var(--muted);font-size:11px;margin-top:5px}.profile-section{padding:16px 0;border-bottom:1px solid var(--line)}.profile-label{font-size:10px;letter-spacing:.1em;color:var(--muted);text-transform:uppercase;margin-bottom:7px}.profile-value{font-size:12px;overflow-wrap:anywhere}.empty{padding:25px;color:var(--muted);text-align:center;font-size:13px}
@media(max-width:1050px){.layout{grid-template-columns:270px minmax(300px,1fr)}.profile{display:none}}@media(max-width:700px){#app{padding:7px;gap:7px}.layout{grid-template-columns:105px minmax(0,1fr);gap:7px}.side-head{padding:12px 8px}.side-title{font-size:10px}.search-wrap input{padding:8px 5px 8px 25px;font-size:10px}.search-wrap:before{left:8px}.filter-row{display:none}.contact{padding:10px 6px;gap:5px}.avatar{width:29px;height:29px;font-size:10px}.contact strong{font-size:10px}.contact small{font-size:9px}.chat-title{padding:12px;font-size:13px}.bubble{max-width:90%}.composer{padding:9px;gap:6px}.composer button{padding:0 12px}}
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
<div><h2>KAYEN</h2><div class="brand-sub">Customer conversations</div></div>
<button id="logout">Déconnexion</button>
</header>
<div class="layout">
<aside class="sidebar">
<div class="side-head"><div class="side-head-top"><div class="side-title">MESSAGERIE</div><span class="count" id="contactCount">0</span></div><div class="search-wrap"><input id="contactSearch" placeholder="Rechercher un client..."></div></div>
<div class="filter-row"><button class="filter-chip active" type="button">Toutes</button><button class="filter-chip" type="button">Non lues</button></div>
<div id="contacts" class="contact-list"><div class="empty">Chargement...</div></div>
</aside>
<main class="chat">
<div class="chat-title" id="chatTitle">Sélectionne une conversation</div>
<div id="messages"><div class="empty">Tes messages apparaîtront ici.</div></div>
<div id="notice">Messagerie connectée à WhatsApp Cloud API</div>
<div id="fileName"></div>
<form class="composer" id="sendForm">
<button class="attach-btn" id="attachButton" type="button" title="Joindre une photo ou un document" disabled>＋</button>
<input id="fileInput" type="file" accept="image/*,video/mp4,application/pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv">
<input id="messageInput" placeholder="Écrire un message ou ajouter une légende..." autocomplete="off" disabled>
<button class="primary" id="sendButton" disabled>Envoyer</button>
</form>
</main>
<aside class="profile"><h3>FICHE CLIENT</h3><div class="profile-card"><div class="profile-avatar" id="profileAvatar">K</div><strong id="profileName">Aucun client</strong><small id="profilePhone">Sélectionne une conversation</small></div><div class="profile-section"><div class="profile-label">Statut</div><div class="profile-value">Client WhatsApp</div></div><div class="profile-section"><div class="profile-label">Canal</div><div class="profile-value">WhatsApp Business</div></div><div class="profile-section"><div class="profile-label">Espace KAYEN</div><div class="profile-value">Historique des échanges</div></div></aside>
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
 const headers = { ...(options.headers || {}) };
 if (!(options.body instanceof FormData)) headers["Content-Type"] = "application/json";
 const response = await fetch(url, { ...options, headers });
 const data = await response.json().catch(() => ({}));
 if (!response.ok) throw new Error(data.error || "Une erreur est survenue.");
 return data;
}

function showApp() {
 $("login").style.display = "none";
 $("app").style.display = "grid";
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

$("contactSearch")?.addEventListener("input", () => loadContacts());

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
  $("contactCount").textContent = String(contacts.length);
  const search = ($("contactSearch")?.value || "").toLowerCase();
  const visibleContacts = contacts.filter(c => String(c.name || "").toLowerCase().includes(search) || String(c.phone || "").includes(search));
  $("contacts").innerHTML = visibleContacts.length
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
 $("chatTitle").innerHTML = \`<div class="avatar">\${escapeHtml(phone.slice(-1))}</div><div><div>\${escapeHtml(phone)}</div><div class="title-meta">Conversation WhatsApp</div></div>\`;
 $("profileName").textContent = phone;
 $("profilePhone").textContent = "+" + phone;
 $("profileAvatar").textContent = phone.slice(-1);
 $("messageInput").disabled = false;
 $("sendButton").disabled = false;
 $("attachButton").disabled = false;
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

$("attachButton").addEventListener("click", () => $("fileInput").click());
$("fileInput").addEventListener("change", () => {
 const file = $("fileInput").files?.[0];
 $("fileName").textContent = file ? "Fichier prêt : " + file.name : "";
});

$("sendForm").addEventListener("submit", async (event) => {
 event.preventDefault();
 if (!selectedPhone) return;
 const message = $("messageInput").value.trim();
 const file = $("fileInput").files?.[0];
 if (!message && !file) return;
 $("sendButton").disabled = true;
 $("attachButton").disabled = true;
 try {
  if (file) {
   const form = new FormData();
   form.append("to", selectedPhone);
   form.append("caption", message);
   form.append("file", file);
   await api("/api/send-media", {method:"POST", body:form});
   $("fileInput").value = "";
   $("fileName").textContent = "";
  } else {
   await api("/api/send", {
    method:"POST",
    body:JSON.stringify({to:selectedPhone,message})
   });
  }
  $("messageInput").value = "";
  await loadMessages(selectedPhone);
  await loadContacts();
  $("notice").textContent = file ? "Fichier envoyé sur WhatsApp." : "Message envoyé.";
 } catch (error) {
  $("notice").textContent = error.message;
 } finally {
  $("sendButton").disabled = false;
  $("attachButton").disabled = !selectedPhone;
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
    return new Response(challenge, {
      status: 200,
      headers: {
        "Content-Type": "text/plain",
        "Cache-Control": "no-store"
      }
    });
  }

  return new Response("Forbidden", { status: 403 });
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

      if (path === "/api/send-media" && method === "POST") {
        if (!env.WHATSAPP_TOKEN || !env.PHONE_NUMBER_ID) {
          return json({ error: "WhatsApp credentials are not configured." }, 500);
        }
        let form;
        try { form = await request.formData(); }
        catch { return json({ error: "Formulaire de fichier invalide." }, 400); }
        const to = String(form.get("to") || "").replace(/\D/g, "");
        const caption = String(form.get("caption") || "").trim();
        const file = form.get("file");
        if (!to || !file || typeof file.arrayBuffer !== "function") {
          return json({ error: "Destinataire et fichier obligatoires." }, 400);
        }
        if (file.size > 16 * 1024 * 1024) {
          return json({ error: "Fichier trop volumineux (maximum 16 Mo pour cet envoi)." }, 413);
        }
        const mime = file.type || "application/octet-stream";
        const kind = mime.startsWith("image/") ? "image" : mime.startsWith("video/") ? "video" : mime.startsWith("audio/") ? "audio" : "document";
        const allowed = kind === "image" ? ["image/jpeg","image/png"] : kind === "video" ? ["video/mp4"] : kind === "audio" ? ["audio/aac","audio/mp4","audio/mpeg","audio/amr","audio/ogg"] : ["application/pdf","text/plain","text/csv","application/msword","application/vnd.openxmlformats-officedocument.wordprocessingml.document","application/vnd.ms-excel","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","application/vnd.ms-powerpoint","application/vnd.openxmlformats-officedocument.presentationml.presentation"];
        if (!allowed.includes(mime)) {
          return json({ error: "Format non pris en charge. Utilise JPG, PNG, MP4, PDF ou un document Office courant." }, 415);
        }
        try {
          const upload = new FormData();
          upload.append("messaging_product", "whatsapp");
          upload.append("file", file, file.name || "piece-jointe");
          const uploadResponse = await fetch(`https://graph.facebook.com/${GRAPH_API_VERSION}/${env.PHONE_NUMBER_ID}/media`, {
            method: "POST",
            headers: { Authorization: `Bearer ${env.WHATSAPP_TOKEN}` },
            body: upload
          });
          const uploadData = await uploadResponse.json();
          if (!uploadResponse.ok || !uploadData.id) {
            console.error("WhatsApp media upload error:", uploadData);
            return json({ error: uploadData.error?.message || "Impossible de téléverser le fichier vers WhatsApp." }, uploadResponse.status || 502);
          }
          const mediaContent = { id: uploadData.id };
          if (kind === "image" || kind === "video" || kind === "document") {
            if (caption) mediaContent.caption = caption;
            if (kind === "document") mediaContent.filename = file.name || "document";
          }
          const sendResponse = await fetch(`https://graph.facebook.com/${GRAPH_API_VERSION}/${env.PHONE_NUMBER_ID}/messages`, {
            method: "POST",
            headers: { Authorization: `Bearer ${env.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
            body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to, type: kind, [kind]: mediaContent })
          });
          const sendData = await sendResponse.json();
          if (!sendResponse.ok) {
            console.error("WhatsApp media send error:", sendData);
            return json({ error: sendData.error?.message || "Échec de l'envoi du fichier WhatsApp." }, sendResponse.status);
          }
          const messageId = sendData.messages?.[0]?.id || null;
          const label = caption ? `${file.name || kind} — ${caption}` : (file.name || `[${kind}]`);
          await env.DB.prepare(`INSERT OR IGNORE INTO contacts (phone) VALUES (?)`).bind(to).run();
          await env.DB.prepare(`INSERT INTO messages (whatsapp_message_id, contact_phone, direction, message_type, message_text, status) VALUES (?, ?, 'outbound', ?, ?, 'sent')`).bind(messageId, to, kind, label).run();
          return json({ success: true, message_id: messageId, media_type: kind });
        } catch (error) {
          console.error("WhatsApp media error:", error);
          return json({ error: "Impossible d'envoyer le fichier. Réessaie avec un JPG, PNG ou PDF." }, 502);
        }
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
