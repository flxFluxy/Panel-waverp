const $=s=>document.querySelector(s), content=$("#content");
let me=null, currentPage="dashboard", cache={}, selectedStaffId=null;
const labels={dashboard:"Tableau de bord",staff:"Staff", "staff-profile":"Fiche membre",reglement:"Règlement",roles:"Organisation du Staff",agenda:"Agenda",boards:"Tableaux",notes:"Notes",suggestions:"Suggestions",forms:"Formulaires",docs:"Documentation",management:"Gestion",followup:"Suivi du staff",reports:"Comptes rendus",integration:"Embed",hr:"Rapport RH",logs:"Logs"};

function applyTheme(theme){
  const light=theme==="light";
  document.body.classList.toggle("light-theme",light);
  const button=$("#themeToggle");
  if(button){
    button.setAttribute("aria-label",light?"Activer le thème sombre":"Activer le thème clair");
    const icon=button.querySelector(".theme-icon"),label=button.querySelector(".theme-label");
    if(icon)icon.textContent=light?"☾":"☼";
    if(label)label.textContent=light?"Thème sombre":"Thème clair";
  }
}
function toggleTheme(){
  const next=document.body.classList.contains("light-theme")?"dark":"light";
  try{localStorage.setItem("wave-wl-theme",next)}catch{}
  applyTheme(next);
}
async function api(url,opts={}){const r=await fetch(url,{headers:{"Content-Type":"application/json"},...opts});if(!r.ok){let e={};try{e=await r.json()}catch{}throw Error(e.error||"Erreur serveur");}return r.json()}
let toastTimer;
function toast(t,type="success"){
 const x=$("#toast");if(!x)return;
 x.className=`toast toast-${type}`;
 x.innerHTML=`<span class="toast-icon" aria-hidden="true">${type==="error"?"!":"✓"}</span><span class="toast-message">${esc(t)}</span><button class="toast-close" type="button" aria-label="Fermer">×</button><span class="toast-progress"></span>`;
 x.style.display="flex";
 x.querySelector(".toast-close").onclick=()=>{x.style.display="none";clearTimeout(toastTimer)};
 x.classList.remove("toast-show");void x.offsetWidth;x.classList.add("toast-show");
 clearTimeout(toastTimer);toastTimer=setTimeout(()=>{x.style.display="none"},3200);
}
function esc(s=""){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function btn(label,action,cls=""){return `<button class="btn ${cls}" data-action="${action}">${label}</button>`}
async function load(kind){
 const data=await api("/api/records/"+encodeURIComponent(kind));
 if(!Array.isArray(data)) throw new Error(`Réponse invalide pour ${kind}`);
 cache[kind]=data;
 return data;
}
function head(title,desc,action){return `<div class="page-head"><div><h2>${title}</h2><div class="muted">${desc||""}</div></div>${action||""}</div>`}
function stat(label,value,red=false){return `<div class="stat ${red?"red":""}"><small>${label}</small><strong>${value}</strong></div>`}
function frShortDate(value){if(!value)return "—";const d=new Date(value);return Number.isNaN(d.getTime())?"—":d.toLocaleDateString("fr-FR",{day:"2-digit",month:"short",year:"numeric"});}
function relativeDate(value){if(!value)return "—";const t=new Date(value).getTime();if(!Number.isFinite(t))return "—";const days=Math.max(0,Math.floor((Date.now()-t)/86400000));if(days===0)return "aujourd’hui";if(days===1)return "hier";if(days<7)return `il y a ${days} jours`;if(days<30)return `il y a ${Math.floor(days/7)} semaine(s)`;return `il y a ${Math.floor(days/30)} mois`;}
function roleBadge(role){const name=typeof role==="string"?role:(role.name||"Rôle");const color=typeof role==="object"&&role.color?`#${Number(role.color).toString(16).padStart(6,"0")}`:"";return `<span class="staff-role" style="${color?`--role-color:${color}`:""}"><i></i>${esc(name)}</span>`;}

let followupTab="absences", followupMonth=new Date(new Date().getFullYear(),new Date().getMonth(),1), followupPole="all", sanctionPage=1;
const sanctionFilters={type:"all",rank:"all",status:"all",contest:"all",from:"",to:""};
let evaluationPeriod="all";
let reportTab="suivi";
let rolesView="roles";
let orgFilter="Global";
let evaluationSettings={rhythm:"Mensuel",criteria:{}};
const isoDate=d=>{const x=new Date(d);return `${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,"0")}-${String(x.getDate()).padStart(2,"0")}`};
const frDate=s=>s?new Date(`${s}T12:00:00`).toLocaleDateString("fr-FR"):"—";
const monthLabel=d=>d.toLocaleDateString("fr-FR",{month:"long",year:"numeric"});
const followupRecords=()=>cache.followup||[];
const staffRecords=()=>cache.staff||[];
function memberLabel(id){const p=staffRecords().find(x=>x.id===id||x.discordId===id||x.userId===id||x.name===id||x.username===id);return p?(p.name||p.username||p.displayName||id):id||"Membre inconnu"}
function memberOptions(selected=""){return `<option value="">Sélectionner un membre</option>${staffRecords().map(p=>{const id=p.id||p.discordId||p.userId||p.username||p.name;return `<option value="${esc(id)}" ${id===selected?"selected":""}>${esc(p.name||p.username||p.displayName||id)}</option>`}).join("")}`}
function followupTabBar(){return `<div class="followup-tabs"><button data-action="followup-tab:absences" class="${followupTab==="absences"?"active":""}">Absences</button><button data-action="followup-tab:sanctions" class="${followupTab==="sanctions"?"active":""}">Sanctions</button><button data-action="followup-tab:evaluations" class="${followupTab==="evaluations"?"active":""}">Évaluations</button></div>`}
function followupAbsences(){
 const records=followupRecords().filter(x=>x.category==="absence");
 const year=followupMonth.getFullYear(),month=followupMonth.getMonth(),days=new Date(year,month+1,0).getDate(),today=isoDate(new Date());
 const allStaff=staffRecords();
 const poles=[...new Set(allStaff.map(p=>p.pole||p.function).filter(Boolean))];
 const monthStart=isoDate(new Date(year,month,1)),monthEnd=isoDate(new Date(year,month+1,0));
 const monthAbsences=records.filter(a=>a.status==="Validée"&&a.startDate&&a.endDate&&a.startDate<=monthEnd&&a.endDate>=monthStart);
 const calendarStaff=allStaff.filter(p=>followupPole==="all"||p.pole===followupPole||p.function===followupPole);
 const calendarRows=calendarStaff.map(p=>{
  const ids=[p.id,p.discordId,p.userId,p.discordUserId,p.username,p.name].filter(Boolean).map(String);
  const abs=monthAbsences.filter(a=>[a.memberId,a.staffId,a.userId,a.discordId,a.memberDiscordId].some(v=>v!=null&&ids.includes(String(v))));
  if(!abs.length)return "";
  const id=p.id||p.discordId||p.userId||p.username||p.name;
  const name=p.name||p.username||p.displayName||id;
  const cells=Array.from({length:days},(_,i)=>`<span class="absence-day ${isoDate(new Date(year,month,i+1))===today?"today":""}" aria-hidden="true"></span>`).join("");
  const bars=abs.map(a=>{
   const start=new Date(`${a.startDate}T12:00:00`),end=new Date(`${a.endDate}T12:00:00`);
   const first=Math.max(1,start.getFullYear()===year&&start.getMonth()===month?start.getDate():1);
   const last=Math.min(days,end.getFullYear()===year&&end.getMonth()===month?end.getDate():days);
   return `<span class="absence-bar" style="grid-column:${first+1}/span ${Math.max(1,last-first+1)}" title="${esc(a.reason||"Absence")} · ${frDate(a.startDate)} au ${frDate(a.endDate)}"></span>`
  }).join("");
  return `<div class="absence-calendar-row"><div class="absence-member">${p.avatar?`<img src="${esc(p.avatar)}">`:""}<b>${esc(name)}</b></div>${cells}${bars}</div>`
 }).filter(Boolean).join("");
 const visibleMonthAbsences=monthAbsences.filter(a=>calendarStaff.some(p=>{
  const ids=[p.id,p.discordId,p.userId,p.discordUserId,p.username,p.name].filter(Boolean).map(String);
  return [a.memberId,a.staffId,a.userId,a.discordId,a.memberDiscordId].some(v=>v!=null&&ids.includes(String(v)));
 }));
 const counts=Array.from({length:days},(_,i)=>{const day=isoDate(new Date(year,month,i+1));return visibleMonthAbsences.filter(a=>a.startDate<=day&&a.endDate>=day).length});
 const visibleRequests=records.filter(a=>a.authorId===me.id||me.isAdmin);
 return `${head("Absences","Demandez une absence : une fois validée, vous passez Inactif le jour du début et redevenez Actif au retour, automatiquement.",btn("Demander une absence","absence-new","primary"))}
 ${visibleRequests.length?`<section class="panel followup-requests"><h3>Mes demandes</h3><div class="table-wrap"><table><thead><tr><th>DU</th><th>AU</th><th>MOTIF</th><th>ÉTAT</th><th>DÉCISION</th></tr></thead><tbody>
 ${visibleRequests.map(a=>`<tr><td>${frDate(a.startDate)}</td><td>${frDate(a.endDate)}</td><td>${esc(a.reason||"—")}</td><td><span class="tag ${a.status==="Validée"?"green":a.status==="Refusée"?"red":"blue"}">${esc(a.status||"En attente")}</span></td><td>${a.status==="En attente"&&me.isAdmin?btn("Valider","absence-approve:"+a.id,"primary")+" "+btn("Refuser","absence-reject:"+a.id):esc(a.decision||"—")} ${String(a.authorId||a.memberId)===String(me.id)||me.isAdmin?btn("Modifier","absence-edit:"+a.id):""} ${String(a.authorId||a.memberId)===String(me.id)||me.isAdmin?(a.status==="Annulée"?"":btn("Annuler","absence-cancel:"+a.id)): ""} ${String(a.authorId||a.memberId)===String(me.id)||me.isAdmin?btn("Supprimer","absence-delete:"+a.id,"danger"):""}</td></tr>`).join("")}
 </tbody></table></div></section>`:""}
 ${visibleMonthAbsences.length&&calendarRows?`<section class="panel absence-calendar"><div class="absence-calendar-head"><h3>${esc(monthLabel(followupMonth).replace(/^./,c=>c.toUpperCase()))}</h3><div class="absence-calendar-tools"><select id="absencePole" class="field"><option value="all">Tous les pôles</option>${poles.map(p=>`<option ${p===followupPole?"selected":""} value="${esc(p)}">${esc(p)}</option>`).join("")}</select><button class="btn" data-action="absence-month:-1">←</button><button class="btn" data-action="absence-month:0">Aujourd'hui</button><button class="btn" data-action="absence-month:1">→</button></div></div>
 <div class="absence-calendar-scroll"><div class="absence-calendar-grid" style="--days:${days}"><div class="absence-calendar-label">Membre</div>${Array.from({length:days},(_,i)=>`<div class="absence-day-head">${i+1}</div>`).join("")}
 ${calendarRows}</div></div></section>`:""}`;
}
function followupSanctions(){
 const all=followupRecords().filter(x=>x.category==="sanction");
 const {type,rank,status,contest,from,to}=sanctionFilters;
 const filtered=all.filter(x=>(type==="all"||x.type===type)&&(rank==="all"||x.rank===rank)&&(status==="all"||x.status===status)&&(contest==="all"||x.contestation===contest)&&(!from||x.date>=from)&&(!to||x.date<=to));
 const pageCount=Math.max(1,Math.ceil(filtered.length/10));sanctionPage=Math.min(sanctionPage,pageCount);
 return `${head("Sanctions","Coche les sanctions à retirer, puis utilise le bouton de retrait groupé.",btn("Retirer les sanctions cochées","sanction-remove-selected","danger"))}
 <div class="sanction-filters"><select id="sanctionType" class="field"><option value="all">Type : tous</option>${["Avertissement","Strike","Rétrogradation","Exclusion","Absence"].map(x=>`<option ${type===x?"selected":""}>${x}</option>`).join("")}</select><select id="sanctionRank" class="field"><option value="all">Niveau : tous</option>${[1,2,3].map(x=>`<option ${rank===`Niveau ${x}`?"selected":""}>Niveau ${x}</option>`).join("")}</select><select id="sanctionStatus" class="field"><option value="all">État : tous</option>${["Active","Expirée","Annulée"].map(x=>`<option ${status===x?"selected":""}>${x}</option>`).join("")}</select><select id="sanctionContest" class="field"><option value="all">Contestation : toutes</option>${["Aucune","En attente","Acceptée","Refusée"].map(x=>`<option ${contest===x?"selected":""}>${x}</option>`).join("")}</select><span>Du</span><input id="sanctionFrom" class="field" type="date" value="${from}"><span>au</span><input id="sanctionTo" class="field" type="date" value="${to}"></div>
 <div class="table-wrap"><table><thead><tr><th><input type="checkbox" id="sanctionSelectAll" aria-label="Tout sélectionner"></th><th>MEMBRE</th><th>TYPE</th><th>NIVEAU</th><th>MOTIF</th><th>DATE</th><th>EXPIRE LE</th><th>PAR</th><th>ÉTAT</th><th>NOTIFIÉ</th></tr></thead><tbody>${filtered.slice((sanctionPage-1)*10,sanctionPage*10).map(x=>`<tr><td><input type="checkbox" class="sanction-select" value="${esc(x.id)}" aria-label="Sélectionner la sanction"></td><td>${esc(memberLabel(x.memberId))}</td><td>${esc(x.type)}</td><td>${esc(x.rank)}</td><td>${esc(x.reason)}</td><td>${frDate(x.date)}</td><td>${frDate(x.expiresAt)}</td><td>${esc(x.author||"—")}</td><td><span class="tag ${x.status==="Active"?"green":"red"}">${esc(x.status)}</span></td><td>${x.notified?"Oui":"Non"}</td></tr>`).join("")||`<tr><td colspan="10" class="empty">Aucune sanction.</td></tr>`}</tbody></table></div>
 <div class="sanction-pagination"><span>${filtered.length} résultat${filtered.length>1?"s":""}</span><div><button class="btn" data-action="sanction-page:-1" ${sanctionPage<=1?"disabled":""}>Précédent</button><span>Page ${sanctionPage} / ${pageCount}</span><button class="btn" data-action="sanction-page:1" ${sanctionPage>=pageCount?"disabled":""}>Suivant</button></div></div>`;
}
function editorField(label,name){
 return `<div class="editor-field"><label>${label}</label><div class="editor-toolbar">${["G","/","I","S","B","⌫ Effacer","#","##","###","####","• Liste"].map((t,i)=>`<button type="button" data-format="${name}:${i}">${t}</button>`).join("")}</div><textarea class="field" name="${name}" rows="4"></textarea></div>`;
}
function followupEvaluations(){
 const evals=followupRecords().filter(x=>x.category==="evaluation");
 return `${head("Évaluations et bilans","Visibles par leur auteur et par les responsables habilités ; jamais par la personne évaluée.",(me.isAdmin?btn("Critères et rythme","evaluation-settings")+" ":"")+btn("Nouvelle évaluation","evaluation-new","primary"))}
 <div class="evaluation-filter"><select id="evaluationFilter" class="field"><option value="all">Toutes les évaluations</option>${[...new Set(evals.map(x=>x.period).filter(Boolean))].map(p=>`<option ${evaluationPeriod===p?"selected":""}>${esc(p)}</option>`).join("")}</select></div>
 <div class="evaluation-list">${evals.filter(x=>evaluationPeriod==="all"||x.period===evaluationPeriod).map(x=>{const canManage=!!me?.isAdmin||String(x.authorId||"")===String(me?.id||"");return `<article class="evaluation-card"><div class="evaluation-top"><div><b>${x.targetType==="pole"?`Pôle ${esc(x.pole||"—")}`:esc(memberLabel(x.memberId))}</b><span> · ${esc(x.period||"")}</span></div><strong>${"★".repeat(Number(x.rating)||0)}${"☆".repeat(5-(Number(x.rating)||0))}</strong></div>${x.strengths?`<div class="evaluation-part"><small>POINTS FORTS</small><b>${esc(x.strengths)}</b></div>`:""}${x.improvements?`<div class="evaluation-part"><small>AXES D'AMÉLIORATION</small><b>${esc(x.improvements)}</b></div>`:""}${x.comment?`<div class="evaluation-part"><small>COMMENTAIRE</small><b>${esc(x.comment)}</b></div>`:""}<footer>Par ${esc(x.author||"—")} · ${frDate(x.date)} · Visible sur le profil : ${x.visibleFrom?frDate(x.visibleFrom):"Immédiatement"}</footer>${canManage?`<div class="evaluation-actions"><button class="btn" data-action="evaluation-edit:${esc(x.id)}">Modifier</button><button class="btn danger" data-action="evaluation-delete:${esc(x.id)}">Supprimer</button></div>`:""}</article>`}).join("")||`<div class="empty">Aucune évaluation pour le moment.</div>`}</div>`;
}
let followupLoading=false;
async function renderFollowup(){
 if(followupLoading)return;
 followupLoading=true;
 content.innerHTML=followupTabBar()+`<section class="panel followup-loading"><span class="loading-dot"></span><b>Chargement du suivi du staff…</b><p class="muted">Récupération des membres et des données.</p></section>`;
 try{
   const results=await Promise.allSettled([load("followup"),load("staff")]);
   const failed=results.find(x=>x.status==="rejected");
   if(failed)throw failed.reason;
   const view=followupTab==="absences"?followupAbsences():followupTab==="sanctions"?followupSanctions():followupEvaluations();
   content.innerHTML=followupTabBar()+view;
   const sanctionSelectAll=$("#sanctionSelectAll");
   if(sanctionSelectAll)sanctionSelectAll.addEventListener("change",()=>document.querySelectorAll(".sanction-select").forEach(x=>x.checked=sanctionSelectAll.checked));
   ["sanctionType","sanctionRank","sanctionStatus","sanctionContest","sanctionFrom","sanctionTo","evaluationFilter","absencePole"].forEach(id=>{
     const el=$("#"+id);if(!el)return;
     el.addEventListener("change",()=>{
       if(id==="sanctionType")sanctionFilters.type=el.value;
       if(id==="sanctionRank")sanctionFilters.rank=el.value;
       if(id==="sanctionStatus")sanctionFilters.status=el.value;
       if(id==="sanctionContest")sanctionFilters.contest=el.value;
       if(id==="sanctionFrom")sanctionFilters.from=el.value;
       if(id==="sanctionTo")sanctionFilters.to=el.value;
       if(id==="evaluationFilter")evaluationPeriod=el.value;
       if(id.startsWith("sanction"))sanctionPage=1;
       if(id==="absencePole")followupPole=el.value;
       renderFollowup();
     });
   });
 }catch(error){
   const message=error?.message||"Erreur inconnue";
   content.innerHTML=followupTabBar()+`<section class="panel followup-error"><div class="followup-error-icon">!</div><h3>Impossible de charger le suivi du staff</h3><p>${esc(message)}</p><p class="muted">Vérifie que ton compte possède <code>followup.read</code> et <code>staff.read</code>, puis réessaie.</p><button class="btn primary" data-action="followup-retry">Réessayer</button></section>`;
 }finally{
   followupLoading=false;
 }
}
function openAbsenceModal(){
 return modal("Demander une absence",`<div class="form-row"><label>Premier jour d'absence</label><input class="field" name="startDate" type="date" value="${isoDate(new Date())}" required></div><div class="form-row"><label>Dernier jour d'absence</label><input class="field" name="endDate" type="date" required></div><p class="muted">Vous redevenez Actif le lendemain.</p><div class="form-row"><label>Motif</label><textarea class="field" name="reason" rows="4"></textarea></div><p class="muted">Visible par vous et par les responsables qui valident la demande.</p>`,async w=>{const startDate=val(w,"startDate"),endDate=val(w,"endDate");if(!startDate||!endDate||endDate<startDate)throw Error("Vérifie les dates de ton absence.");await api("/api/records/followup",{method:"POST",body:JSON.stringify({category:"absence",memberId:me.id,authorId:me.id,author:me.username,startDate,endDate,reason:val(w,"reason"),status:"En attente",decision:"—"})})});
}
function openSanctionModal(preselectedStaff=null){
 const fixedMember=preselectedStaff?staffRecords().find(p=>String(p.id)===String(preselectedStaff)||String(p.discordId||p.userId)===String(preselectedStaff)):null;
 const memberField=fixedMember?`<div class="form-row"><label>Membre concerné</label><input class="field" value="${esc(fixedMember.name||fixedMember.username||"Membre")}" disabled><input type="hidden" name="memberId" value="${esc(fixedMember.id)}"></div>`:`<div class="form-row"><label>Membre</label><select class="field" name="memberId" required>${memberOptions()}</select></div>`;
 return modal("Nouvelle sanction",`${memberField}<div class="form-row"><label>Type</label><select class="field" name="type">${["Avertissement","Strike","Rétrogradation","Exclusion","Absence"].map(x=>`<option>${x}</option>`).join("")}</select></div><div class="form-row"><label>Rang</label><select class="field" name="rank">${[1,2,3].map(x=>`<option>Niveau ${x}</option>`).join("")}</select></div><div class="form-row"><label>Motif</label><textarea class="field" name="reason" rows="4" required></textarea></div><div class="form-row"><label>Expire après</label><select class="field" name="duration"><option value="14">2 semaines</option><option value="30">1 mois</option><option value="60">2 mois</option><option value="90">3 mois</option><option value="0">Jamais</option></select></div><p class="muted">Une fois expirée, la sanction reste dans l'historique mais n'est plus en cours.</p>`,async w=>{const memberId=val(w,"memberId");if(!memberId||!val(w,"reason"))throw Error("Renseigne le membre et le motif.");const date=isoDate(new Date()),duration=Number(val(w,"duration")),expiresAt=duration?isoDate(new Date(Date.now()+duration*86400000)):"";await api("/api/records/followup",{method:"POST",body:JSON.stringify({category:"sanction",memberId,type:val(w,"type"),rank:val(w,"rank"),reason:val(w,"reason"),date,expiresAt,author:me.username,status:"Active",contestation:"Aucune",notified:false})})});
}
function normalizePoleName(value){return String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim()}
const EVALUATION_POLE_ROLE_IDS=new Set(["1541582324997562478","1574330233480544387","1543656451829145671"]);
function canonicalPole(value){const n=normalizePoleName(value);return n.includes("illegal")?"Illégal":(n.includes("legal")&&!n.includes("illegal"))?"Légal":n.includes("animation")?"Animation":""}
function staffRoleIdSet(person){const roles=person?.roles||person?.discordRoles||[];return new Set([...(person?.roleIds||[]),...roles.map(r=>typeof r==="string"?r:(r.id||r.discordId||r.roleId||""))].filter(Boolean).map(String))}
function staffPoleNames(person,roleMappings=[]){
 const found=new Set();
 [person?.pole,person?.function].filter(Boolean).forEach(v=>{const p=canonicalPole(v);if(p)found.add(p)});
 const roles=person?.roles||person?.discordRoles||[];
 const roleIds=staffRoleIdSet(person);
 roles.forEach(r=>{const p=canonicalPole(typeof r==="string"?r:(r.name||""));if(p)found.add(p)});
 roleMappings.forEach(m=>{if(roleIds.has(String(m.discordId))&&m.pole){const p=canonicalPole(m.pole)||m.pole;found.add(String(p))}});
 return [...found];
}
function evaluationMatchesStaffPole(evaluation,person,roleMappings=[]){
 if(evaluation.targetType!=="pole")return false;
 const memberRoleIds=staffRoleIdSet(person);
 if(evaluation.poleRoleId&&memberRoleIds.has(String(evaluation.poleRoleId)))return true;
 const selectedPole=canonicalPole(evaluation.pole);
 if(!selectedPole)return false;
 // Compatibilité avec les anciennes évaluations enregistrées avant l'association directe aux rôles Discord.
 return staffPoleNames(person,roleMappings).some(p=>canonicalPole(p)===selectedPole);
}
async function openEvaluationModal(existing=null){
 const [staff,roleMappings,discordRoles]=await Promise.all([load("staff").catch(()=>[]),load("roles").catch(()=>[]),api("/api/discord/roles").catch(()=>[])]);
 const poleChoices=discordRoles.filter(r=>EVALUATION_POLE_ROLE_IDS.has(String(r.id))).map(r=>({id:String(r.id),pole:canonicalPole(r.name),name:r.name})).filter(r=>r.pole);
 if(!poleChoices.length)throw new Error("Les rôles Discord des pôles sont introuvables. Vérifie la synchronisation Discord et les trois identifiants de pôles.");
 const existingPoleRoleId=String(existing?.poleRoleId||poleChoices.find(r=>r.pole===canonicalPole(existing?.pole))?.id||"");
 const period=existing?.period||new Date().toLocaleDateString("fr-FR",{month:"long",year:"numeric"});
 const item=existing||{};
 const targetType=item.targetType||"member";
 const memberHidden=targetType==="pole"?"hidden":"";
 const poleHidden=targetType==="pole"?"":"hidden";
 const body=`<div class="evaluation-form-grid"><div class="form-row"><label>Évaluer</label><select class="field" name="targetType" id="evaluationTargetType"><option value="member" ${targetType==="member"?"selected":""}>Un membre</option><option value="pole" ${targetType==="pole"?"selected":""}>Un pôle</option></select></div><div class="form-row" id="evaluationMemberWrap" ${memberHidden}><label>Membre</label><select class="field" name="memberId">${memberOptions(String(item.memberId||""))}</select></div><div class="form-row" id="evaluationPoleWrap" ${poleHidden}><label>Pôle concerné</label><select class="field" name="pole"><option value="">Choisir un pôle</option>${poleChoices.map(r=>`<option value="${esc(r.id)}" ${existingPoleRoleId===r.id?"selected":""}>${esc(r.pole)} · ${esc(r.name)}</option>`).join("")}</select><small class="muted">L’évaluation sera affichée sur le profil de tous les membres associés à ce pôle.</small></div><div class="form-row"><label>Période</label><input class="field" name="period" value="${esc(period)}"></div><div class="form-row"><label>Note</label><select class="field" name="rating"><option value="0" ${Number(item.rating)===0?"selected":""}>Sans note</option>${[1,2,3,4,5].map(n=>`<option value="${n}" ${Number(item.rating)===n?"selected":""}>${n} / 5</option>`).join("")}</select></div></div><div class="form-row"><label>Date d’apparition sur le profil personnel</label><input class="field" name="visibleFrom" type="date" value="${esc(item.visibleFrom||isoDate(new Date()))}"><small class="muted">L’évaluation sera enregistrée immédiatement, mais elle ne sera visible sur les profils concernés qu’à partir de cette date.</small></div>${editorField("Points forts","strengths").replace('<textarea class="field" name="strengths" rows="4"></textarea>',`<textarea class="field" name="strengths" rows="4">${esc(item.strengths||"")}</textarea>`)}${editorField("Axes d'amélioration","improvements").replace('<textarea class="field" name="improvements" rows="4"></textarea>',`<textarea class="field" name="improvements" rows="4">${esc(item.improvements||"")}</textarea>`)}${editorField("Commentaire","comment").replace('<textarea class="field" name="comment" rows="4"></textarea>',`<textarea class="field" name="comment" rows="4">${esc(item.comment||"")}</textarea>`)}`;
 modal(existing?"Modifier l’évaluation":"Nouvelle évaluation",body,async w=>{const type=val(w,"targetType"),memberId=type==="member"?val(w,"memberId"):"",poleRoleId=type==="pole"?val(w,"pole"):"",selectedPoleRole=poleChoices.find(r=>r.id===poleRoleId),pole=selectedPoleRole?.pole||"";if(type==="member"&&!memberId)throw Error("Sélectionne un membre à évaluer.");if(type==="pole"&&!selectedPoleRole)throw Error("Sélectionne un rôle Discord de pôle.");const payload={category:"evaluation",targetType:type,memberId,pole,poleRoleId,period:val(w,"period"),rating:Number(val(w,"rating")),strengths:val(w,"strengths"),improvements:val(w,"improvements"),comment:val(w,"comment"),author:existing?.author||me.username,authorId:existing?.authorId||me.id,date:existing?.date||isoDate(new Date()),visibleFrom:val(w,"visibleFrom")||isoDate(new Date())};await api(existing?`/api/records/followup/${encodeURIComponent(existing.id)}`:"/api/records/followup",{method:existing?"PUT":"POST",body:JSON.stringify(existing?{...existing,...payload}:payload)});});
 const wrap=document.querySelector(".modal-backdrop:last-child"),typeSelect=wrap?.querySelector("#evaluationTargetType");typeSelect?.addEventListener("change",()=>{const isPole=typeSelect.value==="pole";wrap.querySelector("#evaluationMemberWrap").hidden=isPole;wrap.querySelector("#evaluationPoleWrap").hidden=!isPole});
}

function reportsTabBar(){
 return `<div class="reports-tabs">
 <button data-action="reports-tab:suivi" class="${reportTab==="suivi"?"active":""}">Suivi</button>
 <button data-action="reports-tab:historique" class="${reportTab==="historique"?"active":""}">Historique</button>
 <button data-action="reports-tab:nouveau" class="${reportTab==="nouveau"?"active":""}">Nouveau compte rendu</button>
 <button data-action="reports-tab:mes" class="${reportTab==="mes"?"active":""}">Mes comptes rendus</button>
 </div>`;
}
function reportCard(r){
 return `<article class="report-card" data-action="report-view:${r.id}"><div class="report-card-top"><div><b>${esc(r.title||"Compte rendu hebdomadaire")}</b><small>${esc(r.author||"")} · ${esc(r.week||"")}</small></div><span class="tag ${r.status==="Validé"?"green":"blue"}">${esc(r.status||"En attente")}</span></div><p>${esc(r.summary||"Aucun détail renseigné.")}</p></article>`;
}
function renderReportsContent(rs){
 const mine=rs.filter(r=>r.authorId===me.id||r.author===me.username);
 const pending=rs.filter(r=>r.status!=="Validé");
 let body="";
 if(reportTab==="suivi"){
   body=`<section class="panel report-unified"><div class="report-stats">${stat("TOTAL",rs.length)}${stat("EN ATTENTE",pending.length)}${stat("VALIDÉS",rs.length-pending.length)}</div><h3>Comptes rendus et éléments en attente</h3><div class="report-list">${rs.slice(0,8).map(reportCard).join("")||`<div class="empty">Aucun compte rendu pour le moment.</div>`}</div></section>`;
 }else if(reportTab==="historique"){
   body=`<section class="panel"><h3>Historique des comptes rendus</h3><div class="report-list">${rs.map(reportCard).join("")||`<div class="empty">Aucun compte rendu archivé.</div>`}</div></section>`;
 }else{
   body=`<section class="panel"><h3>Mes comptes rendus</h3><div class="report-list">${mine.map(reportCard).join("")||`<div class="empty">Vous n'avez pas encore envoyé de compte rendu.</div>`}</div></section>`;
 }
 return reportsTabBar()+body;
}

let suggestionTab="mine", suggestionStatus="all";
const suggestionStatuses=["Ouverte","En attente","Acceptée","Refusée","Réalisée"];
async function renderSuggestions(){
 const items=await load("suggestions");
 const ownedRoles=(me.roles||[]).map(r=>typeof r==="string"?{id:r,name:r}:r);
 const roleIds=ownedRoles.map(r=>String(r.id||r.discordId||""));
 const isAdmin=!!me.isAdmin;
 const mine=items.filter(x=>String(x.authorId||"")===String(me.id));
 const received=items.filter(x=>(x.targetType==="server"&&isAdmin)||(x.targetType==="staff"&&(x.targetRoleIds||[]).some(id=>roleIds.includes(String(id)))));
 const voted=items.filter(x=>(x.votes||[]).some(v=>String(v.userId)===String(me.id)));
 let visible=suggestionTab==="mine"?mine:suggestionTab==="received"?received:voted;
 if(suggestionStatus!=="all")visible=visible.filter(x=>x.status===suggestionStatus);
 const statusOptions=[["all","Tous les statuts"],...suggestionStatuses.map(s=>[s,s])].map(([v,l])=>`<option value="${esc(v)}" ${suggestionStatus===v?"selected":""}>${esc(l)}</option>`).join("");
 const tabs=[["mine","Mes suggestions"],["received","Reçues"],["votes","Votes"]];
 content.innerHTML=head("Suggestions","Proposez une amélioration pour le serveur (envoyée à l'équipe serveur) ou pour le staff (à votre pôle ou à la direction).",btn("Nouvelle suggestion","suggestion-new","primary"))+
 `<div class="suggestion-toolbar"><div class="segmented">${tabs.map(([v,l])=>`<button class="btn ${suggestionTab===v?"active":""}" data-action="suggestion-tab:${v}">${l}</button>`).join("")}</div><select class="field suggestion-status-filter" id="suggestionStatus">${statusOptions}</select></div>
 <div class="suggestion-list">${visible.sort((a,b)=>new Date(b.createdAt||0)-new Date(a.createdAt||0)).map(x=>{
 const count=(x.votes||[]).length, mineVote=(x.votes||[]).find(v=>String(v.userId)===String(me.id));
 const target=x.targetType==="server"?"Équipe serveur":(x.targetRoleNames||[]).join(", ")||"Staff";
 return `<article class="panel suggestion-card"><div class="suggestion-card-head"><div><h3>${esc(x.title||"Sans titre")}</h3><small class="muted">Par ${esc(x.authorName||x.author||"Membre")} · ${frShortDate(x.createdAt)}</small></div><span class="suggestion-status status-${(x.status||"Ouverte").toLowerCase().replaceAll(" ","-")}">${esc(x.status||"Ouverte")}</span></div>
 <p class="muted suggestion-target">${x.targetType==="server"?"Serveur":"Staff"} · ${esc(target)}</p><div class="suggestion-detail">${esc(x.detail||"").replace(/\n/g,"<br>")}</div>
 ${(x.images||[]).length?`<div class="suggestion-images">${x.images.map(url=>`<a href="${esc(url)}" target="_blank" rel="noopener"><img src="${esc(url)}" alt="Image jointe"></a>`).join("")}</div>`:""}
 <div class="suggestion-card-actions"><button class="btn ${mineVote?"primary":""}" data-action="suggestion-vote:${x.id}">▲ Soutenir · ${count}</button><span class="muted">${esc(x.authorName||"")}</span>${isAdmin?`<select class="field suggestion-card-status" data-suggestion-status="${esc(x.id)}">${suggestionStatuses.map(s=>`<option ${s===(x.status||"Ouverte")?"selected":""}>${s}</option>`).join("")}</select>`:""}</div></article>`;
 }).join("")||'<div class="empty">Aucune suggestion.</div>'}</div>`;
 const filter=$("#suggestionStatus");if(filter)filter.addEventListener("change",()=>{suggestionStatus=filter.value;renderSuggestions().catch(e=>toast(e.message,"error"))});
 content.querySelectorAll("[data-suggestion-status]").forEach(sel=>sel.addEventListener("change",async()=>{
   try{const item=items.find(x=>String(x.id)===sel.dataset.suggestionStatus);if(!item)return;
    await api(`/api/suggestions/${item.id}/status`,{method:"PUT",body:JSON.stringify({status:sel.value})});
    toast("Statut mis à jour.");renderSuggestions();
   }catch(e){toast(e.message,"error")}
 }));
}
async function openSuggestionModal(){
 const roles=await api("/api/discord/roles").catch(()=>[]);
 const possessed=(me.roles||[]).map(r=>String(typeof r==="string"?r:r.id||r.discordId));
 const ownRoles=roles.filter(r=>possessed.includes(String(r.id)));
 const wrap=document.createElement("div");wrap.className="modal-backdrop";
 wrap.innerHTML=`<div class="modal suggestion-modal"><div class="modal-heading"><h2>Nouvelle suggestion</h2><button class="btn" type="button" data-suggestion-close>×</button></div>
 <div class="suggestion-form-grid"><div class="form-row"><label>Concerne</label><select class="field" name="concern"><option value="server">Le serveur</option><option value="staff">Le staff</option></select></div><div class="form-row"><label>Adressée à</label><select class="field" name="targetRole" disabled><option value="">Équipe serveur</option>${ownRoles.map(r=>`<option value="${esc(r.id)}">${esc(r.name)}</option>`).join("")}</select></div></div>
 <div class="form-row"><label>Titre</label><input class="field" name="title" maxlength="120"></div>
 <div class="form-row"><label>Détail</label><div class="editor-toolbar">${["G","/","Gl","S","B","⌫ Effacer","#","##","###","####","• Liste"].map((x,i)=>`<button type="button" class="btn" data-format="detail:${i}">${x}</button>`).join("")}<button type="button" class="btn" data-action="suggestion-preview">Afficher la mise en forme</button></div><textarea class="field suggestion-detail-input" name="detail" rows="8"></textarea><div class="suggestion-preview panel" hidden></div></div>
 <fieldset class="suggestion-upload"><legend>Images</legend><div class="suggestion-upload-row"><label class="btn" for="suggestionFiles">Ajouter des images</label><input id="suggestionFiles" type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple hidden><span class="muted">ou Ctrl+V pour coller une image · 10 maximum · 5 Mo chacune</span></div><div class="suggestion-file-list"></div></fieldset>
 <div class="toolbar"><button class="btn" type="button" data-suggestion-close>Annuler</button><button class="btn primary" type="button" data-suggestion-send>Envoyer</button></div></div>`;
 document.body.append(wrap);
 const close=()=>wrap.remove();wrap.querySelectorAll("[data-suggestion-close]").forEach(b=>b.onclick=close);
 wrap.addEventListener("click",e=>{if(e.target===wrap)close()});
 const concern=wrap.querySelector('[name="concern"]'),target=wrap.querySelector('[name="targetRole"]'),fileInput=wrap.querySelector("#suggestionFiles"),fileList=wrap.querySelector(".suggestion-file-list");
 let files=[];
 const addFiles=list=>{for(const f of list){if(!f.type.startsWith("image/"))continue;if(f.size>5*1024*1024){toast(`${f.name} dépasse 5 Mo.`,"error");continue;}if(files.length>=10){toast("10 images maximum.","error");break;}files.push(f);}fileList.innerHTML=files.map((f,i)=>`<span class="suggestion-file">${esc(f.name)} <button type="button" data-remove-file="${i}">×</button></span>`).join("");};
 fileInput.addEventListener("change",()=>addFiles(fileInput.files));
 fileList.addEventListener("click",e=>{const b=e.target.closest("[data-remove-file]");if(b){files.splice(+b.dataset.removeFile,1);fileList.innerHTML=files.map((f,i)=>`<span class="suggestion-file">${esc(f.name)} <button type="button" data-remove-file="${i}">×</button></span>`).join("");}});
 wrap.addEventListener("paste",e=>{const pasted=[...(e.clipboardData?.items||[])].filter(x=>x.type.startsWith("image/")).map(x=>x.getAsFile()).filter(Boolean);if(pasted.length){e.preventDefault();addFiles(pasted)}});
 concern.addEventListener("change",()=>{target.disabled=concern.value==="server";target.value="";target.innerHTML=concern.value==="server"?'<option value="">Équipe serveur</option>':`<option value="">Choisir un rôle que vous possédez</option>${ownRoles.map(r=>`<option value="${esc(r.id)}">${esc(r.name)}</option>`).join("")}`});
 wrap.querySelector("[data-suggestion-send]").onclick=async()=>{
  try{
   const title=wrap.querySelector('[name="title"]').value.trim(),detail=wrap.querySelector('[name="detail"]').value.trim();
   if(!title||!detail)throw Error("Renseigne le titre et le détail de ta suggestion.");
   if(concern.value==="staff"&&!target.value)throw Error("Choisis le rôle auquel adresser ta suggestion.");
   const images=[];
   for(const f of files){const dataUrl=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error("Lecture d'image impossible."));reader.readAsDataURL(f)});const result=await api("/api/uploads/suggestion-image",{method:"POST",body:JSON.stringify({dataUrl,fileName:f.name})});images.push(result.url);}
   const targetRole=ownRoles.find(r=>String(r.id)===String(target.value));
   await api("/api/records/suggestions",{method:"POST",body:JSON.stringify({title,detail,concern:concern.value,targetType:concern.value==="server"?"server":"staff",targetRoleIds:targetRole?[String(targetRole.id)]:[],targetRoleNames:targetRole?[targetRole.name]:[],authorId:me.id,authorName:me.username||me.globalName||"Membre",status:"Ouverte",images,votes:[],createdAt:new Date().toISOString()})});
   close();suggestionTab="mine";suggestionStatus="all";toast("Suggestion envoyée.");await renderSuggestions();
  }catch(e){toast(e.message,"error")}
 };
}

let activeFormId=null;
function formDescription(value){return esc(value||"").replace(/\*\*(.+?)\*\*/g,"<strong>$1</strong>").replace(/\*(.+?)\*/g,"<em>$1</em>").replace(/^&gt;\s?(.*)$/gm,"<div class=\"form-quote\">› $1</div>").replace(/\n/g,"<br>")}
async function renderForms(){
 const forms=await load("forms");
 content.innerHTML=head("Formulaires","Questionnaires de retour : choix unique, QCM (choix multiples) ou réponses libres.",btn("Nouveau formulaire","form-new","primary"))+
 `<div class="forms-list">${forms.map(f=>{
 const responses=f.responses||[],mine=responses.some(r=>String(r.userId)===String(me.id));
 const isOwner=String(f.authorId||"")===String(me.id)||!!me.isAdmin;
 const destination=f.targetType==="role"?(f.targetRoleName||"Rôle staff"):"Tous les rôles";
 return `<article class="panel form-card"><div class="form-card-top"><div><h3>${esc(f.title||"Formulaire sans titre")}</h3><small class="muted">Destiné à : ${esc(destination)} · ${esc(f.authorName||f.author||"")} ${f.createdAt?"· "+new Date(f.createdAt).toLocaleDateString("fr-FR"):""}</small></div><div class="form-card-actions"><span class="form-open-state ${f.closed?"closed":""}">${f.closed?"Fermé":"Ouvert"}</span>${!f.closed?btn("Répondre","form-answer:"+f.id,"primary"): ""}${isOwner?btn(`Résultats (${responses.length})`,"form-results:"+f.id):""}${isOwner?btn("Modifier","form-edit:"+f.id):""}${isOwner?btn(f.closed?"Réouvrir":"Fermer","form-toggle:"+f.id):""}${isOwner?btn("Supprimer","form-delete:"+f.id,"danger"):""}</div></div>
 ${f.description?`<div class="form-card-description">${formDescription(f.description)}</div>`:""}
 <div class="form-question-summary">${(f.questions||[]).map((q,i)=>`<div><b>${i+1}. ${esc(q.title)}</b><span class="muted"> · ${q.type==="single"?"Choix unique":q.type==="multi"?"QCM":"Réponse libre"}</span></div>`).join("")}</div></article>`;
 }).join("")||'<div class="empty">Aucun formulaire pour le moment.</div>'}</div>`;
}
function formQuestionEditor(q,i){
 return `<section class="panel form-question-edit" data-question="${i}"><div class="form-question-head"><b>Question ${i+1}</b><div><button class="btn" type="button" data-form-move="${i}:-1">↑</button><button class="btn" type="button" data-form-move="${i}:1">↓</button><button class="btn danger" type="button" data-form-remove="${i}">×</button></div></div><div class="form-question-grid"><label>Intitulé<input class="field" data-q-title="${i}" value="${esc(q.title||"")}"></label><label>Type<select class="field" data-q-type="${i}"><option value="single" ${q.type==="single"?"selected":""}>Choix unique (une seule réponse)</option><option value="multi" ${q.type==="multi"?"selected":""}>QCM (choix multiples)</option><option value="text" ${q.type==="text"?"selected":""}>Réponse libre</option></select></label></div>${q.type==="text"?"":`<div class="form-options">${(q.options||["Choix 1","Choix 2"]).map((o,j)=>`<div class="form-option"><span>${q.type==="single"?"◯":"☐"}</span><input class="field" data-q-option="${i}:${j}" value="${esc(o)}"><button class="btn" type="button" data-q-option-remove="${i}:${j}">×</button></div>`).join("")}</div><button class="btn form-add-option" type="button" data-q-option-add="${i}">+ Ajouter un choix</button>`}<label class="form-required"><input type="checkbox" data-q-required="${i}" ${q.required===false?"":"checked"}> Réponse obligatoire</label></section>`;
}
async function openFormEditor(existing=null){
 const isEdit=!!existing, questions=JSON.parse(JSON.stringify(existing?.questions||[]));
 const roleList=await api("/api/discord/roles").catch(()=>[]);
 const own=(me.roles||[]).map(x=>String(typeof x==="string"?x:x.id||x.discordId));
 const roles=roleList.filter(r=>own.includes(String(r.id)));
 const wrap=document.createElement("div");wrap.className="modal-backdrop";
 wrap.innerHTML=`<div class="modal form-editor-modal"><div class="modal-heading"><h2>${isEdit?"Modifier le formulaire":"Nouveau formulaire"}</h2><button class="btn" data-form-close>×</button></div>
 <div class="panel form-main-fields"><label>Titre<input class="field" name="title" value="${esc(existing?.title||"")}"></label><label>Description<div class="editor-toolbar">${["G","/","Gl","S","B","⌫ Effacer","#","##","###","####","• Liste"].map((x,i)=>`<button class="btn" type="button" data-format="formdesc:${i}">${x}</button>`).join("")}<button class="btn" type="button" data-form-preview>Afficher la mise en forme</button></div><textarea class="field" name="description" rows="4">${esc(existing?.description||"")}</textarea><div class="form-description-preview" hidden></div></label><label>Destiné à<select class="field" name="target"><option value="all">Tout le staff</option>${roles.map(r=>`<option value="${esc(r.id)}" ${String(existing?.targetRoleId||"")===String(r.id)?"selected":""}>${esc(r.name)}</option>`).join("")}</select></label><label class="form-anonymous"><input type="checkbox" name="anonymous" ${existing?.anonymous?"checked":""}> Réponses anonymes (les résultats n'affichent pas les noms)</label></div>
 <div class="form-question-list">${questions.map(formQuestionEditor).join("")}</div><div class="form-editor-bottom"><div><button class="btn" data-form-add="single">+ Choix unique (une seule réponse)</button><button class="btn" data-form-add="multi">+ QCM (choix multiples)</button><button class="btn" data-form-add="text">+ Réponse libre</button></div><div><button class="btn" data-form-close>Annuler</button><button class="btn primary" data-form-save>${isEdit?"Enregistrer":"Publier le formulaire"}</button></div></div></div>`;
 document.body.append(wrap);
 const close=()=>wrap.remove();wrap.querySelectorAll("[data-form-close]").forEach(b=>b.onclick=close);
 const draw=()=>{wrap.querySelector(".form-question-list").innerHTML=questions.map(formQuestionEditor).join("")};
 wrap.addEventListener("click",async e=>{
  const b=e.target.closest("button");if(!b)return;
  if(b.dataset.formAdd){questions.push({title:"",type:b.dataset.formAdd,options:["Choix 1","Choix 2"],required:true});draw()}
  if(b.dataset.formRemove!==undefined){questions.splice(+b.dataset.formRemove,1);draw()}
  if(b.dataset.formMove){const [i,d]=b.dataset.formMove.split(":").map(Number),j=i+d;if(j>=0&&j<questions.length)[questions[i],questions[j]]=[questions[j],questions[i]];draw()}
  if(b.dataset.qOptionAdd!==undefined){questions[+b.dataset.qOptionAdd].options.push(`Choix ${questions[+b.dataset.qOptionAdd].options.length+1}`);draw()}
  if(b.dataset.qOptionRemove){const [i,j]=b.dataset.qOptionRemove.split(":").map(Number);questions[i].options.splice(j,1);draw()}
  if(b.hasAttribute("data-form-preview")){const p=wrap.querySelector(".form-description-preview"),ta=wrap.querySelector('[name="description"]');p.hidden=!p.hidden;p.innerHTML=formDescription(ta.value)}
  if(b.hasAttribute("data-form-save")){
   try{
    questions.forEach((q,i)=>{q.title=wrap.querySelector(`[data-q-title="${i}"]`)?.value.trim()||q.title;q.required=!!wrap.querySelector(`[data-q-required="${i}"]`)?.checked;if(q.type!=="text")q.options=(q.options||[]).map((_,j)=>wrap.querySelector(`[data-q-option="${i}:${j}"]`)?.value.trim()||"").filter(Boolean)});
    const title=wrap.querySelector('[name="title"]').value.trim();if(!title)throw Error("Indique un titre.");
    if(questions.some(q=>!q.title))throw Error("Chaque question ajoutée doit avoir un intitulé.");
    if(questions.some(q=>q.type!=="text"&&q.options.length<2))throw Error("Ajoute au moins deux choix à chaque question.");
    const target=wrap.querySelector('[name="target"]').value,role=roles.find(r=>String(r.id)===target);
    const data={...(existing||{}),title,description:wrap.querySelector('[name="description"]').value,targetType:role?"role":"all",targetRoleId:role?.id||null,targetRoleName:role?.name||"Tout le staff",anonymous:wrap.querySelector('[name="anonymous"]').checked,questions,authorId:existing?.authorId||me.id,authorName:existing?.authorName||me.username,author:existing?.author||me.username,createdAt:existing?.createdAt||new Date().toISOString(),responses:existing?.responses||[],closed:false};
    await api(isEdit?`/api/records/forms/${existing.id}`:"/api/records/forms",{method:isEdit?"PUT":"POST",body:JSON.stringify(data)});
    close();toast(isEdit?"Formulaire modifié.":"Formulaire publié.");await renderForms();
   }catch(err){toast(err.message,"error")}
  }
 });
 wrap.addEventListener("input",e=>{if(e.target.matches("[data-q-title]"))questions[+e.target.dataset.qTitle].title=e.target.value;if(e.target.matches("[data-q-option]")){const [i,j]=e.target.dataset.qOption.split(":").map(Number);questions[i].options[j]=e.target.value}});
 wrap.addEventListener("change",e=>{if(e.target.matches("[data-q-type]")){const i=+e.target.dataset.qType;questions[i].type=e.target.value;draw()}});
}
async function openFormAnswer(form){
 const wrap=document.createElement("div");wrap.className="modal-backdrop";
 wrap.innerHTML=`<div class="modal form-answer-modal"><div class="modal-heading"><h2>${esc(form.title)}</h2><button class="btn" data-form-close>×</button></div>${form.description?`<div class="form-card-description">${formDescription(form.description)}</div>`:""}<div class="form-answer-questions">${(form.questions||[]).map((q,i)=>`<section class="form-answer-question"><label><b>${i+1}. ${esc(q.title)}</b>${q.required===false?"":" *"}</label>${q.type==="text"?`<textarea class="field" data-answer="${i}" rows="4"></textarea>`:(q.options||[]).map((o,j)=>`<label class="form-answer-option"><input type="${q.type==="multi"?"checkbox":"radio"}" name="answer-${i}" value="${esc(o)}" data-answer="${i}"> ${esc(o)}</label>`).join("")}</section>`).join("")}</div><div class="form-editor-bottom"><button class="btn" data-form-close>Annuler</button><button class="btn primary" data-form-submit>Envoyer mes réponses</button></div></div>`;
 document.body.append(wrap);const close=()=>wrap.remove();wrap.querySelectorAll("[data-form-close]").forEach(b=>b.onclick=close);
 wrap.querySelector("[data-form-submit]").onclick=async()=>{
  try{
   const answers=(form.questions||[]).map((q,i)=>{const els=[...wrap.querySelectorAll(`[data-answer="${i}"]`)];return q.type==="text"?els[0]?.value.trim()||"":q.type==="multi"?els.filter(x=>x.checked).map(x=>x.value):els.find(x=>x.checked)?.value||""});
   for(let i=0;i<form.questions.length;i++)if(form.questions[i].required!==false&&(!answers[i]||(Array.isArray(answers[i])&&!answers[i].length)))throw Error(`Réponds à la question ${i+1}.`);
   const responses=form.responses||[];if(responses.some(r=>String(r.userId)===String(me.id)))throw Error("Tu as déjà répondu à ce formulaire.");
   responses.push({userId:me.id,username:me.username,answers,submittedAt:new Date().toISOString()});
   await api(`/api/records/forms/${form.id}`,{method:"PUT",body:JSON.stringify({...form,responses})});
   close();toast("Réponses envoyées.");await renderForms();
  }catch(err){toast(err.message,"error")}
 };
}
async function openFormResults(form){
 const responses=form.responses||[];
 const wrap=document.createElement("div");wrap.className="modal-backdrop";
 wrap.innerHTML=`<div class="modal form-results-modal"><div class="modal-heading"><h2>Résultats · ${esc(form.title)}</h2><button class="btn" data-form-close>×</button></div><p class="muted">${responses.length} réponse(s) enregistrée(s)</p>${responses.length?responses.map((r,i)=>`<article class="panel form-result-card"><h3>${form.anonymous?"Réponse anonyme":esc(r.username||"Membre")}</h3>${(form.questions||[]).map((q,j)=>`<p><b>${esc(q.title)}</b><br>${esc(Array.isArray(r.answers?.[j])?r.answers[j].join(", "):r.answers?.[j]||"—")}</p>`).join("")}</article>`).join(""):'<div class="empty">Aucune réponse pour le moment.</div>'}</div>`;
 document.body.append(wrap);wrap.querySelectorAll("[data-form-close]").forEach(b=>b.onclick=()=>wrap.remove());
}
async function render(){
  document.querySelectorAll(".nav-item[data-page]").forEach(b=>{b.classList.toggle("active",b.dataset.page===currentPage);if(b.dataset.page==="management")b.hidden=!me?.isAdmin});
  const topbarPage=$("#topbarPage"); if(topbarPage) topbarPage.textContent=labels[currentPage]||"Tableau de bord";
  try{
  if(currentPage==="dashboard"){
    const staff=await load("staff"); const reports=await load("reports");
    const followup=await load("followup").catch(()=>[]);
    const pending=reports.filter(x=>x.status!=="Validé").length;
    const ownStaff=staff.find(p=>[p.id,p.discordId,p.userId,p.discordUserId,p.username].some(v=>v!=null&&[me.id,me.username].map(String).includes(String(v))));
    const ownIds=new Set([me.id,me.username,ownStaff?.id,ownStaff?.discordId,ownStaff?.userId,ownStaff?.discordUserId,ownStaff?.username,ownStaff?.name].filter(Boolean).map(String));
    const todayForEvaluation=isoDate(new Date());
    const ownRoleMappings=await load("roles").catch(()=>[]);
    const ownPoles=staffPoleNames(ownStaff||{roles:(me.roles||[])},ownRoleMappings).map(normalizePoleName);
    const ownEvaluations=followup.filter(x=>x.category==="evaluation"&&(!x.visibleFrom||String(x.visibleFrom)<=todayForEvaluation)&&(x.targetType==="pole"?evaluationMatchesStaffPole(x,ownStaff||{roles:(me.roles||[])},ownRoleMappings):[x.memberId,x.staffId,x.userId,x.discordId,x.member].some(v=>v!=null&&ownIds.has(String(v))))&&Number(x.rating)>0);
    const averageRating=ownEvaluations.length?ownEvaluations.reduce((sum,x)=>sum+Math.max(0,Math.min(5,Number(x.rating)||0)),0)/ownEvaluations.length:0;
    const ratingStars=Array.from({length:5},(_,i)=>i<Math.round(averageRating)?"★":"☆").join("");
    const ratingLabel=ownEvaluations.length?`Note moyenne : ${averageRating.toFixed(1).replace(".",",")}/5 · ${ownEvaluations.length} évaluation(s)`:"Aucune évaluation pour le moment";
    const onlineData=await api("/api/discord/online-staff").catch(()=>({members:[],available:false}));
    window.__waveOnlineStaff=onlineData.members||[];
    content.innerHTML=`<div class="dashboard-heading"><div><span class="section-kicker">VUE D'ENSEMBLE</span><h2>Tableau de bord</h2><p class="muted">Retrouve ici les informations essentielles de ton équipe.</p></div><span class="live-chip"><i></i> Panel opérationnel</span></div>
      <div class="overview-grid overview-grid-stacked">
        <div class="overview-card"><span class="overview-icon blue-icon">♙</span><div><small>MEMBRES ENREGISTRÉS</small><strong>${staff.length}</strong><span class="overview-note">Équipe référencée</span></div></div>
        <div class="overview-card overview-report-combined"><span class="overview-icon cyan-icon">▤</span><div class="overview-report-metrics overview-report-vertical"><div><small>COMPTES RENDUS</small><strong>${reports.length}</strong><span class="overview-note">Rapports enregistrés</span></div><div><small>EN ATTENTE</small><strong>${pending}</strong><span class="overview-note">À traiter ou valider</span></div></div></div>
        <section class="overview-card overview-online-card"><span class="overview-icon green-icon">●</span><div><small>STAFF EN LIGNE</small><strong>${onlineData.available?onlineData.members.length:"—"}</strong><span class="overview-note">${onlineData.available?"Connectés sur Discord":"Active l'intention Presence du bot pour afficher le statut Discord"}</span>${onlineData.members?.length?`<button type="button" class="btn online-staff-view" data-action="online-staff-show">Voir les membres connectés</button>`:""}</div></section>
      </div>
      <div class="dashboard-panels">
        <section class="panel dashboard-panel quick-panel"><div class="panel-heading"><div><span class="panel-symbol">⌘</span><h3>Accès rapides</h3></div><span class="panel-caption">NAVIGATION</span></div><div class="quick-links">
          ${(()=>{const elevated=me.isAdmin||(me.roles||[]).some(id=>["1541550722032730182","1541584163050622996","1541456102699302953"].includes(String(id)));const links=["staff","reglement","followup","reports",...(elevated?["hr"]:[])];return links.map((k,i)=>`<button class="quick-link" data-action="go:${k}"><span class="quick-link-icon">${["♙","▤","◷","▤","♧"][i]}</span><span><b>${labels[k]}</b><small>Accéder à la rubrique</small></span><span class="quick-arrow">↗</span></button>`).join("")})()}
        </div></section>
        <section class="panel dashboard-panel discord-panel"><div class="panel-heading"><div><span class="panel-symbol">◈</span><h3>Synchronisation Discord</h3></div><span class="discord-status"><i></i> Connecté</span></div><div class="discord-art"><span class="discord-orb">W</span><div><b>Ton serveur est prêt</b><p class="muted">Récupère les membres et leurs rôles depuis Discord pour garder ton équipe à jour.</p></div></div>${btn("Synchroniser le staff","sync","primary")}</section>
      </div>
      <section class="panel personal-activity-panel"><div class="panel-heading"><div><span class="panel-symbol">▥</span><h3>Mon activité sur le panel</h3></div><span class="panel-caption activity-rating-stars" title="${esc(ratingLabel)}" aria-label="${esc(ratingLabel)}">${ratingStars}</span></div><div id="personalActivityChart" class="activity-chart"><span class="muted">Chargement de l'activité…</span></div></section>
      <section class="panel activity-panel"><div class="panel-heading"><div><span class="panel-symbol">◷</span><h3>Derniers comptes rendus</h3></div>${btn("Voir les comptes rendus","go:reports")}</div>
      ${reports.slice(0,4).map(r=>`<div class="activity-row"><span class="activity-bullet"></span><div><b>${esc(r.title||"Compte rendu hebdomadaire")}</b><small>${esc(r.author||"Membre du staff")} · ${esc(r.week||"Date non précisée")}</small></div><span class="tag ${r.status==="Validé"?"green":"blue"}">${esc(r.status||"En attente")}</span></div>`).join("")||`<div class="empty">Aucun compte rendu enregistré pour le moment.</div>`}</section>`;
    try{const activity=await api("/api/activity/me");const chart=$("#personalActivityChart");if(chart){const max=Math.max(1,...activity.days.map(x=>x.count));chart.innerHTML=activity.days.map(x=>`<div class="activity-chart-day" title="${x.label} · ${x.count} action(s)"><span style="height:${Math.max(4,x.count/max*100)}%"></span><small>${x.label}</small></div>`).join("")+`<b class="activity-chart-total">${activity.total} actions enregistrées</b>`}}catch{}
  } else if(currentPage==="staff-profile"){
    const people=await load("staff");
    let p=people.find(x=>String(x.id)===String(selectedStaffId)||String(x.discordId)===String(selectedStaffId)||String(x.userId)===String(selectedStaffId));
    const isOwnProfile=String(selectedStaffId)===String(me.id);
    if(!p&&isOwnProfile){
      const discordRoles=await api("/api/discord/roles").catch(()=>[]);
      const roleIds=(me.roles||[]).map(r=>String(typeof r==="string"?r:r.id||r.discordId));
      p={id:me.id,discordId:me.id,userId:me.id,username:me.username,name:me.global_name||me.username,avatar:me.avatar,roles:discordRoles.filter(r=>roleIds.includes(String(r.id))).map(r=>({id:r.id,name:r.name,color:r.color,position:r.position})),status:"Actif"};
    }
    if(!p){content.innerHTML=head("Fiche introuvable","Ce membre n'est plus disponible.",btn("Retour au staff","go:staff"));return}
    const followup=await load("followup").catch(()=>[]);
    const reports=await load("reports").catch(()=>[]);
    const roleMappings=await load("roles").catch(()=>[]);
    const personPoles=staffPoleNames(p,roleMappings).map(normalizePoleName);
    const ids=new Set([p.id,p.discordId,p.userId,p.discordUserId,p.username,p.name].filter(Boolean).map(String));
    const belongs=x=>[x.memberId,x.staffId,x.userId,x.discordId,x.member].some(v=>v!=null&&ids.has(String(v)));
    const sanctions=followup.filter(x=>x.category==="sanction"&&belongs(x));
    const todayForEvaluation=isoDate(new Date());
    const evaluations=followup.filter(x=>x.category==="evaluation"&&(!x.visibleFrom||String(x.visibleFrom)<=todayForEvaluation)&&(x.targetType==="pole"?evaluationMatchesStaffPole(x,p,roleMappings):belongs(x)));
    const absences=followup.filter(x=>x.category==="absence"&&belongs(x));
    const myReports=reports.filter(x=>[x.authorId,x.userId,x.memberId].some(v=>v!=null&&ids.has(String(v))));
    const roleList=(p.roles||[]).map(r=>typeof r==="string"?{name:r}:r);
    const servers=p.servers||p.discordServers||p.guilds||[];
    const serverItems=Array.isArray(servers)?servers:[];
    const rawHistory=p.history||p.timeline||p.activityLog||p.events||[];
    const history=Array.isArray(rawHistory)?rawHistory.slice():[];
    if(p.joinedAt||p.arrivedAt||p.createdAt)history.push({title:"Arrivée dans le staff",date:p.joinedAt||p.arrivedAt||p.createdAt,detail:"Membre ajouté au panel"});
    history.sort((a,b)=>new Date(b.date||b.createdAt||0)-new Date(a.date||a.createdAt||0));
    const dateTime=x=>{if(!x)return "—";const d=new Date(x);return Number.isNaN(d.getTime())?esc(x):d.toLocaleString("fr-FR",{day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"})};
    const roleHistory=history.map(h=>`<div class="staff-profile-event"><i></i><div><b>${esc(h.title||h.action||h.type||"Activité")}</b><small>${dateTime(h.date||h.createdAt)} · ${esc(h.author||h.by||"Système")}</small><p>${esc(h.detail||h.description||h.role||"")}</p></div></div>`).join("");
    content.innerHTML=head(`${isOwnProfile?"Mon profil":""}${isOwnProfile?" · ":""}${esc(p.name||p.username||"Membre")}`,isOwnProfile?"Ton espace personnel : informations, sanctions et suivi de ton activité.":"Fiche membre détaillée",(me.isAdmin&&!isOwnProfile?btn("⚠ Alerte","staff-alert","primary")+" "+btn("✉ Convocation","staff-convocation","")+" "+btn("Sanction","staff-sanction",""):"")+btn("← Retour au tableau de bord","go:dashboard"))+
    `<div class="staff-profile-top"><div class="staff-profile-identity">${p.avatar?`<img src="${esc(p.avatar)}" alt="">`:`<span class="staff-profile-avatar">${esc((p.name||p.username||"?").slice(0,1))}</span>`}<div><h2>${esc(p.name||p.username||"Membre")}</h2><p>@${esc(p.username||"—")} · ID Discord ${esc(p.discordId||p.userId||p.id||"—")}</p><span class="staff-status ${String(p.status||"Actif").toLowerCase()==="inactif"?"is-inactive":""}">${esc(p.status||"Actif")}</span></div></div></div>
    <div class="staff-profile-grid">
      <section class="panel staff-profile-info"><h3>Informations</h3><div class="staff-profile-kv"><span>Rôles</span><div class="staff-role-list">${roleList.map(roleBadge).join("")||"—"}</div></div><div class="staff-profile-kv"><span>Arrivée</span><b>${frShortDate(p.joinedAt||p.arrivedAt||p.createdAt)}</b></div><div class="staff-profile-kv"><span>Dernière activité Discord</span><b>${relativeDate(p.lastActivityAt||p.updatedAt||p.createdAt)}</b></div><div class="staff-profile-kv"><span>Dernière ouverture du panel</span><b>${p.panelLastSeen?dateTime(p.panelLastSeen):"Non disponible"}</b></div><div class="staff-profile-kv"><span>Side</span><b>${esc(p.side||"—")}</b></div></section>
      <section class="panel staff-profile-servers"><h3>Serveurs Discord (${serverItems.length})</h3><small class="muted">Serveurs associés à ce membre</small><div class="staff-profile-server-list">${serverItems.map(g=>`<div><span>${esc(g.icon||"🌐")}</span><b>${esc(g.name||g.guildName||g)}</b><small>${esc(g.id||g.guildId||"")}</small></div>`).join("")||`<p class="muted">Aucune liste de serveurs Discord disponible pour ce membre.</p>`}</div></section>
    </div>
    <section class="panel staff-profile-section"><h3>Sanctions</h3><div class="table-wrap"><table><thead><tr><th>TYPE</th><th>NIVEAU</th><th>MOTIF</th><th>DATE</th><th>EXPIRE LE</th><th>PAR</th><th>ÉTAT</th><th>NOTIFIÉ</th></tr></thead><tbody>${sanctions.map(x=>`<tr><td>${esc(x.type||"—")}</td><td>${esc(x.rank||"—")}</td><td>${esc(x.reason||"—")}</td><td>${frDate(x.date)}</td><td>${frDate(x.expiresAt)}</td><td>${esc(x.author||"—")}</td><td>${esc(x.status||"—")}</td><td>${x.notified?"Oui":"Non"}</td></tr>`).join("")||`<tr><td colspan="8" class="empty">Aucune sanction.</td></tr>`}</tbody></table></div></section>
    <section class="staff-profile-personal-stats"><article class="panel"><small>SANCTIONS</small><strong>${sanctions.filter(x=>x.status==="Active").length}</strong><span>Active(s)</span></article><article class="panel"><small>ABSENCES</small><strong>${absences.length}</strong><span>Enregistrée(s)</span></article><article class="panel"><small>COMPTES RENDUS</small><strong>${myReports.length}</strong><span>Déposé(s)</span></article></section>
    <section class="panel staff-profile-section"><h3>Mes absences</h3><div class="table-wrap"><table><thead><tr><th>DÉBUT</th><th>FIN</th><th>MOTIF</th><th>ÉTAT</th></tr></thead><tbody>${absences.map(x=>`<tr><td>${frDate(x.startDate||x.date)}</td><td>${frDate(x.endDate||x.expiresAt)}</td><td>${esc(x.reason||x.motif||"—")}</td><td>${esc(x.status||"—")}</td></tr>`).join("")||`<tr><td colspan="4" class="empty">Aucune absence enregistrée.</td></tr>`}</tbody></table></div></section>
    <section class="panel staff-profile-section"><h3>Mes comptes rendus</h3><div class="table-wrap"><table><thead><tr><th>TITRE</th><th>PÉRIODE</th><th>DATE</th><th>ÉTAT</th></tr></thead><tbody>${myReports.map(x=>`<tr><td>${esc(x.title||"Compte rendu")}</td><td>${esc(x.week||x.period||"—")}</td><td>${frDate(x.date||x.createdAt)}</td><td>${esc(x.status||"—")}</td></tr>`).join("")||`<tr><td colspan="4" class="empty">Aucun compte rendu enregistré.</td></tr>`}</tbody></table></div></section>
    <section class="panel staff-profile-section"><h3>Évaluations</h3>${evaluations.map(x=>`<article class="staff-profile-evaluation"><div><b>${esc(x.period||"Évaluation")}</b><strong>${"★".repeat(Number(x.rating)||0)}${"☆".repeat(5-(Number(x.rating)||0))}</strong></div>${x.strengths?`<p><small>POINTS FORTS</small><br>${esc(x.strengths)}</p>`:""}${x.improvements?`<p><small>AXES D'AMÉLIORATION</small><br>${esc(x.improvements)}</p>`:""}${x.comment?`<p>${esc(x.comment)}</p>`:""}<footer>Par ${esc(x.author||"—")} · ${frDate(x.date)}</footer></article>`).join("")||`<p class="muted">Aucune évaluation.</p>`}</section>
    <section class="panel staff-profile-section"><h3>Parcours</h3><div class="staff-profile-timeline">${roleHistory||`<p class="muted">Aucun historique de parcours enregistré pour ce membre.</p>`}</div></section>`;
  } else if(currentPage==="staff"){
    let people=await load("staff");
    const roleNames=[...new Set(people.flatMap(p=>(p.roles||[]).map(r=>typeof r==="string"?r:r.name).filter(Boolean)))].sort((a,b)=>a.localeCompare(b,"fr"));
    const sideNames=[...new Set(people.map(p=>p.side).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"fr"));
    const poleNames=[...new Set(people.map(p=>p.pole||p.function).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"fr"));
    const savedFilters=(()=>{try{return JSON.parse(localStorage.getItem("wave-staff-saved-filters")||"[]")}catch{return []}})();
    const options=(items,allLabel)=>`<option value="all">${allLabel}</option>${items.map(x=>`<option value="${esc(x)}">${esc(x)}</option>`).join("")}`;
    const dateVal=x=>{if(!x)return "";const d=new Date(x);return Number.isNaN(d.getTime())?"":d.toISOString().slice(0,10)};
    const savedOptions=savedFilters.map((f,i)=>`<option value="${i}">${esc(f.name)}</option>`).join("");
    content.innerHTML=head("Staff","Membres du staff visibles selon vos permissions.",btn("Synchroniser Discord","sync","primary")+" "+(me.isAdmin?btn("Message personnalisé","staff-message-bulk"):"")+" "+btn("Ajouter un membre","add-staff"))+
    `<section class="staff-advanced-filters">
      <div class="staff-filter-saved"><select class="field" id="staffSavedFilter"><option value="">Filtres enregistrés…</option>${savedOptions}</select><button class="btn" id="staffSaveFilter" type="button">Enregistrer les filtres</button></div>
      <div class="staff-filter-grid">
        <input class="field" id="staffSearch" placeholder="Pseudo serveur, nom Discord ou ID Discord">
        <select class="field" id="staffStatusFilter"><option value="all">Statut : tous (hors partis)</option><option value="Actif">Actif</option><option value="Inactif">Inactif</option><option value="Parti">Parti</option></select>
        <select class="field" id="staffSideFilter">${options(sideNames,"Side : toutes")}</select>
        <select class="field" id="staffRoleFilter">${options(roleNames,"Rôle : tous")}</select>
        <select class="field" id="staffPoleFilter">${options(poleNames,"Pôle : tous")}</select>
        <label class="staff-date-label">Arrivé du <input class="field" type="date" id="staffDateFrom"></label>
        <label class="staff-date-label">au <input class="field" type="date" id="staffDateTo"></label>
        <select class="field" id="staffSort"><option value="name">Tri : nom</option><option value="role">Tri : rôle Discord</option><option value="joined-desc">Tri : arrivée récente</option><option value="joined-asc">Tri : arrivée ancienne</option><option value="activity-desc">Tri : activité récente</option><option value="activity-asc">Tri : activité ancienne</option></select>
        <button class="btn" id="staffResetFilters" type="button">Réinitialiser</button>
      </div>
    </section>
    <div class="table-wrap staff-table-wrap"><table class="staff-table"><thead><tr><th class="staff-check"><input type="checkbox" id="staffSelectAll" aria-label="Sélectionner tous les membres du staff" title="Sélectionner tous les membres du staff"></th><th>Membre</th><th>Rôles</th><th>Side</th><th>Statut</th><th>Arrivée</th><th>Activité</th><th></th></tr></thead><tbody id="staffTableBody"></tbody></table></div>`;
    const filterIds=["staffSearch","staffStatusFilter","staffSideFilter","staffRoleFilter","staffPoleFilter","staffDateFrom","staffDateTo","staffSort"];
    const getFilterState=()=>Object.fromEntries(filterIds.map(id=>[id,$("#"+id)?.value||""]));
    const applyFilterState=state=>filterIds.forEach(id=>{if($("#"+id)&&state[id]!==undefined)$("#"+id).value=state[id]});
    const maxRole=p=>Math.max(0,...(p.roles||[]).map(r=>typeof r==="object"?Number(r.position)||0:0));
    const drawStaff=()=>{
      const q=$("#staffSearch").value.trim().toLocaleLowerCase("fr");
      const status=$("#staffStatusFilter").value,side=$("#staffSideFilter").value,role=$("#staffRoleFilter").value,pole=$("#staffPoleFilter").value;
      const from=$("#staffDateFrom").value,to=$("#staffDateTo").value,sort=$("#staffSort").value;
      let filtered=people.filter(p=>{
        const roleList=(p.roles||[]).map(r=>typeof r==="string"?r:r.name||"");
        const joined=dateVal(p.joinedAt||p.arrivedAt||p.createdAt);
        const searchable=[p.name,p.username,p.discordId,p.userId,p.discordUserId,p.id,...roleList,p.side,p.pole,p.function].join(" ").toLocaleLowerCase("fr");
        return (!q||searchable.includes(q))&&(status==="all"?(String(p.status||"Actif").toLowerCase()!=="parti"):(p.status||"Actif")===status)&&(side==="all"||(p.side||"")===side)&&(role==="all"||roleList.includes(role))&&(pole==="all"||(p.pole||p.function||"")===pole)&&(!from||(joined&&joined>=from))&&(!to||(joined&&joined<=to));
      });
      filtered.sort((a,b)=>{
        if(sort==="role")return maxRole(b)-maxRole(a);
        if(sort==="joined-desc"||sort==="joined-asc"){const d=(new Date(b.joinedAt||b.arrivedAt||b.createdAt||0).getTime()||0)-(new Date(a.joinedAt||a.arrivedAt||a.createdAt||0).getTime()||0);return sort==="joined-desc"?d:-d}
        if(sort==="activity-desc"||sort==="activity-asc"){const d=(new Date(b.lastActivityAt||b.updatedAt||b.createdAt||0).getTime()||0)-(new Date(a.lastActivityAt||a.updatedAt||a.createdAt||0).getTime()||0);return sort==="activity-desc"?d:-d}
        return String(a.name||a.username||"").localeCompare(String(b.name||b.username||""),"fr");
      });
      $("#staffTableBody").innerHTML=filtered.map(p=>`<tr><td class="staff-check"><input type="checkbox" class="staff-row-select" value="${esc(p.discordId||p.userId||p.id)}" aria-label="Sélectionner ${esc(p.name||p.username||"membre")}"></td><td><div class="staff-person staff-profile-open" data-action="staff-profile:${esc(p.id)}" role="button" tabindex="0" title="Ouvrir la fiche du membre">${p.avatar?`<img class="staff-avatar" src="${esc(p.avatar)}" alt="">`:`<span class="staff-avatar staff-avatar-fallback">${esc((p.name||p.username||"?").slice(0,1).toUpperCase())}</span>`}<span><b>${esc(p.name||p.username||p.id)} ${((Date.now()-new Date(p.firstSeenAt||p.joinedAt||p.createdAt||0).getTime())>=0&&(Date.now()-new Date(p.firstSeenAt||p.joinedAt||p.createdAt||0).getTime())<=4*86400000)?'<em class="new-staff-badge">NOUVEAU</em>':''}</b><small>@${esc(p.username||p.discordId||p.id||"")}</small></span></div></td><td><div class="staff-role-list">${(p.roles||[]).slice().sort((x,y)=>(Number(y.position)||0)-(Number(x.position)||0)).map(roleBadge).join("")||"—"}</div></td><td>${esc(p.side||"—")}</td><td><span class="staff-status ${String(p.status||"Actif").toLowerCase()==="inactif"?"is-inactive":""}">${esc(p.status||"Actif")}</span></td><td>${frShortDate(p.joinedAt||p.arrivedAt||p.createdAt)}</td><td class="staff-activity">${relativeDate(p.lastActivityAt||p.updatedAt||p.createdAt)}</td><td class="staff-actions">${me.isAdmin?btn("✉","staff-message:"+p.id):""} ${btn("⋯","edit-staff:"+p.id)}</td></tr>`).join("")||`<tr><td colspan="8" class="empty">Aucun membre ne correspond aux filtres.</td></tr>`;
      $("#staffSelectAll").checked=false;
      $("#staffSelectAll").indeterminate=false;
    };
    filterIds.forEach(id=>$("#"+id).addEventListener("input",drawStaff));
    // La case d'en-tête sélectionne/désélectionne tous les membres actuellement affichés.
    $("#staffSelectAll").addEventListener("change",e=>{
      const checked=e.currentTarget.checked;
      $("#staffTableBody").querySelectorAll(".staff-row-select").forEach(box=>{box.checked=checked});
    });
    $("#staffTableBody").addEventListener("change",e=>{
      if(!e.target.matches(".staff-row-select"))return;
      const boxes=[...$("#staffTableBody").querySelectorAll(".staff-row-select")];
      $("#staffSelectAll").checked=boxes.length>0&&boxes.every(box=>box.checked);
      $("#staffSelectAll").indeterminate=boxes.some(box=>box.checked)&&!boxes.every(box=>box.checked);
    });
    $("#staffResetFilters").onclick=()=>{filterIds.forEach(id=>{const el=$("#"+id);if(el)el.value=el.tagName==="SELECT"?(id==="staffSort"?"name":"all"):""});drawStaff()};
    $("#staffSavedFilter").onchange=e=>{if(e.target.value!==""){const f=savedFilters[Number(e.target.value)];if(f)applyFilterState(f.state);drawStaff()}};
    $("#staffSaveFilter").onclick=()=>{const name=prompt("Nom de ce filtre :");if(!name?.trim())return;savedFilters.push({name:name.trim(),state:getFilterState()});localStorage.setItem("wave-staff-saved-filters",JSON.stringify(savedFilters));toast("Filtre enregistré");render()};
    drawStaff();
  } else if(currentPage==="boards"){
    const boards=await load("boards");
    content.innerHTML=head("To do list","Organise les tâches de ton équipe dans des listes.",btn("Nouveau tableau","new-board","primary"))+
      `<div class="grid">${boards.map(b=>`<div class="panel"><h3>${esc(b.title)}</h3><p class="muted">${(b.columns||[]).length} catégories · ${(b.columns||[]).reduce((n,c)=>n+(c.cards||[]).length,0)} cartes</p>${btn("Ouvrir","open-board:"+b.id)} ${btn("Modifier","edit-board:"+b.id)} ${btn("Supprimer","delete:boards:"+b.id)}</div>`).join("")||`<div class="empty">Aucun tableau créé.</div>`}</div>`;
  } else if(currentPage==="board-detail"){
    const b=cache.activeBoard;
    const accessLabel=({personal:"Personnel",pole:"Pôle : "+(b.access?.pole||""),shared:"Partagé",roles:"Rôles"})[b.access?.type||"personal"];
    content.innerHTML=head(esc(b.title),"Tableau · "+accessLabel,btn("Ajouter une liste","add-column","primary")+" "+btn("Retour aux tableaux","go:boards"))+
      `<div class="board-grid">${(b.columns||[]).map((c,i)=>`<div class="board-col"><div class="board-col-head"><h3>${esc(c.title)} <span>${(c.cards||[]).length}</span></h3>${btn("✎","edit-column:"+i)} ${btn("×","remove-column:"+i)}</div>${(c.cards||[]).map((card,j)=>`<article class="board-item priority-${esc(card.priority||"low")}">${`<span class="priority-pill">${({urgent:"Urgente",medium:"Moyenne",low:"Basse"})[card.priority||"low"]}</span>`}<div class="board-card-title">${card.done?`<s>${esc(card.title)}</s>`:`<b>${esc(card.title)}</b>`}<label class="board-done"><input type="checkbox" data-action="toggle-card:${i}:${j}" ${card.done?"checked":""}> Terminé</label></div>${card.description?`<p class="muted">${esc(card.description)}</p>`:""}${card.image?`<img class="board-card-image" src="${esc(card.image)}" alt="">`:""}${card.dueDate?`<small class="board-card-meta">📅 ${new Date(card.dueDate+"T00:00:00").toLocaleDateString("fr-FR")}</small>`:""}${card.checklist?.length?`<div class="board-checklist">${card.checklist.map((item,k)=>`<label><input type="checkbox" data-action="toggle-check:${i}:${j}:${k}" ${item.done?"checked":""}> ${esc(item.text)}</label>`).join("")}</div>`:""}${card.assigneeNames?.length?`<small class="board-card-meta">Membres : ${esc(card.assigneeNames.join(", "))}</small>`:""}<div class="board-card-actions">${btn("Modifier","edit-card:"+i+":"+j)} ${btn("Supprimer","remove-card:"+i+":"+j)}</div></article>`).join("")}${btn("+ Ajouter une carte","add-card:"+i)}</div>`).join("")}</div>`;
  } else if(currentPage==="reports"){
    const rs=await load("reports");
    content.innerHTML=head("Comptes rendus","Suivi des comptes rendus hebdomadaires.",me.isAdmin?btn("Personnaliser le formulaire","edit-template"):"")+renderReportsContent(rs);
  } else if(currentPage==="roles"){
    const organisation=[
      {group:"grades",title:"Administrateur",icon:"♛",summary:"Pilotage général de Wave",missions:["Gérer le serveur dans son ensemble.","Superviser les différentes équipes et leurs responsables.","Prendre les décisions importantes pour le fonctionnement du serveur."],responsibilities:["Veiller au respect du règlement et des procédures.","Assurer la coordination entre les pôles et les équipes.","Garantir le bon fonctionnement général de Wave."],expectations:["Faire preuve de discernement et d'impartialité.","Communiquer clairement les décisions et les priorités.","Assurer un suivi régulier des équipes et des situations importantes."]},
      {group:"grades",title:"Responsable",icon:"🛡️",summary:"Application du règlement et accompagnement des joueurs",missions:["Veiller au respect des règles sur le serveur.","Intervenir en cas de problème et gérer les conflits.","Accompagner les joueurs et répondre à leurs interrogations."],responsibilities:["Appliquer les sanctions de manière juste et proportionnée.","Faire remonter les situations importantes à la direction.","Assurer le suivi des interventions nécessitant une attention particulière."],expectations:["Rester calme, respectueux et impartial.","Connaître le règlement et appliquer les procédures.","Rédiger des interventions claires lorsque cela est nécessaire."]},
      {group:"grades",title:"Staff",icon:"🤝",summary:"Aide et orientation des joueurs",missions:["Accompagner les joueurs dans leurs premiers pas.","Répondre aux questions sur le fonctionnement du serveur.","Orienter les joueurs vers le service ou le membre du staff compétent."],responsibilities:["Fournir des informations fiables et compréhensibles.","Identifier les demandes qui nécessitent une intervention supérieure.","Adopter une attitude accueillante et patiente."],expectations:["Être disponible et à l'écoute.","Ne pas intervenir au-delà de ses prérogatives.","Transmettre correctement les demandes non résolues."]},
      {group:"grades",title:"Support",icon:"🎧",summary:"Accueil et traitement des demandes d'assistance",missions:["Accueillir les joueurs et prendre en charge leurs demandes.","Traiter les questions et problèmes courants.","Transmettre les situations complexes aux membres supérieurs."],responsibilities:["Assurer un premier niveau d'assistance efficace.","Suivre les demandes jusqu'à leur prise en charge.","Communiquer avec clarté et courtoisie."],expectations:["Faire preuve de réactivité et de sérieux.","Rester patient et professionnel.","Demander de l'aide lorsqu'une demande dépasse ses compétences."]},
      {group:"complementaires",title:"GGO – Pôle illégal",icon:"⚔️",summary:"Supervision et développement de la scène illégale",missions:["Superviser et accompagner le développement de la scène illégale.","Veiller à la cohérence du RP illégal.","Assurer le suivi des organisations et des activités concernées."],responsibilities:["Suivre l'évolution des organisations illégales.","Identifier les déséquilibres et les problèmes de cohérence.","Faire remonter les besoins et situations à la direction."],expectations:["Connaître les enjeux du RP illégal.","Faire preuve d'équité entre les organisations.","Maintenir un suivi régulier et constructif."]},
      {group:"complementaires",title:"Référent illégal",icon:"🗝️",summary:"Interlocuteur entre le staff et les organisations illégales",missions:["Faire le lien entre le staff et les organisations illégales.","Accompagner les responsables des organisations.","Suivre leur évolution et la qualité de leur RP."],responsibilities:["Faciliter les échanges entre les organisations et le staff.","Veiller à l'équilibre et à la qualité du RP illégal.","Transmettre les demandes et difficultés aux interlocuteurs concernés."],expectations:["Être disponible et impartial.","Assurer une communication régulière avec les responsables.","Traiter les organisations avec cohérence et équité."]},
      {group:"complementaires",title:"Pôle légal",icon:"⚖️",summary:"Supervision et accompagnement de la scène légale",missions:["Superviser la scène légale et accompagner les entreprises et services légaux.","Veiller à la cohérence des activités légales.","Contribuer au développement du RP légal."],responsibilities:["Suivre les besoins et l'évolution des structures légales.","Encourager des interactions cohérentes et qualitatives.","Faire remonter les difficultés et propositions d'amélioration."],expectations:["Connaître les activités et enjeux du RP légal.","Rester impartial entre les différentes structures.","Assurer un accompagnement régulier."]},
      {group:"complementaires",title:"Responsable Animation",icon:"🎭",summary:"Organisation et coordination des événements",missions:["Organiser, préparer et superviser les événements du serveur.","Coordonner les animateurs et répartir les missions.","Proposer de nouvelles idées pour dynamiser Wave."],responsibilities:["Veiller au bon déroulement des animations.","Anticiper les besoins humains et matériels.","Assurer le suivi des événements et de leur qualité."],expectations:["Être organisé, créatif et réactif.","Communiquer les consignes aux animateurs.","Préparer les événements suffisamment en amont."]},
      {group:"complementaires",title:"Animateur",icon:"🎉",summary:"Création et réalisation des animations",missions:["Participer à la création et à la réalisation des événements.","Accompagner les joueurs durant les animations.","Proposer des activités immersives et de qualité."],responsibilities:["Respecter le déroulé et les consignes de l'événement.","Aider les participants et gérer les besoins sur place.","Signaler les difficultés au Responsable Animation."],expectations:["Faire preuve d'énergie, de créativité et d'esprit d'équipe.","Adopter une attitude accueillante avec les joueurs.","S'impliquer dans la préparation et la réalisation des activités."]}
    ];
    const roleCard=item=>`<article class="org-role-card"><div class="org-role-icon">${item.icon}</div><div class="org-role-copy"><span class="org-role-kicker">${item.group==="grades"?"GRADE PRINCIPAL":"PÔLE & FONCTION"}</span><h3>${esc(item.title)}</h3><p>${esc(item.summary)}</p></div><button class="btn org-role-open" data-action="org-role:${encodeURIComponent(item.title)}">Consulter la fiche</button></article>`;
    content.innerHTML=`<div class="org-page-heading"><div><span class="section-kicker">WAVE FA · ORGANISATION INTERNE</span><h2>Organisation du Staff</h2><p class="muted">Retrouve les grades, les pôles et les responsabilités de chaque fonction au sein de Wave.</p></div></div>
      <div class="org-section"><div class="org-section-heading"><div><span class="org-section-index">01</span><h3>Grades principaux</h3></div><span class="muted">${organisation.filter(x=>x.group==="grades").length} postes</span></div><div class="org-role-grid">${organisation.filter(x=>x.group==="grades").map(roleCard).join("")}</div></div>
      <div class="org-section"><div class="org-section-heading"><div><span class="org-section-index">02</span><h3>Pôles & fonctions complémentaires</h3></div><span class="muted">${organisation.filter(x=>x.group==="complementaires").length} fonctions</span></div><div class="org-role-grid">${organisation.filter(x=>x.group==="complementaires").map(roleCard).join("")}</div></div>`;
    window.__waveOrganisationRoles=organisation;
  } else if(currentPage==="integration"){
    const [channels,discordRoles]=await Promise.all([api("/api/discord/channels"),api("/api/discord/roles")]);
    content.innerHTML=head("Embed","Crée une annonce mise en forme et publie-la directement dans un salon Discord.")+
      `<section class="panel embed-composer"><div class="form-row"><label>Salon Discord</label><select class="field" id="embedChannel">${channels.map(c=>`<option value="${esc(c.id)}"># ${esc(c.name)}</option>`).join("")}</select></div><div class="form-row"><label>Ping un rôle (facultatif)</label><select class="field" id="embedRole"><option value="">Aucun rôle</option>${discordRoles.map(r=>`<option value="${esc(r.id)}">${esc(r.name)}</option>`).join("")}</select></div><div class="form-row"><label>Titre</label><input class="field" id="embedTitle" maxlength="256"></div><div class="form-row"><label>Description</label><textarea class="field" id="embedDescription" rows="7" maxlength="4000"></textarea></div><div class="form-row"><label>Couleur (hexadécimale)</label><input class="field" id="embedColor" value="#1687ff"></div><div class="form-row"><label>Image (URL facultative)</label><input class="field" id="embedImage" placeholder="https://"></div><button class="btn primary" data-action="embed-send">Publier l'annonce</button></section>`;
  } else if(currentPage==="reglement"){
    const acknowledgement=await api("/api/reglement/ack");
    const rules=[
      ["Présence et activité","Chaque membre du staff doit être présent sur le serveur au minimum 3 jours par semaine. Toute absence de plus de 24h doit être signalée et justifiée auprès de la direction directement via le panel staff."],
      ["Investissement","Être staff implique un réel investissement dans Wave et dans l’organisation des différents événements. Une présence sans participation active ne sera pas considérée comme suffisante."],
      ["Comportement et respect","Chaque membre doit adopter un comportement exemplaire, respectueux et mature, aussi bien en RP qu’en dehors. Les conflits personnels ne doivent jamais impacter le travail du staff."],
      ["Rigueur et professionnalisme","Les consignes de la direction doivent être respectées. Chaque membre doit faire preuve de sérieux, de réactivité et de rigueur dans les tâches qui lui sont confiées."],
      ["Impartialité","Aucun abus de pouvoir, favoritisme ou utilisation des droits staff à des fins personnelles ne sera toléré."],
      ["Évolution et sanctions","Les promotions seront accordées en fonction de l’investissement, de la qualité du RP et du sérieux de chacun. Tout manquement au règlement pourra entraîner un avertissement, une rétrogradation ou un retrait définitif des droits staff. Celles-ci peuvent changer chaque semaines !"],
      ["Engagement","Chaque membre du staff doit réagir à ce règlement pour confirmer qu’il en a pris connaissance et qu’il s’engage à le respecter. Une réaction seule ne garantit pas le maintien au sein du staff. Seuls l’investissement, la présence et le comportement feront la différence."]
    ];
    content.innerHTML=head("Règlement du Staff","Les règles à consulter et respecter par chaque membre de l’équipe Wave.")+
      `<section class="panel regulation-panel"><div class="regulation-intro">Afin de garantir le bon fonctionnement de Wave et de son événement, chaque membre du staff est tenu de respecter les règles suivantes.</div>${rules.map((r,i)=>`<article class="regulation-rule"><span class="regulation-number">${i+1}</span><div><h3>${esc(r[0])}</h3><p>${esc(r[1])}</p></div></article>`).join("")}<div class="regulation-final"><b>La direction se réserve le droit de retirer les droits staff à toute personne ne répondant plus aux attentes de Wave.</b></div><div class="regulation-ack"><div><h3>Confirmation de lecture</h3><p>Réagis au règlement pour confirmer que tu en as pris connaissance et que tu t’engages à le respecter.</p></div><button class="btn primary regulation-react" data-action="reglement-ack" ${acknowledgement.acknowledged?"disabled":""}>${acknowledgement.acknowledged?"✅ Réaction enregistrée":"👍 J’ai lu et j’accepte le règlement"}</button></div><small class="muted regulation-count">${acknowledgement.count} membre${acknowledgement.count>1?"s":" "} ont réagi au règlement.</small>${me.isAdmin?`<button class="btn" data-action="reglement-view-acks">Consulter les réactions</button>`:""}</section>`;
  } else if(currentPage==="hr"){
    const [staff,followup,roles]=await Promise.all([load("staff"),load("followup"),load("roles")]);
    const today=new Date(), todayIso=isoDate(today), monthStart=new Date(today.getFullYear(),today.getMonth(),1);
    // Les trois rôles de pôle sont identifiés par leurs IDs Discord Wave WL.
    // L'ordre correspond à Illégal, Légal puis Animation.
    const poleDefinitions=[
      {name:"Illégal",roleId:"1574330233480544387",keywords:["illegal","illégal"]},
      {name:"Légal",roleId:"1541582324997562478",keywords:["legal","légal"]},
      {name:"Animation",roleId:"1543656451829145671",keywords:["animation","anim"]}
    ];
    const discordRoleNameById=new Map((await api("/api/discord/roles").catch(()=>[])).map(r=>[String(r.id),String(r.name||"")]));
    const memberRoleIds=m=>new Set([...(m.roleIds||[]),...(m.roles||m.discordRoles||[]).map(r=>typeof r==="string"?r:(r.id||r.discordId||r.roleId||""))].filter(Boolean).map(String));
    const poleMembers=def=>staff.filter(m=>memberRoleIds(m).has(def.roleId));
    const isPoleManager=(m,def)=>{
      const ids=memberRoleIds(m);
      const names=[...ids].map(id=>discordRoleNameById.get(id)||"").concat([m.function||"",m.position||"",m.grade||""]);
      return names.some(name=>{const n=normalizePoleName(name);return /(gerant|responsable)/.test(n)&&def.keywords.some(k=>n.includes(normalizePoleName(k)))})
        || (def.name==="Animation"&&names.some(name=>/responsable anim|gerant anim/i.test(name)));
    };
    const poleStats=poleDefinitions.map(def=>{const members=poleMembers(def);const managers=members.filter(m=>isPoleManager(m,def));return {...def,count:members.length,managers}});
    const absences=followup.filter(x=>x.category==="absence"&&["Validée","Active","Approuvée"].includes(x.status));
    const activeAbsences=absences.filter(a=>a.startDate&&a.endDate&&a.startDate<=todayIso&&a.endDate>=todayIso);
    const activeSanctions=followup.filter(x=>x.category==="sanction"&&x.status!=="Retirée"&&(!x.expiresAt||x.expiresAt>=todayIso));
    const evaluations=followup.filter(x=>x.category==="evaluation"&&(!x.visibleFrom||x.visibleFrom<=todayIso));
    const rated=evaluations.filter(x=>Number(x.rating)>0);
    const averageRating=rated.length? rated.reduce((n,x)=>n+Number(x.rating),0)/rated.length:0;
    const absenceDays=(a)=>{if(!a.startDate||!a.endDate)return 0;const st=new Date(a.startDate+"T12:00:00"),en=new Date(a.endDate+"T12:00:00");return Math.max(0,Math.floor((en-st)/86400000)+1)};
    const totalAbsenceDays=absences.reduce((n,a)=>n+absenceDays(a),0);
    const months=Array.from({length:6},(_,i)=>{const d=new Date(today.getFullYear(),today.getMonth()-5+i,1),start=isoDate(d),end=isoDate(new Date(d.getFullYear(),d.getMonth()+1,0));const count=absences.reduce((n,a)=>{if(!a.startDate||!a.endDate||a.startDate>end||a.endDate<start)return n;const from=new Date(Math.max(new Date(a.startDate+"T12:00:00").getTime(),d.getTime())),to=new Date(Math.min(new Date(a.endDate+"T12:00:00").getTime(),new Date(end+"T12:00:00").getTime()));return n+Math.max(0,Math.floor((to-from)/86400000)+1)},0);return {label:d.toLocaleDateString("fr-FR",{month:"short"}).replace(".",""),count}});
    const maxPole=Math.max(1,...poleStats.map(x=>x.count)),maxMonth=Math.max(1,...months.map(x=>x.count));
    const totalStaff=staff.length, absenceRate=totalStaff?Math.round(activeAbsences.length/totalStaff*100):0;
    const poleRows=poleStats.map(p=>`<article class="rh-pole-card"><div class="rh-pole-card-head"><div><b>${esc(p.name)}</b><small>${esc(discordRoleNameById.get(p.roleId)||"Rôle Discord associé")}</small></div><strong>${p.count}</strong></div><div class="rh-bar-track"><span style="width:${Math.round(p.count/maxPole*100)}%"></span></div><div class="rh-pole-managers"><span class="rh-pole-managers-label">Gérant${p.managers.length>1?"s":""} du pôle</span>${p.managers.length?p.managers.map(m=>`<span class="rh-manager-chip">${esc(m.name||m.username||"Membre")}</span>`).join(""):'<span class="muted">Aucun gérant identifié</span>'}</div></article>`).join("");
    const monthBars=months.map(m=>`<div class="rh-month-col" title="${m.count} jour(s) d'absence"><div class="rh-month-value">${m.count}</div><div class="rh-month-track"><span style="height:${Math.max(m.count?7:0,m.count/maxMonth*100)}%"></span></div><small>${esc(m.label)}</small></div>`).join("");
    const sanctionLevels=["Niveau 1","Niveau 2","Niveau 3"].map(level=>({level,count:activeSanctions.filter(s=>s.rank===level).length}));
    const sanctionRows=sanctionLevels.map(x=>`<div class="rh-mini-row"><span>${esc(x.level)}</span><b>${x.count}</b></div>`).join("");
    content.innerHTML=head("Rapport RH","Vue d'ensemble des effectifs, de la présence et du suivi disciplinaire.",`<button class="btn" data-action="hr-refresh">Actualiser</button>`)+
      `<div class="rh-kpi-grid">
        <article class="panel rh-kpi"><span class="rh-kpi-icon blue">♙</span><div><small>EFFECTIF TOTAL</small><strong>${totalStaff}</strong><em>Membres enregistrés</em></div></article>
        <article class="panel rh-kpi"><span class="rh-kpi-icon orange">◷</span><div><small>ABSENTS AUJOURD'HUI</small><strong>${activeAbsences.length}</strong><em>${absenceRate}% de l'effectif</em></div></article>
        <article class="panel rh-kpi"><span class="rh-kpi-icon red">⚑</span><div><small>SANCTIONS EN COURS</small><strong>${activeSanctions.length}</strong><em>Sur l'ensemble du staff</em></div></article>
        <article class="panel rh-kpi"><span class="rh-kpi-icon violet">★</span><div><small>NOTE MOYENNE</small><strong>${rated.length?averageRating.toFixed(1).replace(".",",")+" / 5":"—"}</strong><em>${rated.length} évaluation${rated.length>1?"s":""} notée${rated.length>1?"s":""}</em></div></article>
      </div>
      <div class="rh-chart-grid">
        <section class="panel rh-chart-card"><div class="rh-chart-heading"><div><span class="section-kicker">RÉPARTITION</span><h3>Effectif par pôle</h3></div><span class="rh-chart-caption">${poleStats.length} pôles Discord</span></div><div class="rh-pole-grid">${poleRows}</div></section>
        <section class="panel rh-chart-card"><div class="rh-chart-heading"><div><span class="section-kicker">PRÉSENCE</span><h3>Jours d'absence par mois</h3></div><span class="rh-chart-caption">6 derniers mois</span></div><div class="rh-month-chart">${monthBars}</div><p class="rh-chart-foot">${totalAbsenceDays} jour(s) d'absence cumulés sur les demandes validées.</p></section>
      </div>
      <div class="rh-detail-grid">
        <section class="panel rh-detail-card"><div class="rh-chart-heading"><div><span class="section-kicker">SUIVI DISCIPLINAIRE</span><h3>Sanctions actives par niveau</h3></div></div>${sanctionRows}</section>
        <section class="panel rh-detail-card"><div class="rh-chart-heading"><div><span class="section-kicker">ÉVALUATIONS</span><h3>Qualité du suivi</h3></div></div><div class="rh-eval-summary"><strong>${rated.length?averageRating.toFixed(1).replace(".",",")+" / 5":"—"}</strong><div><span class="rh-stars">${Array.from({length:5},(_,i)=>`<i class="${i<Math.round(averageRating)?"filled":""}">★</i>`).join("")}</span><small>${evaluations.length} évaluation(s) publiée(s) · ${rated.length} avec une note</small></div></div></section>
      </div>`;
  } else if(currentPage==="logs"){
    const logs=await api("/api/logs");
    content.innerHTML=head("Logs","Historique détaillé des actions administratives.")+`<section class="panel"><div class="form-row"><label>Rechercher dans les logs</label><input class="field" id="logsSearch" placeholder="Utilisateur, action, cible..."></div><div class="table-wrap"><table><thead><tr><th>Date</th><th>Utilisateur</th><th>Action</th><th>Cible</th></tr></thead><tbody id="logsRows">${logs.map(l=>`<tr data-log-search="${esc(`${l.actor} ${l.action} ${l.target}`.toLocaleLowerCase("fr"))}"><td>${new Date(l.created_at).toLocaleString("fr-FR")}</td><td>${esc(l.actor)}</td><td>${esc(l.action)}</td><td>${esc(l.target)}</td></tr>`).join("")||'<tr><td colspan="4">Aucun log enregistré.</td></tr>'}</tbody></table></div></section>`;
    $("#logsSearch").addEventListener("input",e=>{const q=e.target.value.trim().toLocaleLowerCase("fr");$("#logsRows").querySelectorAll("[data-log-search]").forEach(row=>row.hidden=!!q&&!row.dataset.logSearch.includes(q))});
  } else if(currentPage==="agenda"){
    const [allAgenda,followup,agendaStaff]=await Promise.all([load("agenda"),load("followup").catch(()=>[]),load("staff").catch(()=>[])]);
    const meetings=allAgenda.filter(x=>x.type==="meeting"),events=allAgenda.filter(x=>x.type==="event");
    const absences=followup.filter(x=>x.category==="absence");
    const monthCursor=window.agendaMonth||new Date();const tab=window.agendaTab||"calendar";
    const monthStart=new Date(monthCursor.getFullYear(),monthCursor.getMonth(),1),gridStart=new Date(monthStart);gridStart.setDate(1-((gridStart.getDay()+6)%7));
    const dayKey=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
    const fmtDate=d=>d.toLocaleDateString("fr-FR",{weekday:"long",day:"numeric",month:"long",year:"numeric"});
    const dateLabel=v=>v?new Date(v).toLocaleDateString("fr-FR",{weekday:"long",day:"numeric",month:"long",year:"numeric"}):"Date non définie";
    const calendarItems=[...allAgenda,...absences.map(a=>({...a,type:"absence",title:`Absent : ${a.memberName||a.member||"Membre"}`,start:a.start||a.date}))];
    const weekStart=new Date(monthCursor);weekStart.setDate(monthCursor.getDate()-((monthCursor.getDay()+6)%7));const visibleDays=Array.from({length:window.agendaView==="week"?7:42},(_,i)=>{const d=new Date(window.agendaView==="week"?weekStart:gridStart);d.setDate(d.getDate()+i);return d});
    const dayCells=visibleDays.map(d=>`<div class="agenda-day ${d.getMonth()!==monthCursor.getMonth()?"outside":""}"><span class="agenda-day-number">${d.getDate()}</span>${calendarItems.filter(x=>x.start&&dayKey(new Date(x.start))===dayKey(d)).map(x=>`<button class="agenda-chip ${x.type}" data-action="agenda-item:${x.id}">${esc(x.title||x.name||x.memberName||"Élément")}</button>`).join("")}</div>`).join("");
    const upcoming=(items,passed)=>items.filter(x=>!!x.start&&(new Date(x.start)<new Date())===passed).sort((a,b)=>new Date(a.start)-new Date(b.start));
    const meetingCards=upcoming(meetings,window.agendaMeetingPast||false).map(m=>`<article class="panel agenda-meeting"><div><h3>${esc(m.title)}</h3><small>${dateLabel(m.start)} · ${new Date(m.start).toLocaleTimeString("fr-FR",{hour:"2-digit",minute:"2-digit"})}${m.end?" – "+new Date(m.end).toLocaleTimeString("fr-FR",{hour:"2-digit",minute:"2-digit"}):""}</small><p>${esc(m.location||"")} · ${esc(m.audienceLabel||"Tout le staff")}</p><p>${esc(m.description||"")}</p><small>Par ${esc(m.author||"—")}</small><div class="agenda-attendees">${(m.attendees||[]).map(x=>esc(x.name||x.username||x.id)).join(", ")}</div><div class="agenda-tasks">${(m.tasks||[]).map(t=>`<span>${esc(t)}</span>`).join("")}</div><div class="agenda-item-actions"><button class="btn danger" data-action="agenda-cancel:${m.id}">Annuler la réunion</button></div><div class="meeting-interactions"><button class="meeting-action attendance" data-action="meeting-attendance:${m.id}">☑️ Feuille de présence <small>(à relever)</small></button><button class="meeting-action preparation" data-action="meeting-docs:${m.id}:preparation">📝 Préparation <small>(à rédiger)</small></button><button class="meeting-action minutes" data-action="meeting-docs:${m.id}:minutes">📄 Compte rendu <small>(à rédiger)</small></button></div></div><label class="agenda-rsvp-label">Ma réponse<select class="field" data-agenda-rsvp="${m.id}"><option value="">Ma réponse...</option>${["Présent","Peut-être","Absent"].map(v=>`<option ${m.responses?.[me.id]===v?"selected":""}>${v}</option>`).join("")}</select></label></article>`).join("")||`<div class="empty">Aucune réunion dans cette liste.</div>`;
    const eventCards=upcoming(events,window.agendaEventPast||false).map(e=>`<article class="panel agenda-event"><div><h3>${esc(e.title)}</h3><p>${dateLabel(e.start)}${e.end?" → "+dateLabel(e.end):""}</p><p>${esc(e.audienceLabel||"Tout le staff")}</p><p>${esc(e.objective||"")}</p><p>${esc(e.description||"")}</p><small>Organisateurs : ${esc((e.organizers||[]).map(x=>x.name).join(", ")||"—")}</small><div class="agenda-item-actions"><button class="btn danger" data-action="agenda-cancel:${e.id}">Annuler l’événement</button></div></div></article>`).join("")||`<div class="empty">Aucun événement dans cette liste.</div>`;
    content.innerHTML=`<div class="agenda-tabs"><button data-action="agenda-tab:calendar" class="${tab==="calendar"?"active":""}">Calendrier</button><button data-action="agenda-tab:meetings" class="${tab==="meetings"?"active":""}">Réunions</button><button data-action="agenda-tab:events" class="${tab==="events"?"active":""}">Événements</button></div>`+
    (tab==="calendar"?head("Calendrier","Réunions, événements et absences que vous pouvez voir.",btn("Exporter (.ics)","agenda-export"))+
    `<div class="agenda-calendar-toolbar"><b>${monthCursor.toLocaleDateString("fr-FR",{month:"long",year:"numeric"})}</b><div><button class="btn" data-action="agenda-view:month">Mois</button><button class="btn" data-action="agenda-view:week">Semaine</button><button class="btn" data-action="agenda-prev">←</button><button class="btn" data-action="agenda-today">Aujourd'hui</button><button class="btn" data-action="agenda-next">→</button></div></div><div class="agenda-calendar"><div class="agenda-weekdays">${["LUN","MAR","MER","JEU","VEN","SAM","DIM"].map(x=>`<span>${x}</span>`).join("")}</div><div class="agenda-days">${dayCells}</div></div><div class="agenda-legend"><span>Réunion</span><span>Événement</span><span>Absence</span></div>`:
    tab==="meetings"?head("Réunions et planning","Planifiez les réunions, suivez les réponses et les tâches.",`<div class="agenda-header-actions">${btn("Planifier","agenda-new-meeting","primary")}<div class="agenda-filter-actions"><button class="btn" data-action="agenda-meeting-filter:upcoming">À venir</button><button class="btn" data-action="agenda-meeting-filter:past">Passées</button></div></div>`)+meetingCards:
    head("Événements","Événements organisés par le staff : objectif, tâches et fonctions de chacun.",`<div class="agenda-header-actions">${btn("Créer un événement","agenda-new-event","primary")}<div class="agenda-filter-actions"><button class="btn" data-action="agenda-event-filter:upcoming">À venir</button><button class="btn" data-action="agenda-event-filter:past">Passés</button></div></div>`)+eventCards);
  } else if(currentPage==="suggestions"){
    await renderSuggestions();
  } else if(currentPage==="notes"){
    const notes=await load("notes");
    const mine=notes.filter(n=>String(n.ownerId||n.authorId||"")===String(me.id));
    const shared=notes.filter(n=>String(n.ownerId||n.authorId||"")!==String(me.id));
    const selected=[...mine,...shared].find(n=>String(n.id)===String(window.activeNoteId))||null;
    const noteCard=n=>`<button class="note-list-card ${selected&&String(selected.id)===String(n.id)?"active":""}" data-action="note-select:${n.id}"><b>${esc(n.title||"Sans titre")}</b><small>${esc(n.author||n.authorName||"Vous")} · ${n.updatedAt?new Date(n.updatedAt).toLocaleString("fr-FR"):n.createdAt?new Date(n.createdAt).toLocaleString("fr-FR"):""}</small>${n.pinned?'<span class="note-pin">📌 Épinglée</span>':""}</button>`;
    content.innerHTML=`<div class="notes-header"><div><h2>Notes</h2><p class="muted">Vos notes personnelles, et celles que d'autres membres partagent avec vous ou avec votre pôle.</p></div><button class="btn primary" data-action="note-new">Nouvelle note</button></div>
    <div class="notes-layout"><aside class="notes-sidebar"><section><div class="notes-section-title">MES NOTES</div>${mine.length?mine.sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned)).map(noteCard).join(""):'<p class="muted notes-empty">Aucune note.</p>'}</section><section><div class="notes-section-title">PARTAGÉES AVEC MOI</div>${shared.length?shared.map(noteCard).join(""):'<p class="muted notes-empty">Aucune note partagée.</p>'}</section></aside>
    <section class="notes-editor-area">${selected?`<article class="panel note-reading"><div class="note-reading-head"><div><h3>${esc(selected.title||"Sans titre")}</h3><small class="muted">${esc(selected.author||selected.authorName||"Vous")} · ${selected.updatedAt?new Date(selected.updatedAt).toLocaleString("fr-FR"):selected.createdAt?new Date(selected.createdAt).toLocaleString("fr-FR"):""}</small></div>${String(selected.ownerId||selected.authorId||"")===String(me.id)?`<button class="btn" data-action="note-edit:${selected.id}">Modifier</button> <button class="btn" data-action="note-share:${selected.id}">Partager</button> <button class="btn" data-action="note-delete:${selected.id}">Supprimer</button>`:""}</div><div class="note-content">${esc(selected.content||selected.description||"")}</div>${selected.pinned?'<small class="muted">📌 Note épinglée</small>':""}</article>`:'<div class="panel notes-placeholder">Sélectionnez ou créez une note.</div>'}</section></div>`;
  } else if(currentPage==="logs"){
    const logs=await api("/api/logs");
    content.innerHTML=head("Logs","Historique détaillé des actions réalisées sur le panel.",`<button class="btn" data-action="logs-refresh">Actualiser</button>`)+`<section class="panel logs-panel"><div class="staff-filter-grid"><input class="field" id="logsSearch" placeholder="Rechercher une action, un membre ou une cible..."><select class="field" id="logsPeriod"><option value="all">Toute période</option><option value="today">Aujourd'hui</option><option value="7">7 derniers jours</option><option value="30">30 derniers jours</option></select></div><div class="table-wrap"><table class="staff-table"><thead><tr><th>Date</th><th>Utilisateur</th><th>Action</th><th>Détail</th></tr></thead><tbody id="logsBody"></tbody></table></div></section>`;
    const drawLogs=()=>{const q=$("#logsSearch").value.toLowerCase(),period=$("#logsPeriod").value,now=Date.now();const filtered=logs.filter(x=>{const t=new Date(x.created_at).getTime(),age=(now-t)/86400000;return (!q||[x.actorName,x.actor,x.action,x.target].join(" ").toLowerCase().includes(q))&&(period==="all"||(period==="today"?new Date(t).toDateString()===new Date().toDateString():age<=Number(period))) });$("#logsBody").innerHTML=filtered.map(x=>`<tr><td>${new Date(x.created_at).toLocaleString("fr-FR")}</td><td>${esc(x.actorName||x.actor||"Système")}</td><td><b>${esc(x.action||"Action")}</b></td><td>${esc(x.target||"—")}</td></tr>`).join("")||'<tr><td colspan="4" class="empty">Aucun log correspondant.</td></tr>'};$("#logsSearch").oninput=drawLogs;$("#logsPeriod").onchange=drawLogs;drawLogs();
  } else if(currentPage==="docs"){
    const docs=await load("docs");const docsTab=window.waveDocsTab||"documents";const entries=docs.filter(x=>(x.docType||"document")===docsTab);const discordCommands=docsTab==="commands"?await api("/api/discord/commands").catch(()=>[]):[];
    content.innerHTML=head("Documentation","Guides internes, liens utiles et commandes du serveur.",btn(docsTab==="documents"?"Nouvelle documentation":"Ajouter une commande","docs-new","primary"))+`<div class="followup-tabs"><button data-action="docs-tab:documents" class="${docsTab==="documents"?"active":""}">Documentation</button><button data-action="docs-tab:commands" class="${docsTab==="commands"?"active":""}">Commandes</button></div><div class="grid docs-grid">${(docsTab==="commands"?discordCommands:entries).map(d=>`<article class="panel docs-card"><div class="docs-card-head"><h3>${esc(d.title||d.name||d.command||"Document")}</h3><span class="tag blue">${d.docType==="commands"||docsTab==="commands"?"Commande Discord":"Guide"}</span></div>${d.description?`<p class="muted">${esc(d.description)}</p>`:""}${d.options?.length?`<div class="docs-content">${d.options.map(o=>`<b>/${esc(d.name)} ${esc(o.name)}</b> — ${esc(o.description||"")}`).join("<br>")}</div>`:""}${d.image?`<img class="docs-image" src="${esc(d.image)}" alt="">`:""}${d.url?`<p><a href="${esc(d.url)}" target="_blank" rel="noopener">Ouvrir le lien externe ↗</a></p>`:""}<div class="docs-content">${esc(d.content||d.usage||"")}</div>${me.isAdmin&&docsTab!=="commands"?btn("Modifier","docs-edit:"+d.id)+" "+btn("Supprimer","delete:docs:"+d.id):""}</article>`).join("")||'<div class="empty">Aucun contenu publié dans cette rubrique.</div>'}</div>`;
  } else if(currentPage==="management"){
    if(!me.isAdmin){content.innerHTML='<div class="panel"><h3>Accès réservé à l’administration</h3></div>';return}
    const [allRoles,permissions,mappings]=await Promise.all([api("/api/discord/roles"),api("/api/category-permissions"),load("roles")]);const allowedManagementRoleIds=new Set(["1541550722032730182","1541584163050622996","1549506224851124315","1541456102699302951","1541456102699302953","1541456103110348821","1541456103110348823","1541456103118741551"]);const roles=allRoles.filter(r=>allowedManagementRoleIds.has(String(r.id)));const categories={staff:"Staff",reglement:"Règlement",roles:"Organisation du Staff",agenda:"Agenda",boards:"To do list",notes:"Notes",suggestions:"Suggestions",forms:"Formulaires",followup:"Suivi du staff",reports:"Comptes rendus",integration:"Embed",hr:"Rapport RH",logs:"Logs",docs:"Documentation"};
    content.innerHTML=head("Gestion des accès","Définis les rôles Discord autorisés à consulter chaque catégorie.",btn("Enregistrer les permissions","permissions-save","primary"))+`<div class="grid permissions-grid">${Object.entries(categories).map(([key,label])=>`<section class="panel permission-card"><h3>${esc(label)}</h3><p class="muted">${(Object.prototype.hasOwnProperty.call(permissions,key)?permissions[key]:mappings.filter(m=>allowedManagementRoleIds.has(String(m.discordId))&&(m.permissions||[]).some(p=>p===`${key}.read`||p===`${key}.write`)).map(m=>String(m.discordId))).length} rôle(s) autorisé(s)</p><div class="permission-role-list">${roles.map(r=>`<label class="permission-role"><input type="checkbox" data-permission-category="${key}" value="${r.id}" ${(Object.prototype.hasOwnProperty.call(permissions,key)?permissions[key]:mappings.filter(m=>allowedManagementRoleIds.has(String(m.discordId))&&(m.permissions||[]).some(p=>p===`${key}.read`||p===`${key}.write`)).map(m=>String(m.discordId))).includes(r.id)?"checked":""}><span>${esc(r.name)}</span></label>`).join("")}</div></section>`).join("")}</div>`;
  } else if(currentPage==="followup"){
    await renderFollowup();
  } else if(currentPage==="forms"){
    await renderForms();
  } else {
    const descriptions={org:"Organigramme généré à partir des fonctions et pôles.",agenda:"Réunions, événements et absences.",notes:"Notes personnelles et partagées.",suggestions:"Propositions d'amélioration du serveur ou du staff.",forms:"Questionnaires et formulaires.",hr:"Absences, sanctions et évaluations."};
    const kind=currentPage;
    const items=await load(kind);
    content.innerHTML=head(labels[kind],descriptions[kind],btn("Ajouter","add-generic","primary"))+
      `<div class="grid">${items.map(x=>`<div class="panel"><h3>${esc(x.title||x.name||x.subject||"Élément")}</h3><p class="muted">${esc(x.description||x.content||"")}</p>${btn("Supprimer","delete:"+kind+":"+x.id)}</div>`).join("")||`<div class="empty">Aucun élément pour le moment.</div>`}</div>`;
  }
  }catch(e){content.innerHTML=`<div class="panel"><h3>Impossible de charger cette rubrique</h3><p class="muted">${esc(e.message)}</p></div>`}
}
async function openNewReportModal(){
 const t=await api("/api/report-template");let body=input("Semaine","week",new Date().toLocaleDateString("fr-FR"));
 t.sections.forEach((s,si)=>{body+=`<div class="panel report-form-section"><h3>${esc(s.title)}</h3>`;s.fields.forEach((f,fi)=>body+=f.type==="textarea"?area(f.label,`f${si}_${fi}`):input(f.label,`f${si}_${fi}`,"",f.type==="number"?"number":"text"));body+="</div>"});
 return modal(t.title||"Nouveau compte rendu",body,async w=>{
   let answers={};t.sections.forEach((s,si)=>s.fields.forEach((f,fi)=>answers[f.label]=val(w,`f${si}_${fi}`)));
   await api("/api/records/reports",{method:"POST",body:JSON.stringify({title:t.title,week:val(w,"week"),author:me.username,authorId:me.id,status:"En attente",answers,summary:Object.values(answers).filter(Boolean).join(" · ")})});
   reportTab="mes";
 });
}
async function openEvaluationSettings(){
 const staff=staffRecords();
 const poles=[...new Set(staff.map(p=>p.pole||p.function).filter(Boolean))];
 try{const saved=await api("/api/evaluation-settings");evaluationSettings=saved||evaluationSettings}catch{}
 const wrap=document.createElement("div");wrap.className="modal-backdrop";
 const poleOptions=[`<option value="all">Tous les pôles (critères communs)</option>`,...poles.map(p=>`<option value="${esc(p)}">${esc(p)}</option>`)].join("");
 wrap.innerHTML=`<div class="modal criteria-modal">
 <button class="criteria-close" type="button" aria-label="Fermer">×</button>
 <h2>Critères et rythme</h2><p class="muted">Définissez les critères de notation utilisés lors des évaluations de votre équipe.</p>
 <div class="form-row"><label>Pour</label><select class="field" id="criteriaPole">${poleOptions}</select></div>
 <div class="criteria-list-wrap"><label>Critères notés de 1 à 5</label><div id="criteriaList"></div></div>
 <div class="criteria-add"><div class="form-row"><label>Nouveau critère</label><input class="field" id="newCriterion" placeholder="Ex. Réactivité sur les tickets"></div><button class="btn primary" id="addCriterion">Ajouter</button></div>
 <div class="criteria-footer"><div class="form-row"><label>Rythme conseillé</label><select class="field" id="criteriaRhythm"><option>Hebdomadaire</option><option>Mensuel</option><option>Trimestriel</option></select></div><button class="btn primary" id="saveCriteria">Enregistrer</button></div>
 </div>`;
 document.body.append(wrap);
 const pole=wrap.querySelector("#criteriaPole"),list=wrap.querySelector("#criteriaList"),rhythm=wrap.querySelector("#criteriaRhythm");
 rhythm.value=evaluationSettings.rhythm||"Mensuel";
 const current=()=>evaluationSettings.criteria?.[pole.value]||[];
 const draw=()=>{list.innerHTML=current().map((c,i)=>`<div class="criteria-row"><span>${esc(c)}</span><button type="button" data-remove-criterion="${i}" aria-label="Supprimer">×</button></div>`).join("")||`<p class="muted criteria-empty">Aucun critère : seule la note globale est proposée.</p>`};
 const close=()=>wrap.remove();
 pole.addEventListener("change",draw);
 wrap.querySelector(".criteria-close").onclick=close;
 wrap.querySelector("#addCriterion").onclick=()=>{
   const field=wrap.querySelector("#newCriterion"),value=field.value.trim();if(!value)return;
   evaluationSettings.criteria=evaluationSettings.criteria||{};
   evaluationSettings.criteria[pole.value]=[...current(),value];field.value="";draw();
 };
 list.addEventListener("click",e=>{
   const b=e.target.closest("[data-remove-criterion]");if(!b)return;
   evaluationSettings.criteria[pole.value]=current().filter((_,i)=>i!==Number(b.dataset.removeCriterion));draw();
 });
 wrap.querySelector("#saveCriteria").onclick=async()=>{
   try{evaluationSettings.rhythm=rhythm.value;await api("/api/evaluation-settings",{method:"PUT",body:JSON.stringify(evaluationSettings)});close();toast("Critères et rythme enregistrés")}
   catch(e){toast(e.message)}
 };
}
function modal(title,body,save){
  const wrap=document.createElement("div");wrap.className="modal-backdrop";wrap.innerHTML=`<div class="modal"><h2>${title}</h2>${body}<div class="toolbar"><button class="btn primary" id="modalSave">Enregistrer</button><button class="btn" id="modalClose">Annuler</button></div></div>`;
  document.body.append(wrap);wrap.querySelector("#modalClose").onclick=()=>wrap.remove();wrap.querySelector("#modalSave").onclick=async()=>{try{await save(wrap);wrap.remove();await render();toast("Enregistré")}catch(e){toast(e.message)}};
}
function input(label,name,value="",type="text"){return `<div class="form-row"><label>${label}</label><input class="field" name="${name}" type="${type}" value="${esc(value)}"></div>`}
function area(label,name,value=""){return `<div class="form-row"><label>${label}</label><textarea name="${name}">${esc(value)}</textarea></div>`}
function val(w,n){return w.querySelector(`[name="${n}"]`).value}
async function syncDiscord(){
  const [members,roles,staff]=await Promise.all([
    api("/api/discord/members"),
    api("/api/discord/roles"),
    load("staff")
  ]);
  const existingById=new Map(staff.map(x=>[String(x.discordId||x.userId||x.discordUserId||x.id),x]));
  const roleById=new Map(roles.map(r=>[r.id,r]));
  for(const m of members){
    const existing=existingById.get(String(m.id));
    const memberRoles=m.roles.map(id=>roleById.get(id)||{id,name:id,position:0})
      .sort((x,y)=>(y.position||0)-(x.position||0))
      .map(r=>({id:r.id,name:r.name,position:r.position||0,color:r.color||0}));
    const data={discordId:m.id,id:m.id,name:m.displayName,username:m.username,avatar:m.avatar,
      roles:memberRoles,status:existing?.status||"Actif",function:existing?.function||"",
      sourceGuildId:"1541456102699302946"};
    if(existing) await api(`/api/records/staff/${existing.id}`,{method:"PUT",body:JSON.stringify(data)});
    else await api("/api/records/staff",{method:"POST",body:JSON.stringify(data)});
  }
  toast(`${members.length} membres synchronisés depuis le serveur Wave WL`);await render();
}
function closeMobileMenu(){
 const sidebar=$("#app .sidebar"),backdrop=$("#sidebarBackdrop"),toggle=$("#mobileMenu");
 sidebar?.classList.remove("mobile-open");backdrop?.classList.remove("visible");
 toggle?.setAttribute("aria-expanded","false");
}
function openMobileMenu(){
 const sidebar=$("#app .sidebar"),backdrop=$("#sidebarBackdrop"),toggle=$("#mobileMenu");
 sidebar?.classList.add("mobile-open");backdrop?.classList.add("visible");
 toggle?.setAttribute("aria-expanded","true");
}
$("#mobileMenu").onclick=()=>$("#app .sidebar").classList.contains("mobile-open")?closeMobileMenu():openMobileMenu();
$("#sidebarBackdrop").onclick=closeMobileMenu;
document.addEventListener("keydown",e=>{if(e.key==="Escape")closeMobileMenu()});

document.addEventListener("click",async e=>{
 const b=e.target.closest("[data-page],[data-action],[data-format]");if(!b)return;
 if(b.dataset.page){currentPage=b.dataset.page;closeMobileMenu();await render();return}
 const a=b.dataset.action;
 if(b.dataset.format){
  const [rawField,idx]=b.dataset.format.split(":");const field=rawField==="formdesc"?"description":rawField;const modalRoot=b.closest(".modal"),area=modalRoot?.querySelector(`[name="${field}"]`);if(area){const formats=["**","*","_","~~","__","","# ","## ","### ","#### ","- "],mark=formats[Number(idx)]||"";const start=area.selectionStart,end=area.selectionEnd,selected=area.value.slice(start,end);area.setRangeText(mark?`${mark}${selected}${[ "**","*","_","~~","__"].includes(mark)?mark:""}`:"",start,end,"select");area.focus()}return;
 }
 try{
 if(a==="hr-refresh"){cache.staff=null;cache.followup=null;cache.roles=null;return render()}
 if(a==="profile-self"){
   selectedStaffId=String(me.id);currentPage="staff-profile";return render();
 }
 if(a==="suggestion-new"){return openSuggestionModal()}
 if(a.startsWith("suggestion-tab:")){suggestionTab=a.split(":")[1];return renderSuggestions()}
 if(a.startsWith("suggestion-vote:")){
   const id=a.split(":")[1];await api(`/api/suggestions/${encodeURIComponent(id)}/vote`,{method:"POST",body:JSON.stringify({})});toast("Vote enregistré.");return renderSuggestions();
 }
 if(a==="suggestion-preview"){
   const wrap=b.closest(".modal"),field=wrap?.querySelector('[name="detail"]'),preview=wrap?.querySelector(".suggestion-preview");
   if(field&&preview){preview.hidden=!preview.hidden;preview.textContent=field.value;}return;
 }
 if(a.startsWith("org-role:")){
   const title=decodeURIComponent(a.slice("org-role:".length));
   const item=(window.__waveOrganisationRoles||[]).find(x=>x.title===title);if(!item)return;
   const section=(label,items)=>`<section class="org-detail-section"><h3>${label}</h3><ul>${items.map(x=>`<li>${esc(x)}</li>`).join("")}</ul></section>`;
   const wrap=document.createElement("div");wrap.className="modal-backdrop";
   wrap.innerHTML=`<div class="modal org-role-modal"><div class="modal-heading"><div><span class="org-role-kicker">${item.group==="grades"?"GRADE PRINCIPAL":"PÔLE & FONCTION"}</span><h2>${item.icon} ${esc(item.title)}</h2><p class="muted">${esc(item.summary)}</p></div><button class="btn" type="button" data-org-close aria-label="Fermer">×</button></div><div class="org-detail-content">${section("Missions",item.missions)}${section("Responsabilités",item.responsibilities)}${section("Attentes",item.expectations)}</div><div class="toolbar"><button class="btn primary" type="button" data-org-close>Fermer</button></div></div>`;
   document.body.append(wrap);wrap.querySelectorAll("[data-org-close]").forEach(x=>x.onclick=()=>wrap.remove());wrap.addEventListener("click",ev=>{if(ev.target===wrap)wrap.remove()});return;
 }
 if(a==="online-staff-show"){
   const names=Array.isArray(window.__waveOnlineStaff)?window.__waveOnlineStaff:[];
   const wrap=document.createElement("div");wrap.className="modal-backdrop";
   wrap.innerHTML=`<div class="modal online-staff-modal"><div class="modal-heading"><h2>Staff en ligne sur Discord</h2><button class="btn" type="button" data-online-close aria-label="Fermer">×</button></div><p class="muted">${names.length} membre${names.length>1?"s":""} connecté${names.length>1?"s":""}</p><div class="online-staff-modal-list">${names.map(m=>`<div class="online-staff-modal-member"><span class="online-dot"></span><span>${esc(m.name)}</span></div>`).join("")||'<p class="muted">Aucun membre connecté.</p>'}</div></div>`;
   document.body.append(wrap);wrap.querySelector("[data-online-close]").onclick=()=>wrap.remove();wrap.addEventListener("click",ev=>{if(ev.target===wrap)wrap.remove()});return;
 }
 if(a==="note-preview"){
   const wrap=b.closest(".modal"),field=wrap?.querySelector('[name="content"]'),preview=wrap?.querySelector(".note-preview");
   if(field&&preview){const show=preview.hidden;preview.hidden=!show;field.hidden=show;b.textContent=show?"Masquer la mise en forme":"Afficher la mise en forme";preview.textContent=field.value;}
   return;
 }
 if(a.startsWith("note-share:")){
   const id=a.split(":")[1],item=(await load("notes")).find(n=>String(n.id)===id);
   if(!item)throw new Error("Note introuvable.");
   const possessed=(me.roles||[]).map(r=>String(typeof r==="string"?r:r.id||r.discordId));
   const allRoles=await api("/api/discord/roles").catch(()=>[]);
   const ownRoles=allRoles.filter(r=>possessed.includes(String(r.id)));
   const staffMembers=await load("staff").catch(()=>[]);
   const alreadyRoles=(item.sharedWithRoleIds||[]).map(String);
   const alreadyUsers=(item.sharedWithUserIds||[]).map(String);
   const memberOptions=staffMembers
     .filter(m=>String(m.discordId||m.userId||m.discordUserId||m.id)!==String(me.id))
     .map(m=>{
       const uid=String(m.discordId||m.userId||m.discordUserId||m.id);
       const name=m.name||m.displayName||m.username||m.discordUsername||uid;
       return `<label class="note-share-role note-share-member" data-member-search="${esc(name.toLocaleLowerCase("fr"))}"><input type="checkbox" name="shareMember" value="${esc(uid)}" ${alreadyUsers.includes(uid)?"checked":""}><span>${esc(name)}</span></label>`;
     }).join("");
   const roleOptions=ownRoles.map(r=>`<label class="note-share-role"><input type="checkbox" name="shareRole" value="${esc(r.id)}" ${alreadyRoles.includes(String(r.id))?"checked":""}><span>${esc(r.name)}</span></label>`).join("");
   const body=`<div class="note-share-mode">
     <label><input type="radio" name="shareMode" value="read" ${item.shareMode!=="edit"?"checked":""}> Lecture seule</label>
     <label><input type="radio" name="shareMode" value="edit" ${item.shareMode==="edit"?"checked":""}> Modifiable par tous</label>
   </div>
   <div class="form-row">
     <label>Partager avec un ou plusieurs membres du staff</label>
     <input class="field" type="search" id="noteShareSearch" placeholder="Rechercher un membre...">
     <div class="note-share-roles" id="noteShareMembers">${memberOptions||'<small class="muted">Aucun membre du staff disponible.</small>'}</div>
   </div>
   <div class="form-row">
     <label>Partager également avec tes rôles</label>
     <div class="note-share-roles">${roleOptions||'<small class="muted">Aucun rôle personnel disponible.</small>'}</div>
     <small class="muted">Seuls les rôles que tu possèdes sur le serveur Discord sont proposés.</small>
   </div>`;
   modal(`Partager « ${esc(item.title||"Sans titre")} »`,body,async w=>{
     const chosenRoles=[...w.querySelectorAll('[name="shareRole"]:checked')].map(x=>x.value);
     const chosenMembers=[...w.querySelectorAll('[name="shareMember"]:checked')].map(x=>x.value);
     const data={...item,sharedWithRoleIds:chosenRoles,sharedWithUserIds:chosenMembers,shareMode:w.querySelector('[name="shareMode"]:checked')?.value||"read",updatedAt:new Date().toISOString()};
     await api(`/api/records/notes/${id}`,{method:"PUT",body:JSON.stringify(data)});
     toast("Partage enregistré.");
   });
   const shareModal=[...document.querySelectorAll(".modal-backdrop")].at(-1);
   const search=shareModal?.querySelector("#noteShareSearch");
   const list=shareModal?.querySelector("#noteShareMembers");
   if(search&&list)search.addEventListener("input",()=>{
     const q=search.value.trim().toLocaleLowerCase("fr");
     list.querySelectorAll("[data-member-search]").forEach(el=>{
       el.hidden=!!q&&!el.dataset.memberSearch.includes(q);
     });
   });
   return;
 }
 if(a==="note-new"||a.startsWith("note-edit:")){
   const editing=a.startsWith("note-edit:"),id=editing?a.split(":")[1]:"",item=editing?(await load("notes")).find(n=>String(n.id)===id):{};
   if(editing&&!item)throw new Error("Note introuvable.");
   const body=`<input class="field note-title-input" name="title" placeholder="Titre" value="${esc(item.title||"")}"><div class="editor-toolbar">${["G","/","Gl","S","B","⌫ Effacer","#","##","###","####","• Liste"].map((x,i)=>`<button type="button" class="btn" data-format="content:${i}">${x}</button>`).join("")}<button type="button" class="btn" data-action="note-preview">Afficher la mise en forme</button></div><textarea class="field note-content-input" name="content" placeholder="Votre note..." rows="14">${esc(item.content||item.description||"")}</textarea><div class="note-preview panel" hidden></div><label class="note-pin-toggle"><input type="checkbox" name="pinned" ${item.pinned?"checked":""}> Épingler</label>`;
   return modal(editing?"Modifier la note":"Nouvelle note",body,async w=>{
     const title=val(w,"title").trim(),content=val(w,"content").trim();if(!title)throw new Error("Ajoute un titre à ta note.");if(!content)throw new Error("Le contenu de la note est vide.");
     const data={...(item||{}),title,content,pinned:w.querySelector('[name="pinned"]').checked,ownerId:item.ownerId||me.id,authorId:item.authorId||me.id,author:item.author||me.username,updatedAt:new Date().toISOString(),createdAt:item.createdAt||new Date().toISOString()};
     if(editing)await api(`/api/records/notes/${id}`,{method:"PUT",body:JSON.stringify(data)});else{const result=await api("/api/records/notes",{method:"POST",body:JSON.stringify(data)});window.activeNoteId=result.id||result.record?.id||null;}
     window.activeNoteId=editing?id:window.activeNoteId;window._noteRefresh=true;
   });
 }
 if(a.startsWith("note-select:")){window.activeNoteId=a.split(":")[1];return render()}
 if(a.startsWith("note-delete:")){const id=a.split(":")[1];if(!confirm("Supprimer cette note ?"))return;await api(`/api/records/notes/${id}`,{method:"DELETE"});window.activeNoteId=null;toast("Note supprimée.");return render()}
 if(a.startsWith("staff-profile:")){selectedStaffId=a.slice("staff-profile:".length);currentPage="staff-profile";return render()}
 if(a.startsWith("toggle-card:")){const [,i,j]=a.split(":");const card=cache.activeBoard.columns[+i].cards[+j];card.done=b.checked;await api(`/api/records/boards/${cache.activeBoard.id}`,{method:"PUT",body:JSON.stringify(cache.activeBoard)});return render()}
 if(a.startsWith("toggle-check:")){const [,i,j,k]=a.split(":");const item=cache.activeBoard.columns[+i].cards[+j].checklist[+k];item.done=b.checked;await api(`/api/records/boards/${cache.activeBoard.id}`,{method:"PUT",body:JSON.stringify(cache.activeBoard)});return render()}
 if(a.startsWith("agenda-tab:")){window.agendaTab=a.split(":")[1];return render()}
 if(a==="agenda-prev"||a==="agenda-next"||a==="agenda-today"){const d=window.agendaMonth||new Date();window.agendaMonth=new Date(d);if(a==="agenda-prev")window.agendaMonth.setMonth(d.getMonth()-1);if(a==="agenda-next")window.agendaMonth.setMonth(d.getMonth()+1);if(a==="agenda-today")window.agendaMonth=new Date();return render()}
 if(a.startsWith("agenda-view:")){window.agendaView=a.split(":")[1];return render()}
 if(a.startsWith("agenda-meeting-filter:")){window.agendaMeetingPast=a.endsWith("past");return render()}
 if(a.startsWith("agenda-event-filter:")){window.agendaEventPast=a.endsWith("past");return render()}
 if(a==="agenda-export"){
   const items=await load("agenda"),icsDate=v=>new Date(v).toISOString().replace(/[-:]/g,"").replace(/\.\d{3}/,"");
   const lines=["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Wave WL//Agenda//FR"];
   items.forEach(x=>{if(!x.start)return;lines.push("BEGIN:VEVENT",`UID:${x.id}@wave-wl`,`DTSTART:${icsDate(x.start)}`,`DTEND:${icsDate(x.end||new Date(new Date(x.start).getTime()+3600000))}`,`SUMMARY:${String(x.title||"").replace(/[,;]/g," ")}`,`DESCRIPTION:${String(x.description||"").replace(/\n/g,"\\\\n")}`,"END:VEVENT")});
   lines.push("END:VCALENDAR");const blob=new Blob([lines.join("\r\n")],{type:"text/calendar"}),url=URL.createObjectURL(blob),link=document.createElement("a");link.href=url;link.download="wave-wl-agenda.ics";link.click();URL.revokeObjectURL(url);return;
 }
 if(a==="agenda-new-meeting"||a==="agenda-new-event"){
   const isEvent=a==="agenda-new-event",staff=await load("staff"),roles=await api("/api/discord/roles").catch(()=>[]),roleMappings=await load("roles").catch(()=>[]),normalizePole=n=>String(n||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim(),poleForRole=r=>{const mapped=roleMappings.find(x=>String(x.discordId)===String(r.id))?.pole;if(mapped)return mapped;const n=normalizePole(r.name);if(n.includes("illegal"))return "Illégal";if(n.includes("legal")||n.includes("police"))return "Légal";if(n.includes("animation")||n.includes("resp anim"))return "Animations";return "";},rolesByPole=new Map();roles.forEach(r=>{const p=poleForRole(r);if(p){if(!rolesByPole.has(p))rolesByPole.set(p,[]);rolesByPole.get(p).push(r)}});const poles=[...new Set([...["Animations","Illégal","Légal"],...roleMappings.map(x=>x.pole).filter(Boolean),...rolesByPole.keys()])];
   const memberOpts=staff.map(x=>`<option value="${esc(x.discordId||x.id)}">${esc(x.name||x.username||"Membre")}</option>`).join("");
   const poleChecks=poles.map(x=>`<label class="agenda-check"><input type="checkbox" name="meetingPoles" value="${esc(x)}">${esc(x)} <small>(${(rolesByPole.get(x)||[]).length} rôles)</small></label>`).join("");
   const roleChecks=roles.map(x=>`<label class="agenda-check"><input type="checkbox" name="roles" value="${x.id}">${esc(x.name)}</label>`).join("");
   const body=isEvent?`<div class="agenda-form-grid">${input("Titre","title")} ${input("Lieu","location")} ${input("Début","start","","datetime-local")} ${input("Fin (facultative)","end","","datetime-local")}</div>
   <section class="panel"><h3>Qui voit l'événement ?</h3><label class="agenda-check"><input type="checkbox" name="allStaff" checked> Tout le staff</label><b>Pôles</b><div class="agenda-check-grid">${poleChecks}</div><b>Rôles</b><div class="agenda-check-grid">${roleChecks}</div>${`<div class="form-row"><label>Membres invités</label><select class="field" name="invitees" multiple size="5">${memberOpts}</select></div><div class="form-row"><label>Organisateurs</label><select class="field" name="organizers" multiple size="4">${memberOpts}</select><small class="muted">En plus de vous, ils peuvent gérer l'événement.</small></div>`}</section>
   <section class="panel"><h3>Fonctions</h3><p class="muted">Postes de l'événement, au choix : chacun peut les prendre lui-même, sinon elle est attribuée par les organisateurs ou les leads de pôle.</p>${area("Une fonction par ligne","functions")}</section>
   ${area("Objectif","objective")}${area("Description","description")}`:
   `<div class="agenda-form-grid">${input("Titre","title")}<div class="form-row"><label>Type</label><select class="field" name="type"><option>Réunion</option><option>Briefing</option><option>Point staff</option></select></div>${input("Début","start","","datetime-local")}${input("Fin (facultative)","end","","datetime-local")}${input("Lieu","location")}</div><section class="panel"><h3>Pour</h3><label class="agenda-check"><input type="checkbox" name="meetingAllStaff" checked> Tout le staff</label><b>Pôles</b><div class="agenda-check-grid">${poleChecks}</div><b>Rôles</b><div class="agenda-check-grid">${roleChecks}</div><div class="form-row"><label>Membres invités (facultatif)</label><select class="field" name="invitees" multiple size="5">${memberOpts}</select></div></section>${area("Description","description")}${area("Tâches / éléments à préparer (une par ligne)","tasks")}`;
   return modal(isEvent?"Créer un événement":"Planifier une réunion",body,async w=>{
     const selected=name=>[...w.querySelectorAll(`[name="${name}"]:checked`)].map(x=>x.value);
     const multi=name=>[...w.querySelector(`[name="${name}"]`)?.selectedOptions||[]].map(o=>({id:o.value,name:o.textContent}));
     const start=val(w,"start");if(!val(w,"title").trim()||!start)throw new Error("Le titre et la date de début sont obligatoires.");
     const data={type:isEvent?"event":"meeting",title:val(w,"title"),location:val(w,"location"),start:new Date(start).toISOString(),end:val(w,"end")?new Date(val(w,"end")).toISOString():null,description:val(w,"description"),author:me.username,authorId:me.id,createdAt:new Date().toISOString()};
     if(isEvent){data.objective=val(w,"objective");data.functions=val(w,"functions").split(/\r?\n/).map(x=>x.trim()).filter(Boolean);data.allStaff=w.querySelector('[name="allStaff"]').checked;data.poles=selected("poles");data.roleIds=selected("roles");data.invitees=multi("invitees");data.organizers=multi("organizers");data.audienceLabel=data.allStaff?"Tout le staff":[...data.poles,...data.roleIds].join(", ")||"Membres choisis"}
     else{data.meetingType=val(w,"type");data.allStaff=w.querySelector('[name="meetingAllStaff"]').checked;data.poles=selected("meetingPoles");data.roleIds=selected("roles");data.invitees=multi("invitees");data.attendees=data.invitees;data.tasks=val(w,"tasks").split(/\r?\n/).map(x=>x.trim()).filter(Boolean);data.responses={};data.audience=data.allStaff?"all":"selected";data.audienceLabel=[...(data.allStaff?["Tout le staff"]:[]),...data.poles,...roles.filter(r=>data.roleIds.includes(String(r.id))).map(r=>r.name),...data.invitees.map(x=>x.name)].join(", ")||"Membres choisis"}
     await api("/api/records/agenda",{method:"POST",body:JSON.stringify(data)});
   });
 }
 if(a.startsWith("meeting-attendance:")){
   const agendaStaff=await load("staff").catch(()=>[]);
   const id=a.split(":")[1],meeting=(await load("agenda")).find(x=>String(x.id)===id);
   if(!meeting)throw new Error("Réunion introuvable.");
   const invited=[...(meeting.invitees||meeting.attendees||[])],byId=new Map(agendaStaff.map(p=>[String(p.discordId||p.userId||p.id),p]));
   const participants=[...new Map([...invited,...agendaStaff.map(p=>({id:p.discordId||p.userId||p.id,name:p.name||p.username}))].map(x=>{const uid=String(x.id||x.discordId||"");const staff=byId.get(uid);return [uid,{id:uid,name:x.name||staff?.name||staff?.username||"Membre",response:meeting.responses?.[uid]||meeting.responses?.[staff?.id]||""}] })).values()].filter(x=>x.id);
   const attended=meeting.attendance||{};
   const row=x=>`<label class="attendance-person"><input type="checkbox" name="attended" value="${esc(x.id)}" ${attended[x.id]===true||(!Object.prototype.hasOwnProperty.call(attended,x.id)&&x.response==="Présent")?"checked":""}><span>${esc(x.name)}</span><small class="attendance-status ${x.response==="Présent"?"is-present":x.response==="Peut-être"?"is-maybe":x.response==="Absent"?"is-absent":"is-no-response"}">${x.response==="Présent"?"Présent":x.response||"Sans réponse"}</small></label>`;
   const body=`<p class="muted">Coche les membres réellement venus. Les inscrits « Présent » non cochés seront signalés comme absents.</p><div class="attendance-list">${participants.map(row).join("")||`<p class="muted">Aucun invité enregistré.</p>`}</div><div class="form-row"><label>Venus sans avoir répondu</label><input class="field" name="attendanceSearch" placeholder="Rechercher un membre..."><div class="attendance-search-results"></div></div>`;
   const wrap=document.createElement("div");wrap.className="modal-backdrop";wrap.innerHTML=`<div class="modal attendance-modal"><h2>Feuille de présence · ${esc(meeting.title)} <button class="modal-x" type="button">×</button></h2>${body}<div class="toolbar"><button class="btn" id="attendanceCancel">Annuler</button><button class="btn primary" id="attendanceSave">Enregistrer la présence</button></div></div>`;document.body.append(wrap);
   const search=wrap.querySelector('[name="attendanceSearch"]'),results=wrap.querySelector(".attendance-search-results");
   const renderSearch=()=>{const q=search.value.trim().toLocaleLowerCase("fr");const existing=new Set([...wrap.querySelectorAll('[name="attended"]:checked')].map(x=>x.value));results.innerHTML=q?agendaStaff.filter(p=>{const id=String(p.discordId||p.userId||p.id);return !existing.has(id)&&(p.name||p.username||"").toLocaleLowerCase("fr").includes(q)}).slice(0,8).map(p=>`<button type="button" class="attendance-add" data-member-id="${esc(p.discordId||p.userId||p.id)}" data-member-name="${esc(p.name||p.username||"Membre")}">+ ${esc(p.name||p.username||"Membre")}</button>`).join(""):""};
   search.addEventListener("input",renderSearch);
   results.addEventListener("click",e=>{const b=e.target.closest("[data-member-id]");if(!b)return;const id=b.dataset.memberId,name=b.dataset.memberName;const label=document.createElement("label");label.className="attendance-person";label.innerHTML=`<input type="checkbox" name="attended" value="${esc(id)}" checked><span>${esc(name)}</span><small class="attendance-status">Ajouté manuellement</small>`;wrap.querySelector(".attendance-list").append(label);search.value="";results.innerHTML=""});
   const close=()=>wrap.remove();wrap.querySelector(".modal-x").onclick=close;wrap.querySelector("#attendanceCancel").onclick=close;
   wrap.querySelector("#attendanceSave").onclick=async()=>{try{const selected=[...wrap.querySelectorAll('[name="attended"]:checked')].map(x=>x.value);const attendance={};participants.forEach(p=>attendance[p.id]=selected.includes(p.id));selected.forEach(uid=>attendance[uid]=true);meeting.attendance=attendance;meeting.attendanceRecordedAt=new Date().toISOString();meeting.attendanceRecordedBy=me.username;await api(`/api/records/agenda/${id}`,{method:"PUT",body:JSON.stringify(meeting)});close();toast("Feuille de présence enregistrée.");await render()}catch(e){toast(e.message)}};
   return;
 }
 if(a.startsWith("meeting-docs:")){
   const [,id,docType]=a.split(":"),meeting=(await load("agenda")).find(x=>String(x.id)===id);
   if(!meeting)throw new Error("Réunion introuvable.");
   let active=docType==="minutes"?"minutes":"preparation";
   const titles={preparation:"Préparation",minutes:"Compte rendu"};
   const placeholders={preparation:"Ordre du jour, points à aborder, documents à préparer...",minutes:"Décisions prises, actions à mener, responsables, échéances..."};
   const wrap=document.createElement("div");wrap.className="modal-backdrop";
   const draw=()=>{const value=meeting[active]||"";wrap.innerHTML=`<div class="modal meeting-doc-modal"><h2>${esc(meeting.title)} <button class="modal-x" type="button">×</button></h2><div class="meeting-doc-tabs"><button type="button" data-doc="preparation" class="${active==="preparation"?"active":""}">Préparation</button><button type="button" data-doc="minutes" class="${active==="minutes"?"active":""}">Compte rendu</button></div><div class="editor-toolbar"><button type="button" data-format="**">G</button><button type="button" data-format="*">I</button><button type="button" data-format="__">S</button><button type="button" data-format="~~">B</button><button type="button" data-format="# ">#</button><button type="button" data-format="- ">• Liste</button><span></span><button type="button" data-preview="toggle">Afficher la mise en forme</button></div><textarea class="meeting-doc-editor" name="meetingDoc" placeholder="${placeholders[active]}">${esc(value)}</textarea><div class="meeting-doc-preview" hidden></div><div class="toolbar"><button class="btn" type="button" id="docClose">Fermer</button><button class="btn primary" type="button" id="docSave">Enregistrer</button></div></div>`;};
   draw();document.body.append(wrap);
   const editor=()=>wrap.querySelector(".meeting-doc-editor");
   wrap.addEventListener("click",async e=>{
     const tab=e.target.closest("[data-doc]");if(tab){meeting[active]=editor().value;active=tab.dataset.doc;draw();return}
     const fmt=e.target.closest("[data-format]");if(fmt){const el=editor(),a=el.selectionStart,b=el.selectionEnd,mark=fmt.dataset.format,selected=el.value.slice(a,b)||"texte";el.setRangeText(mark.startsWith("#")||mark.startsWith("-")?mark+selected:mark+selected+mark,a,b,"select");el.focus();return}
     if(e.target.closest("[data-preview]")){const el=editor(),preview=wrap.querySelector(".meeting-doc-preview");preview.hidden=!preview.hidden;preview.textContent=el.value;return}
     if(e.target.closest(".modal-x")||e.target.id==="docClose"){wrap.remove();return}
     if(e.target.id==="docSave"){try{meeting[active]=editor().value;await api(`/api/records/agenda/${id}`,{method:"PUT",body:JSON.stringify(meeting)});wrap.remove();toast("Document enregistré.");await render()}catch(err){toast(err.message)}}
   });
   return;
 }
 if(a.startsWith("agenda-item:")){const id=a.split(":")[1],item=(await load("agenda")).find(x=>String(x.id)===id);if(item)alert(`${item.title}\n${item.description||""}`);return}

 if(a==="staff-convocation"){
   const people=await load("staff"),p=people.find(x=>String(x.id)===String(selectedStaffId)||String(x.discordId)===String(selectedStaffId));
   if(!p)throw new Error("Fiche staff introuvable.");
   return modal("Envoyer une convocation",`<p class="muted">Destinataire : <b>${esc(p.name||p.username||"Membre")}</b></p>${area("Motif de la convocation","reason")}`,async w=>{
     const reason=val(w,"reason").trim();if(!reason)throw new Error("Indique le motif.");
     await api("/api/staff/convocation",{method:"POST",body:JSON.stringify({staffId:p.id,reason})});
     toast("Convocation envoyée en message privé.");
   });
 }
 if(a==="staff-sanction"){return openSanctionModal(selectedStaffId)}
 if(a.startsWith("agenda-cancel:")){
   const id=a.split(":")[1],item=(await load("agenda")).find(x=>String(x.id)===id);
   if(!item)return;
   if(!confirm(`Confirmer l'annulation de « ${item.title} » ?`))return;
   await api(`/api/records/agenda/${id}`,{method:"DELETE"});
   toast("Réunion / événement annulé.");return render();
 }
 if(a==="staff-message-bulk"||a.startsWith("staff-message:")){
   const people=await load("staff"),single=a.startsWith("staff-message:")?a.split(":")[1]:null;
   const selectedIds=single?[people.find(p=>String(p.id)===single)?.discordId||people.find(p=>String(p.id)===single)?.userId||single]:[...document.querySelectorAll(".staff-row-select:checked")].map(x=>x.value);
   const valid=selectedIds.filter(Boolean);if(!valid.length)throw new Error("Coche un ou plusieurs membres du staff avant d'envoyer un message.");
   return modal("Envoyer un message Discord",`<p class="muted">Destinataires : ${valid.length} membre(s) sélectionné(s)</p>${area("Message personnalisé","message")}`,async w=>{const message=val(w,"message").trim();if(!message)throw new Error("Rédige ton message.");const result=await api("/api/staff/message",{method:"POST",body:JSON.stringify({staffIds:valid,message})});toast(`${result.sent} MP envoyé(s)${result.failed?` · ${result.failed} échec(s)`:""}`,result.failed?"error":"success");});
 }
 if(a==="logs-refresh"){return render()}
 if(a==="permissions-save"){
   const data={};document.querySelectorAll("[data-permission-category]").forEach(x=>{const key=x.dataset.permissionCategory;(data[key]||=[]);if(x.checked)data[key].push(x.value)});
   await api("/api/category-permissions",{method:"PUT",body:JSON.stringify(data)});toast("Permissions enregistrées.");return render();
 }
 if(a.startsWith("docs-tab:")){window.waveDocsTab=a.split(":")[1];return render()}
 if(a==="docs-new"){
   const type=window.waveDocsTab||"documents",roles=await api("/api/discord/roles"),members=await load("staff");
   const body=input(type==="commands"?"Nom de la commande":"Titre","title")+input(type==="commands"?"Syntaxe / commande":"Lien externe (facultatif)","url")+input("Description courte","description")+area(type==="commands"?"Utilisation et permissions":"Contenu de la documentation","content")+input("Image (URL facultative)","image")+`<div class="form-row"><label>Importer une image depuis le PC</label><input class="field" type="file" name="docImageFile" accept="image/png,image/jpeg,image/webp,image/gif"></div><div class="form-row"><label>Visibilité</label><select class="field" name="visibilityType"><option value="all">Tous les membres du staff</option><option value="roles">Grades / rôles Discord</option><option value="poles">Pôles</option><option value="members">Membres précis</option></select></div><div class="form-row"><label>Rôles</label><div class="permission-role-list">${roles.map(r=>`<label class="permission-role"><input type="checkbox" name="docRole" value="${r.id}"><span>${esc(r.name)}</span></label>`).join("")}</div></div><div class="form-row"><label>Pôles</label><div class="permission-role-list">${[...new Set((await load("roles")).map(r=>r.pole).filter(Boolean))].map(p=>`<label class="permission-role"><input type="checkbox" name="docPole" value="${esc(p)}"><span>${esc(p)}</span></label>`).join("")}</div></div><div class="form-row"><label>Membres</label><input class="field" id="docMemberSearch" placeholder="Rechercher un membre"><div class="permission-role-list" id="docMemberList">${members.map(m=>`<label class="permission-role" data-doc-member="${esc((m.name||m.username||"").toLowerCase())}"><input type="checkbox" name="docMember" value="${esc(m.discordId||m.userId||m.id)}"><span>${esc(m.name||m.username)}</span></label>`).join("")}</div></div>`;
   modal(type==="commands"?"Ajouter une commande":"Nouvelle documentation",body,async w=>{const v=val(w,"visibilityType");let image=val(w,"image");const file=w.querySelector('[name="docImageFile"]').files?.[0];if(file){if(file.size>4*1024*1024)throw new Error("Image limitée à 4 Mo.");const dataUrl=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error("Lecture image impossible."));reader.readAsDataURL(file)});image=(await api("/api/uploads/image",{method:"POST",body:JSON.stringify({dataUrl,fileName:file.name})})).url;}const data={docType:type==="commands"?"commands":"document",title:val(w,"title"),url:val(w,"url"),description:val(w,"description"),content:val(w,"content"),image,authorId:me.id,visibility:{type:v,roleIds:[...w.querySelectorAll('[name="docRole"]:checked')].map(x=>x.value),memberIds:[...w.querySelectorAll('[name="docMember"]:checked')].map(x=>x.value),poles:[...w.querySelectorAll('[name="docPole"]:checked')].map(x=>x.value)}};await api("/api/records/docs",{method:"POST",body:JSON.stringify(data)})});
   const w=[...document.querySelectorAll(".modal-backdrop")].at(-1),search=w?.querySelector("#docMemberSearch");search?.addEventListener("input",()=>{const q=search.value.toLowerCase();w.querySelectorAll("[data-doc-member]").forEach(x=>x.hidden=!x.dataset.docMember.includes(q))});return;
 }
 if(a.startsWith("docs-edit:")){const id=a.split(":")[1],d=(await load("docs")).find(x=>x.id===id);if(!d)return;return modal("Modifier le contenu",input("Titre","title",d.title)+input("Lien externe","url",d.url||"")+input("Description","description",d.description||"")+area("Contenu","content",d.content||"")+input("Image (URL)","image",d.image||""),async w=>api(`/api/records/docs/${id}`,{method:"PUT",body:JSON.stringify({...d,title:val(w,"title"),url:val(w,"url"),description:val(w,"description"),content:val(w,"content"),image:val(w,"image")})}))}
 if(a==="staff-alert"){
   const people=await load("staff"),p=people.find(x=>String(x.id)===String(selectedStaffId)||String(x.discordId)===String(selectedStaffId));
   if(!p)throw new Error("Fiche staff introuvable.");
   return modal("Envoyer une alerte",`<p class="muted">Destinataire : <b>${esc(p.name||p.username||"Membre")}</b></p>${area("Motif de l'alerte","reason")}`,async w=>{
     const reason=val(w,"reason").trim();
     if(!reason)throw new Error("Indique le motif de l'alerte.");
     await api("/api/staff/alert",{method:"POST",body:JSON.stringify({staffId:p.id,reason})});
   });
 }
 if(a==="reglement-view-acks"){
   const rows=await api("/api/reglement/acknowledgements");
   return modal("Réactions au règlement",`<div class="table-wrap"><table><thead><tr><th>Membre</th><th>Date</th></tr></thead><tbody>${rows.map(x=>`<tr><td>${esc(x.staff?.name||x.username||x.userId)}</td><td>${new Date(x.acknowledgedAt).toLocaleString("fr-FR")}</td></tr>`).join("")||'<tr><td colspan="2">Aucune réaction.</td></tr>'}</tbody></table></div>`,()=>{});
 }
 if(a==="reglement-ack"){await api("/api/reglement/ack",{method:"POST",body:"{}"});toast("Ta réaction au règlement a été enregistrée.");return render()}
 if(a==="embed-send"){
   const channel=$("#embedChannel")?.value,title=$("#embedTitle")?.value.trim(),description=$("#embedDescription")?.value.trim(),color=$("#embedColor")?.value,image=$("#embedImage")?.value.trim();
   if(!channel||!title||!description)throw new Error("Choisis un salon et renseigne le titre et la description.");
   await api("/api/discord/embed",{method:"POST",body:JSON.stringify({channel,title,description,color,image,roleId:$("#embedRole")?.value||""})});
   toast("Embed publié sur Discord.");return;
 }
 if(a.startsWith("go:")){currentPage=a.split(":")[1];closeMobileMenu();return render()}

 if(a.startsWith("report-view:")){
   const id=a.slice("report-view:".length),r=(await load("reports")).find(x=>String(x.id)===id);
   if(!r)throw new Error("Compte rendu introuvable.");
   const payload=r.answers||r.content||r.details||null;
   const details=payload&&typeof payload==="object"?Object.entries(payload).map(([k,v])=>`<section class="report-detail-part"><b>${esc(k)}</b><p>${esc(typeof v==="string"?v:JSON.stringify(v,null,2))}</p></section>`).join(""):esc(payload||r.summary||"Aucun contenu détaillé enregistré.");
   const canManage=!!me&&(me.isAdmin||String(r.authorId||"")===String(me.id)||String(r.author||"")===String(me.username||""));
   const wrap=document.createElement("div");wrap.className="modal-backdrop";
   wrap.innerHTML=`<div class="modal report-view-modal"><div class="modal-heading"><h2>${esc(r.title||"Compte rendu")}</h2><button class="btn" type="button" data-report-close>×</button></div><p class="muted">${esc(r.author||"")} · ${esc(r.week||r.date||"")}</p><div class="report-full-content">${details}</div><div class="toolbar">${canManage?`<button class="btn danger" type="button" data-report-delete>Supprimer</button><button class="btn primary" type="button" data-report-edit>Rééditer</button>`:""}<button class="btn" type="button" data-report-close>Fermer</button></div></div>`;
   document.body.append(wrap);
   wrap.querySelectorAll("[data-report-close]").forEach(b=>b.onclick=()=>wrap.remove());
   wrap.addEventListener("click",ev=>{if(ev.target===wrap)wrap.remove()});
   const edit=wrap.querySelector("[data-report-edit]");
   if(edit)edit.onclick=()=>{
     const answers=r.answers&&typeof r.answers==="object"?r.answers:{};
     const fields=Object.entries(answers).map(([k,v],i)=>area(k,`answer_${i}`,typeof v==="string"?v:JSON.stringify(v)));
     const editWrap=document.createElement("div");editWrap.className="modal-backdrop";
     editWrap.innerHTML=`<div class="modal report-edit-modal"><h2>Rééditer le compte rendu</h2>${input("Titre","reportTitle",r.title||"Compte rendu")}${input("Semaine / date","reportWeek",r.week||r.date||"")}${fields.join("")}${area("Résumé","reportSummary",r.summary||"")}<div class="toolbar"><button class="btn primary" data-report-save>Enregistrer</button><button class="btn" data-report-cancel>Annuler</button></div></div>`;
     document.body.append(editWrap);
     editWrap.querySelector("[data-report-cancel]").onclick=()=>editWrap.remove();
     editWrap.querySelector("[data-report-save]").onclick=async()=>{
       try{
         const updatedAnswers={};Object.keys(answers).forEach((k,i)=>updatedAnswers[k]=editWrap.querySelector(`[name="answer_${i}"]`).value);
         await api(`/api/my-reports/${encodeURIComponent(id)}`,{method:"PUT",body:JSON.stringify({title:val(editWrap,"reportTitle"),week:val(editWrap,"reportWeek"),answers:updatedAnswers,summary:val(editWrap,"reportSummary")})});
         editWrap.remove();wrap.remove();cache.reports=null;await render();toast("Compte rendu modifié.");
       }catch(e){toast(e.message)}
     };
   };
   const del=wrap.querySelector("[data-report-delete]");
   if(del)del.onclick=async()=>{
     if(!confirm("Supprimer définitivement ce compte rendu ?"))return;
     try{await api(`/api/my-reports/${encodeURIComponent(id)}`,{method:"DELETE"});wrap.remove();cache.reports=null;await render();toast("Compte rendu supprimé.");}
     catch(e){toast(e.message)}
   };
   return;
 }
 if(a.startsWith("reports-tab:")){
   reportTab=a.split(":")[1];
   if(reportTab==="nouveau"){reportTab="suivi";return openNewReportModal()}
   return render();
 }
 if(a.startsWith("roles-tab:")){rolesView=a.split(":")[1];return render()}
 if(a.startsWith("org-filter:")){orgFilter=decodeURIComponent(a.slice("org-filter:".length));return render()}
 if(a.startsWith("roles-members:")){const key=a.slice("roles-members:".length),panel=document.getElementById("poleMembers-"+key);if(panel){panel.hidden=!panel.hidden;b.textContent=panel.hidden?"Voir les membres":"Masquer les membres"}return}
 if(a.startsWith("edit-role:")){
   const id=a.slice("edit-role:".length),items=await load("roles"),item=items.find(x=>x.id===id);if(!item)return;
   const discordRoles=await api("/api/discord/roles");
   return modal("Configurer le rôle",`<div class="form-row"><label>Rôle Discord</label><select class="field" name="discordId">${discordRoles.map(r=>`<option value="${r.id}" ${r.id===item.discordId?"selected":""}>${esc(r.name)}</option>`).join("")}</select></div>`+input("Fonction","function",item.function||"")+input("Pôle","pole",item.pole||"")+`<div class="form-row"><label>Permissions</label><textarea class="field" name="permissions" rows="5">${(item.permissions||[]).join(", ")}</textarea></div>`,async w=>{const r=discordRoles.find(x=>x.id===val(w,"discordId"));await api("/api/records/roles/"+id,{method:"PUT",body:JSON.stringify({...item,discordId:r.id,discordName:r.name,function:val(w,"function"),pole:val(w,"pole"),permissions:val(w,"permissions").split(/[\\s,;]+/).map(x=>x.trim()).filter(Boolean)})})})
 }
 if(a.startsWith("followup-tab:")){followupTab=a.split(":")[1];sanctionPage=1;return renderFollowup()}
 if(a==="followup-retry"){return renderFollowup()}
 if(a==="absence-new")return openAbsenceModal();
 if(a==="sanction-new")return openSanctionModal();
 if(a==="evaluation-new")return openEvaluationModal();
 if(a.startsWith("evaluation-edit:")){const id=a.slice("evaluation-edit:".length),item=followupRecords().find(x=>String(x.id)===id&&x.category==="evaluation");if(!item)throw Error("Évaluation introuvable.");if(!me.isAdmin&&String(item.authorId||"")!==String(me.id))throw Error("Tu ne peux modifier que tes propres évaluations.");return openEvaluationModal(item)}
 if(a.startsWith("evaluation-delete:")){const id=a.slice("evaluation-delete:".length),item=followupRecords().find(x=>String(x.id)===id&&x.category==="evaluation");if(!item)throw Error("Évaluation introuvable.");if(!me.isAdmin&&String(item.authorId||"")!==String(me.id))throw Error("Tu ne peux supprimer que tes propres évaluations.");if(!confirm("Supprimer définitivement cette évaluation ?"))return;await api(`/api/records/followup/${encodeURIComponent(id)}`,{method:"DELETE"});cache.followup=null;toast("Évaluation supprimée.");return renderFollowup()}
 if(a==="evaluation-settings")return openEvaluationSettings();
 if(a.startsWith("absence-month:")){const n=Number(a.split(":")[1]);followupMonth=n===0?new Date(new Date().getFullYear(),new Date().getMonth(),1):new Date(followupMonth.getFullYear(),followupMonth.getMonth()+n,1);return renderFollowup()}
 if(a==="sanction-remove-selected"){
   const ids=[...document.querySelectorAll(".sanction-select:checked")].map(x=>x.value);
   if(!ids.length)throw new Error("Coche au moins une sanction à retirer.");
   if(!confirm(`Retirer ${ids.length} sanction(s) sélectionnée(s) ?`))return;
   for(const id of ids)await api(`/api/records/followup/${id}`,{method:"DELETE"});
   toast(`${ids.length} sanction(s) retirée(s).`);return renderFollowup();
 }
 if(a.startsWith("sanction-remove:")){
   const id=a.split(":")[1];
   if(!confirm("Retirer cette sanction ? Les permissions précédentes seront restaurées si elle correspond à une absence configurée."))return;
   await api(`/api/records/followup/${id}`,{method:"DELETE"});
   toast("Sanction retirée.");return renderFollowup();
 }
 if(a.startsWith("sanction-page:")){sanctionPage=Math.max(1,sanctionPage+Number(a.split(":")[1]));return renderFollowup()}
 if(a.startsWith("absence-edit:")){
  const id=a.split(":")[1],entry=followupRecords().find(x=>String(x.id)===id&&x.category==="absence");if(!entry)return;
  return modal("Modifier une absence",`<div class="form-row"><label>Premier jour d'absence</label><input class="field" name="startDate" type="date" value="${esc(entry.startDate||"")}" required></div><div class="form-row"><label>Dernier jour d'absence</label><input class="field" name="endDate" type="date" value="${esc(entry.endDate||"")}" required></div><div class="form-row"><label>Motif</label><textarea class="field" name="reason" rows="4">${esc(entry.reason||"")}</textarea></div>`,async w=>{
   const startDate=val(w,"startDate"),endDate=val(w,"endDate");if(!startDate||!endDate||endDate<startDate)throw Error("Vérifie les dates de ton absence.");
   await api(`/api/my-absences/${encodeURIComponent(id)}`,{method:"PUT",body:JSON.stringify({startDate,endDate,reason:val(w,"reason")})});
   toast("Absence modifiée.");renderFollowup();
  });
 }
 if(a.startsWith("absence-cancel:")){
  const id=a.split(":")[1];if(!confirm("Annuler cette absence ?"))return;
  await api(`/api/my-absences/${encodeURIComponent(id)}/cancel`,{method:"POST",body:JSON.stringify({})});
  toast("Absence annulée.");return renderFollowup();
 }
 if(a.startsWith("absence-delete:")){
  const id=a.split(":")[1];if(!confirm("Supprimer définitivement cette demande d'absence ?"))return;
  await api(`/api/my-absences/${encodeURIComponent(id)}`,{method:"DELETE"});
  toast("Absence supprimée.");return renderFollowup();
 }
 if(a.startsWith("absence-approve:")||a.startsWith("absence-reject:")){
  const [action,id]=a.split(":"),entry=followupRecords().find(x=>x.id===id);if(!entry)return;
  const accepted=action==="absence-approve";
  if(!confirm(accepted?"Valider cette demande d'absence ?":"Refuser cette demande d'absence ?"))return;
  await api(`/api/records/followup/${id}`,{method:"PUT",body:JSON.stringify({...entry,status:accepted?"Validée":"Refusée",decision:`${accepted?"Validée":"Refusée"} par ${me.username}`})});
  toast(accepted?"Absence validée":"Demande refusée");return renderFollowup();
 }
 if(a==="purge-staff-roles"){
   if(!confirm("Retirer du panel les fiches Staff des membres du serveur Wave WL qui possèdent au moins un des 6 rôles exclus ? Cela ne retire aucun rôle Discord et ne bannit personne."))return;
   const result=await api("/api/admin/purge-staff-roles",{method:"POST"});
   toast(`${result.removed} fiches staff supprimées pour les rôles exclus`);
   return render();
 }
 if(a==="purge-excluded-guild"){
   if(!confirm("Retirer du panel tous les membres actuellement présents sur le serveur Discord 1350435537000861819 ? Cette action supprime leurs fiches Staff du site, sans supprimer leurs comptes Discord."))return;
   const result=await api("/api/admin/purge-excluded-guild",{method:"POST"});
   toast(`${result.removed} fiches staff supprimées (serveur vérifié : 1350435537000861819)`);
   return render();
 }
 if(a==="sync")return await syncDiscord();
 if(a==="new-board"){
   const [members,roles,mappings]=await Promise.all([api("/api/discord/members"),api("/api/discord/roles"),load("roles")]);
   const normalizePoleName=name=>String(name||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
   const mappingByRole=new Map(mappings.map(x=>[String(x.discordId),x]));
   const inferPole=role=>{
     const configured=(mappingByRole.get(String(role.id))?.pole||"").trim();
     if(configured)return configured;
     const n=normalizePoleName(role.name);
     if(n.includes("animation")||n.includes("resp anim"))return "Animations";
     if(n.includes("illegal")||n.includes("ggo illegal"))return "Illégal";
     if(n.includes("legal")||n.includes("police"))return "Légal";
     return "";
   };
   // Les tableaux sont limités aux rôles explicitement autorisés par la configuration Wave WL.
   const allowedPoleRoleIds=new Set(["1541582324997562478","1574330233480544387","1543656451829145671"]);
   const allowedBoardRoleIds=new Set(["1541550722032730182","1541584163050622996","1549506224851124315","1541456102699302951","1541456102699302953","1541456103110348821","1541456103110348823","1541456103118741551"]);
   const poleRoles=roles.filter(r=>allowedPoleRoleIds.has(String(r.id)));
   const selectableBoardRoles=roles.filter(r=>allowedBoardRoleIds.has(String(r.id)));
   const roleOptions=selectableBoardRoles.map(r=>`<label class="board-choice"><input type="checkbox" name="boardRole" value="${r.id}"><span>${esc(r.name)}</span></label>`).join("");
   const memberOptions=members.map(m=>`<label class="board-choice"><input type="checkbox" name="boardMember" value="${m.id}"><span>${m.avatar?`<img src="${esc(m.avatar)}" alt="">`:``}${esc(m.displayName||m.username)}</span></label>`).join("");
   const poleOptions=poleRoles.map(r=>`<option value="${esc(r.id)}">${esc(r.name)}</option>`).join("");
   modal("Nouveau tableau",input("Nom","title")+`<div class="form-row"><label>Type</label><select class="field" name="boardType" id="boardType"><option value="personal">Personnel (vous seul)</option><option value="pole">Pôle (tous les membres du pôle)</option><option value="shared">Partagé (avec les membres choisis)</option><option value="roles">Rôles (tous les membres ayant un des rôles choisis)</option></select></div>
   <div class="form-row board-access-option" id="boardPoleOptions" hidden><label>Pôle</label><select class="field" name="boardPole">${poleOptions}</select><small class="muted" id="boardPoleRolePreview"></small><div class="board-choice-list" id="boardPoleRoleChoices"></div></div>
   <div class="form-row board-access-option" id="boardMemberOptions" hidden><label>Membres autorisés</label><div class="board-choice-list">${memberOptions||"Aucun membre Discord trouvé."}</div></div>
   <div class="form-row board-access-option" id="boardRoleOptions" hidden><label>Rôles autorisés</label><div class="board-choice-list">${roleOptions||"Aucun rôle Discord trouvé."}</div></div>`,async w=>{
     const type=val(w,"boardType"),selectedPoleRole=type==="pole"?poleRoles.find(r=>String(r.id)===val(w,"boardPole")):null,pole=selectedPoleRole?(mappingByRole.get(String(selectedPoleRole.id))?.pole||inferPole(selectedPoleRole)||selectedPoleRole.name):"";
     const roleIds=type==="roles"?[...w.querySelectorAll('[name="boardRole"]:checked')].map(x=>x.value):type==="pole"&&selectedPoleRole?[String(selectedPoleRole.id)]:[];
     const memberIds=type==="shared"?[...w.querySelectorAll('[name="boardMember"]:checked')].map(x=>x.value):[];
     if(type==="shared"&&!memberIds.length)throw new Error("Choisis au moins un membre pour ce tableau.");
     if(type==="roles"&&!roleIds.length)throw new Error("Choisis au moins un rôle pour ce tableau.");
     if(type==="pole"&&!pole)throw new Error("Choisis un pôle.");
     if(type==="pole"&&!roleIds.length)throw new Error("Aucun rôle associé à ce pôle. Sélectionne au moins un rôle.");
     await api("/api/records/boards",{method:"POST",body:JSON.stringify({title:val(w,"title"),description:"",ownerId:me.id,access:{type,pole,memberIds,roleIds},columns:[]})});
   });
   const wrap=document.querySelector(".modal-backdrop"),typeSelect=wrap?.querySelector("#boardType");
   const updatePolePreview=()=>{const selected=wrap.querySelector('[name="boardPole"]')?.value||"",role=poleRoles.find(r=>String(r.id)===selected),preview=wrap.querySelector("#boardPoleRolePreview"),choices=wrap.querySelector("#boardPoleRoleChoices");if(preview)preview.textContent=role?`Le tableau sera accessible aux membres ayant le rôle « ${role.name} ».`:"Sélectionne un pôle autorisé.";if(choices)choices.innerHTML="";};
   const updateAccess=()=>{const t=typeSelect.value;wrap.querySelector("#boardPoleOptions").hidden=t!=="pole";wrap.querySelector("#boardMemberOptions").hidden=t!=="shared";wrap.querySelector("#boardRoleOptions").hidden=t!=="roles";updatePolePreview()};
   typeSelect?.addEventListener("change",updateAccess);wrap?.querySelector('[name="boardPole"]')?.addEventListener("change",updatePolePreview);updateAccess();return;
 }
 if(a.startsWith("open-board:")){cache.activeBoard=(await load("boards")).find(x=>x.id===a.split(":")[1]);currentPage="board-detail";return render()}
 if(a.startsWith("edit-board:")){const id=a.split(":")[1],x=(await load("boards")).find(x=>x.id===id);return modal("Modifier le tableau",input("Nom","title",x.title)+area("Description","description",x.description),async w=>api(`/api/records/boards/${id}`,{method:"PUT",body:JSON.stringify({...x,title:val(w,"title"),description:val(w,"description")})}))}
 if(a==="add-column"){const b=cache.activeBoard;return modal("Nouvelle liste",input("Nom de la liste","title"),async w=>{b.columns.push({title:val(w,"title"),cards:[]});await api(`/api/records/boards/${b.id}`,{method:"PUT",body:JSON.stringify(b)})})}
 if(a.startsWith("edit-column:")){const i=+a.split(":")[1],b=cache.activeBoard,c=b.columns[i];return modal("Modifier la liste",input("Nom de la liste","title",c.title),async w=>{c.title=val(w,"title");await api(`/api/records/boards/${b.id}`,{method:"PUT",body:JSON.stringify(b)})})}
 if(a.startsWith("remove-column:")){const i=+a.split(":")[1],b=cache.activeBoard;if(!confirm("Supprimer cette liste et toutes ses cartes ?"))return;b.columns.splice(i,1);await api(`/api/records/boards/${b.id}`,{method:"PUT",body:JSON.stringify(b)});return render()}
 if(a.startsWith("add-card:")||a.startsWith("edit-card:")){
   const editing=a.startsWith("edit-card:"),parts=a.split(":"),i=+parts[1],j=+parts[2],b=cache.activeBoard,c=editing?b.columns[i].cards[j]:{title:"",description:"",image:"",dueDate:"",priority:"low",checklist:[]};
   const members=await api("/api/discord/members");
   const checklistText=(c.checklist||[]).map(x=>x.text).join("\n");
   const assigneeOptions=members.map(m=>`<option value="${m.id}" ${(c.assigneeIds||[]).includes(m.id)?"selected":""}>${esc(m.displayName||m.username)}</option>`).join("");
   return modal(editing?"Modifier la carte":"Nouvelle carte",input("Titre","title",c.title)+area("Description","description",c.description)+`<div class="form-row"><label>Importer une image depuis votre PC</label><input class="field" type="file" name="imageFile" accept="image/png,image/jpeg,image/webp,image/gif"><small class="muted">PNG, JPG, WEBP ou GIF · 4 Mo maximum. Une image importée remplace l'URL.</small>${c.image?`<div class="board-image-current"><img src="${esc(c.image)}" alt="Image actuelle"><small>Image actuelle</small></div>`:""}</div>`+input("Date d'échéance","dueDate",c.dueDate||"","date")+`<div class="form-row"><label>Délai / priorité</label><div class="priority-choice-group" role="radiogroup" aria-label="Délai / priorité"><label class="priority-choice urgent"><input type="radio" name="priority" value="urgent" ${c.priority==="urgent"?"checked":""}><span>Urgente</span></label><label class="priority-choice medium"><input type="radio" name="priority" value="medium" ${c.priority==="medium"?"checked":""}><span>Moyenne</span></label><label class="priority-choice low"><input type="radio" name="priority" value="low" ${!c.priority||c.priority==="low"?"checked":""}><span>Basse</span></label></div></div><div class="form-row"><label>Liste de contrôle (une tâche par ligne)</label><textarea name="checklist" rows="4">${esc(checklistText)}</textarea></div><div class="form-row"><label>Membres assignés</label><select class="field" name="assignees" multiple size="5">${assigneeOptions}</select></div>`,async w=>{
     const assigneeIds=[...w.querySelector('[name="assignees"]').selectedOptions].map(x=>x.value);
     let imageUrl=c.image||"";
     const imageFile=w.querySelector('[name="imageFile"]').files?.[0];
     if(imageFile){
       if(!["image/png","image/jpeg","image/webp","image/gif"].includes(imageFile.type))throw new Error("Choisis une image PNG, JPG, WEBP ou GIF.");
       if(imageFile.size>4*1024*1024)throw new Error("L'image doit faire 4 Mo maximum.");
       const dataUrl=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error("Lecture de l'image impossible."));reader.readAsDataURL(imageFile)});
       const uploaded=await api("/api/uploads/image",{method:"POST",body:JSON.stringify({dataUrl,fileName:imageFile.name})});
       imageUrl=uploaded.url;
     }
     const data={...c,title:val(w,"title"),description:val(w,"description"),image:imageUrl,dueDate:val(w,"dueDate"),priority:w.querySelector('[name="priority"]:checked')?.value||"low",assigneeIds,assigneeNames:members.filter(m=>assigneeIds.includes(m.id)).map(m=>m.displayName||m.username),checklist:val(w,"checklist").split(/\r?\n/).map(x=>x.trim()).filter(Boolean).map(text=>({text,done:false}))};
     if(editing)b.columns[i].cards[j]=data;else b.columns[i].cards.push(data);
     await api(`/api/records/boards/${b.id}`,{method:"PUT",body:JSON.stringify(b)});
   })
 }
 if(a.startsWith("remove-card:")){const [,i,j]=a.split(":");cache.activeBoard.columns[+i].cards.splice(+j,1);await api(`/api/records/boards/${cache.activeBoard.id}`,{method:"PUT",body:JSON.stringify(cache.activeBoard)});return render()}
 if(a==="new-report"){return openNewReportModal()}
 if(a==="edit-template"){
   const t=await api("/api/report-template");return modal("Personnaliser le compte rendu",input("Titre","title",t.title)+area("Structure JSON des sections","json",JSON.stringify(t.sections,null,2)),async w=>{let sections=JSON.parse(val(w,"json"));await api("/api/report-template",{method:"PUT",body:JSON.stringify({title:val(w,"title"),sections})})})
 }
 if(a==="add-role"){
   const roles=await api("/api/discord/roles");
   const readPermissions=["staff.read","org.read","roles.read","agenda.read","boards.read","notes.read","suggestions.read","forms.read","followup.read","reports.read"];
   if(!roles.length) throw new Error("Aucun rôle Discord disponible. Vérifie DISCORD_BOT_TOKEN et DISCORD_GUILD_ID dans .env.");
   return modal("Associer un rôle Discord",`<div class="form-row"><label>Rôle Discord à configurer</label><select name="discordId" class="field">${roles.map(r=>`<option value="${r.id}">${esc(r.name)}</option>`).join("")}</select></div>`+input("Fonction","function")+input("Pôle","pole")+`<div class="form-row"><label>Permissions de lecture préconfigurées</label><textarea class="field" name="permissions" rows="5">${readPermissions.join(", ")}</textarea><small class="muted">Les 10 permissions demandées sont déjà renseignées. Tu peux les laisser telles quelles.</small></div>`,async w=>{const r=roles.find(x=>x.id===val(w,"discordId"));if(!r)throw new Error("Sélectionne un rôle Discord.");await api("/api/records/roles",{method:"POST",body:JSON.stringify({discordId:r.id,discordName:r.name,function:val(w,"function"),pole:val(w,"pole"),permissions:val(w,"permissions").split(/[\\s,;]+/).map(x=>x.trim()).filter(Boolean)})})})
 }
 if(a==="form-new"){return openFormEditor()}
 if(a.startsWith("form-answer:")){const id=a.split(":")[1],f=(await load("forms")).find(x=>String(x.id)===id);if(!f)throw Error("Formulaire introuvable.");if(f.closed)throw Error("Ce formulaire est fermé.");return openFormAnswer(f)}
 if(a.startsWith("form-results:")){const id=a.split(":")[1],f=(await load("forms")).find(x=>String(x.id)===id);if(!f)throw Error("Formulaire introuvable.");return openFormResults(f)}
 if(a.startsWith("form-edit:")){const id=a.split(":")[1],f=(await load("forms")).find(x=>String(x.id)===id);if(!f)throw Error("Formulaire introuvable.");return openFormEditor(f)}
 if(a.startsWith("form-toggle:")){const id=a.split(":")[1],f=(await load("forms")).find(x=>String(x.id)===id);if(!f)throw Error("Formulaire introuvable.");await api(`/api/records/forms/${id}`,{method:"PUT",body:JSON.stringify({...f,closed:!f.closed})});toast(f.closed?"Formulaire réouvert.":"Formulaire fermé.");return renderForms()}
 if(a.startsWith("form-delete:")){const id=a.split(":")[1];if(!confirm("Supprimer définitivement ce formulaire et ses réponses ?"))return;await api(`/api/records/forms/${id}`,{method:"DELETE"});toast("Formulaire supprimé.");return renderForms()}
 if(a==="add-staff"||a==="add-generic"){
   const kind=a==="add-staff"?"staff":currentPage;
   return modal("Ajouter un élément",input("Nom / titre","title")+area("Description","description"),async w=>api(`/api/records/${kind}`,{method:"POST",body:JSON.stringify({title:val(w,"title"),name:val(w,"title"),description:val(w,"description"),author:me.username})}));
 }
 if(a.startsWith("delete:")){
   const [,kind,id]=a.split(":");if(!confirm("Supprimer cet élément ?"))return;
   await api(`/api/records/${kind}/${id}`,{method:"DELETE"});toast("Élément supprimé");return render();
 }
 }catch(err){toast(err.message)}
});
document.addEventListener("change",async e=>{
 const select=e.target.closest("[data-agenda-rsvp]");if(!select)return;
 try{const id=select.dataset.agendaRsvp,items=await load("agenda"),item=items.find(x=>String(x.id)===String(id));if(!item)return;
 item.responses=item.responses||{};item.responses[me.id]=select.value;
 await api(`/api/records/agenda/${id}`,{method:"PUT",body:JSON.stringify(item)});toast("Réponse enregistrée.","success");
 }catch(err){toast(err.message,"error")}
});
$("#nav").addEventListener("click",()=>{});
$("#logout").onclick=async()=>{await api("/auth/logout",{method:"POST"});location.reload()};
async function init(){
 try{
  let savedTheme="dark";try{savedTheme=localStorage.getItem("wave-wl-theme")||"dark"}catch{}
  applyTheme(savedTheme);
  const themeButton=$("#themeToggle");if(themeButton)themeButton.addEventListener("click",toggleTheme);const data=await api("/api/me");me=data.user;
 if(!me){$("#login").classList.remove("hidden");return}
 $("#app").classList.remove("hidden");$("#welcome").textContent=`Bienvenue, ${me.username}`;
 $("#profile").innerHTML=`<div class="profile">${me.avatar?`<img class="avatar" src="${esc(me.avatar)}">`:""}<div><b>${esc(me.username)}</b><small>Administration</small></div></div>`;
 const topbarName=$("#topbarName"),topbarAvatar=$("#topbarAvatar"),topbarRole=$("#topbarRole");
 if(topbarName)topbarName.textContent=me.username;
 if(topbarRole)topbarRole.textContent=me.isAdmin?"Admin":"Staff";
 if(topbarAvatar){if(me.avatar){topbarAvatar.innerHTML=`<img src="${esc(me.avatar)}" alt="">`}else topbarAvatar.textContent=(me.username||"W").slice(0,1).toUpperCase();}
 if(!me.isAdmin){document.querySelector('[data-page="logs"]').style.display="none"}
 await render();
 }catch(e){$("#login").classList.remove("hidden")}
}
init();
