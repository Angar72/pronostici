// Aggiornamento automatico (GitHub Actions): risultati e calendario da ESPN, quote Planetwin365 da OddsPapi,
// schedine del giorno con le regole concordate. Legge e riscrive i dati cifrati in data/*.enc.
// Env: SITE_CODE, ODDSPAPI_KEY. Opzionali: FORCE=true (rifà le schedine di oggi), NOW (per le prove).
import { webcrypto as w } from "node:crypto"; import fs from "node:fs";
const code = (process.env.SITE_CODE || "").trim().toUpperCase(), OP_KEY = (process.env.ODDSPAPI_KEY || "").trim();
const BACKTEST = process.env.BACKTEST === "true", COPPE = process.env.COPPE === "true", FORCE = process.env.FORCE === "true", LOTTO_ONLY = process.env.LOTTO_ONLY === "true", NOW = new Date(process.env.NOW || Date.now());
if (!code) { console.log("SITE_CODE mancante"); process.exit(0); }
const log = (...a) => console.log(...a);
const fetchJ = async (u, tries = 2) => { if (BACKTEST) return null; for (let i = 0; i < tries; i++) { try { const r = await fetch(u); if (r.ok) return await r.json(); log("HTTP", r.status, u.replace(/apiKey=[^&]+/, "apiKey=***")); } catch (e) { log("errore rete", String(e).slice(0, 80)); } } return null; };

// ---------- cifratura (come tools/seal.mjs e la pagina) ----------
const S = w.subtle, salt = Buffer.from(fs.readFileSync("data/salt.txt", "utf8").trim(), "base64");
const base = await S.importKey("raw", new TextEncoder().encode(code), "PBKDF2", false, ["deriveKey"]);
const KEY = await S.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 200000 }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
async function open(c) { const { iv, ct } = JSON.parse(fs.readFileSync(`data/${c}.enc`, "utf8")); return JSON.parse(new TextDecoder().decode(await S.decrypt({ name: "AES-GCM", iv: Buffer.from(iv, "base64") }, KEY, Buffer.from(ct, "base64")))); }
async function seal(c, obj) { if (BACKTEST) return; const iv = w.getRandomValues(new Uint8Array(12)); const ct = new Uint8Array(await S.encrypt({ name: "AES-GCM", iv }, KEY, new TextEncoder().encode(JSON.stringify(obj)))); fs.writeFileSync(`data/${c}.enc`, JSON.stringify({ iv: Buffer.from(iv).toString("base64"), ct: Buffer.from(ct).toString("base64") })); }

// ---------- date e nomi ----------
const romeFmt = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
const rome = d => { const [a, b] = romeFmt.format(new Date(d)).split(" "); return { d: a, t: b }; };
const addDays = (s, n) => { const d = new Date(s + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const dayDiff = (a, b) => Math.round((new Date(a + "T12:00:00Z") - new Date(b + "T12:00:00Z")) / 864e5);
const TODAY = rome(NOW).d, NOWT = rome(NOW).t;
const ESPN_LG = { it_1: "ita.1", it_2: "ita.2", en_1: "eng.1", es_1: "esp.1", de_1: "ger.1", fr_1: "fra.1", nl_1: "ned.1", pt_1: "por.1", be_1: "bel.1", no_1: "nor.1", se_1: "swe.1", cl: "uefa.champions", el: "uefa.europa", ecl: "uefa.europa.conf", unl: "uefa.nations" };
// coppe nazionali: id -> [codice ESPN, id OddsPapi, nome, bandiera, campionati di casa]
const NAT_CUPS = {
  es_c: ["esp.copa_del_rey", 329, "Coppa del Re", "🇪🇸", ["es_1"]],
  it_c: ["ita.coppa_italia", 328, "Coppa Italia", "🇮🇹", ["it_1", "it_2"]],
  en_fa: ["eng.fa", 19, "FA Cup", "🏴󠁧󠁢󠁥󠁮󠁧󠁿", ["en_1"]],
  en_lc: ["eng.league_cup", 21, "Coppa di Lega inglese", "🏴󠁧󠁢󠁥󠁮󠁧󠁿", ["en_1"]],
  de_c: ["ger.dfb_pokal", 217, "Coppa di Germania", "🇩🇪", ["de_1"]],
  fr_c: ["fra.coupe_de_france", 335, "Coppa di Francia", "🇫🇷", ["fr_1"]],
  nl_c: ["ned.cup", 330, "Coppa d'Olanda", "🇳🇱", ["nl_1"]],
  pt_c: ["por.taca.portugal", 336, "Coppa di Portogallo", "🇵🇹", ["pt_1"]],
};
for (const [id, c] of Object.entries(NAT_CUPS)) ESPN_LG[id] = c[0];
const OP_T = { it_1: 23, it_2: 53, en_1: 17, es_1: 8, de_1: 35, fr_1: 34, nl_1: 37, pt_1: 238, be_1: 38, no_1: 20, se_1: 40, cl: 7, el: 679, ecl: 34480, unl: 23755 };
for (const [id, c] of Object.entries(NAT_CUPS)) OP_T[id] = c[1];
const E_ALIAS = { "psg": "paris saint germain", "inter": "internazionale", "man united": "manchester united", "man utd": "manchester united", "man city": "manchester city", "wolves": "wolverhampton", "spurs": "tottenham", "atletico": "atletico madrid", "bayern": "bayern munich", "bayern munchen": "bayern munich", "gladbach": "monchengladbach", "sporting": "sporting cp", "athletic": "athletic club", "betis": "real betis", "leverkusen": "bayer leverkusen", "paris": "paris fc", "rennes": "stade rennais", "koln": "cologne", "hamburger": "hamburg", "union saint gilloise": "union st gilloise", "club brugge": "club brugge", "sint truiden": "sint truidense", "standard liege": "standard liege", "hamkam": "hamarkameratene", "vitoria guimaraes": "vitoria de guimaraes", "estrela da amadora": "estrela", "deportivo la coruna": "deportivo", "inter milan": "internazionale" };
const E_STOP = new Set(["fc", "ac", "cf", "sc", "afc", "ssc", "as", "us", "ss", "calcio", "club", "de", "sk", "fk", "if", "bk", "ik", "cd", "rc", "ud", "sd", "ca", "and", "the", "bc", "sv", "vfb", "vfl", "tsg", "fsv", "rcd", "aj", "ogc", "losc", "stade", "real", "hove", "albion", "kv", "kvc", "krc", "royal", "aif", "is", "ff"]);
const eNorm = s => String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ø/g, "o").replace(/æ/g, "ae").replace(/å/g, "a").replace(/ß/g, "ss").replace(/&/g, " and ").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const eToks = s => { const n = eNorm(s); return (E_ALIAS[n] || n).split(" ").filter(x => x.length >= 3 && !E_STOP.has(x)); };
const eSim = (mine, theirs) => {
  const a = eToks(mine), b = eToks(theirs);
  if (!a.length || !b.length) { const raw = x => eNorm(x).split(" ").filter(y => y && !E_STOP.has(y)); const ra = raw(mine), rb = raw(theirs); return ra.length && ra.every(y => rb.includes(y)) ? 1 : 0; }
  return a.filter(x => b.some(y => y === x || (x.length >= 4 && y.length >= 4 && (y.includes(x) || x.includes(y))))).length / a.length;
};
// squadra del nostro elenco che corrisponde a un nome esterno
const same = (x, y) => eSim(x, y) >= 1 && eSim(y, x) >= 1;
function teamOf(L, name) {
  // nelle coppe ci sono squadre di serie minori: serve il nome che corrisponde in entrambi i sensi
  if (L.cup) return (L.teams || []).find(t => t === name) || (L.teams || []).find(t => same(t, name)) || null;
  let best = null, bs = 0;
  for (const t of L.teams || []) { const s = Math.min(eSim(t, name), 1) + Math.min(eSim(name, t), 1) * 0.5; if (s > bs) { bs = s; best = t; } }
  return bs >= 0.75 ? best : null;
}

const leagues = await open("leagues"), odds = await open("odds"), live = await open("live"), lotto = await open("lotto");
// BT_RES (solo prove): risultati in più "id|data|casa|ospite|gc|go;..."
if (BACKTEST && process.env.BT_RES) for (const x of process.env.BT_RES.split(";")) { const [id, ...r] = x.split("|"); if (leagues[id] && !leagues[id].played.some(p => p.startsWith(r[0] + "|" + r[1] + "|" + r[2]))) leagues[id].played.push(r.join("|") + "|"); }
const sch = live.schedine || (live.schedine = { byDay: {} }); sch.byDay = sch.byDay || {};
// riserva (dal controllo ogni 15 minuti): lavora solo se dopo le 6 le schedine di oggi mancano ancora
if (process.env.ONLY_IF_MISSING === "true" && (sch.byDay[TODAY] || NOWT < "06:00")) { log("schedine di oggi già pronte (o troppo presto): niente da fare"); process.exit(0); }
let changed = { leagues: false, odds: false, live: false, lotto: false };

// ---------- 0. Lotto e SuperEnalotto da estrazionedellotto.it ----------
const MESI = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
async function page(u) { try { const r = await fetch(u, { headers: { "User-Agent": "Mozilla/5.0" } }); return r.ok ? await r.text() : ""; } catch { return ""; } }
{
  const h = await page("https://www.estrazionedellotto.it/");
  const dm = /ESTRAZIONE N\.?\s*\d+[\s\S]{0,200}?(\d{1,2})\s+(gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre)\s+(\d{4})/i.exec(h.replace(/<[^>]+>/g, " "));
  const ruote = {};
  for (const m of h.matchAll(/wheelTitle">\s*([A-Za-z]+)\s*<\/li>((?:\s*<li class="ball">\s*\d+\s*<\/li>){5})/g)) ruote[m[1][0].toUpperCase() + m[1].slice(1).toLowerCase()] = [...m[2].matchAll(/>\s*(\d+)\s*</g)].map(x => x[1]).join(" ");
  if (dm && Object.keys(ruote).length >= 11) {
    const date = `${dm[3]}-${String(MESI.indexOf(dm[2].toLowerCase()) + 1).padStart(2, "0")}-${dm[1].padStart(2, "0")}`;
    const D = lotto.draws || (lotto.draws = { draws: [] });
    if (!D.draws.some(x => x.date === date)) { D.draws.unshift({ date, ruote }); D.draws.sort((a, b) => a.date < b.date ? 1 : -1); D.updated = NOW.toISOString().slice(0, 16) + "Z"; changed.lotto = true; log("Lotto: nuova estrazione", date); }
  } else log("Lotto: pagina non letta");
  const s2 = await page("https://www.estrazionedellotto.it/superenalotto/risultati-superenalotto");
  const SE = lotto.superenalotto || (lotto.superenalotto = { draws: [] });
  for (const m of s2.matchAll(/<strong>(\d\d)\/(\d\d)\/(\d{4})<\/strong>[\s\S]{0,400}?<ul class="ballRow">([\s\S]*?)<\/ul>/g)) {
    const date = `${m[3]}-${m[2]}-${m[1]}`, body = m[4];
    const nums = [...body.matchAll(/class="ball ball">\s*(\d+)/g)].map(x => x[1]), j = /ball jolly">\s*(\d+)/.exec(body), ss = /ball superstar">\s*(\d+)/.exec(body);
    if (nums.length !== 6 || SE.draws.some(x => x.date === date) || date < addDays(TODAY, -60)) continue;
    SE.draws.push({ date, numeri: nums.join(" "), jolly: j ? +j[1] : null, superstar: ss ? +ss[1] : null }); changed.lotto = true; log("SuperEnalotto: nuova estrazione", date);
  }
  SE.draws.sort((a, b) => a.date < b.date ? 1 : -1); if (changed.lotto) SE.updated = NOW.toISOString().slice(0, 16) + "Z";
}
if (LOTTO_ONLY) { if (changed.lotto) await seal("lotto", lotto); log("solo Lotto:", changed.lotto); process.exit(0); }

// forza di una squadra del campionato dentro la coppa: rapporto gol fatti/subiti attenuato, poi il salto di categoria
const tierPrior = (home, att, def) => {
  const top = /_1$/.test(home), r = x => Math.round(x * 1000) / 1000;
  return top ? [r((att + 1) / 2 * 1.45), r((def + 1) / 2 * 0.7)] : [r((att + 1) / 2 * 0.9), r((def + 1) / 2 * 1.12)];
};
// ---------- 0a. Nations League: le nazionali le prendo dal calendario ESPN (oggi e le prossime 2 settimane) ----------
{
  const U = leagues.unl || { code: "unl", name: "Nations League", flag: "🇪🇺", cup: true, ver: 2, k: 10, season: "2026/27", fixtures: [], played: [], prev: [], teams: [], dom: {}, prior: {} };
  let touched = !leagues.unl;
  for (let k = -3; k <= 14; k++) {
    const j = await fetchJ(`https://site.api.espn.com/apis/site/v2/sports/soccer/uefa.nations/scoreboard?dates=${addDays(TODAY, k).replace(/-/g, "")}`);
    for (const e of j?.events || []) for (const c of e.competitions?.[0]?.competitors || []) {
      const nm = c.team?.displayName; if (nm && !U.teams.includes(nm)) { U.teams.push(nm); touched = true; }
    }
    if (!j) break;
  }
  if (touched && U.teams.length) { U.teams.sort(); leagues.unl = U; changed.leagues = true; }
}
// ---------- 0b. coppe nazionali: squadre dal calendario ESPN, collegate al loro campionato ----------
for (const [id, [lg, , name, flag, doms]] of Object.entries(NAT_CUPS)) {
  const fresh = () => ({ code: id, name, flag, cup: true, ver: 2, k: 10, season: "", fixtures: [], played: [], prev: [], teams: [], dom: {}, prior: {} });
  const C = leagues[id]?.ver === 2 ? leagues[id] : fresh();
  let touched = leagues[id] !== C;
  for (let k = -3; k <= 2; k++) {
    const day = addDays(TODAY, k);
    const j = await fetchJ(`https://site.api.espn.com/apis/site/v2/sports/soccer/${lg}/scoreboard?dates=${day.replace(/-/g, "")}`);
    for (const e of j?.events || []) for (const c of e.competitions?.[0]?.competitors || []) {
      const raw = c.team?.displayName || c.team?.name; if (!raw) continue;
      if (C.teams.some(t => t === raw || same(t, raw))) continue;
      let nm = null, home = null;
      for (const d of doms) { const t = (leagues[d]?.teams || []).find(x => same(x, raw)); if (t) { nm = t; home = d; break; } }
      nm = nm || raw;
      if (C.teams.includes(nm)) continue;
      C.teams.push(nm); touched = true;
      if (home) {
        // forza di partenza dal campionato: gol fatti e subiti rispetto alla media
        const P = leagues[home].played.filter(r => r.slice(0, 4) >= String(+TODAY.slice(0, 4) - 1)).map(r => r.split("|"));
        const avg = P.reduce((a, q) => a + +q[3] + +q[4], 0) / Math.max(P.length * 2, 1) || 1.35;
        const mine = P.filter(q => q[1] === nm || q[2] === nm);
        const gf = mine.reduce((a, q) => a + +(q[1] === nm ? q[3] : q[4]), 0), ga = mine.reduce((a, q) => a + +(q[1] === nm ? q[4] : q[3]), 0);
        C.dom[nm] = [home.replace("_", "."), nm];
        C.prior[nm] = mine.length >= 4 ? tierPrior(home, gf / mine.length / avg, ga / mine.length / avg) : tierPrior(home, 1, 1);
      } else C.prior[nm] = "C";
    }
  }
  // forza di partenza v2: chi è in prima divisione parte nettamente favorito contro le squadre di categoria inferiore
  if (C.pv !== 2) {
    for (const [t, p] of Object.entries(C.prior)) if (Array.isArray(p) && C.dom[t]) C.prior[t] = tierPrior(C.dom[t][0].replace(".", "_"), p[0], p[1]);
    for (const t of Object.keys(C.dom)) if (!(t in C.prior)) C.prior[t] = tierPrior(C.dom[t][0].replace(".", "_"), 1, 1);
    C.pv = 2; touched = true;
  }
  if (touched) { C.teams.sort(); leagues[id] = C; changed.leagues = true; }
}

// ---------- 1. risultati e calendario da ESPN ----------
for (const [id, lg] of Object.entries(ESPN_LG)) {
  const L = leagues[id]; if (!L || !L.teams?.length) continue;
  const SCB = +(process.env.SC_BACK || 3); // SC_BACK=50 una volta sola: marcatori delle ultime settimane
  for (let k = -SCB; k <= 2; k++) {
    const day = addDays(TODAY, k);
    const j = await fetchJ(`https://site.api.espn.com/apis/site/v2/sports/soccer/${lg}/scoreboard?dates=${day.replace(/-/g, "")}`);
    for (const e of j?.events || []) {
      const c = e.competitions?.[0]?.competitors || [], H = c.find(x => x.homeAway === "home"), A = c.find(x => x.homeAway === "away");
      if (!H || !A) continue;
      const h = teamOf(L, H.team?.displayName) || teamOf(L, H.team?.shortDisplayName), a = teamOf(L, A.team?.displayName) || teamOf(L, A.team?.shortDisplayName);
      if (!h || !a || h === a) continue;
      const st = e.status?.type || {}, when = rome(e.date);
      if (/postpon|cancel|abandon|suspend/i.test(st.name || "")) continue;
      const fi = L.fixtures.findIndex(f => { const q = f.split("|"); return q[2] === h && q[3] === a && Math.abs(dayDiff(q[0], when.d)) <= 4; });
      if (st.completed) {
        // marcatori (Toni, 21/11): "data|casa|ospite" -> [[h/a, nome], ...] senza autogol
        const det = e.competitions?.[0]?.details || [], sk = when.d + "|" + h + "|" + a;
        if (e.id && !(L.ev && L.ev[sk])) { (L.ev ||= {})[sk] = lg + ":" + e.id; changed.leagues = true; } // per leggere la rosa convocata (assenze)
        if (det.length && !(L.sc && L.sc[sk])) {
          const g = det.filter(x => x.scoringPlay && !x.ownGoal && x.athletesInvolved?.[0]?.displayName).map(x => [String(x.team?.id) === String(H.team?.id) ? "h" : "a", x.athletesInvolved[0].displayName]);
          (L.sc ||= {})[sk] = g; changed.leagues = true;
        }
        const done = L.played.some(p => { const q = p.split("|"); return q[1] === h && q[2] === a && Math.abs(dayDiff(q[0], when.d)) <= 4; });
        if (done) { if (fi >= 0) { L.fixtures.splice(fi, 1); changed.leagues = true; } continue; }
        const rd = fi >= 0 ? (L.fixtures[fi].split("|")[4] || "") : "";
        if (fi >= 0) L.fixtures.splice(fi, 1);
        L.played.push([when.d, h, a, +H.score || 0, +A.score || 0, rd].join("|")); L.played.sort(); changed.leagues = true;
      } else if (st.state === "pre" || st.state === "in") {
        if (fi >= 0) {
          const q = L.fixtures[fi].split("|");
          if (q[0] !== when.d || q[1] !== when.t) { q[0] = when.d; q[1] = when.t; L.fixtures[fi] = q.join("|"); changed.leagues = true; }
        } else if (!L.played.some(p => { const q = p.split("|"); return q[1] === h && q[2] === a && Math.abs(dayDiff(q[0], when.d)) <= 4; })) {
          L.fixtures.push([when.d, when.t, h, a, ""].join("|")); changed.leagues = true;
        }
      }
    }
  }
  L.fixtures.sort(); if (changed.leagues) L.updated = NOW.toISOString().slice(0, 16) + "Z";
}
log("risultati aggiornati:", changed.leagues);

// ---------- 2. quote Planetwin365 da OddsPapi (una richiesta al giorno) ----------
const BK = "planetwin365.it", DC = {};
const NAMES_F = "tools/op-nomi.json"; let names = {}; try { names = JSON.parse(fs.readFileSync(NAMES_F, "utf8")); } catch {}
let opFix = [];
// se le schedine di oggi ci sono già (esecuzione di riserva), non spreco richieste di quote
const SOST = process.env.SOSTITUISCI != null && process.env.SOSTITUISCI !== "" ? +process.env.SOSTITUISCI : null;
const ready = !!sch.byDay[TODAY] && !FORCE && !COPPE && SOST === null; // SOSTITUISCI: servono le quote fresche
if (ready) log("schedine di oggi già pronte: aggiorno solo risultati e Lotto");
if (OP_KEY && !ready) {
  // solo i campionati che giocano oggi o domani, al massimo 5 per richiesta (limite di OddsPapi)
  // COPPE=true (a mano, schedine già fatte): solo le coppe nazionali, per gli extra della sera
  const ids = Object.entries(OP_T).filter(([id]) => (!COPPE || NAT_CUPS[id]) && leagues[id]?.fixtures?.some(f => f.slice(0, 10) === TODAY || f.slice(0, 10) === addDays(TODAY, 1))).map(([, t]) => t);
  for (let i = 0; i < ids.length; i += 5) {
    // OddsPapi limita le richieste ravvicinate: una pausa tra una e l'altra, e un secondo tentativo se risponde 429
    if (i) await new Promise(r => setTimeout(r, 2500));
    let j = await fetchJ(`https://api.oddspapi.io/v4/odds-by-tournaments?bookmaker=${BK}&tournamentIds=${ids.slice(i, i + 5).join(",")}&apiKey=${OP_KEY}`, 1);
    if (!Array.isArray(j)) { await new Promise(r => setTimeout(r, 8000)); j = await fetchJ(`https://api.oddspapi.io/v4/odds-by-tournaments?bookmaker=${BK}&tournamentIds=${ids.slice(i, i + 5).join(",")}&apiKey=${OP_KEY}`, 1); }
    if (Array.isArray(j)) opFix.push(...j);
  }
  log("campionati con quote richieste:", ids.length);
  const miss = [...new Set(opFix.flatMap(f => [f.participant1Id, f.participant2Id]).filter(x => !(x in names)))];
  if (miss.length) {
    await new Promise(r => setTimeout(r, 2500));
    const p = await fetchJ(`https://api.oddspapi.io/v4/participants?sportId=10&apiKey=${OP_KEY}`, 1);
    if (p) { for (const x of miss) if (p[x]) names[x] = p[x]; fs.writeFileSync(NAMES_F, JSON.stringify(names)); }
  }
}
const T2ID = Object.fromEntries(Object.entries(OP_T).map(([k, v]) => [v, k]));
let nOdds = 0;
// marcatori (21/11): Planetwin pubblica il mercato "gol del giocatore" (10733)? Lo scrivo nel log per verificarlo
{ let nf = 0, np = 0; for (const f of opFix) { const m = f.bookmakerOdds?.[BK]?.markets?.["10733"]; if (m) { nf++; np += Object.keys(m.outcomes?.["10734"]?.players || {}).length; } }
  console.log(`marcatori: mercato gol giocatore in ${nf} partite su ${opFix.length}, ${np} giocatori quotati`); }
for (const f of opFix) {
  const id = T2ID[f.tournamentId], L = leagues[id]; if (!L) continue;
  const mk = f.bookmakerOdds?.[BK]?.markets; if (!mk) continue;
  const pr = (m, o) => { const v = mk[m]?.outcomes?.[o]?.players?.["0"]?.price; return v > 1 ? Math.round(v * 100) / 100 : null; };
  const when = rome(f.startTime);
  let h = teamOf(L, names[f.participant1Id]), a = teamOf(L, names[f.participant2Id]);
  if (L.cup && (!h || !a)) {
    // coppe: i nomi delle squadre minori cambiano da un sito all'altro. Se il calendario ha una sola partita
    // quel giorno con la squadra riconosciuta (o con nomi abbastanza simili), prendo l'avversaria dal calendario
    const day = L.fixtures.map(x => x.split("|")).filter(q => Math.abs(dayDiff(q[0], when.d)) <= 1);
    const loose = (t, n) => n && Math.min(eSim(t, n), 1) + Math.min(eSim(n, t), 1) >= 1;
    const m = day.filter(q => (h ? q[2] === h : loose(q[2], names[f.participant1Id])) && (a ? q[3] === a : loose(q[3], names[f.participant2Id])));
    const m1 = m.length ? m : day.filter(q => (h && q[2] === h) || (a && q[3] === a));
    if (m1.length === 1) { h = m1[0][2]; a = m1[0][3]; }
  }
  if (!h || !a) continue;
  const o = [pr("101", "101"), pr("101", "102"), pr("101", "103")]; if (o.some(x => !x)) continue;
  const row = [when.d, h, a, ...o, pr("1010", "1010") || "-", pr("1010", "1011") || "-", pr("104", "104") || "-", pr("104", "105") || "-"].join("|");
  const O = odds[id] || (odds[id] = { code: ESPN_LG[id] || id, rows: [] });
  O.rows = O.rows.filter(r => { const q = r.split("|"); return !(q[1] === h && q[2] === a) && q[0] >= addDays(TODAY, -10); });
  O.rows.push(row); O.rows.sort(); O.updated = NOW.toISOString().slice(0, 16) + "Z"; O.source = "Planetwin365 (OddsPapi)";
  // id della partita su OddsPapi: serve al last minute per leggere la quota live
  if (f.fixtureId) { O.fx = O.fx || {}; O.fx[h + "|" + a] = f.fixtureId; }
  DC[id + "|" + h + "|" + a] = { "1X": pr("101902", "101902"), "12": pr("101902", "101903"), "X2": pr("101902", "101904"), "Over 1,5": pr("108", "108") };
  // la data della partita dalle quote, se il calendario non l'ha
  if (!L.fixtures.some(x => { const q = x.split("|"); return q[2] === h && q[3] === a; }) && !L.played.some(x => { const q = x.split("|"); return q[1] === h && q[2] === a && Math.abs(dayDiff(q[0], when.d)) <= 4; }) && when.d >= TODAY) { L.fixtures.push([when.d, when.t, h, a, ""].join("|")); L.fixtures.sort(); changed.leagues = true; }
  nOdds++; changed.odds = true;
}
log("quote lette:", nOdds);

// ---------- 3. schedine ----------
const STAKE = 20, MINQ = 2.8;
const hit = (k, h, a) => ({ "1": h > a, "X": h === a, "2": h < a, "1X": h >= a, "X2": h <= a, "12": h !== a, "Over 2,5": h + a > 2, "Under 2,5": h + a < 3, "Over 1,5": h + a > 1, "Goal": h > 0 && a > 0, "NoGoal": h === 0 || a === 0 })[k];
const resultOf = l => { const L = leagues[l.id]; const p = L?.played.find(x => { const q = x.split("|"); return q[1] === l.h && q[2] === l.a && Math.abs(dayDiff(q[0], l.d)) <= 4; }); if (!p) return null; const q = p.split("|"); return { hg: +q[3], ag: +q[4] }; };
const ticketState = tk => { const r = tk.map(resultOf); if (tk.some((l, i) => r[i] && !hit(l.k, r[i].hg, r[i].ag))) return "lost"; return r.every(Boolean) ? "won" : "open"; };

// stato della squadra nel SUO campionato (Toni, 24/11): per coppe europee e Nations League, dove la classifica
// della coppa non basta. Punti a partita, posizione, forma delle ultime 5 (3=vittoria, 1=pari, 0=sconfitta)
// stesso club con nomi diversi tra coppe e campionato (Bayern Monaco / Bayern München): uso la tabella "dom" delle coppe
let CANON = null;
const canon = t => { if (!CANON) { CANON = {}; for (const L of Object.values(leagues)) for (const [c, v] of Object.entries(L.dom || {})) if (v?.[1]) CANON[eNorm(c)] = eNorm(v[1]); } return CANON[eNorm(t)] || eNorm(t); };
const DOM = {};
function domStat(team) {
  const n = canon(team); if (n in DOM) return DOM[n];
  for (const [id, L] of Object.entries(leagues)) {
    if (L.cup || ["cl", "el", "ecl", "unl"].includes(id) || !(L.teams || []).some(t => canon(t) === n)) continue;
    const st = stats(id), T = Object.entries(st.T).find(([t]) => canon(t) === n)?.[1]; if (!T || T.n < 4) continue;
    return DOM[n] = { id, ppg: T.p / T.n, pos: T.pos, of: st.n, n: T.n, w5: T.last.slice(-5).filter(x => x === 3).length, l3: T.last.slice(-3).filter(x => x === 0).length };
  }
  return DOM[n] = null;
}
function stats(id) {
  const L = leagues[id], y = +TODAY.slice(0, 4), m = +TODAY.slice(5, 7);
  const from = (id === "se_1" || id === "no_1") ? `${y}-03-01` : `${m >= 7 ? y : y - 1}-07-01`;
  const T = {};
  const g = t => T[t] || (T[t] = { p: 0, n: 0, gf: 0, ga: 0, hp: 0, hn: 0, ap: 0, an: 0, o: 0, gg: 0, hgf: 0, hga: 0, agf: 0, aga: 0, fts: 0, cs: 0, last: [] });
  for (const r of L.played) {
    const q = r.split("|"); if (q[0] < from || q[0] >= TODAY) continue;
    const hg = +q[3], ag = +q[4], ph = hg > ag ? 3 : hg === ag ? 1 : 0, pa = ag > hg ? 3 : hg === ag ? 1 : 0;
    const H = g(q[1]), A = g(q[2]);
    H.p += ph; H.n++; H.gf += hg; H.ga += ag; H.hp += ph; H.hn++; A.p += pa; A.n++; A.gf += ag; A.ga += hg; A.ap += pa; A.an++;
    for (const X of [H, A]) { X.o += hg + ag > 2; X.gg += hg > 0 && ag > 0; }
    H.hgf += hg; H.hga += ag; A.agf += ag; A.aga += hg; H.fts += hg === 0; A.fts += ag === 0; H.cs += ag === 0; A.cs += hg === 0; H.last.push(ph); A.last.push(pa);
  }
  const tab = Object.keys(T).sort((a, b) => T[b].p - T[a].p || (T[b].gf - T[b].ga) - (T[a].gf - T[a].ga));
  tab.forEach((t, i) => T[t].pos = i + 1);
  return { T, n: Math.max(tab.length, (L.teams || []).length) };
}
function candidates(relaxed = false) {
  const out = [];
  for (const [id, L] of Object.entries(leagues)) {
    const O = odds[id]; if (!O) continue;
    const st = stats(id);
    // prova sul passato (BACKTEST): le partite già giocate quel giorno contano come in calendario
    const FX = BACKTEST ? L.fixtures.concat(L.played.filter(r => r.startsWith(TODAY)).map(r => { const q = r.split("|"); return [q[0], "12:00", q[1], q[2], ""].join("|"); })) : L.fixtures;
    for (const f of FX) {
      const [d, t, h, a] = f.split("|"); if (d !== TODAY || !t || (!BACKTEST && t <= addMin(NOWT, 30))) continue;
      const row = O.rows.find(r => { const q = r.split("|"); return q[0] === d && q[1] === h && q[2] === a; }); if (!row) continue;
      const q = row.split("|").slice(3).map(Number), [o1, oX, o2, ov, un, gg] = q;
      if (NAT_CUPS[id]) {
        // coppa nazionale: solo doppia chance della squadra di prima divisione contro una di categoria inferiore,
        // quota da 1,10 in su e niente coppe europee entro 3 giorni (turnover)
        const topH = !!L.dom?.[h]?.[0]?.endsWith(".1"), topA = !!L.dom?.[a]?.[0]?.endsWith(".1");
        const lowH = !L.dom?.[h] || /\.2$/.test(L.dom[h][0]), lowA = !L.dom?.[a] || /\.2$/.test(L.dom[a][0]);
        const s3 = 1 / o1 + 1 / oX + 1 / o2, q1 = 1 / o1 / s3, qX = 1 / oX / s3, q2 = 1 / o2 / s3;
        const dcN = DC[id + "|" + h + "|" + a] || {};
        const euro = t => ["cl", "el", "ecl"].some(c => leagues[c]?.fixtures?.some(f => { const z = f.split("|"); return (z[2] === t || z[3] === t) && Math.abs(dayDiff(z[0], d)) <= 3; }));
        const push = (k, odd, prob) => odd && odd >= 1.1 && out.push({ id, d, t, h, a, k, odd, prob: Math.round(prob * 1000) / 1000, why: "coppa", key: id + "|" + h + "|" + a, secca: false });
        if (topH && lowA && !euro(h)) push("1X", dcN["1X"], q1 + qX);
        if (topA && lowH && !euro(a)) push("X2", dcN["X2"], q2 + qX);
        continue;
      }
      if (["cl", "el", "ecl", "unl"].includes(id)) {
        // coppe europee e Nations League: poche partite giocate per avere una classifica, decidono le quote.
        // Solo la favorita netta: vittoria secca fino a 1,35, altrimenti doppia chance se la favorita è sotto 1,60
        const s0 = 1 / o1 + 1 / oX + 1 / o2, e1 = 1 / o1 / s0, eX = 1 / oX / s0, e2 = 1 / o2 / s0;
        const dcE = DC[id + "|" + h + "|" + a] || (BACKTEST ? { "1X": Math.round(0.95 / (1 / o1 + 1 / oX) * 100) / 100, "X2": Math.round(0.95 / (1 / o2 + 1 / oX) * 100) / 100 } : {});
        const pushE = (k, odd, prob) => odd && odd > 1.01 && out.push({ id, d, t, h, a, k, odd, prob: Math.round(prob * 1000) / 1000, why: "coppa europea", key: id + "|" + h + "|" + a, secca: k === "1" || k === "2" });
        // la favorita deve andare bene anche nel suo campionato: almeno 1,8 punti a partita, nella metà alta,
        // in forma (2 vittorie nelle ultime 5, non 2 sconfitte nelle ultime 3) e, se conosco l'avversaria,
        // almeno 0,4 punti a partita più di lei nel rispettivo campionato
        const okDom = (f, o) => { if (ASS[canon(f)]) return false; const F = domStat(f), O = domStat(o); if (!F) return true;
          return F.ppg >= 1.8 && F.pos <= F.of / 2 && F.w5 >= 2 && F.l3 < 2 && (!O || F.ppg - O.ppg >= 0.4); };
        if (okDom(h, a)) { if (o1 <= 1.35) pushE("1", o1, e1); else if (o1 <= 1.6) pushE("1X", dcE["1X"], e1 + eX); }
        if (okDom(a, h)) { if (o2 <= 1.35) pushE("2", o2, e2); else if (o2 <= 1.6) pushE("X2", dcE["X2"], e2 + eX); }
        continue;
      }
      const H = st.T[h], A = st.T[a]; if (!H || !A || H.n < 4 || A.n < 4) continue;
      const s = 1 / o1 + 1 / oX + 1 / o2, p1 = 1 / o1 / s, pX = 1 / oX / s, p2 = 1 / o2 / s, half = st.n / 2;
      const dc = DC[id + "|" + h + "|" + a] || (BACKTEST ? { "1X": Math.round(0.95 / (1 / o1 + 1 / oX) * 100) / 100, "X2": Math.round(0.95 / (1 / o2 + 1 / oX) * 100) / 100 } : {});
      const hppg = H.hp / Math.max(H.hn, 1), appg = A.ap / Math.max(A.an, 1);
      const nordic = id === "se_1" || id === "no_1", late = nordic && (+TODAY.slice(5, 7) >= 9);
      const leg = (k, odd, prob, why) => odd && odd > 1.01 && out.push({ id, d, t, h, a, k, odd, prob: Math.round(prob * 1000) / 1000, why, key: id + "|" + h + "|" + a, secca: k === "1" || k === "2" });
      const favH = p1 >= p2, fav = favH ? H : A, opp = favH ? A : H;
      // a fine stagione nei campionati nordici niente giocate contro chi lotta per non retrocedere
      if (late && opp.pos > st.n - 3) continue;
      // doppia chance sulla favorita meglio piazzata
      // doppia chance sulla favorita: molto meglio piazzata e con il fattore campo dalla sua parte.
      // In casa: forte in casa e avversaria debole fuori. Fuori casa (più rischioso): avversaria debole in casa,
      // favorita forte in trasferta e distacco in classifica netto (30/10: Elversberg-Mainz e Nice-Rennes perse così)
      const gap = opp.pos - fav.pos;
      // storico 5 stagioni (2021-26), prime contro metà bassa: in trasferta le grandi perdono 1 volta su 4 in Liga,
      // Bundesliga, Belgio e Serie B -> lì niente giocate sulla favorita fuori casa.
      // In casa Portogallo, Liga e Olanda perdono solo il 4-8% -> doppia chance in casa con distacco un po' più basso
      const FUORI_RISCHIO = ["es_1", "de_1", "be_1", "it_2"].includes(id), CASA_FORTE = ["pt_1", "es_1", "nl_1"].includes(id);
      // analisi del 21/11 (3 schedine perse): City (VVPPP) e Monaco (nessuna vittoria nelle ultime 5) giocate "1",
      // Chelsea (2 sconfitte nelle ultime 3) giocata "1X", Lille-Lione "1X" contro la quinta in classifica.
      // Quindi: niente giocate sulla favorita se è in cattiva forma, né se l'avversaria è nelle prime 6
      const l5 = fav.last.slice(-5), l3 = fav.last.slice(-3);
      const formaOk = l5.filter(x => x === 3).length >= 2 && l3.filter(x => x === 0).length < 2;
      const scontroAlto = opp.pos <= 6;
      const assente = !!ASS[canon(favH ? h : a)];
      if ((!favH && FUORI_RISCHIO) || !formaOk || scontroAlto || assente) { /* niente 1 / 2 / 1X / X2 */ } else {
      if (favH && gap >= (CASA_FORTE ? Math.max(3, st.n / 8) : Math.max(3, st.n / 6)) && hppg >= 1.5 && appg <= 1.5) leg("1X", dc["1X"], p1 + pX, CASA_FORTE ? "doppia chance (grande in casa)" : "doppia chance");
      if (!favH && gap >= Math.max(4, st.n / 5) && fav.pos <= half && appg >= 1.6 && hppg <= 1.3) leg("X2", dc["X2"], p2 + pX, "doppia chance");
      // vittoria secca solo per favorita in alto, forte in casa/fuori, contro avversaria debole
      // media punti (idea di Toni, 21/11). Storico 5 stagioni: chi fa almeno 2,3 punti a partita in casa contro chi ne fa
      // al massimo 1,0 fuori vince il 77% delle volte (766 partite) e il "1" ha reso +4% a quota piena -> priorità
      const mediaForte = favH && H.hn >= 3 && A.an >= 3 && hppg >= 2.3 && appg <= 1.0;
      if (favH && o1 <= 1.8 && ((H.pos <= half && hppg >= 2 && appg <= 1.3) || mediaForte)) leg("1", o1, mediaForte ? Math.min(0.92, p1 * 1.04) : p1, mediaForte ? "media punti" : "secca casa");
      else if (relaxed && favH && p1 >= 0.5 && o1 <= 2.2 && H.pos < A.pos) leg("1", o1, p1, "secca casa");
      if (!favH && o2 <= 1.8 && A.pos <= half && appg >= 2 && hppg <= 1.3) leg("2", o2, p2, "secca fuori");
      else if (relaxed && !favH && p2 >= 0.5 && o2 <= 2.2 && A.pos < H.pos) leg("2", o2, p2, "secca fuori");
      }
      // gol: solo se lo dicono entrambe le squadre
      const GM = process.env.GOALS || "on";
      const rq = relaxed ? 0.5 : GM === "strict" ? 0.7 : 0.6, gMax = relaxed ? 2 : GM === "strict" ? 1.45 : 1.8, gN = GM === "strict" && !relaxed ? 6 : 0;
      // gol fatti e subiti (idea di Toni, 20/11): quanti gol ci si aspetta da ciascuna squadra, usando
      // per la squadra di casa i gol fatti/subiti in casa e per l'ospite quelli fuori (se ha giocato almeno 3 partite lì).
      // Goal solo se TUTTE E DUE segnano con regolarità e TUTTE E DUE subiscono: se una non segna quasi mai
      // o non prende quasi mai gol, niente Goal
      const atkH = H.hn >= 3 ? H.hgf / H.hn : H.gf / H.n, conH = H.hn >= 3 ? H.hga / H.hn : H.ga / H.n;
      const atkA = A.an >= 3 ? A.agf / A.an : A.gf / A.n, conA = A.an >= 3 ? A.aga / A.an : A.ga / A.n;
      const xgH = (atkH + conA) / 2, xgA = (atkA + conH) / 2, xgT = xgH + xgA;
      const segnano = Math.min(xgH, xgA) >= (relaxed ? 0.95 : 1.05) && H.fts / H.n <= (relaxed ? 0.4 : 0.3) && A.fts / A.n <= (relaxed ? 0.4 : 0.3)
        && H.cs / H.n <= (relaxed ? 0.4 : 0.35) && A.cs / A.n <= (relaxed ? 0.4 : 0.35);
      if (GM === "off" && !relaxed) {} else {
      if (ov && ov <= gMax && xgT >= (relaxed ? 2.6 : 2.8) && H.n >= gN && A.n >= gN && H.o / H.n >= rq && A.o / A.n >= rq) leg("Over 2,5", ov, 1 / ov / (1 / ov + 1 / un), "over");
      if (un && un <= 1.85 && xgT <= 2.3 && H.o / H.n <= 0.35 && A.o / A.n <= 0.35 && Math.min(o1, o2) > 1.6) leg("Under 2,5", un, 1 / un / (1 / ov + 1 / un), "under");
      // Over 1,5: dove ci aspettiamo gol (Goal o Over 2,5 sostenuti da entrambe), serve soprattutto
      // come pronostico "compatibile" quando la stessa partita torna in un'altra schedina (idea di Toni, 20/11)
      const o15 = dc["Over 1,5"];
      if (o15 && o15 >= 1.08 && xgT >= 2.4 && ((H.o / H.n >= rq && A.o / A.n >= rq) || (H.gg / H.n >= rq && A.gg / A.n >= rq))) leg("Over 1,5", o15, Math.min(0.93, 0.94 / o15), "over 1,5");
      if (segnano && gg && gg <= (relaxed ? 2 : GM === "strict" ? 1.5 : 1.85) && H.n >= gN && A.n >= gN && H.gg / H.n >= rq && A.gg / A.n >= rq) leg("Goal", gg, 1 / gg / (1 / gg + 1 / q[6]), "goal");
      }
    }
  }
  const MAXO = +(process.env.MAXODD || 99);
  return out.filter(c => c.prob >= (relaxed ? 0.45 : 0.55) && (relaxed || c.odd < MAXO)).sort((x, y) => y.prob - x.prob);
}
function addMin(t, m) { const [h, mm] = t.split(":").map(Number); const x = h * 60 + mm + m; return String(Math.floor(x / 60)).padStart(2, "0") + ":" + String(x % 60).padStart(2, "0"); }
// la combinazione con la probabilità di vincita più alta che arriva alla quota minima (al massimo 7 partite)
// pronostici "della stessa famiglia": se una partita torna in un'altra schedina, ci va con un pronostico diverso
// ma coerente con quello già giocato (es. Goal nella prima -> Over 1,5 nella seconda), mai uno che lo contraddice
const FAM = [["Goal", "Over 2,5", "Over 1,5"], ["1", "1X"], ["2", "X2"]];
const compat = (k, ks) => [...ks].every(x => x !== k && FAM.some(f => f.includes(x) && f.includes(k)));
function best(cands, { avoid = new Set(), differ = [], usedSecca = new Set(), minQ = MINQ, maxLegs = 7, prev = {} }) {
  // l'Over 1,5 (quota bassa) entra solo come versione "coerente" di una partita già giocata in un'altra schedina:
  // da solo riempiva la schedina di quote 1,1-1,2 e non si arrivava più a 2,80 (21/11)
  const pool = cands.filter(c => !avoid.has(c.key) && !(c.secca && c.odd > 1.3 && usedSecca.has(c.key)) && (!prev[c.key] || compat(c.k, prev[c.key]))
    && (c.k !== "Over 1,5" || prev[c.key]) && c.odd >= 1.08).slice(0, 40); // 40 e non 24: il 21/11 Lazio-Lecce (1 a 1,47, vinta 3-0) era rimasta fuori
  const need = Math.log(minQ); let bestSet = null, bestP = -Infinity;
  const lo = pool.map(c => Math.log(c.odd)), lp = pool.map(c => Math.log(c.prob));
  const pick = [], keys = new Set();
  (function dfs(i, sq, sp) {
    if (sp <= bestP) return;
    if (sq >= need - 1e-9) {
      const ok = differ.every(D => pick.filter(j => !D.has(pool[j].key + pool[j].k)).length >= 2);
      if (ok) { bestP = sp; bestSet = pick.slice(); }
      return;
    }
    if (pick.length >= maxLegs || i >= pool.length) return;
    for (let j = i; j < pool.length; j++) {
      if (keys.has(pool[j].key)) continue;
      pick.push(j); keys.add(pool[j].key);
      dfs(j + 1, sq + lo[j], sp + lp[j]);
      pick.pop(); keys.delete(pool[j].key);
    }
  })(0, 0, 0);
  return bestSet ? bestSet.map(j => pool[j]) : null;
}
const legOut = c => ({ id: c.id, d: c.d, t: c.t, h: c.h, a: c.a, k: c.k, odd: c.odd, prob: c.prob, model: c.prob, mkt: c.prob, est: false });

// ---------- assenze (Toni, 26/11: Bayern senza Kane infortunato) ----------
// ESPN non pubblica gli infortunati del calcio. Per ogni squadra in campo oggi guardo i suoi migliori marcatori
// (almeno 3 gol nelle ultime 10 partite, tutte le competizioni) e controllo se erano nella rosa convocata
// (titolari + panchina) della sua ULTIMA partita: se uno manca, probabilmente è infortunato o squalificato.
// In quel caso niente giocate sulla vittoria di quella squadra. Richieste solo a ESPN (gratis).
const ASS = {};
async function computeAssenze() {
  const teams = new Set();
  for (const [id, O] of Object.entries(odds)) for (const row of O.rows || []) { const q = row.split("|"); if (q[0] === TODAY) { teams.add(q[1]); teams.add(q[2]); } }
  const sumCache = {}; let chk = 0;
  for (const team of teams) {
    const tn = canon(team), all = [];
    for (const L of Object.values(leagues)) for (const x of L.played || []) { const q = x.split("|"), k = q[0] + "|" + q[1] + "|" + q[2]; if (q[0] < TODAY && (canon(q[1]) === tn || canon(q[2]) === tn)) all.push([q, L.sc?.[k], L.ev?.[k]]); }
    all.sort((x, y) => x[0][0] < y[0][0] ? -1 : 1);
    const g = {}; for (const [q, sc] of all.slice(-10)) if (sc) { const sd = canon(q[1]) === tn ? "h" : "a"; for (const [s2, n] of sc) if (s2 === sd) g[n] = (g[n] || 0) + 1; }
    const tops = Object.entries(g).filter(([, c]) => c >= 3); if (!tops.length) continue;
    const last = [...all].reverse().find(x => x[2]); if (!last || dayDiff(TODAY, last[0][0]) > 21) continue;
    const [lgE, evId] = last[2].split(":");
    const sm = sumCache[last[2]] ||= await fetchJ(`https://site.api.espn.com/apis/site/v2/sports/soccer/${lgE}/summary?event=${evId}`);
    const side = canon(last[0][1]) === tn ? "home" : "away", R = (sm?.rosters || []).find(x => x.homeAway === side);
    if (!R || !(R.roster || []).length) continue;
    const squad = new Set(R.roster.map(p => eNorm(p.athlete?.displayName || ""))); chk++;
    const miss = tops.filter(([n]) => !squad.has(eNorm(n))).map(([n, c]) => `${n} (${c} gol)`);
    if (miss.length) ASS[tn] = miss;
  }
  log(`assenze: ${teams.size} squadre in campo, ${chk} controllate con la rosa dell'ultima partita`);
  log("assenze probabili:", Object.entries(ASS).map(([t, m]) => t + ": " + m.join(", ")).join(" | ") || "nessuna");
}
// ---------- sostituzione di una schedina un'ora prima (Toni, 26/11) ----------
// La Sentinella ha visto nelle formazioni che manca un giocatore importante per una partita di questa schedina
// e nessuna partita della schedina è ancora iniziata: rifaccio la schedina con le partite che iniziano fra
// almeno 30 minuti, senza quella partita, con tutti i controlli (assenze comprese).
if (SOST !== null && sch.byDay[TODAY]?.tickets?.[SOST]) {
  const D = sch.byDay[TODAY], old = D.tickets[SOST];
  await computeAssenze();
  const bad = new Set(), notes = [];
  for (const l of old) if (l.warn && l.sost) { bad.add(l.id + "|" + l.h + "|" + l.a); notes.push(`${l.h}-${l.a}: ${l.warn}`); for (const t of l.sost) ASS[canon(t)] = ASS[canon(t)] || ["formazione"]; }
  const cands = candidates().filter(c => !bad.has(c.key));
  const others = D.tickets.filter((_, j) => j !== SOST).map(t => new Set(t.map(l => l.id + "|" + l.h + "|" + l.a + l.k)));
  const nt = best(cands, { differ: others });
  const cambio = { i: SOST, at: NOWT, tolte: [...bad].map(k => k.split("|").slice(1).join(" – ")), perche: notes.join(" · ") };
  if (nt) { D.tickets[SOST] = nt.map(legOut); cambio.ok = true; } else { cambio.ok = false; D.sconsigliata = [...new Set([...(D.sconsigliata || []), SOST])]; }
  for (const l of old) delete l.sost;
  (D.cambi ||= []).push(cambio); changed.live = true;
  await seal("live", live);
  log(nt ? `schedina ${SOST + 1} rifatta: ${nt.map(c => c.h + "-" + c.a + " " + c.k).join(", ")}` : `schedina ${SOST + 1}: nessuna sostituzione possibile, sconsigliata`);
  // la notifica parte nel riepilogo di 30 minuti prima (tools/quote.mjs)
  (D.coda ||= []).push(nt ? `🔄 Schedina ${SOST + 1} cambiata: ` + nt.map(c => `${c.h}-${c.a} ${c.k} ${c.odd}`).join(" · ") + ` (quota ${nt.reduce((a, c) => a * c.odd, 1).toFixed(2)}) — ${notes.join("; ")}` : `⛔ Schedina ${SOST + 1} da non giocare — ${notes.join("; ")}`);
  await seal("live", live);
  process.exit(0);
}
if (process.env.ASS_ONLY === "true") { await computeAssenze(); if (changed.leagues) await seal("leagues", leagues); process.exit(0); }
if (!sch.byDay[TODAY] || FORCE) {
  if (!BACKTEST) await computeAssenze();
  const cands = candidates(); log("giocate possibili oggi:", cands.length);
  const tickets = [], usedSecca = new Set(), count = {};
  const inAll = () => new Set(Object.keys(count).filter(k => count[k] >= 2));
  const prev = {};
  const add = t => { if (!t) return; tickets.push(t); t.forEach(c => { count[c.key] = (count[c.key] || 0) + 1; (prev[c.key] ??= new Set()).add(c.k); if (c.secca && c.odd > 1.3) usedSecca.add(c.key); }); };
  const legSet = t => new Set(t.map(c => c.key + c.k));
  // la stessa partita può stare in più schedine (scelta di Toni, 6/11), ma ogni schedina ha almeno 2 partite
  // diverse dalle altre e nessuna partita sta in tutte e 3
  const t1 = best(cands, { usedSecca }); add(t1);
  const t2 = t1 && best(cands, { usedSecca, prev, differ: [legSet(t1)] }); add(t2);
  const t3 = t2 && best(cands, { usedSecca, prev, avoid: inAll(), differ: [legSet(t1), legSet(t2)] }); add(t3);
  // niente doppioni
  const sig = t => t.map(c => c.key + c.k).sort().join(";");
  const uniq = tickets.filter((t, i) => tickets.findIndex(x => sig(x) === sig(t)) === i);
  // in ordine di affidabilità: la Schedina 1 è quella con la probabilità più alta che siano giuste tutte (Toni, 21/11)
  const pAll = t => t.reduce((a, c) => a * c.prob, 1); uniq.sort((x, y) => pAll(y) - pAll(x));
  if (uniq.length) { sch.byDay[TODAY] = { stake: STAKE, tickets: uniq.map(t => t.map(legOut)), auto: true }; changed.live = true; }
  else if (cands.length < 2) {
    // nessuna partita abbastanza sicura: lo scrivo, così il sito lo dice e non riprova all'infinito
    sch.byDay[TODAY] = { stake: STAKE, tickets: [], auto: true, none: true }; changed.live = true;
  }
  else if (cands.length >= 2) {
    // giornata scarsa: una sola schedina con la vincita più alta possibile usando le giocate sicure (una per partita)
    const byMatch = {};
    for (const c of cands) if (!byMatch[c.key] || c.odd > byMatch[c.key].odd) byMatch[c.key] = c;
    const legs = Object.values(byMatch).sort((x, y) => y.prob - x.prob).slice(0, 8);
    sch.byDay[TODAY] = { stake: STAKE, tickets: [legs.map(legOut)], auto: true, low: true }; changed.live = true;
    uniq.push(legs);
    log("giornata scarsa: una schedina a quota", legs.reduce((a, c) => a * c.odd, 1).toFixed(2));
  }
  log("schedine di oggi:", uniq.map(t => t.reduce((a, c) => a * c.odd, 1).toFixed(2)).join(" · ") || "nessuna");
  // recupero: solo se ieri sono andate perse tutte le schedine
  const Y = sch.byDay[addDays(TODAY, -1)];
  if (Y?.tickets?.length && !Y.recovery && Y.tickets.every(t => ticketState(t) === "lost")) {
    const need = Math.max(MINQ, (Y.tickets.length * (Y.stake || STAKE) + STAKE) / STAKE);
    const r = best(cands, { usedSecca, minQ: need });
    if (r) { Y.recovery = { lost: Y.tickets.length * (Y.stake || STAKE), stake: STAKE, need, full: need, legs: r.map(legOut) }; changed.live = true; log("recupero quota", r.reduce((a, c) => a * c.odd, 1).toFixed(2)); }
  }
}
sch.updated = NOW.toISOString().slice(0, 16) + "Z";

// partite già usate oggi (schedine, recupero, sistema): negli extra non si ripetono
const usedToday = () => {
  const k = l => l.id + "|" + l.h + "|" + l.a, D = sch.byDay[TODAY], Y = sch.byDay[addDays(TODAY, -1)];
  return new Set([...(D?.tickets || []).flat(), ...(Y?.recovery?.legs || []).filter(l => l.d === TODAY), ...(live.sistemi?.byDay?.[TODAY]?.legs || [])].map(k));
};
// ---------- 4. extra: sistema con 1 errore permesso (da 3 a 6 partite, combinazioni con una in meno) ----------
const sis = live.sistemi || (live.sistemi = { byDay: {} });
if (!sis.byDay[TODAY] || FORCE) {
  // per ogni partita la giocata con la quota più alta tra quelle ammesse (regole più larghe), poi le 6 più probabili
  if (FORCE) delete sis.byDay[TODAY];
  const byM = {}, taken = usedToday();
  // Toni, 5/12: anche il sistema passa da tutto l'algoritmo delle schedine (assenti, forma, media punti, storico
  // grandi contro piccole, gol fatti/subiti). Le regole più larghe servono solo se le partite "piene" sono meno di 4.
  for (const c of candidates(false)) if (!taken.has(c.key) && c.odd >= 1.2 && (!byM[c.key] || c.odd > byM[c.key].odd)) byM[c.key] = c;
  const nAlg = Object.keys(byM).length;
  if (nAlg < 4) for (const c of candidates(true)) if (!taken.has(c.key) && c.odd >= 1.2 && !byM[c.key]) byM[c.key] = { ...c, why: (c.why || "") + " (regole larghe)" };
  const legs = Object.values(byM).sort((x, y) => (y.why?.includes("larghe") ? 0 : 1) - (x.why?.includes("larghe") ? 0 : 1) || y.prob - x.prob).slice(0, 6);
  log("sistema: partite con algoritmo pieno", nAlg);
  if (legs.length >= 3) {
    sis.byDay[TODAY] = { per: Math.round(STAKE / legs.length * 100) / 100, legs: legs.map(legOut) };
    for (const d of Object.keys(sis.byDay)) if (d < addDays(TODAY, -14)) delete sis.byDay[d];
    changed.live = true; log("sistema", legs.length - 1 + "/" + legs.length, "quota piena", legs.reduce((a, c) => a * c.odd, 1).toFixed(2));
  } else log("sistema: partite insufficienti");
}

// minuti giocati da ogni giocatore in una partita (ESPN summary): titolari 90 meno l'uscita, subentrati dal loro ingresso
const SUMC = {};
async function minutiPartita(evKey, side) {
  if (!evKey) return null; const [lgE, evId] = evKey.split(":");
  const sm = SUMC[evKey] ||= await fetchJ(`https://site.api.espn.com/apis/site/v2/sports/soccer/${lgE}/summary?event=${evId}`);
  const R = (sm?.rosters || []).find(x => x.homeAway === side); if (!R || !(R.roster || []).length) return null;
  const subs = {}; // nome -> [entrato, uscito]
  for (const e of sm.keyEvents || []) { if (e.type?.type !== "substitution") continue; const m = /(?:^|\. )([^.]+?) replaces (.+?)\.?$/.exec(e.text || ""); if (!m) continue;
    const min = Math.min(90, Math.round((e.clock?.value || 0) / 60)); subs[eNorm(m[1])] = [min, (subs[eNorm(m[1])] || [])[1]]; subs[eNorm(m[2])] = [(subs[eNorm(m[2])] || [])[0], min]; }
  const out = {};
  for (const p of R.roster) { const n = eNorm(p.athlete?.displayName || ""), sb = subs[n] || [];
    if (p.starter) out[n] = sb[1] != null ? sb[1] : 90; else if (p.subbedIn || sb[0] != null) out[n] = 90 - (sb[0] ?? 75); }
  return out;
}

// ---------- 4b. marcatori del giorno (Toni, 21/11): 1 o 2, solo da seguire ----------
// Squadra nettamente favorita (almeno 62% secondo Planetwin) e giocatore che ha segnato in almeno 3 delle sue
// ultime 5 partite (marcatori da ESPN). In ordine: partite a segno sulle ultime 5 x probabilità di vittoria.
if (!BACKTEST) {
  const mc = live.marcatori || (live.marcatori = { byDay: {} });
  if (!mc.byDay[TODAY]?.length || FORCE || process.env.MC_FORCE === "true") {
    let cand = [];
    for (const [id, L] of Object.entries(leagues)) {
      const O = odds[id]; if (!O) continue;
      for (const row of O.rows || []) {
        const q = row.split("|"); if (q[0] !== TODAY) continue;
        const h = q[1], a = q[2], o1 = +q[3], oX = +q[4], o2 = +q[5]; if (!(o1 > 1 && oX > 1 && o2 > 1)) continue;
        const sm = 1 / o1 + 1 / oX + 1 / o2, p1 = 1 / o1 / sm, p2 = 1 / o2 / sm;
        const side = p1 >= 0.58 ? "h" : p2 >= 0.58 ? "a" : null; if (!side) continue;
        const team = side === "h" ? h : a, pw = side === "h" ? p1 : p2;
        // ultime 5 partite della squadra in TUTTE le competizioni (campionato, coppe, Champions...) con i marcatori noti (24/11)
        const all = [], tn = canon(team);
        for (const L2 of Object.values(leagues)) for (const x of L2.played || []) { const q2 = x.split("|"); if (q2[0] < TODAY && (canon(q2[1]) === tn || canon(q2[2]) === tn) && L2.sc?.[q2[0] + "|" + q2[1] + "|" + q2[2]]) all.push([...q2, L2]); }
        all.sort((x, y) => x[0] < y[0] ? -1 : 1);
        // gol nelle ultime 10 partite della squadra (Toni, 26/11: almeno 7); "a segno nelle ultime 5" solo come informazione
        const g10 = {}; for (const x of all.slice(-10)) { const g = x[x.length - 1].sc[x[0] + "|" + x[1] + "|" + x[2]]; const sd = canon(x[1]) === tn ? "h" : "a"; for (const [ss, n] of g) if (ss === sd) g10[n] = (g10[n] || 0) + 1; }
        const of10 = Math.min(10, all.length);
        const last = all.slice(-5);
        const cnt = {}, tot = {}; let known = 0;
        for (const x of last) {
          const g = x[x.length - 1].sc[x[0] + "|" + x[1] + "|" + x[2]]; if (!g) continue; known++;
          const sd = canon(x[1]) === tn ? "h" : "a", nm = new Set();
          for (const [ss, n] of g) if (ss === sd) { nm.add(n); tot[n] = (tot[n] || 0) + 1; }
          nm.forEach(n => cnt[n] = (cnt[n] || 0) + 1);
        }
        if (known < 4 || of10 < 8) continue;
        const fx = (L.fixtures.find(f => { const z = f.split("|"); return z[2] === h && z[3] === a; }) || "").split("|");
        for (const [n, c] of Object.entries(cnt)) if ((g10[n] || 0) >= 7) cand.push({ id, d: TODAY, t: fx[1] || "", h, a, side, team, player: n, n5: c, of: known, g: tot[n], g10: g10[n], of10, pw: Math.round(pw * 100) / 100, score: c / known * pw });
      }
    }
    // prima quelli a segno in almeno 3 delle ultime 5; se non bastano, anche 2 su 5 (segnati come "meno sicuri")
    // gol rispetto ai minuti giocati (Toni, 26/11): media alta = almeno un gol ogni 130 minuti nelle ultime 10 partite
    for (const c of cand) {
      const tn = canon(c.team), all = [];
      for (const L2 of Object.values(leagues)) for (const x of L2.played || []) { const q2 = x.split("|"), k = q2[0] + "|" + q2[1] + "|" + q2[2]; if (q2[0] < TODAY && (canon(q2[1]) === tn || canon(q2[2]) === tn) && L2.ev?.[k]) all.push([q2, L2.ev[k]]); }
      all.sort((x, y) => x[0][0] < y[0][0] ? -1 : 1);
      let min = 0, nOk = 0;
      for (const [q2, ek] of all.slice(-10)) { const mp = await minutiPartita(ek, canon(q2[1]) === tn ? "home" : "away"); if (!mp) continue; nOk++; min += mp[eNorm(c.player)] || 0; }
      if (nOk >= 6 && min > 0) { c.min = min; c.mpg = Math.round(min / c.g10); }
    }
    cand = cand.filter(c => c.mpg == null || c.mpg <= 130);
    cand.sort((x, y) => (x.mpg ?? 999) - (y.mpg ?? 999) || y.g10 - x.g10 || y.score - x.score);
    const pick = [], seen = new Set();
    for (const c of cand) { if (seen.has(c.id + c.h)) continue; pick.push(c); seen.add(c.id + c.h); if (pick.length === 2) break; }
    // quota del marcatore: Planetwin (e i bookmaker italiani) su OddsPapi non pubblicano il mercato "gol del giocatore";
    // prendo la quota media di quelli che lo pubblicano, come riferimento (1 richiesta per partita, al massimo 2 al giorno)
    const nm = x => eNorm(String(x).includes(",") ? String(x).split(",").reverse().join(" ") : x);
    const sameP = (x, y) => { const A = nm(x), B = nm(y); return A === B || (A.split(" ").pop() === B.split(" ").pop() && A.split(" ").pop().length >= 4); };
    for (const c of pick) {
      const fid = odds[c.id]?.fx?.[c.h + "|" + c.a]; if (!fid || !OP_KEY) continue;
      await new Promise(r => setTimeout(r, 2500));
      const j = await fetchJ(`https://api.oddspapi.io/v4/odds?fixtureId=${encodeURIComponent(fid)}&bookmakers=stake,20bet,tiptorro,cloudbet,tonybet&apiKey=${OP_KEY}`, 1);
      const pr = [];
      for (const v of Object.values(j?.bookmakerOdds || {})) for (const x of Object.values(v.markets?.["10733"]?.outcomes?.["10734"]?.players || {})) if (x.price > 1 && sameP(x.playerName || x.name || "", c.player)) pr.push(x.price);
      if (pr.length) { pr.sort((x, y) => x - y); c.odd = Math.round(pr[Math.floor(pr.length / 2)] * 100) / 100; c.oddSrc = "media altri bookmaker"; }
    }
    // Toni, 20/12: la quota del marcatore deve esserci SEMPRE. Se nessun bookmaker la pubblica (o la partita non è su
    // OddsPapi) la stimo dalla probabilità che segni, con il margine tipico dei bookmaker (circa 8%)
    for (const c of pick) if (!(c.odd > 1)) {
      const p = c.pw > 0 ? c.pw : Math.min(0.85, Math.max(0.3, 1 - Math.exp(-(c.g10 || 7) / (c.of10 || 10))));
      c.odd = Math.max(1.05, Math.round(100 / (p * 1.08)) / 100); c.oddSrc = "stimata";
    }
    mc.byDay[TODAY] = pick; changed.live = true;
    for (const d of Object.keys(mc.byDay)) if (d < addDays(TODAY, -7)) delete mc.byDay[d];
    log("marcatori:", pick.map(c => `${c.player} (${c.team}) ${c.n5}/${c.of}`).join(", ") || "nessuno");
  }
}

// ---------- 5. extra: le partite di coppa nazionale di oggi, solo da seguire ----------
// per ogni coppa una multipla con la squadra di prima divisione contro quella di categoria inferiore:
// vittoria secca se la quota è bassa, altrimenti doppia chance. Non entra nel conto.
{
  const ex = live.extra || (live.extra = { slips: [], res: {} }); ex.slips = ex.slips || [];
  const taken = usedToday();
  for (const [id, [, , cname]] of Object.entries(NAT_CUPS)) {
    const L = leagues[id], O = odds[id]; if (!L || !O) continue;
    const legs = [];
    for (const f of L.fixtures) {
      const [d, t, h, a] = f.split("|"); if (d !== TODAY || !t || t <= addMin(NOWT, 5) || taken.has(id + "|" + h + "|" + a)) continue;
      const row = O.rows.find(r => { const q = r.split("|"); return q[0] === d && q[1] === h && q[2] === a; }); if (!row) continue;
      const [o1, , o2] = row.split("|").slice(3).map(Number), dc = DC[id + "|" + h + "|" + a] || {};
      const topH = !!L.dom?.[h]?.[0]?.endsWith(".1"), topA = !!L.dom?.[a]?.[0]?.endsWith(".1");
      const lowH = !L.dom?.[h] || /\.2$/.test(L.dom[h][0]), lowA = !L.dom?.[a] || /\.2$/.test(L.dom[a][0]);
      const base = { id, d, t, h, a };
      if (topH && lowA) legs.push(o1 <= 1.6 || !dc["1X"] ? { ...base, mkt: "Esito finale", pick: "1", odd: o1, r: "homewin" } : { ...base, mkt: "Doppia chance", pick: "1X", odd: dc["1X"], r: "dc1x" });
      else if (topA && lowH) legs.push(o2 <= 1.6 || !dc["X2"] ? { ...base, mkt: "Esito finale", pick: "2", odd: o2, r: "awaywin" } : { ...base, mkt: "Doppia chance", pick: "X2", odd: dc["X2"], r: "dcx2" });
      // altrimenti la favorita secondo le quote, con la doppia chance
      else if (o1 <= 2.2 && o1 < o2 && dc["1X"]) legs.push({ ...base, mkt: "Doppia chance", pick: "1X", odd: dc["1X"], r: "dc1x" });
      else if (o2 <= 2.2 && o2 < o1 && dc["X2"]) legs.push({ ...base, mkt: "Doppia chance", pick: "X2", odd: dc["X2"], r: "dcx2" });
    }
    const name = `${cname} · ${TODAY.slice(8, 10)}/${TODAY.slice(5, 7)}`;
    if (legs.length < 2 || ex.slips.some(x => x.name === name)) continue;
    ex.slips.push({ name, legs, auto: true }); changed.live = true;
    log("extra coppa", name, legs.length, "partite");
  }
}

if (BACKTEST) {
  const D = sch.byDay[TODAY]; const out = [];
  for (const tk of D?.tickets || []) { const st = ticketState(tk); out.push(st + " " + tk.reduce((a, l) => a * l.odd, 1).toFixed(2) + ": " + tk.map(l => { const r = resultOf(l); return `${l.h}-${l.a} ${l.k} ${l.odd}${r ? ` [${r.hg}-${r.ag} ${hit(l.k, r.hg, r.ag) ? "✓" : "✗"}]` : ""}`; }).join(" | ")); }
  log("BT", TODAY, D?.low ? "(unica)" : "", "\n  " + (out.join("\n  ") || "nessuna schedina"));
  process.exit(0);
}
if (changed.leagues) await seal("leagues", leagues);
if (changed.odds) await seal("odds", odds);
if (changed.live) await seal("live", live);
if (changed.lotto) await seal("lotto", lotto);
log("salvato:", JSON.stringify(changed));
