(function () {
  "use strict";
  var ID = "first-touch-awards";
  var TAB = "ftawards";

  var BADGE_ORDER = ["superwheel", "wheel", "striker", "playmaker", "savior", "regional", "ascent", "rookie", "squad"];

  var CAT = {
    superwheel:{ name: "Super Wheel d'Or",           blurb: "Player of the Decade ($2,000,000)",            title: "Super Wheel d'Or Winner {year}", code: "SUPER WHEEL" },
    squad:     { name: "Squad of the Year",          blurb: "Best team of the season on the results table", title: null,                             code: "SQ" },
    rookie:    { name: "Rookie of the Year",         blurb: "Best first-season player",                     title: "Rookie of the Year {year}",      code: "RK" },
    ascent:    { name: "Golden Ascent",              blurb: "Most improved player, first RLCS season excluded", title: "Golden Ascent {year}",       code: "AS" },
    regional:  { name: "Regional MVPs",              blurb: "Best player of each region",                   title: "Regional MVP {year}",            code: "MVP" },
    savior:    { name: "Golden Savior",              blurb: "Most saves per match",                           title: "Golden Savior {year}",           code: "SV" },
    playmaker: { name: "Golden Playmaker",           blurb: "Most assists per match",                         title: "Golden Playmaker {year}",        code: "PM" },
    striker:   { name: "Golden Striker",             blurb: "Most goals per match",                           title: "Golden Striker {year}",          code: "ST" },
    wheel:     { name: "Wheel d'Or",                 blurb: "The world most valuable player",               title: "Wheel d'Or Winner {year}",       code: "Wheel" }
  };

  var BOARD_FILTERS = [
    { key: "superwheel_road", label: "Road to the Super Wheel d'Or" },
    { key: "overall",         label: "Overall" },
    { key: "superwheel",      label: "Super Wheel" },
    { key: "wheel",           label: "Wheel" },
    { key: "striker",         label: "ST" },
    { key: "playmaker",       label: "PM" },
    { key: "savior",          label: "SV" },
    { key: "regional",        label: "MVP" },
    { key: "ascent",          label: "AS" },
    { key: "rookie",          label: "RK" },
    { key: "squad",           label: "SQ" }
  ];

  var ui = {
    open: false,
    season: null,
    phase: "intro",   // intro | splash | cat | finale | recap
    i: 0,             // category index
    shown: 0,         // nominees revealed in this category
    all: false,
    busy: false,      // a reveal is in suspense: ignore clicks
    auto: false,      // auto-play
    finale: null,     // "wheel" | "super" while a finale scene is on
    suspense: -1,     // rank currently in suspense (-1 = none)
    timers: [],
    dismissed: null,
    tabSeason: null,
    boardFilter: "superwheel_road",
    css: 0
  };

  /* -------------------- FX bridge (fx.js does the heavy lifting) -------------------- */
  var NOFX = { dust: function () {}, sound: function () {}, ambient: function () {}, confetti: function () {}, fireworks: function () {}, stop: function () {}, countUp: function (el, to, ms, fmt) { if (el) el.textContent = (fmt || String)(to); }, muted: false, reduced: false, setMuted: function () {} };
  function FX() { return window.FTFX || NOFX; }
  function playSound(kind, arg) { try { FX().sound(kind, arg); } catch (e) {} }
  function later(fn, ms) {
    var id = setTimeout(function () { try { fn(); } catch (e) {} }, ms);
    ui.timers.push(id);
    return id;
  }
  function clearTimers() { ui.timers.forEach(clearTimeout); ui.timers = []; }
  function rootEl() { return document.getElementById("ft-overlay"); }

  function F() { return (typeof S !== "undefined" && S && S.ftAwards) || null; }
  function on() {
    try { if (typeof window.__hubPlusOn === "function") return !!window.__hubPlusOn(ID) && !!F(); } catch (e) {}
    return !!F();
  }
  function T(k, v) { return tl(k, v); }
  function money(n) { return (typeof fmtMoney === "function" ? fmtMoney(n) : "$" + Number(n).toLocaleString("en-US")); }
  function place(rank) { return T(["1st", "2nd", "3rd"][rank] || "3rd"); }

  function sortBadgeKeys(keys) {
    return keys.slice().sort(function (a, b) {
      var ia = BADGE_ORDER.indexOf(a);
      var ib = BADGE_ORDER.indexOf(b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });
  }

  function canLaunchCeremony() {
    var f = F();
    var curSeason = typeof S !== "undefined" && S ? S.season : null;
    if (!f || curSeason == null || (f.ceremonies && f.ceremonies[curSeason])) return false;
    return !!f.canLaunch;
  }

  function ceremony(season) {
    var f = F();
    if (!f) return null;
    var cer = f.ceremonies[season != null ? season : ui.season];
    if (!cer) return null;
    return Object.assign({}, cer, {
      cats: (cer.cats || []).filter(function (c) { return c && CAT[c.key]; })
    });
  }

  function teamBits(cer, tid) {
    var t = null;
    try { t = teamById(tid); } catch (e) { t = null; }
    var fb = (cer && cer.teamNames && cer.teamNames[tid]) || null;
    var name = (t && t.name) || (fb && fb.name) || "";
    var crestHtml = "";
    try { if (t) crestHtml = crest(t, "small"); } catch (e) { crestHtml = ""; }
    return { name: name, crest: crestHtml };
  }

  function face(name, pid, size) {
    try { return faceHtml(name, pid, size || "big"); } catch (e) {
      return '<div class="chat-face ' + (size || "big") + '">' + esc(String(name || "?").slice(0, 2).toUpperCase()) + "</div>";
    }
  }

  function ensureCss() {
    if (ui.css) return;
    ui.css = 1;
    hubPlus.call(ID, "css", {}).then(function (res) {
      var css = res && res.ok && ((res.result && res.result.css) || res.css);
      if (!css) { ui.css = 0; return; }
      var el = document.createElement("style");
      el.id = "ft-css";
      el.textContent = css;
      document.head.appendChild(el);
      ui.css = 2;
    }).catch(function () { ui.css = 0; });
  }

  function statsLine(c, n) {
    var parts = [];
    if (c.rate != null && n.rate != null) {
      parts.push(c.key === "savior" ? T("{s} saves", { s: n.s }) : c.key === "playmaker" ? T("{a} assists", { a: n.a }) : T("{g} goals", { g: n.g }));
    } else {
      parts.push(T("{g} goals", { g: n.g }), T("{a} assists", { a: n.a }), T("{s} saves", { s: n.s }), T("{m} MVPs", { m: n.m }));
    }
    parts.push(T("{n} matches", { n: n.gp }));
    return parts.map(function (p) { return "<span>" + esc(p) + "</span>"; }).join("");
  }

  function playerCard(cer, c, n, rank, total, visible, mine, justRevealed) {
    if (!visible) {
      return '<div class="ft-card ft-hidden r' + rank + '"><div class="ft-place">' + esc(place(rank)) + '</div><div class="ft-mystery">?</div></div>';
    }
    var tb = teamBits(cer, n.tid);
    var score;
    var extra = "";
    if (c.rate != null && n.rate != null) {
      score = esc(T("{value} per match", { value: Number(n.rate).toFixed(2) }));
    } else if (c.key === "ascent" && n.from != null) {
      score = "+" + esc(n.score) + " pts";
      extra = '<div class="ft-delta">' + esc(n.from + " -> " + n.to) + (n.firstTitle ? " - " + esc(T("First title bonus")) : "") + "</div>";
    } else {
      score = esc(T("{score} pts", { score: n.score }));
    }
    return '<div class="ft-card r' + rank + (rank === 0 ? " ft-first" : "") + (mine ? " ft-mine" : "") + (justRevealed ? " ft-just-revealed" : "") + '">' +
      '<div class="ft-place">' + esc(place(rank)) + "</div>" +
      '<div class="ft-face">' + face(n.name, n.pid, "big") + "</div>" +
      '<div class="ft-name">' + esc(n.name) + "</div>" +
      '<div class="ft-team">' + tb.crest + "<span>" + esc(tb.name) + "</span></div>" +
      '<div class="ft-stats">' + statsLine(c, n) + "</div>" +
      '<div class="ft-score">' + score + "</div>" + extra +
      (mine ? '<div class="ft-flag">' + esc(T("Awarded to your side")) + "</div>" : "") +
      "</div>";
  }

  function squadTrophiesHtml(tr) {
    if (!tr) return "";
    var lines = [];
    if (tr.worlds > 0) lines.push((tr.worlds > 1 ? tr.worlds + "x " : "") + T("World Champion"));
    if (tr.worlds2 > 0) lines.push((tr.worlds2 > 1 ? tr.worlds2 + "x " : "") + T("2v2 World Champion"));
    if (tr.worlds1 > 0) lines.push((tr.worlds1 > 1 ? tr.worlds1 + "x " : "") + T("1v1 World Champion"));
    if (tr.major > 0) lines.push((tr.major > 1 ? tr.major + "x " : "") + T("Major Champion"));
    if (tr.ewc > 0) lines.push((tr.ewc > 1 ? tr.ewc + "x " : "") + T("EWC Champion"));
    if (tr.regional > 0) lines.push((tr.regional > 1 ? tr.regional + "x " : "") + T("Regional Champion"));
    if (!lines.length) return "";
    return '<div class="ft-squad-trophies">' + lines.map(function (l) { return "<div>" + esc(l) + "</div>"; }).join("") + "</div>";
  }

  function squadCard(cer, n, rank, total, visible, mine, justRevealed) {
    if (!visible) {
      return '<div class="ft-card ft-hidden r' + rank + '"><div class="ft-place">' + esc(place(rank)) + '</div><div class="ft-mystery">?</div></div>';
    }
    var tb = teamBits(cer, n.tid);
    var faces = n.pids.slice(0, 3).map(function (p) { return '<div class="ft-face sm">' + face(p.name, p.pid, "tiny") + "</div>"; }).join("");
    var names = n.pids.slice(0, 3).map(function (p) { return esc(p.name); }).join(" - ");
    return '<div class="ft-card ft-squad r' + rank + (rank === 0 ? " ft-first" : "") + (mine ? " ft-mine" : "") + (justRevealed ? " ft-just-revealed" : "") + '">' +
      '<div class="ft-place">' + esc(place(rank)) + "</div>" +
      '<div class="ft-faces">' + faces + "</div>" +
      '<div class="ft-name">' + esc(tb.name) + "</div>" +
      '<div class="ft-team">' + tb.crest + "<span>" + names + "</span></div>" +
      squadTrophiesHtml(n.trophies) +
      '<div class="ft-score">' + esc(T("Points - {score}", { score: n.score })) + "</div>" +
      (mine ? '<div class="ft-flag">' + esc(T("Awarded to your side")) + "</div>" : "") +
      "</div>";
  }

  function row(cer, c, nominees, shown, all) {
    var n = nominees.length;
    var credited = (cer.winners || []).filter(function (w) { return w.cat === c.key && w.credited; });
    var cards = nominees.map(function (nom, rank) {
      var orderFromBack = n - 1 - rank;
      var visible = all || orderFromBack < shown;
      var justRevealed = !all && shown > 0 && orderFromBack === shown - 1;
      var mine = rank === 0 && credited.some(function (w) { return (c.kind === "team" ? w.tid === nom.tid : w.pid === nom.pid); });
      return c.kind === "team"
        ? squadCard(cer, nom, rank, n, visible, mine, justRevealed)
        : playerCard(cer, c, nom, rank, n, visible, mine, justRevealed);
    });
    return '<div class="ft-row n' + n + '">' + cards.reverse().join("") + "</div>";
  }

  function totalSteps(c) {
    if (c.kind === "region") return c.regions.reduce(function (m, r) { return Math.max(m, r.nominees.length); }, 0);
    return (c.nominees || []).length;
  }

  function prizeLine(c, year) {
    var def = CAT[c.key] || {};
    var cash = F().cash[c.key] || 0;
    var bits = [];
    bits.push(esc(T("Prize: {cash}", { cash: money(cash) })));
    if (def.title) bits.push('<em class="ft-gold-title">' + esc(T(def.title, { year: year })) + "</em>");
    return '<div class="ft-prize">' + bits.map(function (b) { return "<span>" + b + "</span>"; }).join("") + "</div>";
  }

  function categoryBody(cer, c, shown, all) {
    if (c.kind === "region") {
      if (!c.regions.length) return '<div class="ft-none">' + esc(T("No eligible player this season.")) + "</div>";
      return c.regions.map(function (rg) { return '<div class="ft-region"><div class="ft-region-name">' + esc(rg.name) + "</div>" + row(cer, c, rg.nominees, shown, all) + "</div>"; }).join("");
    }
    if (!c.nominees.length) {
      return '<div class="ft-none">' + esc(c.needsHistory ? T("Not enough history yet. This award starts next season.") : T("No eligible player this season.")) + "</div>";
    }
    return row(cer, c, c.nominees, shown, all);
  }

  function superWheelBannerHtml(cer) {
    if (!cer || !cer.superWheel) return "";
    var sw = cer.superWheel;
    var tb = teamBits(cer, sw.tid);
    return '<div class="ft-superwheel-banner">' +
      '<div class="ft-sw-tag">[SUPER WHEEL] ' + esc(T("Super Wheel d'Or")) + " - " + esc(T("Player of the Decade ($2,000,000)")) + "</div>" +
      '<div class="ft-sw-who">' + face(sw.name, sw.pid, "tiny") + "<b>" + esc(sw.name) + "</b>" + tb.crest +
      '<span>(' + esc(sw.points) + " pts)</span></div>" +
      "</div>";
  }

  /* ====================== CEREMONY ====================== */

  function wheelCat(cer) {
    for (var k = 0; k < cer.cats.length; k++) if (cer.cats[k].key === "wheel") return cer.cats[k];
    return null;
  }

  function ftText(o) {
    if (!o || !o.t) return "";
    var v = {};
    Object.keys(o.v || {}).forEach(function (k) { v[k] = o.v[k]; });
    (o.tr || []).forEach(function (k) { if (v[k] != null) v[k] = tl(String(v[k])); });
    return tl(o.t, v);
  }

  function hashtags(html) { return html.replace(/(#\w+)/g, '<span class="ft-hash">$1</span>'); }

  /* ---------- the stage ---------- */
  function topHtml(cer) {
    var muted = FX().muted;
    return '<div class="ft-top"><div class="ft-brand">' + esc(T("First Touch Awards")) + " " + esc(cer.year || "") +
      '</div><div class="ft-top-actions">' +
      (ui.phase === "cat" || ui.phase === "splash" ? '<button class="ft-mute' + (ui.auto ? " on" : "") + '" data-ft="auto">' + esc(T("Auto")) + (ui.auto ? " ON" : "") + "</button>" : "") +
      '<button class="ft-mute" data-ft="mute">' + esc(muted ? T("Sound off") : T("Sound on")) + "</button>" +
      '<button class="ft-x" data-ft="close" aria-label="' + esc(T("Close")) + '">x</button></div></div>';
  }

  function introHtml(cer) {
    return topHtml(cer) +
      '<div class="ft-stage ft-intro"><div class="ft-beams"><i></i><i></i><i></i></div>' +
      '<div class="ft-intro-kicker">' + esc(T("The {year} edition", { year: cer.year || "" })) + "</div>" +
      '<h1 class="ft-intro-title"><span>First Touch</span><span class="gold">Awards</span></h1>' +
      '<div class="ft-intro-sub">' + esc(T("{n} categories. One Wheel d'Or.", { n: cer.cats.length })) + "</div>" +
      '<div class="ft-foot solo"><button class="ft-btn primary big" data-ft="begin">' + esc(T("Begin ceremony")) + "</button>" +
      '<button class="ft-btn ghost" data-ft="all">' + esc(T("Reveal all")) + "</button></div></div>";
  }

  function splashHtml(cer) {
    var c = cer.cats[ui.i], def = CAT[c.key];
    var cash = (F().cash || {})[c.key] || 0;
    return topHtml(cer) + '<div class="ft-dots">' + dotsHtml(cer) + "</div>" +
      '<div class="ft-stage ft-splash ft-cat-' + c.key + '" data-ft="skip">' +
      '<div class="ft-splash-no">' + (ui.i + 1) + " / " + cer.cats.length + "</div>" +
      '<div class="ft-splash-name">' + esc(T(def.name)) + "</div>" +
      '<div class="ft-splash-blurb">' + esc(T(def.blurb)) + "</div>" +
      '<div class="ft-splash-prize">' + esc(T("Prize: {cash}", { cash: money(cash) })) + "</div></div>";
  }

  function dotsHtml(cer) {
    return cer.cats.map(function (x, k) { return '<i class="' + (k === ui.i ? "on" : k < ui.i ? "done" : "") + '"></i>'; }).join("");
  }

  function rowWithSuspense(html) {
    if (ui.suspense < 0) return html;
    return html.split('ft-card ft-hidden r' + ui.suspense + '"').join('ft-card ft-hidden ft-suspense r' + ui.suspense + '"');
  }

  function catHtml(cer) {
    var c = cer.cats[ui.i], def = CAT[c.key];
    var total = totalSteps(c);
    var last = ui.i >= cer.cats.length - 1;
    var primary;
    if (ui.shown < total) {
      var rank = total - 1 - ui.shown;
      primary = rank === 0 ? T("Reveal the winner") : T("Reveal {place}", { place: place(rank) });
    } else {
      primary = last ? T("Finish") : T("Next category");
    }
    return topHtml(cer) + '<div class="ft-dots">' + dotsHtml(cer) + "</div>" +
      '<div class="ft-stage ft-cat-' + c.key + '">' + (last && ui.shown >= total ? superWheelBannerHtml(cer) : "") +
      "<h2>" + esc(T(def.name)) + '</h2><p class="ft-blurb">' + esc(T(def.blurb)) + "</p>" +
      prizeLine(c, cer.year) + rowWithSuspense(categoryBody(cer, c, ui.shown, false)) + "</div>" +
      '<div class="ft-foot"><button class="ft-btn ghost" data-ft="all">' + esc(T("Reveal all")) + "</button>" +
      '<button class="ft-btn primary' + (ui.busy ? " disabled" : "") + '" data-ft="next">' + esc(ui.busy ? "..." : primary) + "</button>" +
      '<div class="ft-hint">' + esc(T("Space or Enter to continue, M for sound, Esc to leave")) + "</div></div>";
  }

  function recapHtml(cer) {
    var blocks = cer.cats.map(function (c) {
      var def = CAT[c.key];
      return '<section class="ft-block ft-cat-' + c.key + '"><h2>' + esc(T(def.name)) + "</h2>" + prizeLine(c, cer.year) + categoryBody(cer, c, 3, true) + "</section>";
    }).join("");
    return topHtml(cer) + '<div class="ft-stage ft-recap">' + superWheelBannerHtml(cer) + blocks +
      '</div><div class="ft-foot"><button class="ft-btn primary" data-ft="finish">' + esc(T("Finish")) + "</button></div>";
  }

  /* ---------- the Wheel d'Or finale ---------- */
  var SPOKES = (function () {
    var s = "";
    for (var k = 0; k < 24; k++) {
      var a = (k * 15) * Math.PI / 180;
      s += '<line x1="' + (100 + 38 * Math.cos(a)).toFixed(1) + '" y1="' + (100 + 38 * Math.sin(a)).toFixed(1) + '" x2="' + (100 + 92 * Math.cos(a)).toFixed(1) + '" y2="' + (100 + 92 * Math.sin(a)).toFixed(1) + '" />';
    }
    return s;
  })();
  function wheelSvg() {
    return '<svg class="ft-wheel-svg" viewBox="0 0 200 200" aria-hidden="true">' +
      '<defs><radialGradient id="ftg" cx="50%" cy="50%" r="50%"><stop offset="60%" stop-color="#ffe596"/><stop offset="100%" stop-color="#c98a14"/></radialGradient></defs>' +
      '<circle cx="100" cy="100" r="96" fill="none" stroke="url(#ftg)" stroke-width="6"/>' +
      '<circle cx="100" cy="100" r="38" fill="none" stroke="url(#ftg)" stroke-width="4"/>' +
      '<g stroke="url(#ftg)" stroke-width="3" stroke-linecap="round">' + SPOKES + "</g>" +
      '<circle cx="100" cy="100" r="14" fill="url(#ftg)"/></svg>';
  }

  function finaleHtml(cer) {
    var ruby = ui.finale === "super";
    var n, label, cash, tag, stats = "", mine = false;
    if (ruby && cer.superWheel) {
      n = cer.superWheel; label = T("Super Wheel d'Or"); tag = T("Player of the Decade ($2,000,000)");
      cash = (F().cash || {}).superwheel || 0; mine = !!n.credited;
      stats = '<div class="ft-fin-stat"><b>' + esc(n.points) + "</b><span>" + esc(T("Points")) + "</span></div>";
    } else {
      var c = wheelCat(cer); n = c.nominees[0]; label = T("Wheel d'Or"); tag = T("The world most valuable player");
      cash = (F().cash || {}).wheel || 0;
      mine = (cer.winners || []).some(function (w) { return w.cat === "wheel" && w.credited; });
      stats = '<div class="ft-fin-stat"><b>' + esc(n.score) + "</b><span>pts</span></div>" +
        '<div class="ft-fin-stat"><b>' + esc(n.g) + "</b><span>" + esc(T("{g} goals", { g: "" }).trim()) + "</span></div>" +
        '<div class="ft-fin-stat"><b>' + esc(n.a) + "</b><span>" + esc(T("{a} assists", { a: "" }).trim()) + "</span></div>" +
        '<div class="ft-fin-stat"><b>' + esc(n.s) + "</b><span>" + esc(T("{s} saves", { s: "" }).trim()) + "</span></div>" +
        '<div class="ft-fin-stat"><b>' + esc(n.m) + "</b><span>MVP</span></div>";
    }
    var tb = teamBits(cer, n.tid);
    var letters = String(n.name).split("").map(function (ch, k) {
      return '<span style="animation-delay:' + (3.5 + k * 0.045).toFixed(2) + 's">' + (ch === " " ? " " : esc(ch)) + "</span>";
    }).join("");
    return '<div class="ft-finale' + (ruby ? " ruby" : "") + '">' +
      '<div class="ft-fin-rays"></div><div class="ft-fin-vignette"></div>' +
      '<div class="ft-fin-wheel">' + wheelSvg() + "</div>" +
      '<div class="ft-fin-main">' +
      '<div class="ft-fin-kicker">' + esc(label) + " " + esc(cer.year || "") + "</div>" +
      '<div class="ft-fin-face">' + face(n.name, n.pid, "big") + "</div>" +
      '<h1 class="ft-fin-name">' + letters + "</h1>" +
      '<div class="ft-fin-team">' + tb.crest + "<span>" + esc(tb.name) + "</span></div>" +
      '<div class="ft-fin-stats">' + stats + "</div>" +
      '<div class="ft-fin-tag">' + esc(tag) + "</div>" +
      '<div class="ft-fin-prize ft-gold-title"><span class="ft-fin-money" data-money="' + cash + '">$0</span></div>' +
      (mine ? '<div class="ft-flag fin">' + esc(T("Awarded to your side")) + "</div>" : "") +
      '<div class="ft-foot solo late"><button class="ft-btn primary" data-ft="finale-next">' + esc(T("Continue")) + "</button></div>" +
      "</div></div>";
  }

  function viewHtml() {
    var cer = ceremony();
    if (!cer) return "";
    if (ui.all || ui.phase === "recap") return recapHtml(cer);
    if (ui.phase === "intro") return introHtml(cer);
    if (ui.phase === "splash") return splashHtml(cer);
    if (ui.phase === "finale") return topHtml(cer) + finaleHtml(cer);
    return catHtml(cer);
  }

  function animateCounts() {
    var root = rootEl();
    if (!root) return;
    var el = root.querySelector(".ft-just-revealed .ft-score");
    if (!el || el.getAttribute("data-done")) return;
    el.setAttribute("data-done", "1");
    var txt = el.textContent, m = /-?\d+(?:[.,]\d+)?/.exec(txt);
    if (!m) return;
    var to = parseFloat(m[0].replace(",", ".")), dec = /[.,]/.test(m[0]) ? (m[0].split(/[.,]/)[1] || "").length : 0;
    FX().countUp(el, to, 1100, function (v) { return txt.replace(m[0], v.toFixed(dec)); });
  }

  function paint() {
    var view = document.getElementById("ft-view");
    if (!view) return;
    var root = rootEl();
    var cer = ceremony();
    var cat = cer && cer.cats[ui.i] ? cer.cats[ui.i].key : "";
    root.className = "ft-overlay ft-phase-" + ui.phase + (cat ? " ft-on-" + cat : "") + (ui.finale === "super" ? " ft-is-ruby" : "");
    view.innerHTML = viewHtml();
    var st = view.querySelector(".ft-stage");
    if (st) st.scrollTop = 0;
    animateCounts();
  }

  function openOverlay(season) {
    ensureCss();
    clearTimers();
    ui.open = true; ui.season = season; ui.i = 0; ui.shown = 0; ui.all = false; ui.phase = "intro";
    ui.busy = false; ui.finale = null; ui.suspense = -1;
    var el = rootEl();
    if (!el) {
      el = document.createElement("div");
      el.id = "ft-overlay";
      el.className = "ft-overlay";
      el.setAttribute("role", "dialog");
      el.setAttribute("aria-modal", "true");
      el.innerHTML = '<div id="ft-view" style="display:contents"></div><div id="ft-ticker" class="ft-ticker" aria-live="polite"></div>' +
        '<div class="ft-curtain l"></div><div class="ft-curtain r"></div><div class="ft-flash"></div>';
      document.body.appendChild(el);
    }
    paint();
    playSound("drumroll", 1.0);
    try { FX().dust(rootEl(), 70); } catch (e) {}
  }

  function closeOverlay(markSeen) {
    var season = ui.season;
    clearTimers();
    FX().ambient(false);
    FX().stop();
    ui.open = false;
    ui.dismissed = season;
    ui.busy = false; ui.auto = false;
    var el = rootEl();
    if (el) el.remove();
    if (markSeen) {
      hubPlus.call(ID, "seen", { season: season }).then(function (res) {
        if (res && res.ok && res.snapshot) S = res.snapshot;
        render();
      }).catch(function () {});
    }
  }

  /* ---------- live Y ticker ---------- */
  function showTweet(tw) {
    var host = document.getElementById("ft-ticker");
    if (!host || !tw) return;
    var text = ftText({ t: tw.t, v: tw.v, tr: tw.tr });
    var card = document.createElement("div");
    card.className = "ft-tweet";
    card.innerHTML = '<div class="ft-avatar">FT</div><div class="ft-tweet-body"><div class="ft-tweet-head"><b>First Touch Awards</b> <span class="ft-gold-check">✔</span> <span class="ft-dim2">@FirstTouchAwards · ' + esc(T("now")) + "</span></div>" +
      '<div class="ft-tweet-text">' + hashtags(esc(text)) + '</div><div class="ft-tweet-meta"><span>↻ <b class="rt">0</b></span><span>♥ <b class="lk">0</b></span></div></div>';
    while (host.children.length >= 2) host.removeChild(host.firstChild);
    host.appendChild(card);
    playSound("tweet");
    var likes = Number(tw.likes) || 5000;
    FX().countUp(card.querySelector(".lk"), likes, 2600, function (n) { return Math.round(n).toLocaleString("en-US"); });
    FX().countUp(card.querySelector(".rt"), Math.round(likes * 0.28), 2600, function (n) { return Math.round(n).toLocaleString("en-US"); });
    later(function () { card.classList.add("out"); }, 8500);
    later(function () { if (card.parentNode) card.parentNode.removeChild(card); }, 9200);
  }

  function publishReveal(c, cer) {
    hubPlus.call(ID, "reveal", { season: cer.season, cat: c.key }).then(function (res) {
      if (!res || !res.ok) return;
      if (res.snapshot) S = res.snapshot;
      var list = (res.result && res.result.tweets) || [];
      list.forEach(function (tw, k) { later(function () { showTweet(tw); }, 1400 + k * 1800); });
    }).catch(function () {});
  }

  /* ---------- flow ---------- */
  function goCategory(index) {
    var cer = ceremony();
    ui.i = index; ui.shown = 0; ui.phase = "splash"; ui.busy = false; ui.suspense = -1;
    paint();
    playSound("whoosh");
    later(function () { if (ui.open && ui.phase === "splash" && ui.i === index) startCategory(); }, 2300);
  }
  function startCategory() {
    ui.phase = "cat"; ui.shown = 0; ui.busy = false;
    paint();
    if (ui.auto) later(step, 1500);
  }

  function afterWinner(cer, c) {
    publishReveal(c, cer);
    if (ui.auto) later(step, 4200);
  }

  function runFinale(cer, kind) {
    ui.finale = kind; ui.phase = "finale"; ui.busy = true; ui.suspense = -1;
    paint();
    var ruby = kind === "super";
    FX().ambient(false);
    playSound(ruby ? "ruby" : "riser", 2.6);
    later(function () { playSound("drumroll", 0.9); }, 1700);
    later(function () {
      playSound("epic");
      var r = rootEl();
      FX().confetti(r, 160, { ruby: ruby, rain: true });
      FX().confetti(r, 120, { ruby: ruby });
      FX().fireworks(r, ruby ? 9 : 6, { ruby: ruby });
    }, 2900);
    later(function () { playSound("applause", 6); }, 3300);
    later(function () {
      var m = rootEl() && rootEl().querySelector(".ft-fin-money");
      if (m) { playSound("coin"); FX().countUp(m, Number(m.getAttribute("data-money")) || 0, 1800, function (v) { return "+$" + Math.round(v).toLocaleString("en-US"); }); }
    }, 4300);
    later(function () { ui.busy = false; }, 5600);
  }

  function finaleNext() {
    var cer = ceremony();
    if (!cer || ui.busy) return;
    if (ui.finale === "wheel" && cer.superWheel) { runFinale(cer, "super"); return; }
    ui.finale = null; ui.phase = "cat"; ui.shown = totalSteps(cer.cats[ui.i]);
    paint();
    FX().stop();
    if (ui.auto) later(step, 2200);
  }

  function step() {
    var cer = ceremony();
    if (!cer || !ui.open || ui.busy) return;
    if (ui.phase === "intro") { beginCeremony(); return; }
    if (ui.phase === "splash") { startCategory(); return; }
    if (ui.phase === "finale") { finaleNext(); return; }
    if (ui.phase !== "cat") return;
    var c = cer.cats[ui.i];
    var total = totalSteps(c);
    var lastCat = ui.i >= cer.cats.length - 1;

    if (ui.shown < total) {
      var rank = total - 1 - ui.shown;
      var winner = rank === 0;
      var isWheel = winner && c.key === "wheel";
      ui.busy = true; ui.suspense = rank;
      paint();
      var wait = isWheel ? 1800 : winner ? 1500 : 900;
      playSound("drumroll", wait / 1000);
      later(function () {
        ui.busy = false; ui.suspense = -1;
        if (isWheel) { ui.shown++; publishReveal(c, cer); runFinale(cer, "wheel"); return; }
        ui.shown++;
        paint();
        if (winner) {
          playSound("gold");
          var r = rootEl();
          FX().confetti(r, 110, { rain: false });
          FX().fireworks(r, 2, {});
          later(function () { playSound("applause", 2.6); }, 450);
          afterWinner(cer, c);
        } else {
          playSound(rank === 1 ? "silver" : "bronze");
          if (ui.auto) later(step, 1300);
        }
      }, wait);
      return;
    }
    if (!lastCat) { playSound("next"); goCategory(ui.i + 1); return; }
    playSound("gold");
    closeOverlay(true);
  }

  function beginCeremony() {
    ui.busy = true;
    FX().ambient(true);
    playSound("fanfare");
    ui.phase = "splash"; ui.i = 0;
    paint();
    later(function () { ui.busy = false; goCategory(0); }, 1200);
  }

  function honourRows(cer) {
    var swRow = cer.superWheel
      ? '<div class="ft-honour ft-cat-superwheel"><div class="ft-honour-k">' + esc(T("Super Wheel d'Or")) +
        '</div><div class="ft-honour-v"><div class="ft-honour-one">' + face(cer.superWheel.name, cer.superWheel.pid, "tiny") +
        "<b>" + esc(cer.superWheel.name) + "</b>" + teamBits(cer, cer.superWheel.tid).crest +
        "<span>(" + esc(cer.superWheel.points) + " pts)</span></div></div></div>"
      : "";

    return swRow + cer.cats.map(function (c) {
      var def = CAT[c.key];
      var who = "";
      if (c.kind === "region") {
        who = c.regions.map(function (rg) {
          var n = rg.nominees[0];
          if (!n) return "";
          var tb = teamBits(cer, n.tid);
          return '<div class="ft-honour-one"><span class="ft-region-tag">' + esc(rg.name) + "</span>" + face(n.name, n.pid, "tiny") + "<b>" + esc(n.name) + "</b>" + tb.crest + "</div>";
        }).join("");
      } else if (c.kind === "team") {
        var n = c.nominees[0];
        if (n) {
          var tb = teamBits(cer, n.tid);
          who = '<div class="ft-honour-one">' + tb.crest + "<b>" + esc(tb.name) + "</b><span>" + esc(n.pids.map(function (p) { return p.name; }).join(" - ")) + "</span></div>";
        }
      } else {
        var list = c.nominees.slice(0, 1);
        who = list.map(function (n) {
          var tb = teamBits(cer, n.tid);
          return '<div class="ft-honour-one">' + face(n.name, n.pid, "tiny") + "<b>" + esc(n.name) + "</b>" + tb.crest + "</div>";
        }).join("");
      }
      if (!who) who = '<span class="ft-dim">' + esc(c.needsHistory ? T("Not enough history yet. This award starts next season.") : T("No eligible player this season.")) + "</span>";
      return '<div class="ft-honour ft-cat-' + c.key + '"><div class="ft-honour-k">' + esc(T(def.name)) + '</div><div class="ft-honour-v">' + who + "</div></div>";
    }).join("");
  }

  function allTimeTable(f) {
    var filter = ui.boardFilter || "superwheel_road";

    var filterChips = BOARD_FILTERS.map(function (bf) {
      var active = bf.key === filter ? " on" : "";
      var isRoad = bf.key === "superwheel_road";
      var tip = isRoad ? T("Road to the Super Wheel d'Or") : bf.key === "overall" ? T("Overall") : T(CAT[bf.key].name);
      return '<button class="ft-chip ft-filter-chip' + (isRoad ? " ft-road-chip" : "") + active + '" data-ft="board" data-filter="' + bf.key + '" title="' + esc(tip) + '">' + esc(T(bf.label)) + "</button>";
    }).join("");

    var list;
    var infoBanner = "";
    if (filter === "superwheel_road") {
      var dr = f.decadeRange || { start: 1, end: 10, current: 1 };
      infoBanner = '<div class="ft-decade-note">' +
        esc(T("Decade S{start}-S{end} (Current: S{cur}) - #1 at S{end} wins the Super Wheel d'Or ($2,000,000)", {
          start: dr.start, end: dr.end, cur: dr.current
        })) + "</div>";
      list = (f.roadToSuperWheel || []).slice(0, 25);
    } else if (filter === "overall") {
      list = (f.allTime || []).slice(0, 25);
    } else {
      list = (f.allTime || [])
        .filter(function (r) { return (r.trophies[filter] || 0) > 0; })
        .sort(function (a, b) { return (b.trophies[filter] - a.trophies[filter]) || (b.points - a.points) || (a.pid - b.pid); })
        .slice(0, 25);
    }

    var colHeader = (filter === "overall" || filter === "superwheel_road") ? T("Points") : T(CAT[filter].name);
    var body = list.map(function (r, i) {
      var sortedKeys = sortBadgeKeys(Object.keys(r.trophies).filter(function (k) { return !!CAT[k]; }));
      var trophies = sortedKeys.map(function (k) {
        return '<span class="ft-badge ft-b-' + k + '" title="' + esc(T(CAT[k].name)) + '">' + CAT[k].code + (r.trophies[k] > 1 ? "x" + r.trophies[k] : "") + "</span>";
      }).join("");
      var tb = teamBits(null, r.tid);
      var val = (filter === "overall" || filter === "superwheel_road") ? r.points : (r.trophies[filter] || 0);
      return '<tr' + (filter === "superwheel_road" && i === 0 ? ' class="ft-sw-leader"' : "") + '>' +
        '<td class="pos">' + (i + 1) + '</td>' +
        '<td class="l"><div class="teamcell">' + face(r.name, r.pid, "tiny") + " " + esc(r.name) + " " + tb.crest + "</div></td>" +
        "<td>" + trophies + '</td><td class="pts">' + val + "</td></tr>";
    }).join("");

    return '<div class="ft-chips">' + filterChips + "</div>" + infoBanner +
      (list.length
        ? '<table class="tbl roomy"><thead><tr><th class="pos">#</th><th class="l">' + esc(T("Player")) + "</th><th>" + esc(T("Trophies")) + "</th><th>" + esc(colHeader) + "</th></tr></thead><tbody>" + body + "</tbody></table>"
        : '<div class="ft-dim">' + esc(T("No winners in this category yet.")) + "</div>");
  }

  function diagHtml(f) {
    var d = f && f.diag;
    if (!d) return "";
    return '<div class="ft-diag">Season ' + esc(d.season) + ": season over = " + (d.seasonOver ? "yes" : "no") + ", ceremony built = " + (d.hasCeremony ? "yes" : "no") +
      (d.openRlc && d.openRlc.length ? ", unfinished 1v1/2v2/EWC events: " + esc(d.openRlc.join(", ")) : "") + "</div>";
  }

  function awardsTabHtml() {
    var f = F();
    var canLaunch = canLaunchCeremony();
    if (!f || !f.seasons.length) {
      var btn = canLaunch
        ? '<div style="margin-top:14px"><button class="ft-btn primary" data-ft="advance-ceremony">' + esc(T("Advance to Awards")) + "</button></div>"
        : "";
      return '<div class="card ft-tab"><div class="card-h">' + esc(T("First Touch Awards")) + ' <span class="ft-dim2">v1.0.0</span></div><div class="card-b">' + esc(T("No ceremony yet. It takes place at the end of every season, once the World Cup is over.")) + btn + diagHtml(f) + "</div></div>";
    }
    var season = ui.tabSeason != null && f.ceremonies[ui.tabSeason] ? ui.tabSeason : f.seasons[f.seasons.length - 1];
    var cer = ceremony(season);
    var chips = f.seasons.slice().reverse().map(function (s) { return '<button class="ft-chip' + (s === season ? " on" : "") + '" data-ft="year" data-season="' + s + '">' + esc(f.ceremonies[s].year || T("Season {n}", { n: s })) + "</button>"; }).join("");
    var advanceBtn = canLaunch
      ? '<button class="btn sm ft-top-cta" data-ft="advance-ceremony">' + esc(T("Advance to Awards")) + "</button>"
      : "";
    return '<div class="ft-tab">' +
      '<div class="card"><div class="card-h">' + esc(T("Awards {year}", { year: cer.year || season })) + ' <span class="ft-dim2">v1.0.0</span>' +
      '<span class="card-meta">' + advanceBtn + ' <button class="btn sm" data-ft="replay" data-season="' + season + '">' + esc(T("Replay ceremony")) + "</button></span></div>" +
      '<div class="card-b"><div class="ft-chips">' + chips + '</div><div class="ft-honours">' + honourRows(cer) + "</div></div></div>" +
      recordsHtml(f) +
      diagHtml(f) +
      '<div class="card"><div class="card-h">' + esc(T("All-time ranking")) + '</div><div class="card-b">' + allTimeTable(f) + "</div></div></div>";
  }

  function badgesHtml(pid) {
    var f = F();
    var list = f && f.byPlayer && f.byPlayer[pid];
    if (!list || !list.length) return "";
    var grouped = new Map();
    list.forEach(function (b) {
      if (!CAT[b.c]) return;
      if (!grouped.has(b.c)) grouped.set(b.c, []);
      grouped.get(b.c).push(b.y);
    });
    var orderedKeys = sortBadgeKeys(Array.from(grouped.keys()));
    var chips = orderedKeys.map(function (codeKey) {
      var years = grouped.get(codeKey);
      var def = CAT[codeKey];
      var count = years.length;
      var tip = T(def.name) + " (" + years.join(", ") + ")";
      return '<span class="ft-badge ft-b-' + codeKey + '" title="' + esc(tip) + '">' +
        def.code + (count > 1 ? "<i>x" + count + "</i>" : "") +
        "</span>";
    });
    return '<div class="ft-badges" aria-label="' + esc(T("First Touch Awards honours")) + '">' + chips.join("") + "</div>";
  }

  // The ceremony button, shown wherever the game offers "Start next season".
  function launchCtaHtml() {
    var f = F();
    if (!f || typeof S === "undefined" || !S) return "";
    if (canLaunchCeremony()) {
      return '<button class="btn primary ft-launch ft-next-season-cta" data-ft="advance-ceremony"><span class="ft-launch-ic">\u2605</span> ' +
        esc(T("Launch the First Touch Awards")) + "</button>";
    }
    if (f.ceremonies && f.ceremonies[S.season]) {
      return '<button class="btn ghost ft-next-season-cta" data-ft="replay" data-season="' + S.season + '">' + esc(T("Replay ceremony")) + "</button>";
    }
    return "";
  }

  // Preferred path: put the button inside the end-of-season card itself (survives every re-render).
  if (typeof nextMatchCardHtml === "function") {
    var origNextCard = nextMatchCardHtml;
    nextMatchCardHtml = function () {
      var html = origNextCard.apply(this, arguments);
      try {
        if (!on() || !S || !S.seasonComplete) return html;
        var cta = launchCtaHtml();
        if (!cta) return html;
        var re = /<button[^>]*data-action="next-season"[^>]*>/;
        if (!re.test(html)) return html;
        var note = canLaunchCeremony() ? '<div class="ft-launch-note">' + esc(T("The awards are held once the season is over. Prizes are credited automatically.")) + "</div>" : "";
        return html.replace(re, function (m0) { return cta + m0; }).replace(/(<div class="btnrow">[\s\S]*?<\/div>)/, "$1" + note);
      } catch (e) { return html; }
    };
  }

  // Fallback, independent of the game's markup: look for any "Start next season" button; if the game draws none we
  // know of, show a floating button so the ceremony can always be launched at the end of a season.
  function injectNextSeasonButton() {
    if (typeof document === "undefined") return;
    var old = document.getElementById("ft-float-cta");
    var f = F();
    var cta = f && typeof S !== "undefined" && S && S.seasonComplete ? launchCtaHtml() : "";
    if (!cta) { if (old) old.remove(); return; }
    var inPage = document.querySelector(".ft-next-season-cta:not(#ft-float-cta *)");
    if (inPage) { if (old) old.remove(); return; }
    var btn = document.querySelector('[data-action="next-season"], [data-action*="next-season"], [data-action*="nextSeason"]');
    if (!btn) {
      var all = document.querySelectorAll("#app button");
      for (var k = 0; k < all.length; k++) {
        var t = (all[k].textContent || "").replace(/\s+/g, " ").trim().toLowerCase();
        if (t === "start next season" || t === "saison suivante" || t.indexOf("next season") >= 0) { btn = all[k]; break; }
      }
    }
    if (btn) { btn.insertAdjacentHTML("beforebegin", cta); if (old) old.remove(); return; }
    if (!old) {
      old = document.createElement("div");
      old.id = "ft-float-cta";
      old.className = "ft-float-cta";
      document.body.appendChild(old);
    }
    old.innerHTML = cta;
  }

  if (typeof topbarHtml === "function") {
    var origTop = topbarHtml;
    topbarHtml = function () {
      var html = origTop.apply(this, arguments);
      if (!on()) return html;
      var idx = html.indexOf('data-tab="setup"');
      if (idx < 0) return html;
      var btnStart = html.lastIndexOf("<button", idx);
      if (btnStart < 0) return html;
      var advanceBtn = canLaunchCeremony()
        ? '<button class="ft-top-cta" data-ft="advance-ceremony">' + esc(T("Advance to Awards")) + "</button>"
        : "";
      var btn = advanceBtn + '<button class="' + (tab === TAB ? "active" : "") + '" data-ft="tab">' + esc(T("First Touch Awards")) + "</button>";
      return html.slice(0, btnStart) + btn + html.slice(btnStart);
    };
  }

  if (typeof tabInnerHtml === "function") {
    var origTab = tabInnerHtml;
    tabInnerHtml = function () {
      if (tab === TAB && on()) return awardsTabHtml();
      return origTab.apply(this, arguments);
    };
  }

  if (typeof playerModalHtml === "function") {
    var origModal = playerModalHtml;
    playerModalHtml = function (p) {
      var html = origModal.apply(this, arguments);
      if (!on() || !p) return html;
      var b = badgesHtml(p.id);
      if (!b) return html;
      var at = html.lastIndexOf("</div>");
      return at < 0 ? html + b : html.slice(0, at) + b + html.slice(at);
    };
  }

  if (typeof render === "function") {
    var origRender = render;
    render = function () {
      var out = origRender.apply(this, arguments);
      try {
        if (on()) {
          ensureCss();
          injectNextSeasonButton();
          glowTitles();
          var f = F();
          if (f.pending != null && !ui.open && ui.dismissed !== f.pending && ceremony(f.pending)) openOverlay(f.pending);
        } else if (ui.open) {
          closeOverlay(false);
        }
      } catch (e) {}
      return out;
    };
  }

  document.addEventListener("click", function (ev) {
    if (!on()) return;
    var el = ev.target && ev.target.closest ? ev.target.closest("[data-ft]") : null;
    if (!el) return;
    var act = el.getAttribute("data-ft");

    if (act === "advance-ceremony") {
      ev.preventDefault();
      ev.stopPropagation();
      if (ui.launching) return;
      ui.launching = true;
      playSound("launch");
      if (el.classList) el.classList.add("ft-launching");
      hubPlus.call(ID, "advanceToCeremony", {}).then(function (res) {
        ui.launching = false;
        if (res && res.ok) {
          if (res.snapshot) S = res.snapshot;
          ui.dismissed = null;
          render();
        } else {
          if (el.classList) el.classList.remove("ft-launching");
          showToast((res && res.error) || T("That did not work."), "error");
        }
      }).catch(function () { ui.launching = false; });
      return;
    }

    if (act === "tab") { tab = TAB; render(); return; }
    if (act === "year") { ui.tabSeason = Number(el.getAttribute("data-season")); render(); return; }
    if (act === "board") { ui.boardFilter = el.getAttribute("data-filter") || "superwheel_road"; render(); return; }
    if (act === "mute") {
      FX().setMuted(!FX().muted);
      if (!FX().muted) { playSound("next"); if (ui.open && ui.phase !== "intro") FX().ambient(true); }
      if (ui.open) paint();
      return;
    }
    if (act === "replay") {
      var rs = Number(el.getAttribute("data-season"));
      hubPlus.call(ID, "replay", { season: rs }).then(function (res) {
        if (res && res.ok) { if (res.snapshot) S = res.snapshot; ui.dismissed = null; openOverlay(rs); }
        else if (res && res.error) showToast(res.error, "error");
      });
      return;
    }
    if (!ui.open) return;
    if (act === "begin") beginCeremony();
    else if (act === "skip") { if (ui.phase === "splash" && !ui.busy) startCategory(); }
    else if (act === "next") step();
    else if (act === "finale-next") finaleNext();
    else if (act === "auto") { ui.auto = !ui.auto; paint(); if (ui.auto && ui.phase === "cat" && !ui.busy) later(step, 600); }
    else if (act === "all") {
      clearTimers(); ui.busy = false; ui.suspense = -1; ui.finale = null; ui.all = true; ui.phase = "recap";
      FX().ambient(true); playSound("gold"); paint();
      FX().confetti(rootEl(), 140, { rain: true });
    }
    else if (act === "close" || act === "finish") closeOverlay(true);
  }, true);

  document.addEventListener("keydown", function (ev) {
    if (!ui.open || !on()) return;
    if (ev.key === "ArrowRight" || ev.key === " " || ev.key === "Enter") {
      ev.preventDefault();
      if (ui.all || ui.phase === "recap") closeOverlay(true); else step();
    } else if (ev.key === "Escape") { ev.preventDefault(); closeOverlay(true); }
    else if (ev.key === "m" || ev.key === "M") { FX().setMuted(!FX().muted); paint(); }
  });

  /* ====================== Y: the official First Touch Awards account ====================== */
  var FT_ID = -7777, FT_KEY = "p-7777";

  if (typeof postHtml === "function") {
    var origPost = postHtml;
    postHtml = function (post) {
      if (!post || !post.ft) return origPost.apply(this, arguments);
      var p = Object.assign({}, post, { text: post.ftTpl ? ftText(post.ftTpl) : post.text });
      var html = origPost.call(this, p);
      html = html.replace('class="x-post', 'class="x-post ft-post');
      if (post.authorId === FT_ID) {
        html = html.replace('class="x-verified"', 'class="x-verified ft-gold-check"')
          .replace('<span class="x-name">', '<span class="x-name pname" data-action="x-profile" data-key="' + FT_KEY + '">');
      }
      return html;
    };
  }

  if (typeof accountFaceHtml === "function") {
    var origFace = accountFaceHtml;
    accountFaceHtml = function (acct, cls) {
      if (acct && (acct.id === FT_ID || acct.authorId === FT_ID)) return '<div class="x-avatar ft-avatar ' + esc(cls || "") + '">FT</div>';
      return origFace.apply(this, arguments);
    };
  }

  if (typeof xAccountOf === "function") {
    var origAcct = xAccountOf;
    xAccountOf = function (key) {
      if (key === FT_KEY) {
        var a = S && S.social && S.social.ftAccount;
        if (!a) return null;
        return { kind: "player", key: FT_KEY, id: FT_ID, name: a.name, handle: a.handle, followers: a.followers, verified: true, clubId: null, club: null,
          bio: a.bio, joined: { month: "January", year: 2020 }, following: 0, posts: a.posts };
      }
      return origAcct.apply(this, arguments);
    };
  }

  /* ====================== International news ====================== */
  function ftNewsItem(a) {
    if (!a || !a.ftTpl) return a;
    var h = ftText(a.ftTpl.h), b = ftText(a.ftTpl.b);
    return Object.assign({}, a, { headline: h, body: b, story: [b], standfirst: null });
  }
  if (typeof newsDeskOf === "function") {
    var origDesk = newsDeskOf;
    newsDeskOf = function (item) { return item && item.ft && !item.pinned ? "intl" : origDesk.apply(this, arguments); };
  }
  if (typeof storyCopy === "function") {
    var origCopy = storyCopy;
    storyCopy = function (a) {
      if (a && a.ftTpl) { var r = origCopy.call(this, ftNewsItem(a)); r.headline = ftText(a.ftTpl.h); r.body = ftText(a.ftTpl.b); return r; }
      return origCopy.apply(this, arguments);
    };
  }
  if (typeof headlineAsArticle === "function") {
    var origHead = headlineAsArticle;
    headlineAsArticle = function (h) {
      var a = origHead.apply(this, arguments);
      if (h && h.ft) { a.ft = true; a.ftTpl = h.ftTpl; }
      return a;
    };
  }
  if (typeof articleHtml === "function") {
    var origArticle = articleHtml;
    articleHtml = function (a) {
      var args = Array.prototype.slice.call(arguments);
      if (a && a.ftTpl) args[0] = ftNewsItem(a);
      return origArticle.apply(this, args);
    };
  }

  /* ====================== Golden titles ====================== */
  var TITLE_BASES = ["Super Wheel d['\u2019 ]?Or Winner", "Wheel d['\u2019 ]?Or Winner", "Regional MVP", "Golden Striker", "Golden Playmaker", "Golden Savior", "Golden Ascent", "Rookie of the Year"];
  var TITLE_RE = new RegExp("\\d{1,2}x (?:" + TITLE_BASES.join("|") + ")|(?:" + TITLE_BASES.join("|") + ") \\d{4}", "g");
  var glowQueued = false;

  function glowTitles() {
    if (glowQueued) return;
    glowQueued = true;
    requestAnimationFrame(function () {
      glowQueued = false;
      try {
        ["app", "modal-root", "office-root"].forEach(function (id) {
          var root = document.getElementById(id);
          if (!root) return;
          var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
          var nodes = [], n;
          while ((n = walker.nextNode())) {
            var par = n.parentNode;
            if (!par || /^(SCRIPT|STYLE|TEXTAREA|INPUT|OPTION)$/.test(par.nodeName)) continue;
            if (par.closest && par.closest(".ft-gold-title")) continue;
            TITLE_RE.lastIndex = 0;
            if (TITLE_RE.test(n.nodeValue)) nodes.push(n);
          }
          nodes.forEach(function (node) {
            var text = node.nodeValue, frag = document.createDocumentFragment(), last = 0, m;
            TITLE_RE.lastIndex = 0;
            while ((m = TITLE_RE.exec(text))) {
              if (m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)));
              var sp = document.createElement("span");
              sp.className = "ft-gold-title";
              sp.textContent = m[0];
              frag.appendChild(sp);
              last = m.index + m[0].length;
            }
            if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
            node.parentNode.replaceChild(frag, node);
          });
        });
      } catch (e) {}
    });
  }

  /* ====================== Records card (tab) ====================== */
  function recordsHtml(f) {
    var rows = f.allTime || [];
    if (!rows.length) return "";
    function best(fn) {
      var b = null, bv = 0;
      rows.forEach(function (r) { var v = fn(r); if (v > bv) { bv = v; b = r; } });
      return b ? { r: b, v: bv } : null;
    }
    var recs = [
      { k: "Most decorated", x: best(function (r) { return Object.keys(r.trophies).reduce(function (n, k) { return n + r.trophies[k]; }, 0); }), u: "trophies" },
      { k: "Most Wheel d'Or", x: best(function (r) { return r.trophies.wheel || 0; }), u: "Wheel d'Or" },
      { k: "Most Golden awards", x: best(function (r) { return (r.trophies.striker || 0) + (r.trophies.playmaker || 0) + (r.trophies.savior || 0); }), u: "Golden awards" }
    ].filter(function (q) { return q.x; });
    if (!recs.length) return "";
    var cells = recs.map(function (q) {
      return '<div class="ft-rec"><div class="ft-rec-k">' + esc(T(q.k)) + '</div><div class="ft-rec-who">' + face(q.x.r.name, q.x.r.pid, "tiny") + "<b>" + esc(q.x.r.name) + '</b></div><div class="ft-rec-v">' + esc(q.x.v) + " " + esc(T(q.u)) + "</div></div>";
    }).join("");
    return '<div class="card"><div class="card-h">' + esc(T("Records")) + '</div><div class="card-b"><div class="ft-recs">' + cells + "</div></div></div>";
  }
})();