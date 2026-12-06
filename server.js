require("dotenv").config();
const express = require("express");
const session = require("express-session");
const Database = require("better-sqlite3");
const crypto = require("crypto");
const path = require("path");
const fs = require("fs");
const WebSocket = require("ws");

const app = express();
const db = new Database("wave-wl.sqlite");
db.pragma("journal_mode = WAL");
db.exec(`
CREATE TABLE IF NOT EXISTS records (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL, data TEXT NOT NULL,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT, actor TEXT, action TEXT,
  target TEXT, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`);

const PORT = process.env.PORT || 3000;
// Serveur Discord unique autorisé pour Wave | WL.
// Le bot peut être présent sur d'autres serveurs : ils ne seront jamais synchronisés.
const TARGET_GUILD_ID = "1541456102699302946";
const ABSENCE_ROLE_ID = "1577476565690753106";
const discordPresence = new Map();
let presenceGatewayReady = false;
// Rôles et membres exclus de l'annuaire Wave WL.
const EXCLUDED_PANEL_ROLE_IDS = new Set([
  "1541456103118741547","1541456103118741546","1541456103118741545",
  "1548762387463671870","1562872231913328664","1570917081824895068",
  "1572661047746236447","1575574298691641517","1576674175039316141",
  "1541531407623397451","1555284269771788431"
]);
const STAFF_ROLE_ORDER = [
  "1541550722032730182","1541584163050622996","1549506224851124315",
  "1541456102699302951","1541456102699302953","1541456103110348821",
  "1541456103110348823","1541456103118741551"
];

const admins = (process.env.ADMIN_DISCORD_IDS || "").split(",").map(x => x.trim()).filter(Boolean);
const staffRoleIds = (process.env.STAFF_ROLE_IDS || "").split(",").map(x => x.trim()).filter(Boolean);
// Seuls ces rôles Discord peuvent être configurés dans la catégorie Gestion.
const MANAGEMENT_ALLOWED_ROLE_IDS = new Set(["1541550722032730182","1541584163050622996","1549506224851124315","1541456102699302951","1541456102699302953","1541456103110348821","1541456103110348823","1541456103118741551"]);

app.use(express.json({limit:"10mb"}));
app.use(session({
  secret: process.env.SESSION_SECRET || "development-only-change-this",
  resave: false, saveUninitialized: false,
  cookie: { httpOnly:true, sameSite:"lax", secure: process.env.NODE_ENV === "production", maxAge: 7*24*3600*1000 }
}));
app.use(express.static(path.join(__dirname, "public")));

app.post("/api/uploads/image", requireLogin, (req,res,next)=>{
  if(hasPermission(req.session.user,"boards.write")||hasPermission(req.session.user,"docs.write"))return next();
  return res.status(403).json({error:"Permission manquante : boards.write ou docs.write"});
}, (req,res) => {
  try {
    const { dataUrl, fileName } = req.body || {};
    const match = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl||""));
    if (!match) return res.status(400).json({error:"Format d'image non pris en charge (PNG, JPG, WEBP ou GIF)."});
    const buffer=Buffer.from(match[2],"base64");
    if (!buffer.length || buffer.length>4*1024*1024) return res.status(413).json({error:"L'image doit faire 4 Mo maximum."});
    const ext=({"image/png":"png","image/jpeg":"jpg","image/webp":"webp","image/gif":"gif"})[match[1]];
    const dir=path.join(__dirname,"public","uploads");
    fs.mkdirSync(dir,{recursive:true});
    const safeName=`${crypto.randomUUID()}.${ext}`;
    fs.writeFileSync(path.join(dir,safeName),buffer,{flag:"wx"});
    audit(req.session.user.id,"Import image tableau",String(fileName||safeName).slice(0,120));
    res.json({url:`/uploads/${safeName}`});
  } catch(e) { console.error("Upload image:",e); res.status(500).json({error:"Impossible d'enregistrer cette image."}); }
});


function audit(actor, action, target) {
  db.prepare("INSERT INTO audit(actor,action,target,created_at) VALUES(?,?,?,?)")
    .run(actor || "system", action, target || "", new Date().toISOString());
}
function requireLogin(req,res,next) {
  if (!req.session.user) return res.status(401).json({error:"Connexion Discord requise"});
  next();
}
function isAdmin(user) { return !!user && (admins.includes(user.id) || user.isAdmin === true); }
function requireAdmin(req,res,next) {
  if (!req.session.user) return res.status(401).json({error:"Connexion requise"});
  if (!isAdmin(req.session.user)) return res.status(403).json({error:"Permission administrateur requise"});
  next();
}
function hasPermission(user, permission) {
  if (isAdmin(user)) return true;
  const roleIds = user?.roles || [];
  const overridesRow=db.prepare("SELECT value FROM settings WHERE key='category_permissions'").get();
  if(overridesRow){
    const overrides=JSON.parse(overridesRow.value||"{}");
    const category=String(permission).split(".")[0];
    if(Object.prototype.hasOwnProperty.call(overrides,category))
      return (overrides[category]||[]).some(id=>roleIds.includes(String(id)));
  }
  const mappings = db.prepare("SELECT data FROM records WHERE kind='roles'").all()
    .map(row => JSON.parse(row.data));
  return mappings.some(mapping =>
    roleIds.includes(mapping.discordId) &&
    (mapping.permissions || []).includes(permission)
  );
}
function requirePermission(permission) {
  return (req,res,next) => {
    if (!req.session.user) return res.status(401).json({error:"Connexion requise"});
    if (!hasPermission(req.session.user, permission))
      return res.status(403).json({error:`Permission manquante : ${permission}`});
    next();
  };
}
function discordConfigured() {
  return process.env.DISCORD_CLIENT_ID && process.env.DISCORD_CLIENT_SECRET && process.env.DISCORD_REDIRECT_URI;
}
async function discordApi(url, token) {
  const r = await fetch("https://discord.com/api/v10" + url, {headers:{Authorization:token}});
  if (!r.ok) throw new Error("Discord API: " + r.status + " " + await r.text());
  return r.json();
}
async function getGuildMember(userId) {
  if (!process.env.DISCORD_BOT_TOKEN) return null;
  return discordApi(`/guilds/${TARGET_GUILD_ID}/members/${userId}`, `Bot ${process.env.DISCORD_BOT_TOKEN}`);
}
function serialize(row) { return {...JSON.parse(row.data), id:row.id, createdAt:row.created_at, updatedAt:row.updated_at}; }
function list(kind) {
  const rows=db.prepare("SELECT * FROM records WHERE kind=? ORDER BY updated_at DESC").all(kind);
  if(kind==="staff"){
    const seen=new Set(), duplicateIds=[];
    for(const row of rows){
      const data=JSON.parse(row.data);
      const discordId=String(data.discordId||data.userId||data.id||"");
      if(!discordId) continue;
      if(seen.has(discordId)) duplicateIds.push(row.id);
      else seen.add(discordId);
    }
    if(duplicateIds.length){
      const remove=db.prepare("DELETE FROM records WHERE id=? AND kind='staff'");
      const tx=db.transaction(ids=>ids.forEach(id=>remove.run(id)));
      tx(duplicateIds);
    }
    return rows.filter(row=>!duplicateIds.includes(row.id)).map(serialize);
  }
  return rows.map(serialize);
}


async function discordDM(userId, content){
  if(!process.env.DISCORD_BOT_TOKEN) throw new Error("DISCORD_BOT_TOKEN manquant.");
  const headers={Authorization:`Bot ${process.env.DISCORD_BOT_TOKEN}`,"Content-Type":"application/json"};
  const channel=await fetch("https://discord.com/api/v10/users/@me/channels",{method:"POST",headers,body:JSON.stringify({recipient_id:String(userId)})});
  if(!channel.ok) throw new Error(`Impossible d'ouvrir le MP Discord (${channel.status}).`);
  const dm=await channel.json();
  const sent=await fetch(`https://discord.com/api/v10/channels/${dm.id}/messages`,{method:"POST",headers,body:JSON.stringify({content,allowed_mentions:{parse:[]}})});
  if(!sent.ok) throw new Error(`Échec d'envoi du MP Discord (${sent.status}).`);
}
async function agendaRecipients(item){
  const roleIds=(item.roleIds||[]).map(String), invited=(item.invitees||item.attendees||[]).map(x=>String(x.id||x.discordId||x));
  const staffIds=new Set(list("staff").map(p=>String(p.discordId||p.userId||p.discordUserId||"")).filter(Boolean));
  const mappings=db.prepare("SELECT data FROM records WHERE kind='roles'").all().map(r=>JSON.parse(r.data));
  const selectedPoleRoleIds=new Set(mappings.filter(r=>(item.poles||[]).some(p=>String(r.pole||"").toLowerCase()===String(p).toLowerCase())).map(r=>String(r.discordId)));
  let members=[],after="0";
  for(let page=0;page<100;page++){
    const batch=await discordApi(`/guilds/${TARGET_GUILD_ID}/members?limit=1000&after=${after}`,`Bot ${process.env.DISCORD_BOT_TOKEN}`);
    members.push(...batch);if(batch.length<1000)break;after=batch[batch.length-1].user.id;
  }
  return members.filter(m=>{
    const id=m.user.id,rs=(m.roles||[]).map(String);
    return invited.includes(id)||(item.allStaff&&staffIds.has(id))||rs.some(r=>roleIds.includes(r)||selectedPoleRoleIds.has(r));
  }).map(m=>m.user.id);
}
async function sendAgendaAnnouncement(item){
  const ids=await agendaRecipients(item),kind=item.type==="event"?"événement":"réunion";
  const when=new Date(item.start).toLocaleString("fr-FR",{dateStyle:"full",timeStyle:"short"});
  const msg=`📢 Nouvelle annonce ${kind} : **${item.title}**\nDate : ${when}${item.location?`\nLieu : ${item.location}`:""}\n\n${item.description||item.objective||""}\n\nWave | WL`;
  let ok=0,failed=0;
  for(const id of ids){try{await discordDM(id,msg);ok++;}catch(e){failed++;console.warn("DM agenda",id,e.message);}}
  audit("system","Annonce agenda envoyée",`${item.title} · ${ok} MP · ${failed} échecs`);
}
async function suspendStaffRoles(memberId){
  if(!process.env.DISCORD_BOT_TOKEN)throw new Error("Bot Discord non configuré.");
  const member=await getGuildMember(memberId);
  if(!member)throw new Error("Membre Discord introuvable.");
  const removed=(member.roles||[]).filter(id=>String(id)!==ABSENCE_ROLE_ID);
  const r=await fetch(`https://discord.com/api/v10/guilds/${TARGET_GUILD_ID}/members/${memberId}`,{method:"PATCH",headers:{Authorization:`Bot ${process.env.DISCORD_BOT_TOKEN}`,"Content-Type":"application/json"},body:JSON.stringify({roles:[ABSENCE_ROLE_ID]})});
  if(!r.ok)throw new Error(`Impossible de retirer les rôles et d'ajouter le rôle Absence (${r.status}) : ${await r.text()}`);
  return removed;
}
async function restoreStaffRoles(memberId,roleIds){
  if(!process.env.DISCORD_BOT_TOKEN)return;
  const member=await getGuildMember(memberId);if(!member)return;
  const roles=[...new Set([...(member.roles||[]).filter(id=>String(id)!==ABSENCE_ROLE_ID),...roleIds.map(String).filter(id=>id!==ABSENCE_ROLE_ID)])];
  const r=await fetch(`https://discord.com/api/v10/guilds/${TARGET_GUILD_ID}/members/${memberId}`,{method:"PATCH",headers:{Authorization:`Bot ${process.env.DISCORD_BOT_TOKEN}`,"Content-Type":"application/json"},body:JSON.stringify({roles})});
  if(!r.ok)throw new Error(`Impossible de restaurer les rôles staff (${r.status}) : ${await r.text()}`);
}


setInterval(async()=>{
  try{
    const rows=db.prepare("SELECT id,data FROM records WHERE kind='agenda'").all();
    for(const row of rows){
      const item=JSON.parse(row.data),start=new Date(item.start||0).getTime(),delta=start-Date.now();
      if(item.cancelled||item.reminderSent||!start||delta>15*60*1000||delta<=0)continue;
      try{
        const ids=await agendaRecipients(item);
        const kind=item.type==="event"?"événement":"réunion";
        const msg=`⏰ Rappel : ${kind} **${item.title}** commence dans 15 minutes.${item.location?`\\nLieu : ${item.location}`:""}\\nWave | WL`;
        let sent=0;for(const id of ids){try{await discordDM(id,msg);sent++;}catch(e){console.warn("Rappel DM",id,e.message);}}
        item.reminderSent=true;item.reminderSentAt=new Date().toISOString();item.reminderSentCount=sent;
        db.prepare("UPDATE records SET data=?,updated_at=? WHERE id=? AND kind='agenda'").run(JSON.stringify(item),new Date().toISOString(),row.id);
        audit("system","Rappel agenda",`${item.title} · ${sent} MP`);
      }catch(e){console.error("Agenda reminder failed:",e.message);}
    }
  }catch(e){console.error("Agenda reminder loop:",e);}
},60*1000);
app.get("/auth/discord", (req,res) => {
  if (!discordConfigured()) return res.status(500).send("Configure DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET et DISCORD_REDIRECT_URI dans .env");
  const state = crypto.randomBytes(18).toString("hex");
  req.session.oauthState = state;
  const params = new URLSearchParams({
    client_id:process.env.DISCORD_CLIENT_ID, redirect_uri:process.env.DISCORD_REDIRECT_URI,
    response_type:"code", scope:"identify", state
  });
  res.redirect("https://discord.com/oauth2/authorize?" + params.toString());
});
app.get("/auth/discord/callback", async (req,res) => {
  try {
    if (!req.query.code || req.query.state !== req.session.oauthState) return res.status(400).send("Connexion invalide : état OAuth incorrect.");
    const body = new URLSearchParams({
      client_id:process.env.DISCORD_CLIENT_ID, client_secret:process.env.DISCORD_CLIENT_SECRET,
      grant_type:"authorization_code", code:req.query.code,
      redirect_uri:process.env.DISCORD_REDIRECT_URI
    });
    const tokenResponse = await fetch("https://discord.com/api/v10/oauth2/token", {
      method:"POST", headers:{"Content-Type":"application/x-www-form-urlencoded"}, body
    });
    if (!tokenResponse.ok) throw new Error("Échec de l'échange OAuth Discord");
    const token = await tokenResponse.json();
    const user = await discordApi("/users/@me", `Bearer ${token.access_token}`);
    let member = null;
    try { member = await getGuildMember(user.id); } catch(e) {}
    const roles = member?.roles || [];
    const hasStaffRole = staffRoleIds.length === 0 || roles.some(r => staffRoleIds.includes(r));
    if (!isAdmin({id:user.id}) && (!member || !hasStaffRole)) {
      return res.status(403).send("Tu ne fais pas partie du staff autorisé de ce serveur Discord.");
    }
    req.session.user = {
      id:user.id, username:user.username, global_name:user.global_name,
      avatar:user.avatar ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png` : null,
      roles, isAdmin:admins.includes(user.id)
    };
    audit(user.id, "Connexion", "Discord");
    res.redirect("/");
  } catch(e) { console.error(e); res.status(500).send("Erreur de connexion Discord. Vérifie la configuration du serveur."); }
});
app.post("/auth/logout", (req,res) => req.session.destroy(() => res.json({ok:true})));
app.get("/api/me", (req,res) => {
  if(req.session.user?.id){
    const row=db.prepare("SELECT id,data FROM records WHERE kind='staff'").all().find(r=>{const d=JSON.parse(r.data);return String(d.discordId||d.userId||d.discordUserId||"")===String(req.session.user.id)});
    if(row){const d=JSON.parse(row.data);d.panelLastSeen=new Date().toISOString();db.prepare("UPDATE records SET data=?,updated_at=? WHERE id=?").run(JSON.stringify(d),d.panelLastSeen,row.id);}
  }
  res.json({user:req.session.user || null, configured:!!discordConfigured()});
});

app.post("/api/staff/alert", requireAdmin, async (req,res) => {
  try {
    if(!process.env.DISCORD_BOT_TOKEN)
      return res.status(503).json({error:"Le bot Discord n'est pas configuré (DISCORD_BOT_TOKEN manquant)."});
    const staffId=String(req.body?.staffId||"");
    const reason=String(req.body?.reason||"").trim();
    if(!staffId || !reason) return res.status(400).json({error:"Le membre et le motif de l'alerte sont obligatoires."});
    if(reason.length>1800) return res.status(400).json({error:"Le motif de l'alerte est trop long (1 800 caractères maximum)."});
    const row=db.prepare("SELECT data FROM records WHERE kind='staff' AND id=?").get(staffId);
    if(!row) return res.status(404).json({error:"Fiche staff introuvable."});
    const member=JSON.parse(row.data);
    const recipientId=String(member.discordId||member.userId||member.discordUserId||"");
    if(!/^\d{17,20}$/.test(recipientId))
      return res.status(400).json({error:"Aucun identifiant Discord valide n'est enregistré pour ce membre."});
    const actor=req.session.user||{};
    const sender=actor.global_name||actor.username||"Un membre de la direction";
    const message=`Bonjour, tu as reçu une nouvelle alerte de la part de ${sender} sur le panel Wave | WL.\n\nMotif : ${reason}`;
    const botToken=`Bot ${process.env.DISCORD_BOT_TOKEN}`;
    const dmResponse=await fetch("https://discord.com/api/v10/users/@me/channels",{
      method:"POST",headers:{"Authorization":botToken,"Content-Type":"application/json"},
      body:JSON.stringify({recipient_id:recipientId})
    });
    if(!dmResponse.ok){
      const detail=await dmResponse.text();
      console.error("Discord create DM failed:",dmResponse.status,detail);
      return res.status(502).json({error:dmResponse.status===403?"Impossible d'ouvrir une conversation privée avec ce membre. Vérifie ses paramètres Discord.":`Discord refuse l'ouverture du message privé (${dmResponse.status}).`});
    }
    const dm=await dmResponse.json();
    const sendResponse=await fetch(`https://discord.com/api/v10/channels/${dm.id}/messages`,{
      method:"POST",headers:{"Authorization":botToken,"Content-Type":"application/json"},
      body:JSON.stringify({content:message,allowed_mentions:{parse:[]}})
    });
    if(!sendResponse.ok){
      const detail=await sendResponse.text();
      console.error("Discord send alert failed:",sendResponse.status,detail);
      return res.status(502).json({error:"Le message privé n'a pas pu être envoyé sur Discord."});
    }
    audit(actor.id,"Alerte staff envoyée",`${recipientId} · ${reason.slice(0,160)}`);
    res.json({ok:true,message:"Alerte envoyée en message privé Discord."});
  } catch(e) {
    console.error("Staff alert error:",e);
    res.status(500).json({error:"Une erreur est survenue pendant l'envoi de l'alerte."});
  }
});

app.post("/api/staff/message", requireAdmin, async (req,res)=>{
  try{
    const ids=[...new Set((req.body?.staffIds||[]).map(String))],message=String(req.body?.message||"").trim();
    if(!ids.length||!message)return res.status(400).json({error:"Sélectionne au moins un membre et rédige un message."});
    if(message.length>1800)return res.status(400).json({error:"Le message dépasse 1 800 caractères."});
    const people=list("staff"),selected=people.filter(p=>ids.includes(String(p.id))||ids.includes(String(p.discordId||p.userId||p.discordUserId||"")));
    if(!selected.length)return res.status(404).json({error:"Aucun membre du staff correspondant."});
    const sender=req.session.user?.global_name||req.session.user?.username||"La direction";
    let sent=0,failed=0;const errors=[];
    for(const p of selected){const uid=String(p.discordId||p.userId||p.discordUserId||"");try{if(!/^\d{17,20}$/.test(uid))throw new Error("ID Discord invalide");await discordDM(uid,`Bonjour ${p.name||p.username||""},\n\n${message}\n\n— ${sender} · Wave | WL`);sent++;}catch(e){failed++;errors.push(`${p.name||p.username||uid}: ${e.message}`)}}
    audit(req.session.user.id,"Message staff envoyé",`${sent}/${selected.length} MP · ${message.slice(0,120)}`);
    res.json({ok:true,sent,failed,errors});
  }catch(e){console.error("Message staff:",e);res.status(500).json({error:"Impossible d'envoyer les messages."})}
});
app.get("/api/category-permissions",requireAdmin,(req,res)=>{
  const row=db.prepare("SELECT value FROM settings WHERE key='category_permissions'").get();const permissions=row?JSON.parse(row.value):{};for(const key of Object.keys(permissions))permissions[key]=(permissions[key]||[]).filter(id=>MANAGEMENT_ALLOWED_ROLE_IDS.has(String(id)));res.json(permissions);
});
app.put("/api/category-permissions",requireAdmin,(req,res)=>{
  const allowed=["staff","reglement","roles","agenda","boards","notes","suggestions","forms","followup","reports","integration","hr","logs","docs"];
  const safe={};for(const key of allowed)if(Array.isArray(req.body?.[key]))safe[key]=[...new Set(req.body[key].map(String).filter(x=>/^\d{17,20}$/.test(x)&&MANAGEMENT_ALLOWED_ROLE_IDS.has(x)))];
  db.prepare("INSERT INTO settings(key,value) VALUES('category_permissions',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(JSON.stringify(safe));
  audit(req.session.user.id,"Permissions des catégories modifiées",Object.keys(safe).join(", "));res.json({ok:true});
});
app.get("/api/activity/me",requireLogin,(req,res)=>{
  const rows=db.prepare("SELECT created_at,action FROM audit WHERE actor=? ORDER BY id DESC LIMIT 500").all(String(req.session.user.id));
  const days=[];for(let i=13;i>=0;i--){const d=new Date();d.setHours(0,0,0,0);d.setDate(d.getDate()-i);const key=d.toISOString().slice(0,10);days.push({date:key,label:d.toLocaleDateString("fr-FR",{day:"2-digit",month:"2-digit"}),count:rows.filter(r=>String(r.created_at).slice(0,10)===key).length});}
  res.json({days,total:rows.length,actions:rows.slice(0,20)});
});

app.get("/api/reglement/acknowledgements", requireAdmin, (req,res)=>{
  const rows=db.prepare("SELECT data FROM records WHERE kind='reglement_ack' ORDER BY updated_at DESC").all().map(r=>JSON.parse(r.data));
  const staff=list("staff"),byId=new Map(staff.map(s=>[String(s.discordId||s.userId||s.id),s]));
  res.json(rows.map(x=>({...x,staff:byId.get(String(x.userId))||null})));
});
app.get("/api/reglement/ack", requireLogin, (req,res) => {
  const rows=db.prepare("SELECT data FROM records WHERE kind='reglement_ack'").all();
  const acknowledged=rows.some(row=>String(JSON.parse(row.data).userId)===String(req.session.user.id));
  res.json({acknowledged,count:rows.length});
});
app.post("/api/reglement/ack", requireLogin, (req,res) => {
  const user=req.session.user, id=`reglement_ack_${user.id}`, now=new Date().toISOString();
  const data={userId:String(user.id),username:user.username||user.global_name||"Membre",acknowledgedAt:now};
  db.prepare("INSERT INTO records (id,kind,data,created_at,updated_at) VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at")
    .run(id,"reglement_ack",JSON.stringify(data),now,now);
  audit(user.id,"Validation du règlement staff","Règlement du Staff");
  const count=db.prepare("SELECT COUNT(*) AS count FROM records WHERE kind='reglement_ack'").get().count;
  res.json({ok:true,acknowledged:true,count});
});


app.get("/api/discord/roles", requireLogin, async (req,res) => {
  try {
    if (!process.env.DISCORD_BOT_TOKEN) return res.json([]);
    const roles = await discordApi(`/guilds/${TARGET_GUILD_ID}/roles`, `Bot ${process.env.DISCORD_BOT_TOKEN}`);
    const order=new Map(STAFF_ROLE_ORDER.map((id,index)=>[id,index]));
    res.json(roles.filter(r=>!EXCLUDED_PANEL_ROLE_IDS.has(r.id)).sort((a,b)=>{
      const ai=order.has(a.id)?order.get(a.id):9999,bi=order.has(b.id)?order.get(b.id):9999;
      return ai!==bi?ai-bi:b.position-a.position;
    }).map(r=>({id:r.id,name:r.name,color:r.color,position:r.position,permissions:r.permissions})));
  } catch(e) { res.status(502).json({error:"Impossible de récupérer les rôles Discord"}); }
});

app.get("/api/discord/commands",requireLogin,async(req,res)=>{
  try{
    if(!process.env.DISCORD_BOT_TOKEN||!process.env.DISCORD_CLIENT_ID)return res.status(503).json({error:"Bot ou identifiant d'application Discord non configuré."});
    const commands=await discordApi(`/applications/${process.env.DISCORD_CLIENT_ID}/guilds/${TARGET_GUILD_ID}/commands`,`Bot ${process.env.DISCORD_BOT_TOKEN}`);
    res.json(commands.map(c=>({id:c.id,name:c.name,description:c.description||"",options:c.options||[],type:c.type||1})));
  }catch(e){console.error("Discord commands:",e);res.status(502).json({error:"Impossible de récupérer les commandes Discord enregistrées."})}
});
app.get("/api/discord/channels", requireLogin, async (req,res)=>{
  try{
    if(!process.env.DISCORD_BOT_TOKEN)return res.status(503).json({error:"Bot Discord non configuré."});
    const channels=await discordApi(`/guilds/${TARGET_GUILD_ID}/channels`,`Bot ${process.env.DISCORD_BOT_TOKEN}`);
    res.json(channels.filter(c=>c.type===0||c.type===5).map(c=>({id:c.id,name:c.name,type:c.type})).sort((a,b)=>a.name.localeCompare(b.name,"fr")));
  }catch(e){console.error("Discord channels:",e);res.status(502).json({error:"Impossible de charger les salons Discord."});}
});
app.post("/api/discord/embed", requireAdmin, async (req,res)=>{
  try{
    const {channel,title,description,color,image,roleId}=req.body||{};
    if(!channel||!title?.trim()||!description?.trim())return res.status(400).json({error:"Salon, titre et description obligatoires."});
    const channels=await discordApi(`/guilds/${TARGET_GUILD_ID}/channels`,`Bot ${process.env.DISCORD_BOT_TOKEN}`);
    if(!channels.some(c=>c.id===String(channel)&&(c.type===0||c.type===5)))return res.status(400).json({error:"Salon Discord invalide."});
    const hex=String(color||"#1687ff").replace("#",""),number=/^[0-9a-f]{6}$/i.test(hex)?parseInt(hex,16):0x1687ff;
    const embed={title:String(title).slice(0,256),description:String(description).slice(0,4000),color:number};
    if(image&&/^https?:\/\//i.test(image))embed.image={url:image};
    const payload={embeds:[embed],allowed_mentions:roleId?{parse:[],roles:[String(roleId)]}:{parse:[]}};
    if(roleId)payload.content=`<@&${roleId}>`;
    const r=await fetch(`https://discord.com/api/v10/channels/${channel}/messages`,{method:"POST",headers:{Authorization:`Bot ${process.env.DISCORD_BOT_TOKEN}`,"Content-Type":"application/json"},body:JSON.stringify(payload)});
    if(!r.ok){const detail=await r.text();console.error("Embed Discord:",r.status,detail);return res.status(502).json({error:`Discord refuse la publication (${r.status}).`});}
    audit(req.session.user.id,"Publication Embed",`${channel} · ${title}`);res.json({ok:true});
  }catch(e){console.error("Embed publish:",e);res.status(500).json({error:e.message||"Erreur publication Embed."});}
});
app.post("/api/staff/convocation", requireAdmin, async (req,res)=>{
  try{
    const id=String(req.body?.staffId||""),reason=String(req.body?.reason||"").trim();
    const row=db.prepare("SELECT data FROM records WHERE kind='staff' AND id=?").get(id);
    if(!row||!reason)return res.status(400).json({error:"Membre ou motif manquant."});
    const p=JSON.parse(row.data),uid=String(p.discordId||p.userId||p.discordUserId||"");
    if(!/^\d{17,20}$/.test(uid))return res.status(400).json({error:"Identifiant Discord du membre invalide."});
    await discordDM(uid,`Bonjour ${p.name||p.username||""}, tu as reçu une convocation de la part de ${req.session.user.global_name||req.session.user.username} sur le panel Wave | WL.\n\nMotif : ${reason}`);
    audit(req.session.user.id,"Convocation envoyée",`${uid} · ${reason.slice(0,120)}`);res.json({ok:true});
  }catch(e){res.status(502).json({error:e.message||"Échec de l'envoi du MP."});}
});
app.get("/api/discord/online-staff", requireLogin, (req,res)=>{
  const staff=list("staff");
  const online=staff.map(p=>{
    const id=String(p.discordId||p.userId||p.discordUserId||"");
    const presence=discordPresence.get(id);
    return presence&&["online","idle","dnd"].includes(presence.status)?{id,name:p.name||p.username||presence.username||id,status:presence.status}:null;
  }).filter(Boolean);
  res.json({available:presenceGatewayReady,members:online});
});
app.get("/api/discord/members", requireLogin, async (req,res) => {
  try {
    if (!process.env.DISCORD_BOT_TOKEN) return res.status(503).json({error:"Bot Discord non configuré"});
    let all=[], after="0";
    for(let i=0;i<100;i++){
      const batch=await discordApi(`/guilds/${TARGET_GUILD_ID}/members?limit=1000&after=${after}`,`Bot ${process.env.DISCORD_BOT_TOKEN}`);
      all=all.concat(batch); if(batch.length<1000) break; after=batch[batch.length-1].user.id;
    }
    res.json(all.filter(m=>!(m.roles||[]).some(id=>EXCLUDED_PANEL_ROLE_IDS.has(id))).map(m=>({id:m.user.id,username:m.user.username,displayName:m.nick||m.user.global_name||m.user.username,
      avatar:m.user.avatar?`https://cdn.discordapp.com/avatars/${m.user.id}/${m.user.avatar}.png`:null,roles:(m.roles||[]).filter(id=>!EXCLUDED_PANEL_ROLE_IDS.has(id))})));
  } catch(e) { res.status(502).json({error:"Erreur de synchronisation Discord"}); }
});


// Retire automatiquement de la base les fiches staff et associations liées aux rôles exclus.
app.post("/api/admin/purge-panel-excluded-roles", requireAdmin, async (req,res) => {
  try {
    if (!process.env.DISCORD_BOT_TOKEN) return res.status(503).json({error:"Bot Discord non configuré"});
    let members=[],after="0";
    for(let page=0;page<100;page++){
      const batch=await discordApi(`/guilds/${TARGET_GUILD_ID}/members?limit=1000&after=${after}`,`Bot ${process.env.DISCORD_BOT_TOKEN}`);
      members=members.concat(batch); if(batch.length<1000) break; after=batch[batch.length-1].user.id;
    }
    const excludedUsers=new Set(members.filter(m=>(m.roles||[]).some(id=>EXCLUDED_PANEL_ROLE_IDS.has(id))).map(m=>m.user.id));
    const staffRows=db.prepare("SELECT id,data FROM records WHERE kind='staff'").all();
    const staffRemove=staffRows.filter(row=>{
      const d=JSON.parse(row.data),id=String(d.discordId||d.userId||d.id||"");
      return excludedUsers.has(id)||(d.roles||[]).some(r=>EXCLUDED_PANEL_ROLE_IDS.has(typeof r==="string"?r:String(r.id||r.discordId||"")));
    });
    const roleRows=db.prepare("SELECT id,data FROM records WHERE kind='roles'").all();
    const roleRemove=roleRows.filter(row=>EXCLUDED_PANEL_ROLE_IDS.has(String(JSON.parse(row.data).discordId||"")));
    const del=db.prepare("DELETE FROM records WHERE id=?");
    const tx=db.transaction(()=>{staffRemove.forEach(r=>del.run(r.id));roleRemove.forEach(r=>del.run(r.id));});
    tx();
    audit(req.session.user.id,"Nettoyage rôles exclus",`${staffRemove.length} fiches staff et ${roleRemove.length} associations supprimées`);
    res.json({ok:true,removedStaff:staffRemove.length,removedRoles:roleRemove.length});
  } catch(e){console.error("Nettoyage rôles exclus:",e);res.status(502).json({error:"Impossible de nettoyer les rôles exclus depuis Discord"});}
});

// Nettoyage ciblé des membres du serveur Discord à exclure du panel Wave WL.
const EXCLUDED_GUILD_ID = "1350435537000861819";
app.post("/api/admin/purge-excluded-guild", requireAdmin, async (req,res) => {
  try {
    if (!process.env.DISCORD_BOT_TOKEN) return res.status(503).json({error:"Bot Discord non configuré"});
    let members=[], after="0";
    for(let page=0;page<100;page++) {
      const batch=await discordApi(`/guilds/${EXCLUDED_GUILD_ID}/members?limit=1000&after=${after}`,`Bot ${process.env.DISCORD_BOT_TOKEN}`);
      members=members.concat(batch);
      if(batch.length<1000) break;
      after=batch[batch.length-1].user.id;
    }
    const memberIds=new Set(members.map(m=>m.user.id));
    const staffRows=db.prepare("SELECT id,data FROM records WHERE kind='staff'").all();
    const remove=staffRows.filter(row=>memberIds.has(String(JSON.parse(row.data).discordId||JSON.parse(row.data).id||row.id)));
    const del=db.prepare("DELETE FROM records WHERE id=? AND kind='staff'");
    const tx=db.transaction(rows=>rows.forEach(row=>del.run(row.id)));
    tx(remove);
    audit(req.session.user.id,"Nettoyage ciblé",`${remove.length} membres du serveur Discord ${EXCLUDED_GUILD_ID} retirés du staff Wave WL`);
    res.json({ok:true,guildId:EXCLUDED_GUILD_ID,matched:memberIds.size,removed:remove.length});
  } catch(e) {
    console.error("Nettoyage serveur Discord exclu:",e);
    res.status(502).json({error:"Impossible de lire les membres du serveur à exclure. Vérifie que le bot est présent sur ce serveur et dispose de l'intent Server Members."});
  }
});


// Retire du panel les fiches Staff des membres portant au moins un des rôles exclus.
const EXCLUDED_STAFF_ROLE_IDS = new Set(["1575574298691641517", "1548762387463671870", "1562872231913328664", "1576674175039316141", "1570917081824895068", "1541531407623397451"]);
app.post("/api/admin/purge-staff-roles", requireAdmin, async (req,res) => {
  try {
    if (!process.env.DISCORD_BOT_TOKEN) return res.status(503).json({error:"Bot Discord non configuré"});
    let members=[], after="0";
    for(let page=0;page<100;page++) {
      const batch=await discordApi(`/guilds/${TARGET_GUILD_ID}/members?limit=1000&after=${after}`,`Bot ${process.env.DISCORD_BOT_TOKEN}`);
      members=members.concat(batch);
      if(batch.length<1000) break;
      after=batch[batch.length-1].user.id;
    }
    const excludedUserIds=new Set(
      members.filter(member=>(member.roles||[]).some(roleId=>EXCLUDED_STAFF_ROLE_IDS.has(roleId)))
        .map(member=>member.user.id)
    );
    const staffRows=db.prepare("SELECT id,data FROM records WHERE kind='staff'").all();
    const remove=staffRows.filter(row=>{
      const data=JSON.parse(row.data);
      const userId=String(data.discordId||data.id||row.id);
      return excludedUserIds.has(userId);
    });
    const del=db.prepare("DELETE FROM records WHERE id=? AND kind='staff'");
    const tx=db.transaction(rows=>rows.forEach(row=>del.run(row.id)));
    tx(remove);
    audit(req.session.user.id,"Nettoyage par rôles Discord",`${remove.length} fiches Staff retirées pour les rôles exclus du serveur 1541456102699302946`);
    res.json({ok:true,guildId:"1541456102699302946",roleIds:[...EXCLUDED_STAFF_ROLE_IDS],matched:excludedUserIds.size,removed:remove.length});
  } catch(e) {
    console.error("Nettoyage par rôles Discord:",e);
    res.status(502).json({error:"Impossible de lire les membres et leurs rôles sur le serveur Wave WL. Vérifie la présence du bot et l'intent Server Members."});
  }
});

app.get("/api/records/:kind", (req,res,next) => {
  const permission = `${req.params.kind}.read`;
  requirePermission(permission)(req,res,next);
}, (req,res) => {
  const items=list(req.params.kind);
  const user=req.session.user||{}, userRoles=(user.roles||[]).map(String);
  if(req.params.kind==="notes"){
    return res.json(items.filter(note=>String(note.ownerId||note.authorId||"")===String(user.id)||(note.sharedWithRoleIds||[]).some(id=>userRoles.includes(String(id)))||(note.sharedWithUserIds||[]).map(String).includes(String(user.id))));
  }
  if(req.params.kind==="docs"){
    const mappings=db.prepare("SELECT data FROM records WHERE kind='roles'").all().map(r=>JSON.parse(r.data));
    return res.json(items.filter(doc=>{
      if(isAdmin(user)||String(doc.authorId||"")===String(user.id))return true;
      const visibility=doc.visibility||{};
      if(visibility.type==="all")return true;
      if(visibility.type==="members")return (visibility.memberIds||[]).map(String).includes(String(user.id));
      if(visibility.type==="roles")return (visibility.roleIds||[]).some(id=>userRoles.includes(String(id)));
      if(visibility.type==="poles")return mappings.some(m=>userRoles.includes(String(m.discordId))&&(visibility.poles||[]).includes(String(m.pole||"")));
      return false;
    }));
  }
  if(req.params.kind==="forms"){
    return res.json(items.filter(form=>!form.targetRoleId||userRoles.includes(String(form.targetRoleId))||String(form.authorId||"")===String(user.id)||isAdmin(user)));
  }
  if(req.params.kind!=="boards") return res.json(items);
  const mappings=db.prepare("SELECT data FROM records WHERE kind='roles'").all().map(row=>JSON.parse(row.data));
  const visible=items.filter(board=>{
    if(!board.access || isAdmin(user)) return true;
    const access=board.access;
    if(access.type==="personal") return String(board.ownerId||"")===String(user.id);
    if(access.type==="pole") return (access.roleIds||[]).some(id=>userRoles.includes(String(id)));
    if(access.type==="roles") return (access.roleIds||[]).some(id=>userRoles.includes(String(id)));
    if(access.type==="shared") return String(board.ownerId||"")===String(user.id)||(access.memberIds||[]).map(String).includes(String(user.id));
    return false;
  });
  res.json(visible);
});

function canManageOwnReport(user, report){
  return !!user && (isAdmin(user) || String(report.authorId||"")===String(user.id) || (!!report.author && String(report.author)===String(user.username||"")));
}
app.put("/api/my-reports/:id", requireLogin, (req,res)=>{
  const row=db.prepare("SELECT data FROM records WHERE id=? AND kind='reports'").get(req.params.id);
  if(!row)return res.status(404).json({error:"Compte rendu introuvable."});
  const existing=JSON.parse(row.data),user=req.session.user||{};
  if(!canManageOwnReport(user,existing))return res.status(403).json({error:"Tu peux modifier uniquement tes propres comptes rendus."});
  const incoming=req.body||{};
  const updated={...existing,title:String(incoming.title||existing.title||"Compte rendu"),week:String(incoming.week||existing.week||""),answers:incoming.answers&&typeof incoming.answers==="object"?incoming.answers:(existing.answers||{}),summary:String(incoming.summary??existing.summary??"")};
  db.prepare("UPDATE records SET data=?,updated_at=? WHERE id=? AND kind='reports'").run(JSON.stringify(updated),new Date().toISOString(),req.params.id);
  audit(user.id,"Modification","reports:"+req.params.id);
  res.json({ok:true});
});
app.delete("/api/my-reports/:id", requireLogin, (req,res)=>{
  const row=db.prepare("SELECT data FROM records WHERE id=? AND kind='reports'").get(req.params.id);
  if(!row)return res.status(404).json({error:"Compte rendu introuvable."});
  const report=JSON.parse(row.data),user=req.session.user||{};
  if(!canManageOwnReport(user,report))return res.status(403).json({error:"Tu peux supprimer uniquement tes propres comptes rendus."});
  db.prepare("DELETE FROM records WHERE id=? AND kind='reports'").run(req.params.id);
  audit(user.id,"Suppression","reports:"+req.params.id);
  res.json({ok:true});
});


app.put("/api/my-absences/:id", requireLogin, (req,res)=>{
 const row=db.prepare("SELECT data FROM records WHERE id=? AND kind='followup'").get(req.params.id);
 if(!row)return res.status(404).json({error:"Absence introuvable."});
 const existing=JSON.parse(row.data),user=req.session.user||{};
 if(existing.category!=="absence")return res.status(400).json({error:"Cette demande n'est pas une absence."});
 if(!isAdmin(user)&&String(existing.authorId||existing.memberId||"")!==String(user.id))return res.status(403).json({error:"Tu peux modifier uniquement tes propres demandes."});
 const {startDate,endDate,reason}=req.body||{};
 if(!startDate||!endDate||endDate<startDate)return res.status(400).json({error:"Dates d'absence invalides."});
 const updated={...existing,startDate,endDate,reason:String(reason||"")};
 db.prepare("UPDATE records SET data=?,updated_at=? WHERE id=? AND kind='followup'").run(JSON.stringify(updated),new Date().toISOString(),req.params.id);
 audit(user.id,"Modification absence",req.params.id);res.json({ok:true});
});
app.post("/api/my-absences/:id/cancel", requireLogin, (req,res)=>{
 const row=db.prepare("SELECT data FROM records WHERE id=? AND kind='followup'").get(req.params.id);
 if(!row)return res.status(404).json({error:"Absence introuvable."});
 const existing=JSON.parse(row.data),user=req.session.user||{};
 if(existing.category!=="absence")return res.status(400).json({error:"Cette demande n'est pas une absence."});
 if(!isAdmin(user)&&String(existing.authorId||existing.memberId||"")!==String(user.id))return res.status(403).json({error:"Tu peux annuler uniquement tes propres demandes."});
 if(existing.status==="Annulée")return res.status(409).json({error:"Cette absence est déjà annulée."});
 const updated={...existing,status:"Annulée",decision:`Annulée par ${user.username||"le membre"}`};
 db.prepare("UPDATE records SET data=?,updated_at=? WHERE id=? AND kind='followup'").run(JSON.stringify(updated),new Date().toISOString(),req.params.id);
 audit(user.id,"Annulation absence",req.params.id);res.json({ok:true});
});
app.delete("/api/my-absences/:id", requireLogin, (req,res)=>{
 const row=db.prepare("SELECT data FROM records WHERE id=? AND kind='followup'").get(req.params.id);
 if(!row)return res.status(404).json({error:"Absence introuvable."});
 const existing=JSON.parse(row.data),user=req.session.user||{};
 if(existing.category!=="absence")return res.status(400).json({error:"Cette demande n'est pas une absence."});
 if(!isAdmin(user)&&String(existing.authorId||existing.memberId||"")!==String(user.id))return res.status(403).json({error:"Tu peux supprimer uniquement tes propres demandes."});
 db.prepare("DELETE FROM records WHERE id=? AND kind='followup'").run(req.params.id);
 audit(user.id,"Suppression absence",req.params.id);res.json({ok:true});
});


app.post("/api/uploads/suggestion-image", requireLogin, requirePermission("suggestions.write"), (req,res)=>{
  try{
    const {dataUrl,fileName}=req.body||{};
    const match=/^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl||""));
    if(!match)return res.status(400).json({error:"Format d'image non pris en charge (PNG, JPG, WEBP ou GIF)."});
    const buffer=Buffer.from(match[2],"base64");
    if(!buffer.length||buffer.length>5*1024*1024)return res.status(413).json({error:"Chaque image doit faire 5 Mo maximum."});
    const ext=({"image/png":"png","image/jpeg":"jpg","image/webp":"webp","image/gif":"gif"})[match[1]];
    const dir=path.join(__dirname,"public","uploads","suggestions");fs.mkdirSync(dir,{recursive:true});
    const name=`${crypto.randomUUID()}.${ext}`;fs.writeFileSync(path.join(dir,name),buffer,{flag:"wx"});
    audit(req.session.user.id,"Image suggestion",String(fileName||name).slice(0,120));
    res.json({url:`/uploads/suggestions/${name}`});
  }catch(e){console.error("Suggestion image upload:",e);res.status(500).json({error:"Impossible d'enregistrer cette image."});}
});
app.post("/api/suggestions/:id/vote", requireLogin, requirePermission("suggestions.read"), (req,res)=>{
  const row=db.prepare("SELECT data FROM records WHERE id=? AND kind='suggestions'").get(req.params.id);
  if(!row)return res.status(404).json({error:"Suggestion introuvable."});
  const data=JSON.parse(row.data),votes=Array.isArray(data.votes)?data.votes:[];
  const index=votes.findIndex(v=>String(v.userId)===String(req.session.user.id));
  if(index>=0)votes.splice(index,1);else votes.push({userId:req.session.user.id,username:req.session.user.username||"Membre",createdAt:new Date().toISOString()});
  data.votes=votes;db.prepare("UPDATE records SET data=?,updated_at=? WHERE id=? AND kind='suggestions'").run(JSON.stringify(data),new Date().toISOString(),req.params.id);
  audit(req.session.user.id,index>=0?"Retrait vote suggestion":"Vote suggestion",req.params.id);
  res.json({ok:true,votes:votes.length});
});
app.put("/api/suggestions/:id/status", requireAdmin, (req,res)=>{
  const allowed=["Ouverte","En attente","Acceptée","Refusée","Réalisée"];
  if(!allowed.includes(req.body?.status))return res.status(400).json({error:"Statut invalide."});
  const row=db.prepare("SELECT data FROM records WHERE id=? AND kind='suggestions'").get(req.params.id);
  if(!row)return res.status(404).json({error:"Suggestion introuvable."});
  const data=JSON.parse(row.data);data.status=req.body.status;
  db.prepare("UPDATE records SET data=?,updated_at=? WHERE id=? AND kind='suggestions'").run(JSON.stringify(data),new Date().toISOString(),req.params.id);
  audit(req.session.user.id,"Statut suggestion",`${req.params.id}:${req.body.status}`);res.json({ok:true});
});

app.post("/api/records/:kind", (req,res,next) => {
  if (req.params.kind === "roles") return requireAdmin(req,res,next);
  const permission = `${req.params.kind}.write`;
  requirePermission(permission)(req,res,next);
}, async (req,res) => {
  const data=req.body||{};
  // Évite les doublons lors des ajouts manuels/synchronisations Discord.
  if (req.params.kind === "staff") {
    const discordId=String(data.discordId||data.userId||data.id||"");
    if (discordId) {
      const existing=db.prepare("SELECT * FROM records WHERE kind='staff'").all()
        .find(row=>{const saved=JSON.parse(row.data);return String(saved.discordId||saved.userId||saved.id||"")===discordId;});
      if(existing) return res.status(200).json(serialize(existing));
    }
  }
  if (req.params.kind === "roles" && data.discordId) {
    const existing=db.prepare("SELECT * FROM records WHERE kind='roles'").all()
      .find(row=>String(JSON.parse(row.data).discordId||"")===String(data.discordId));
    if(existing) return res.status(409).json({error:"Ce rôle Discord possède déjà une association."});
  }
  if(req.params.kind==="followup" && data.category==="sanction"){
    if(data.rank==="Niveau 1"){
      const active=db.prepare("SELECT data FROM records WHERE kind='followup'").all().map(r=>JSON.parse(r.data));
      const exists=active.some(x=>x.category==="sanction"&&String(x.memberId)===String(data.memberId)&&x.rank==="Niveau 1"&&x.status!=="Retirée"&&(!x.expiresAt||new Date(x.expiresAt+"T23:59:59").getTime()>Date.now()));
      if(exists)return res.status(409).json({error:"Ce membre possède déjà un avertissement Niveau 1 actif. Attends son expiration ou retire-le avant d'en ajouter un autre."});
    }
    if(data.type==="Absence"){
      const staffRow=db.prepare("SELECT data FROM records WHERE kind='staff' AND id=?").get(String(data.memberId));
      const staffData=staffRow?JSON.parse(staffRow.data):{};
      data.memberDiscordId=String(data.memberDiscordId||staffData.discordId||staffData.userId||staffData.discordUserId||data.memberId);
      try{data.removedRoleIds=await suspendStaffRoles(data.memberDiscordId);data.absenceRolesRemoved=true;}
      catch(e){return res.status(502).json({error:`Sanction non enregistrée : ${e.message}`});}
    }
  }
  const id=crypto.randomUUID(), now=new Date().toISOString();
  db.prepare("INSERT INTO records(id,kind,data,created_at,updated_at) VALUES(?,?,?,?,?)")
    .run(id,req.params.kind,JSON.stringify(data),now,now);
  audit(req.session.user.id,"Création",req.params.kind+":"+id);
  if(req.params.kind==="agenda" && ["meeting","event"].includes(data.type)){
    sendAgendaAnnouncement(data).catch(e=>console.error("Agenda DM:",e));
  }
  if(req.params.kind==="followup" && data.category==="sanction"){
    const staffRow=db.prepare("SELECT data FROM records WHERE kind='staff' AND id=?").get(String(data.memberId));
    const staffData=staffRow?JSON.parse(staffRow.data):{};
    const uid=String(data.memberDiscordId||staffData.discordId||staffData.userId||staffData.discordUserId||"");
    if(/^\\d{17,20}$/.test(uid)){
      const expiry=data.expiresAt?`\\nExpiration : ${data.expiresAt}`:"";
      try{
        await discordDM(uid,`Bonjour ${staffData.name||staffData.username||""}, tu as reçu une sanction sur ton dossier staff Wave | WL.\\nType : ${data.type||"Sanction"} · ${data.rank||"—"}\\nMotif : ${data.reason||"—"}${expiry}`);
        data.notified=true;db.prepare("UPDATE records SET data=? WHERE id=?").run(JSON.stringify(data),id);
        audit("system","Notification sanction envoyée",uid);
      }catch(e){audit("system","Échec notification sanction",`${uid} · ${e.message}`);console.error("MP sanction:",e);}
    }
  }
  res.status(201).json({id,...data,createdAt:now,updatedAt:now});
});
app.put("/api/records/:kind/:id", (req,res,next) => {
  if (req.params.kind === "roles") return requireAdmin(req,res,next);
  const permission = `${req.params.kind}.write`;
  requirePermission(permission)(req,res,next);
}, (req,res) => {
  const incoming=req.body||{};
  if(req.params.kind==="notes"){
    const row=db.prepare("SELECT data FROM records WHERE id=? AND kind='notes'").get(req.params.id);
    if(!row) return res.status(404).json({error:"Note introuvable."});
    const existing=JSON.parse(row.data),user=req.session.user||{},userRoles=(user.roles||[]).map(String);
    const owner=String(existing.ownerId||existing.authorId||"")===String(user.id);
    const sharedByRole=(existing.sharedWithRoleIds||[]).some(id=>userRoles.includes(String(id)));
    const sharedByUser=(existing.sharedWithUserIds||[]).map(String).includes(String(user.id));
    if(!owner && !(existing.shareMode==="edit" && (sharedByRole||sharedByUser)))
      return res.status(403).json({error:"Tu n'as pas le droit de modifier cette note."});
    if(owner && (incoming.sharedWithRoleIds||[]).some(id=>!userRoles.includes(String(id))))
      return res.status(403).json({error:"Tu peux partager une note uniquement avec un rôle que tu possèdes."});
    if(owner && (incoming.sharedWithUserIds||[]).some(id=>!db.prepare("SELECT 1 FROM records WHERE kind='staff' AND id=?").get(String(id))))
      return res.status(400).json({error:"Un des membres sélectionnés ne fait plus partie du staff."});
  }
  const now=new Date().toISOString();
  const result=db.prepare("UPDATE records SET data=?,updated_at=? WHERE id=? AND kind=?")
    .run(JSON.stringify(incoming),now,req.params.id,req.params.kind);
  if(!result.changes) return res.status(404).json({error:"Élément introuvable"});
  audit(req.session.user.id,"Modification",req.params.kind+":"+req.params.id);
  res.json({ok:true});
});
app.delete("/api/records/:kind/:id", (req,res,next) => {
  if (req.params.kind === "roles") return requireAdmin(req,res,next);
  const permission = `${req.params.kind}.delete`;
  requirePermission(permission)(req,res,next);
}, async (req,res) => {
  const row=db.prepare("SELECT data FROM records WHERE id=? AND kind=?").get(req.params.id,req.params.kind);
  if(!row)return res.status(404).json({error:"Élément introuvable."});
  const data=JSON.parse(row.data);
  if(req.params.kind==="followup"&&data.category==="sanction"&&data.type==="Absence"&&data.removedRoleIds?.length){
    const another=db.prepare("SELECT data FROM records WHERE kind='followup' AND id<>?").all(req.params.id)
      .map(r=>JSON.parse(r.data)).some(x=>x.category==="sanction"&&x.type==="Absence"&&String(x.memberId)===String(data.memberId)&&x.status!=="Retirée"&&(!x.expiresAt||new Date(x.expiresAt+"T23:59:59").getTime()>Date.now()));
    if(!another){
      try{await restoreStaffRoles(String(data.memberDiscordId||data.memberId),data.removedRoleIds);}
      catch(e){return res.status(502).json({error:`Sanction conservée : ${e.message}`});}
    }
  }
  db.prepare("DELETE FROM records WHERE id=? AND kind=?").run(req.params.id,req.params.kind);
  audit(req.session.user.id,"Suppression",req.params.kind+":"+req.params.id);
  res.json({ok:true});
});

app.get("/api/evaluation-settings", requireLogin, (req,res) => {
  const row=db.prepare("SELECT value FROM settings WHERE key='evaluation_settings'").get();
  res.json(row?JSON.parse(row.value):{rhythm:"Mensuel",criteria:{}});
});
app.put("/api/evaluation-settings", requireAdmin, (req,res) => {
  const value=req.body||{};
  const safe={rhythm:["Hebdomadaire","Mensuel","Trimestriel"].includes(value.rhythm)?value.rhythm:"Mensuel",
    criteria:value.criteria&&typeof value.criteria==="object"&&!Array.isArray(value.criteria)?value.criteria:{}};
  db.prepare("INSERT INTO settings(key,value) VALUES('evaluation_settings',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
    .run(JSON.stringify(safe));
  audit(req.session.user.id,"Modification","Critères et rythme des évaluations");
  res.json({ok:true});
});

app.get("/api/report-template", requireLogin, (req,res) => {
  const row=db.prepare("SELECT value FROM settings WHERE key='report_template'").get();
  res.json(row?JSON.parse(row.value):{title:"Compte rendu hebdomadaire",sections:[
    {title:"Activité administrative",fields:[{label:"Principales interventions réalisées",type:"textarea"},{label:"Nombre de dossiers traités",type:"number"}]},
    {title:"Supervision de la modération",fields:[{label:"Comment s'est déroulé le travail ?",type:"textarea"},{label:"Problèmes ou erreurs constatés",type:"textarea"}]},
    {title:"Objectifs et difficultés",fields:[{label:"Objectifs pour la semaine prochaine",type:"textarea"},{label:"Difficultés rencontrées",type:"textarea"}]}
  ]});
});
app.put("/api/report-template", requireAdmin, (req,res) => {
  db.prepare("INSERT INTO settings(key,value) VALUES('report_template',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
    .run(JSON.stringify(req.body));
  audit(req.session.user.id,"Modification","Modèle de compte rendu");
  res.json({ok:true});
});
app.get("/api/logs", requireAdmin, (req,res) => {
  const staff=list("staff"),names=new Map(staff.map(p=>[String(p.discordId||p.userId||p.id),p.name||p.username||"Membre"]));
  const rows=db.prepare("SELECT * FROM audit ORDER BY id DESC LIMIT 1000").all();
  res.json(rows.map(r=>({...r,actorName:names.get(String(r.actor))||(r.actor==="system"?"Système":r.actor)})));
});

app.get("*", (req,res)=>res.sendFile(path.join(__dirname,"public","index.html")));

function startDiscordPresenceGateway(){
  if(!process.env.DISCORD_BOT_TOKEN)return;
  let ws,heartbeat,seq=null,sessionId=null,resumeUrl=null,reconnectTimer=null;
  const connect=()=>{
    ws=new WebSocket(resumeUrl||"wss://gateway.discord.gg/?v=10&encoding=json");
    ws.on("message",raw=>{
      let packet;try{packet=JSON.parse(raw.toString())}catch{return}
      if(packet.s!==undefined&&packet.s!==null)seq=packet.s;
      if(packet.op===10){
        clearInterval(heartbeat);
        heartbeat=setInterval(()=>{if(ws.readyState===WebSocket.OPEN)ws.send(JSON.stringify({op:1,d:seq}))},packet.d.heartbeat_interval);
        if(sessionId)ws.send(JSON.stringify({op:6,d:{token:process.env.DISCORD_BOT_TOKEN,session_id:sessionId,seq}}));
        else ws.send(JSON.stringify({op:2,d:{token:process.env.DISCORD_BOT_TOKEN,intents:259,properties:{"$os":process.platform,"$browser":"wave-wl-panel","$device":"wave-wl-panel"}}}));
      }
      if(packet.op===9){sessionId=null;resumeUrl=null;setTimeout(connect,2500)}
      if(packet.t==="READY"){sessionId=packet.d.session_id;resumeUrl=packet.d.resume_gateway_url+"?v=10&encoding=json";presenceGatewayReady=true;}
      if(packet.t==="RESUMED")presenceGatewayReady=true;
      if(packet.t==="GUILD_CREATE"&&packet.d.id===TARGET_GUILD_ID){
        for(const p of (packet.d.presences||[]))discordPresence.set(p.user.id,{status:p.status,username:p.user.username});
        presenceGatewayReady=true;
      }
      if(packet.t==="PRESENCE_UPDATE"&&packet.d.guild_id===TARGET_GUILD_ID){
        discordPresence.set(packet.d.user.id,{status:packet.d.status,username:packet.d.user.username});
      }
      if(packet.t==="GUILD_MEMBER_REMOVE"&&packet.d.guild_id===TARGET_GUILD_ID)discordPresence.delete(packet.d.user.id);
    });
    ws.on("close",()=>{presenceGatewayReady=false;clearInterval(heartbeat);clearTimeout(reconnectTimer);reconnectTimer=setTimeout(connect,5000)});
    ws.on("error",e=>console.warn("Discord presence gateway:",e.message));
  };
  connect();
}


let staffSyncRunning = false;
async function automaticStaffSync(){
  if(staffSyncRunning || !process.env.DISCORD_BOT_TOKEN)return;
  staffSyncRunning=true;
  try{
    const [discordRoles,members]=await Promise.all([
      discordApi(`/guilds/${TARGET_GUILD_ID}/roles`,`Bot ${process.env.DISCORD_BOT_TOKEN}`),
      (async()=>{
        let all=[],after="0";
        for(let page=0;page<100;page++){
          const batch=await discordApi(`/guilds/${TARGET_GUILD_ID}/members?limit=1000&after=${after}`,`Bot ${process.env.DISCORD_BOT_TOKEN}`);
          all=all.concat(batch);
          if(batch.length<1000)break;
          after=batch[batch.length-1].user.id;
        }
        return all;
      })()
    ]);
    const rolesById=new Map(discordRoles.filter(r=>!EXCLUDED_PANEL_ROLE_IDS.has(r.id)).map(r=>[r.id,r]));
    const eligible=members.filter(m=>!(m.roles||[]).some(id=>EXCLUDED_PANEL_ROLE_IDS.has(id)));
    const existingRows=db.prepare("SELECT id,data FROM records WHERE kind='staff'").all();
    const existingByDiscordId=new Map(existingRows.map(row=>{
      const d=JSON.parse(row.data);
      return [String(d.discordId||d.userId||d.discordUserId||d.id||""),{row,data:d}];
    }));
    const now=new Date().toISOString();
    const update=db.prepare("UPDATE records SET data=?,updated_at=? WHERE id=? AND kind='staff'");
    const insert=db.prepare("INSERT INTO records(id,kind,data,created_at,updated_at) VALUES(?,?,?,?,?)");
    const tx=db.transaction(()=>{
      for(const m of eligible){
        const id=String(m.user.id),existing=existingByDiscordId.get(id);
        const mappedRoles=(m.roles||[]).filter(rid=>rolesById.has(rid)).map(rid=>{
          const r=rolesById.get(rid);return {id:r.id,name:r.name,position:r.position||0,color:r.color||0};
        }).sort((a,b)=>b.position-a.position);
        const data={
          ...(existing?.data||{}),
          discordId:id,id,
          name:m.nick||m.user.global_name||m.user.username,
          username:m.user.username,
          avatar:m.user.avatar?`https://cdn.discordapp.com/avatars/${id}/${m.user.avatar}.png`:null,
          roles:mappedRoles,
          status:existing?.data?.status||"Actif",
          function:existing?.data?.function||"",
          sourceGuildId:TARGET_GUILD_ID,
          firstSeenAt:existing?.data?.firstSeenAt||now,
          lastDiscordSyncAt:now
        };
        if(existing)update.run(JSON.stringify(data),now,existing.row.id);
        else insert.run(crypto.randomUUID(),"staff",JSON.stringify(data),now,now);
      }
    });
    tx();
    console.log(`[Auto-sync Discord] ${eligible.length} membres synchronisés (${new Date().toLocaleString("fr-FR")}).`);
  }catch(e){console.error("[Auto-sync Discord] Échec :",e.message);}
  finally{staffSyncRunning=false;}
}

app.listen(PORT,()=>{
  console.log(`Wave WL disponible sur http://localhost:${PORT}`);
  startDiscordPresenceGateway();
  automaticStaffSync();
  setInterval(automaticStaffSync,60*1000);
});
