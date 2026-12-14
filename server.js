const GRAPH_API_VERSION = "v27.0";

const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers }
});
const html = (content) => new Response(content, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
function cookieValue(request, name) {
  const cookies = request.headers.get("Cookie") || "";
  const match = cookies.match(new RegExp("(?:^|;\\s*)" + name + "=([^;]+)"));
  return match ? match[1] : null;
}
async function signSession(expiry, secret) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(String(expiry)));
  let binary = ""; for (const byte of new Uint8Array(signature)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function isAuthenticated(request, env) {
  if (!env.APP_PASSWORD) return false;
  const token = cookieValue(request, "kayen_session"); if (!token) return false;
  const parts = token.split("."); if (parts.length !== 2) return false;
  const expiry = Number(parts[0]); if (!Number.isFinite(expiry) || expiry < Date.now()) return false;
  return parts[1] === await signSession(expiry, env.APP_PASSWORD);
}
async function ensureExtras(db) {
  const statements = [
    `CREATE TABLE IF NOT EXISTS contact_details (phone TEXT PRIMARY KEY, email TEXT, company TEXT, address TEXT, status TEXT DEFAULT 'Nouveau', source TEXT DEFAULT 'WhatsApp', favorite INTEGER DEFAULT 0, updated_at TEXT DEFAULT CURRENT_TIMESTAMP)`,
    `CREATE TABLE IF NOT EXISTS contact_notes (id INTEGER PRIMARY KEY AUTOINCREMENT, contact_phone TEXT NOT NULL, note TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP)`,
    `CREATE TABLE IF NOT EXISTS labels (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, color TEXT DEFAULT '#8d6c50')`,
    `CREATE TABLE IF NOT EXISTS contact_labels (contact_phone TEXT NOT NULL, label_id INTEGER NOT NULL, PRIMARY KEY(contact_phone,label_id))`,
    `CREATE TABLE IF NOT EXISTS quick_replies (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP)`,
    `CREATE TABLE IF NOT EXISTS inbox_settings (setting_key TEXT PRIMARY KEY, setting_value TEXT NOT NULL)`
  ];
  for (const sql of statements) await db.prepare(sql).run();
  try { await db.prepare(`ALTER TABLE messages ADD COLUMN media_id TEXT`).run(); } catch (_) { /* colonne déjà présente */ }
  try { await db.prepare(`ALTER TABLE messages ADD COLUMN context_message_id TEXT`).run(); } catch (_) { /* colonne déjà présente */ }
}

const PAGE = `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>KAYEN Inbox · Business</title>
<style>
:root{--bg:#f4f2ee;--panel:#fff;--ink:#292722;--muted:#888278;--line:#eae5dd;--brown:#8b6b50;--dark:#674a34;--sand:#f1e9df;--green:#e3f0e3;--red:#b85d51;--shadow:0 8px 28px #44331b0b}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:14px Inter,system-ui,-apple-system,Segoe UI,sans-serif}button,input,textarea,select{font:inherit}button{cursor:pointer}button:disabled{opacity:.5;cursor:not-allowed}.hidden{display:none!important}.muted{color:var(--muted)}.primary{background:var(--brown);color:#fff;border:0;border-radius:10px;padding:10px 15px;font-weight:650}.primary:hover{background:var(--dark)}.secondary{background:#fff;border:1px solid var(--line);border-radius:10px;padding:9px 12px;color:var(--dark)}.danger{color:var(--red);border-color:#efd8d4}.field{width:100%;border:1px solid var(--line);border-radius:10px;padding:11px 12px;background:#fff;outline-color:var(--brown)}textarea.field{min-height:92px;resize:vertical}.small{font-size:12px}.pill{display:inline-flex;align-items:center;padding:4px 8px;border-radius:20px;background:var(--sand);color:var(--dark);font-size:11px}.card{background:var(--panel);border:1px solid var(--line);border-radius:16px;box-shadow:var(--shadow)}
#login{width:min(420px,calc(100% - 32px));margin:12vh auto;padding:32px}#login h1{margin:0;color:var(--dark);letter-spacing:.12em;font-size:27px}#login input{margin:20px 0 12px}#login button{width:100%}#error{color:var(--red);margin-top:12px}
#app{display:none;min-height:100vh;padding:16px;grid-template-columns:230px minmax(0,1fr);gap:15px}.rail{padding:18px 12px;display:flex;flex-direction:column;gap:8px;min-height:calc(100vh - 32px)}.brand{padding:5px 10px 22px}.brand b{font-size:20px;letter-spacing:.16em;color:var(--dark)}.brand span{display:block;color:var(--muted);font-size:10px;letter-spacing:.14em;margin-top:4px}.nav{display:flex;align-items:center;gap:12px;padding:12px;border-radius:10px;border:0;background:transparent;color:#6d675e;text-align:left}.nav.active,.nav:hover{background:var(--sand);color:var(--dark);font-weight:700}.nav .ico{width:20px;text-align:center;font-size:17px}.rail-bottom{margin-top:auto}.main{min-width:0;display:flex;flex-direction:column;gap:14px}.topbar{padding:14px 20px;display:flex;align-items:center;justify-content:space-between;gap:15px}.topbar h1{font-size:18px;margin:0}.topbar p{margin:4px 0 0;color:var(--muted);font-size:12px}.top-actions{display:flex;gap:8px;align-items:center}.view{display:none;min-height:0}.view.active{display:block}.stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-bottom:14px}.stat{padding:17px}.stat small{color:var(--muted)}.stat strong{display:block;font-size:26px;margin-top:9px;color:var(--dark)}.stat .symbol{float:right;background:var(--sand);padding:8px;border-radius:10px}.dashboard-grid{display:grid;grid-template-columns:1.2fr .8fr;gap:14px}.panel{padding:18px}.panel h3{font-size:14px;margin:0 0 14px}.barrow{display:grid;grid-template-columns:100px 1fr 35px;align-items:center;gap:10px;margin:13px 0;font-size:12px}.bar{height:8px;background:#f0ece6;border-radius:10px;overflow:hidden}.bar i{display:block;height:100%;background:var(--brown);border-radius:10px}
.inbox-grid{display:grid;grid-template-columns:280px minmax(300px,1fr) 260px;gap:12px;height:calc(100vh - 125px);min-height:500px}.inbox-list,.conversation,.client-panel{overflow:hidden;display:flex;flex-direction:column}.section-head{padding:16px;border-bottom:1px solid var(--line)}.section-head h3{margin:0 0 12px;font-size:13px}.contact-list{overflow:auto;flex:1}.contact{display:flex;gap:10px;align-items:center;padding:13px;border-bottom:1px solid #f3f0eb;cursor:pointer}.contact:hover,.contact.active{background:#f8f5f1}.avatar{width:38px;height:38px;flex:none;border-radius:50%;display:grid;place-items:center;background:var(--sand);color:var(--dark);font-weight:750}.contact-copy{min-width:0;flex:1}.contact-copy b,.contact-copy small{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.contact-copy b{font-size:12px}.contact-copy small{font-size:11px;color:var(--muted);margin-top:4px}.conversation-head{padding:13px 17px;border-bottom:1px solid var(--line);display:flex;align-items:center;gap:10px}.conversation-head b{display:block}.conversation-head small{color:var(--muted)}#messages{padding:18px;overflow:auto;flex:1;background:#f8f7f4}.bubble{max-width:78%;padding:11px 13px;border-radius:14px;margin:8px 0;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.45;font-size:13px}.bubble.in{background:#fff;border:1px solid var(--line);margin-right:auto;border-bottom-left-radius:4px}.bubble.out{background:var(--green);margin-left:auto;border-bottom-right-radius:4px}.bubble small{display:block;color:#7b8277;font-size:10px;margin-top:6px}.composer{padding:12px;display:flex;gap:8px;align-items:center;border-top:1px solid var(--line)}.reply-preview{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:9px 14px;background:#f4eee7;border-top:1px solid var(--line);border-left:3px solid var(--brown)}.reply-preview[hidden]{display:none}.reply-preview b,.reply-preview small{display:block}.reply-preview b{font-size:11px;color:var(--dark)}.reply-preview small{font-size:12px;color:var(--muted);max-width:65ch;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-top:3px}.bubble-actions{display:flex;justify-content:flex-end;gap:6px;margin-top:6px}.bubble-actions button{font-size:10px;padding:4px 8px;border:1px solid #d8d0c6;background:#fff;border-radius:7px;color:#674a34}.bubble-actions button:hover{background:#f2e9df}.attachment-preview{display:none;padding:10px 12px;border-top:1px solid var(--line);background:#fbfaf8;gap:10px;flex-wrap:wrap;align-items:center}.attachment-preview.visible{display:flex}.preview-item{display:flex;align-items:center;gap:8px;border:1px solid var(--line);background:#fff;border-radius:10px;padding:7px;max-width:100%}.preview-item img,.preview-item video{width:54px;height:54px;object-fit:cover;border-radius:7px}.preview-item .file-icon{width:42px;height:42px;display:grid;place-items:center;background:var(--sand);border-radius:8px;font-size:20px}.preview-item small{display:block;max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--muted)}.preview-actions{margin-left:auto;display:flex;gap:7px;align-items:center}.preview-hint{font-size:11px;color:var(--muted);width:100%}.composer input[type=text],.composer textarea{flex:1;min-width:0;border:1px solid var(--line);border-radius:18px;padding:11px 14px;outline-color:var(--brown)}.composer textarea{min-height:54px;max-height:150px;resize:vertical;line-height:1.45;overflow-y:auto}.iconbtn{border:1px solid var(--line);background:#fff;border-radius:10px;padding:9px 11px;color:var(--dark)}#fileInput{display:none}.client-panel{padding:16px;overflow:auto}.client-top{text-align:center;padding:8px 0 17px;border-bottom:1px solid var(--line)}.client-top .avatar{width:58px;height:58px;margin:0 auto 9px;font-size:18px}.client-top b{display:block}.client-block{padding:15px 0;border-bottom:1px solid var(--line)}.client-block h4{margin:0 0 10px;font-size:11px;color:var(--muted);letter-spacing:.1em}.client-block label{font-size:11px;color:var(--muted);display:block;margin:9px 0 5px}.client-block input,.client-block select{width:100%;padding:9px;border:1px solid var(--line);border-radius:8px}.note-item{background:#faf8f5;padding:9px;border-radius:9px;margin:7px 0;font-size:12px}.note-item small{display:block;color:var(--muted);margin-top:5px}.tag{display:inline-block;background:var(--sand);color:var(--dark);padding:4px 8px;border-radius:15px;margin:3px;font-size:10px}
.toolbar{display:flex;gap:9px;flex-wrap:wrap;align-items:center;margin-bottom:13px}.toolbar .field{max-width:330px}.table-wrap{overflow:auto}.data-table{width:100%;border-collapse:collapse}.data-table th,.data-table td{text-align:left;padding:12px;border-bottom:1px solid var(--line);font-size:12px}.data-table th{color:var(--muted);font-weight:650;background:#fbfaf8}.actions{display:flex;gap:6px}.quick-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.quick-card{padding:15px}.quick-card p{white-space:pre-wrap;color:#6f6a61;font-size:12px;line-height:1.5}.settings-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}.empty{padding:25px;text-align:center;color:var(--muted);font-size:13px}.notice{font-size:12px;color:var(--muted);padding:5px 2px;min-height:22px}.modal-backdrop{position:fixed;inset:0;background:#17130f66;display:none;align-items:center;justify-content:center;padding:16px;z-index:10}.modal-backdrop.open{display:flex}.modal{width:min(500px,100%);padding:20px}.modal h3{margin:0 0 15px}.modal .field{margin:6px 0 12px}.modal-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:12px}
@media(max-width:1180px){#app{grid-template-columns:190px 1fr}.inbox-grid{grid-template-columns:240px minmax(300px,1fr)}.client-panel{display:none}}@media(max-width:800px){#app{display:none!important;padding:8px;grid-template-columns:1fr}.rail{min-height:0;display:flex;flex-direction:row;overflow:auto;padding:8px}.brand{display:none}.nav{white-space:nowrap;padding:9px}.rail-bottom{margin:0}.stats{grid-template-columns:repeat(2,1fr)}.dashboard-grid,.settings-grid{grid-template-columns:1fr}.inbox-grid{height:auto;min-height:calc(100vh - 160px);grid-template-columns:110px minmax(0,1fr)}.contact{padding:9px 5px}.avatar{width:30px;height:30px}.contact-copy b{font-size:10px}.contact-copy small{font-size:9px}.section-head{padding:9px}.section-head h3{font-size:11px}.bubble{max-width:92%}.quick-grid{grid-template-columns:1fr}}

/* KAYEN premium interface refresh */
:root{--bg:#f3f4f6;--panel:#ffffff;--ink:#20242b;--muted:#77808d;--line:#e6e9ee;--brown:#72543e;--dark:#493625;--sand:#f3ece5;--green:#e4f4e8;--shadow:0 12px 34px rgba(24,32,42,.07)}
body{background:linear-gradient(135deg,#f5f6f8 0%,#eef0f3 100%);font-family:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--ink)}
#app{max-width:1900px;margin:0 auto;padding:20px;grid-template-columns:248px minmax(0,1fr);gap:18px}
.card{border:1px solid rgba(224,228,234,.9);border-radius:18px;box-shadow:var(--shadow)}
.rail{background:#24272d;color:#f7f7f8;border:0;border-radius:20px;padding:20px 14px;min-height:calc(100vh - 40px)}
.brand{padding:8px 12px 28px}.brand b{color:#fff;font-size:24px;letter-spacing:.2em}.brand span{color:#b8bbc2}
.nav{color:#c9cbd1;padding:13px 14px;border-radius:12px;font-size:13px;transition:.18s}.nav.active,.nav:hover{background:#3b3f47;color:#fff}.nav .ico{font-size:18px}
.topbar{padding:18px 22px;border-radius:16px}.topbar h1{font-size:21px;letter-spacing:-.02em}.topbar p{font-size:13px}.top-actions{gap:12px}
.stats{gap:16px}.stat{padding:22px;border-radius:16px}.stat strong{font-size:30px;color:#72543e}.stat .symbol{border-radius:12px;padding:10px}
.dashboard-grid{gap:16px}.panel{padding:22px}.panel h3{font-size:15px}
.inbox-grid{grid-template-columns:300px minmax(360px,1fr) 280px;gap:14px;height:calc(100vh - 145px)}
.inbox-list,.conversation,.client-panel{border-radius:16px}.section-head{padding:18px}.section-head h3{font-size:12px;letter-spacing:.08em}.contact{padding:14px 15px;transition:background .15s}.contact:hover,.contact.active{background:#f2eee9}.avatar{width:42px;height:42px;background:#e9ded3;color:#654b37;font-size:14px}
.conversation-head{padding:16px 20px}.conversation-head b{font-size:14px}#messages{background-color:#f4f5f7;background-image:radial-gradient(#dfe3e8 0.65px,transparent .65px);background-size:18px 18px;padding:22px}.bubble{font-size:14px;line-height:1.5;padding:12px 15px;border-radius:16px;box-shadow:0 2px 5px rgba(20,25,30,.04)}.bubble.in{background:#fff}.bubble.out{background:#e7f4e9}
.composer{padding:14px 16px;gap:9px;background:#fff}.composer input[type=text],.composer textarea{padding:14px 17px;border-radius:18px;background:#f7f8fa;font-size:14px}.composer textarea{min-height:58px;max-height:160px}.iconbtn{border-radius:50%;width:42px;height:42px;padding:0;font-size:18px}.primary{border-radius:11px;padding:11px 17px}.secondary{border-radius:10px}.client-panel{padding:18px}.client-top{padding:12px 0 20px}.client-top .avatar{width:68px;height:68px;font-size:22px}.client-block{padding:18px 0}.field,.client-block input,.client-block select{border-radius:10px}.toolbar{gap:12px}.data-table th{background:#f7f8fa}
#login{border-radius:22px;padding:38px;box-shadow:0 20px 60px rgba(25,30,40,.12)}#login h1{letter-spacing:.2em;font-size:30px}
.profile-mini{display:flex;align-items:center;gap:9px}.profile-mini img{width:36px;height:36px;border-radius:50%;object-fit:cover;border:2px solid #eee}.profile-mini .avatar{width:36px;height:36px}.profile-preview-wrap{display:flex;align-items:center;gap:16px;margin:18px 0 22px}.profile-preview{width:104px!important;height:104px!important;min-width:104px;font-size:30px;overflow:hidden;border:3px solid #fff;box-shadow:0 4px 18px rgba(30,35,40,.14)}.profile-preview img{display:block;width:100%;height:100%;object-fit:cover;border-radius:50%}
.emoji-panel{position:absolute;bottom:72px;left:12px;z-index:30;width:min(330px,80vw);padding:12px;background:#fff;border:1px solid var(--line);border-radius:14px;box-shadow:0 12px 35px #0002;display:none;grid-template-columns:repeat(8,1fr);gap:4px}.emoji-panel.open{display:grid}.emoji-panel button{border:0;background:transparent;border-radius:7px;padding:6px;font-size:21px}.emoji-panel button:hover{background:#f0ece7}.composer-wrap{position:relative}
/* Ergonomie messagerie : zone de saisie confortable et menus refermables */
.inbox-grid{grid-template-columns:minmax(250px,290px) minmax(460px,1fr) minmax(250px,275px);height:calc(100vh - 132px);min-height:560px}
.conversation{min-width:0;position:relative}.composer-wrap{flex:none;background:#fff}.composer{align-items:flex-end;padding:14px 16px 16px;gap:10px}.composer textarea{width:100%;min-width:0;flex:1;font-family:inherit}.emoji-panel{bottom:calc(100% + 8px);left:14px;width:min(360px,calc(100% - 28px));max-height:min(340px,55vh);overflow-y:auto;overscroll-behavior:contain;grid-template-columns:repeat(8,minmax(0,1fr));box-shadow:0 16px 42px rgba(0,0,0,.18)}
@media(max-width:1450px){.inbox-grid{grid-template-columns:minmax(220px,260px) minmax(380px,1fr) 250px}}
@media(max-width:1250px){.inbox-grid{grid-template-columns:250px minmax(380px,1fr)}.client-panel{display:none}}
@media(max-width:800px){.inbox-grid{grid-template-columns:100px minmax(0,1fr);height:auto;min-height:calc(100vh - 150px)}.composer{padding:9px;gap:6px}.composer textarea{min-height:52px;padding:11px}.emoji-panel{left:8px;width:min(340px,calc(100% - 16px));grid-template-columns:repeat(7,minmax(0,1fr))}}
@media(max-width:1250px){.inbox-grid{grid-template-columns:260px minmax(300px,1fr)}.client-panel{display:none}}
@media(max-width:800px){#app{padding:8px;grid-template-columns:1fr}.rail{background:#24272d;min-height:0;border-radius:14px}.inbox-grid{grid-template-columns:110px minmax(0,1fr)}.topbar{padding:12px}.stats{gap:9px}.stat{padding:13px}}


/* KAYEN Inbox : conversation prioritaire, fiche client a la demande */
.inbox-grid{grid-template-columns:minmax(220px,270px) minmax(0,1fr)!important;gap:12px}
.client-panel{display:none!important}
.inbox-grid.show-client-panel{grid-template-columns:minmax(220px,260px) minmax(340px,1fr) minmax(260px,290px)!important}
.inbox-grid.show-client-panel .client-panel{display:flex!important;min-width:0;animation:panelIn .18s ease-out}
@keyframes panelIn{from{opacity:0;transform:translateX(10px)}to{opacity:1;transform:translateX(0)}}
.conversation-head{justify-content:space-between;min-height:68px}
.chat-person{display:flex;align-items:center;gap:10px;min-width:0;flex:1}
.chat-head-actions{display:flex;gap:7px;align-items:center}
#clientInfoButton{white-space:nowrap;font-size:12px;padding:9px 11px}
.composer-wrap{border-top:1px solid var(--line)}
.composer{align-items:stretch!important;padding:13px 15px 15px!important;gap:10px!important}
.composer textarea{min-height:86px!important;max-height:220px!important;padding:15px 17px!important;line-height:1.55!important;resize:vertical!important;align-self:stretch}
.composer .iconbtn{flex:0 0 44px;width:44px;height:44px;align-self:flex-end}
.composer #sendButton{align-self:flex-end;min-width:84px}
.attach-menu{position:absolute;z-index:35;left:64px;bottom:calc(100% + 8px);display:none;grid-template-columns:1fr;gap:4px;width:220px;padding:9px;background:#fff;border:1px solid var(--line);border-radius:14px;box-shadow:0 16px 42px rgba(0,0,0,.18)}
.attach-menu.open{display:grid;animation:panelIn .14s ease-out}
.attach-menu button{display:flex;align-items:center;gap:10px;width:100%;padding:11px 12px;border:0;border-radius:9px;background:#fff;color:var(--ink);text-align:left}
.attach-menu button:hover{background:#f5f1ec}
.attach-menu .menu-ico{width:25px;text-align:center;font-size:18px}
#attachButton{background:var(--sand);border-color:#e8ddd2;font-size:23px}
#messages{min-height:0}
@media(max-width:1250px){.inbox-grid.show-client-panel{grid-template-columns:minmax(210px,250px) minmax(300px,1fr)!important;position:relative}.inbox-grid.show-client-panel .client-panel{display:flex!important;position:absolute;z-index:25;right:8px;top:8px;bottom:8px;width:min(300px,80%);box-shadow:0 15px 45px #0003}}
@media(max-width:800px){.inbox-grid,.inbox-grid.show-client-panel{grid-template-columns:95px minmax(0,1fr)!important}.composer textarea{min-height:74px!important}.attach-menu{left:48px}.chat-head-actions #clientInfoButton{font-size:0}.chat-head-actions #clientInfoButton:after{content:'ⓘ';font-size:18px}}


/* KAYEN Signature UI — refonte ergonomique et charte graphique */
:root{
 --bg:#f4f1ec;--panel:#fffdfa;--ink:#292722;--muted:#81796f;--line:#e9e2d9;
 --brown:#927052;--dark:#3b3028;--sand:#f2e9df;--green:#e7f1e8;
 --shadow:0 14px 38px rgba(48,38,28,.075)
}
body{background:#f4f1ec;color:var(--ink);font-family:Inter,"Segoe UI",Arial,sans-serif}
#app{max-width:1920px;padding:18px;gap:16px;grid-template-columns:238px minmax(0,1fr)}
.rail{background:linear-gradient(165deg,#302b27 0%,#211f1d 100%);border:1px solid #4a4038;border-radius:20px;box-shadow:0 18px 45px rgba(35,29,24,.14);padding:22px 14px}
.brand b{font-size:25px;letter-spacing:.22em;color:#f8f3ed}.brand span{color:#c1b4a6;letter-spacing:.16em}
.nav{color:#d2c9bf;border-radius:12px;padding:13px 14px;transition:background .18s,color .18s,transform .18s}
.nav:hover{background:#494039;color:#fff;transform:translateX(2px)}.nav.active{background:#8d6c4d;color:#fff;box-shadow:inset 3px 0 #e6d3bd}
.main{gap:14px}.topbar{background:rgba(255,253,250,.96);border:1px solid var(--line);border-radius:18px;padding:16px 22px;box-shadow:var(--shadow)}
.topbar h1{font-size:21px;font-weight:720;letter-spacing:-.035em;color:#352b24}.topbar p{color:#8b8177}
.top-actions .pill{background:#edf3ec;color:#526d54;border:1px solid #dce8da;padding:7px 11px}
.card,.inbox-list,.conversation,.client-panel{background:var(--panel);border:1px solid var(--line);border-radius:18px;box-shadow:var(--shadow)}
.inbox-grid{grid-template-columns:minmax(275px,310px) minmax(0,1fr)!important;gap:14px;height:calc(100vh - 128px);min-height:570px}
.inbox-list{background:#fffdfa}.section-head{padding:20px 18px 16px;border-bottom:1px solid #eee8e0}
.section-head h3{font-size:11px;letter-spacing:.13em;color:#74695e}.section-head .field{margin-top:7px;background:#f7f4ef;border-color:#eee7de;border-radius:12px;padding:12px 14px}
.contact{padding:14px 16px;border-bottom:1px solid #f2ede7;gap:12px;transition:background .15s}
.contact:hover,.contact.active{background:#f6f0e9}.contact.active{box-shadow:inset 3px 0 #947353}
.avatar{width:44px;height:44px;background:#e9ded1;color:#654b37;font-size:14px;overflow:hidden}
.avatar img,.contact-profile-avatar img,.chat-person .avatar img{width:100%;height:100%;object-fit:cover;border-radius:50%;display:block}
.contact-copy b{font-size:13px;color:#342d27}.contact-copy small{font-size:11px;color:#93887e}
.conversation{min-width:0;background:#fffdfa;position:relative}
.conversation-head{min-height:76px;padding:15px 22px;border-bottom:1px solid #eee8e0;background:#fffdfa}
.chat-person .avatar{width:46px;height:46px}.conversation-head b{font-size:14px;color:#332b25}.conversation-head small{font-size:11px;color:#93887e}
#clientInfoButton{background:#f7f2ec;border:1px solid #e9dfd4;color:#6e543d;border-radius:11px;padding:10px 13px}
#messages{background-color:#f7f4ef;background-image:radial-gradient(#e7ded3 .7px,transparent .7px);background-size:20px 20px;padding:24px clamp(18px,3vw,42px)}
.bubble{max-width:min(74%,680px);font-size:13px;line-height:1.58;padding:12px 16px;border-radius:17px;box-shadow:0 3px 12px rgba(55,43,32,.045)}
.bubble.in{background:#fffefa;border:1px solid #ece5dc;border-bottom-left-radius:5px}
.bubble.out{background:#e9f1e7;border:1px solid #dce9d9;border-bottom-right-radius:5px}
.bubble small{color:#8a8b7e;font-size:10px}
.composer-wrap{background:#fffdfa;border-top:1px solid #eee8e0;padding:10px 14px 14px}
.composer{background:transparent;padding:7px 6px 4px!important;gap:10px!important;align-items:flex-end!important}
.composer textarea{background:#f7f4ef!important;border:1px solid #ebe3d9!important;border-radius:16px!important;min-height:66px!important;max-height:180px!important;padding:14px 16px!important;font-size:13px!important;color:#342d27}
.composer textarea:focus,.field:focus{outline:2px solid rgba(146,112,82,.18);border-color:#b79b7d}
.composer .iconbtn{background:#f3ece4;border:1px solid #e9dfd4;color:#76583d}
.composer #sendButton{min-height:44px;padding:0 20px;border-radius:13px;background:#77583e;box-shadow:0 5px 12px rgba(91,65,43,.16)}
.composer #sendButton:hover,.primary:hover{background:#5f452f}
.attachment-preview{background:#fbf8f4;border-color:#eee7df}.notice{padding:5px 14px 8px;color:#93887e}
.client-panel{background:#fffdfa}.client-top .avatar{width:76px;height:76px;border:3px solid #fff;box-shadow:0 5px 18px rgba(54,40,27,.12)}
.client-block h4{color:#8b7968;letter-spacing:.14em}.client-block input,.client-block select,.field{border-color:#e9e1d7;background:#fffdfa;border-radius:11px}
.primary{background:#806044;border-radius:11px}.secondary{background:#faf6f1;border-color:#e9dfd4;color:#6b5038}
.stat,.panel{background:#fffdfa;border:1px solid var(--line);border-radius:17px;box-shadow:var(--shadow)}
.stat strong{color:#76583e}.stat .symbol{background:#f2e9df;color:#76583e}
@media(max-width:1250px){.inbox-grid{grid-template-columns:minmax(245px,285px) minmax(0,1fr)!important}.inbox-grid.show-client-panel{grid-template-columns:minmax(230px,260px) minmax(0,1fr)!important}}
@media(max-width:800px){#app{padding:8px;gap:9px}.rail{border-radius:14px;padding:8px}.inbox-grid,.inbox-grid.show-client-panel{grid-template-columns:96px minmax(0,1fr)!important;gap:8px}.inbox-list,.conversation{border-radius:13px}.section-head{padding:10px 7px}.contact{padding:10px 6px}.contact-copy b,.contact-copy small{font-size:9px}.conversation-head{padding:11px}.bubble{max-width:92%}.composer-wrap{padding:7px}.composer textarea{min-height:62px!important}.topbar{padding:12px}.top-actions .pill{display:none}}


/* Correctif responsive final : ne jamais masquer toute l’application sur mobile */
@media(max-width:800px){
  #app{grid-template-columns:minmax(0,1fr)!important;padding:8px!important;gap:9px!important}
  .rail{display:flex!important;flex-direction:row!important;align-items:center;gap:5px;overflow-x:auto;min-height:0!important;padding:8px!important}
  .rail .nav{flex:0 0 auto;white-space:nowrap;padding:9px 10px;font-size:11px}
  .rail .rail-bottom{display:flex;gap:5px;margin:0 0 0 auto}
  .brand{display:none!important}
  .main{min-width:0}
  .inbox-grid,.inbox-grid.show-client-panel{grid-template-columns:minmax(0,1fr)!important;height:auto;min-height:calc(100dvh - 155px)!important;gap:8px}
  .inbox-list{max-height:190px;min-height:130px}
  .contact-list{display:flex;overflow-x:auto;overflow-y:hidden;flex-direction:row;min-height:72px}
  .contact{flex:0 0 150px;display:flex;align-items:center;border-bottom:0;border-right:1px solid var(--line);padding:9px}
  .contact-copy b,.contact-copy small{font-size:10px}
  .section-head{padding:10px 12px}
  .section-head h3{margin-bottom:6px}
  .section-head .field{padding:8px 10px;margin-top:3px}
  .conversation{min-height:calc(100dvh - 390px);height:calc(100dvh - 260px)}
  #messages{padding:14px 10px}
  .bubble{max-width:94%;font-size:13px}
  .composer-wrap{padding:7px}
  .composer{display:flex;flex-wrap:wrap;gap:6px!important;padding:5px!important}
  .composer textarea{order:2;flex:1 1 100%;min-height:70px!important;max-height:140px!important}
  .composer .iconbtn{flex:0 0 38px;width:38px;height:38px;align-self:center}
  .composer #sendButton{flex:1 1 auto;min-height:40px;align-self:center}
  .client-panel{position:fixed!important;z-index:60;inset:12px 12px 12px auto;width:min(340px,calc(100vw - 24px));max-height:calc(100dvh - 24px);box-shadow:0 18px 60px #0004}
  .inbox-grid.show-client-panel .client-panel{display:flex!important}
  .topbar{flex-wrap:wrap;gap:8px}
  .topbar h1{font-size:17px}
  .top-actions{flex-wrap:wrap}
}
@media(min-width:801px) and (max-width:1250px){
  .inbox-grid{grid-template-columns:minmax(230px,270px) minmax(0,1fr)!important}
  .inbox-grid.show-client-panel .client-panel{position:absolute;z-index:30;right:12px;top:12px;bottom:12px;width:min(310px,38%);box-shadow:0 18px 50px #0003}
}
.chat-media-image{display:block;max-width:min(420px,100%);max-height:360px;border-radius:12px;object-fit:contain;cursor:zoom-in}.chat-media-video{display:block;width:min(460px,100%);max-height:360px;border-radius:12px;background:#171717}.chat-media-audio{display:block;width:min(360px,100%);max-width:100%}.chat-media-document{display:inline-flex;align-items:center;gap:8px;color:var(--dark);font-weight:650;text-decoration:none;padding:10px 12px;background:#f4eee7;border-radius:10px}
@media(max-width:420px){
  #app{padding:5px!important}
  .rail .nav{font-size:10px;padding:8px}
  .topbar{padding:10px}
  .top-actions #newContactTop{font-size:11px;padding:8px 10px}
  .conversation{height:calc(100dvh - 245px)}
}


/* KAYEN — Charte BLANCHE, nette et lisible */
:root{
 --bg:#ffffff;--panel:#ffffff;--ink:#20252b;--muted:#68727d;--line:#e4e8ed;
 --brown:#79563b;--dark:#4b3525;--sand:#f3eee8;--green:#e7f3e9;
 --red:#c64e4e;--shadow:0 5px 18px rgba(28,39,51,.055)
}
html,body{background:#fff!important;color:#20252b!important;-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility}
body{font-family:Inter,"Segoe UI",Arial,sans-serif!important;font-size:14px}
#app{background:#fff!important;max-width:2000px!important}
.main{background:#fff!important}
.card,.topbar,.inbox-list,.conversation,.client-panel,.stat,.panel,.quick-card{background:#fff!important;border:1px solid #e4e8ed!important;box-shadow:0 4px 16px rgba(28,39,51,.045)!important;border-radius:14px!important}
.rail{background:#252a31!important;color:#fff!important;border:1px solid #1e2329!important;box-shadow:0 8px 24px rgba(20,27,35,.12)!important}
.brand b{color:#fff!important}.brand span{color:#c3cbd3!important}
.nav{color:#d5dbe1!important}.nav:hover{background:#3b424b!important;color:#fff!important}.nav.active{background:#79563b!important;color:#fff!important;box-shadow:inset 3px 0 #e9c9a8!important}
.topbar{background:#fff!important}.topbar h1{color:#20252b!important}.topbar p,.muted{color:#68727d!important}
.section-head{background:#fff!important;border-bottom:1px solid #e7ebef!important}
.section-head h3{color:#59636e!important;letter-spacing:.06em}
.section-head .field,.field,.client-block input,.client-block select{background:#fff!important;color:#20252b!important;border:1px solid #d9e0e7!important;box-shadow:none!important}
.field:focus,.composer textarea:focus,.composer input:focus{outline:2px solid rgba(121,86,59,.15)!important;border-color:#a98a70!important}
.contact{background:#fff!important;border-bottom:1px solid #edf0f3!important}
.contact:hover{background:#f7f8fa!important}.contact.active{background:#f4f0eb!important;box-shadow:inset 3px 0 #79563b!important}
.contact-copy b,.conversation-head b{color:#20252b!important}.contact-copy small,.conversation-head small{color:#68727d!important}
.avatar{background:#eee7df!important;color:#674a32!important;border:1px solid #e6ddd3!important}
.conversation{background:#fff!important}.conversation-head{background:#fff!important;border-bottom:1px solid #e7ebef!important}
#messages{background:#f7f8fa!important;background-image:none!important}
.bubble{box-shadow:0 2px 6px rgba(25,35,45,.045)!important;color:#20252b!important;font-size:14px!important;line-height:1.55!important}
.bubble.in{background:#fff!important;border:1px solid #e1e6eb!important}
.bubble.out{background:#e8f3e9!important;border:1px solid #d5e8d8!important}
.bubble small{color:#68727d!important}
.composer-wrap{background:#fff!important;border-top:1px solid #e4e8ed!important}
.composer{background:#fff!important}
.composer textarea,.composer input[type=text]{background:#fff!important;border:1px solid #d9e0e7!important;color:#20252b!important;border-radius:12px!important}
.composer .iconbtn,.iconbtn{background:#f3f5f7!important;border:1px solid #e0e5ea!important;color:#4b5966!important}
#attachButton{background:#f3eee8!important;border-color:#e7ddd2!important;color:#79563b!important}
.primary,.composer #sendButton{background:#79563b!important;color:#fff!important;border:1px solid #79563b!important;box-shadow:0 3px 8px rgba(92,64,43,.12)!important}
.primary:hover,.composer #sendButton:hover{background:#5d402b!important}
.secondary{background:#fff!important;color:#5d4633!important;border:1px solid #e0d6cc!important}
.pill,.tag{background:#f2eee9!important;color:#654b36!important;border:1px solid #e9e0d7!important}
.top-actions .pill{background:#eaf4ec!important;color:#39734a!important;border:1px solid #d8eadc!important}
.stat strong{color:#79563b!important}.stat .symbol{background:#f3eee8!important;color:#79563b!important}
.bar{background:#edf0f3!important}.bar i{background:#927052!important}
.note-item{background:#f7f8fa!important;color:#303943!important}
.data-table th{background:#f5f7f9!important;color:#59636e!important}.data-table td{color:#303943!important}
.attach-menu{background:#fff!important;border:1px solid #e1e6eb!important;box-shadow:0 12px 30px rgba(25,35,45,.13)!important}
.attach-menu button{background:#fff!important;color:#20252b!important}.attach-menu button:hover{background:#f3f5f7!important}
.attachment-preview{background:#fafbfc!important;border-color:#e4e8ed!important}
.preview-item{background:#fff!important;border-color:#e1e6eb!important}
.modal-backdrop{background:rgba(20,27,35,.48)!important}.modal{background:#fff!important;border:1px solid #e4e8ed!important;box-shadow:0 18px 50px rgba(20,27,35,.18)!important}
.chat-media-document{background:#f3eee8!important;color:#684c34!important}
.notice{color:#68727d!important}
@media(max-width:800px){.rail{background:#252a31!important}.inbox-list,.conversation{background:#fff!important}.contact{background:#fff!important}}

</style></head><body>
<section id="login" class="card"><h1>KAYEN</h1><p class="muted">Espace professionnel · WhatsApp Inbox</p><form id="loginForm"><input class="field" id="password" type="password" placeholder="Mot de passe" required><button class="primary" type="submit">Se connecter</button></form><div id="error"></div></section>
<section id="app">
<aside class="rail card"><div class="brand"><b>KAYEN</b><span>BUSINESS MESSAGING</span></div>
<button class="nav active" data-view="dashboard"><span class="ico">▦</span>Vue générale</button><button class="nav" data-view="inbox"><span class="ico">☏</span>Messagerie</button><button class="nav" data-view="contacts"><span class="ico">♙</span>Contacts</button><button class="nav" data-view="replies"><span class="ico">⚡</span>Réponses rapides</button><button class="nav" data-view="automation"><span class="ico">✧</span>Automatisations</button><button class="nav" data-view="labels"><span class="ico">◇</span>Étiquettes</button><div class="rail-bottom"><button class="nav" data-view="settings"><span class="ico">⚙</span>Paramètres</button><button class="nav" id="logout"><span class="ico">↪</span>Déconnexion</button></div></aside>
<main class="main"><header class="topbar card"><div><h1 id="pageTitle">Vue générale</h1><p id="pageSubtitle">Suivez votre activité commerciale en un seul endroit.</p></div><div class="top-actions"><span class="pill">● Connecté à WhatsApp</span><div class="profile-mini"><div class="avatar" id="appProfileAvatar">K</div></div><button class="primary" id="newContactTop">＋ Nouveau contact</button></div></header>
<section class="view active" id="view-dashboard"><div class="stats"><div class="stat card"><span class="symbol">♙</span><small>Contacts enregistrés</small><strong id="statContacts">0</strong></div><div class="stat card"><span class="symbol">☏</span><small>Conversations</small><strong id="statConversations">0</strong></div><div class="stat card"><span class="symbol">↙</span><small>Messages reçus</small><strong id="statInbound">0</strong></div><div class="stat card"><span class="symbol">↗</span><small>Messages envoyés</small><strong id="statOutbound">0</strong></div></div><div class="dashboard-grid"><div class="panel card"><h3>Activité des messages</h3><div id="activityBars"></div></div><div class="panel card"><h3>Accès rapide</h3><p class="muted small">Gérez vos clients et vos échanges depuis les différents espaces KAYEN.</p><button class="secondary" data-go="inbox">Ouvrir la messagerie →</button><p><button class="secondary" data-go="contacts">Gérer les contacts →</button></p><p><button class="secondary" data-go="replies">Configurer les réponses rapides →</button></p></div></div></section>
<section class="view" id="view-inbox"><div class="inbox-grid"><aside class="inbox-list card"><div class="section-head"><h3>CONVERSATIONS <span class="pill" id="contactCount">0</span></h3><input class="field" id="contactSearch" placeholder="Rechercher un client..."></div><div class="contact-list" id="conversationList"><div class="empty">Chargement...</div></div></aside><section class="conversation card"><div class="conversation-head" id="chatTitle"><div class="chat-person"><div class="avatar">K</div><div><b>Choisir une conversation</b><small>Vos échanges WhatsApp</small></div></div><div class="chat-head-actions"><button type="button" class="secondary" id="clientInfoButton" aria-expanded="false" title="Afficher ou masquer les informations client">ⓘ Informations</button></div></div><div id="messages"><div class="empty">Sélectionnez un client pour afficher les messages.</div></div><div class="reply-preview" id="replyPreview" hidden><div><b>Réponse à un message</b><small id="replyPreviewText"></small></div><button type="button" class="secondary" id="cancelReply" title="Annuler la réponse">✕</button></div><div class="attachment-preview" id="attachmentPreview" aria-live="polite"></div><div class="composer-wrap"><div id="windowStatus" class="notice" role="status">Sélectionnez une conversation.</div><div class="emoji-panel" id="emojiPanel"></div><div class="attach-menu" id="attachMenu" role="menu"><button type="button" data-file-kind="media"><span class="menu-ico">🖼️</span>Photos et vidéos</button><button type="button" data-file-kind="document"><span class="menu-ico">📄</span>Documents</button><button type="button" data-file-kind="audio"><span class="menu-ico">🎵</span>Fichiers audio</button><button type="button" id="recordButton" class="record-menu-item" disabled><span class="menu-ico">🎙️</span>Enregistrer un vocal</button></div><div class="composer"><button class="iconbtn" id="emojiButton" title="Émojis" disabled>😊</button><button class="iconbtn" id="attachButton" title="Ajouter une pièce jointe" aria-expanded="false" disabled>＋</button><input id="fileInput" type="file" multiple accept="image/jpeg,image/png,video/mp4,audio/aac,audio/mp4,audio/mpeg,audio/amr,audio/ogg,application/pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv"><textarea id="messageInput" rows="2" placeholder="Écrire un message..." disabled aria-label="Votre message"></textarea><button type="button" class="secondary" id="templateButton" disabled title="Envoyer un modèle WhatsApp approuvé">Modèle</button><button class="primary" id="sendButton" disabled>Envoyer</button></div></div><div class="notice" id="notice">Les messages sont synchronisés avec WhatsApp Cloud API.</div></section><aside class="client-panel card"><div class="client-top"><div class="avatar contact-profile-avatar" id="profileAvatar">K</div><b id="profileName">Fiche client</b><small class="muted" id="profilePhone">Sélectionnez un contact</small><input id="contactPhotoInput" type="file" accept="image/jpeg,image/png,image/webp" hidden><button type="button" class="secondary small" id="contactPhotoButton" style="margin-top:12px">＋ Ajouter / modifier la photo</button><div class="small muted" style="margin-top:6px">Photo enregistrée dans ce navigateur</div></div><div class="client-block"><h4>INFORMATIONS CLIENT</h4><label>Nom</label><input id="detailName" placeholder="Nom du client"><label>Email</label><input id="detailEmail" placeholder="email@exemple.com"><label>Entreprise</label><input id="detailCompany" placeholder="Entreprise"><label>Adresse</label><input id="detailAddress" placeholder="Adresse"><label>Statut</label><select id="detailStatus"><option>Nouveau</option><option>À suivre</option><option>Client</option><option>Important</option><option>Fermé</option></select><button class="primary" style="width:100%;margin-top:10px" id="saveDetails">Enregistrer</button><button class="secondary" style="width:100%;margin-top:7px" id="favoriteButton">☆ Ajouter aux favoris</button></div><div class="client-block"><h4>ÉTIQUETTES</h4><div id="contactTags"></div><select id="assignLabel"><option value="">Ajouter une étiquette...</option></select></div><div class="client-block"><h4>NOTES PRIVÉES</h4><textarea class="field" id="noteInput" placeholder="Ajouter une note interne..."></textarea><button class="secondary" id="addNote" style="width:100%;margin-top:7px">Ajouter la note</button><div id="notesList"></div></div></aside></div></section>
<section class="view" id="view-contacts"><div class="toolbar"><input class="field" id="directorySearch" placeholder="Rechercher nom ou téléphone..."><button class="primary" id="newContact">＋ Ajouter un contact</button></div><div class="card table-wrap"><table class="data-table"><thead><tr><th>Nom</th><th>Téléphone</th><th>Email</th><th>Statut</th><th>Actions</th></tr></thead><tbody id="directoryBody"></tbody></table></div></section>
<section class="view" id="view-replies"><div class="toolbar"><p class="muted">Enregistrez les textes que vous utilisez souvent pour les insérer rapidement dans vos conversations.</p><button class="primary" id="newReply">＋ Nouvelle réponse</button></div><div class="quick-grid" id="replyList"></div></section>
<section class="view" id="view-automation"><div class="settings-grid"><div class="panel card"><h3>Message de bienvenue</h3><p class="muted small">Envoyé automatiquement à un client qui vous écrit pour la première fois. Respecte les règles de la fenêtre de service WhatsApp.</p><textarea class="field" id="welcomeText" placeholder="Bonjour et bienvenue chez KAYEN ! Comment pouvons-nous vous aider ?"></textarea><label class="small"><input type="checkbox" id="welcomeEnabled"> Activer le message de bienvenue</label></div><div class="panel card"><h3>Message d'absence</h3><p class="muted small">Réponse automatique lorsque vous êtes absent. Le message est envoyé aux nouveaux messages entrants pendant l'activation.</p><textarea class="field" id="awayText" placeholder="Merci pour votre message. Nous vous répondrons dès que possible."></textarea><label class="small"><input type="checkbox" id="awayEnabled"> Activer le message d'absence</label></div></div><div style="margin-top:12px"><button class="primary" id="saveAutomation">Enregistrer les automatisations</button></div><p class="notice" id="automationNotice">Les messages automatiques ne peuvent être envoyés que si les règles et fenêtres de messagerie WhatsApp le permettent.</p></section>
<section class="view" id="view-labels"><div class="toolbar"><p class="muted">Classez les contacts avec des étiquettes commerciales.</p><button class="primary" id="newLabel">＋ Créer une étiquette</button></div><div class="card panel" id="labelList"></div></section>
<section class="view" id="view-settings"><div class="settings-grid"><div class="panel card"><h3>Profil de l’application KAYEN</h3><p class="muted small">Personnalisez la photo et le nom affichés dans votre espace sur cet ordinateur.</p><div class="profile-preview-wrap"><div class="avatar profile-preview" id="settingsProfileAvatar">K</div><div><b id="settingsProfileName">KAYEN</b><div class="small muted">Profil local de l’application</div><div class="small muted">Photo carrée optimisée automatiquement</div></div></div><input class="field" id="profileNameInput" value="KAYEN" maxlength="40"><label class="small muted" for="profilePhotoInput" style="display:block;margin-top:12px">Choisir une photo (JPG, PNG ou WebP)</label><input class="field" id="profilePhotoInput" type="file" accept="image/png,image/jpeg,image/webp" style="margin-top:6px"><div class="actions" style="margin-top:10px"><button class="primary" id="saveAppProfile">Enregistrer le profil</button><button class="secondary" id="removeAppPhoto">Retirer la photo</button></div><p class="small muted">Cette photo personnalise KAYEN Inbox dans ce navigateur. Elle ne change pas automatiquement la photo WhatsApp Business chez Meta.</p></div><div class="panel card"><h3>Compte et connexion</h3><p class="muted small">Votre espace utilise les variables Cloudflare existantes. Aucun jeton n'est affiché dans cette interface.</p><p><span class="pill">Authentification active</span></p><p class="small muted">WhatsApp Cloud API · D1 Database</p></div><div class="panel card"><h3>Conseils de sécurité</h3><p class="muted small">Ne partagez jamais APP_PASSWORD ni WHATSAPP_TOKEN. En cas de fuite d'un jeton, régénérez-le dans Meta puis mettez à jour le secret Cloudflare correspondant.</p></div></div></section>
</main></section>
<div class="modal-backdrop" id="modal"><div class="modal card"><h3 id="modalTitle">Ajouter</h3><div id="modalBody"></div><div class="modal-actions"><button class="secondary" id="modalCancel">Annuler</button><button class="primary" id="modalSave">Enregistrer</button></div></div></div>
<script>
const $=id=>document.getElementById(id);let selectedPhone=null,contacts=[],labels=[],replies=[],refreshTimer=null,modalAction=null,customerWindowOpen=false,waTemplates=[];
function esc(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
async function api(url,opt={}){const h={...(opt.headers||{})};if(!(opt.body instanceof FormData))h['Content-Type']='application/json';const r=await fetch(url,{...opt,headers:h});const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.error||'Une erreur est survenue.');return d;}
function contactPhotos(){try{return JSON.parse(localStorage.getItem('kayen_contact_photos')||'{}')}catch{return {}}}
function contactAvatarHTML(phone,name){const photo=contactPhotos()[phone];return photo?'<img src="'+photo+'" alt="Photo de '+esc(name||phone)+'">':esc((name||phone||'?').slice(0,1).toUpperCase());}
function paintContactAvatar(phone,name){const markup=contactAvatarHTML(phone,name);$('profileAvatar').innerHTML=markup;const head=document.querySelector('#chatTitle .chat-person .avatar');if(head)head.innerHTML=markup;}
$('contactPhotoButton').addEventListener('click',()=>$('contactPhotoInput').click());
$('contactPhotoInput').addEventListener('change',async()=>{const file=$('contactPhotoInput').files?.[0];if(!file||!selectedPhone)return;if(!['image/jpeg','image/png','image/webp'].includes(file.type)){alert('Choisissez une image JPG, PNG ou WebP.');return;}if(file.size>8*1024*1024){alert('Image trop volumineuse (8 Mo maximum).');return;}try{const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(file)});const img=await new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=reject;i.src=data});const c=document.createElement('canvas');c.width=c.height=384;const ctx=c.getContext('2d'),scale=Math.max(384/img.width,384/img.height),w=img.width*scale,h=img.height*scale;ctx.drawImage(img,(384-w)/2,(384-h)/2,w,h);const photos=contactPhotos();photos[selectedPhone]=c.toDataURL('image/jpeg',.84);localStorage.setItem('kayen_contact_photos',JSON.stringify(photos));paintContactAvatar(selectedPhone,$('profileName').textContent);renderConversationList();$('contactPhotoInput').value='';notify('Photo du contact enregistrée sur cet ordinateur.');}catch(e){alert('Impossible de traiter cette photo.');}});

function notify(t){$('notice').textContent=t;}
function toggleClientPanel(){const grid=document.querySelector('.inbox-grid');grid.classList.toggle('show-client-panel');const open=grid.classList.contains('show-client-panel');$('clientInfoButton')?.setAttribute('aria-expanded',String(open));}
$('clientInfoButton').addEventListener('click',toggleClientPanel);

function go(view){document.querySelectorAll('.view').forEach(x=>x.classList.toggle('active',x.id==='view-'+view));document.querySelectorAll('.nav[data-view]').forEach(x=>x.classList.toggle('active',x.dataset.view===view));const titles={dashboard:['Vue générale','Suivez votre activité commerciale en un seul endroit.'],inbox:['Messagerie','Gérez vos conversations WhatsApp.'],contacts:['Contacts','Votre carnet de clients KAYEN.'],replies:['Réponses rapides','Gagnez du temps avec vos messages favoris.'],automation:['Automatisations','Configurez vos messages automatiques.'],labels:['Étiquettes','Organisez votre clientèle.'],settings:['Paramètres','Configuration de votre espace.']};$('pageTitle').textContent=titles[view][0];$('pageSubtitle').textContent=titles[view][1];if(view==='contacts')loadDirectory();if(view==='replies')loadReplies();if(view==='labels')loadLabels();if(view==='automation')loadAutomation();}
document.querySelectorAll('.nav[data-view]').forEach(b=>b.addEventListener('click',()=>go(b.dataset.view)));document.querySelectorAll('[data-go]').forEach(b=>b.addEventListener('click',()=>go(b.dataset.go)));
function showApp(){$('login').style.display='none';$('app').style.display='grid';go('dashboard');refreshAll();if(refreshTimer)clearInterval(refreshTimer);refreshTimer=setInterval(()=>{refreshAll();if(selectedPhone){loadMessages(selectedPhone);refreshCustomerWindow(selectedPhone);}},10000);}
async function checkLogin(){try{await api('/api/me');showApp();}catch{$('login').style.display='block';$('app').style.display='none';}}
$('loginForm').addEventListener('submit',async e=>{e.preventDefault();$('error').textContent='';try{await api('/api/login',{method:'POST',body:JSON.stringify({password:$('password').value})});$('password').value='';showApp();}catch(x){$('error').textContent=x.message;}});
$('logout').addEventListener('click',async()=>{try{await api('/api/logout',{method:'POST'});}catch{}if(refreshTimer)clearInterval(refreshTimer);selectedPhone=null;$('app').style.display='none';$('login').style.display='block';});
async function refreshAll(){await Promise.all([loadContacts(),loadDashboard(),loadLabels(),loadReplies()]);}
async function loadContacts(){try{const d=await api('/api/contacts');contacts=d.contacts||[];$('contactCount').textContent=contacts.length;renderConversationList();}catch(e){notify(e.message);}}
function renderConversationList(){const q=($('contactSearch').value||'').toLowerCase();const list=contacts.filter(c=>(c.name||'').toLowerCase().includes(q)||String(c.phone).includes(q));$('conversationList').innerHTML=list.length?list.map(c=>\`<div class="contact \${selectedPhone===c.phone?'active':''}" data-phone="\${esc(c.phone)}"><div class="avatar">\${contactAvatarHTML(c.phone,c.name)}</div><div class="contact-copy"><b>\${esc(c.name||c.phone)}</b><small>\${esc(c.last_message||c.phone)}</small></div></div>\`).join(''):'<div class="empty">Aucune conversation trouvée.</div>';document.querySelectorAll('#conversationList .contact').forEach(el=>el.addEventListener('click',()=>selectContact(el.dataset.phone)));}
$('contactSearch').addEventListener('input',renderConversationList);
async function selectContact(phone){if(selectedPhone!==phone){$('messageInput').value='';$('fileInput').value='';resizeMessageInput();clearPreview();clearReply();closeEmojiPanel();closeAttachMenu();}selectedPhone=phone;const c=contacts.find(x=>x.phone===phone)||{phone};$('chatTitle').innerHTML=\`<div class="chat-person"><div class="avatar">\${contactAvatarHTML(phone,c.name)}</div><div><b>\${esc(c.name||phone)}</b><small>\${esc(phone)}</small></div></div><div class="chat-head-actions"><button type="button" class="secondary" id="clientInfoButton" aria-expanded="false">ⓘ Informations</button></div>\`;$('clientInfoButton').addEventListener('click',toggleClientPanel);$('messageInput').disabled=false;$('sendButton').disabled=false;$('templateButton').disabled=false;$('attachButton').disabled=false;await refreshCustomerWindow(phone);$('emojiButton').disabled=false;$('recordButton').disabled=false;$('profileName').textContent=c.name||phone;$('profilePhone').textContent=phone;paintContactAvatar(phone,c.name||phone);$('detailName').value=c.name||'';$('detailEmail').value=c.email||'';$('detailCompany').value=c.company||'';$('detailAddress').value=c.address||'';$('detailStatus').value=c.status||'Nouveau';$('favoriteButton').textContent=c.favorite?'★ Retirer des favoris':'☆ Ajouter aux favoris';await Promise.all([loadMessages(phone),loadNotes(phone),loadContactLabels(phone)]);renderConversationList();}
let replyTarget=null;
function clearReply(){replyTarget=null;$('replyPreview').hidden=true;$('replyPreviewText').textContent='';}
$('cancelReply').addEventListener('click',clearReply);
async function loadMessages(phone){try{let d=await api('/api/messages?phone='+encodeURIComponent(phone));let arr=d.messages||[];const unread=arr.some(m=>m.direction==='inbound'&&m.whatsapp_message_id&&m.status!=='read');if(unread){try{await api('/api/read',{method:'POST',body:JSON.stringify({phone})});d=await api('/api/messages?phone='+encodeURIComponent(phone));arr=d.messages||[];}catch(e){console.warn('Confirmation de lecture WhatsApp non envoyée:',e.message);}}$('messages').innerHTML=arr.length?arr.map(m=>{const tick=m.direction==='outbound'?(m.status==='read'?'✓✓':m.status==='delivered'?'✓✓':'✓'):'';const tickClass=m.status==='read'?'read-tick':'';const mediaUrl=m.media_id?'/api/media/'+encodeURIComponent(m.media_id):'';let body=esc(m.message_text||'['+m.message_type+']');if(mediaUrl&&m.message_type==='image')body='<a href="'+mediaUrl+'" target="_blank" rel="noopener"><img class="chat-media-image" src="'+mediaUrl+'" alt="Photo WhatsApp" loading="lazy"></a>'+(m.message_text?'<div>'+esc(m.message_text)+'</div>':'');else if(mediaUrl&&m.message_type==='video')body='<video class="chat-media-video" controls preload="metadata" src="'+mediaUrl+'"></video>'+(m.message_text?'<div>'+esc(m.message_text)+'</div>':'');else if(mediaUrl&&m.message_type==='audio')body='<audio class="chat-media-audio" controls preload="metadata" src="'+mediaUrl+'"></audio>';else if(mediaUrl&&m.message_type==='document')body='<a class="chat-media-document" href="'+mediaUrl+'" target="_blank" rel="noopener">📄 '+esc(m.message_text||'Ouvrir le document')+'</a>';const quoted=m.context_message_id?arr.find(x=>x.whatsapp_message_id===m.context_message_id):null;const quote=quoted?'<div class="quoted-message">↳ '+esc((quoted.message_text||'['+quoted.message_type+']').slice(0,180))+'</div>':'';return '<div class="bubble '+(m.direction==='outbound'?'out':'in')+'" data-message-row="'+m.id+'">'+quote+body+'<small>'+esc(m.created_at||'')+' '+(tick?'<span class="'+tickClass+'">'+tick+'</span>':'')+'</small><div class="bubble-actions"><button type="button" data-reply-message="'+m.id+'">Répondre</button><button type="button" data-forward-message="'+m.id+'">Transférer</button></div></div>'}).join(''):'<div class="empty">Aucun message pour ce contact.</div>';document.querySelectorAll('[data-reply-message]').forEach(b=>b.addEventListener('click',()=>{const m=arr.find(x=>x.id===Number(b.dataset.replyMessage));if(!m)return;replyTarget=m;$('replyPreviewText').textContent=(m.message_text||'['+m.message_type+']').slice(0,180);$('replyPreview').hidden=false;$('messageInput').focus();}));document.querySelectorAll('[data-forward-message]').forEach(b=>b.addEventListener('click',async()=>{const m=arr.find(x=>x.id===Number(b.dataset.forwardMessage));if(!m)return;const dest=prompt('Numéro WhatsApp du destinataire (avec indicatif pays, sans +) :');if(!dest)return;const clean=dest.replace(/\D/g,'');if(clean.length<8||clean.length>15){alert('Numéro invalide.');return;}if(!confirm('Renvoyer ce message à +'+clean+' ?'))return;try{await api('/api/forward',{method:'POST',body:JSON.stringify({message_id:m.id,to:clean})});notify('Message transféré à +'+clean+'.');await loadContacts();}catch(e){notify('Transfert impossible : '+e.message);}}));;$('messages').scrollTop=$('messages').scrollHeight;}catch(e){notify(e.message);}}
let previewUrls=[];
function clearPreview(){previewUrls.forEach(u=>URL.revokeObjectURL(u));previewUrls=[];$('attachmentPreview').innerHTML='';$('attachmentPreview').classList.remove('visible');}
function renderAttachmentPreview(){clearPreview();const files=Array.from($('fileInput').files||[]);if(!files.length)return;const box=$('attachmentPreview');box.classList.add('visible');let items='';files.forEach(file=>{const url=URL.createObjectURL(file);previewUrls.push(url);const mime=file.type||'';let visual='<div class="file-icon">📄</div>';if(mime.startsWith('image/'))visual='<img src="'+url+'" alt="Aperçu">';else if(mime.startsWith('video/'))visual='<video src="'+url+'" controls muted></video>';else if(mime.startsWith('audio/'))visual='<div class="file-icon">🎵</div>';const size=(file.size/1024/1024).toFixed(2)+' Mo';const audio=mime.startsWith('audio/')?'<audio controls src="'+url+'" style="width:190px;height:28px"></audio>':'';items+='<div class="preview-item">'+visual+'<div><b>'+esc(file.name)+'</b><small>'+esc(mime||'Document')+' · '+size+'</small>'+audio+'</div></div>';});box.innerHTML=items+'<div class="preview-hint">'+files.length+' fichier(s) prêt(s). Rien ne sera envoyé avant ton clic sur « Envoyer ».</div><div class="preview-actions"><button type="button" class="secondary danger" id="clearAttachments">Retirer les fichiers</button></div>';$('clearAttachments').addEventListener('click',()=>{$('fileInput').value='';clearPreview();});}
$('sendButton').addEventListener('click',sendMessage);
function resizeMessageInput(){const el=$('messageInput');el.style.height='auto';el.style.height=Math.min(el.scrollHeight,160)+'px';}
$('messageInput').addEventListener('input',resizeMessageInput);
$('messageInput').addEventListener('keydown',e=>{if(e.key==='Escape'){closeEmojiPanel();return;}if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();sendMessage();}});
$('templateButton').addEventListener('click',sendTemplateMessage);
async function refreshCustomerWindow(phone=selectedPhone){
  if(!phone)return;
  try{
    const d=await api('/api/window?phone='+encodeURIComponent(phone));
    if(selectedPhone!==phone)return;
    customerWindowOpen=!!d.open;
    $('windowStatus').textContent=d.open
      ? '● Fenêtre WhatsApp ouverte — texte et pièces jointes autorisés pendant '+Math.ceil((d.remaining_seconds||0)/3600)+' h environ.'
      : '● Fenêtre WhatsApp fermée — l’envoi libre et les pièces jointes sont désactivés. Utilisez « Modèle ».';
    $('windowStatus').style.color=d.open?'#39734a':'#b04d43';
    $('messageInput').disabled=!d.open;
    $('sendButton').disabled=!d.open;
    $('attachButton').disabled=!d.open;
    $('emojiButton').disabled=!d.open;
    $('recordButton').disabled=!d.open;
    $('templateButton').disabled=false;
  }catch(e){notify('État de la fenêtre indisponible : '+e.message);}
}
async function loadWhatsAppTemplates(){
  const d=await api('/api/templates');
  waTemplates=d.templates||[];
  return waTemplates;
}
function templateVariableCount(component){
  const text=String(component?.text||'');
  const matches=[...text.matchAll(/\{\{\s*(\d+)\s*\}\}/g)];
  return matches.reduce((n,m)=>Math.max(n,Number(m[1])||0),0);
}
async function sendTemplateMessage(){
  if(!selectedPhone)return;
  const to=selectedPhone;
  $('templateButton').disabled=true;
  try{
    const templates=await loadWhatsAppTemplates();
    if(!templates.length){notify('Aucun modèle approuvé disponible dans ce compte WhatsApp.');return;}
    const options=templates.map((t,i)=>'<option value="'+i+'">'+esc(t.name)+' · '+esc(t.language)+' · '+esc(t.status)+'</option>').join('');
    openModal('Envoyer un modèle WhatsApp',
      '<label class="small">Modèle approuvé par Meta</label><select class="field" id="waTemplateSelect">'+options+'</select><div id="waTemplateVariables"></div><p class="small muted">Seuls les modèles dont le statut est APPROVED sont proposés.</p>',
      async()=>{
        const t=waTemplates[Number($('waTemplateSelect').value)];
        if(!t)throw new Error('Sélectionnez un modèle.');
        const components=[];
        for(const component of (t.components||[])){
          const kind=String(component.type||'').toUpperCase();
          if(!['BODY','HEADER'].includes(kind)||component.format&&kind==='HEADER'&&component.format!=='TEXT')continue;
          const count=templateVariableCount(component);
          if(!count)continue;
          const parameters=[];
          for(let i=1;i<=count;i++){
            const input=$('tpl_'+kind+'_'+i);
            const value=input?.value.trim()||'';
            if(!value)throw new Error('Renseignez toutes les variables du '+kind.toLowerCase()+'.');
            parameters.push({type:'text',text:value});
          }
          components.push({type:kind.toLowerCase(),parameters});
        }
        const result=await api('/api/send-template',{method:'POST',body:JSON.stringify({to,name:t.name,language:t.language,components})});
        $('modal').classList.remove('open');
        notify('Modèle accepté par WhatsApp. Identifiant : '+(result.message_id||'non communiqué')+'. Le statut final sera actualisé par les accusés WhatsApp.');
        if(selectedPhone===to)await loadMessages(to);
        await loadContacts();
      });
    function renderTemplateVariables(){
      const t=waTemplates[Number($('waTemplateSelect').value)];
      const target=$('waTemplateVariables');
      target.innerHTML='';
      for(const component of (t?.components||[])){
        const kind=String(component.type||'').toUpperCase();
        if(!['BODY','HEADER'].includes(kind)||component.format&&kind==='HEADER'&&component.format!=='TEXT')continue;
        const count=templateVariableCount(component);
        if(!count)continue;
        const heading=document.createElement('p');heading.className='small';heading.textContent='Variables '+kind.toLowerCase();target.appendChild(heading);
        for(let i=1;i<=count;i++){
          const label=document.createElement('label');label.className='small';label.textContent=kind+' · Variable {{'+i+'}}';
          const input=document.createElement('input');input.className='field';input.id='tpl_'+kind+'_'+i;input.placeholder='Valeur '+i;
          target.append(label,input);
        }
      }
    }
    $('waTemplateSelect').addEventListener('change',renderTemplateVariables);
    renderTemplateVariables();
  }catch(e){notify('Impossible de charger les modèles : '+e.message);}
  finally{$('templateButton').disabled=!selectedPhone;}
}
async function sendMessage(){if(!selectedPhone)return;const targetPhone=selectedPhone;const message=$('messageInput').value.trim(),files=Array.from($('fileInput').files||[]);if(!message&&!files.length)return;$('sendButton').disabled=true;$('attachButton').disabled=true;try{if(files.length){for(let i=0;i<files.length;i++){const f=new FormData();f.append('to',targetPhone);f.append('caption',i===0?message:'');if(i===0&&replyTarget?.whatsapp_message_id)f.append('context_message_id',replyTarget.whatsapp_message_id);f.append('file',files[i]);notify('Envoi du fichier '+(i+1)+'/'+files.length+' : '+files[i].name);await api('/api/send-media',{method:'POST',body:f});}}else await api('/api/send',{method:'POST',body:JSON.stringify({to:targetPhone,message,context_message_id:replyTarget?.whatsapp_message_id||null})});if(selectedPhone===targetPhone){$('fileInput').value='';$('messageInput').value='';resizeMessageInput();clearReply();closeEmojiPanel();closeAttachMenu();clearPreview();notify('Envoi terminé.');await loadMessages(targetPhone);}await loadContacts();}catch(e){notify('Envoi interrompu : '+e.message+' Les fichiers déjà envoyés ne seront pas renvoyés automatiquement.');if(selectedPhone===targetPhone)await loadMessages(targetPhone);}finally{$('sendButton').disabled=!selectedPhone;$('attachButton').disabled=!selectedPhone;}}
const attachMenu=$('attachMenu');
function closeAttachMenu(){$('attachMenu').classList.remove('open');$('attachButton').setAttribute('aria-expanded','false');}
$('attachButton').setAttribute('aria-haspopup','true');$('attachButton').setAttribute('aria-expanded','false');
$('attachButton').addEventListener('click',e=>{e.stopPropagation();closeEmojiPanel();const open=!attachMenu.classList.contains('open');attachMenu.classList.toggle('open',open);$('attachButton').setAttribute('aria-expanded',String(open));});
attachMenu.querySelectorAll('[data-file-kind]').forEach(b=>b.addEventListener('click',()=>{const kind=b.dataset.fileKind;const accepts={media:'image/jpeg,image/png,video/mp4',document:'application/pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv',audio:'audio/aac,audio/mp4,audio/mpeg,audio/amr,audio/ogg'};$('fileInput').accept=accepts[kind];closeAttachMenu();$('fileInput').click();}));
$('fileInput').addEventListener('change',renderAttachmentPreview);
$('saveDetails').addEventListener('click',async()=>{if(!selectedPhone)return;try{await api('/api/contacts/'+encodeURIComponent(selectedPhone),{method:'PUT',body:JSON.stringify({name:$('detailName').value,email:$('detailEmail').value,company:$('detailCompany').value,address:$('detailAddress').value,status:$('detailStatus').value})});notify('Fiche client enregistrée.');await loadContacts();$('profileName').textContent=$('detailName').value||selectedPhone;}catch(e){notify(e.message);}});
$('favoriteButton').addEventListener('click',async()=>{if(!selectedPhone)return;const c=contacts.find(x=>x.phone===selectedPhone);try{await api('/api/contacts/'+encodeURIComponent(selectedPhone),{method:'PUT',body:JSON.stringify({favorite:c?.favorite?0:1})});await loadContacts();await selectContact(selectedPhone);}catch(e){notify(e.message);}});
$('addNote').addEventListener('click',async()=>{if(!selectedPhone||!$('noteInput').value.trim())return;try{await api('/api/notes',{method:'POST',body:JSON.stringify({phone:selectedPhone,note:$('noteInput').value.trim()})});$('noteInput').value='';loadNotes(selectedPhone);}catch(e){notify(e.message);}});
async function loadNotes(phone){const d=await api('/api/notes?phone='+encodeURIComponent(phone));$('notesList').innerHTML=(d.notes||[]).map(n=>\`<div class="note-item">\${esc(n.note)}<small>\${esc(n.created_at||'')}</small></div>\`).join('')||'<p class="muted small">Aucune note.</p>';}
async function loadContactLabels(phone){const d=await api('/api/contact-labels?phone='+encodeURIComponent(phone));$('contactTags').innerHTML=(d.labels||[]).map(l=>\`<span class="tag">\${esc(l.name)} <button data-remove-label="\${l.id}" title="Retirer">×</button></span>\`).join('')||'<span class="muted small">Aucune étiquette</span>';$('assignLabel').innerHTML='<option value="">Ajouter une étiquette...</option>'+labels.map(l=>\`<option value="\${l.id}">\${esc(l.name)}</option>\`).join('');document.querySelectorAll('[data-remove-label]').forEach(b=>b.addEventListener('click',async()=>{await api('/api/contact-labels',{method:'DELETE',body:JSON.stringify({phone,label_id:Number(b.dataset.removeLabel)})});loadContactLabels(phone);}));}
$('assignLabel').addEventListener('change',async()=>{const id=Number($('assignLabel').value);if(!id||!selectedPhone)return;try{await api('/api/contact-labels',{method:'POST',body:JSON.stringify({phone:selectedPhone,label_id:id})});loadContactLabels(selectedPhone);}catch(e){notify(e.message);}});
async function loadDashboard(){try{const d=await api('/api/dashboard');$('statContacts').textContent=d.contacts;$('statConversations').textContent=d.conversations;$('statInbound').textContent=d.inbound;$('statOutbound').textContent=d.outbound;const max=Math.max(d.inbound,d.outbound,1);$('activityBars').innerHTML=[['Messages reçus',d.inbound],['Messages envoyés',d.outbound]].map(x=>\`<div class="barrow"><span>\${x[0]}</span><div class="bar"><i style="width:\${Math.round(x[1]/max*100)}%"></i></div><b>\${x[1]}</b></div>\`).join('');}catch(e){}}
async function loadDirectory(){try{const d=await api('/api/contacts');contacts=d.contacts||[];renderDirectory();}catch(e){}}
function renderDirectory(){const q=($('directorySearch').value||'').toLowerCase();const rows=contacts.filter(c=>(c.name||'').toLowerCase().includes(q)||c.phone.includes(q));$('directoryBody').innerHTML=rows.map(c=>\`<tr><td><b>\${esc(c.name||'—')}</b></td><td>\${esc(c.phone)}</td><td>\${esc(c.email||'—')}</td><td><span class="pill">\${esc(c.status||'Nouveau')}</span></td><td><div class="actions"><button class="secondary" data-open="\${esc(c.phone)}">Ouvrir</button><button class="secondary danger" data-delete="\${esc(c.phone)}">Supprimer</button></div></td></tr>\`).join('')||'<tr><td colspan="5" class="empty">Aucun contact.</td></tr>';document.querySelectorAll('[data-open]').forEach(b=>b.addEventListener('click',async()=>{go('inbox');await loadContacts();selectContact(b.dataset.open);}));document.querySelectorAll('[data-delete]').forEach(b=>b.addEventListener('click',async()=>{if(!confirm('Supprimer ce contact et ses données associées ?'))return;await api('/api/contacts/'+encodeURIComponent(b.dataset.delete),{method:'DELETE'});loadDirectory();loadContacts();}));}
$('directorySearch').addEventListener('input',renderDirectory);
function openModal(title,fields,action){$('modalTitle').textContent=title;$('modalBody').innerHTML=fields;$('modal').classList.add('open');modalAction=action;}$('modalCancel').addEventListener('click',()=>$('modal').classList.remove('open'));$('modalSave').addEventListener('click',async()=>{try{await modalAction();$('modal').classList.remove('open');}catch(e){alert(e.message);}});
function newContact(){openModal('Ajouter un contact',\`<label class="small">Nom du client</label><input class="field" id="mName" placeholder="Nom et prénom"><label class="small">Téléphone avec indicatif pays</label><input class="field" id="mPhone" placeholder="2126XXXXXXXX"><label class="small">Email (facultatif)</label><input class="field" id="mEmail" placeholder="email@exemple.com">\`,async()=>{await api('/api/contacts',{method:'POST',body:JSON.stringify({name:$('mName').value,phone:$('mPhone').value,email:$('mEmail').value})});await loadContacts();await loadDirectory();});}
$('newContact').addEventListener('click',newContact);$('newContactTop').addEventListener('click',newContact);
async function loadReplies(){try{const d=await api('/api/quick-replies');replies=d.replies||[];$('replyList').innerHTML=replies.map(r=>\`<div class="quick-card card"><b>\${esc(r.title)}</b><p>\${esc(r.body)}</p><div class="actions"><button class="secondary" data-use-reply="\${r.id}">Utiliser</button><button class="secondary danger" data-del-reply="\${r.id}">Supprimer</button></div></div>\`).join('')||'<div class="empty">Aucune réponse rapide créée.</div>';document.querySelectorAll('[data-use-reply]').forEach(b=>b.addEventListener('click',()=>{if(!selectedPhone){go('inbox');alert('Sélectionnez d’abord une conversation.');return;}const r=replies.find(x=>x.id===Number(b.dataset.useReply));$('messageInput').value=r?.body||'';go('inbox');$('messageInput').focus();}));document.querySelectorAll('[data-del-reply]').forEach(b=>b.addEventListener('click',async()=>{await api('/api/quick-replies/'+b.dataset.delReply,{method:'DELETE'});loadReplies();}));}catch(e){}}
$('newReply').addEventListener('click',()=>openModal('Nouvelle réponse rapide',\`<label class="small">Titre</label><input class="field" id="rTitle" placeholder="Ex. Accueil client"><label class="small">Message</label><textarea class="field" id="rBody" placeholder="Votre texte..."></textarea>\`,async()=>{await api('/api/quick-replies',{method:'POST',body:JSON.stringify({title:$('rTitle').value,body:$('rBody').value})});loadReplies();}));
async function loadLabels(){try{const d=await api('/api/labels');labels=d.labels||[];$('labelList').innerHTML=labels.map(l=>\`<div style="display:flex;align-items:center;justify-content:space-between;padding:10px;border-bottom:1px solid var(--line)"><span><span class="tag">\${esc(l.name)}</span></span><button class="secondary danger" data-del-label="\${l.id}">Supprimer</button></div>\`).join('')||'<p class="muted small">Aucune étiquette créée.</p>';if(selectedPhone)loadContactLabels(selectedPhone);document.querySelectorAll('[data-del-label]').forEach(b=>b.addEventListener('click',async()=>{await api('/api/labels/'+b.dataset.delLabel,{method:'DELETE'});loadLabels();}));}catch(e){}}
$('newLabel').addEventListener('click',()=>openModal('Créer une étiquette',\`<label class="small">Nom de l’étiquette</label><input class="field" id="lName" placeholder="Ex. VIP, À rappeler, Commande"><label class="small">Couleur</label><input class="field" id="lColor" type="color" value="#8d6c50">\`,async()=>{await api('/api/labels',{method:'POST',body:JSON.stringify({name:$('lName').value,color:$('lColor').value})});loadLabels();}));
async function loadAutomation(){const d=await api('/api/settings');$('welcomeText').value=d.welcome_text||'';$('awayText').value=d.away_text||'';$('welcomeEnabled').checked=d.welcome_enabled==='1';$('awayEnabled').checked=d.away_enabled==='1';}
$('saveAutomation').addEventListener('click',async()=>{try{await api('/api/settings',{method:'PUT',body:JSON.stringify({welcome_text:$('welcomeText').value,welcome_enabled:$('welcomeEnabled').checked?'1':'0',away_text:$('awayText').value,away_enabled:$('awayEnabled').checked?'1':'0'})});$('automationNotice').textContent='Paramètres enregistrés.';}catch(e){$('automationNotice').textContent=e.message;}});

// Profil visuel local KAYEN (indépendant du profil WhatsApp Business Meta)
function loadAppProfile(){try{const p=JSON.parse(localStorage.getItem('kayen_app_profile')||'{}');const name=p.name||'KAYEN';$('profileNameInput').value=name;$('settingsProfileName').textContent=name;$('appProfileAvatar').innerHTML=p.photo?'<img src="'+p.photo+'" alt="Profil" style="width:100%;height:100%;object-fit:cover;border-radius:50%">':name.slice(0,1).toUpperCase();$('settingsProfileAvatar').innerHTML=p.photo?'<img src="'+p.photo+'" alt="Profil" style="width:100%;height:100%;object-fit:cover;border-radius:50%">':name.slice(0,1).toUpperCase();}catch(e){}}
async function optimizeProfilePhoto(file){
  if(!file || !['image/jpeg','image/png','image/webp'].includes(file.type)) throw new Error('Choisissez une photo JPG, PNG ou WebP.');
  if(file.size>10*1024*1024) throw new Error('La photo originale doit faire moins de 10 Mo.');
  const dataUrl=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('Lecture de la photo impossible.'));reader.readAsDataURL(file);});
  const img=await new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=()=>reject(new Error('Image illisible.'));image.src=dataUrl;});
  const side=512,canvas=document.createElement('canvas');canvas.width=side;canvas.height=side;
  const ctx=canvas.getContext('2d');const scale=Math.max(side/img.width,side/img.height);
  const w=img.width*scale,h=img.height*scale,x=(side-w)/2,y=(side-h)/2;
  ctx.fillStyle='#ffffff';ctx.fillRect(0,0,side,side);ctx.drawImage(img,x,y,w,h);
  return canvas.toDataURL('image/jpeg',0.88);
}
$('saveAppProfile').addEventListener('click',async()=>{
  const file=$('profilePhotoInput').files?.[0];
  let p={};try{p=JSON.parse(localStorage.getItem('kayen_app_profile')||'{}')}catch{}
  try{
    const photo=file?await optimizeProfilePhoto(file):(p.photo||null);
    const next={name:$('profileNameInput').value.trim()||'KAYEN',photo};
    localStorage.setItem('kayen_app_profile',JSON.stringify(next));
    loadAppProfile();$('profilePhotoInput').value='';
    alert(file?'Photo de profil optimisée en 512 × 512 px et enregistrée.':'Profil KAYEN enregistré sur cet ordinateur.');
  }catch(e){alert(e.message||'Impossible d’enregistrer cette photo.');}
});
$('removeAppPhoto').addEventListener('click',()=>{let p={};try{p=JSON.parse(localStorage.getItem('kayen_app_profile')||'{}')}catch{}p.photo=null;localStorage.setItem('kayen_app_profile',JSON.stringify(p));$('profilePhotoInput').value='';loadAppProfile();});
loadAppProfile();
// Sélecteur d’émojis
const emojiSet='😀 😃 😄 😁 😆 😅 😂 🙂 🙃 😉 😊 😍 🥰 😘 😎 🤩 🥳 😭 😢 😡 🤔 🙏 👍 👎 👏 🙌 ❤️ 🧡 💛 💚 💙 💜 🤍 💯 🔥 ✨ 🎉 🎁 🛍️ 📦 🚚 💬 ✅ ⭐'.split(' ');
const emojiPanel=$('emojiPanel');
function closeEmojiPanel(){emojiPanel.classList.remove('open');$('emojiButton').setAttribute('aria-expanded','false');}
function openEmojiPanel(){closeAttachMenu();emojiPanel.classList.add('open');$('emojiButton').setAttribute('aria-expanded','true');}
emojiPanel.innerHTML=emojiSet.map(e=>'<button type="button" aria-label="'+e+'">'+e+'</button>').join('');
emojiPanel.querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>{const i=$('messageInput');const start=i.selectionStart??i.value.length,end=i.selectionEnd??i.value.length;i.value=i.value.slice(0,start)+b.textContent+i.value.slice(end);const pos=start+b.textContent.length;i.setSelectionRange(pos,pos);resizeMessageInput();i.focus();closeEmojiPanel();}));
$('emojiButton').setAttribute('aria-haspopup','true');$('emojiButton').setAttribute('aria-expanded','false');
$('emojiButton').addEventListener('click',e=>{e.stopPropagation();emojiPanel.classList.contains('open')?closeEmojiPanel():openEmojiPanel();});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){let closed=false;if(emojiPanel.classList.contains('open')){closeEmojiPanel();closed=true;}if(attachMenu.classList.contains('open')){closeAttachMenu();closed=true;}if(closed){e.preventDefault();$('attachButton').focus();}}});
document.addEventListener('click',e=>{if(emojiPanel.classList.contains('open')&&!emojiPanel.contains(e.target)&&e.target!==$('emojiButton'))closeEmojiPanel();if(attachMenu.classList.contains('open')&&!attachMenu.contains(e.target)&&e.target!==$('attachButton'))closeAttachMenu();});
// Enregistrement vocal : nécessite un navigateur qui sait produire OGG/Opus, format accepté par WhatsApp Cloud API.
let voiceRecorder=null,voiceChunks=[],voiceStream=null;
$('recordButton').addEventListener('click',async()=>{try{if(voiceRecorder&&voiceRecorder.state==='recording'){voiceRecorder.stop();$('recordButton').textContent='🎙';$('recordButton').title='Enregistrer un vocal';return;}if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){notify('Enregistrement audio non disponible dans ce navigateur.');return;}const mime=['audio/ogg;codecs=opus','audio/ogg'].find(t=>MediaRecorder.isTypeSupported(t));if(!mime){notify('Ce navigateur ne produit pas le format OGG/Opus requis par WhatsApp. Vous pouvez joindre un fichier audio compatible.');return;}voiceStream=await navigator.mediaDevices.getUserMedia({audio:true});voiceChunks=[];voiceRecorder=new MediaRecorder(voiceStream,{mimeType:mime});voiceRecorder.ondataavailable=e=>{if(e.data.size)voiceChunks.push(e.data)};voiceRecorder.onstop=async()=>{voiceStream.getTracks().forEach(t=>t.stop());const blob=new Blob(voiceChunks,{type:'audio/ogg'});const f=new File([blob],'message-vocal.ogg',{type:'audio/ogg'});const dt=new DataTransfer();dt.items.add(f);$('fileInput').files=dt.files;renderAttachmentPreview();notify('Message vocal enregistré. Écoutez-le dans l’aperçu puis cliquez sur Envoyer.');};voiceRecorder.start();$('recordButton').textContent='⏹';$('recordButton').title='Arrêter l’enregistrement';notify('Enregistrement en cours… Cliquez sur ⏹ pour arrêter.');}catch(e){notify('Microphone inaccessible : autorisez son utilisation dans le navigateur.');}});

checkLogin();
</script></body></html>`;

async function getCustomerWindow(db, phone) {
  const row = await db.prepare(`SELECT created_at FROM messages WHERE contact_phone=? AND direction='inbound' ORDER BY id DESC LIMIT 1`).bind(phone).first();
  if (!row?.created_at) return { open:false, last_inbound_at:null, remaining_seconds:0 };
  const age = await db.prepare(`SELECT (julianday('now') - julianday(?)) * 86400 AS seconds`).bind(row.created_at).first();
  const seconds = Number(age?.seconds);
  const remaining = Number.isFinite(seconds) ? Math.max(0, 86400-seconds) : 0;
  return { open:Number.isFinite(seconds) && seconds>=0 && seconds<86400, last_inbound_at:row.created_at, remaining_seconds:Math.floor(remaining) };
}
async function hasOpenCustomerWindow(db, phone) {
  return (await getCustomerWindow(db,phone)).open;
}

function metaErrorText(error) {
  const code = Number(error?.code || 0);
  const subcode = error?.error_subcode ? `, sous-code ${error.error_subcode}` : '';
  const detail = String(error?.error_user_msg || error?.message || 'Erreur inconnue de Meta').slice(0, 500);
  if (code === 190) return `Jeton WhatsApp refusé ou expiré (code 190${subcode}). Vérifiez WHATSAPP_TOKEN dans Cloudflare et sa validité dans Meta. Détail : ${detail}`;
  if (code === 10 || code === 200) return `Permissions Meta insuffisantes (code ${code}${subcode}). Vérifiez les autorisations WhatsApp du jeton. Détail : ${detail}`;
  if (code === 100) return `Identifiant ou paramètre WhatsApp invalide (code 100${subcode}). Vérifiez PHONE_NUMBER_ID. Détail : ${detail}`;
  return `Erreur Meta (code ${code || 'inconnu'}${subcode}) : ${detail}`;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url), path = url.pathname, method = request.method;
    if (path === "/" && method === "GET") return html(PAGE);
    if (path === "/webhook" && method === "GET") {
      const mode=url.searchParams.get("hub.mode"), token=url.searchParams.get("hub.verify_token"), challenge=url.searchParams.get("hub.challenge");
      return mode==="subscribe" && env.KAYEN_VERIFY_TOKEN && token===env.KAYEN_VERIFY_TOKEN && challenge!==null
        ? new Response(challenge,{status:200,headers:{"Content-Type":"text/plain","Cache-Control":"no-store"}})
        : new Response("Forbidden",{status:403});
    }
    if (path === "/webhook" && method === "POST") {
      if (!env.DB) return json({error:"D1 database is not connected."},500);
      let payload; try { payload=await request.json(); } catch { return json({error:"Invalid JSON body."},400); }
      try {
        await ensureExtras(env.DB);
        for (const entry of payload.entry||[]) for (const change of entry.changes||[]) {
          const value=change.value||{};
          for (const c of value.contacts||[]) if(c.wa_id) await env.DB.prepare(`INSERT INTO contacts(phone,name) VALUES(?,?) ON CONFLICT(phone) DO UPDATE SET name=COALESCE(excluded.name,contacts.name)`).bind(c.wa_id,c.profile?.name||null).run();
          for (const m of value.messages||[]) {
            const phone=m.from; if(!phone) continue;
            const type=m.type||"unknown"; let text="["+type+"]";
            if(type==="text") text=m.text?.body||""; else if(type==="button") text=m.button?.text||"[button]"; else if(type==="interactive") text=m.interactive?.button_reply?.title||m.interactive?.list_reply?.title||"[interactive]";
            else if(["image","video","audio","document"].includes(type)) text=m[type]?.caption||m[type]?.filename||({image:"Photo reçue",video:"Vidéo reçue",audio:"Message audio reçu",document:"Document reçu"}[type]);
            const mediaId=m[type]?.id||null;
            await env.DB.prepare(`INSERT OR IGNORE INTO contacts(phone) VALUES(?)`).bind(phone).run();
            await env.DB.prepare(`INSERT OR IGNORE INTO messages(whatsapp_message_id,contact_phone,direction,message_type,message_text,status,media_id,context_message_id) VALUES(?,?,'inbound',?,?, 'received',?,?)`).bind(m.id||null,phone,type,text,mediaId,m.context?.id||null).run();
            const settings=await env.DB.prepare(`SELECT setting_key,setting_value FROM inbox_settings WHERE setting_key IN ('welcome_text','welcome_enabled','away_text','away_enabled')`).all();
            const s=Object.fromEntries((settings.results||[]).map(x=>[x.setting_key,x.setting_value]));
            const count=await env.DB.prepare(`SELECT COUNT(*) AS n FROM messages WHERE contact_phone=? AND direction='inbound'`).bind(phone).first();
            const auto=(s.away_enabled==='1'&&s.away_text)?s.away_text:((s.welcome_enabled==='1'&&Number(count?.n||0)===1)?s.welcome_text:'');
            if(auto && env.WHATSAPP_TOKEN && env.PHONE_NUMBER_ID){
              const sent=await fetch(`https://graph.facebook.com/${GRAPH_API_VERSION}/${env.PHONE_NUMBER_ID}/messages`,{method:'POST',headers:{Authorization:`Bearer ${env.WHATSAPP_TOKEN}`,"Content-Type":"application/json"},body:JSON.stringify({messaging_product:"whatsapp",to:phone,type:"text",text:{body:auto}})});
              const sd=await sent.json(); if(sent.ok) await env.DB.prepare(`INSERT INTO messages(whatsapp_message_id,contact_phone,direction,message_type,message_text,status) VALUES(?,?,'outbound','text',?,'sent')`).bind(sd.messages?.[0]?.id||null,phone,auto).run();
            }
          }
          for(const st of value.statuses||[]) if(st.id&&st.status) await env.DB.prepare(`UPDATE messages SET status=? WHERE whatsapp_message_id=?`).bind(st.status,st.id).run();
        }
      } catch(e){console.error("Webhook database error",e);return json({error:"Unable to save webhook event."},500);}
      return new Response("EVENT_RECEIVED",{status:200});
    }
    if(path==="/api/login"&&method==="POST"){
      if(!env.APP_PASSWORD)return json({error:"APP_PASSWORD is not configured."},500);
      let body;try{body=await request.json();}catch{return json({error:"Invalid JSON body."},400);}
      if(body.password!==env.APP_PASSWORD)return json({error:"Mot de passe incorrect."},401);
      const expiry=Date.now()+7*24*60*60*1000, signature=await signSession(expiry,env.APP_PASSWORD);
      return json({success:true},200,{"Set-Cookie":`kayen_session=${expiry}.${signature}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=604800`});
    }
    if(path==="/api/logout"&&method==="POST")return json({success:true},200,{"Set-Cookie":"kayen_session=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0"});
    if(!path.startsWith("/api/"))return json({error:"Not found."},404);
    if(!(await isAuthenticated(request,env)))return json({error:"Accès non autorisé. Connecte-toi."},401);
    if(!env.DB)return json({error:"D1 database is not connected."},500);
    try{await ensureExtras(env.DB);}catch(e){console.error("D1 initialization",e);return json({error:"Impossible de préparer les tables complémentaires D1."},500);}
    const bodyJson=async()=>{try{return await request.json();}catch{return null;}};
    if(path==="/api/me"&&method==="GET")return json({authenticated:true});
    const mediaMatch=path.match(/^\/api\/media\/([A-Za-z0-9_-]+)$/);
    if(mediaMatch&&method==="GET"){
      if(!env.WHATSAPP_TOKEN)return json({error:"WHATSAPP_TOKEN is not configured."},500);
      try{
        const meta=await fetch(`https://graph.facebook.com/${GRAPH_API_VERSION}/${mediaMatch[1]}`,{headers:{Authorization:`Bearer ${env.WHATSAPP_TOKEN}`}});
        const info=await meta.json();if(!meta.ok||!info.url)return json({error:metaErrorText(info.error)},meta.status||502);
        const headers={Authorization:`Bearer ${env.WHATSAPP_TOKEN}`};const range=request.headers.get('Range');if(range)headers.Range=range;
        const file=await fetch(info.url,{headers});if(!file.ok)return json({error:"Média WhatsApp temporairement indisponible."},file.status);
        const outHeaders=new Headers({"Content-Type":file.headers.get("Content-Type")||info.mime_type||"application/octet-stream","Cache-Control":"private, max-age=300","Content-Disposition":"inline"});
        for(const h of ["Content-Length","Content-Range","Accept-Ranges"])if(file.headers.get(h))outHeaders.set(h,file.headers.get(h));
        return new Response(file.body,{status:file.status,headers:outHeaders});
      }catch(e){console.error("WhatsApp media proxy",e);return json({error:"Impossible de récupérer ce média."},502);}
    }
    if(path==="/api/window"&&method==="GET"){
      const phone=String(url.searchParams.get("phone")||"").replace(/\D/g,"");
      if(phone.length<8||phone.length>15)return json({error:"Numéro de contact invalide."},400);
      return json(await getCustomerWindow(env.DB,phone));
    }
    if(path==="/api/templates"&&method==="GET"){
      if(!env.WHATSAPP_TOKEN)return json({error:"WHATSAPP_TOKEN n’est pas configuré."},500);
      const wabaId=env.WHATSAPP_BUSINESS_ACCOUNT_ID||env.WABA_ID;
      if(!wabaId)return json({error:"Configurez WHATSAPP_BUSINESS_ACCOUNT_ID (identifiant du compte WhatsApp Business) dans les variables Cloudflare."},500);
      try{
        const all=[];let next=`https://graph.facebook.com/${GRAPH_API_VERSION}/${wabaId}/message_templates?fields=name,status,language,components&limit=100`;
        while(next&&all.length<500){
          const r=await fetch(next,{headers:{Authorization:`Bearer ${env.WHATSAPP_TOKEN}`}});
          const d=await r.json();
          if(!r.ok)return json({error:metaErrorText(d.error)},r.status);
          all.push(...(d.data||[]));
          next=d.paging?.next||null;
        }
        const templates=all.filter(t=>String(t.status||'').toUpperCase()==='APPROVED')
          .map(t=>({name:t.name,language:t.language,status:t.status,components:t.components||[]}));
        return json({templates});
      }catch(e){console.error("WhatsApp template list error",e);return json({error:"Impossible de récupérer les modèles Meta."},502);}
    }
    if(path==="/api/dashboard"&&method==="GET"){
      const [c,m]=await Promise.all([env.DB.prepare(`SELECT COUNT(*) n FROM contacts`).first(),env.DB.prepare(`SELECT direction,COUNT(*) n FROM messages GROUP BY direction`).all()]);
      const counts=Object.fromEntries((m.results||[]).map(x=>[x.direction,Number(x.n)]));
      const conv=await env.DB.prepare(`SELECT COUNT(DISTINCT contact_phone) n FROM messages`).first();
      return json({contacts:Number(c?.n||0),conversations:Number(conv?.n||0),inbound:counts.inbound||0,outbound:counts.outbound||0});
    }
    if(path==="/api/contacts"&&method==="GET"){
      const r=await env.DB.prepare(`SELECT c.phone,c.name,c.created_at,(SELECT m.message_text FROM messages m WHERE m.contact_phone=c.phone ORDER BY m.id DESC LIMIT 1) last_message,d.email,d.company,d.address,d.status,d.favorite FROM contacts c LEFT JOIN contact_details d ON d.phone=c.phone ORDER BY COALESCE((SELECT MAX(m.id) FROM messages m WHERE m.contact_phone=c.phone),0) DESC,c.created_at DESC`).all();return json({contacts:r.results||[]});
    }
    if(path==="/api/contacts"&&method==="POST"){
      const b=await bodyJson();if(!b)return json({error:"Invalid JSON."},400);const phone=String(b.phone||"").replace(/\D/g,"");const name=String(b.name||"").trim();if(phone.length<8||phone.length>16)return json({error:"Numéro invalide. Ajoutez l'indicatif pays."},400);
      await env.DB.prepare(`INSERT INTO contacts(phone,name) VALUES(?,?) ON CONFLICT(phone) DO UPDATE SET name=COALESCE(excluded.name,contacts.name)`).bind(phone,name||null).run();await env.DB.prepare(`INSERT INTO contact_details(phone,email) VALUES(?,?) ON CONFLICT(phone) DO UPDATE SET email=excluded.email`).bind(phone,String(b.email||"").trim()||null).run();return json({success:true,phone});
    }
    const contactMatch=path.match(/^\/api\/contacts\/([^/]+)$/);
    if(contactMatch){const phone=decodeURIComponent(contactMatch[1]).replace(/\D/g,"");if(method==="PUT"){
      const b=await bodyJson();if(!b)return json({error:"Invalid JSON."},400);if(Object.prototype.hasOwnProperty.call(b,"name"))await env.DB.prepare(`UPDATE contacts SET name=? WHERE phone=?`).bind(String(b.name||"").trim()||null,phone).run();
      const old=await env.DB.prepare(`SELECT email,company,address,status,favorite FROM contact_details WHERE phone=?`).bind(phone).first()||{};
      const v={email:b.email??old.email??null,company:b.company??old.company??null,address:b.address??old.address??null,status:b.status??old.status??'Nouveau',favorite:b.favorite??old.favorite??0};
      await env.DB.prepare(`INSERT INTO contact_details(phone,email,company,address,status,favorite,updated_at) VALUES(?,?,?,?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(phone) DO UPDATE SET email=excluded.email,company=excluded.company,address=excluded.address,status=excluded.status,favorite=excluded.favorite,updated_at=CURRENT_TIMESTAMP`).bind(phone,v.email,v.company,v.address,v.status,Number(v.favorite)?1:0).run();return json({success:true});}
      if(method==="DELETE"){await env.DB.batch([env.DB.prepare(`DELETE FROM messages WHERE contact_phone=?`).bind(phone),env.DB.prepare(`DELETE FROM contact_notes WHERE contact_phone=?`).bind(phone),env.DB.prepare(`DELETE FROM contact_labels WHERE contact_phone=?`).bind(phone),env.DB.prepare(`DELETE FROM contact_details WHERE phone=?`).bind(phone),env.DB.prepare(`DELETE FROM contacts WHERE phone=?`).bind(phone)]);return json({success:true});}}
    if(path==="/api/messages"&&method==="GET"){const phone=url.searchParams.get("phone");if(!phone)return json({error:"Phone is required."},400);const r=await env.DB.prepare(`SELECT id,whatsapp_message_id,contact_phone,direction,message_type,message_text,status,created_at,media_id,context_message_id FROM messages WHERE contact_phone=? ORDER BY id ASC LIMIT 500`).bind(phone).all();return json({messages:r.results||[]});}
    if(path==="/api/read"&&method==="POST"){
      if(!env.WHATSAPP_TOKEN||!env.PHONE_NUMBER_ID)return json({error:"WhatsApp credentials are not configured."},500);
      const b=await bodyJson();const phone=String(b?.phone||"").replace(/\D/g,"");if(!phone)return json({error:"Contact manquant."},400);
      const pending=await env.DB.prepare(`SELECT whatsapp_message_id FROM messages WHERE contact_phone=? AND direction='inbound' AND status!='read' AND whatsapp_message_id IS NOT NULL ORDER BY id DESC LIMIT 30`).bind(phone).all();
      let read=0;for(const row of pending.results||[]){try{const r=await fetch(`https://graph.facebook.com/${GRAPH_API_VERSION}/${env.PHONE_NUMBER_ID}/messages`,{method:'POST',headers:{Authorization:`Bearer ${env.WHATSAPP_TOKEN}`,"Content-Type":"application/json"},body:JSON.stringify({messaging_product:"whatsapp",status:"read",message_id:row.whatsapp_message_id})});if(r.ok){await env.DB.prepare(`UPDATE messages SET status='read' WHERE whatsapp_message_id=?`).bind(row.whatsapp_message_id).run();read++;}else{const e=await r.json().catch(()=>({}));console.warn('WhatsApp read receipt failed',e.error?.message||r.status);}}catch(e){console.warn('WhatsApp read receipt error',e);}}
      return json({success:true,read});
    }
    if(path==="/api/notes"&&method==="GET"){const phone=url.searchParams.get("phone");const r=await env.DB.prepare(`SELECT id,note,created_at FROM contact_notes WHERE contact_phone=? ORDER BY id DESC LIMIT 100`).bind(phone).all();return json({notes:r.results||[]});}
    if(path==="/api/notes"&&method==="POST"){const b=await bodyJson();if(!b?.phone||!String(b.note||"").trim())return json({error:"Contact et note obligatoires."},400);await env.DB.prepare(`INSERT INTO contact_notes(contact_phone,note) VALUES(?,?)`).bind(String(b.phone).replace(/\D/g,""),String(b.note).trim().slice(0,4000)).run();return json({success:true});}
    if(path==="/api/labels"&&method==="GET"){const r=await env.DB.prepare(`SELECT id,name,color FROM labels ORDER BY name`).all();return json({labels:r.results||[]});}
    if(path==="/api/labels"&&method==="POST"){const b=await bodyJson();const name=String(b?.name||"").trim();const color=/^#[0-9a-fA-F]{6}$/.test(b?.color||"")?b.color:'#8d6c50';if(!name)return json({error:"Nom obligatoire."},400);try{await env.DB.prepare(`INSERT INTO labels(name,color) VALUES(?,?)`).bind(name,color).run();}catch{return json({error:"Cette étiquette existe déjà."},409);}return json({success:true});}
    const labelMatch=path.match(/^\/api\/labels\/(\d+)$/);if(labelMatch&&method==="DELETE"){const id=Number(labelMatch[1]);await env.DB.batch([env.DB.prepare(`DELETE FROM contact_labels WHERE label_id=?`).bind(id),env.DB.prepare(`DELETE FROM labels WHERE id=?`).bind(id)]);return json({success:true});}
    if(path==="/api/contact-labels"&&method==="GET"){const phone=url.searchParams.get("phone");const r=await env.DB.prepare(`SELECT l.id,l.name,l.color FROM labels l JOIN contact_labels cl ON cl.label_id=l.id WHERE cl.contact_phone=? ORDER BY l.name`).bind(phone).all();return json({labels:r.results||[]});}
    if(path==="/api/contact-labels"&&(method==="POST"||method==="DELETE")){const b=await bodyJson();const phone=String(b?.phone||"").replace(/\D/g,"");const id=Number(b?.label_id);if(!phone||!id)return json({error:"Contact et étiquette obligatoires."},400);if(method==="POST")await env.DB.prepare(`INSERT OR IGNORE INTO contact_labels(contact_phone,label_id) VALUES(?,?)`).bind(phone,id).run();else await env.DB.prepare(`DELETE FROM contact_labels WHERE contact_phone=? AND label_id=?`).bind(phone,id).run();return json({success:true});}
    if(path==="/api/quick-replies"&&method==="GET"){const r=await env.DB.prepare(`SELECT id,title,body FROM quick_replies ORDER BY title`).all();return json({replies:r.results||[]});}
    if(path==="/api/quick-replies"&&method==="POST"){const b=await bodyJson();const title=String(b?.title||"").trim(),text=String(b?.body||"").trim();if(!title||!text)return json({error:"Titre et message obligatoires."},400);await env.DB.prepare(`INSERT INTO quick_replies(title,body) VALUES(?,?)`).bind(title,text.slice(0,4000)).run();return json({success:true});}
    const replyMatch=path.match(/^\/api\/quick-replies\/(\d+)$/);if(replyMatch&&method==="DELETE"){await env.DB.prepare(`DELETE FROM quick_replies WHERE id=?`).bind(Number(replyMatch[1])).run();return json({success:true});}
    if(path==="/api/settings"&&method==="GET"){const r=await env.DB.prepare(`SELECT setting_key,setting_value FROM inbox_settings`).all();return json(Object.fromEntries((r.results||[]).map(x=>[x.setting_key,x.setting_value])));}
    if(path==="/api/settings"&&method==="PUT"){const b=await bodyJson();if(!b)return json({error:"Invalid JSON."},400);for(const key of ['welcome_text','welcome_enabled','away_text','away_enabled'])if(key in b)await env.DB.prepare(`INSERT INTO inbox_settings(setting_key,setting_value) VALUES(?,?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value`).bind(key,String(b[key]).slice(0,4000)).run();return json({success:true});}
    if(path==="/api/send"&&method==="POST"){
      if(!env.WHATSAPP_TOKEN||!env.PHONE_NUMBER_ID)return json({error:"WhatsApp credentials are not configured."},500);const b=await bodyJson();const to=String(b?.to||"").replace(/\D/g,"");const message=String(b?.message||"").trim();const contextId=String(b?.context_message_id||'').trim();if(!to||!message)return json({error:"Destinataire et message obligatoires."},400);
      if(!(await hasOpenCustomerWindow(env.DB,to)))return json({error:"WhatsApp n’autorise pas l’envoi d’un texte libre à ce contact : il n’a pas envoyé de message au cours des dernières 24 heures. Utilisez le bouton « Modèle » et choisissez un modèle approuvé par Meta. Le contact doit avoir accepté de recevoir vos messages."},409);
      try{const payload={messaging_product:'whatsapp',recipient_type:'individual',to,type:'text',text:{body:message}};if(contextId)payload.context={message_id:contextId};const r=await fetch(`https://graph.facebook.com/${GRAPH_API_VERSION}/${env.PHONE_NUMBER_ID}/messages`,{method:'POST',headers:{Authorization:`Bearer ${env.WHATSAPP_TOKEN}`,'Content-Type':'application/json'},body:JSON.stringify(payload)});const d=await r.json();if(!r.ok){console.error('WhatsApp send rejected',{status:r.status,code:d.error?.code,subcode:d.error?.error_subcode,type:d.error?.type,fbtrace_id:d.error?.fbtrace_id});return json({error:metaErrorText(d.error)},r.status);}const id=d.messages?.[0]?.id||null;await env.DB.prepare(`INSERT OR IGNORE INTO contacts(phone) VALUES(?)`).bind(to).run();await env.DB.prepare(`INSERT INTO messages(whatsapp_message_id,contact_phone,direction,message_type,message_text,status,context_message_id) VALUES(?,?,'outbound','text',?,'sent',?)`).bind(id,to,message,contextId||null).run();return json({success:true,message_id:id});}catch(e){console.error(e);return json({error:'Impossible de contacter WhatsApp.'},502);}}
    if(path==="/api/send-template"&&method==="POST"){
      if(!env.WHATSAPP_TOKEN||!env.PHONE_NUMBER_ID)return json({error:"WhatsApp credentials are not configured."},500);
      const b=await bodyJson();const to=String(b?.to||"").replace(/\D/g,"");const name=String(b?.name||"").trim();const language=String(b?.language||"").trim();
      const components=Array.isArray(b?.components)?b.components:[];
      const parameters=Array.isArray(b?.parameters)?b.parameters.map(v=>String(v??"").trim()):[];
      if(!to||to.length<8||to.length>15||!name||! /^[a-zA-Z0-9_]+$/.test(name)||!language||! /^[a-zA-Z_]+$/.test(language))return json({error:"Destinataire, nom de modèle ou code langue invalide."},400);
      if(components.length>4||parameters.length>20)return json({error:"Trop de variables pour ce modèle."},400);
      const cleanComponents=[];
      for(const c of components){
        const type=String(c?.type||'').toLowerCase();
        if(!['header','body'].includes(type)||!Array.isArray(c.parameters)||c.parameters.length>20)return json({error:"Structure de variables du modèle invalide."},400);
        const vals=c.parameters.map(p=>String(p?.text??'').trim());
        if(vals.some(v=>!v))return json({error:"Toutes les variables du modèle doivent être renseignées."},400);
        cleanComponents.push({type,parameters:vals.map(text=>({type:'text',text}))});
      }
      if(!components.length&&parameters.length)cleanComponents.push({type:"body",parameters:parameters.map(text=>({type:"text",text}))});
      const payload={messaging_product:"whatsapp",recipient_type:"individual",to,type:"template",template:{name,language:{code:language},...(cleanComponents.length?{components:cleanComponents}:{})}};
      try{
        const r=await fetch(`https://graph.facebook.com/${GRAPH_API_VERSION}/${env.PHONE_NUMBER_ID}/messages`,{method:"POST",headers:{Authorization:`Bearer ${env.WHATSAPP_TOKEN}`,"Content-Type":"application/json"},body:JSON.stringify(payload)});
        const d=await r.json();
        if(!r.ok){console.error("WhatsApp template send rejected",{status:r.status,code:d.error?.code,subcode:d.error?.error_subcode,type:d.error?.type,fbtrace_id:d.error?.fbtrace_id});return json({error:metaErrorText(d.error)},r.status);}
        const id=d.messages?.[0]?.id||null;
        const variableSummary=cleanComponents.flatMap(c=>c.parameters.map(p=>p.text));
        const logText=`Modèle WhatsApp : ${name}${variableSummary.length?" — "+variableSummary.join(" | "):""}`;
        await env.DB.prepare(`INSERT OR IGNORE INTO contacts(phone) VALUES(?)`).bind(to).run();
        await env.DB.prepare(`INSERT INTO messages(whatsapp_message_id,contact_phone,direction,message_type,message_text,status) VALUES(?,?,'outbound','template',?,'sent')`).bind(id,to,logText).run();
        return json({success:true,message_id:id,status:"sent"});
      }catch(e){console.error("WhatsApp template send error",e);return json({error:"Impossible de contacter WhatsApp pour envoyer le modèle."},502);}
    }
    if(path==='/api/forward'&&method==='POST'){
      if(!env.WHATSAPP_TOKEN||!env.PHONE_NUMBER_ID)return json({error:'WhatsApp credentials are not configured.'},500);
      const b=await bodyJson();const messageId=Number(b?.message_id);const to=String(b?.to||'').replace(/\D/g,'');
      if(!Number.isInteger(messageId)||messageId<1||to.length<8||to.length>15)return json({error:'Message ou destinataire invalide.'},400);
      const source=await env.DB.prepare(`SELECT message_type,message_text,media_id FROM messages WHERE id=?`).bind(messageId).first();
      if(!source)return json({error:'Message introuvable.'},404);
      if(!(await hasOpenCustomerWindow(env.DB,to)))return json({error:"Transfert impossible : WhatsApp exige une fenêtre de service de 24 heures ouverte pour envoyer ce type de message. Utilisez un modèle approuvé pour reprendre contact."},409);
      let payload;
      if(source.message_type==='text')payload={messaging_product:'whatsapp',recipient_type:'individual',to,type:'text',text:{body:source.message_text||''}};
      else if(['image','video','audio','document'].includes(source.message_type)&&source.media_id){const item={id:source.media_id};if(['image','video','document'].includes(source.message_type)&&source.message_text)item.caption=String(source.message_text).slice(0,1024);if(source.message_type==='document')item.filename=(source.message_text||'document').slice(0,240);payload={messaging_product:'whatsapp',recipient_type:'individual',to,type:source.message_type,[source.message_type]:item};}
      else return json({error:'Ce type de message ne peut pas être transféré automatiquement.'},415);
      try{const r=await fetch(`https://graph.facebook.com/${GRAPH_API_VERSION}/${env.PHONE_NUMBER_ID}/messages`,{method:'POST',headers:{Authorization:`Bearer ${env.WHATSAPP_TOKEN}`,'Content-Type':'application/json'},body:JSON.stringify(payload)});const d=await r.json();if(!r.ok)return json({error:metaErrorText(d.error)},r.status);const id=d.messages?.[0]?.id||null;await env.DB.prepare(`INSERT OR IGNORE INTO contacts(phone) VALUES(?)`).bind(to).run();await env.DB.prepare(`INSERT INTO messages(whatsapp_message_id,contact_phone,direction,message_type,message_text,status,media_id) VALUES(?,?,'outbound',?,?,'sent',?)`).bind(id,to,source.message_type,source.message_text,source.media_id).run();return json({success:true,message_id:id});}catch(e){console.error('Forward failed',e);return json({error:'Impossible de transférer ce message.'},502);}
    }
    if(path==="/api/send-media"&&method==="POST"){
      if(!env.WHATSAPP_TOKEN||!env.PHONE_NUMBER_ID)return json({error:"WhatsApp credentials are not configured."},500);let form;try{form=await request.formData();}catch{return json({error:'Formulaire de fichier invalide.'},400);}const to=String(form.get('to')||'').replace(/\D/g,'');const caption=String(form.get('caption')||'').trim();const contextId=String(form.get('context_message_id')||'').trim();const file=form.get('file');if(!to||!file||typeof file.arrayBuffer!=='function')return json({error:'Destinataire et fichier obligatoires.'},400);if(file.size>16*1024*1024)return json({error:'Fichier trop volumineux (maximum 16 Mo).'},413);
      if(!(await hasOpenCustomerWindow(env.DB,to)))return json({error:"WhatsApp n’autorise pas l’envoi direct de pièces jointes hors de la fenêtre de 24 heures. Envoyez d’abord un modèle WhatsApp approuvé ; le client pourra ensuite répondre et vous pourrez envoyer le fichier."},409);const mime=file.type||'application/octet-stream';const kind=mime.startsWith('image/')?'image':mime.startsWith('video/')?'video':mime.startsWith('audio/')?'audio':'document';const allowed=kind==='image'?['image/jpeg','image/png']:kind==='video'?['video/mp4']:kind==='audio'?['audio/aac','audio/mp4','audio/mpeg','audio/amr','audio/ogg']:['application/pdf','text/plain','text/csv','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation'];if(!allowed.includes(mime))return json({error:'Format non pris en charge. JPG, PNG, MP4, PDF ou document Office.'},415);
      try{const up=new FormData();up.append('messaging_product','whatsapp');up.append('file',file,file.name||'piece-jointe');const ur=await fetch(`https://graph.facebook.com/${GRAPH_API_VERSION}/${env.PHONE_NUMBER_ID}/media`,{method:'POST',headers:{Authorization:`Bearer ${env.WHATSAPP_TOKEN}`},body:up});const ud=await ur.json();if(!ur.ok||!ud.id){console.error('WhatsApp media upload rejected',{status:ur.status,code:ud.error?.code,subcode:ud.error?.error_subcode,type:ud.error?.type,fbtrace_id:ud.error?.fbtrace_id});return json({error:metaErrorText(ud.error)},ur.status||502);}const media={id:ud.id};if(['image','video','document'].includes(kind)&&caption)media.caption=caption;if(kind==='document')media.filename=file.name||'document';const sr=await fetch(`https://graph.facebook.com/${GRAPH_API_VERSION}/${env.PHONE_NUMBER_ID}/messages`,{method:'POST',headers:{Authorization:`Bearer ${env.WHATSAPP_TOKEN}`,'Content-Type':'application/json'},body:JSON.stringify({messaging_product:'whatsapp',recipient_type:'individual',to,type:kind,[kind]:media,...(contextId?{context:{message_id:contextId}}:{})})});const sd=await sr.json();if(!sr.ok){console.error('WhatsApp media send rejected',{status:sr.status,code:sd.error?.code,subcode:sd.error?.error_subcode,type:sd.error?.type,fbtrace_id:sd.error?.fbtrace_id});return json({error:metaErrorText(sd.error)},sr.status);}const id=sd.messages?.[0]?.id||null;await env.DB.prepare(`INSERT OR IGNORE INTO contacts(phone) VALUES(?)`).bind(to).run();await env.DB.prepare(`INSERT INTO messages(whatsapp_message_id,contact_phone,direction,message_type,message_text,status,media_id,context_message_id) VALUES(?,?,'outbound',?,?,'sent',?,?)`).bind(id,to,kind,(file.name||kind)+(caption?' — '+caption:''),ud.id,contextId||null).run();return json({success:true,message_id:id,media_type:kind});}catch(e){console.error('Media send error',e);return json({error:'Impossible d’envoyer ce fichier.'},502);}}
    return json({error:'API route not found.'},404);
  }
};
