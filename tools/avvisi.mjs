// Avvisi sul telefono (ntfy) quando una schedina del giorno risulta vinta.
// Gira su GitHub Actions: legge le schedine cifrate in data/live.enc, controlla i risultati su ESPN
// e manda un avviso una sola volta per schedina. Env: SITE_CODE, NTFY_TOPIC (segreti del repository).
import { webcrypto as w } from "node:crypto"; import fs from "node:fs";
const code = (process.env.SITE_CODE || "").trim().toUpperCase(), topic = (process.env.NTFY_TOPIC || "").trim(), OP_KEY = (process.env.ODDSPAPI_KEY || "").trim();
const DRY = !!process.env.DRY, STATE = "tools/avvisi-stato.json";
if (!code || !topic) { console.log("segreti mancanti"); process.exit(0); }
const fetchJ = async u => { try { const r = await fetch(u); return r.ok ? r.json() : null; } catch { return null; } };

async function open(name) {
  const s = w.subtle, salt = Buffer.from(fs.readFileSync("data/salt.txt", "utf8").trim(), "base64");
  const base = await s.importKey("raw", new TextEncoder().encode(code), "PBKDF2", false, ["deriveKey"]);
  const key = await s.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 200000 }, base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
  const { iv, ct } = JSON.parse(fs.readFileSync(`data/${name}.enc`, "utf8"));
  return JSON.parse(new TextDecoder().decode(await s.decrypt({ name: "AES-GCM", iv: Buffer.from(iv, "base64") }, key, Buffer.from(ct, "base64"))));
}

async function seal(name, obj) {
  const s = w.subtle, salt = Buffer.from(fs.readFileSync("data/salt.txt", "utf8").trim(), "base64");
  const base = await s.importKey("raw", new TextEncoder().encode(code), "PBKDF2", false, ["deriveKey"]);
  const key = await s.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 200000 }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt"]);
  const iv = w.getRandomValues(new Uint8Array(12)), ct = new Uint8Array(await s.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(JSON.stringify(obj))));
  fs.writeFileSync(`data/${name}.enc`, JSON.stringify({ iv: Buffer.from(iv).toString("base64"), ct: Buffer.from(ct).toString("base64") }));
}
// stessi abbinamenti dei nomi usati dalla pagina
const ESPN_LG = { it_1: "ita.1", it_2: "ita.2", en_1: "eng.1", es_1: "esp.1", de_1: "ger.1", fr_1: "fra.1", nl_1: "ned.1", pt_1: "por.1", be_1: "bel.1", no_1: "nor.1", se_1: "swe.1", cl: "uefa.champions", el: "uefa.europa", ecl: "uefa.europa.conf", unl: "uefa.nations" };
const E_ALIAS = { "psg": "paris saint germain", "inter": "internazionale", "man united": "manchester united", "man utd": "manchester united", "man city": "manchester city", "wolves": "wolverhampton", "spurs": "tottenham", "atletico": "atletico madrid", "bayern": "bayern munich", "gladbach": "monchengladbach", "sporting": "sporting cp", "athletic": "athletic club", "betis": "real betis", "leverkusen": "bayer leverkusen", "paris": "paris fc", "rennes": "stade rennais", "lione": "lyon", "marsiglia": "marseille", "stoccarda": "stuttgart", "barcellona": "barcelona", "siviglia": "sevilla", "lipsia": "leipzig", "bayern monaco": "bayern munich", "union saint gilloise": "union st gilloise", "lilla": "lille", "bruges": "club brugge", "magonza": "mainz", "friburgo": "freiburg", "colonia": "cologne" };
const E_STOP = new Set(["fc", "ac", "cf", "sc", "afc", "ssc", "as", "us", "ss", "calcio", "club", "de", "sk", "fk", "if", "bk", "ik", "cd", "rc", "ud", "sd", "ca", "and", "the", "bc", "sv", "vfb", "vfl", "tsg", "fsv", "rcd", "aj", "ogc", "losc", "stade", "real", "hove", "albion"]);
const eNorm = s => String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ø/g, "o").replace(/æ/g, "ae").replace(/å/g, "a").replace(/ß/g, "ss").replace(/&/g, " and ").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const eToks = s => { const n = eNorm(s); return (E_ALIAS[n] || n).split(" ").filter(x => x.length >= 3 && !E_STOP.has(x)); };
const eSim = (mine, theirs) => {
  const a = eToks(mine), b = eToks(theirs);
  if (!a.length || !b.length) { const raw = x => eNorm(x).split(" ").filter(y => y && !E_STOP.has(y)); const ra = raw(mine), rb = raw(theirs); return ra.length && ra.every(y => rb.includes(y)) ? 1 : 0; }
  return a.filter(x => b.some(y => y === x || (x.length >= 4 && y.length >= 4 && (y.includes(x) || x.includes(y))))).length / a.length;
};
const boards = {};
const board = (lg, d) => boards[lg + d] || (boards[lg + d] = fetchJ(`https://site.api.espn.com/apis/site/v2/sports/soccer/${lg}/scoreboard?dates=${d.replace(/-/g, "")}`).then(j => j?.events || []));
const addDays = (s, n) => { const d = new Date(s + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
async function result(l) {
  if (!ESPN_LG[l.id]) return null;
  for (const day of [l.d, addDays(l.d, -1), addDays(l.d, 1)]) {
    let best = null, bs = 0;
    for (const e of await board(ESPN_LG[l.id], day)) {
      const c = e.competitions?.[0]?.competitors || [], H = c.find(x => x.homeAway === "home"), A = c.find(x => x.homeAway === "away");
      if (!H || !A) continue;
      const nm = t => [t.team?.displayName, t.team?.shortDisplayName, t.team?.name].filter(Boolean);
      const sh = Math.max(...nm(H).map(n => eSim(l.h, n))), sa = Math.max(...nm(A).map(n => eSim(l.a, n)));
      if (sh > 0 && sa > 0 && sh + sa > bs) { bs = sh + sa; best = { e, H, A }; }
    }
    // rinviata o annullata: per il bookmaker la partita non conta (quota 1), la schedina vale con le altre (Toni, 7/12)
    if (best && /postpon|cancel/i.test(best.e.status?.type?.name || "")) return { void: true, hg: 0, ag: 0 };
    if (best) return best.e.status?.type?.completed ? { hg: +best.H.score || 0, ag: +best.A.score || 0 } : { pending: true };
  }
  return null;
}
const hit = (k, h, a) => ({ "1": h > a, "X": h === a, "2": h < a, "1X": h >= a, "X2": h <= a, "12": h !== a, "Over 2,5": h + a > 2, "Under 2,5": h + a < 3, "Over 1,5": h + a > 1, "Goal": h > 0 && a > 0, "NoGoal": h === 0 || a === 0 })[k];
const euro = v => v.toFixed(2).replace(".", ",") + " €";

const rome = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit" }).format(new Date(process.env.NOW || Date.now()));
const today = rome.slice(0, 10), hour = +rome.slice(11, 13);
const days = hour < 3 ? [addDays(today, -1), today] : [today];
const live = await open("live"), byDay = live.schedine?.byDay || {};
// Giulia a turno: un video diverso a ogni avviso
let GN = 1, GONLY = []; try { const gj = JSON.parse(fs.readFileSync("assets/giulia.json", "utf8")); GN = gj.n || 1; GONLY = (gj.only || []).filter(x => x >= 1 && x <= GN); } catch {}
let stateG = 0; try { stateG = JSON.parse(fs.readFileSync(STATE, "utf8"))._giulia || 0; } catch {}
// manda l'avviso con la GIF di Giulia (decifrata qui e caricata su ntfy, che la tiene solo per poche ore)
// go: "scommesse|GIORNO" o "extra|GIORNO" per aprire il sito sulla pagina e sul giorno giusti
async function send(title, msg, tags, go, noGif) {
  const [gv, gd] = String(go || "").split("|");
  const q = new URLSearchParams({ title, message: msg, tags, priority: "high", click: "https://angar72.github.io/pronostici/#c=" + encodeURIComponent(code) + (gv ? "&v=" + gv + "&d=" + gd : "") });
  if (!noGif) try {
    stateG++; const n = GONLY.length ? GONLY[(stateG - 1) % GONLY.length] : ((stateG - 1) % GN) + 1;
    const ext = process.env.FORMATO === "jpg" ? "jpg" : "gif";
    const { iv, ct } = JSON.parse(fs.readFileSync(`assets/giulia-${n}.${ext}.enc`, "utf8"));
    const S = w.subtle, salt = Buffer.from(fs.readFileSync("data/salt.txt", "utf8").trim(), "base64");
    const base = await S.importKey("raw", new TextEncoder().encode(code), "PBKDF2", false, ["deriveKey"]);
    const k = await S.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 200000 }, base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
    const gif = Buffer.from(await S.decrypt({ name: "AES-GCM", iv: Buffer.from(iv, "base64") }, k, Buffer.from(ct, "base64")));
    q.set("filename", "giulia." + ext);
    const r = await fetch("https://ntfy.sh/" + encodeURIComponent(topic) + "?" + q, { method: "PUT", body: gif });
    if (r.ok) return r;
  } catch (e) { console.log("Giulia non allegata:", String(e).slice(0, 80)); }
  q.delete("filename");
  return fetch("https://ntfy.sh/" + encodeURIComponent(topic) + "?" + q, { method: "POST" });
}
if (process.env.PROVA === "true") {
  const n = Object.keys(byDay).length;
  const r = await send("Prova avvisi Pronostici", `Avvisi attivi: ho letto le schedine di ${n} giorni. Ti scrivo qui quando una schedina è vinta.`, "white_check_mark");
  console.log("prova inviata:", r.status);
}
let state = {}; try { state = JSON.parse(fs.readFileSync(STATE, "utf8")); } catch {}
let sent = 0;
for (const day of days) {
  const D = byDay[day]; if (!D) continue;
  const list = (D.tickets || []).map((tk, i) => ({ name: `Schedina ${i + 1}`, legs: tk, stake: D.stake || 20 }));
  if (D.recovery?.legs?.length) list.push({ name: "Recupero", legs: D.recovery.legs, stake: D.recovery.stake || 20 });
  // recuperi del giorno prima giocati oggi
  const prev = byDay[addDays(day, -1)];
  if (prev?.recovery?.legs?.some(l => l.d === day)) list.push({ name: "Recupero", legs: prev.recovery.legs, stake: prev.recovery.stake || 20 });
  for (const t of list) {
    const key = day + "|" + t.name;
    if (state[key]) continue;
    // controllo solo dopo la fine prevista dell'ultima partita della schedina (inizio + 1 ora e 50)
    const last = t.legs.map(l => new Date(`${l.d}T${l.t || "23:00"}:00${l.d >= "2026-10-25" && l.d < "2027-03-28" ? "+01:00" : "+02:00"}`).getTime()).sort().pop();
    if (Date.now() < last + 110 * 60000) continue;
    const res = await Promise.all(t.legs.map(result));
    if (res.some(r => !r || r.pending)) continue;
    const ok = t.legs.every((l, i) => res[i].void || hit(l.k, res[i].hg, res[i].ag));
    if (!ok) { state[key] = "persa"; continue; }
    const q = t.legs.reduce((a, l, i) => a * (res[i].void ? 1 : l.odd), 1);
    const msg = `${t.name} vinta! Quota ${q.toFixed(2).replace(".", ",")} · incassi ${euro(t.stake * q)} con ${euro(t.stake)} giocati.\n` + t.legs.map((l, i) => (res[i].void ? `${l.h}-${l.a} rinviata (annullata, quota 1)` : `${l.h}-${l.a} ${res[i].hg}-${res[i].ag} (${l.k}) ✓`)).join("\n");
    console.log(DRY ? "[prova] " : "", key);
    if (!DRY) {
      const r = await send("Schedina vinta!", msg, "tada,soccer", "scommesse|" + day);
      if (!r.ok) { console.log("invio non riuscito", r.status); continue; }
    }
    state[key] = "vinta"; sent++;
  }
}
// sistema con 1 errore permesso
for (const day of days) {
  const D = live.sistemi?.byDay?.[day]; if (!D?.legs?.length) continue;
  const key = day + "|Sistema"; if (state[key]) continue;
  const last = D.legs.map(l => new Date(`${l.d}T${l.t || "23:00"}:00${l.d >= "2026-10-25" && l.d < "2027-03-28" ? "+01:00" : "+02:00"}`).getTime()).sort().pop();
  if (Date.now() < last + 110 * 60000) continue;
  const res = await Promise.all(D.legs.map(result)); if (res.some(r => !r || r.pending)) continue;
  const ok = D.legs.map((l, i) => res[i].void || hit(l.k, res[i].hg, res[i].ag)), wrong = ok.filter(x => !x).length, n = D.legs.length, per = 20 / n;
  if (wrong >= 2) { state[key] = "perso"; continue; }
  const combos = D.legs.map((_, s) => D.legs.reduce((a, l, i) => i === s ? a : a * (res[i].void ? 1 : l.odd), 1) * per);
  const pay = wrong ? combos[ok.indexOf(false)] : combos.reduce((a, b) => a + b, 0);
  const msg = (pay >= 20 ? `Sistema ${n - 1}/${n} vinto ${wrong ? "con 1 errore" : "con tutte giuste"}! Incasso ${euro(pay)} su ${euro(n * per)} giocati.\n` : `Sistema ${n - 1}/${n} chiuso con 1 errore: recuperi ${euro(pay)} su ${euro(n * per)} giocati.\n`) + D.legs.map((l, i) => `${l.h}-${l.a} ${res[i].hg}-${res[i].ag} (${l.k}) ${ok[i] ? "✓" : "✗"}`).join("\n");
  if (!DRY) { const r = await send(pay >= 20 ? "Sistema vinto!" : "Sistema con 1 errore", msg, "tada,soccer", "extra|" + day); if (!r.ok) continue; }
  state[key] = "vinto"; sent++;
}
// ---------- Lotto e SuperEnalotto: avviso se la giocata proposta dal sito per l'ultima estrazione ha vinto ----------
// Le regole delle giocate le prendo direttamente dalla pagina (index.html), così sono identiche a quelle che vedi sul sito.
try {
  const html = fs.readFileSync("index.html", "utf8");
  const a = html.indexOf('// ---- giocate "sulla casistica"'), b = html.indexOf("const ballRow", a);
  const W = /const WHEELS = (\[[^\]]*\]);/.exec(html)[1];
  const lib = new Function(`const WHEELS = ${W};\n${html.slice(a, b)}\nreturn { lottoPlay, sePlay, numsOf };`)();
  const lot = await open("lotto");
  const LD = (lot.draws?.draws || []).slice().sort((x, y) => x.date < y.date ? 1 : -1);
  const SD = (lot.superenalotto?.draws || []).slice().sort((x, y) => x.date < y.date ? 1 : -1);
  const fresh = d => d && d >= addDays(today, -1);
  if (LD.length > 3 && fresh(LD[0].date) && !state["lotto|" + LD[0].date]) {
    const g = lib.lottoPlay(LD.slice(1)), out = lib.numsOf(LD[0].ruote?.[g.w]), hit = g.nums.filter(n => out.includes(n));
    if (hit.length >= 2) {
      const pay = hit.length === 3 ? 4750 : 250 / 3;
      const msg = `${hit.length === 3 ? "TERNO" : "Ambo"} sulla ruota di ${g.w}! Giocati ${g.nums.join("-")}, usciti ${hit.join(" e ")}${hit.length === 3 ? "" : ""}. Vinci ${euro(pay)} con 2 € giocati.`;
      console.log("lotto:", msg);
      const r = DRY ? { ok: true } : await send(hit.length === 3 ? "Terno al Lotto!" : "Ambo al Lotto!", msg, "tada,moneybag", "lotto|" + LD[0].date);
      if (r.ok) state["lotto|" + LD[0].date] = "vinta";
    } else state["lotto|" + LD[0].date] = "persa";
  }
  if (SD.length > 3 && fresh(SD[0].date) && !state["se|" + SD[0].date]) {
    const g = lib.sePlay({ draws: SD.slice(1) }), d = SD[0], out = lib.numsOf(d.numeri), hit = g.nums.filter(n => out.includes(n));
    const ssHit = g.ss === +d.superstar, j51 = hit.length === 5 && g.nums.includes(+d.jolly);
    if (hit.length >= 2 || ssHit) {
      const what = (j51 ? "5+1" : hit.length + " numeri") + (ssHit ? " + SuperStar" : "");
      const msg = `SuperEnalotto: hai preso ${what}! Sestina ${g.nums.join("-")}${ssHit ? `, SuperStar ${g.ss}` : ""}. Il premio esatto lo trovi in ricevitoria o sull'app Sisal.`;
      console.log("se:", msg);
      const r = DRY ? { ok: true } : await send("SuperEnalotto vinto!", msg, "tada,moneybag", "lotto|" + d.date);
      if (r.ok) state["se|" + d.date] = "vinta";
    } else state["se|" + d.date] = "persa";
  }
} catch (e) { console.log("lotto:", String(e).slice(0, 160)); }

// ---------- last minute: giocate durante le partite, con la quota live vera di Planetwin ----------
// Per ogni partita in corso (tra il 55' e l'80', senza espulsioni) parto dai gol attesi prima della partita
// (ricavati dalle quote 1X2 e Over/Under del mattino), li riduco al tempo che resta e calcolo la probabilità
// di ogni esito dal punteggio attuale. Se un esito è al 55% o più, leggo la quota live di Planetwin (OddsPapi):
// avviso solo se la quota è almeno 2,00 e la giocata è a nostro favore (probabilità × quota ≥ 1,05).
// Le richieste a OddsPapi sono poche al mese (piano gratuito): al massimo LM_CHECKS letture al giorno.
const LM_MAX = 4, LM_CHECKS = 3, BK = "planetwin365.it";
// esiti che so leggere nelle quote di Planetwin: [mercato, esito]
const MK = { "1": ["101", "101"], "X": ["101", "102"], "2": ["101", "103"], "1X": ["101902", "101902"], "12": ["101902", "101903"], "X2": ["101902", "101904"], "Over 2,5": ["1010", "1010"], "Over 1,5": ["108", "108"], "Under 2,5": ["1010", "1011"], "Goal": ["104", "104"], "NoGoal": ["104", "105"] };
try {
  const nowR = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome", hour: "2-digit", minute: "2-digit" }).format(new Date(process.env.NOW || Date.now()));
  const odds = await open("odds");
  const lm = live.lastminute || (live.lastminute = { byDay: {} }); lm.byDay[today] = lm.byDay[today] || [];
  const chk = lm.checked || (lm.checked = {}); for (const k of Object.keys(chk)) if (!k.startsWith(today)) delete chk[k];
  const pois = (l, k) => { let p = Math.exp(-l); for (let i = 1; i <= k; i++) p *= l / i; return p; };
  const pOver = (l, n) => { let c = 0; for (let k = 0; k <= n; k++) c += pois(l, k); return 1 - c; };
  const solve = (f, lo, hi) => { for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (f(m) > 0) hi = m; else lo = m; } return (lo + hi) / 2; };
  const pHome = (lh, la) => { let p = 0; for (let i = 0; i < 12; i++) for (let j = 0; j < i; j++) p += pois(lh, i) * pois(la, j); return p; };
  const fmt = v => v.toFixed(2).replace(".", ",");
  let nDay = lm.byDay[today].length, nChk = Object.keys(chk).length;
  for (const [id, lg] of Object.entries(ESPN_LG)) {
    if (nDay >= LM_MAX || nChk >= LM_CHECKS) break;
    const rows = (odds[id]?.rows || []).filter(r => r.startsWith(today)); if (!rows.length) continue;
    for (const e of await board(lg, today)) {
      if (nDay >= LM_MAX || nChk >= LM_CHECKS) break;
      const st = e.status?.type || {}; if (st.state !== "in" || +e.status.period !== 2) continue;
      const min = Math.floor((+e.status.clock || 0) / 60); if (min < 55 || min > 80) continue;
      const c = e.competitions?.[0] || {}, H = c.competitors?.find(x => x.homeAway === "home"), A = c.competitors?.find(x => x.homeAway === "away"); if (!H || !A) continue;
      if ((c.details || []).some(x => x.redCard)) continue;
      const nm = t => [t.team?.displayName, t.team?.shortDisplayName, t.team?.name].filter(Boolean);
      const row = rows.map(r => r.split("|")).find(q => Math.max(...nm(H).map(n => eSim(q[1], n))) >= 1 && Math.max(...nm(A).map(n => eSim(q[2], n))) >= 1);
      if (!row) continue;
      const [, h, a, o1, oX, o2, ov, un] = row, mkey = today + "|" + h + "|" + a;
      if (chk[mkey] || lm.byDay[today].some(x => x.h === h && x.a === a)) continue;
      const fid = odds[id]?.fx?.[h + "|" + a]; if (!fid || !OP_KEY) continue;
      if (!(+ov > 1 && +un > 1)) continue;
      const po = (1 / ov) / (1 / ov + 1 / un), s3 = 1 / o1 + 1 / oX + 1 / o2, p1 = 1 / o1 / s3;
      const lt = solve(l => pOver(l, 2) - po, 0.3, 6), fh = solve(f => pHome(lt * f, lt * (1 - f)) - p1, 0.05, 0.95);
      const rem = Math.max(0, 94 - min) / 90, mh = lt * fh * rem, ma = lt * (1 - fh) * rem, hg = +H.score || 0, ag = +A.score || 0;
      const P = {};
      const add = (k, p) => { P[k] = (P[k] || 0) + p; };
      for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) {
        const p = pois(mh, i) * pois(ma, j), x = hg + i, y = ag + j, t = x + y;
        if (x > y) add("1", p); else if (x === y) add("X", p); else add("2", p);
        if (x >= y) add("1X", p); if (x <= y) add("X2", p); if (x !== y) add("12", p);
        if (t > 2.5) add("Over 2,5", p); else add("Under 2,5", p);
        if (x > 0 && y > 0) add("Goal", p); else add("NoGoal", p);
      }
      // esiti non ancora decisi e abbastanza probabili: solo allora spendo una lettura di quote
      const cands = Object.entries(P).filter(([, p]) => p >= 0.55 && p <= 0.97);
      if (!cands.length) continue;
      chk[mkey] = nowR; nChk++; live._lmChanged = true;
      const j = await fetchJ(`https://api.oddspapi.io/v4/odds?fixtureId=${encodeURIComponent(fid)}&bookmakers=${BK}&apiKey=${OP_KEY}`);
      const mk = j?.bookmakerOdds?.[BK]?.markets; if (!mk) { console.log("last minute: quote live non disponibili per", h, a); continue; }
      const price = k => { const [m, o] = MK[k]; const pl = mk[m]?.outcomes?.[o]?.players?.["0"], v = pl?.active === false ? 0 : pl?.price; return v > 1 ? Math.round(v * 100) / 100 : null; };
      const good = cands.map(([k, p]) => ({ k, p, q: price(k) })).filter(x => x.q && x.q >= 2 && x.p * x.q >= 1.05).sort((x, y) => y.p * y.q - x.p * x.q)[0];
      if (!good) { console.log("last minute: nessuna quota da 2 a favore per", h, a); continue; }
      const it = { id, h, a, t: nowR, min, hg, ag, k: good.k, prob: Math.round(good.p * 1000) / 1000, odd: good.q, qmin: good.q };
      const msg = `${h}-${a} ${hg}-${ag} al ${min}': gioca ${good.k} a quota ${fmt(good.q)} su Planetwin. Probabilità ${Math.round(good.p * 100)}%. Con 20 € vinci ${euro(20 * good.q)}. Se la quota è scesa sotto 2,00 lascia perdere.`;
      console.log("last minute:", msg);
      if (!DRY) { const r = await send("Last minute ⚡", msg, "zap,soccer", "extra|" + today, true); if (!r.ok) continue; }
      lm.byDay[today].push(it); nDay++;
    }
  }
  for (const d of Object.keys(lm.byDay)) if (d < addDays(today, -3)) delete lm.byDay[d];
  if (live._lmChanged && !DRY) { delete live._lmChanged; await seal("live", live); }
} catch (e) { console.log("last minute:", String(e).slice(0, 120)); }
state._giulia = stateG;
// tengo solo gli ultimi 10 giorni
for (const k of Object.keys(state)) if (k !== "_giulia" && k.slice(0, 10) < addDays(today, -10)) delete state[k];
fs.writeFileSync(STATE, JSON.stringify(state, null, 1) + "\n");
console.log("avvisi inviati:", sent);
