"use strict";
/*
 * First Touch Awards - main process (direct state.rlcModes integration for EWC + RLCS 1v1 & 2v2).
 */
const fs = require("fs");
const path = require("path");

module.exports = function (hub) {
  hub.log("first-touch-awards v1.0.0 loaded (main): ceremony launched from the end-of-season button");
  const engine = hub.engine;
  const titles = hub.titles;
  const pushInbox = (function () {
    try { return hub.get("league", "pushInbox"); } catch (e) { return null; }
  })();

  const OCT = {
    worlds3: [15, 10, 5],
    worlds2: [10, 7, 4],
    major: [7, 4, 2],
    major2: [5, 3, 1],
    major1: [4, 2, 1],
    ewc: [7, 4, 2],
    fifae: [5, 3, 1],
    worlds1: [5, 3, 1],
    regional3: [3, 1, 0],
    regional2: [2, 1, 0],
    regional1: [1, 0, 0]
  };

  const REG = {
    regional3: [5, 3, 1],
    regional2: [5, 3, 1],
    regional1: [3, 1, 0]
  };
  const RANK_REG = [5, 3, 1];
  const MIN_SHARE = 0.6;

  const CASH = {
    superwheel: 500000,
    squad: 50000,
    rookie: 25000,
    ascent: 25000,
    regional: 25000,
    savior: 50000,
    playmaker: 50000,
    striker: 50000,
    wheel: 150000
  };

  const BADGE_ORDER = ["superwheel", "wheel", "striker", "playmaker", "savior", "regional", "ascent", "rookie", "squad"];

  const TITLE = {
    superwheel: "ft_super_wheel",
    rookie: "ft_rookie",
    ascent: "ft_ascent",
    regional: "ft_regional_mvp",
    savior: "ft_golden_savior",
    playmaker: "ft_golden_playmaker",
    striker: "ft_golden_striker",
    wheel: "ft_wheel_dor"
  };

  const TITLE_BASE_TEXT = {
    ft_super_wheel: "Super Wheel d'Or Winner",
    ft_wheel_dor: "Wheel d'Or Winner",
    ft_regional_mvp: "Regional MVP",
    ft_golden_striker: "Golden Striker",
    ft_golden_playmaker: "Golden Playmaker",
    ft_golden_savior: "Golden Savior",
    ft_ascent: "Golden Ascent",
    ft_rookie: "Rookie of the Year"
  };

  const CAT_LABEL = {
    superwheel: "Super Wheel d'Or",
    squad: "Squad of the Year",
    rookie: "Rookie of the Year",
    ascent: "Golden Ascent",
    regional: "Regional MVP",
    savior: "Golden Savior",
    playmaker: "Golden Playmaker",
    striker: "Golden Striker",
    wheel: "Wheel d'Or"
  };

  const WEIGHT = {
    superwheel: 25,
    wheel: 10,
    striker: 5,
    playmaker: 5,
    savior: 5,
    regional: 4,
    ascent: 3,
    rookie: 3,
    squad: 2
  };

  const FIRST_TITLE_BONUS = 15;
  const FIRST_TITLE_KINDS = ["major_champion", "worlds_champion"];

  const TITLE_IDS = { gold: "RLCS_2026_World_Champion", superWheel: "RLCS_2026_World_Champion" };

  function titleColorId(baseKind) {
    return baseKind === "ft_super_wheel" ? TITLE_IDS.superWheel : TITLE_IDS.gold;
  }

  try {
    if (titles && titles.TIER) {
      Object.assign(titles.TIER, {
        ft_super_wheel: 30,
        ft_wheel_dor: 18,
        ft_regional_mvp: 14,
        ft_golden_striker: 12,
        ft_golden_playmaker: 12,
        ft_golden_savior: 12,
        ft_ascent: 10,
        ft_rookie: 10
      });
      for (const baseKind of Object.keys(TITLE_BASE_TEXT)) {
        for (let n = 2; n <= 15; n++) {
          const multiKind = baseKind + "_x" + n;
          titles.TIER[multiKind] = (titles.TIER[baseKind] || 10) + 20 + n;
        }
      }
    }
    if (titles && titles.KINDS) {
      Object.assign(titles.KINDS, {
        ft_super_wheel:      { id: function () { return titleColorId("ft_super_wheel"); },      text: "Super Wheel d'Or Winner {year}" },
        ft_wheel_dor:        { id: function () { return titleColorId("ft_wheel_dor"); },        text: "Wheel d'Or Winner {year}" },
        ft_regional_mvp:     { id: function () { return titleColorId("ft_regional_mvp"); },     text: "Regional MVP {year}" },
        ft_golden_striker:   { id: function () { return titleColorId("ft_golden_striker"); },   text: "Golden Striker {year}" },
        ft_golden_playmaker: { id: function () { return titleColorId("ft_golden_playmaker"); }, text: "Golden Playmaker {year}" },
        ft_golden_savior:    { id: function () { return titleColorId("ft_golden_savior"); },    text: "Golden Savior {year}" },
        ft_ascent:           { id: function () { return titleColorId("ft_ascent"); },           text: "Golden Ascent {year}" },
        ft_rookie:           { id: function () { return titleColorId("ft_rookie"); },           text: "Rookie of the Year {year}" }
      });
      for (const [baseKind, baseText] of Object.entries(TITLE_BASE_TEXT)) {
        for (let n = 2; n <= 15; n++) {
          const multiKind = baseKind + "_x" + n;
          titles.KINDS[multiKind] = {
            id: function () { return titleColorId(baseKind); },
            text: n + "x " + baseText
          };
        }
      }
    }
  } catch (e) {
    hub.log("first-touch-awards: could not register titles: " + e.message);
  }

  function grantAndAutoEquipTitle(p, baseKind, year, totalWinsCount) {
    if (!p || !baseKind || !year) return;
    if (!Array.isArray(p.titles)) p.titles = [];
    if (!p.titles.some((t) => t && t.k === baseKind && t.y === year)) {
      p.titles.push({ k: baseKind, y: year });
    }
    p.titles = p.titles.filter((t) => t && String(t.k || "").indexOf(baseKind + "_x") !== 0);
    if (totalWinsCount >= 2) {
      const capped = Math.min(totalWinsCount, 15);
      p.titles.push({ k: baseKind + "_x" + capped, y: year });
    }
    autoEquipBestTitle(p);
  }

  let curState = null;

  function autoEquipBestTitle(p) {
    if (!p || !p.isUser || !curState || !curState.locker || !titles || typeof titles.titleKey !== "function") return;
    const tierMap = titles.TIER || {};
    let best = null;
    let bestScore = -1;
    for (const t of p.titles || []) {
      if (!t || String(t.k || "").indexOf("ft_") !== 0) continue;
      const m = /_x(\d+)$/.exec(String(t.k));
      const score = (tierMap[t.k] || 0) + (m ? 100 + Number(m[1]) * 10 : 0);
      if (score > bestScore) { bestScore = score; best = t; }
    }
    if (!best) return;
    const cur = curState.locker.title;
    if (!cur) return;
    const curTitle = (p.titles || []).find((t) => t && titles.titleKey(t) === cur);
    if (!curTitle || String(curTitle.k).indexOf("ft_") === 0 || (tierMap[best.k] || 0) > (tierMap[curTitle.k] || 0)) {
      curState.locker.title = titles.titleKey(best);
    }
  }

  function data(state) {
    const d = hub.data(state);
    if (!d.done) d.done = {};
    if (!d.ceremonies) d.ceremonies = {};
    if (!d.scores) d.scores = {};
    if (!Array.isArray(d.awards)) d.awards = [];
    if (d.pending === undefined) d.pending = null;
    if (!d.superWheelDone) d.superWheelDone = {};
    if (!d.media) d.media = {};
    if (!d.mediaSeq) d.mediaSeq = 0;
    return d;
  }
  const r1 = (n) => Math.round((Number(n) || 0) * 10) / 10;
  const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const add = (map, key, n) => { if (n && key != null) map.set(key, (map.get(key) || 0) + n); };
  const tierOf = (placement) => (placement === 1 ? 0 : placement === 2 ? 1 : placement === 3 || placement === 4 ? 2 : -1);

  function yearOf(state) {
    let y = null;
    try { if (titles && titles.seasonYear) y = titles.seasonYear(state); } catch (e) { y = null; }
    if (!y) y = parseInt(String(state.currentDate || "").slice(0, 4), 10);
    return Number.isFinite(y) ? y : null;
  }

  function detectModeSize(ev) {
    const raw = [ev.teamSize, ev.mode, ev.kind, ev.id, ev.name]
      .filter((v) => v != null)
      .join(" ")
      .toLowerCase();
    if (Number(ev.teamSize) === 1 || /\b(1v1|1s|solo|duel)\b/.test(raw)) return 1;
    if (Number(ev.teamSize) === 2 || /\b(2v2|2s|doubles|duo)\b/.test(raw)) return 2;
    return 3;
  }

  function classify(ev) {
    const size = detectModeSize(ev);
    const kind = String(ev.kind || "").toLowerCase();
    const idName = (String(ev.id || "") + " " + String(ev.name || "")).toLowerCase();

    if (kind === "ewc" || /\bewc\b/.test(idName)) return "ewc";
    if (kind === "fifae" || /\bfifae\b/.test(idName)) return "fifae";
    if (kind === "worlds" || /\bworlds?\b/.test(idName)) return "worlds" + size;
    if (kind === "major" || /\bmajor\b/.test(idName)) return size === 3 ? "major" : "major" + size;
    if (kind === "open" || kind === "regional" || /\b(open|regional)\b/.test(idName)) return "regional" + size;
    return null;
  }

  function extractEntryPlayerIds(entry, state) {
    if (!entry || typeof entry !== "object") return [];
    const out = [];
    const pushId = (v) => {
      if (v == null) return;
      const id = typeof v === "object" ? (v.id != null ? v.id : v.pid) : v;
      if (id != null && !out.includes(id)) out.push(id);
    };
    if (Array.isArray(entry.ids)) entry.ids.forEach(pushId);
    if (Array.isArray(entry.playerIds)) entry.playerIds.forEach(pushId);
    if (Array.isArray(entry.players)) entry.players.forEach(pushId);
    pushId(entry.pid);
    pushId(entry.playerId);
    if (!out.length && entry.id != null && engine.playerById && engine.playerById(state, entry.id)) {
      pushId(entry.id);
    }
    return out;
  }

  function collectRlcModesEvents(state) {
    const m = state && state.rlcModes;
    if (!m || typeof m !== "object") return [];
    const curSeason = Number(state.season);
    const rawList = (Number(m.season) === curSeason && Array.isArray(m.events))
      ? m.events
      : (m.archive && Array.isArray(m.archive[curSeason])) ? m.archive[curSeason] : [];

    const out = [];
    for (const ev of rawList) {
      if (!ev || ev.kind === "ewclcq" || ev.stage === "skipped") continue;
      const isDone = ev.stage === "done" || (ev.results && Object.keys(ev.results).length > 0 && !ev.stage);
      const size = detectModeSize(ev);
      const results = ev.results || {};
      const resultKeys = Object.keys(results);

      if (!resultKeys.length) {
        out.push({
          id: "rlcmodes_" + ev.id,
          kind: ev.kind,
          mode: ev.mode,
          teamSize: size,
          name: ev.name,
          startDate: ev.startDate,
          endDate: ev.endDate,
          stage: ev.stage || "pending",
          standings: []
        });
        continue;
      }

      for (const rk of resultKeys) {
        const res = results[rk];
        const order = res && Array.isArray(res.order) ? res.order : (Array.isArray(res) ? res : []);
        const standings = order.map((entry, idx) => ({
          teamId: entry.teamId != null ? entry.teamId : null,
          playerIds: extractEntryPlayerIds(entry, state),
          placement: Number(entry.placement != null ? entry.placement : (entry.place != null ? entry.place : idx + 1))
        }));
        out.push({
          id: "rlcmodes_" + ev.id + "_" + rk,
          kind: ev.kind,
          mode: ev.mode,
          teamSize: size,
          regionKey: rk,
          name: ev.name + (rk !== "world" ? " (" + rk + ")" : ""),
          startDate: ev.startDate,
          endDate: ev.endDate,
          stage: isDone ? "done" : (ev.stage || "pending"),
          standings
        });
      }
    }
    return out;
  }

  function allSeasonEvents(state) {
    const own = (state.events || []).filter(Boolean);
    const starts = own.map((e) => e.startDate).filter(Boolean).sort();
    const seasonStart = starts[0] || null;
    const seen = new Set();
    const out = [];
    const push = (ev) => {
      if (!ev) return;
      if (ev.season != null && Number(ev.season) !== Number(state.season)) return;
      if (ev.season == null && !String(ev.id || "").startsWith("rlcmodes_") && seasonStart && ev.startDate && ev.startDate < seasonStart) return;
      const key = [ev.id || "", ev.kind || "", ev.mode || "", ev.name || "", ev.startDate || ""].join("|");
      if (seen.has(key)) return;
      seen.add(key);
      out.push(ev);
    };
    own.forEach(push);
    Object.values(state.regionEvents || {}).forEach((list) => (list || []).forEach(push));
    collectRlcModesEvents(state).forEach(push);
    return out;
  }

  function seasonEvents(state) {
    return allSeasonEvents(state).filter((ev) => ev.stage === "done" && Array.isArray(ev.standings) && ev.standings.length);
  }

  function cleanupDummyEvents(state) {
    if (!Array.isArray(state.events)) return;
    for (let i = state.events.length - 1; i >= 0; i--) {
      const e = state.events[i];
      if (e && (e._ftCeremony || String(e.id || "").indexOf("ft_awards_s") === 0)) {
        state.events.splice(i, 1);
      }
    }
  }

  // The ceremony is available exactly when the game itself offers "Start next season": every RLCS event and the
  // FIFAe World Cup (when this season has one) are over. engine.seasonComplete covers both. The 1v1 / 2v2 / EWC
  // events of the shared RLCS addons must be finished too.
  // The ceremony is available exactly when the game itself offers "Start next season" (engine.seasonComplete covers every
  // RLCS event and the FIFAe World Cup of the season). Unfinished 1v1/2v2/EWC events only produce a warning in the log.
  function isSeasonFinishedForCeremony(state) {
    try {
      return !!(engine.seasonComplete && engine.seasonComplete(state));
    } catch (e) {
      return false;
    }
  }

  function openRlcEvents(state) {
    try {
      const mm = state && state.rlcModes;
      if (!mm || !Array.isArray(mm.events) || Number(mm.season) !== Number(state.season)) return [];
      return mm.events.filter((ev) => ev && ev.stage !== "done" && ev.stage !== "skipped").map((ev) => (ev.name || ev.kind) + ":" + ev.stage);
    } catch (e) { return []; }
  }



  // ------------------------------------------------------------------ Y account, tweets and news
  const FT_ID = -7777;
  const FT_NAME = "First Touch Awards";
  const FT_HANDLE = "FirstTouchAwards";
  const FT_BIO = "Official account of the First Touch Awards and the Wheel d'Or. Live from the ceremony. #FirstTouchAwards";

  const TW = {
    player: "{emoji} {award} {year}: {name} ({team}) takes the crown with {value} {unit}! Congratulations! #FirstTouchAwards",
    squad: "{emoji} SQUAD OF THE YEAR {year}: {team} ({players}) are the best team of the season with {value} palmares points! #FirstTouchAwards",
    regional: "{emoji} REGIONAL MVPs {year}: {list} #FirstTouchAwards",
    ascent: "{emoji} GOLDEN ASCENT {year}: {name} ({team}) posts the biggest jump of the season, +{value} points! #FirstTouchAwards",
    wheel: "{emoji} THE WHEEL D'OR {year} GOES TO {name}! {team}, {value} pts: {g} goals, {a} assists, {s} saves and {m} MVPs in {gp} matches. The best player in the world. #FirstTouchAwards #WheelDOr",
    superwheel: "{emoji} THE SUPER WHEEL D'OR! Player of the decade: {name} ({team}), {value} honour points over ten seasons. A legend. #FirstTouchAwards #SuperWheelDOr"
  };
  const REACT = [
    "Honoured to win the {award} {year}. Thank you to my teammates and everyone who believed in me. #FirstTouchAwards",
    "{award} {year}. Hard work pays off. Back to the grind tomorrow. #FirstTouchAwards",
    "I can't believe it. {award} {year}! Thank you all. #FirstTouchAwards"
  ];
  const NEWS = {
    hPlayer: "{name} ({team}) wins the {award} {year}",
    hSquad: "{team} named Squad of the Year {year}",
    hWheel: "{name} wins the Wheel d'Or {year}: the best player in the world",
    hSuper: "{name} wins the Super Wheel d'Or, player of the decade",
    bPlayer: "{name} is the {award} {year} at the First Touch Awards, with {value} {unit} over {gp} matches: {g} goals, {a} assists, {s} saves and {m} MVP awards. Prize money: {cash}.",
    bSquad: "{team} ({players}) top the season's results table and are named Squad of the Year {year} at the First Touch Awards. Prize money: {cash}.",
    bSuper: "{name} ({team}) is named player of the decade at the First Touch Awards {year} with {value} honour points since season {start}. Prize money: {cash}."
  };
  const EMOJI = { squad: "\uD83C\uDFC6", rookie: "\uD83C\uDF1F", ascent: "\uD83D\uDE80", regional: "\uD83C\uDF0D", savior: "\uD83E\uDDE4", playmaker: "\uD83C\uDFAF", striker: "\u26BD", wheel: "\uD83D\uDC51", superwheel: "\uD83D\uDC51" };
  const LIKES = { squad: 9500, rookie: 8200, ascent: 7800, regional: 11000, savior: 8900, playmaker: 9400, striker: 10800, wheel: 24500, superwheel: 48000 };
  const MEDIA_ORDER = ["squad", "rookie", "ascent", "regional", "savior", "playmaker", "striker", "wheel", "superwheel"];

  const fillTpl = (tpl, vars) => String(tpl).replace(/\{(\w+)\}/g, (m, k) => (vars && vars[k] != null ? String(vars[k]) : m));
  const league = (name) => { try { return hub.get("league", name); } catch (e) { return engine[name] || null; } };
  const money = (n) => "$" + Number(n || 0).toLocaleString("en-US");

  function buildMedia(state, year, season, cats, teamById, sw) {
    const d = data(state);
    const items = [];
    const tname = (tid) => (teamById.get(tid) && teamById.get(tid).name) || "";
    const win = (key) => { const c = cats.find((x) => x.key === key); return (c && c.nominees && c.nominees[0]) || null; };
    const reactFor = (cat, pid) => ({ t: REACT[(Number(pid) + season) % REACT.length], v: { award: CAT_LABEL[cat], year }, tr: ["award"], pid });

    for (const cat of MEDIA_ORDER) {
      if (cat === "regional") {
        const c = cats.find((x) => x.key === "regional");
        const lines = ((c && c.regions) || []).filter((rg) => rg.nominees[0]).map((rg) => rg.name + ": " + rg.nominees[0].name + " (" + tname(rg.nominees[0].tid) + ")");
        if (!lines.length) continue;
        const first = c.regions.find((rg) => rg.nominees[0]).nominees[0];
        items.push({ cat, published: false, tweet: { t: TW.regional, v: { emoji: EMOJI.regional, year, list: lines.join(" | ") }, tr: [], pid: first.pid, tid: first.tid, likes: LIKES.regional }, news: null, react: null });
        continue;
      }
      if (cat === "superwheel") {
        if (!sw) continue;
        const v = { emoji: EMOJI.superwheel, year, name: sw.name, team: tname(sw.tid), value: sw.points, cash: money(CASH.superwheel), start: sw.start };
        items.push({
          cat, published: false,
          tweet: { t: TW.superwheel, v, tr: [], pid: sw.pid, tid: sw.tid, likes: LIKES.superwheel },
          news: { headline: true, pid: sw.pid, tid: sw.tid, h: { t: NEWS.hSuper, v, tr: [] }, b: { t: NEWS.bSuper, v, tr: [] } },
          react: reactFor("superwheel", sw.pid)
        });
        continue;
      }
      const w = win(cat);
      if (!w) continue;
      if (cat === "squad") {
        const v = { emoji: EMOJI.squad, year, team: tname(w.tid), players: (w.pids || []).map((x) => x.name).join(", "), value: w.score, cash: money(CASH.squad) };
        items.push({
          cat, published: false,
          tweet: { t: TW.squad, v, tr: [], pid: null, tid: w.tid, likes: LIKES.squad },
          news: { headline: false, pid: null, tid: w.tid, h: { t: NEWS.hSquad, v, tr: [] }, b: { t: NEWS.bSquad, v, tr: [] } },
          react: null
        });
        continue;
      }
      const rated = cat === "savior" || cat === "playmaker" || cat === "striker";
      const v = {
        emoji: EMOJI[cat], year, award: CAT_LABEL[cat], name: w.name, team: tname(w.tid),
        value: rated ? Number(w.rate).toFixed(2) : w.score, unit: rated ? "per match" : "pts",
        g: w.g, a: w.a, s: w.s, m: w.m, gp: w.gp, cash: money(CASH[cat])
      };
      const tpl = cat === "wheel" ? TW.wheel : cat === "ascent" ? TW.ascent : TW.player;
      const newsWorthy = ["wheel", "striker", "playmaker", "savior", "rookie"].indexOf(cat) >= 0;
      items.push({
        cat, published: false,
        tweet: { t: tpl, v, tr: ["award", "unit"], pid: w.pid, tid: w.tid, likes: LIKES[cat] },
        news: newsWorthy ? {
          headline: cat === "wheel", pid: w.pid, tid: w.tid,
          h: { t: cat === "wheel" ? NEWS.hWheel : NEWS.hPlayer, v, tr: ["award"] },
          b: { t: NEWS.bPlayer, v, tr: ["award", "unit"] }
        } : null,
        react: reactFor(cat, w.pid)
      });
    }
    d.media[season] = items;
  }

  function pushNewsFor(state, it) {
    if (!it.news) return;
    const n = it.news;
    const headline = fillTpl(n.h.t, Object.assign({}, n.h.v, { award: n.h.v.award }));
    const body = fillTpl(n.b.t, n.b.v);
    const ftTpl = { h: n.h, b: n.b };
    const pushNews = league("pushNews");
    const pushHeadline = league("pushHeadline");
    try {
      if (n.headline && typeof pushHeadline === "function") {
        pushHeadline(state, { kind: "ft-award", ft: true, ftTpl, playerId: n.pid, teamId: n.tid, days: 6, headline, body });
      }
    } catch (e) { hub.log("first-touch-awards: headline failed: " + e.message); }
    try {
      if (typeof pushNews === "function") {
        pushNews(state, Math.random, { category: "result", ft: true, ftTpl, headline, body, playerId: n.pid, teamId: n.tid, data: { kind: "ft-award", ft: true } });
      }
    } catch (e) { hub.log("first-touch-awards: news failed: " + e.message); }
  }

  function publishMedia(state, season, cat) {
    const d = data(state);
    const list = d.media[season];
    if (!list) return [];
    const out = [];
    list.forEach((it) => {
      if (it.published) return;
      if (cat !== "*" && it.cat !== cat && !(cat === "wheel" && it.cat === "superwheel")) return;
      it.published = true;
      it.pubDate = state.currentDate;
      it.seq = ++d.mediaSeq;
      pushNewsFor(state, it);
      out.push(it);
    });
    return out;
  }

  const clip = (it, season, idx) => ({
    cat: it.cat, season, idx, text: fillTpl(it.tweet.t, it.tweet.v), t: it.tweet.t, v: it.tweet.v, tr: it.tweet.tr, pid: it.tweet.pid, tid: it.tweet.tid, likes: it.tweet.likes,
    react: it.react ? { t: it.react.t, v: it.react.v, tr: it.react.tr, pid: it.react.pid } : null
  });

  function injectSocial(snapshot, state) {
    const social = snapshot && snapshot.social;
    if (!social) return;
    const d = data(state);
    const handleFor = league("handleFor");
    const posts = [];
    let seasons = 0;
    Object.keys(d.media).map(Number).sort((a, b) => b - a).forEach((season) => {
      (d.media[season] || []).forEach((it, idx) => {
        if (!it.published) return;
        seasons++;
        const age = Math.max(0, engine.daysBetween ? engine.daysBetween(it.pubDate, state.currentDate) : 0);
        const grow = 1 + Math.min(age, 10) * 0.18;
        const id = -(season * 100 + idx * 2 + 1);
        const base = it.tweet.likes * grow;
        posts.push({
          seq: it.seq, id, date: it.pubDate, kind: "player", authorId: FT_ID, name: FT_NAME, handle: FT_HANDLE, club: "",
          followers: 425000 + seasons * 9000, verified: true, ft: true,
          text: fillTpl(it.tweet.t, it.tweet.v), ftTpl: { t: it.tweet.t, v: it.tweet.v, tr: it.tweet.tr },
          likes: Math.round(base), reposts: Math.round(base * 0.28), replies: Math.round(base * 0.06), views: Math.round(base * 24)
        });
        if (it.react) {
          const p = engine.playerById(state, it.react.pid);
          if (p) {
            const team = p.teamId >= 0 ? engine.teamById(state, p.teamId) : null;
            const rb = base * 0.55;
            posts.push({
              seq: it.seq - 0.1, id: id - 1, date: it.pubDate, kind: "player", authorId: p.id, name: p.name,
              handle: typeof handleFor === "function" ? handleFor(p.name) : String(p.name).replace(/\W+/g, ""),
              club: team ? team.name : "", followers: p.followers || 0, verified: (p.followers || 0) >= 50000, ft: true, replyTo: id,
              text: fillTpl(it.react.t, it.react.v), ftTpl: { t: it.react.t, v: it.react.v, tr: it.react.tr },
              likes: Math.round(rb), reposts: Math.round(rb * 0.2), replies: Math.round(rb * 0.05), views: Math.round(rb * 20)
            });
          }
        }
      });
    });
    posts.sort((a, b) => b.seq - a.seq);
    ["posts", "wall"].forEach((k) => {
      if (!Array.isArray(social[k])) return;
      social[k] = posts.concat(social[k]).sort((a, b) => {
        const da = String((a && a.date) || "");
        const db = String((b && b.date) || "");
        if (da !== db) return db.localeCompare(da);
        const sa = a && a.seq != null ? Number(a.seq) : -1;
        const sb = b && b.seq != null ? Number(b.seq) : -1;
        if (sa !== sb) return sb - sa;
        return (Number(b && b.id) || 0) - (Number(a && a.id) || 0);
      });
    });
    social.ftAccount = { id: FT_ID, key: "p" + FT_ID, name: FT_NAME, handle: FT_HANDLE, bio: FT_BIO, followers: 425000 + seasons * 9000, posts: posts.filter((x) => x.authorId === FT_ID).length };
  }

  function compute(state) {
    const d = data(state);
    const season = state.season;
    const year = yearOf(state);
    const teams = (state.teams || []).filter((t) => t && t.region);
    const teamById = new Map(teams.map((t) => [t.id, t]));
    const regions = new Map();
    teams.forEach((t) => { if (!regions.has(t.region)) regions.set(t.region, null); });
    (state.regions || []).forEach((r) => { if (r && regions.has(r.id)) regions.set(r.id, r.name || r.id); });
    const regionName = (id) => regions.get(id) || String(id || "").toUpperCase();

    const octTeam = new Map();
    const octPlayer = new Map();
    const regPlayer = new Map();
    const credited = new Set();
    const regTeam = new Map();
    const teamTrophies = new Map();
    const addTrophy = (tid, field) => {
      if (!teamTrophies.has(tid)) teamTrophies.set(tid, { worlds: 0, worlds2: 0, worlds1: 0, major: 0, regional: 0, ewc: 0 });
      teamTrophies.get(tid)[field]++;
    };

    try {
      const seen = {};
      seasonEvents(state).forEach((ev) => {
        const k = classify(ev) || "ignored:" + (ev.kind || "?");
        const withIds = (ev.standings || []).filter((x) => Array.isArray(x.playerIds) && x.playerIds.length).length;
        seen[k] = seen[k] || { events: 0, entries: 0, withPlayers: 0 };
        seen[k].events++; seen[k].entries += (ev.standings || []).length; seen[k].withPlayers += withIds;
      });
      hub.log("first-touch-awards: season " + season + " events used for points: " + JSON.stringify(seen) + (state.rlcModes ? " (state.rlcModes present)" : " (no state.rlcModes)"));
    } catch (e) {}

    for (const ev of seasonEvents(state)) {
      const key = classify(ev);
      if (!key) continue;
      const isDuoOrSolo = key.endsWith("1") || key.endsWith("2");

      for (const st of ev.standings) {
        const idx = tierOf(st.placement);
        if (idx < 0) continue;
        const pts = (OCT[key] || [])[idx] || 0;
        const pids = Array.isArray(st.playerIds) ? st.playerIds : (st.playerId != null ? [st.playerId] : []);

        if (isDuoOrSolo && pids.length) {
          pids.forEach((pid) => {
            add(octPlayer, pid, pts);
            if (idx === 0) credited.add(pid + "|" + key);
            if (REG[key]) add(regPlayer, pid, REG[key][idx] || 0);
          });
        } else {
          if (st.teamId != null) add(octTeam, st.teamId, pts);
          if (pids.length && !isDuoOrSolo && st.teamId == null) {
            pids.forEach((pid) => add(octPlayer, pid, pts));
          }
        }

        if (REG[key] && st.teamId != null && !isDuoOrSolo) {
          add(regTeam, st.teamId, REG[key][idx] || 0);
        }

        if (st.placement === 1) {
          let tid = st.teamId;
          if (tid == null && pids.length) {
            const p0 = engine.playerById(state, pids[0]);
            if (p0 && p0.teamId >= 0) tid = p0.teamId;
          }
          if (tid != null) {
            if (key === "worlds3") addTrophy(tid, "worlds");
            else if (key === "worlds2") addTrophy(tid, "worlds2");
            else if (key === "worlds1") addTrophy(tid, "worlds1");
            else if (key === "major") addTrophy(tid, "major");
            else if (key === "regional3") addTrophy(tid, "regional");
            else if (key === "ewc") addTrophy(tid, "ewc");
          }
        }
      }
    }

    const TITLE_KEY = { rlc1v1_worlds: "worlds1", rlc2v2_worlds: "worlds2", rlc1v1_open: "regional1", rlc2v2_open: "regional2" };
    for (const p of state.players || []) {
      if (!p || !Array.isArray(p.titles)) continue;
      for (const t of p.titles) {
        const key = t && TITLE_KEY[t.k];
        if (!key || t.y !== year || credited.has(p.id + "|" + key)) continue;
        credited.add(p.id + "|" + key);
        add(octPlayer, p.id, OCT[key][0]);
        if (REG[key]) add(regPlayer, p.id, REG[key][0]);
        if (p.teamId >= 0) {
          if (key === "worlds2") addTrophy(p.teamId, "worlds2");
          else if (key === "worlds1") addTrophy(p.teamId, "worlds1");
        }
      }
    }

    for (const rid of regions.keys()) {
      const order = teams
        .filter((t) => t.region === rid)
        .map((t) => ({ id: t.id, pts: engine.rankingPoints(state, t.id) }))
        .filter((x) => x.pts > 0)
        .sort((a, b) => b.pts - a.pts || a.id - b.id);
      order.slice(0, 3).forEach((x, i) => add(regTeam, x.id, RANK_REG[i]));
    }

    const cupPts = new Map();
    try {
      const cup = engine.currentCup ? engine.currentCup(state) : null;
      if (cup && cup.stage === "done") {
        for (const pl of cup.placings || []) {
          const idx = tierOf(pl.place);
          if (idx < 0) continue;
          for (const pid of (cup.squads && cup.squads[pl.teamId]) || []) add(cupPts, pid, OCT.fifae[idx]);
        }
      }
    } catch (e) {}

    const pool = (state.players || []).filter(
      (p) => p && !p.retired && p.teamId >= 0 && teamById.has(p.teamId) && p.season && p.season.games > 0
    );
    const regionMax = new Map();
    const regionTotalGames = new Map();
    let globalMax = 0;

    pool.forEach((p) => {
      const rid = teamById.get(p.teamId).region;
      const gp = p.season.games;
      globalMax = Math.max(globalMax, gp);
      regionMax.set(rid, Math.max(regionMax.get(rid) || 0, gp));
      regionTotalGames.set(rid, (regionTotalGames.get(rid) || 0) + gp);
    });

    const rows = pool.map((p) => {
      const s = p.season;
      const gp = s.games;
      const rid = teamById.get(p.teamId).region;
      const stat = (s.goals / gp) * 15 + (s.assists / gp) * 10 + (s.saves / gp) * 5 + (s.mvps / gp) * 50;
      return {
        p, rid, gp, stat,
        gpm: s.goals / gp, apm: s.assists / gp, spm: s.saves / gp,
        eligibleGlobal: gp >= MIN_SHARE * (globalMax || gp),
        eligibleRegional: gp >= MIN_SHARE * (regionMax.get(rid) || gp),
        octane: stat + (octTeam.get(p.teamId) || 0) + (octPlayer.get(p.id) || 0) + (cupPts.get(p.id) || 0),
        regional: stat + (regTeam.get(p.teamId) || 0) + (regPlayer.get(p.id) || 0)
      };
    });

    const okWorld = rows.filter((r) => r.eligibleGlobal);
    const okReg = rows.filter((r) => r.eligibleRegional);

    const nominee = (r, score, extra) => Object.assign(
      { pid: r.p.id, name: r.p.name, tid: r.p.teamId, score: r1(score), gp: r.gp, g: r.p.season.goals, a: r.p.season.assists, s: r.p.season.saves, m: r.p.season.mvps },
      extra || {}
    );
    const top = (list, keyFn, n) => list.slice().sort((a, b) => keyFn(b) - keyFn(a) || a.p.id - b.p.id).slice(0, n || 3);

    const cats = [];

    {
      const squads = teams.map((t) => {
        const mine = rows.filter((r) => r.p.teamId === t.id);
        return { t, mine, pts: octTeam.get(t.id) || 0, stat: mine.reduce((n, r) => n + r.stat, 0) };
      }).filter((x) => x.mine.length);
      const best = squads.sort((a, b) => b.pts - a.pts || b.stat - a.stat || a.t.id - b.t.id).slice(0, 3);
      cats.push({
        key: "squad", kind: "team",
        nominees: best.map((x) => ({
          tid: x.t.id,
          score: r1(x.pts),
          stat: r1(x.stat),
          trophies: teamTrophies.get(x.t.id) || { worlds: 0, worlds2: 0, worlds1: 0, major: 0, regional: 0, ewc: 0 },
          pids: x.mine.map((r) => ({ pid: r.p.id, name: r.p.name }))
        }))
      });
    }

    {
      const earlier = new Set();
      Object.keys(d.scores).forEach((s) => { if (Number(s) < season) Object.keys(d.scores[s]).forEach((pid) => earlier.add(String(pid))); });
      const rookies = season >= 2
        ? rows.filter((r) => !(r.p.career && r.p.career.games > 0) && !earlier.has(String(r.p.id)))
        : [];
      cats.push({
        key: "rookie",
        kind: "player",
        needsHistory: season < 2,
        nominees: top(rookies, (r) => r.octane).map((r) => nominee(r, r.octane))
      });
    }

    {
      const prev = d.scores[season - 1] || null;
      const rising = prev ? okWorld.filter((r) => prev[r.p.id] != null).map((r) => {
        const had = (r.p.titles || []).filter((t) => FIRST_TITLE_KINDS.indexOf(t.k) >= 0);
        const firstTitle = had.some((t) => t.y === year) && !had.some((t) => t.y < year);
        const delta = r.octane - prev[r.p.id] + (firstTitle ? FIRST_TITLE_BONUS : 0);
        return { r, delta, firstTitle };
      }) : [];
      const best = rising.sort((a, b) => b.delta - a.delta || a.r.p.id - b.r.p.id).slice(0, 3);
      cats.push({
        key: "ascent", kind: "player", needsHistory: !prev,
        nominees: best.map((x) => nominee(x.r, x.delta, { from: r1(prev[x.r.p.id]), to: r1(x.r.octane), firstTitle: x.firstTitle }))
      });
    }

    {
      const list = [];
      for (const rid of regions.keys()) {
        const inRegion = okReg.filter((r) => r.rid === rid);
        if (!inRegion.length) continue;
        list.push({
          id: rid,
          name: regionName(rid),
          totalGames: regionTotalGames.get(rid) || 0,
          nominees: top(inRegion, (r) => r.regional).map((r) => nominee(r, r.regional))
        });
      }
      list.sort((a, b) => b.totalGames - a.totalGames || String(a.name).localeCompare(String(b.name)));
      cats.push({ key: "regional", kind: "region", regions: list });
    }

    cats.push({ key: "savior", kind: "player", rate: "spm", nominees: top(okWorld, (r) => r.spm).map((r) => nominee(r, r.stat, { rate: r2(r.spm) })) });
    cats.push({ key: "playmaker", kind: "player", rate: "apm", nominees: top(okWorld, (r) => r.apm).map((r) => nominee(r, r.stat, { rate: r2(r.apm) })) });
    cats.push({ key: "striker", kind: "player", rate: "gpm", nominees: top(okWorld, (r) => r.gpm).map((r) => nominee(r, r.stat, { rate: r2(r.gpm) })) });

    const worldTop = top(okWorld, (r) => r.octane);
    cats.push({ key: "wheel", kind: "player", nominees: worldTop.map((r) => nominee(r, r.octane)) });

    const winners = [];
    const win = (cat, pid, tid, regionId, name) => winners.push({ cat, pid, tid, region: regionId || null, name: name || null });
    for (const c of cats) {
      if (c.key === "squad") {
        const w = c.nominees[0];
        if (w) {
          const team = teamById.get(w.tid);
          (team ? team.playerIds || [] : []).forEach((pid) => {
            const p = engine.playerById(state, pid);
            if (p && !p.retired) win("squad", pid, w.tid, null, p.name);
          });
        }
      } else if (c.key === "regional") {
        c.regions.forEach((rg) => { if (rg.nominees[0]) win("regional", rg.nominees[0].pid, rg.nominees[0].tid, rg.id, rg.nominees[0].name); });
      } else if (c.nominees[0]) {
        win(c.key, c.nominees[0].pid, c.nominees[0].tid, null, c.nominees[0].name);
      }
    }

    const mine = [];
    let squadPaidOnce = false;

    for (const w of winners) {
      const p = engine.playerById(state, w.pid);
      if (!p) continue;

      d.awards.push({ season, year, cat: w.cat, pid: w.pid, tid: w.tid, region: w.region, name: w.name });

      const kind = TITLE[w.cat];
      if (kind && year) {
        const totalCatWins = d.awards.filter((a) => String(a.pid) === String(w.pid) && a.cat === w.cat).length;
        grantAndAutoEquipTitle(p, kind, year, totalCatWins);
      }

      let amount = CASH[w.cat] || 0;
      if (w.cat === "squad") {
        if (squadPaidOnce) amount = 0;
        else squadPaidOnce = true;
      }

      w.amount = amount;
      w.credited = amount > 0 ? pay(state, p, amount, "First Touch Awards " + (year || season)) : false;
      if (w.credited) mine.push(w);
    }

    let superWheelWinner = null;
    if (season > 0 && season % 10 === 0 && !d.superWheelDone[season]) {
      const decadeStart = season - 9;
      const decadeBoard = {};
      d.awards.forEach((a) => {
        if (a.season < decadeStart || a.season > season) return;
        if (!WEIGHT[a.cat] || a.cat === "superwheel") return;
        const row = decadeBoard[a.pid] || (decadeBoard[a.pid] = { pid: a.pid, name: a.name, tid: a.tid, points: 0 });
        row.name = a.name || row.name;
        row.tid = a.tid != null ? a.tid : row.tid;
        row.points += WEIGHT[a.cat] || 0;
      });
      const rankedDecade = Object.values(decadeBoard).sort((a, b) => b.points - a.points || a.pid - b.pid);
      if (rankedDecade.length) {
        const sw = rankedDecade[0];
        const swPlayer = engine.playerById(state, sw.pid);
        if (swPlayer) {
          d.superWheelDone[season] = true;
          d.awards.push({ season, year, cat: "superwheel", pid: sw.pid, tid: swPlayer.teamId, region: null, name: swPlayer.name });
          const totalSwWins = d.awards.filter((a) => String(a.pid) === String(sw.pid) && a.cat === "superwheel").length;
          grantAndAutoEquipTitle(swPlayer, TITLE.superwheel, year, totalSwWins);
          const swCredited = pay(state, swPlayer, CASH.superwheel, "Super Wheel d'Or " + (year || season));
          superWheelWinner = { pid: sw.pid, name: swPlayer.name, tid: swPlayer.teamId, points: sw.points, credited: swCredited, start: decadeStart };
          if (swCredited) {
            mine.push({ cat: "superwheel", pid: sw.pid, tid: swPlayer.teamId, name: swPlayer.name, amount: CASH.superwheel, credited: true });
          }
        }
      }
    }

    const scores = {};
    rows.forEach((r) => { scores[r.p.id] = r1(r.octane); });
    d.scores[season] = scores;
    Object.keys(d.scores).map(Number).sort((a, b) => a - b).slice(0, -6).forEach((s) => delete d.scores[s]);
    d.ceremonies[season] = {
      season, year, date: state.currentDate, cats,
      superWheel: superWheelWinner,
      winners: winners.map((w) => ({ cat: w.cat, pid: w.pid, tid: w.tid, region: w.region, amount: w.amount, credited: w.credited })),
      teamNames: nameMap(state, cats)
    };
    d.done[season] = true;
    d.pending = season;

    buildMedia(state, year, season, cats, teamById, superWheelWinner);

    if (mine.length && pushInbox) {
      try {
        const isFr = String(state.lang || "").toLowerCase().startsWith("fr");
        const isPlayer = !!(engine.isPlayerCareer && engine.isPlayerCareer(state));
        const totalCash = mine.reduce((sum, w) => sum + (w.amount || 0), 0);
        const catFr = {
          superwheel: "Super Wheel d'Or (Joueur de la decennie)",
          squad: "Equipe de l'annee",
          rookie: "Rookie de l'annee",
          ascent: "Golden Ascent",
          regional: "MVP Regional",
          savior: "Golden Savior",
          playmaker: "Golden Playmaker",
          striker: "Golden Striker",
          wheel: "Wheel d'Or"
        };
        const details = mine.map((w) => {
          const label = isFr ? (catFr[w.cat] || CAT_LABEL[w.cat] || w.cat) : (CAT_LABEL[w.cat] || w.cat);
          const who = w.cat === "squad" ? ((teamById.get(w.tid) && teamById.get(w.tid).name) || w.name) : w.name;
          return "- " + who + " : " + label + " (+$" + w.amount.toLocaleString("en-US") + ")";
        }).join("\n");

        const title = isFr
          ? "First Touch Awards " + (year || season) + " : Vos distinctions"
          : "First Touch Awards " + (year || season) + (isPlayer ? ": Personal Honours" : ": Club Honours");

        const body = isFr
          ? "La ceremonie officielle des First Touch Awards " + (year || season) + " vient de rendre son verdict.\n\n" +
            (isPlayer ? "Vous vous etes illustre(e) avec " : "Votre organisation s'est illustree avec ") + mine.length + " recompense(s) :\n\n" +
            details + "\n\n" +
            (isPlayer
              ? "Dotation totale creditee sur votre compte : +$" + totalCash.toLocaleString("en-US") + "."
              : "Dotation totale creditee au budget : +$" + totalCash.toLocaleString("en-US") + ".")
          : "The official First Touch Awards " + (year || season) + " ceremony has concluded.\n\n" +
            (isPlayer ? "You stood out with " : "Your organization stood out with ") + mine.length + " honour(s):\n\n" +
            details + "\n\n" +
            (isPlayer
              ? "Total prize money credited to your wallet: +$" + totalCash.toLocaleString("en-US") + "."
              : "Total prize money credited to club budget: +$" + totalCash.toLocaleString("en-US") + ".");

        pushInbox(state, { type: "news", title, body });
      } catch (e) {}
    }
  }
    

  function nameMap(state, cats) {
    const map = {};
    const see = (tid) => {
      if (tid == null || map[tid]) return;
      const t = engine.teamById(state, tid);
      if (t) map[tid] = { name: t.name, abbrev: t.abbrev || "" };
    };
    cats.forEach((c) => {
      (c.nominees || []).forEach((n) => see(n.tid));
      (c.regions || []).forEach((rg) => rg.nominees.forEach((n) => see(n.tid)));
    });
    return map;
  }

  function pay(state, p, amount, label) {
    if (!amount) return false;
    if (engine.isPlayerCareer(state)) {
      if (!p.isUser) return false;
      if (!state.wallet) state.wallet = { balance: 0 };
      state.wallet.balance = (state.wallet.balance || 0) + amount;
      return true;
    }
    if (p.teamId !== state.userTeamId) return false;
    const team = engine.teamById(state, p.teamId);
    if (!team) return false;
    team.budget = (team.budget || 0) + amount;
    engine.pushLedger(state, "prize", amount, label);
    return true;
  }

  function ensure(state, forceNow) {
    curState = state;
    try {
      cleanupDummyEvents(state);
      const d = data(state);
      const season = state.season;
      if (d.done[season]) return;
      if (!forceNow) return;
      if (!Array.isArray(state.players) || !Array.isArray(state.teams)) return;
      compute(state);
    } catch (e) {
      hub.log("first-touch-awards: ceremony failed: " + (e && e.stack ? e.stack : e));
    }
  }

  function refreshAutoEquipAll(state) {
    curState = state;
    try {
      const d = data(state);
      if (!d.awards.length || !Array.isArray(state.players)) return;
      const seenPids = new Set(d.awards.map((a) => String(a.pid)));
      for (const p of state.players) {
        if (p && seenPids.has(String(p.id))) autoEquipBestTitle(p);
      }
    } catch (e) {}
  }

  function view(state) {
    const d = data(state);
    const curSeason = Number(state.season) || 1;
    const seasonOver = isSeasonFinishedForCeremony(state);
    if (seasonOver && d.diagLogged !== curSeason) {
      d.diagLogged = curSeason;
      hub.log("first-touch-awards: season " + curSeason + " is over. done=" + !!d.done[curSeason] + " hasCeremony=" + !!d.ceremonies[curSeason] + " openRlcEvents=" + JSON.stringify(openRlcEvents(state)));
    }
    const decadeIndex = Math.floor((curSeason - 1) / 10);
    const decadeStart = decadeIndex * 10 + 1;
    const decadeEnd = decadeStart + 9;

    const byPlayer = {};
    const board = {};
    const decadeBoard = {};

    d.awards.forEach((a) => {
      if (!WEIGHT[a.cat]) return;
      (byPlayer[a.pid] = byPlayer[a.pid] || []).push({ c: a.cat, y: a.year || a.season });

      const row = board[a.pid] || (board[a.pid] = { pid: a.pid, name: a.name, tid: a.tid, points: 0, trophies: {} });
      row.name = a.name || row.name;
      row.tid = a.tid != null ? a.tid : row.tid;
      row.points += WEIGHT[a.cat] || 1;
      row.trophies[a.cat] = (row.trophies[a.cat] || 0) + 1;

      if (a.season >= decadeStart && a.season <= decadeEnd && a.cat !== "superwheel") {
        const dRow = decadeBoard[a.pid] || (decadeBoard[a.pid] = { pid: a.pid, name: a.name, tid: a.tid, points: 0, trophies: {} });
        dRow.name = a.name || dRow.name;
        dRow.tid = a.tid != null ? a.tid : dRow.tid;
        dRow.points += WEIGHT[a.cat] || 0;
        dRow.trophies[a.cat] = (dRow.trophies[a.cat] || 0) + 1;
      }
    });

    const allTime = Object.values(board).sort((a, b) => b.points - a.points || a.pid - b.pid);
    const roadToSuperWheel = Object.values(decadeBoard).sort((a, b) => b.points - a.points || a.pid - b.pid);

    return {
      pending: d.pending,
      seasons: Object.keys(d.ceremonies).map(Number).sort((a, b) => a - b),
      ceremonies: d.ceremonies,
      canLaunch: seasonOver && !(d.done[curSeason] && d.ceremonies[curSeason]),
      diag: { season: curSeason, seasonOver, done: !!d.done[curSeason], hasCeremony: !!d.ceremonies[curSeason], openRlc: openRlcEvents(state) },
      decadeRange: { start: decadeStart, end: decadeEnd, current: curSeason },
      roadToSuperWheel,
      byPlayer,
      allTime,
      badgeOrder: BADGE_ORDER,
      cash: CASH,
      titleKinds: TITLE
    };
  }

  const advance = engine.advance;
  engine.advance = function (state) {
    cleanupDummyEvents(state);
    const result = advance.apply(this, arguments);
    refreshAutoEquipAll(state);
    return result;
  };

  const startNextSeason = engine.startNextSeason;
  engine.startNextSeason = function (state) {
    ensure(state, true);
    try { publishMedia(state, state.season, "*"); } catch (e) { hub.log("first-touch-awards: publish failed: " + e.message); }
    const res = startNextSeason.apply(this, arguments);
    refreshAutoEquipAll(state);
    return res;
  };

  hub.onSnapshot(function (snapshot, state) {
    cleanupDummyEvents(state);
    refreshAutoEquipAll(state);
    snapshot.ftAwards = view(state);
    try { injectSocial(snapshot, state); } catch (e) { hub.log("first-touch-awards: social feed failed: " + e.message); }
  });

  hub.action("advanceToCeremony", function (payload, state) {
    const d = data(state);
    if (d.done[state.season] && !d.ceremonies[state.season]) delete d.done[state.season]; // flagged but never built: redo it
    if (!d.done[state.season] && !isSeasonFinishedForCeremony(state)) {
      throw new Error("The season is not over yet.");
    }
    ensure(state, true);
    refreshAutoEquipAll(state);
    return { ok: true, done: true };
  });

  hub.action("reveal", function (payload, state) {
    const season = Number(payload && payload.season);
    const out = publishMedia(state, season, String((payload && payload.cat) || ""));
    const list = data(state).media[season] || [];
    return { done: true, tweets: out.map((it) => clip(it, season, list.indexOf(it))) };
  });

  hub.action("seen", function (payload, state) {
    const d = data(state);
    const season = payload && Number(payload.season);
    if (season) publishMedia(state, season, "*");
    if (!payload || d.pending === payload.season) d.pending = null;
    return { done: true };
  });

  hub.action("replay", function (payload, state) {
    const d = data(state);
    const season = payload && Number(payload.season);
    if (d.ceremonies[season]) d.pending = season;
    return { done: true };
  });

  hub.action("css", function () {
    let css = "";
    try { css = fs.readFileSync(path.join(hub.dir, "awards.css"), "utf8"); } catch (e) { hub.log("first-touch-awards: awards.css missing: " + e.message); }
    return { save: false, css };
  });
};