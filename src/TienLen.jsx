import React, { useState, useEffect, useRef, useMemo, useContext } from "react";

/* =====================================================================
   CHOP · a Tiến Lên (Thirteen) card game
   Single-file React game: Single Player vs AI, Tournament Cups,
   Pass-and-Play with friends, money system and local saves.
   ===================================================================== */

/* ---------------------------- Card basics ---------------------------- */
const RANKS = ["3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A", "2"];
const SUITS = ["♠", "♣", "♦", "♥"]; // low → high
const rankOf = (c) => c >> 2;
const suitOf = (c) => c & 3;
const isRed = (c) => suitOf(c) >= 2;
const cardName = (c) => RANKS[rankOf(c)] + SUITS[suitOf(c)];
const sortCards = (a) => [...a].sort((x, y) => x - y);
const shuffle = (a) => {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
};
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const money = (n) => (n < 0 ? "-$" : "$") + Math.abs(Math.round(n)).toLocaleString();
const ordinal = (n) => n + (["th", "st", "nd", "rd"][n] || "th");

/* ----------------------------- Settings ------------------------------ */
const SAVE_KEY = "tienlen_save_v1";
const DIFFS = {
  easy: { label: "Easy", mult: 1, color: "var(--easy)" },
  medium: { label: "Medium", mult: 1.5, color: "var(--med)" },
  hard: { label: "Hard", mult: 2, color: "var(--hard)" },
  // Extra Hard bots think ahead like the Hint button: hundreds of simulated futures per move (fair play: they never see your cards)
  extreme: { label: "Extra Hard", mult: 3, color: "#c084fc" },
};
const STAKES = [25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000, 100000, 250000, 500000, 1000000];
// Game modes (available in Single Player, Pass & Play and Online)
const VARIANTS = {
  classic: { name: "Classic", icon: "♠", desc: "Standard rules · 13 cards each" },
  sudden: { name: "Sudden Death", icon: "☠", desc: "First player out wins — everyone else loses" },
  frenzy: { name: "Chop Frenzy", icon: "✦", desc: "Triples are chops too · chop bonus ×2" },
  quick: { name: "Quick Deal", icon: "⚡", desc: "Only 8 cards each — fast & swingy" },
  pure: { name: "Pure Play", icon: "◇", desc: "No chops at all — 2s rule the table" },
  nomercy: { name: "No Mercy", icon: "⚔", desc: "You can't pass if you can beat it" },
  count: { name: "Card Count", icon: "✚", desc: "Ends at first out · pay per card left, 2s cost triple" },
  open: { name: "Open Hands", icon: "◉", desc: "Every hand is face up — pure skill" },
};
const VARIANT_ORDER = ["classic", "sudden", "frenzy", "quick", "pure", "nomercy", "count", "open"];
// modes where the game stops as soon as someone goes out
const firstOutEnds = (v) => v === "sudden" || v === "count";
// Card Count: each loser pays for every card left (a 2 counts as three), up to 1.5× the stake; the winner collects
const countUnits = (hand) => hand.length + 2 * hand.filter((c) => rankOf(c) === 12).length;
function countNets(players, stake, diff) {
  // forfeiting pays the maximum
  const pay = players.map((q) => (q.place === 1 ? 0 : Math.round(stake * (q.forfeit ? 1.5 : Math.min(1.5, countUnits(q.hand) / 10)))));
  const pot = pay.reduce((a, x) => a + x, 0);
  return players.map((q, i) => (q.place === 1 ? Math.round(pot * DIFFS[diff].mult) : -pay[i]));
}
const CLOCKS = [0, 20, 10];
const clockName = (c) => (c ? `${c}s shot clock` : "No clock");
const DEFAULT_RULES = { variant: "classic", clock: 0 };
// Online pot split by finishing place
const ONLINE_SPLIT = { 2: [1, 0], 3: [0.7, 0.3, 0], 4: [0.6, 0.3, 0.1, 0] };
const CUPS = [
  { id: "rookie", name: "Ivory Invitational", icon: "I", entry: 5000, prize: 30000, games: 3, diff: "easy", color: "#efe6cf" },
  { id: "bronze", name: "Bronze Classic", icon: "II", entry: 20000, prize: 125000, games: 5, diff: "medium", color: "#c98a4b" },
  { id: "silver", name: "Silver Masters", icon: "III", entry: 75000, prize: 480000, games: 5, diff: "medium", color: "#d7dde4" },
  { id: "gold", name: "Gold Grand Prix", icon: "IV", entry: 250000, prize: 1750000, games: 7, diff: "hard", color: "#e9c45a" },
  { id: "diamond", name: "Diamond Royale", icon: "V", entry: 1000000, prize: 7500000, games: 9, diff: "hard", color: "#bfe9f2" },
  { id: "obsidian", name: "Obsidian Crown", icon: "VI", entry: 5000000, prize: 40000000, games: 9, diff: "extreme", color: "#c9a2ff" },
];
const POINTS = [5, 3, 1, 0];
const TIERS = [
  { min: 0, name: "Member" },
  { min: 2500, name: "Gold Member" },
  { min: 10000, name: "Platinum Member" },
  { min: 50000, name: "Black Card" },
  { min: 250000, name: "Royal Patron" },
];
const tierOf = (m) => [...TIERS].reverse().find((t) => m >= t.min).name;
const BOT_NAMES = ["Lan", "Minh", "Bảo", "Hoa", "Tuấn", "Linh", "Khoa", "Mai", "Đức", "Vy", "Quang", "Thảo", "Huy", "Ngọc"];
const AVATARS = ["🐯", "🐉", "🦊", "🐼", "🦁", "🐵", "🐸", "🦉", "🐺", "🐲", "🦄", "🐻"];
const FRIEND_AVATARS = ["😎", "🤠", "🥳", "🤓"];

function netForPlace(place, n, stake, diff, variant) {
  const win = Math.round(stake * (n - 1) * DIFFS[diff].mult);
  if (place === 1) return win;
  if (firstOutEnds(variant)) return -stake; // winner takes all (Card Count settles per card, see countNets)
  if (place === n) return -stake;
  if (n === 4 && place === 2) return Math.round(stake * 0.5);
  if (n === 4 && place === 3) return -Math.round(stake * 0.5);
  return 0; // 2nd of 3
}


/* ------------------------------ Themes ------------------------------- */
const GF = (q) => `https://fonts.googleapis.com/css2?${q}&display=swap`;
const CUP_EMOJI = ["🎖️", "🥉", "🥈", "🥇", "💎", "👑"];
const HR_LABELS = {
  single: "The High Table", singleSub: "Single player · stakes against the house",
  tour: "Grand Tournaments", tourSub: "Invitational cups with grand purses",
  friends: "Private Salon", friendsSub: "Versus friends · pass & play on one device",
  stats: "Ledger", rules: "House Rules", settings: "Settings", help: "Rules",
  icons: ["♠", "♛", "♥"], tagline: "The Thirteen Club", wm: "The Thirteen Club",
  pause: "Intermission", win: "Victory", champion: "Champion", handWon: "Hand Won",
  footer: "Members only · Progress is kept on this device",
  buyIn: "Buy in", invite: "Invitation", purse: "Purse",
  pass: "Pass", hint: "Hint", play: "Play", startTurn: "Start Turn",
  handoff: (n) => `Kindly pass the device to ${n}. Others, avert your eyes.`,
  cups: ["Ivory Invitational", "Bronze Classic", "Silver Masters", "Gold Grand Prix", "Diamond Royale"],
};
const THEMES = {
  classic: {
    id: "classic", name: "Classic", desc: "The original bright felt & blue buttons", emoji: true, cupEmoji: true,
    fonts: null,
    labels: {
      ...HR_LABELS,
      single: "Single Player", singleSub: "Play the computer for cash",
      tour: "Tournament Cups", tourSub: "Multi-game cups with big prizes",
      friends: "Versus a Friend", friendsSub: "Pass-and-play on one device",
      stats: "📊 Stats", rules: "📖 How to Play", settings: "⚙️", help: "❓",
      icons: ["🤖", "🏆", "👥"], tagline: "Tiến Lên · Thirteen", wm: "",
      pause: "Paused", win: "YOU WIN! 🏆", champion: "CHAMPION! 🏆", handWon: "Game won! 🎉",
      footer: "Progress saves automatically on this device",
      buyIn: "Enter", invite: "Locked", purse: "Prize",
      handoff: (n) => `Pass the device to ${n}. Everyone else, look away! 🙈`,
      cups: ["Rookie Cup", "Bronze Cup", "Silver Cup", "Gold Cup", "Diamond Cup"],
    },
    vars: `--bg:#050a14;--menu:radial-gradient(circle at 50% -10%,#1e3a5f 0%,#0f1e33 45%,#070d18 100%);--felt:radial-gradient(ellipse at 50% 42%,#21865a 0%,#156b43 42%,#0b4028 100%);
--fd:ui-rounded,"SF Pro Rounded",system-ui,-apple-system,Segoe UI,Roboto,sans-serif;--fb:var(--fd);--fs:var(--fd);--fss:normal;--fc:var(--fd);--fdw:900;--tls:1px;--bls:0;--lls:1.5px;
--ink:#f8fafc;--ink2:#cbd5e1;--mute:#94a3b8;--mute2:#64748b;--pos:#86efac;--neg:#fca5a5;--accent:#fbbf24;--accent2:#fde68a;
--foil:linear-gradient(180deg,#fbbf24,#d97706);--title:linear-gradient(180deg,#fde68a,#f59e0b);--on-foil:#1c1917;--foil-line:transparent;--foil-ts:none;--gold-sh:0 4px 0 #92400e,0 6px 14px rgba(0,0,0,.35);--tsh:drop-shadow(0 3px 0 #7c2d12);
--line:rgba(148,163,184,.25);--line2:rgba(255,255,255,.12);--glow:rgba(251,191,36,.25);--glow2:#fbbf24;
--btn:linear-gradient(180deg,#3b82f6,#1d4ed8);--btn-ink:#fff;--btn-line:transparent;--btn-sh:0 4px 0 #1e3a8a,0 6px 14px rgba(0,0,0,.35);--ghost:rgba(255,255,255,.1);
--b-ok:linear-gradient(180deg,#22c55e,#15803d);--b-ok-ink:#fff;--b-bad:linear-gradient(180deg,#ef4444,#b91c1c);--b-bad-ink:#fff;--b-alt:linear-gradient(180deg,#a855f7,#7e22ce);--b-alt-ink:#fff;
--r:14px;--r2:12px;--rp:18px;--rb:10px;--rc:7px;
--surf:rgba(15,23,42,.72);--panel-sh:none;--surf2:rgba(255,255,255,.06);--chip-on:rgba(251,191,36,.18);--top:rgba(0,0,0,.25);--cash-bg:rgba(0,0,0,.35);--coin:linear-gradient(180deg,#fde68a,#f59e0b);--input:rgba(0,0,0,.3);
--card:linear-gradient(160deg,#fff,#f1f5f9);--card-line:#cbd5e1;--card-sh:0 1px 0 #cbd5e1,0 3px 8px rgba(0,0,0,.35);--card-sel:0 0 0 3px #fbbf24,0 8px 16px rgba(0,0,0,.45);--red:#dc2626;--blk:#0f172a;
--back:repeating-linear-gradient(45deg,#b91c1c 0 4px,#991b1b 4px 8px);--back-line:#fff;--back-sh:0 3px 8px rgba(0,0,0,.35);
--av-bg:rgba(0,0,0,.35);--av-line:rgba(255,255,255,.2);--av-ink:#fff;--av-sh:none;
--cnt-bg:rgba(0,0,0,.4);--warn:#dc2626;--bub:#fff;--bub-ink:#0f172a;--bub-line:transparent;--bubp:#64748b;
--rail:none;--wm:rgba(255,255,255,.25);--st-sh:0 2px 4px rgba(0,0,0,.6);--hw:transparent;--notice:#a7f3d0;
--ov:rgba(2,6,23,.78);--modal:linear-gradient(180deg,#1e293b,#0f172a);--modal-sh:0 20px 50px rgba(0,0,0,.6);--ho:linear-gradient(180deg,rgba(2,6,23,.6),rgba(2,6,23,.97) 25%);
--easy:#4ade80;--med:#facc15;--hard:#f87171;--deco-o:.06;--mi-line:transparent`,
    extra: `.t-classic .btn{font-weight:800;font-size:16px;border:none}.t-classic .btn.sm{font-size:14px}
.t-classic .btn.green{box-shadow:0 4px 0 #14532d,0 6px 14px rgba(0,0,0,.35)}.t-classic .btn.red{box-shadow:0 4px 0 #7f1d1d,0 6px 14px rgba(0,0,0,.35)}.t-classic .btn.purple{box-shadow:0 4px 0 #4c1d95,0 6px 14px rgba(0,0,0,.35)}.t-classic .btn.ghost{box-shadow:none;border:1px solid rgba(255,255,255,.18)}
.t-classic .menu-btn .mi{transform:none;border:none;background:none;width:auto;height:auto;font-size:28px}.t-classic .menu-btn .mi i{transform:none}.t-classic .menu-btn small{font-size:12px}
.t-classic .chip{border-width:2px;font-weight:800}.t-classic .lbl{color:#94a3b8}.t-classic .sub{font-size:13px;letter-spacing:3px;text-transform:uppercase;color:#94a3b8}.t-classic .rule{display:none}.t-classic .title{font-size:44px}
.t-classic .ring{border:2px dashed rgba(255,255,255,.12)}.t-classic .ring::after{display:none}.t-classic .notice{font-size:12px;font-weight:700}.t-classic .by{font-size:11px;font-weight:800;color:#d1fae5}
.t-classic .cnt{border:none;color:#fff}.t-classic .mtitle{letter-spacing:0}.t-classic .tier{letter-spacing:1px}.t-classic .status{color:#fef3c7;letter-spacing:0}.t-classic .bubble.pass{color:#fff;font-style:normal}
.t-classic .card.back{border-width:2px}.t-classic .cash{color:#86efac;border-color:rgba(134,239,172,.3)}.t-classic .deco:nth-child(2),.t-classic .deco:nth-child(3){color:#ef4444}.t-classic .deco{color:#fff}`,
    swatch: ["#156b43", "#3b82f6", "#fbbf24"],
  },
  highroller: {
    id: "highroller", name: "High Roller", desc: "Black lacquer, gold leaf & emerald felt", labels: HR_LABELS,
    fonts: GF("family=Cinzel:wght@500;700;900&family=Cormorant+Garamond:ital,wght@0,500;0,600;1,500;1,600&family=Montserrat:wght@500;600;700;800"),
    vars: "", extra: "",
  },
  tet: {
    id: "tet", name: "Tết Lantern", desc: "Vietnamese New Year · red lacquer, gold coins & lanterns", deco: ["🏮", "🌼", "🏮", "🌸"],
    fonts: GF("family=Playfair+Display:ital,wght@0,700;0,900;1,600&family=Be+Vietnam+Pro:wght@500;600;700;800"),
    labels: {
      ...HR_LABELS,
      single: "Chơi Đơn", singleSub: "Single player · đấu với máy",
      tour: "Giải Đấu", tourSub: "Tournament cups · giải thưởng lớn",
      friends: "Chơi Cùng Bạn", friendsSub: "Pass & play · chuyền máy cho bạn",
      stats: "Thành Tích", rules: "Luật Chơi", settings: "Cài Đặt", help: "Luật",
      icons: ["🏮", "🐉", "🧧"], tagline: "Chúc Mừng Năm Mới", wm: "Phúc · Lộc · Thọ",
      pause: "Tạm Dừng", win: "Thắng Rồi!", champion: "Vô Địch!", handWon: "Thắng Ván!",
      footer: "Tiến độ được lưu trên thiết bị này",
      buyIn: "Vào", invite: "Khóa", purse: "Thưởng",
      pass: "Bỏ Lượt", hint: "Gợi Ý", play: "Đánh", startTurn: "Bắt Đầu",
      handoff: (n) => `Chuyền máy cho ${n}. Người khác đừng nhìn nhé!`,
      cups: ["Cúp Hoa Sen", "Cúp Tre Xanh", "Cúp Rồng Bạc", "Cúp Rồng Vàng", "Cúp Phượng Hoàng"],
    },
    vars: `--bg:#2a0103;--menu:radial-gradient(ellipse at 50% 0%,rgba(255,201,60,.25),transparent 55%),radial-gradient(circle at 20px 20px,rgba(255,215,0,.09) 0 7px,transparent 8px) 0 0/40px 40px,linear-gradient(180deg,#a10e14,#6a060a 70%,#3d0205);
--felt:radial-gradient(circle at 15px 15px,rgba(255,215,0,.06) 0 4px,transparent 5px) 0 0/30px 30px,radial-gradient(ellipse at 50% 45%,#c8161d 0%,#930b11 45%,#4d0306 100%);
--fd:"Playfair Display",Georgia,serif;--fb:"Be Vietnam Pro",system-ui,sans-serif;--fs:"Playfair Display",Georgia,serif;--fss:italic;--fc:"Playfair Display",Georgia,serif;--fdw:900;--tls:2px;--bls:.5px;--lls:2px;
--ink:#fff6e0;--ink2:#f7d9a8;--mute:#f0bf8e;--mute2:#c48e66;--pos:#ffe27a;--neg:#ffd0c0;--accent:#ffc93c;--accent2:#ffe9a8;
--foil:linear-gradient(135deg,#b8860b,#ffd700 30%,#fff1a8 45%,#f4b400 65%,#a86b00);--title:var(--foil);--on-foil:#6a0000;--foil-line:#fff1a8;--foil-ts:0 1px 0 rgba(255,255,255,.4);--gold-sh:0 0 0 1px #7a4a00,0 6px 18px rgba(0,0,0,.45);--tsh:drop-shadow(0 3px 0 #5a0000) drop-shadow(0 0 16px rgba(255,201,60,.35));
--line:rgba(255,201,60,.65);--line2:rgba(255,201,60,.3);--glow:rgba(255,201,60,.32);--glow2:#ffd700;
--btn:linear-gradient(180deg,#b3141c,#6b070c);--btn-ink:#ffe9a8;--btn-line:rgba(255,201,60,.75);--btn-sh:inset 0 1px 0 rgba(255,220,150,.3),0 6px 14px rgba(0,0,0,.4);--ghost:rgba(0,0,0,.22);
--b-ok:linear-gradient(180deg,#1f7a52,#0d4a30);--b-ok-ink:#fff1c4;--b-bad:linear-gradient(180deg,#3a1a10,#1a0905);--b-bad-ink:#ffe9a8;--b-alt:linear-gradient(180deg,#e0661b,#8a3208);--b-alt-ink:#fff1c4;
--r:10px;--r2:10px;--rp:14px;--rb:8px;--rc:7px;
--surf:linear-gradient(180deg,rgba(120,8,12,.94),rgba(62,3,6,.96));--panel-sh:inset 0 0 0 4px rgba(0,0,0,.2),inset 0 0 0 5px rgba(255,201,60,.25),0 10px 26px rgba(0,0,0,.4);--surf2:rgba(0,0,0,.22);--chip-on:rgba(255,201,60,.2);--top:linear-gradient(180deg,#6d0709,rgba(90,4,7,.85));--cash-bg:rgba(60,2,5,.7);--coin:var(--foil);--input:rgba(0,0,0,.3);
--card:linear-gradient(160deg,#fffdf2,#fbf0d4);--card-line:#e7c98a;--card-sh:inset 0 0 0 3px #fffdf2,inset 0 0 0 4px rgba(200,16,46,.35),0 4px 10px rgba(0,0,0,.45);--card-sel:inset 0 0 0 3px #fffdf2,inset 0 0 0 4px rgba(200,16,46,.6),0 0 0 2px #ffd700,0 0 18px rgba(255,215,0,.7),0 10px 18px rgba(0,0,0,.5);--red:#c8102e;--blk:#2b1a0e;
--back:radial-gradient(circle at 50% 50%,#ffd700 0 12%,#a86b00 12.5% 14%,#ffd700 14.5% 18%,transparent 19%),radial-gradient(circle,rgba(255,215,0,.35) 0 1.5px,transparent 2px) 0 0/8px 8px,linear-gradient(160deg,#d0141c,#8a0a0f);--back-line:#ffd700;--back-sh:inset 0 0 0 3px #8a0a0f,inset 0 0 0 4px rgba(255,215,0,.8),0 4px 10px rgba(0,0,0,.45);
--av-bg:radial-gradient(circle at 35% 30%,#fff1a8,#f4b400 55%,#a86b00);--av-line:#fff1a8;--av-ink:#8a0000;--av-sh:inset 0 0 0 3px rgba(138,0,0,.25),0 4px 10px rgba(0,0,0,.45);
--cnt-bg:rgba(60,2,5,.7);--warn:#e0661b;--bub:#fff6e0;--bub-ink:#6a0000;--bub-line:#ffc93c;--bubp:rgba(0,0,0,.3);
--rail:0 0 0 3px #ffd700,0 0 0 7px #5a0306,0 0 0 8px #ffc93c,0 0 26px rgba(0,0,0,.5),inset 0 0 40px rgba(0,0,0,.4);
--wm:rgba(255,215,0,.22);--st-sh:0 2px 6px rgba(60,0,0,.9);--hw:rgba(60,2,5,.4);--notice:#ffe9a8;
--ov:radial-gradient(ellipse at 50% 40%,rgba(80,4,8,.75),rgba(30,1,3,.94));--modal:linear-gradient(180deg,#8f0b11,#4d0306);--modal-sh:inset 0 0 0 5px #4d0306,inset 0 0 0 6px rgba(255,215,0,.45),0 30px 60px rgba(0,0,0,.7);--ho:linear-gradient(180deg,rgba(60,2,5,.55),rgba(50,2,4,.98) 25%);
--easy:#a7f3c0;--med:#ffe27a;--hard:#ffb3a6;--deco-o:.2;--mi-line:rgba(255,215,0,.7)`,
    extra: `.t-tet .menu-btn .mi{font-size:20px}`,
  },
  neon: {
    id: "neon", name: "Neon Vegas", desc: "Synthwave strip · magenta & cyan glow",
    fonts: GF("family=Orbitron:wght@600;800;900&family=Rajdhani:wght@500;600;700"),
    labels: {
      ...HR_LABELS,
      single: "Solo Run", singleSub: "Single player vs the AI",
      tour: "Neon Circuit", tourSub: "Tournament cups · huge jackpots",
      friends: "Versus Mode", friendsSub: "Pass & play on one device",
      stats: "Stats", rules: "Rules", settings: "Settings", help: "Rules",
      icons: ["▶", "♛", "⚔"], tagline: "Thirteen // After Dark", wm: "insert coin",
      pause: "Paused", win: "WINNER", champion: "CHAMPION", handWon: "ROUND WON",
      footer: "Progress auto-saves on this device",
      buyIn: "Enter", invite: "Locked", purse: "Jackpot", startTurn: "Start Turn",
      handoff: (n) => `Hand the device to ${n}. No peeking!`,
      cups: ["Pixel Cup", "Bronze Circuit", "Chrome Cup", "Gold Rush", "Diamond Overdrive"],
    },
    vars: `--bg:#04000b;--menu:radial-gradient(ellipse at 50% 0%,rgba(255,43,214,.3),transparent 55%),linear-gradient(180deg,transparent 60%,rgba(125,249,255,.08)),repeating-linear-gradient(90deg,rgba(255,43,214,.08) 0 1px,transparent 1px 36px),repeating-linear-gradient(0deg,rgba(125,249,255,.06) 0 1px,transparent 1px 36px),linear-gradient(180deg,#0a0018,#14002b 50%,#05000c);
--felt:repeating-linear-gradient(90deg,rgba(125,249,255,.04) 0 1px,transparent 1px 28px),repeating-linear-gradient(0deg,rgba(125,249,255,.04) 0 1px,transparent 1px 28px),radial-gradient(ellipse at 50% 45%,#2a0f55 0%,#12062b 55%,#05010d 100%);
--fd:Orbitron,system-ui,sans-serif;--fb:Rajdhani,system-ui,sans-serif;--fs:Rajdhani,system-ui,sans-serif;--fss:normal;--fc:Orbitron,system-ui,sans-serif;--fdw:900;--tls:3px;--bls:2px;--lls:3px;
--ink:#f5f3ff;--ink2:#c4b5fd;--mute:#9a8fc8;--mute2:#6b6090;--pos:#5eead4;--neg:#fb7185;--accent:#ff2bd6;--accent2:#7df9ff;
--foil:linear-gradient(90deg,#ff2bd6,#b14bff 50%,#7df9ff);--title:linear-gradient(180deg,#fff 0%,#ffb3f2 35%,#ff2bd6 60%,#7df9ff 100%);--on-foil:#0a0018;--foil-line:#fff;--foil-ts:none;--gold-sh:0 0 18px rgba(255,43,214,.55),0 0 0 1px #fff;--tsh:drop-shadow(0 0 10px rgba(255,43,214,.8)) drop-shadow(0 0 22px rgba(125,249,255,.4));
--line:rgba(125,249,255,.55);--line2:rgba(125,249,255,.22);--glow:rgba(255,43,214,.35);--glow2:#ff2bd6;
--btn:rgba(10,0,24,.65);--btn-ink:#7df9ff;--btn-line:#7df9ff;--btn-sh:0 0 12px rgba(125,249,255,.3),inset 0 0 12px rgba(125,249,255,.12);--ghost:rgba(10,0,24,.5);
--b-ok:linear-gradient(180deg,#00c9a0,#006b55);--b-ok-ink:#eafffb;--b-bad:linear-gradient(180deg,#ff2b6d,#8a0b33);--b-bad-ink:#fff;--b-alt:linear-gradient(180deg,#8b5cf6,#3b0a8a);--b-alt-ink:#fff;
--r:8px;--r2:8px;--rp:12px;--rb:6px;--rc:7px;
--surf:rgba(14,5,34,.9);--panel-sh:0 0 0 1px rgba(255,43,214,.25),0 0 24px rgba(255,43,214,.15);--surf2:rgba(125,249,255,.05);--chip-on:rgba(255,43,214,.15);--top:rgba(10,0,24,.85);--cash-bg:rgba(10,0,24,.8);--coin:radial-gradient(circle,#7df9ff,#ff2bd6);--input:rgba(10,0,24,.7);
--card:#fbfaff;--card-line:#e2dcff;--card-sh:0 0 0 1px rgba(255,255,255,.4),0 0 12px rgba(125,249,255,.25),0 4px 10px rgba(0,0,0,.5);--card-sel:0 0 0 2px #ff2bd6,0 0 22px #ff2bd6,0 10px 18px rgba(0,0,0,.5);--red:#e1006a;--blk:#14002b;
--back:repeating-linear-gradient(0deg,rgba(255,255,255,.12) 0 1px,transparent 1px 5px),linear-gradient(135deg,#ff2bd6,#7c3aed 50%,#00d4ff);--back-line:#fff;--back-sh:inset 0 0 0 3px rgba(10,0,24,.5),0 0 10px rgba(255,43,214,.5);
--av-bg:#0a0018;--av-line:#7df9ff;--av-ink:#7df9ff;--av-sh:0 0 12px rgba(125,249,255,.45),inset 0 0 10px rgba(125,249,255,.25);
--cnt-bg:rgba(10,0,24,.7);--warn:#ff2b6d;--bub:#7df9ff;--bub-ink:#0a0018;--bub-line:#fff;--bubp:rgba(10,0,24,.7);
--rail:0 0 0 2px #ff2bd6,0 0 16px #ff2bd6,inset 0 0 22px rgba(255,43,214,.45),0 0 0 7px rgba(125,249,255,.12);
--wm:rgba(125,249,255,.2);--st-sh:0 0 10px rgba(125,249,255,.8);--hw:rgba(10,0,24,.5);--notice:#c4b5fd;
--ov:rgba(4,0,11,.85);--modal:linear-gradient(180deg,#160634,#07021a);--modal-sh:0 0 0 1px #ff2bd6,0 0 30px rgba(255,43,214,.4),0 30px 60px rgba(0,0,0,.8);--ho:linear-gradient(180deg,rgba(4,0,11,.55),rgba(4,0,11,.98) 25%);
--easy:#5eead4;--med:#fde047;--hard:#fb7185;--deco-o:.07;--mi-line:#ff2bd6`,
    extra: `.t-neon .status,.t-neon .lbl{text-shadow:0 0 10px currentColor}.t-neon .deco{color:#7df9ff}.t-neon .cnt.warn{color:#fff}`,
  },
  paper: {
    id: "paper", name: "Ink & Paper", desc: "Calm, light & minimal · rice paper with a red seal",
    fonts: GF("family=Noto+Serif:ital,wght@0,400;0,700;0,900;1,400&family=Noto+Sans:wght@400;500;600;700"),
    labels: {
      ...HR_LABELS,
      single: "Solo", singleSub: "A quiet game against the computer",
      tour: "Tournaments", tourSub: "A series of games for a prize",
      friends: "With Friends", friendsSub: "Pass the device around the table",
      stats: "Record", rules: "Rules", settings: "Settings", help: "Rules",
      icons: ["♤", "♢", "♡"], tagline: "a quiet game of thirteen", wm: "",
      pause: "Paused", win: "Well played", champion: "Champion", handWon: "Game won",
      footer: "Saved quietly on this device",
      buyIn: "Enter", invite: "Locked", purse: "Prize",
      handoff: (n) => `Please pass the device to ${n}.`,
      cups: ["First Snow", "Bamboo Cup", "Silver Moon", "Golden Leaf", "Diamond Dew"],
    },
    vars: `--bg:#e6e0d2;--menu:repeating-linear-gradient(0deg,rgba(0,0,0,.012) 0 1px,transparent 1px 3px),radial-gradient(ellipse at 50% 0%,#fbf8f0,#f1ebdd 70%,#e7e0cf);
--felt:repeating-linear-gradient(90deg,rgba(0,0,0,.015) 0 1px,transparent 1px 4px),radial-gradient(ellipse at 50% 45%,#eef0e4 0%,#dfe3d0 60%,#cfd5bd 100%);
--fd:"Noto Serif",Georgia,serif;--fb:"Noto Sans",system-ui,sans-serif;--fs:"Noto Serif",Georgia,serif;--fss:italic;--fc:"Noto Serif",Georgia,serif;--fdw:700;--tls:6px;--bls:1px;--lls:2.5px;
--ink:#1d1b16;--ink2:#3d3a33;--mute:#6f6858;--mute2:#9c9584;--pos:#2f6b3a;--neg:#a3242b;--accent:#b3261e;--accent2:#1d1b16;
--foil:#1d1b16;--title:linear-gradient(#1d1b16,#1d1b16);--on-foil:#f8f4ea;--foil-line:#1d1b16;--foil-ts:none;--gold-sh:0 4px 12px rgba(0,0,0,.15);--tsh:none;
--line:rgba(29,27,22,.3);--line2:rgba(29,27,22,.14);--glow:rgba(179,38,30,.15);--glow2:rgba(179,38,30,.5);
--btn:#fbf8f0;--btn-ink:#1d1b16;--btn-line:rgba(29,27,22,.35);--btn-sh:0 2px 0 rgba(29,27,22,.12);--ghost:transparent;
--b-ok:#3f6b4a;--b-ok-ink:#f8f4ea;--b-bad:#b3261e;--b-bad-ink:#f8f4ea;--b-alt:#3d4a66;--b-alt-ink:#f8f4ea;
--r:2px;--r2:2px;--rp:3px;--rb:2px;--rc:4px;
--surf:#fbf8f0;--panel-sh:0 1px 0 rgba(29,27,22,.08),0 8px 24px rgba(29,27,22,.06);--surf2:#f6f1e5;--chip-on:#fff;--top:rgba(247,243,233,.92);--cash-bg:#fbf8f0;--coin:#b3261e;--input:#fffdf8;
--card:#fffdf8;--card-line:#d8d0bd;--card-sh:0 1px 0 #d8d0bd,0 3px 8px rgba(29,27,22,.12);--card-sel:0 0 0 2px #b3261e,0 8px 16px rgba(29,27,22,.18);--red:#b3261e;--blk:#1d1b16;
--back:radial-gradient(circle at 50% 50%,#b3261e 0 15%,transparent 16%),repeating-linear-gradient(0deg,rgba(255,255,255,.06) 0 1px,transparent 1px 4px),#26241e;--back-line:#26241e;--back-sh:inset 0 0 0 3px #26241e,inset 0 0 0 4px rgba(248,244,234,.5),0 3px 8px rgba(0,0,0,.2);
--av-bg:#fbf8f0;--av-line:#1d1b16;--av-ink:#1d1b16;--av-sh:0 2px 6px rgba(29,27,22,.1);
--cnt-bg:#fbf8f0;--warn:#b3261e;--bub:#1d1b16;--bub-ink:#f8f4ea;--bub-line:#1d1b16;--bubp:transparent;
--rail:0 0 0 1.5px rgba(29,27,22,.65),inset 0 0 30px rgba(0,0,0,.05);
--wm:rgba(29,27,22,.12);--st-sh:none;--hw:rgba(29,27,22,.04);--notice:#6f6858;
--ov:rgba(240,235,224,.86);--modal:#fbf8f0;--modal-sh:0 0 0 4px #fbf8f0,0 0 0 5px rgba(29,27,22,.25),0 24px 50px rgba(29,27,22,.2);--ho:linear-gradient(180deg,rgba(240,235,224,.6),rgba(244,239,228,.98) 25%);
--badge:#b3261e;--badge-ink:#fff;--me-bg:#b3261e;--me-ink:#fff;--me-line:#b3261e;--easy:#2f6b3a;--med:#8a6a00;--hard:#a3242b;--deco-o:.04;--mi-line:rgba(29,27,22,.5)`,
    extra: `.t-paper .notice,.t-paper .status{background:rgba(255,255,255,.75)}.t-paper .tl-app{box-shadow:0 0 60px rgba(0,0,0,.25)}.t-paper .cupname{color:#1d1b16!important}.t-paper .seat.active .av,.t-paper .av.on{border-color:#b3261e}.t-paper .cnt{color:#1d1b16}.t-paper .lbl{color:#b3261e}.t-paper .chip.on{color:#1d1b16}.t-paper .menu-btn .mi{background:transparent}.t-paper .tprev.on{border-color:#1d1b16}`,
  },
  saloon: {
    id: "saloon", name: "Wild West Saloon", desc: "Dark timber, brass & worn green baize",
    fonts: GF("family=Rye&family=Roboto+Slab:wght@400;500;700;800"),
    labels: {
      ...HR_LABELS,
      single: "Saloon Table", singleSub: "Single player · beat the house",
      tour: "Frontier Cups", tourSub: "Tournaments for big bounties",
      friends: "Showdown", friendsSub: "Pass & play with your posse",
      stats: "Ledger", rules: "House Rules", settings: "Settings", help: "Rules",
      icons: ["♠", "★", "♣"], tagline: "Est. 1889 · Thirteen", wm: "card room",
      pause: "Hold Up", win: "Winner, Winner", champion: "Top Gun", handWon: "Hand Won",
      footer: "Your winnings are locked in the safe on this device",
      buyIn: "Buy in", invite: "Locked", purse: "Bounty",
      handoff: (n) => `Pass the deck to ${n}, partner. No peekin'!`,
      cups: ["Tumbleweed Cup", "Copper Creek", "Silver Dollar", "Gold Rush Open", "Diamond Spur"],
    },
    vars: `--bg:#160c05;--menu:radial-gradient(ellipse at 50% 30%,transparent 30%,rgba(0,0,0,.6) 100%),repeating-linear-gradient(90deg,#3b2314 0 2px,#4a2c19 2px 44px,#3f2516 44px 46px,#53321c 46px 92px);
--felt:radial-gradient(ellipse at 50% 45%,rgba(255,255,255,.06),transparent 50%),radial-gradient(ellipse at 50% 45%,#3f7a68 0%,#2b574a 50%,#13291f 100%);
--fd:Rye,Georgia,serif;--fb:"Roboto Slab",Georgia,serif;--fs:"Roboto Slab",Georgia,serif;--fss:normal;--fc:"Roboto Slab",Georgia,serif;--fdw:400;--tls:2px;--bls:1px;--lls:2px;
--ink:#f6e7c8;--ink2:#e2cfa6;--mute:#c4a77c;--mute2:#8a7352;--pos:#c8e6a0;--neg:#ffab8f;--accent:#d9a441;--accent2:#f6e7c8;
--foil:linear-gradient(180deg,#f0cc84,#c08a35 60%,#8f5f1d);--title:linear-gradient(180deg,#fbeccc,#d9a441 70%,#a8742a);--on-foil:#2a1608;--foil-line:#fbeccc;--foil-ts:0 1px 0 rgba(255,255,255,.3);--gold-sh:0 4px 0 #5a3610,0 6px 14px rgba(0,0,0,.45);--tsh:drop-shadow(0 3px 0 #1f1005) drop-shadow(0 6px 10px rgba(0,0,0,.6));
--line:rgba(217,164,65,.6);--line2:rgba(217,164,65,.28);--glow:rgba(217,164,65,.3);--glow2:#f0cc84;
--btn:linear-gradient(180deg,#6b4226,#3e2414);--btn-ink:#f6e7c8;--btn-line:#a0702f;--btn-sh:inset 0 1px 0 rgba(255,220,170,.2),0 4px 0 #24140a,0 6px 12px rgba(0,0,0,.4);--ghost:rgba(0,0,0,.3);
--b-ok:linear-gradient(180deg,#4f7a3a,#2c4a1f);--b-ok-ink:#f6e7c8;--b-bad:linear-gradient(180deg,#9b2d1f,#5a160d);--b-bad-ink:#f6e7c8;--b-alt:linear-gradient(180deg,#7a4a2a,#3e2414);--b-alt-ink:#f6e7c8;
--r:6px;--r2:6px;--rp:8px;--rb:4px;--rc:6px;
--surf:linear-gradient(180deg,rgba(74,44,25,.95),rgba(40,23,12,.97));--panel-sh:inset 0 0 0 3px rgba(0,0,0,.3),inset 0 0 0 4px rgba(217,164,65,.25),0 10px 24px rgba(0,0,0,.5);--surf2:rgba(0,0,0,.28);--chip-on:rgba(217,164,65,.2);--top:linear-gradient(180deg,#2a1608,rgba(42,22,8,.85));--cash-bg:rgba(30,16,6,.8);--coin:var(--foil);--input:rgba(0,0,0,.35);
--card:linear-gradient(160deg,#fdf6e3,#f1e3bf);--card-line:#cdb07a;--card-sh:inset 0 0 0 3px #fdf6e3,inset 0 0 0 4px rgba(107,63,18,.35),0 4px 10px rgba(0,0,0,.5);--card-sel:inset 0 0 0 3px #fdf6e3,0 0 0 2px #f0cc84,0 0 16px rgba(240,204,132,.6),0 10px 18px rgba(0,0,0,.5);--red:#a8231a;--blk:#2a1608;
--back:repeating-linear-gradient(45deg,rgba(246,231,200,.35) 0 2px,transparent 2px 8px),repeating-linear-gradient(-45deg,rgba(246,231,200,.35) 0 2px,transparent 2px 8px),linear-gradient(160deg,#1f3d5c,#0f2236);--back-line:#f6e7c8;--back-sh:inset 0 0 0 3px #0f2236,inset 0 0 0 4px rgba(246,231,200,.7),0 4px 10px rgba(0,0,0,.5);
--av-bg:radial-gradient(circle at 35% 30%,#8a5a2b,#3e2414 75%);--av-line:#d9a441;--av-ink:#f6e7c8;--av-sh:inset 0 0 0 3px rgba(0,0,0,.3),0 4px 10px rgba(0,0,0,.5);
--cnt-bg:rgba(30,16,6,.75);--warn:#9b2d1f;--bub:#fdf6e3;--bub-ink:#2a1608;--bub-line:#a0702f;--bubp:rgba(0,0,0,.45);
--rail:0 0 0 4px #6b4226,0 0 0 7px #3e2414,0 0 0 8px #d9a441,0 0 26px rgba(0,0,0,.55),inset 0 0 40px rgba(0,0,0,.45);
--wm:rgba(246,231,200,.15);--st-sh:0 2px 6px rgba(0,0,0,.9);--hw:rgba(20,10,4,.4);--notice:#e2cfa6;
--ov:rgba(15,8,3,.86);--modal:linear-gradient(180deg,#4a2c19,#24140a);--modal-sh:inset 0 0 0 4px #24140a,inset 0 0 0 5px rgba(217,164,65,.4),0 30px 60px rgba(0,0,0,.8);--ho:linear-gradient(180deg,rgba(20,10,4,.55),rgba(26,14,6,.98) 25%);
--easy:#c8e6a0;--med:#f2c66d;--hard:#ff9e80;--deco-o:.07;--mi-line:#d9a441`,
    extra: `.t-saloon .title{font-size:46px}.t-saloon .tag,.t-saloon .tier{font-family:"Roboto Slab",serif;font-weight:800}`,
  },
  riviera: {
    id: "riviera", name: "Riviera Yacht Club", desc: "Navy & white stripes, coral & ocean-blue felt", deco: ["⚓", "♠", "⚓", "♦"],
    fonts: GF("family=Bodoni+Moda:ital,wght@0,600;0,800;1,500&family=Jost:wght@400;500;600;700"),
    labels: {
      ...HR_LABELS,
      single: "Club Table", singleSub: "Single player vs the house",
      tour: "Regatta Cups", tourSub: "Tournaments with grand trophies",
      friends: "Guest Table", friendsSub: "Pass & play on one device",
      stats: "Logbook", rules: "Club Rules", settings: "Settings", help: "Rules",
      icons: ["⚓", "⛵", "☼"], tagline: "Côte d'Azur · Thirteen", wm: "yacht club",
      pause: "Anchored", win: "Smooth Sailing", champion: "Commodore", handWon: "Race Won",
      footer: "Your logbook is kept aboard this device",
      buyIn: "Enter", invite: "Members", purse: "Trophy",
      handoff: (n) => `Pass the device to ${n}. Everyone else, eyes on the horizon.`,
      cups: ["Harbour Cup", "Bronze Regatta", "Silver Sail", "Golden Anchor", "Diamond Riviera"],
    },
    vars: `--bg:#06142a;--menu:repeating-linear-gradient(135deg,rgba(255,255,255,.025) 0 14px,transparent 14px 28px),radial-gradient(ellipse at 50% 0%,rgba(255,107,87,.18),transparent 55%),linear-gradient(180deg,#0b2545,#13315c 60%,#0b1d36);
--felt:radial-gradient(ellipse at 50% 40%,rgba(255,255,255,.1),transparent 45%),radial-gradient(ellipse at 50% 45%,#2180bd 0%,#145785 45%,#0a2f4d 100%);
--fd:"Bodoni Moda",Didot,Georgia,serif;--fb:Jost,system-ui,sans-serif;--fs:"Bodoni Moda",Didot,Georgia,serif;--fss:italic;--fc:"Bodoni Moda",Didot,Georgia,serif;--fdw:800;--tls:3px;--bls:1.5px;--lls:3px;
--ink:#fdfcf8;--ink2:#d6e2ee;--mute:#a9bdd2;--mute2:#6f87a0;--pos:#9ef0d0;--neg:#ffb3a3;--accent:#ff6b57;--accent2:#ffffff;
--foil:linear-gradient(180deg,#ffffff,#e6edf5);--title:linear-gradient(180deg,#ffffff,#dbe6f2);--on-foil:#0b2545;--foil-line:#fff;--foil-ts:none;--gold-sh:0 4px 0 #ff6b57,0 8px 18px rgba(0,0,0,.35);--tsh:drop-shadow(0 3px 0 #ff6b57) drop-shadow(0 8px 14px rgba(0,0,0,.4));
--line:rgba(255,255,255,.4);--line2:rgba(255,255,255,.16);--glow:rgba(255,107,87,.3);--glow2:#ff6b57;
--btn:rgba(255,255,255,.08);--btn-ink:#fff;--btn-line:rgba(255,255,255,.45);--btn-sh:0 6px 16px rgba(0,0,0,.3);--ghost:rgba(255,255,255,.04);
--b-ok:linear-gradient(180deg,#2bb3a0,#167a6c);--b-ok-ink:#fff;--b-bad:linear-gradient(180deg,#ff6b57,#c2412f);--b-bad-ink:#fff;--b-alt:linear-gradient(180deg,#3d5a99,#1f3566);--b-alt-ink:#fff;
--r:999px;--r2:999px;--rp:16px;--rb:999px;--rc:7px;
--surf:rgba(11,37,69,.9);--panel-sh:0 10px 30px rgba(0,0,0,.35);--surf2:rgba(255,255,255,.06);--chip-on:rgba(255,107,87,.18);--top:rgba(11,37,69,.92);--cash-bg:rgba(11,37,69,.85);--coin:radial-gradient(circle,#fff 0 30%,#ff6b57 32%);--input:rgba(0,0,0,.25);
--card:#ffffff;--card-line:#d6e0ea;--card-sh:inset 0 0 0 3px #fff,inset 0 0 0 4px rgba(11,37,69,.18),0 4px 10px rgba(0,0,0,.35);--card-sel:inset 0 0 0 3px #fff,0 0 0 2px #ff6b57,0 0 16px rgba(255,107,87,.6),0 10px 18px rgba(0,0,0,.4);--red:#e0412f;--blk:#0b2545;
--back:radial-gradient(circle at 50% 50%,#ff6b57 0 13%,#fff 13.5% 17%,transparent 17.5%),repeating-linear-gradient(0deg,#0b2545 0 5px,#fdfcf8 5px 10px);--back-line:#fff;--back-sh:inset 0 0 0 3px #fff,inset 0 0 0 4px #0b2545,0 4px 10px rgba(0,0,0,.4);
--av-bg:#fdfcf8;--av-line:#ff6b57;--av-ink:#0b2545;--av-sh:0 4px 10px rgba(0,0,0,.35);
--cnt-bg:rgba(11,37,69,.8);--warn:#ff6b57;--bub:#fff;--bub-ink:#0b2545;--bub-line:#fff;--bubp:rgba(11,37,69,.6);
--rail:0 0 0 3px #fdfcf8,0 0 0 6px #ff6b57,0 0 0 8px #fdfcf8,0 0 26px rgba(0,0,0,.4),inset 0 0 40px rgba(0,0,0,.3);
--wm:rgba(255,255,255,.18);--st-sh:0 2px 6px rgba(0,0,0,.6);--hw:rgba(6,20,42,.35);--notice:#d6e2ee;
--ov:rgba(6,20,42,.86);--modal:linear-gradient(180deg,#13315c,#0b2545);--modal-sh:0 0 0 1px rgba(255,255,255,.3),0 30px 60px rgba(0,0,0,.6);--ho:linear-gradient(180deg,rgba(6,20,42,.55),rgba(8,26,52,.98) 25%);
--easy:#9ef0d0;--med:#ffe08a;--hard:#ffb3a3;--deco-o:.06;--mi-line:rgba(255,255,255,.6)`,
    extra: `.t-riviera .deco{color:#fff}.t-riviera .lbl{color:#ff8a78}.t-riviera .pl{color:#ff8a78}.t-riviera .tier{color:#ff8a78}`,
  },
};
const THEME_ORDER = ["classic", "highroller", "tet", "neon", "paper", "saloon", "riviera"];
const THEME_BASE = "--badge:var(--foil);--badge-ink:var(--on-foil);--me-bg:var(--foil);--me-ink:var(--on-foil);--me-line:var(--foil-line);";
const THEME_CSS = THEME_ORDER.map((k) => { const t = THEMES[k]; return `.t-${k}{${THEME_BASE}${t.vars}}` + (t.extra || ""); }).join("\n");
const ThemeCtx = React.createContext(THEMES.highroller);
const cupName = (cup, theme) => theme.labels.cups[CUPS.indexOf(cup)] || cup.name;

/* ------------------------------ Combos ------------------------------- */
function bucket(cards) {
  const b = Array.from({ length: 13 }, () => []);
  sortCards(cards).forEach((c) => b[rankOf(c)].push(c));
  return b;
}
function kCombos(arr, k) {
  const out = [];
  const rec = (st, acc) => {
    if (acc.length === k) return void out.push(acc.slice());
    for (let i = st; i < arr.length; i++) {
      acc.push(arr[i]);
      rec(i + 1, acc);
      acc.pop();
    }
  };
  rec(0, []);
  return out;
}

export function classify(cards) {
  const c = sortCards(cards);
  const n = c.length;
  if (!n) return null;
  const r = c.map(rankOf);
  const top = c[n - 1];
  if (n === 1) return { type: "single", len: 1, top, cards: c };
  if (r.every((x) => x === r[0])) {
    if (n === 2) return { type: "pair", len: 2, top, cards: c };
    if (n === 3) return { type: "triple", len: 3, top, cards: c };
    if (n === 4) return { type: "quad", len: 4, top, cards: c };
  }
  if (r[n - 1] === 12) return null; // 2s never in runs
  if (n >= 3 && r.every((x, i) => x === r[0] + i)) return { type: "seq", len: n, top, cards: c };
  if (n >= 6 && n % 2 === 0) {
    let ok = true;
    for (let i = 0; i < n; i += 2) if (r[i] !== r[i + 1] || r[i] !== r[0] + i / 2) ok = false;
    if (ok) return { type: "dseq", len: n / 2, top, cards: c };
  }
  return null;
}

// Chops (bombs) = four of a kind, or 3+ consecutive pairs (e.g. 77-88-99).
// A chop beats ANY non-chop play. Between chops: 3 pairs < four of a kind < 4 pairs < 5 pairs < 6 pairs.
// The active table rules (set from the game state before any rules check)
let RULES = DEFAULT_RULES;
const useRules = (st) => { RULES = (st && st.rules) || DEFAULT_RULES; };
// Chop Frenzy: triples are chops too (the lowest kind of chop)
const isBombC = (c) => !!c && RULES.variant !== "pure" && (c.type === "quad" || c.type === "dseq" || (c.type === "triple" && RULES.variant === "frenzy"));
const bombRank = (c) => (c.type === "triple" ? 0 : c.type === "quad" ? 2 : c.len === 3 ? 1 : c.len);
export function beats(p, c) {
  if (!p) return false;
  if (!c) return true;
  if (p.type === c.type && p.len === c.len) return p.top > c.top;
  if (isBombC(p) && !isBombC(c)) return true;
  if (isBombC(p) && isBombC(c)) return bombRank(p) > bombRank(c);
  return false;
}
const isChop = (p, c) => c && beats(p, c) && (p.type !== c.type || p.len !== c.len);

function comboName(c) {
  if (!c) return "";
  const r = RANKS[rankOf(c.top)];
  const lo = RANKS[rankOf(c.cards[0])];
  switch (c.type) {
    case "single": return cardName(c.top);
    case "pair": return `Pair of ${r}s`;
    case "triple": return `Triple ${r}s` + (RULES.variant === "frenzy" ? " ✦" : "");
    case "quad": return `Four ${r}s ✦`;
    case "seq": return `Straight ${lo}→${r}`;
    case "dseq": return `${c.len} Pairs ${lo}→${r} ✦`;
    default: return "";
  }
}

export function generatePlays(hand) {
  const by = bucket(hand);
  const out = [];
  const add = (cs) => {
    const c = classify(cs);
    if (c) out.push(c);
  };
  sortCards(hand).forEach((c) => add([c]));
  for (let r = 0; r < 13; r++) for (let k = 2; k <= by[r].length; k++) kCombos(by[r], k).forEach(add);
  for (let s = 0; s <= 9; s++) {
    if (!by[s].length) continue;
    for (let e = s + 1; e <= 11; e++) {
      if (!by[e].length) break;
      if (e - s < 2) continue;
      const base = [];
      for (let r = s; r < e; r++) base.push(by[r][0]);
      by[e].forEach((t) => add([...base, t]));
    }
  }
  for (let s = 0; s <= 9; s++) {
    if (by[s].length < 2) continue;
    for (let e = s + 1; e <= 11; e++) {
      if (by[e].length < 2) break;
      if (e - s < 2) continue;
      const base = [];
      for (let r = s; r < e; r++) base.push(by[r][0], by[r][1]);
      kCombos(by[e], 2).forEach((pr) => add([...base, ...pr]));
    }
  }
  return out;
}

function instantWin(hand) {
  const by = bucket(hand);
  if (by[12].length === 4) return "Four 2s";
  if (by.slice(0, 12).every((b) => b.length)) return "Dragon (3 → A)";
  const pairs = by.reduce((s, b) => s + Math.floor(b.length / 2), 0);
  if (pairs >= 6) return "Six Pairs";
  return null;
}

/* --------------------------- AI: hand plan --------------------------- */
function takeRuns(cards, dbl) {
  let rest = [...cards];
  const groups = [];
  for (;;) {
    const by = bucket(rest);
    const need = dbl ? 2 : 1;
    const min = 3;
    let best = null, s = 0;
    for (let r = 0; r <= 11; r++) {
      if (by[r].length >= need) {
        if (r === 0 || by[r - 1].length < need) s = r;
        const len = r - s + 1;
        if (len >= min && (!best || len > best.len)) best = { s, len };
      }
    }
    if (!best) break;
    const take = [];
    for (let r = best.s; r < best.s + best.len; r++) take.push(...by[r].slice(0, need));
    groups.push(classify(take));
    rest = rest.filter((c) => !take.includes(c));
  }
  return { groups, rest };
}
function groupRanks(cards) {
  return bucket(cards).filter((b) => b.length).map((b) => classify(b));
}
function planScore(groups) {
  let s = groups.length;
  for (const g of groups) {
    if (g.type === "single" && rankOf(g.top) < 8) s += 0.3;
    if (rankOf(g.top) === 12 || g.type === "quad" || g.type === "dseq") s -= 0.4;
  }
  return s;
}
const planCache = new Map();
export function decompose(hand) {
  const key = sortCards(hand).join(",");
  if (planCache.has(key)) return planCache.get(key);
  if (!hand.length) return { groups: [], score: -1 };
  const variants = [];
  { const d = takeRuns(hand, true); const s = takeRuns(d.rest, false); variants.push([...d.groups, ...s.groups, ...groupRanks(s.rest)]); }
  { const s = takeRuns(hand, false); variants.push([...s.groups, ...groupRanks(s.rest)]); }
  {
    const g = groupRanks(hand);
    const singles = g.filter((x) => x.type === "single").map((x) => x.top);
    const multi = g.filter((x) => x.type !== "single");
    const s = takeRuns(singles, false);
    variants.push([...multi, ...s.groups, ...s.rest.map((c) => classify([c]))]);
  }
  let best = null;
  for (const v of variants) {
    const score = planScore(v);
    if (!best || score < best.score) best = { groups: v, score };
  }
  if (planCache.size > 4000) planCache.clear();
  planCache.set(key, best);
  return best;
}

/* ---------------------------- AI: choose ----------------------------- */
// No Mercy: when passing isn't allowed, play the cheapest thing that beats the table
export function mustPlay(st, p) {
  useRules(st);
  if (RULES.variant !== "nomercy" || !st.current) return false;
  return generatePlays(st.players[p].hand).some((c) => beats(c, st.current.combo));
}
function cheapestBeat(st, p) {
  const cur = st.current.combo;
  const cs = generatePlays(st.players[p].hand).filter((c) => beats(c, cur));
  cs.sort((a, b) => (isBombC(a) - isBombC(b)) || (a.cards.length - b.cards.length) || (a.top - b.top));
  return cs[0] ? cs[0].cards : null;
}
export function aiChoose(st, p, diff, opts = {}) {
  const mv = aiChooseBase(st, p, diff, opts);
  return mv || !mustPlay(st, p) ? mv : cheapestBeat(st, p);
}
function aiChooseBase(st, p, diff, opts = {}) {
  useRules(st);
  const hand = st.players[p].hand;
  const cur = st.current ? st.current.combo : null;
  let cands = generatePlays(hand).filter((c) => beats(c, cur));
  if (st.mustInclude != null && hand.includes(st.mustInclude))
    cands = cands.filter((c) => c.cards.includes(st.mustInclude));
  if (!cands.length) return null;
  const fin = cands.find((c) => c.cards.length === hand.length);
  if (fin) return fin.cards;

  const opps = st.players.filter((q, i) => i !== p && !q.finished);
  const minOpp = Math.min(...opps.map((q) => q.hand.length));
  const has2 = (c) => c.cards.some((x) => rankOf(x) === 12);
  const isBomb = isBombC;
  const curIs2 = cur && rankOf(cur.top) === 12;
  const low = hand[0];
  const highestSingle = () => cands.filter((c) => c.type === "single").sort((a, b) => b.top - a.top)[0];

  if (diff === "easy") {
    if (cur && !opts.noPass && Math.random() < 0.3) return null;
    if (!cur) {
      const o = cands.filter((c) => c.cards.includes(low) && !isBomb(c));
      return pick(o.length ? o : cands).cards;
    }
    const same = cands.filter((c) => c.type === cur.type).sort((a, b) => a.top - b.top);
    return (same[0] || cands[0]).cards;
  }

  if (diff === "medium") {
    if (!cur) {
      let o = cands.filter((c) => c.cards.includes(low) && !isBomb(c));
      if (!o.length) o = cands.filter((c) => c.cards.includes(low));
      if (!o.length) o = cands;
      o.sort((a, b) => b.cards.length - a.cards.length || a.top - b.top);
      let ch = o[0];
      if (ch.type === "single" && minOpp === 1 && st.mustInclude == null) ch = highestSingle() || ch;
      return ch.cards;
    }
    const cost = (c) => c.top + (has2(c) ? 40 : 0) + (isBomb(c) && !curIs2 ? 80 : 0);
    cands.sort((a, b) => cost(a) - cost(b));
    const best = cands[0];
    if (!opts.noPass) {
      if (has2(best) && hand.length > 6 && minOpp > 3 && Math.random() < 0.6) return null;
      if (isBomb(best) && !curIs2 && minOpp > 2) return null;
      if (minOpp > 4 && Math.random() < 0.08) return null;
    }
    return best.cards;
  }

  // HARD — same brain as the Hint button: plans its hand, saves chops for the perfect moment
  return hintChoose(st, p).cards;
}

/* --------------------- Hint: chop-aware advisor --------------------- */
// Finds the chops in a hand (quads first, then the longest runs of pairs).
function findBombs(hand) {
  if (RULES.variant === "pure") return [];
  const quads = bucket(hand).filter((b) => b.length === 4).map((b) => classify(b));
  const rest = hand.filter((c) => !quads.some((q) => q.cards.includes(c)));
  const runs = takeRuns(rest, true);
  const out = [...quads, ...runs.groups];
  if (RULES.variant === "frenzy") {
    const left = rest.filter((c) => !runs.groups.some((g) => g.cards.includes(c)));
    bucket(left).filter((b) => b.length === 3).forEach((b) => out.push(classify(b)));
  }
  return out;
}
const shortName = (c) => {
  const r = RANKS[rankOf(c.top)], lo = RANKS[rankOf(c.cards[0])];
  return c.type === "quad" ? `four ${r}s` : c.type === "triple" ? `three ${r}s` : `${lo}${lo}→${r}${r}`;
};
// Returns { cards, msg, chop }. cards === null means "pass".
// Saves chop cards for later and recommends firing them only at the right moment:
// on a 2, on an enemy chop, when an opponent is about to go out, or when it lets you finish.
export function hintChoose(st, p) {
  const h = hintChooseBase(st, p);
  if (h.cards || !mustPlay(st, p)) return h;
  const cards = cheapestBeat(st, p);
  return { cards, msg: `No Mercy — you must play: ${comboName(classify(cards))}` };
}
function hintChooseBase(st, p) {
  useRules(st);
  const hand = st.players[p].hand;
  const cur = st.current ? st.current.combo : null;
  let cands = generatePlays(hand).filter((c) => beats(c, cur));
  if (st.mustInclude != null && hand.includes(st.mustInclude)) cands = cands.filter((c) => c.cards.includes(st.mustInclude));
  if (!cands.length) return { cards: null, msg: "Nothing beats it — you must pass" };
  const fin = cands.find((c) => c.cards.length === hand.length);
  if (fin) return { cards: fin.cards, msg: "Play it all — you win!" };

  const opps = st.players.map((q, i) => ({ q, i })).filter(({ q, i }) => i !== p && !q.finished);
  const minOpp = Math.min(...opps.map(({ q }) => q.hand.length));
  const lowOpp = opps.find(({ q }) => q.hand.length === minOpp).q;
  const bombs = findBombs(hand);
  const prot = new Set(bombs.flatMap((b) => b.cards));
  const bombTxt = bombs.map(shortName).join(" + ");
  const late = hand.length <= 5;

  // 1) Is this the perfect moment to CHOP?
  if (cur) {
    const chops = cands.filter(isBombC).sort((a, b) => bombRank(a) - bombRank(b) || a.top - b.top);
    const curIs2 = rankOf(cur.top) === 12 && !isBombC(cur);
    const leaderCards = st.players[st.current.by].hand.length;
    for (const c of chops) {
      const rest = hand.filter((x) => !c.cards.includes(x));
      const groupsLeft = decompose(rest).groups.length;
      let msg = null;
      if (curIs2) msg = `Perfect time — CHOP their ${cur.type === "single" ? "2" : "2s"}!`;
      else if (isBombC(cur)) msg = "Out-chop their chop!";
      else if (leaderCards <= 2 || (minOpp <= 2 && leaderCards <= 3)) msg = `${st.players[st.current.by].name} is almost out — CHOP now!`;
      else if (groupsLeft <= 1) msg = "CHOP to take control, then play out!";
      if (msg) return { cards: c.cards, msg, chop: true };
    }
  }

  // 2) Otherwise play without touching chop cards
  const safe = cands.filter((c) => !c.cards.some((x) => prot.has(x)));
  if (cur && !safe.length) {
    if (minOpp <= 2) {
      const any = cands.sort((a, b) => a.top - b.top)[0];
      return { cards: any.cards, msg: `${lowOpp.name} is close to winning — block them!` };
    }
    return { cards: null, msg: bombs.length ? `Pass — save your chop (${bombTxt}) for later` : "Pass — no good way to beat it" };
  }
  const pool = safe.length ? safe : cands;
  const danger = minOpp <= 2;
  const base = decompose(hand).score;
  let best = null, bestV = Infinity;
  for (const c of pool) {
    const rest = hand.filter((x) => !c.cards.includes(x));
    let v = decompose(rest).score;
    const n2 = c.cards.filter((x) => rankOf(x) === 12).length;
    if (n2 && !danger && !late) v += 1.6 * n2;
    if (isBombC(c)) v += 3;
    const tr = rankOf(c.top) / 13;
    if (!cur) {
      v += tr * 0.8 - c.cards.length * 0.08;
      if (minOpp === 1 && c.type === "single") v += (12 - rankOf(c.top)) * 0.25 + 1;
      if (rest.length && decompose(rest).groups.length === 1 && n2) v -= 2;
    } else v += danger ? -tr * 0.6 : tr * 0.6;
    if (v < bestV) { bestV = v; best = c; }
  }
  if (cur && bestV > base + (danger ? 2.5 : 0.6)) return { cards: null, msg: "Pass — beating it would break up your hand" };
  const keep = bombs.length && safe.length ? ` · saving your chop (${bombTxt})` : "";
  return { cards: best.cards, msg: (cur ? `Beat with ${comboName(best)}` : `Lead ${comboName(best)}`) + keep };
}

/* ---------------------------- Game engine ---------------------------- */
// Sudden Death: the game ends the moment someone goes out; the rest rank by cards left.
function suddenEnd(s, w) {
  const P = s.players, n = P.length;
  const rest = [];
  for (let k = 1; k < n; k++) { const i = (w + k) % n; if (!P[i].finished) rest.push(i); }
  rest.sort((a, b) => P[a].hand.length - P[b].hand.length);
  for (const i of rest) { P[i].finished = true; s.finish.push(i); P[i].place = s.finish.length; }
  s.over = true;
}
export function newGame(seats, rules = DEFAULT_RULES) {
  const deck = shuffle([...Array(52).keys()]);
  const size = rules.variant === "quick" ? 8 : 13;
  const players = seats.map((s, i) => ({
    ...s,
    hand: sortCards(deck.slice(i * size, i * size + size)),
    finished: false,
    passed: false,
    place: 0,
  }));
  let low = 99, st = 0;
  players.forEach((p, i) => { if (p.hand[0] < low) { low = p.hand[0]; st = i; } });
  const g = {
    players, turn: st, current: null, leader: null, mustInclude: low, finish: [], over: false,
    pile: [], last: {}, notice: `${players[st].name} starts — must play ${cardName(low)}`,
    chop: null, instant: null, moveNo: 0, stale: false, rules: { ...DEFAULT_RULES, ...rules }, played: [],
  };
  for (let k = 0; k < players.length; k++) {
    const i = (st + k) % players.length;
    const w = size === 13 ? instantWin(players[i].hand) : bucket(players[i].hand)[12].length === 4 ? "Four 2s" : null;
    if (w) {
      g.over = true;
      g.instant = { p: i, reason: w };
      g.notice = `${players[i].name} wins instantly with ${w}!`;
      let place = 1;
      for (let j = 0; j < players.length; j++) {
        const q = (i + j) % players.length;
        players[q].place = place++;
        g.finish.push(q);
      }
      break;
    }
  }
  return g;
}

export function applyMove(st, p, cards) {
  useRules(st);
  const s = JSON.parse(JSON.stringify(st));
  const P = s.players;
  const n = P.length;
  s.chop = null;
  s.moveNo++;
  if (!cards || !cards.length) {
    P[p].passed = true;
    s.last[p] = "Pass";
    s.notice = `${P[p].name} passed`;
  } else {
    const combo = classify(cards);
    if (s.current && isChop(combo, s.current.combo)) s.chop = { by: p, victim: s.current.by };
    P[p].hand = P[p].hand.filter((c) => !cards.includes(c));
    s.played = [...(s.played || []), ...combo.cards];
    const entry = { key: s.moveNo, cards: combo.cards, by: p, rot: Math.round(Math.random() * 10 - 5) };
    s.pile = s.current ? [...s.pile.slice(-2), entry] : [entry];
    s.stale = false;
    s.current = { combo, by: p };
    s.leader = p;
    s.mustInclude = null;
    s.last[p] = comboName(combo);
    s.notice = `${P[p].name} played ${comboName(combo)}`;
    if (!P[p].hand.length) {
      P[p].finished = true;
      s.finish.push(p);
      P[p].place = s.finish.length;
      s.notice = `${P[p].name} finished ${ordinal(P[p].place)}!`;
      if (s.rules && firstOutEnds(s.rules.variant)) {
        suddenEnd(s, p);
        s.notice = s.rules.variant === "count" ? `${P[p].name} is out — count the cards!` : `${P[p].name} is out first — Sudden Death!`;
        return s;
      }
    }
  }
  const remaining = P.map((q, i) => i).filter((i) => !P[i].finished);
  if (remaining.length <= 1) {
    if (remaining.length) {
      P[remaining[0]].place = n;
      s.finish.push(remaining[0]);
    }
    s.over = true;
    return s;
  }
  const eligible = (i) => !P[i].finished && !P[i].passed && i !== s.leader;
  if (!P.some((_, i) => eligible(i))) {
    let L = s.leader;
    if (P[L].finished) { do { L = (L + 1) % n; } while (P[L].finished); }
    s.turn = L;
    s.current = null;
    s.stale = true;
    P.forEach((q) => (q.passed = false));
    s.last = {};
    s.notice = `${P[L].name} takes the lead`;
  } else {
    let i = p;
    do { i = (i + 1) % n; } while (!eligible(i));
    s.turn = i;
  }
  return s;
}

/* ------------------- Hint: look-ahead search (Monte Carlo) ------------------- */
// Fair play: the search only uses what a player may know — their own hand, the cards
// already played, hand sizes and the opponents' difficulty. Unknown cards are dealt at
// random among opponents ("determinization"), then each candidate move is played out
// to the end many times with realistic play. The move with the best results wins.
const REWARD = { 2: [1, 0], 3: [1, 0.15, 0], 4: [1, 0.2, 0.05, 0] }; // winning is what counts
function fastState(st) {
  return {
    players: st.players.map((q) => ({ name: q.name, diff: q.diff, human: q.human, hand: q.hand.slice(), finished: q.finished, passed: q.passed, place: q.place })),
    current: st.current ? { combo: st.current.combo, by: st.current.by } : null,
    leader: st.leader, turn: st.turn, finish: st.finish.slice(), mustInclude: st.mustInclude, over: st.over, rules: st.rules,
  };
}
function fastStep(s, p, cards) {
  const P = s.players, n = P.length;
  if (!cards || !cards.length) P[p].passed = true;
  else {
    const combo = classify(cards);
    P[p].hand = P[p].hand.filter((c) => !cards.includes(c));
    s.current = { combo, by: p }; s.leader = p; s.mustInclude = null;
    if (!P[p].hand.length) {
      P[p].finished = true; s.finish.push(p); P[p].place = s.finish.length;
      if (s.rules && firstOutEnds(s.rules.variant)) return void suddenEnd(s, p);
    }
  }
  let left = 0, last = -1;
  for (let i = 0; i < n; i++) if (!P[i].finished) { left++; last = i; }
  if (left <= 1) { if (last >= 0) { P[last].place = n; s.finish.push(last); } s.over = true; return; }
  const elig = (i) => !P[i].finished && !P[i].passed && i !== s.leader;
  let any = false;
  for (let i = 0; i < n; i++) if (elig(i)) { any = true; break; }
  if (!any) {
    let L = s.leader;
    while (P[L].finished) L = (L + 1) % n;
    s.turn = L; s.current = null;
    for (const q of P) q.passed = false;
  } else { let i = p; do { i = (i + 1) % n; } while (!elig(i)); s.turn = i; }
}
function rollout(s, me, policyOf) {
  let guard = 0;
  while (!s.over && !s.players[me].finished && guard++ < 400) {
    const p = s.turn;
    let mv = policyOf(p)(s, p);
    if (!mv && !s.current) mv = [s.players[p].hand[0]];
    fastStep(s, p, mv);
  }
  return s.players[me].place;
}
function moveKey(c) { return c ? c.type + c.len + ":" + c.top : "pass"; }
export function createSearch(st, me) {
  useRules(st);
  const hand = st.players[me].hand;
  const cur = st.current ? st.current.combo : null;
  let cands = generatePlays(hand).filter((c) => beats(c, cur));
  if (st.mustInclude != null && hand.includes(st.mustInclude)) cands = cands.filter((c) => c.cards.includes(st.mustInclude));
  const heuristic = hintChoose(st, me);
  // one representative per (type, size, top card); keep the suits the heuristic would use
  const uniq = new Map();
  for (const c of cands) { const k = moveKey(c); if (!uniq.has(k)) uniq.set(k, c); }
  if (heuristic.cards) { const hc = classify(heuristic.cards); uniq.set(moveKey(hc), hc); }
  let options = [...uniq.values()].map((c) => ({ combo: c, cards: c.cards }));
  if (cur && !(RULES.variant === "nomercy" && options.length)) options.push({ combo: null, cards: null });
  // prune very wide lead choices: keep the most promising by quick plan score
  if (options.length > 14) {
    const score = (o) => (o.combo ? decompose(hand.filter((x) => !o.cards.includes(x))).score + rankOf(o.combo.top) / 26 : 99);
    const hk = heuristic.cards ? moveKey(classify(heuristic.cards)) : "pass";
    options = options.sort((a, b) => score(a) - score(b)).filter((o, i) => i < 13 || moveKey(o.combo) === hk);
  }
  for (const o of options) { o.n = 0; o.sum = 0; o.wins = 0; o.key = moveKey(o.combo); }
  const n = st.players.length;
  const rw = REWARD[n];
  const known = new Set([...hand, ...(st.played || [])]);
  const unseen = [...Array(52).keys()].filter((c) => !known.has(c));
  const oppIdx = st.players.map((_, i) => i).filter((i) => i !== me && !st.players[i].finished);
  const policyOf = (p) => (p === me ? (s, q) => hintChoose(s, q).cards : (s, q) => aiChoose(s, q, s.players[q].diff || "hard"));
  function sampleState() {
    const s = fastState(st);
    const deck = shuffle(unseen);
    let k = 0;
    for (const i of oppIdx) { const m = s.players[i].hand.length; s.players[i].hand = sortCards(deck.slice(k, k + m)); k += m; }
    return s;
  }
  const decided = options.length === 1 || (heuristic.cards && heuristic.cards.length === hand.length);
  let rounds = 0;
  return {
    options, heuristic,
    done: () => decided,
    run(ms) {
      if (decided) return;
      useRules(st);
      const end = Date.now() + ms;
      while (Date.now() < end) {
        // UCB1 picks which move to sample next
        rounds++;
        let pickO = null, bestU = -1;
        for (const o of options) {
          const u = o.n === 0 ? 1e9 : o.sum / o.n + 0.55 * Math.sqrt(Math.log(rounds) / o.n);
          if (u > bestU) { bestU = u; pickO = o; }
        }
        const s = sampleState();
        fastStep(s, me, pickO.cards);
        const place = s.players[me].finished ? s.players[me].place : rollout(s, me, policyOf);
        pickO.n++; pickO.sum += rw[place - 1]; if (place === 1) pickO.wins++;
      }
    },
    best() {
      if (decided) return { cards: heuristic.cards, msg: heuristic.msg, chop: heuristic.chop, winPct: null };
      const o = options.filter((x) => x.n > 0).sort((a, b) => b.n - a.n || b.sum - a.sum)[0];
      const winPct = Math.round((o.wins / o.n) * 100);
      let msg;
      const same = (heuristic.cards ? moveKey(classify(heuristic.cards)) : "pass") === o.key;
      if (same) msg = heuristic.msg;
      else if (!o.cards) msg = "Pass — holding back gives better odds here";
      else if (isBombC(o.combo)) msg = `CHOP with ${comboName(o.combo)} — best odds`;
      else msg = (cur ? `Beat with ${comboName(o.combo)}` : `Lead ${comboName(o.combo)}`);
      return { cards: o.cards, msg, chop: !!o.combo && isBombC(o.combo), winPct, sims: options.reduce((a, x) => a + x.n, 0) };
    },
  };
}
export function searchHint(st, me, ms = 1200) {
  const srch = createSearch(st, me);
  const end = Date.now() + ms;
  while (Date.now() < end && !srch.done()) srch.run(Math.max(1, Math.min(60, end - Date.now())));
  return srch.best();
}

function runOut(g) {
  let s = g, guard = 0;
  while (!s.over && guard++ < 2000) {
    const p = s.players[s.turn];
    let mv = aiChoose(s, s.turn, p.diff || "medium");
    if (!mv && !s.current) mv = [s.players[s.turn].hand[0]];
    s = applyMove(s, s.turn, mv);
  }
  return s;
}

/* ------------------------------ Online ------------------------------- */
// Phone-to-phone play rides on the page's live "room": everyone who has this page open
// on Claude. The host's page runs the real game and shares the table (public info only);
// each guest's hand is end-to-end encrypted to that guest (ECDH P-256 + AES-GCM), so
// nobody can peek at someone else's cards. Guests send their moves; the host checks them.
const EMOTES = ["👏", "😂", "😤", "🔥", "🪓", "🙏"];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cleanName = (x, d = "Guest") => (typeof x === "string" && x.trim() ? x.trim().slice(0, 14) : d);
function getCid() {
  try {
    let c = sessionStorage.getItem("chop_cid");
    if (!c) { c = Math.random().toString(36).slice(2, 10); sessionStorage.setItem("chop_cid", c); }
    return c;
  } catch (e) { return Math.random().toString(36).slice(2, 10); }
}
// On Claude the page uses the platform room. Anywhere else (the standalone web version)
// it uses a free public MQTT broker over secure WebSockets — no accounts needed.
const onClaude = () => typeof window !== "undefined" && !!window.claude && typeof window.claude.use === "function";
async function getRoom() {
  if (onClaude()) {
    try { return await Promise.race([window.claude.use("room"), sleep(25000).then(() => null)]); } catch (e) { return null; }
  }
  if (typeof window !== "undefined" && window.mqtt) return { join: mqttRoom };
  return null;
}
const MQTT_BROKERS = ["wss://broker.hivemq.com:8884/mqtt", "wss://broker.emqx.io:8084/mqtt", "wss://test.mosquitto.org:8081/mqtt"];
const MQTT_ROOT = "chop-thirteen-x7q2/";
function mqttConnect(url, opts) {
  return new Promise((resolve, reject) => {
    const cl = window.mqtt.connect(url, opts);
    const t = setTimeout(() => { cl.end(true); reject(new Error("timeout")); }, 7000);
    cl.once("connect", () => { clearTimeout(t); resolve(cl); });
    cl.once("error", (e) => { clearTimeout(t); cl.end(true); reject(e); });
  });
}
// A presence-only "room" on MQTT. Each phone connects to EVERY public broker it can reach
// and keeps one retained message with its state on each, so two phones always meet on any
// broker they share, even if one of them can't reach the first broker in the list.
// A last-will message clears a phone's state if it drops off.
async function mqttRoom(name) {
  const me = Math.random().toString(36).slice(2, 12);
  const base = MQTT_ROOT + name + "/";
  let mine = {}, sq = 0, left = false, pend = false;
  const others = new Map(), subs = new Set(), clients = [];
  const snap = () => [
    { peer: me, presence: { ...mine }, isMe: true, sameTab: true, kind: "viewer", guest: false, by: null, updatedAt: Date.now() },
    ...[...others.entries()].map(([peer, o]) => ({ peer, presence: o.presence, isMe: false, sameTab: false, kind: "viewer", guest: false, by: null, updatedAt: o.seen })),
  ];
  const notify = () => {
    if (pend || left) return;
    pend = true;
    setTimeout(() => { pend = false; const p = snap(); subs.forEach((f) => { try { f({ peers: p, joined: [], left: [], updated: [] }); } catch (e) { /* listener error */ } }); }, 10);
  };
  const payload = () => JSON.stringify({ p: mine, sq, ts: Date.now() });
  const pubOn = (cl) => { if (!left && cl.connected) cl.publish(base + me, payload(), { retain: true, qos: 0 }); };
  const pubAll = () => clients.forEach(pubOn);
  const onMsg = (bi) => (topic, buf) => {
    const peer = topic.slice(base.length);
    if (peer === me || !peer || peer.includes("/")) return;
    const txt = buf.toString();
    const o = others.get(peer);
    if (!txt) { // that phone left this broker
      if (o) { o.on.delete(bi); if (!o.on.size) { others.delete(peer); notify(); } }
      return;
    }
    let m;
    try { m = JSON.parse(txt); } catch (e) { return; }
    if (!m || typeof m.p !== "object" || !m.p) return;
    if (Math.abs(Date.now() - (+m.ts || 0)) > 3600000) return; // ancient leftovers
    const s = +m.sq || 0;
    if (!o) { others.set(peer, { presence: m.p, sq: s, seen: Date.now(), on: new Set([bi]) }); notify(); return; }
    o.seen = Date.now(); o.on.add(bi);
    if (s > o.sq) { o.sq = s; o.presence = m.p; notify(); } // ignore older copies arriving via a slower broker
  };
  const urls = window.CHOP_BROKERS || MQTT_BROKERS;
  const opts = { clientId: "chop_" + me, clean: true, keepalive: 20, reconnectPeriod: 3000, connectTimeout: 8000, will: { topic: base + me, payload: "", retain: true, qos: 0 } };
  let firstDone;
  const first = new Promise((r) => (firstDone = r));
  let pending = urls.length;
  urls.forEach((url, bi) => {
    mqttConnect(url, { ...opts, clientId: "chop_" + me + "_" + bi }).then((cl) => {
      if (left) { cl.end(true); return; }
      clients.push(cl);
      cl.on("message", onMsg(bi));
      cl.on("connect", () => { cl.subscribe(base + "+"); pubOn(cl); }); // after a reconnect
      cl.subscribe(base + "+", { qos: 0 }, () => { pubOn(cl); firstDone(true); });
    }).catch(() => { if (--pending === 0) firstDone(false); });
  });
  if (!(await first)) throw { code: "upstream_error" };
  // heartbeat + sweep phones that went quiet
  const hb = setInterval(() => {
    pubAll();
    const now = Date.now();
    let gone = false;
    for (const [k, o] of others) if (now - o.seen > 35000) { others.delete(k); gone = true; }
    if (gone) notify();
  }, 10000);
  return {
    name,
    presence: async (patch) => {
      if (left) throw { code: "invalid_argument" };
      for (const k in patch) { if (patch[k] === null) delete mine[k]; else mine[k] = patch[k]; }
      mine = { ...mine }; sq++;
      pubAll(); notify();
    },
    peers: snap,
    onPeers: (f) => { subs.add(f); setTimeout(() => { if (!left) f({ peers: snap(), joined: snap(), left: [], updated: [] }); }, 1); return () => subs.delete(f); },
    emit: async () => {}, on: () => () => {}, connected: () => clients.some((c) => c.connected), onConnection: () => () => {},
    leave: async () => {
      if (left) return;
      left = true; clearInterval(hb);
      for (const cl of clients) { cl.publish(base + me, "", { retain: true, qos: 0 }, () => cl.end()); setTimeout(() => cl.end(true), 1500); }
    },
  };
}
const b64 = (buf) => { let t = ""; new Uint8Array(buf).forEach((x) => (t += String.fromCharCode(x))); return btoa(t); };
const unb64 = (t) => Uint8Array.from(atob(t), (ch) => ch.charCodeAt(0));
let keyP = null;
function myKeys() {
  if (!keyP) keyP = (async () => {
    const kp = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveKey"]);
    return { kp, pk: b64(await crypto.subtle.exportKey("raw", kp.publicKey)) };
  })();
  return keyP;
}
const shared = new Map();
function sharedKey(pk) {
  if (!shared.has(pk)) shared.set(pk, (async () => {
    const { kp } = await myKeys();
    const pub = await crypto.subtle.importKey("raw", unb64(pk), { name: "ECDH", namedCurve: "P-256" }, false, []);
    return crypto.subtle.deriveKey({ name: "ECDH", public: pub }, kp.privateKey, { name: "AES-GCM", length: 128 }, false, ["encrypt", "decrypt"]);
  })());
  return shared.get(pk);
}
async function sealFor(pk, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await sharedKey(pk), new TextEncoder().encode(JSON.stringify(obj)));
  return b64(iv) + "." + b64(ct);
}
async function openFrom(pk, box) {
  const [a, b] = String(box).split(".");
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(a) }, await sharedKey(pk), unb64(b));
  return JSON.parse(new TextDecoder().decode(pt));
}
// What everyone at the table may see (no hands)
function publicState(g, gid, tl, bi) {
  return {
    id: gid, n: g.moveNo, t: g.turn, o: g.over ? 1 : 0, mi: g.mustInclude, ld: g.leader, st: g.stale ? 1 : 0,
    cur: g.current ? { c: g.current.combo.cards, b: g.current.by } : null,
    ps: g.players.map((q) => ({ nm: q.name, av: q.avatar, k: q.hand.length, f: q.finished ? 1 : 0, pl: q.place, pa: q.passed ? 1 : 0, h: q.human ? 1 : 0, cid: q.cid || null, d: q.diff || null })),
    pile: g.pile.map((e) => [e.key, e.by, e.rot, e.cards]), last: g.last, nt: g.notice, ch: g.chop, fin: g.finish,
    pl: g.played || [], ins: g.instant, rules: g.rules, tl, bi,
    oh: g.rules && g.rules.variant === "open" ? g.players.map((q) => q.hand) : undefined,
  };
}
const okCard = (c) => Number.isInteger(c) && c >= 0 && c < 52;
// Rebuild a playable view of the table from what the host shared + my own hand
function viewFromPublic(gs, seat, hand) {
  const ps = gs.ps.slice(0, 4);
  return {
    players: ps.map((q, i) => ({
      name: cleanName(q.nm, "Player " + (i + 1)), avatar: EMOTES.includes(q.av) || FRIEND_AVATARS.includes(q.av) || AVATARS.includes(q.av) || q.av === "😀" ? q.av : "🙂",
      human: !!q.h, diff: DIFFS[q.d] ? q.d : null, cid: q.cid || null,
      hand: i === seat ? sortCards(hand)
        : gs.oh && Array.isArray(gs.oh[i]) && gs.oh[i].every(okCard) && gs.oh[i].length === (q.k | 0) ? sortCards(gs.oh[i])
        : Array.from({ length: Math.max(0, Math.min(13, q.k | 0)) }, (_, j) => -1 - j),
      finished: !!q.f, passed: !!q.pa, place: q.pl | 0,
    })),
    turn: gs.t | 0, current: gs.cur && Array.isArray(gs.cur.c) && gs.cur.c.every(okCard) ? { combo: classify(gs.cur.c), by: gs.cur.b | 0 } : null,
    leader: gs.ld, mustInclude: okCard(gs.mi) ? gs.mi : null, finish: Array.isArray(gs.fin) ? gs.fin : [], over: !!gs.o,
    pile: (gs.pile || []).filter((e) => Array.isArray(e) && Array.isArray(e[3]) && e[3].every(okCard)).map(([key, by, rot, cards]) => ({ key, by: by | 0, rot: +rot || 0, cards })),
    last: gs.last && typeof gs.last === "object" ? Object.fromEntries(Object.entries(gs.last).map(([k, v]) => [k, String(v).slice(0, 40)])) : {},
    notice: String(gs.nt || "").slice(0, 80), chop: gs.ch || null, instant: gs.ins || null, moveNo: gs.n | 0, stale: !!gs.st,
    rules: { ...DEFAULT_RULES, ...(gs.rules || {}) }, played: (gs.pl || []).filter(okCard),
  };
}

/* ------------------------------ Saves -------------------------------- */
const DEFAULT_SAVE = () => ({
  version: 1,
  money: 1000,
  stats: {
    played: 0, wins: 0, streak: 0, bestStreak: 0, totalWon: 0, totalLost: 0, biggestWin: 0, chops: 0,
    byDiff: { easy: { p: 0, w: 0 }, medium: { p: 0, w: 0 }, hard: { p: 0, w: 0 }, extreme: { p: 0, w: 0 } },
    cupsPlayed: 0, cupsWon: 0, bailouts: 0,
  },
  trophies: {},
  unlocked: ["rookie"],
  settings: { sound: true, speed: "normal", name: "You", difficulty: "medium", players: 4, stake: 100, theme: "highroller", hints: true, variant: "classic", clock: 0, onlineSeats: 4, onlineBuyIn: 0 },
  friends: { count: 2, names: ["Player 1", "Player 2", "Player 3", "Player 4"], tallies: {} },
  tournament: null,
  history: [],
  lastBonus: "",
});
function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return DEFAULT_SAVE();
    const d = JSON.parse(raw);
    const base = DEFAULT_SAVE();
    return {
      ...base, ...d,
      stats: { ...base.stats, ...(d.stats || {}), byDiff: { ...base.stats.byDiff, ...((d.stats || {}).byDiff || {}) } },
      settings: { ...base.settings, ...(d.settings || {}) },
      friends: { ...base.friends, ...(d.friends || {}) },
    };
  } catch (e) {
    return DEFAULT_SAVE();
  }
}

/* ------------------------------ Sound -------------------------------- */
let actx = null;
function tone(f = 600, d = 0.08, type = "sine", vol = 0.05, delay = 0) {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const t = actx.currentTime + delay;
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g); g.connect(actx.destination);
    o.start(t); o.stop(t + d + 0.02);
  } catch (e) { /* audio unavailable */ }
}
const SFX = {
  play: () => tone(520, 0.07, "triangle"),
  pass: () => tone(220, 0.08, "sine", 0.03),
  chop: () => { tone(140, 0.25, "sawtooth", 0.06); tone(90, 0.3, "square", 0.04, 0.05); },
  win: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.18, "triangle", 0.05, i * 0.12)),
  lose: () => [392, 330, 262].forEach((f, i) => tone(f, 0.2, "sine", 0.05, i * 0.14)),
  click: () => tone(800, 0.03, "square", 0.02),
  coin: () => { tone(988, 0.08, "square", 0.03); tone(1319, 0.15, "square", 0.03, 0.08); },
};

/* ------------------------------- Styles ------------------------------ */
const CSS = `
.tl-root,.t-highroller{--bg:#050505;--menu:radial-gradient(ellipse at 50% 0%,rgba(212,175,55,.16) 0%,transparent 55%),repeating-radial-gradient(circle at 50% 118%,transparent 0 22px,rgba(212,175,55,.045) 22px 23px),linear-gradient(180deg,#0d0c0a 0%,#070707 60%,#030303 100%);--felt:radial-gradient(ellipse at 50% 46%,rgba(255,255,255,.07) 0%,transparent 45%),repeating-linear-gradient(90deg,rgba(0,0,0,.035) 0 1px,transparent 1px 3px),repeating-linear-gradient(0deg,rgba(255,255,255,.02) 0 1px,transparent 1px 3px),radial-gradient(ellipse at 50% 45%,#0f5c42 0%,#0a4632 40%,#052219 78%,#020a07 100%);
--fd:Cinzel,Georgia,serif;--fb:Montserrat,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;--fs:"Cormorant Garamond",Georgia,serif;--fss:italic;--fc:Cinzel,Georgia,serif;--fdw:900;--tls:4px;--bls:1.5px;--lls:3px;
--ink:#f4ecd8;--ink2:#d9cfb6;--mute:#a89a7a;--mute2:#7a6f58;--pos:#9fdcb8;--neg:#e8a3ad;--accent:#d4af37;--accent2:#f3e2a0;
--foil:linear-gradient(135deg,#7a5a14 0%,#e9cf7a 22%,#fff3c4 38%,#c9a227 55%,#f6e3a1 75%,#8c6a1d 100%);--title:var(--foil);--on-foil:#1a1205;--foil-line:#f6e3a1;--foil-ts:0 1px 0 rgba(255,255,255,.35);--gold-sh:inset 0 1px 0 rgba(255,255,255,.6),0 0 0 1px #5a420d,0 8px 22px rgba(212,175,55,.25),0 6px 14px rgba(0,0,0,.6);--tsh:drop-shadow(0 2px 0 #2a1d05) drop-shadow(0 0 18px rgba(212,175,55,.25));
--line:rgba(212,175,55,.5);--line2:rgba(212,175,55,.22);--glow:rgba(212,175,55,.3);--glow2:rgba(233,207,122,.7);
--btn:linear-gradient(180deg,#1f1c17,#0e0d0b);--btn-ink:#f3e2a0;--btn-line:rgba(212,175,55,.55);--btn-sh:inset 0 1px 0 rgba(255,236,170,.18),inset 0 0 0 1px rgba(0,0,0,.6),0 6px 16px rgba(0,0,0,.55);--ghost:rgba(0,0,0,.35);
--b-ok:linear-gradient(180deg,#14614a,#093527);--b-ok-ink:#f3e2a0;--b-bad:linear-gradient(180deg,#6d1422,#33070f);--b-bad-ink:#f6dcc0;--b-alt:linear-gradient(180deg,#2b1a3e,#120a1c);--b-alt-ink:#f3e2a0;
--r:4px;--r2:4px;--rp:6px;--rb:3px;--rc:6px;
--surf:linear-gradient(180deg,rgba(24,21,16,.92),rgba(10,9,7,.94));--panel-sh:inset 0 0 0 4px rgba(0,0,0,.6),inset 0 0 0 5px rgba(212,175,55,.18),0 10px 30px rgba(0,0,0,.5);--surf2:linear-gradient(180deg,#16130e,#0a0907);--chip-on:linear-gradient(180deg,#2a2210,#120e05);--top:linear-gradient(180deg,#0b0a08,rgba(5,5,5,.75));--cash-bg:linear-gradient(180deg,#17140e,#070605);--coin:var(--foil);--input:#0a0907;
--card:linear-gradient(160deg,#fffdf6 0%,#f5efdf 100%);--card-line:#d9cba5;--card-sh:inset 0 0 0 3px #fffdf6,inset 0 0 0 4px rgba(184,147,47,.5),0 2px 0 #b9ab88,0 4px 10px rgba(0,0,0,.45);--card-sel:inset 0 0 0 3px #fffdf6,inset 0 0 0 4px rgba(184,147,47,.7),0 0 0 2px #e9cf7a,0 0 18px rgba(233,207,122,.6),0 10px 18px rgba(0,0,0,.5);--red:#a3121f;--blk:#14110c;
--back:radial-gradient(circle at 50% 50%,rgba(233,207,122,.9) 0 9%,transparent 10%),radial-gradient(circle at 50% 50%,transparent 0 18%,rgba(212,175,55,.6) 18.5% 20%,transparent 21%),repeating-linear-gradient(45deg,rgba(212,175,55,.32) 0 1px,transparent 1px 6px),repeating-linear-gradient(-45deg,rgba(212,175,55,.32) 0 1px,transparent 1px 6px),linear-gradient(160deg,#5a0f1c,#2c050c);--back-line:#c9a227;--back-sh:inset 0 0 0 3px #2c050c,inset 0 0 0 4px rgba(233,207,122,.8),0 4px 10px rgba(0,0,0,.5);
--av-bg:radial-gradient(circle at 35% 30%,#2b2619,#0a0907 70%);--av-line:#8c6a1d;--av-ink:#f3e2a0;--av-sh:inset 0 0 0 2px #000,inset 0 0 0 3px rgba(233,207,122,.35),0 4px 10px rgba(0,0,0,.6);
--cnt-bg:rgba(0,0,0,.55);--warn:#5e0d19;--bub:linear-gradient(180deg,#fffdf6,#efe6cf);--bub-ink:#1a1205;--bub-line:#c9a227;--bubp:rgba(0,0,0,.6);
--rail:0 0 0 2px #e9cf7a,0 0 0 5px #3a2410,0 0 0 6px #8c6a1d,0 0 30px rgba(0,0,0,.6),inset 0 0 40px rgba(0,0,0,.45),inset 0 0 0 1px rgba(233,207,122,.25);
--wm:rgba(233,207,122,.16);--st-sh:0 2px 6px rgba(0,0,0,.9);--hw:rgba(0,0,0,.35);--notice:#cfe8da;
--ov:radial-gradient(ellipse at 50% 40%,rgba(10,8,4,.7),rgba(0,0,0,.92));--modal:linear-gradient(180deg,#1a1712 0%,#0a0907 100%);--modal-sh:inset 0 0 0 5px #0a0907,inset 0 0 0 6px rgba(233,207,122,.3),0 30px 70px rgba(0,0,0,.8),0 0 40px rgba(212,175,55,.12);--ho:linear-gradient(180deg,rgba(0,0,0,.55),rgba(5,4,3,.98) 25%);
--easy:#9fcfb0;--med:#e9cf7a;--hard:#e0717f;--deco-o:.05;--mi-line:rgba(233,207,122,.6)}
.tl-root{font-family:var(--fb);color:var(--ink);background:var(--bg);min-height:100vh;min-height:100dvh;display:flex;justify-content:center;-webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none;touch-action:manipulation;-webkit-touch-callout:none;overscroll-behavior:none}
.tl-root input{user-select:text;-webkit-user-select:text}
@media (prefers-reduced-motion:reduce){.tl-root *{animation-duration:.01ms!important}}
.tl-app{width:100%;max-width:480px;height:100vh;height:100dvh;position:relative;overflow:hidden;display:flex;flex-direction:column;box-shadow:0 0 0 1px var(--line2),0 0 80px #000}
.menu-bg{background:var(--menu)}
.felt{background:var(--felt)}
.scroll{overflow-y:auto;flex:1;padding:16px 18px 28px}
.foil{background:var(--title);-webkit-background-clip:text;background-clip:text;color:transparent}
.title{font-family:var(--fd);font-size:50px;font-weight:var(--fdw);letter-spacing:var(--tls);text-align:center;line-height:1.3;padding-top:8px;background:var(--title);-webkit-background-clip:text;background-clip:text;color:transparent;filter:var(--tsh)}
.sub{text-align:center;color:var(--accent2);font-family:var(--fs);font-style:var(--fss);font-size:21px;margin-top:8px;opacity:.9}
.rule{display:flex;align-items:center;gap:10px;justify-content:center;color:var(--accent);font-size:11px;margin:10px auto 0;width:78%}
.rule::before,.rule::after{content:"";flex:1;height:1px;background:linear-gradient(90deg,transparent,var(--accent),transparent)}
.btn{border:1px solid var(--btn-line);border-radius:var(--r);padding:13px 16px;font-family:var(--fd);font-weight:700;font-size:15px;letter-spacing:var(--bls);color:var(--btn-ink);cursor:pointer;background:var(--btn);box-shadow:var(--btn-sh);transition:transform .08s,filter .15s,box-shadow .2s}
.btn:active{transform:translateY(2px)}
.btn:hover{filter:brightness(1.1)}
.btn:disabled{filter:grayscale(.9) brightness(.55);opacity:.8;cursor:default;transform:none}
.btn.gold{background:var(--foil);color:var(--on-foil);border-color:var(--foil-line);text-shadow:var(--foil-ts);box-shadow:var(--gold-sh)}
.btn.green{background:var(--b-ok);color:var(--b-ok-ink)}
.btn.red{background:var(--b-bad);color:var(--b-bad-ink)}
.btn.purple{background:var(--b-alt);color:var(--b-alt-ink)}
.btn.ghost{background:var(--ghost)}
.btn.sm{padding:8px 12px;font-size:12px;letter-spacing:1px}
.btn.wide{width:100%}
.panel{background:var(--surf);border:1px solid var(--line);border-radius:var(--rp);padding:16px;box-shadow:var(--panel-sh)}
.chips{display:flex;gap:8px;flex-wrap:wrap}
.chip{flex:1;min-width:58px;padding:11px 8px;border-radius:var(--r2);border:1px solid var(--line2);background:var(--surf2);color:var(--mute);font-weight:700;text-align:center;cursor:pointer;font-size:13px;font-family:var(--fb);transition:all .15s}
.chip.on{border-color:var(--accent);color:var(--accent2);background:var(--chip-on);box-shadow:0 0 0 1px var(--accent),0 0 16px var(--glow)}
.chip:disabled{opacity:.3;cursor:default}
.lbl{font-family:var(--fd);font-size:12px;font-weight:700;color:var(--accent);letter-spacing:var(--lls);text-transform:uppercase;margin:20px 0 10px}
.topbar{display:flex;align-items:center;justify-content:space-between;padding:10px 12px;gap:8px;background:var(--top);border-bottom:1px solid var(--line2);font-family:var(--fd)}
.cash{font-family:var(--fd);font-weight:700;color:var(--accent2);background:var(--cash-bg);padding:6px 12px 6px 8px;border-radius:999px;font-size:14px;border:1px solid var(--line);display:inline-flex;align-items:center;gap:7px;white-space:nowrap}
.coin{width:16px;height:16px;border-radius:50%;background:var(--coin);box-shadow:inset 0 0 0 2px rgba(0,0,0,.25),0 0 6px var(--glow);flex:none}
.tier{font-family:var(--fd);font-size:10px;letter-spacing:2.5px;color:var(--accent);text-align:center;margin-top:5px;text-transform:uppercase}
.card{position:absolute;border-radius:var(--rc);background:var(--card);box-shadow:var(--card-sh);border:1px solid var(--card-line);font-family:var(--fc);font-weight:700;line-height:1;transition:transform .15s ease,box-shadow .15s;cursor:pointer;box-sizing:border-box}
.card .cr{position:absolute;top:7%;left:9%;text-align:center;font-size:.8em;letter-spacing:-1px}
.card .cr span{font-size:.9em;font-family:serif}
.card .cs{position:absolute;bottom:7%;right:10%;font-size:1.45em;font-family:serif}
.card.sel{transform:translateY(-20px);box-shadow:var(--card-sel)}
.card.back{background:var(--back);border:1px solid var(--back-line);box-shadow:var(--back-sh);cursor:default}
.card.static{cursor:default}
.seat{display:flex;flex-direction:column;align-items:center;gap:4px;position:relative;flex:1;padding:8px 2px;border-radius:8px;transition:background .2s}
.seat.active{background:radial-gradient(ellipse at 50% 30%,var(--glow),transparent 70%)}
.av{width:48px;height:48px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-family:var(--fd);font-weight:900;font-size:21px;color:var(--av-ink);background:var(--av-bg);border:2px solid var(--av-line);box-shadow:var(--av-sh);position:relative;flex:none}
.av.me{color:var(--me-ink,var(--on-foil));background:var(--me-bg,var(--foil));border-color:var(--me-line,var(--foil-line))}
.av.emo{font-family:system-ui,sans-serif}
.seat.active .av,.av.on{border-color:var(--accent2);box-shadow:0 0 0 3px var(--glow),0 0 22px var(--glow2);animation:pulse 1.4s infinite}
.nm{font-size:13px;font-weight:700;max-width:100px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cnt{font-family:var(--fd);font-size:12px;font-weight:700;background:var(--cnt-bg);border:1px solid var(--line2);color:var(--accent2);padding:2px 9px 2px 6px;border-radius:999px;display:inline-flex;align-items:center;gap:5px}
.cnt.warn{background:var(--warn);border-color:var(--accent2);color:#fff;animation:pulse 1s infinite}
.mini{width:9px;height:13px;border-radius:2px;background:var(--back);border:1px solid var(--back-line)}
.tag{font-family:var(--fd);font-size:9px;font-weight:700;letter-spacing:2px}
.bubble{font-size:11px;font-weight:700;background:var(--bub);color:var(--bub-ink);padding:3px 9px;border-radius:var(--rb);border:1px solid var(--bub-line);white-space:nowrap;max-width:118px;overflow:hidden;text-overflow:ellipsis}
.bubble.pass{background:var(--bubp);color:var(--mute);border-color:var(--line2);font-style:italic}
.table{flex:1;position:relative;min-height:150px}
.ring{position:absolute;inset:5% 5%;border-radius:50%;box-shadow:var(--rail)}
.ring::after{content:"";position:absolute;inset:9%;border-radius:50%;border:1px dashed var(--line2)}
.watermark{position:absolute;top:46%;left:50%;transform:translate(-50%,-50%);text-align:center;font-family:var(--fd);font-weight:900;font-size:22px;letter-spacing:6px;color:var(--wm);white-space:nowrap}
.watermark small{display:block;font-family:var(--fs);font-style:var(--fss);font-weight:500;letter-spacing:1px;font-size:15px;margin-top:4px}
.play{position:absolute;left:50%;top:46%;display:flex;transition:transform .25s,opacity .25s}
.play.pop{animation:pop .3s ease-out}
.by{position:absolute;left:50%;bottom:-20px;transform:translateX(-50%);font-family:var(--fs);font-style:var(--fss);font-size:14px;color:var(--accent2);white-space:nowrap;opacity:.9}
.status{position:absolute;bottom:2px;left:50%;transform:translateX(-50%);max-width:94%;box-sizing:border-box;background:rgba(0,0,0,.4);border-radius:12px;z-index:30;text-align:center;font-family:var(--fd);font-size:14px;font-weight:700;letter-spacing:1px;color:var(--accent2);text-shadow:var(--st-sh);padding:3px 12px;width:max-content}
.notice{position:absolute;top:0;left:50%;transform:translateX(-50%);max-width:92%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:center;font-family:var(--fs);font-style:var(--fss);font-size:14px;color:var(--notice);font-weight:600;background:rgba(0,0,0,.45);padding:2px 12px;border-radius:12px;z-index:30;box-sizing:border-box}
.notice:empty,.status:empty{display:none}
.openhand{display:flex;flex-wrap:wrap;justify-content:center;gap:1px;max-width:112px;margin-top:3px}
.openhand span{background:#fbf8f0;color:#111;border-radius:3px;font:800 9px/1 var(--fb);padding:2px 2px 1px;min-width:11px;text-align:center;box-shadow:0 1px 1px rgba(0,0,0,.4)}
.openhand span i{font-style:normal;display:block;font-size:8px}.openhand span.r{color:#c81e1e}
.btn.nudge{animation:nudge 1.2s ease-in-out infinite}@keyframes nudge{50%{box-shadow:0 0 0 2px var(--accent2),0 0 18px var(--glow2)}}
.actions{display:flex;gap:8px;padding:6px 12px 4px;align-items:stretch}
.actions .btn{flex:1;padding:11px 6px}
.selinfo{text-align:center;font-size:12.5px;font-weight:700;min-height:18px;line-height:1.3;margin-top:3px;padding:0 10px}
.handwrap{padding:24px 10px 14px;position:relative;background:linear-gradient(180deg,transparent,var(--hw))}
.hand{position:relative;margin:0 auto}
.overlay{position:absolute;inset:0;background:var(--ov);display:flex;align-items:center;justify-content:center;z-index:50;padding:18px;animation:fade .25s}
.modal{background:var(--modal);border:1px solid var(--line);border-radius:var(--rp);padding:22px;width:100%;max-width:420px;box-shadow:var(--modal-sh);max-height:92%;overflow-y:auto;animation:rise .3s ease-out}
.mtitle{font-family:var(--fd);font-weight:var(--fdw);font-size:22px;letter-spacing:2px;text-align:center}
.handoff{position:absolute;left:0;right:0;bottom:0;height:47%;background:var(--ho);border-top:1px solid var(--line);z-index:40;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:20px;text-align:center}
.toast{position:absolute;top:64px;left:50%;transform:translateX(-50%);background:var(--badge,var(--foil));color:var(--badge-ink,var(--on-foil));font-family:var(--fd);font-weight:900;letter-spacing:1px;padding:10px 20px;border-radius:var(--r2);z-index:80;box-shadow:0 10px 26px rgba(0,0,0,.5),0 0 24px var(--glow);animation:drop .3s ease-out;white-space:nowrap;font-size:13px;max-width:92%;overflow:hidden;text-overflow:ellipsis}
.row{display:flex;align-items:center;gap:10px}
.modegrid{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.gicon{width:52px;height:52px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:24px;font-weight:900;color:var(--accent2);border:1px solid var(--line);background:var(--surf2);flex:none}
.outcome{min-height:44px;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;font-family:var(--fd);font-weight:800;font-size:17px;margin:10px 0;color:var(--ink);line-height:1.2}
.outcome.idle{font-family:var(--fb);font-weight:600;font-size:13px;color:var(--mute)}
.outcome b{font-size:24px;margin-top:2px}.outcome.up b{color:var(--pos)}.outcome.down b{color:var(--neg)}
.outcome.pop{animation:opop .45s cubic-bezier(.2,1.4,.4,1) both}.outcome.big b{font-size:30px;color:var(--accent2);text-shadow:0 0 18px var(--glow2)}
@keyframes opop{0%{transform:scale(.6);opacity:0}100%{transform:none;opacity:1}}
.wheelwrap{position:relative;width:250px;height:250px;margin:14px auto 0}
.rim{position:absolute;inset:0;border-radius:50%;background:radial-gradient(circle,#2b1a0a 60%,#5a3714 72%,#c9a45a 74%,#7a5220 80%,#3a230c 100%);box-shadow:0 12px 30px rgba(0,0,0,.6)}
.wheel{position:absolute;inset:15px;border-radius:50%;box-shadow:0 0 0 2px #c9a45a;will-change:transform}
.wheel span{position:absolute;left:50%;top:50%;width:20px;margin-left:-10px;margin-top:-7px;text-align:center;font-size:10px;font-weight:800;color:#fff;line-height:14px;font-family:var(--fb)}
.hub{position:absolute;inset:30%;border-radius:50%;background:radial-gradient(circle at 40% 35%,#f4d98f,#a8782c 60%,#5e3f12);box-shadow:inset 0 0 0 3px rgba(0,0,0,.3),0 0 0 8px rgba(0,0,0,.35)}
.hub i{position:absolute;left:50%;top:50%;width:46%;height:6px;margin:-3px 0 0 -23%;background:#c9a45a;border-radius:3px;box-shadow:0 0 0 1px rgba(0,0,0,.3)}
.hub i::after{content:"";position:absolute;inset:0;background:inherit;transform:rotate(90deg);border-radius:3px}
.balltrack{position:absolute;inset:15px;border-radius:50%;pointer-events:none;will-change:transform}
.ball{position:absolute;left:50%;top:-3px;width:12px;height:12px;margin-left:-6px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fff,#cfd3d8 60%,#8a9099);box-shadow:0 2px 4px rgba(0,0,0,.6);transition:top .45s cubic-bezier(.5,0,.6,1.6)}
.ball.in{top:16px}
.marker{position:absolute;top:-2px;left:50%;margin-left:-8px;width:0;height:0;border-left:8px solid transparent;border-right:8px solid transparent;border-top:14px solid #f5e6b8;filter:drop-shadow(0 2px 2px #000);z-index:3}
.wnum{position:absolute;left:50%;top:50%;width:50px;height:50px;margin:-25px 0 0 -25px;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#fff;font:900 22px var(--fb);border:3px solid #f5e6b8;box-shadow:0 0 24px rgba(0,0,0,.6);animation:opop .4s both;z-index:2}
.rhist{display:flex;gap:4px;justify-content:center;flex-wrap:wrap;min-height:22px}.rhist span{min-width:22px;height:22px;border-radius:11px;font-size:11px;font-weight:800;color:#fff;display:flex;align-items:center;justify-content:center;padding:0 4px;box-sizing:border-box;border:1px solid rgba(255,255,255,.2)}
.rhist span.new{animation:opop .4s both;box-shadow:0 0 0 2px var(--accent)}
.rboard{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:3px}.rboard .zero{grid-column:1 / -1}
.rout{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:3px;margin-top:3px}.rout.six{grid-template-columns:repeat(6,minmax(0,1fr))}
.rcell{position:relative;border:1px solid rgba(255,255,255,.18);border-radius:6px;color:#fff;font-weight:800;font-size:14px;padding:9px 2px;cursor:pointer;font-family:var(--fb);transition:transform .08s,box-shadow .2s;min-width:0;overflow:visible}
.rcell:active{transform:scale(.96)}.rcell.out{background:#0f5132;font-size:12px}.rcell.out.red{background:#c0392b;color:#ff9a8f}.rcell.out.black{background:#15171c;color:#9aa3ad}
.rcell.hot{box-shadow:0 0 0 2px #f5e6b8,0 0 14px rgba(245,230,184,.7);z-index:1}
.rchip{position:absolute;right:-3px;top:-5px;min-width:22px;height:18px;line-height:18px;background:radial-gradient(circle,#fff3c4,#e3b84f);color:#111;border-radius:9px;font-size:9px;padding:0 4px;font-weight:900;box-shadow:0 1px 3px rgba(0,0,0,.6),0 0 0 1px #8a6424;white-space:nowrap;z-index:2;animation:opop .25s both}
.betrow{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;align-items:center;margin:0 -18px;padding:2px 18px;-webkit-overflow-scrolling:touch}.betrow::-webkit-scrollbar{display:none}
.betrow .chip{flex:none;min-width:0;padding:9px 12px;white-space:nowrap}.betlbl{flex:none;font:800 11px var(--fb);letter-spacing:1.5px;text-transform:uppercase;color:var(--mute);margin-right:2px}
.betinfo{font-size:12px;color:var(--mute);margin-top:6px}.betinfo b{color:var(--ink)}
.gamefoot{position:sticky;bottom:0;z-index:20;margin:10px -18px 0;padding:10px 18px 16px;background:linear-gradient(180deg,transparent,var(--top) 28%)}
.gamefoot+.muted,.gamefoot+.panel{margin-top:16px!important}
.bjacts{display:grid;grid-template-columns:1fr 1fr 1fr 1fr;gap:6px}.bjacts .btn{padding:13px 2px;font-size:14px}
.betsum{display:flex;flex-wrap:wrap;gap:5px;justify-content:center;margin:-4px 0 4px}.betsum span{font-size:11px;background:var(--surf2);border:1px solid var(--line2);border-radius:10px;padding:3px 8px;color:var(--ink2)}.betsum b{color:var(--accent2)}
.sheet-bg{position:fixed;inset:0;z-index:200;background:rgba(0,0,0,.55);display:flex;align-items:flex-end;justify-content:center;animation:fade .2s}
.sheet{width:100%;max-width:480px;max-height:calc(100dvh - 16px);overflow-y:auto;box-sizing:border-box;background:var(--surf);border-top:1px solid var(--line);border-radius:18px 18px 0 0;padding:12px 14px 14px;box-shadow:0 -10px 40px rgba(0,0,0,.6);animation:sheetup .28s cubic-bezier(.2,.9,.3,1)}
@keyframes sheetup{from{transform:translateY(60%);opacity:.4}to{transform:none;opacity:1}}
.sheet-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:8px}.sheet-head b{font-family:var(--fd);font-size:16px;display:inline;color:var(--ink);margin-right:8px}.sheet-head .btn.sm{padding:7px 14px}.sheet-head small{font-size:12px;color:var(--mute)}
.sheet .betrow{margin:0 -14px;padding:2px 14px}.sheet .betinfo{display:none}.sheet .rboard{margin-top:8px;gap:2px}.sheet .rout{gap:2px;margin-top:2px}
.sheet .rcell{height:clamp(23px,calc((100dvh - 262px) / 16),34px);padding:0 2px;font-size:12px;line-height:1}.sheet .rchip{top:-4px;height:15px;line-height:15px;font-size:8px}
.sheet-foot{position:sticky;bottom:-14px;margin:8px -14px -14px;padding:8px 14px 12px;background:var(--surf)}
.ractions{display:grid;grid-template-columns:1fr 1fr 1.4fr;gap:8px;margin-top:12px}.ractions.two{grid-template-columns:1fr 1.6fr;margin-top:0}
.betchips .chip{padding:10px 4px;min-width:52px}
.felt-box{background:radial-gradient(ellipse at 50% 30%,#1f7a4f,#0c4029);border-radius:var(--rp);padding:14px;border:1px solid var(--line);box-shadow:inset 0 0 30px rgba(0,0,0,.35)}
.felt-box .lbl{color:#f5e6b8}.cardrow{display:flex;gap:6px;flex-wrap:wrap;min-height:80px;align-items:flex-start}.cardrow .card{position:relative;flex:none}
.card.deal{animation:dealin .38s cubic-bezier(.2,.9,.3,1.1) both}.card.flip{animation:flipin .45s ease-out both}.card.third{transform:rotate(90deg);margin:0 14px}
@keyframes dealin{0%{transform:translate(40px,-60px) rotate(12deg) scale(.7);opacity:0}100%{opacity:1}}
@keyframes flipin{0%{transform:rotateY(90deg) scale(.9)}100%{transform:none}}
.card.third.deal{animation-name:dealin3}@keyframes dealin3{0%{transform:translate(40px,-60px) rotate(40deg) scale(.7);opacity:0}100%{transform:rotate(90deg);opacity:1}}
.bjrow{padding:6px;border-radius:10px;border:1px solid transparent;transition:border-color .2s,background .2s}
.bjrow.act{border-color:#f5e6b8;background:rgba(255,255,255,.06)}.bjrow.won{border-color:rgba(74,222,128,.6)}.bjrow.lost{opacity:.75}
.bjtag{display:flex;align-items:center;gap:8px;color:#f5e6b8;font:800 12px var(--fb);letter-spacing:1.5px;text-transform:uppercase;margin-bottom:6px;flex-wrap:wrap}
.bjtag b{background:rgba(0,0,0,.45);color:#fff;border-radius:10px;padding:2px 9px;letter-spacing:0;text-transform:none;font-size:13px}
.bjtag span{margin-left:auto;color:#fff;letter-spacing:0;background:rgba(0,0,0,.3);border-radius:10px;padding:2px 8px}
.bjline{text-align:center;font:700 10px var(--fb);letter-spacing:2px;text-transform:uppercase;color:rgba(245,230,184,.55);margin:6px 0;min-height:12px}
.slotbox{position:relative;padding:16px 12px;border-radius:var(--rp);background:linear-gradient(180deg,#5a1010,#240606);border:2px solid #c9a45a;box-shadow:0 10px 30px rgba(0,0,0,.5),inset 0 0 0 4px rgba(0,0,0,.35)}
.slotlights{position:absolute;inset:4px;border-radius:calc(var(--rp) - 2px);pointer-events:none;background:radial-gradient(circle,#ffe08a 2px,transparent 3px) 0 0/16px 16px;opacity:.35;-webkit-mask:linear-gradient(#000,#000) top/100% 8px no-repeat,linear-gradient(#000,#000) bottom/100% 8px no-repeat;mask:linear-gradient(#000,#000) top/100% 8px no-repeat,linear-gradient(#000,#000) bottom/100% 8px no-repeat}
.reels{position:relative;display:flex;gap:8px;justify-content:center}
.reel{flex:1;max-width:96px;height:198px;overflow:hidden;border-radius:10px;background:linear-gradient(180deg,#9a9a9a,#fff 28%,#fff 72%,#9a9a9a);box-shadow:inset 0 0 12px rgba(0,0,0,.5)}
.strip{will-change:transform}.sym{height:66px;display:flex;align-items:center;justify-content:center;font-size:42px;line-height:1}
.payline{position:absolute;left:-4px;right:-4px;top:50%;height:66px;margin-top:-33px;border-top:2px solid rgba(245,230,184,.6);border-bottom:2px solid rgba(245,230,184,.6);pointer-events:none;border-radius:4px}
.reels.win .payline{border-color:#ffe08a;box-shadow:0 0 18px #ffd54a,inset 0 0 18px rgba(255,213,74,.5);animation:pulse .5s 4}
.seven{font-family:Georgia,serif;font-weight:900;color:#d4142c}.sym .seven{font-size:50px}
.paytable{display:grid;grid-template-columns:1fr 1fr;gap:6px 16px}.paytable div{display:flex;justify-content:space-between;gap:6px}
.hilo{text-align:center}.trail{display:flex;gap:3px;justify-content:center;min-height:43px;opacity:.7}.trail .card{position:relative;flex:none;font-size:10px!important}
.hlcard{display:flex;justify-content:center;margin:10px 0;perspective:600px;min-height:136px}.hlcard .card{position:relative}
.hlinfo{color:#f5e6b8;font-size:13px;font-weight:600}.hlinfo b{color:#fff}
.hlbtn small{display:block;font-family:var(--fb);font-size:11px;font-weight:700;opacity:.85;margin-top:2px;letter-spacing:0}
.bacside{padding:6px;border-radius:10px;border:1px solid transparent;margin-bottom:6px;transition:border-color .3s,background .3s}.bacside:last-child{margin-bottom:0}
.bacside.won{border-color:#f5e6b8;background:rgba(255,255,255,.07)}.bacside.P .bjtag b{background:#1d4ed8}.bacside.B .bjtag b{background:#b91c1c}
.road{display:grid;grid-template-rows:repeat(6,14px);grid-auto-flow:column;gap:2px;overflow-x:auto;padding:6px;background:#f4efe1;border-radius:8px;justify-content:start;margin-top:2px}
.road span{width:14px;height:14px;border-radius:50%;font:800 8px/14px var(--fb);text-align:center;color:transparent;box-sizing:border-box;border:1px solid rgba(0,0,0,.06)}
.road .rP{border:2px solid #1d4ed8}.road .rB{border:2px solid #b91c1c}.road .rT{background:#16a34a;border-color:#16a34a}
.bacbets .chip small{font-size:11px}.bacbets .chip.player.on{border-color:#3b82f6;box-shadow:0 0 0 1px #3b82f6,0 0 14px rgba(59,130,246,.4)}.bacbets .chip.banker.on{border-color:#ef4444;box-shadow:0 0 0 1px #ef4444,0 0 14px rgba(239,68,68,.4)}.bacbets .chip.tie.on{border-color:#22c55e;box-shadow:0 0 0 1px #22c55e,0 0 14px rgba(34,197,94,.4)}
.chip.mode{text-align:left;padding:10px 11px;display:flex;flex-direction:column;gap:3px}.chip.mode b{font-size:13.5px;color:inherit}.chip.mode small{font-size:11px;font-weight:600;opacity:.8;line-height:1.25}
.chip .mic{display:inline-block;width:18px;color:var(--accent)}
.chip small{display:block;font-size:11px;opacity:.8}.chip.allin{color:var(--neg);border-color:var(--neg)}.chip.allin.on{color:var(--neg);box-shadow:0 0 0 1px var(--neg),0 0 16px rgba(239,68,68,.35)}.chip.locked{opacity:.45}
.clock{position:relative;height:16px;margin:2px 14px 0;border-radius:8px;background:rgba(0,0,0,.35);overflow:hidden;border:1px solid var(--line)}.clock.off{visibility:hidden}
.clock .fill{position:absolute;left:0;top:0;bottom:0;background:var(--accent);transition:width .2s linear}.clock.low .fill{background:var(--neg)}
.clock span{position:relative;display:block;text-align:center;font-size:11px;font-weight:800;line-height:16px;color:#fff;text-shadow:0 1px 2px #000}
.emote{position:absolute;top:-6px;left:50%;font-size:30px;z-index:20;animation:emo 2.6s ease-out forwards;pointer-events:none}
@keyframes emo{0%{transform:translate(-50%,10px) scale(.4);opacity:0}15%{transform:translate(-50%,0) scale(1.15);opacity:1}80%{opacity:1}100%{transform:translate(-50%,-26px) scale(1);opacity:0}}
.away{position:absolute;top:2px;right:4px;font-size:9px;font-weight:800;color:var(--neg);text-transform:uppercase;letter-spacing:1px}
.emobar{display:flex;justify-content:center;gap:6px;margin:2px 0 0}.emobar button{background:var(--surf2);border:1px solid var(--line2);border-radius:20px;font-size:17px;padding:2px 9px;cursor:pointer}
.code{font-family:var(--fd);font-size:54px;font-weight:900;letter-spacing:14px;text-align:center;color:var(--accent2);margin:4px 0 2px;padding-left:14px}
.codein{font-size:30px!important;letter-spacing:12px;text-align:center;font-weight:900!important}
.seatrow{display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid var(--line)}.seatrow:last-child{border-bottom:none}.seatrow .tagx{margin-left:auto;font-size:11px;font-weight:800;letter-spacing:1px;color:var(--mute);text-transform:uppercase}
.pulse{animation:fadepulse 1.4s ease-in-out infinite}@keyframes fadepulse{50%{opacity:.4}}
.stat{background:var(--surf2);border:1px solid var(--line2);border-radius:var(--r2);padding:12px 6px;text-align:center}
.stat b{display:block;font-family:var(--fd);font-size:21px;color:var(--accent2)}
.stat span{font-size:10px;color:var(--mute);text-transform:uppercase;letter-spacing:1.5px;font-weight:700}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.grid3{display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px}
.cup{display:flex;gap:14px;align-items:center;padding:14px;border-radius:var(--rp);background:var(--surf);border:1px solid var(--line2);margin-bottom:12px;box-shadow:var(--panel-sh)}
.cup.locked{opacity:.5}
.cupname{font-family:var(--fd);font-weight:var(--fdw);font-size:16px}
.crest{width:56px;height:56px;border-radius:50%;flex:none;display:flex;align-items:center;justify-content:center;font-family:var(--fd);font-weight:900;font-size:20px;color:#1a1205;background:radial-gradient(circle at 34% 28%,#fff 0%,var(--c) 38%,color-mix(in srgb,var(--c) 45%,#000) 100%);border:2px solid rgba(255,255,255,.55);box-shadow:inset 0 0 0 4px rgba(0,0,0,.18),inset 0 0 0 5px rgba(255,255,255,.35),0 0 18px color-mix(in srgb,var(--c) 45%,transparent),0 4px 12px rgba(0,0,0,.5);text-shadow:0 1px 0 rgba(255,255,255,.5)}
.crest.lock{--c:#777;filter:grayscale(1)}
.cupemo{flex:none;text-align:center;line-height:1}
.tbl{width:100%;border-collapse:collapse;font-size:14px}
.tbl td,.tbl th{padding:8px 6px;text-align:left;border-bottom:1px solid var(--line2)}
.tbl th{font-family:var(--fd);font-size:10px;color:var(--accent);text-transform:uppercase;letter-spacing:2px}
.tbl tr.me td{color:var(--accent2);font-weight:800}
.pl{font-family:var(--fd);font-weight:900;color:var(--accent)}
input.txt{width:100%;box-sizing:border-box;padding:12px;border-radius:var(--r2);border:1px solid var(--line);background:var(--input);color:var(--ink);font-size:16px;font-weight:600;font-family:var(--fb);outline:none}
input.txt:focus{border-color:var(--accent);box-shadow:0 0 0 3px var(--glow)}
.rules p,.rules li{color:var(--ink2);font-size:14px;line-height:1.6}
.rules h3{font-family:var(--fd);color:var(--accent2);margin:22px 0 6px;font-size:16px;letter-spacing:1.5px}
.menu-btn{display:flex;align-items:center;gap:14px;text-align:left;padding:14px 16px;width:100%;margin-bottom:12px}
.menu-btn .mi{width:40px;height:40px;flex:none;display:flex;align-items:center;justify-content:center;font-size:22px;border:1px solid var(--mi-line);transform:rotate(45deg);border-radius:3px;background:rgba(0,0,0,.2)}
.menu-btn .mi i{transform:rotate(-45deg);font-style:normal}
.menu-btn small{display:block;font-family:var(--fs);font-style:var(--fss);font-weight:600;font-size:15px;opacity:.85;margin-top:3px;letter-spacing:.2px}
.deco{position:absolute;font-family:serif;font-size:120px;color:var(--accent);opacity:var(--deco-o);pointer-events:none}
.place-badge{font-family:var(--fd);font-size:11px;font-weight:900;background:var(--badge,var(--foil));color:var(--badge-ink,var(--on-foil));padding:2px 9px;border-radius:var(--rb);letter-spacing:1px}
.muted{color:var(--mute)}
.chopped{margin:4px 0 14px;display:flex;flex-direction:column;align-items:center;gap:8px}
.ch-names{font-family:var(--fd);font-weight:var(--fdw);font-size:20px;color:var(--ink);letter-spacing:1px}
.ch-stamp{display:inline-block;font-family:var(--fd);font-weight:900;font-size:21px;letter-spacing:2px;color:#fff;background:#c8102e;padding:7px 16px;border:3px double #fff;border-radius:4px;transform:rotate(-4deg);box-shadow:0 0 0 2px #c8102e,0 8px 20px rgba(0,0,0,.4);animation:stamp .45s cubic-bezier(.2,1.6,.4,1) .15s both}
@keyframes stamp{0%{transform:rotate(-4deg) scale(2.6);opacity:0}100%{transform:rotate(-4deg) scale(1);opacity:1}}
.tgrid{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.tprev{border-radius:10px;overflow:hidden;cursor:pointer;border:2px solid transparent;background:var(--menu);text-align:left;padding:0;font:inherit;color:var(--ink);box-shadow:0 4px 14px rgba(0,0,0,.4)}
.tprev.on{border-color:#fff;box-shadow:0 0 0 3px var(--accent),0 6px 18px rgba(0,0,0,.5)}
.tprev .tp-felt{height:74px;background:var(--felt);position:relative;border-bottom:1px solid var(--line2)}
.tprev .tp-name{padding:8px 10px 2px;font-family:var(--fd);font-weight:var(--fdw);font-size:14px;color:var(--accent2)}
.tprev .tp-desc{padding:0 10px 10px;font-size:11px;color:var(--mute);line-height:1.35}
@keyframes pop{0%{transform:translate(-50%,-50%) scale(.5) translateY(60px);opacity:0}100%{opacity:1}}
@keyframes pulse{0%,100%{filter:brightness(1)}50%{filter:brightness(1.3)}}
@keyframes fade{from{opacity:0}to{opacity:1}}
@keyframes rise{from{transform:translateY(30px);opacity:0}to{transform:none;opacity:1}}
@keyframes drop{from{transform:translate(-50%,-20px);opacity:0}to{transform:translate(-50%,0);opacity:1}}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
`;

/* ----------------------------- Components ---------------------------- */
function Card({ c, w = 58, sel, onClick, back, style, cls = "" }) {
  const h = Math.round(w * 1.42);
  if (back) return <div className={"card back " + cls} style={{ width: w, height: h, ...style }} />;
  return (
    <div
      className={"card " + (sel ? "sel " : "") + cls}
      onClick={onClick}
      style={{ width: w, height: h, fontSize: w * 0.34, color: isRed(c) ? "var(--red)" : "var(--blk)", ...style }}
    >
      <div className="cr">{RANKS[rankOf(c)]}<br /><span>{SUITS[suitOf(c)]}</span></div>
      <div className="cs">{SUITS[suitOf(c)]}</div>
    </div>
  );
}

function Hand({ cards, sel, onToggle, hidden, w = 60 }) {
  const n = cards.length;
  const h = Math.round(w * 1.42);
  const width = n ? Math.min(n * w * 0.72 + w * 0.28, 9999) : 0;
  return (
    <div className="hand" style={{ width: `min(100%, ${width}px)`, height: h }}>
      {cards.map((c, i) => (
        <Card
          key={c}
          c={c}
          w={w}
          back={hidden}
          sel={!hidden && sel.includes(c)}
          onClick={hidden ? undefined : () => onToggle(c)}
          style={{ left: n > 1 ? `calc(${i} * (100% - ${w}px) / ${n - 1})` : `calc(50% - ${w / 2}px)`, top: 0, zIndex: i }}
        />
      ))}
    </div>
  );
}

function Mono({ name, size = 48, me, on, hidden, av }) {
  const theme = useContext(ThemeCtx);
  if (theme.emoji && av)
    return <div className={"av emo" + (on ? " on" : "")} style={{ width: size, height: size, fontSize: size * 0.55 }}>{hidden ? "❔" : av}</div>;
  const ch = hidden ? "?" : ((name || "?").trim()[0] || "?").toUpperCase();
  return (
    <div className={"av" + (me ? " me" : "") + (on ? " on" : "")} style={{ width: size, height: size, fontSize: size * 0.44 }}>{ch}</div>
  );
}
function Crest({ cup, locked, size = 56 }) {
  const theme = useContext(ThemeCtx);
  if (theme.cupEmoji)
    return <div className="cupemo" style={{ width: size, fontSize: size * 0.68 }}>{locked ? "🔒" : CUP_EMOJI[CUPS.indexOf(cup)]}</div>;
  return (
    <div className={"crest" + (locked ? " lock" : "")} style={{ "--c": cup.color, width: size, height: size, fontSize: size * (cup.icon.length > 2 ? 0.3 : 0.38) }}>
      {locked ? "◆" : cup.icon}
    </div>
  );
}
function Cash({ v, onClick }) {
  if (onClick) return <span className="cash" onClick={onClick}><span className="coin" />{Math.abs(v) >= 1e9 ? moneyShort(v) : money(v)}</span>;
  return <span className="cash"><span className="coin" />{Math.abs(v) >= 1e9 ? moneyShort(v) : money(v)}</span>;
}

function Seat({ p, active, last, showDiff, emote, away, open }) {
  const n = p.hand.length;
  const faceUp = open && !p.finished && n > 0 && p.hand[0] >= 0;
  return (
    <div className={"seat" + (active ? " active" : "")}>
      {emote && <div key={emote.id} className="emote">{emote.e}</div>}
      {away && <div className="away">offline</div>}
      <Mono name={p.name} av={p.avatar} />
      <div className="nm">{p.name}</div>
      {p.finished ? (
        <div className="place-badge">{ordinal(p.place)}</div>
      ) : (
        <div className={"cnt" + (n <= 2 ? " warn" : "")}><span className="mini" />{n}{n === 1 ? " · LAST" : ""}</div>
      )}
      {showDiff && p.diff && !faceUp && (
        <div className="tag" style={{ color: DIFFS[p.diff].color }}>{DIFFS[p.diff].label.toUpperCase()}</div>
      )}
      {faceUp && (
        <div className="openhand">{p.hand.map((c) => <span key={c} className={isRed(c) ? "r" : ""}>{RANKS[rankOf(c)]}<i>{SUITS[suitOf(c)]}</i></span>)}</div>
      )}
      <div style={{ height: 20 }}>
        {last && <div className={"bubble" + (last === "Pass" ? " pass" : "")}>{last}</div>}
      </div>
    </div>
  );
}

function ModePicker({ variant, clock, onVariant, onClock }) {
  return (
    <>
      <div className="lbl">Game mode</div>
      <div className="modegrid">
        {VARIANT_ORDER.map((k) => (
          <button key={k} className={"chip mode" + (variant === k ? " on" : "")} onClick={() => onVariant(k)}>
            <b><span className="mic">{VARIANTS[k].icon}</span>{VARIANTS[k].name}</b>
            <small>{VARIANTS[k].desc}</small>
          </button>
        ))}
      </div>
      <div className="lbl">Shot clock</div>
      <div className="chips">
        {CLOCKS.map((c) => (
          <button key={c} className={"chip" + (clock === c ? " on" : "")} onClick={() => onClock(c)}>{c ? `⏱ ${c}s` : "Off"}</button>
        ))}
      </div>
    </>
  );
}
function ClockBar({ deadline }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!deadline) return;
    setNow(Date.now());
    const i = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(i);
  }, [deadline]);
  if (!deadline) return <div className="clock off" />;
  const left = Math.max(0, deadline.at - now), f = Math.min(1, left / deadline.total);
  return (
    <div className={"clock" + (f < 0.3 ? " low" : "")}>
      <div className="fill" style={{ width: f * 100 + "%" }} />
      <span>⏱ {Math.ceil(left / 1000)}s</span>
    </div>
  );
}
const chipLabel = (v) => (v >= 1e6 ? moneyShort(v) : v >= 10000 ? "$" + v / 1000 + "K" : money(v));
function StakePicker({ stake, bank, onStake }) {
  const shown = STAKES.filter((v) => v <= Math.max(bank, 25));
  const next = STAKES.find((v) => v > bank);
  const all = Math.floor(bank);
  return (
    <>
      <div className="chips">
        {shown.map((v) => (
          <button key={v} className={"chip" + (stake === v ? " on" : "")} onClick={() => onStake(v)}>{chipLabel(v)}</button>
        ))}
        {next && <button className="chip locked" disabled>🔒 {chipLabel(next)}</button>}
        {all >= 25 && (
          <button className={"chip allin" + (stake === all && !shown.includes(all) ? " on" : "")} onClick={() => onStake(all)}>ALL IN<small>{all >= 1e9 ? moneyShort(all) : money(all)}</small></button>
        )}
      </div>
      <div className="row" style={{ marginTop: 10 }}>
        <span className="muted" style={{ fontSize: 13, whiteSpace: "nowrap" }}>Custom bet $</span>
        <input className="txt" inputMode="numeric" value={stake ? String(stake) : ""} placeholder="25"
          onChange={(e) => onStake(Math.min(10000000, parseInt(e.target.value.replace(/\D/g, "") || "0", 10)))} />
      </div>
      {next && <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>Bigger tables unlock as your bankroll grows — next: {money(next)}.</div>}
    </>
  );
}

function Modal({ children, onClose }) {
  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>{children}</div>
    </div>
  );
}

function Back({ onClick, title, right }) {
  return (
    <div className="topbar">
      <button className="btn ghost sm" onClick={onClick}>← Back</button>
      <div style={{ fontWeight: 900, fontSize: 18 }}>{title}</div>
      <div style={{ minWidth: 70, textAlign: "right" }}>{right}</div>
    </div>
  );
}

/* ================================ APP ================================ */
export default function TienLen() {
  const initRef = useRef(null);
  if (!initRef.current) initRef.current = loadSave();
  const init = initRef.current;

  const [save, setSaveState] = useState(init);
  const saveRef = useRef(save);
  const update = (fn) => {
    const ns = typeof fn === "function" ? fn(saveRef.current) : fn;
    saveRef.current = ns;
    setSaveState(ns);
  };

  const [game, setGame] = useState(init.activeGame ? init.activeGame.game : null);
  const [cfg, setCfg] = useState(init.activeGame ? init.activeGame.cfg : null);
  const gameRef = useRef(game);
  const cfgRef = useRef(cfg);
  const commit = (g) => { gameRef.current = g; setGame(g); };
  const setConfig = (c) => { cfgRef.current = c; setCfg(c); };

  const [screen, setScreen] = useState("menu");
  const [result, setResult] = useState(null);
  const [revealed, setRevealed] = useState(false);
  const [sel, setSel] = useState([]);
  const [toast, setToast] = useState(null);
  const [modal, setModal] = useState(null);
  const [hint, setHint] = useState(null);
  const [thinking, setThinking] = useState(false);
  const [deadline, setDeadline] = useState(null);
  const [emotes, setEmotes] = useState({});
  const [joinCode, setJoinCode] = useState("");
  const netRef = useRef(null);
  const [net, setNet] = useState(null);
  const syncNet = () => setNet(netRef.current ? { ...netRef.current.ui, role: netRef.current.role } : null);
  const live = useRef({});
  const [og, setOg] = useState(null);
  const tapSeq = useRef({ i: 0, armed: 0 });
  const [bankEdit, setBankEdit] = useState(null);

  const S = save.settings;
  const theme = THEMES[S.theme] || THEMES.highroller;
  const L = theme.labels;
  const cn = (cup) => cupName(cup, theme);
  const sfx = (k) => { if (saveRef.current.settings.sound) SFX[k](); };
  const showToast = (msg) => setToast({ msg, id: Math.random() });
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2300);
    return () => clearTimeout(t);
  }, [toast]);

  // ---- persistence ----
  useEffect(() => {
    try {
      const activeGame = game && !game.over && cfg && cfg.mode !== "online" ? { game, cfg } : null;
      localStorage.setItem(SAVE_KEY, JSON.stringify({ ...save, activeGame }));
    } catch (e) { /* storage unavailable */ }
  }, [save, game, cfg]);

  // ---- daily bonus ----
  useEffect(() => {
    const today = new Date().toDateString();
    if (saveRef.current.lastBonus !== today) {
      const first = saveRef.current.lastBonus === "";
      update((s) => (s.lastBonus === today ? s : { ...s, money: s.money + (first ? 0 : 200), lastBonus: today }));
      if (!first) showToast("Daily dividend · +$200");
    }
  }, []);

  // leave the game screen if there is no game to show
  useEffect(() => {
    if (screen === "game" && (!game || !cfg)) setScreen("menu");
  }, [screen, game, cfg]);

  const setSetting = (k, v) => update((s) => ({ ...s, settings: { ...s.settings, [k]: v } }));

  /* ------------------------- settle a finished game ------------------------ */
  function settle(g, c = cfgRef.current) {
    const places = g.players
      .map((p, i) => ({ name: p.name, avatar: p.avatar, place: p.place, idx: i, human: p.human }))
      .sort((a, b) => a.place - b.place);
    const n = g.players.length;
    if (c.mode === "single") {
      const place = g.players[0].place;
      const nets = c.variant === "count" ? countNets(g.players, c.stake, c.difficulty) : null;
      const net = nets ? nets[0] : netForPlace(place, n, c.stake, c.difficulty, c.variant);
      update((s) => {
        const st = { ...s.stats, byDiff: { ...s.stats.byDiff } };
        st.played++;
        const bd = { ...st.byDiff[c.difficulty] };
        bd.p++;
        if (place === 1) { st.wins++; st.streak++; bd.w++; st.bestStreak = Math.max(st.bestStreak, st.streak); } else st.streak = 0;
        st.byDiff[c.difficulty] = bd;
        if (net > 0) { st.totalWon += net; st.biggestWin = Math.max(st.biggestWin, net); } else st.totalLost += -net;
        const h = { t: Date.now(), mode: "Single", detail: `${n}P · ${DIFFS[c.difficulty].label}${c.variant && c.variant !== "classic" ? " · " + VARIANTS[c.variant].name : ""} · ${ordinal(place)}`, net };
        return { ...s, money: Math.max(0, s.money + c.stake + net), stats: st, history: [h, ...s.history].slice(0, 25) };
      });
      setResult({ kind: "single", places, place, net, instant: g.instant, n, variant: c.variant, nets, left: g.players.map((q) => (q.forfeit ? "forfeit ·" : q.hand.length + " left")) });
      place === 1 ? sfx("win") : net >= 0 ? sfx("coin") : sfx("lose");
    } else if (c.mode === "tournament") {
      const t = saveRef.current.tournament;
      const cup = CUPS.find((x) => x.id === t.cupId);
      const points = [...t.points], wins = [...t.wins];
      g.players.forEach((p, i) => { points[i] += POINTS[p.place - 1]; if (p.place === 1) wins[i]++; });
      const gameIdx = t.gameIdx + 1;
      const done = gameIdx >= cup.games;
      const standings = t.names
        .map((nm, i) => ({ name: nm, avatar: t.avatars[i], pts: points[i], wins: wins[i], idx: i }))
        .sort((a, b) => b.pts - a.pts || b.wins - a.wins || a.idx - b.idx);
      const rank = standings.findIndex((x) => x.idx === 0) + 1;
      const prize = done ? (rank === 1 ? cup.prize : rank === 2 ? Math.round(cup.prize * 0.3) : 0) : 0;
      const myPlace = g.players[0].place;
      update((s) => {
        const st = { ...s.stats, byDiff: { ...s.stats.byDiff } };
        st.played++;
        const bd = { ...st.byDiff[cup.diff] };
        bd.p++;
        if (myPlace === 1) { st.wins++; st.streak++; bd.w++; st.bestStreak = Math.max(st.bestStreak, st.streak); } else st.streak = 0;
        st.byDiff[cup.diff] = bd;
        let ns = { ...s, stats: st };
        if (done) {
          st.cupsPlayed++;
          if (prize) { st.totalWon += prize; st.biggestWin = Math.max(st.biggestWin, prize - cup.entry); }
          if (rank === 1) {
            st.cupsWon++;
            ns.trophies = { ...s.trophies, [cup.id]: (s.trophies[cup.id] || 0) + 1 };
            const ci = CUPS.findIndex((x) => x.id === cup.id);
            if (CUPS[ci + 1] && !s.unlocked.includes(CUPS[ci + 1].id)) ns.unlocked = [...s.unlocked, CUPS[ci + 1].id];
          }
          ns.money = s.money + prize;
          ns.tournament = null;
          ns.history = [{ t: Date.now(), mode: cn(cup), detail: `Finished ${ordinal(rank)}`, net: prize - cup.entry }, ...s.history].slice(0, 25);
        } else {
          ns.tournament = { ...t, points, wins, gameIdx };
        }
        return ns;
      });
      setResult({ kind: "tournament", places, standings, done, prize, rank, cup, gameIdx, instant: g.instant, myPlace });
      done ? (rank === 1 ? sfx("win") : sfx("lose")) : myPlace === 1 ? sfx("win") : sfx("coin");
    } else if (c.mode === "online") {
      const N = netRef.current;
      const seat = N && N.seat != null ? N.seat : 0;
      const place = g.players[seat].place;
      const pot = (c.buyIn || 0) * n;
      const won = Math.round(pot * ONLINE_SPLIT[n][place - 1]);
      update((s) => {
        const st = { ...s.stats, played: s.stats.played + 1 };
        if (place === 1) { st.wins++; st.streak++; st.bestStreak = Math.max(st.bestStreak, st.streak); } else st.streak = 0;
        const net = won - (c.buyIn || 0);
        if (net > 0) { st.totalWon += net; st.biggestWin = Math.max(st.biggestWin, net); } else st.totalLost += -net;
        const h = { t: Date.now(), mode: "Online", detail: `${n}P · ${VARIANTS[c.variant || "classic"].name} · ${ordinal(place)}`, net };
        return { ...s, money: s.money + won, stats: st, history: [h, ...s.history].slice(0, 25) };
      });
      setResult({ kind: "online", places, place, won, buyIn: c.buyIn || 0, seat, instant: g.instant, n, variant: c.variant, role: N ? N.role : "host" });
      place === 1 ? sfx("win") : sfx("lose");
    } else {
      const winner = g.players[g.finish[0]].name;
      update((s) => ({
        ...s,
        friends: { ...s.friends, tallies: { ...s.friends.tallies, [winner]: (s.friends.tallies[winner] || 0) + 1 } },
      }));
      setResult({ kind: "friends", places, instant: g.instant, variant: c.variant });
      sfx("win");
    }
  }

  /* ----------------------------- moves ----------------------------- */
  function handleMove(p, cards) {
    const g = gameRef.current;
    if (!g || g.over || g.turn !== p) return;
    const c = cfgRef.current;
    const N = netRef.current;
    if (c.mode === "online" && N && N.role === "guest") {
      // guests send their move; the host checks it and shares the new table
      N.sent = g.moveNo;
      N.room && N.room.presence({ act: { id: N.gid, n: g.moveNo, c: cards && cards.length ? sortCards(cards) : null } }).catch(() => {});
      setSel([]);
      setHint(null);
      syncNet();
      return;
    }
    const ns = applyMove(g, p, cards);
    if (ns.chop) {
      sfx("chop");
      const by = ns.players[ns.chop.by].name, victim = ns.players[ns.chop.victim].name;
      if (c.mode !== "friends" && c.mode !== "online" && ns.chop.by === 0) {
        const bonus = (c.mode === "single" ? Math.max(25, Math.round(c.stake * 0.5)) : 100) * (c.variant === "frenzy" ? 2 : 1);
        update((s) => ({ ...s, money: s.money + bonus, stats: { ...s.stats, chops: s.stats.chops + 1 } }));
        showToast(`♦ Chop ♦  +${money(bonus)} bonus`);
      } else showToast(`♦ ${by} chopped ${victim} ♦`);
    } else if (cards && cards.length) sfx("play");
    else sfx("pass");
    commit(ns);
    setSel([]);
    setHint(null);
    if (c.mode === "friends" && !ns.over && ns.turn !== p && c.variant !== "open") setRevealed(false);
    if (ns.over) setTimeout(() => settle(ns, c), 700);
  }

  // AI driver
  const humanDone = game && cfg && cfg.mode !== "friends" && game.players[0].finished;
  const onlineMode = cfg && cfg.mode === "online";
  const isGuest = onlineMode && net && net.role === "guest";
  useEffect(() => {
    if (!game || game.over || (!onlineMode && (screen !== "game" || modal))) return;
    if (isGuest) return;
    const p = game.players[game.turn];
    if (p.human) return;
    const base = S.speed === "fast" ? 450 : S.speed === "slow" ? 1400 : 850;
    const delay = humanDone ? 260 : base + Math.random() * 300;
    let cancelled = false;
    const finish = (g, mv) => {
      if (!mv && !g.current) mv = [g.players[g.turn].hand[0]];
      handleMove(g.turn, mv);
    };
    const t = setTimeout(() => {
      const g = gameRef.current;
      if (!g || g.over || g.turn !== game.turn) return;
      if (g.players[g.turn].diff !== "extreme") return finish(g, aiChoose(g, g.turn, g.players[g.turn].diff));
      // Extra Hard: look-ahead search, run in small slices so the table stays smooth
      const srch = createSearch(g, g.turn);
      const key = g.moveNo, t0 = Date.now(), budget = humanDone ? 180 : 750;
      const step = () => {
        if (cancelled) return;
        const now = gameRef.current;
        if (!now || now.over || now.moveNo !== key) return;
        srch.run(40);
        if (srch.done() || Date.now() - t0 >= budget) finish(now, srch.best().cards);
        else setTimeout(step, 0);
      };
      step();
    }, p.diff === "extreme" ? Math.max(120, delay - 700) : delay);
    return () => { cancelled = true; clearTimeout(t); };
  }, [game, screen, modal, isGuest]);

  // ---- shot clock: run out of time and you pass (or lead your lowest card) ----
  useEffect(() => {
    const g = gameRef.current, c = cfgRef.current, N = netRef.current;
    setDeadline(null);
    if (N) N.deadlineAt = null;
    if (!g || g.over || !c || !g.rules || !g.rules.clock) return;
    const total = g.rules.clock * 1000;
    if (c.mode === "online" && N && N.role === "guest") {
      if (N.tl > 0) setDeadline({ at: N.recvAt + N.tl, total });
      return;
    }
    if (c.mode !== "online" && (screen !== "game" || modal)) return;
    const pl = g.players[g.turn];
    if (!pl.human) return;
    if (c.mode === "friends" && !revealed) return;
    const at = Date.now() + total;
    if (N) N.deadlineAt = at;
    setDeadline({ at, total });
    const key = g.moveNo, turn = g.turn;
    const t = setTimeout(() => {
      const now = gameRef.current;
      if (!now || now.over || now.moveNo !== key || now.turn !== turn) return;
      const mv = now.current ? (mustPlay(now, turn) ? cheapestBeat(now, turn) : null) : [now.players[turn].hand[0]];
      showToast(`⏱ Time's up · ${now.players[turn].name} ${mv ? (now.current ? "played " + comboName(classify(mv)) : "led " + cardName(mv[0])) : "passed"}`);
      live.current.handleMove(turn, mv);
    }, total);
    return () => clearTimeout(t);
  }, [game && game.moveNo, game && game.over, game && game.players.length, screen, revealed, !!modal, cfg]);

  function skipToEnd() {
    const g = gameRef.current;
    if (!g || g.over) return;
    const ns = runOut(g);
    commit(ns);
    settle(ns);
  }

  /* ---------------------------- starters ---------------------------- */
  function botSeats(k, diff) {
    const names = shuffle(BOT_NAMES).slice(0, k);
    const avs = shuffle(AVATARS).slice(0, k);
    return names.map((name, i) => ({ name, avatar: avs[i], human: false, diff }));
  }
  function launch(g, c) {
    setConfig(c);
    commit(g);
    setResult(null);
    setSel([]);
    setHint(null);
    setRevealed(c.mode !== "friends" || c.variant === "open");
    setScreen("game");
    if (g.over) setTimeout(() => settle(g, c), 900);
  }
  function startSingle() {
    const { difficulty, players, stake } = saveRef.current.settings;
    if (!(stake >= 25)) return showToast("Minimum bet is $25");
    if (saveRef.current.money < stake) return showToast("Not enough money for that stake");
    update((s) => ({ ...s, money: s.money - stake }));
    const seats = [{ name: saveRef.current.settings.name || "You", avatar: "😀", human: true, diff: null }, ...botSeats(players - 1, difficulty)];
    const { variant, clock } = saveRef.current.settings;
    launch(newGame(seats, { variant, clock }), { mode: "single", difficulty, stake, n: players, variant });
  }
  function enterCup(cup) {
    if (saveRef.current.money < cup.entry) return showToast("Not enough money to enter");
    const bots = botSeats(3, cup.diff);
    update((s) => ({
      ...s,
      money: s.money - cup.entry,
      tournament: {
        cupId: cup.id, gameIdx: 0,
        names: [s.settings.name || "You", ...bots.map((b) => b.name)],
        avatars: ["😀", ...bots.map((b) => b.avatar)],
        points: [0, 0, 0, 0], wins: [0, 0, 0, 0],
      },
    }));
    sfx("coin");
  }
  function playCupGame() {
    const t = saveRef.current.tournament;
    const cup = CUPS.find((x) => x.id === t.cupId);
    const seats = t.names.map((name, i) => ({ name, avatar: t.avatars[i], human: i === 0, diff: i === 0 ? null : cup.diff }));
    launch(newGame(seats), { mode: "tournament", difficulty: cup.diff, cupId: cup.id, n: 4 });
  }
  function startFriends() {
    const f = saveRef.current.friends;
    const seats = f.names.slice(0, f.count).map((name, i) => ({ name: name.trim() || `Player ${i + 1}`, avatar: FRIEND_AVATARS[i], human: true, diff: null }));
    const { variant, clock } = saveRef.current.settings;
    launch(newGame(seats, { variant, clock }), { mode: "friends", n: f.count, variant });
  }

  function forfeit() {
    const g = gameRef.current, c = cfgRef.current;
    setModal(null);
    if (!g || g.over) { commit(null); setScreen("menu"); return; }
    if (c.mode === "friends") { commit(null); setScreen("menu"); return; }
    if (c.mode === "online") { leaveOnline(); setScreen("online"); return; }
    // human takes last place, bots play it out
    const s = JSON.parse(JSON.stringify(g));
    s.players[0].hand = [];
    s.players[0].finished = true;
    s.players[0].place = s.players.length;
    s.players[0].forfeit = true;
    let ns = s;
    const remaining = () => ns.players.filter((p) => !p.finished).length;
    // simulate others while keeping human last
    const finishOrder = [];
    let guard = 0;
    while (remaining() > 1 && guard++ < 3000) {
      if (ns.turn === 0 || ns.players[ns.turn].finished) {
        // move turn to next unfinished
        let i = ns.turn;
        do { i = (i + 1) % ns.players.length; } while (ns.players[i].finished);
        if (ns.leader === 0 || ns.leader == null || ns.players[ns.leader].finished) { ns.current = null; ns.players.forEach((q) => (q.passed = false)); ns.leader = null; }
        ns.turn = i;
      }
      let mv = aiChoose(ns, ns.turn, ns.players[ns.turn].diff || "medium");
      if (!mv && !ns.current) mv = [ns.players[ns.turn].hand[0]];
      const before = ns.finish.length;
      ns = applyMove(ns, ns.turn, mv);
      if (ns.finish.length > before) finishOrder.push(ns.finish[ns.finish.length - 1]);
      if (ns.over) break;
    }
    // assign places: others in finish order, human last
    const order = ns.finish.filter((i) => i !== 0);
    ns.players.forEach((p, i) => { if (i !== 0 && !order.includes(i)) order.push(i); });
    order.forEach((i, k) => (ns.players[i].place = k + 1));
    ns.players[0].place = ns.players.length;
    ns.finish = [...order, 0];
    ns.over = true;
    commit(ns);
    settle(ns, c);
  }

  /* ------------------------------ online ------------------------------ */
  const myName = () => cleanName(saveRef.current.settings.name, "Player");
  function failNet(N, msg) {
    if (netRef.current !== N) return;
    N.ui = { ...N.ui, phase: "error", error: msg, status: "" };
    syncNet();
  }
  function leaveOnline() {
    const N = netRef.current;
    if (!N) return;
    netRef.current = null;
    clearTimeout(N.findT); clearTimeout(N.hostGoneT); clearInterval(N.goneI);
    try { N.unsub && N.unsub(); } catch (e) { /* ignore */ }
    if (N.room) N.room.leave().catch(() => {});
    setNet(null);
    if (cfgRef.current && cfgRef.current.mode === "online") { commit(null); setConfig(null); setResult(null); }
  }
  useEffect(() => () => leaveOnline(), []);
  function lobbyInfo(N) {
    const st = saveRef.current.settings;
    const seats = [{ cid: N.cid, nm: myName() }, ...N.order.map((c) => ({ cid: c, nm: (N.names[c] || {}).nm || "Guest" }))];
    return {
      phase: N.ui.phase, seats,
      cfg: { n: Math.max(seats.length, st.onlineSeats || 2), variant: st.variant, clock: st.clock, diff: st.difficulty, bi: st.onlineBuyIn || 0 },
    };
  }
  function hostPresence(N, extra = {}) {
    if (!N.room || netRef.current !== N) return;
    N.room.presence({ v: 1, role: "host", code: N.code, cid: N.cid, nm: myName(), pk: N.pk, lobby: lobbyInfo(N), ...extra }).catch(() => {});
  }
  async function hostOnline() {
    leaveOnline();
    const N = { role: "host", cid: getCid(), ui: { phase: "connecting", status: "Opening a private table…" }, pks: {}, names: {}, order: [], gid: null, bseq: 0, gone: {}, emoSeen: {}, seat: 0 };
    netRef.current = N; syncNet(); setScreen("online");
    const room = await getRoom();
    if (netRef.current !== N) return;
    if (!room) return failNet(N, onClaude() ? "Online play on Claude needs you to be signed in." : "Couldn't load the online service. Check your connection and try again.");
    try { N.pk = (await myKeys()).pk; } catch (e) { return failNet(N, "This browser can't do secure online play."); }
    let R = null, code = null;
    for (let tries = 0; tries < 4 && !R; tries++) {
      code = String(1000 + Math.floor(Math.random() * 9000));
      try { R = await room.join("chop-" + code); } catch (e) { return failNet(N, "Couldn't open a table right now. Try again in a moment."); }
      await sleep(1200); // someone already hosting this code? pick another
      if (R.peers().some((q) => !q.sameTab && q.presence && q.presence.role === "host")) { await R.leave().catch(() => {}); R = null; }
    }
    if (netRef.current !== N) { if (R) R.leave().catch(() => {}); return; }
    if (!R) return failNet(N, "Couldn't find a free table code. Try again.");
    N.room = R; N.code = code;
    N.ui = { ...N.ui, phase: "lobby", status: "", code, seats: [] };
    hostPresence(N);
    N.unsub = R.onPeers((ch) => live.current.onHostPeers(N, ch.peers));
    // seats that stay offline get taken over by a bot
    N.goneI = setInterval(() => live.current.checkGone(N), 2000);
    syncNet();
  }
  function onHostPeers(N, peers) {
    if (netRef.current !== N) return;
    const guests = peers.filter((q) => !q.sameTab && q.presence && q.presence.role === "guest" && q.presence.code === N.code && typeof q.presence.cid === "string");
    const present = new Map(guests.map((q) => [q.presence.cid, q.presence]));
    N.present = new Set(present.keys());
    let keys = false, roster = false;
    for (const [cid, pr] of present) {
      if (typeof pr.pk === "string" && N.pks[cid] !== pr.pk) { N.pks[cid] = pr.pk; keys = true; }
      const info = { nm: cleanName(pr.nm), ok: pr.ok !== false };
      const old = N.names[cid];
      if (!old || old.nm !== info.nm || old.ok !== info.ok) { N.names[cid] = info; roster = true; }
    }
    emotesFrom(peers, N);
    const g = gameRef.current;
    if (N.ui.phase === "lobby") {
      const order = N.order.filter((c) => present.has(c));
      for (const c of present.keys()) if (!order.includes(c) && order.length < 3) order.push(c);
      if (order.join() !== N.order.join()) { N.order = order; roster = true; }
      N.ui = { ...N.ui, seats: lobbyInfo(N).seats.map((x) => ({ ...x, ok: x.cid === N.cid || (N.names[x.cid] || {}).ok !== false })) };
      if (roster) hostPresence(N);
      syncNet();
      return;
    }
    if (!g) return;
    let awayChanged = false;
    g.players.forEach((q) => {
      if (!q.cid || q.cid === N.cid || !q.human) return;
      if (present.has(q.cid)) { if (N.gone[q.cid]) { delete N.gone[q.cid]; awayChanged = true; } }
      else if (!N.gone[q.cid]) { N.gone[q.cid] = Date.now(); awayChanged = true; }
    });
    if (awayChanged) { N.ui = { ...N.ui, away: Object.keys(N.gone) }; syncNet(); }
    if (keys) broadcast();
    if (!g.over) {
      const q = g.players[g.turn];
      const pr = q.cid && q.cid !== N.cid ? present.get(q.cid) : null;
      const a = pr && pr.act;
      if (a && a.id === N.gid && a.n === g.moveNo) tryRemoteMove(g.turn, a.c);
    }
  }
  function tryRemoteMove(seat, c) {
    const g = gameRef.current;
    if (!g || g.over || g.turn !== seat) return;
    const hand = g.players[seat].hand;
    if (c === null) { if (g.current && !mustPlay(g, seat)) handleMove(seat, null); return; }
    if (!Array.isArray(c) || !c.length || c.length > 13 || !c.every((x) => hand.includes(x)) || new Set(c).size !== c.length) return;
    useRules(g);
    const combo = classify(c);
    if (!combo || !beats(combo, g.current ? g.current.combo : null)) return;
    if (g.mustInclude != null && hand.includes(g.mustInclude) && !c.includes(g.mustInclude)) return;
    handleMove(seat, c);
  }
  function checkGone(N) {
    if (netRef.current !== N) return;
    const g = gameRef.current;
    if (!g || g.over || N.ui.phase !== "game") return;
    const now = Date.now();
    const drop = Object.entries(N.gone).filter(([, t]) => now - t > 25000).map(([c]) => c);
    if (!drop.length) return;
    const ng = JSON.parse(JSON.stringify(g));
    ng.players.forEach((q) => { if (drop.includes(q.cid)) { q.human = false; q.diff = "medium"; q.name = cleanName(q.name + " 🤖", "Bot"); q.cid = null; } });
    drop.forEach((c) => delete N.gone[c]);
    N.ui = { ...N.ui, away: Object.keys(N.gone) };
    showToast("A player dropped — a bot took their seat");
    commit(ng);
    syncNet();
  }
  async function broadcast() {
    const N = netRef.current, g = gameRef.current;
    if (!N || N.role !== "host" || !N.room) return;
    const seq = ++N.bseq;
    if (!g || !cfgRef.current || cfgRef.current.mode !== "online") return hostPresence(N, { gs: null, hands: null });
    const tl = g.rules.clock && !g.over && N.deadlineAt ? Math.max(0, N.deadlineAt - Date.now()) : 0;
    const gs = publicState(g, N.gid, tl, cfgRef.current.buyIn || 0);
    const hands = {};
    for (const q of g.players) {
      if (!q.cid || q.cid === N.cid || !N.pks[q.cid]) continue;
      try { hands[q.cid] = await sealFor(N.pks[q.cid], { id: N.gid, n: g.moveNo, h: q.hand }); } catch (e) { /* bad key */ }
    }
    if (seq !== N.bseq || netRef.current !== N) return; // a newer table state went out
    hostPresence(N, { gs, hands });
  }
  function startOnline() {
    const N = netRef.current;
    if (!N || N.role !== "host") return;
    const st = saveRef.current.settings;
    if (N.present) N.order = N.order.filter((c) => N.present.has(c));
    if (!N.order.length) return showToast("Wait for a friend to join first");
    const bi = st.onlineBuyIn || 0;
    if (bi && saveRef.current.money < bi) return showToast("You can't cover that buy-in");
    if (N.order.some((c) => N.names[c] && !N.names[c].ok)) return showToast("A guest can't cover the buy-in");
    const humans = [{ cid: N.cid, name: myName(), avatar: "😀", human: true, diff: null },
      ...N.order.map((c, i) => ({ cid: c, name: (N.names[c] || {}).nm || "Guest", avatar: FRIEND_AVATARS[(i + 1) % 4], human: true, diff: null }))];
    const nSeats = Math.max(humans.length, st.onlineSeats || 2);
    const seats = [...humans, ...botSeats(nSeats - humans.length, st.difficulty).map((b) => ({ ...b, name: b.name + " 🤖" }))];
    if (bi) update((s) => ({ ...s, money: s.money - bi }));
    N.gid = Math.random().toString(36).slice(2, 8);
    N.gone = {};
    N.ui = { ...N.ui, phase: "game", away: [] };
    syncNet();
    launch(newGame(seats, { variant: st.variant, clock: st.clock }), { mode: "online", n: nSeats, buyIn: bi, variant: st.variant, code: N.code });
  }
  function hostToLobby() {
    const N = netRef.current;
    setResult(null);
    commit(null);
    setConfig(null);
    if (!N) return setScreen("online");
    N.ui = { ...N.ui, phase: "lobby" };
    N.gid = null;
    hostPresence(N, { gs: null, hands: null });
    if (N.room) onHostPeers(N, N.room.peers());
    syncNet();
    setScreen("online");
  }
  function guestPresence(N, extra = {}) {
    if (!N.room || netRef.current !== N) return;
    N.room.presence({ v: 1, role: "guest", code: N.code, cid: N.cid, nm: myName(), pk: N.pk, ok: N.ok !== false, ...extra }).catch(() => {});
  }
  async function joinOnline(raw) {
    const code = String(raw || "").replace(/\D/g, "").slice(0, 4);
    if (code.length !== 4) return showToast("Enter the 4-digit table code");
    leaveOnline();
    const N = { role: "guest", cid: getCid(), code, ui: { phase: "connecting", status: `Looking for table ${code}…`, code }, gid: null, seq: 0, emoSeen: {}, ok: true };
    netRef.current = N; syncNet(); setScreen("online");
    const room = await getRoom();
    if (netRef.current !== N) return;
    if (!room) return failNet(N, onClaude() ? "Online play on Claude needs you to be signed in." : "Couldn't load the online service. Check your connection and try again.");
    try { N.pk = (await myKeys()).pk; } catch (e) { return failNet(N, "This browser can't do secure online play."); }
    let R;
    try { R = await room.join("chop-" + code); } catch (e) { return failNet(N, "Couldn't reach the table right now. Try again in a moment."); }
    if (netRef.current !== N) { R.leave().catch(() => {}); return; }
    N.room = R;
    guestPresence(N);
    N.unsub = R.onPeers((ch) => live.current.onGuestPeers(N, ch.peers));
    N.findT = setTimeout(() => { if (netRef.current === N && !N.hostSeen) failNet(N, `No table found with code ${code}. Check the code with your host, and make sure everyone opened the same link.`); }, 16000);
  }
  function onGuestPeers(N, peers) {
    if (netRef.current !== N) return;
    const hp = peers.find((q) => !q.sameTab && q.presence && q.presence.role === "host" && q.presence.code === N.code);
    if (!hp) {
      if (N.hostSeen && !N.hostGoneT) N.hostGoneT = setTimeout(() => {
        if (netRef.current !== N) return;
        N.hostGoneT = null;
        if (cfgRef.current && cfgRef.current.mode === "online" && gameRef.current && !gameRef.current.over) { commit(null); setConfig(null); setResult(null); setScreen("online"); }
        failNet(N, "The host left the table.");
      }, 8000);
      return;
    }
    clearTimeout(N.hostGoneT); N.hostGoneT = null;
    N.hostSeen = true;
    const pr = hp.presence;
    if (typeof pr.pk === "string") N.hostPk = pr.pk;
    const lob = pr.lobby && typeof pr.lobby === "object" ? pr.lobby : {};
    const seats = Array.isArray(lob.seats) ? lob.seats.slice(0, 4).map((x) => ({ cid: x && x.cid, nm: cleanName(x && x.nm) })) : [];
    const lc = lob.cfg && typeof lob.cfg === "object" ? lob.cfg : {};
    const lcfg = { n: Math.min(4, Math.max(2, lc.n | 0)), variant: VARIANTS[lc.variant] ? lc.variant : "classic", clock: CLOCKS.includes(lc.clock) ? lc.clock : 0, diff: DIFFS[lc.diff] ? lc.diff : "medium", bi: Math.max(0, lc.bi | 0) };
    const ok = saveRef.current.money >= lcfg.bi;
    if (ok !== N.ok) { N.ok = ok; guestPresence(N); }
    if (N.ui.phase === "error") return;
    N.ui = { ...N.ui, phase: N.ui.phase === "connecting" ? "lobby" : N.ui.phase, status: "", hostName: cleanName(pr.nm, "Host"), seats, cfg: lcfg, inSeats: seats.some((x) => x.cid === N.cid), ok };
    emotesFrom(peers, N);
    if (pr.gs && typeof pr.gs === "object" && Array.isArray(pr.gs.ps)) guestTable(N, pr.gs, pr.hands && pr.hands[N.cid]);
    else if (cfgRef.current && cfgRef.current.mode === "online") {
      // host went back to the lobby
      N.gid = null; commit(null); setConfig(null); setResult(null); N.ui.phase = "lobby"; setScreen("online");
    }
    syncNet();
  }
  async function guestTable(N, gs, box) {
    const seat = gs.ps.findIndex((q) => q && q.cid === N.cid);
    if (seat < 0) return;
    const seq = ++N.seq;
    let hand = null;
    if (box && N.hostPk) {
      try { const o = await openFrom(N.hostPk, box); if (o && o.id === gs.id && o.n === gs.n && Array.isArray(o.h) && o.h.every(okCard)) hand = o.h; } catch (e) { /* not for us */ }
    }
    if (seq !== N.seq || netRef.current !== N) return;
    if (!hand) { if ((gs.ps[seat].k | 0) === 0) hand = []; else return; }
    let view;
    try { view = viewFromPublic(gs, seat, hand); } catch (e) { return; }
    const fresh = gs.id !== N.gid;
    const prevN = N.lastN;
    N.recvAt = Date.now(); N.tl = Math.max(0, +gs.tl || 0); N.seat = seat; N.lastN = view.moveNo;
    const c = { mode: "online", n: view.players.length, buyIn: Math.max(0, gs.bi | 0), variant: view.rules.variant, code: N.code };
    if (fresh) {
      N.gid = gs.id; N.settled = !!view.over; N.sent = null;
      if (c.buyIn) update((s) => ({ ...s, money: s.money - c.buyIn }));
      N.ui = { ...N.ui, phase: "game" };
      launch(view, c);
      syncNet();
      return;
    }
    commit(view);
    if (prevN !== view.moveNo) {
      if (view.chop) { sfx("chop"); showToast(`♦ ${view.players[view.chop.by].name} chopped ${view.players[view.chop.victim].name} ♦`); }
      else if (view.pile.length && view.pile[view.pile.length - 1].key === view.moveNo) sfx("play");
      else sfx("pass");
      setHint(null);
    }
    if (view.over && !N.settled) { N.settled = true; setTimeout(() => live.current.settle(view, c), 700); }
  }
  function emotesFrom(peers, N) {
    const g = gameRef.current;
    if (!g) return;
    for (const q of peers) {
      const e = q.presence && q.presence.emo;
      if (!e || !EMOTES.includes(e.e) || q.sameTab) continue;
      if (N.emoSeen[q.peer] === e.t) continue;
      const first = N.emoSeen[q.peer] === undefined;
      N.emoSeen[q.peer] = e.t;
      if (first && Date.now() - (+e.t || 0) > 4000) continue;
      const seat = g.players.findIndex((p) => p.cid && p.cid === q.presence.cid);
      if (seat >= 0) showEmote(seat, e.e);
    }
  }
  function showEmote(seat, e) {
    const id = Math.random();
    setEmotes((m) => ({ ...m, [seat]: { e, id } }));
    setTimeout(() => setEmotes((m) => (m[seat] && m[seat].id === id ? { ...m, [seat]: null } : m)), 2700);
  }
  function sendEmote(e) {
    const N = netRef.current;
    if (!N || !N.room) return;
    showEmote(N.seat != null ? N.seat : 0, e);
    N.room.presence({ emo: { e, t: Date.now() } }).catch(() => {});
  }
  live.current = { handleMove, settle, onHostPeers, onGuestPeers, checkGone, startSingle };
  // the host shares every new table state
  useEffect(() => {
    if (cfg && cfg.mode === "online" && netRef.current && netRef.current.role === "host") broadcast();
  }, [game]);
  // host settings changes show up in guests' lobbies
  useEffect(() => {
    const N = netRef.current;
    if (N && N.role === "host" && N.ui.phase === "lobby") hostPresence(N);
  }, [S.variant, S.clock, S.onlineSeats, S.onlineBuyIn, S.difficulty, S.name]);

  /* ------------------------------ derived ------------------------------ */
  const activeGame = game && !game.over && cfg;
  const tour = save.tournament;
  const tourCup = tour ? CUPS.find((x) => x.id === tour.cupId) : null;

  const confirmNew = (fn) => {
    if (activeGame) {
      setModal({
        title: "Game in progress",
        text: cfg.mode === "friends" ? "Abandon the current friends game?" : `Starting something new will forfeit your current game${cfg.mode === "single" ? ` (stake ${money(cfg.stake)})` : ""}.`,
        buttons: [
          { label: "Continue current game", cls: "green", act: () => { setModal(null); setScreen("game"); } },
          { label: "Forfeit & continue", cls: "red", act: () => { forfeit(); setResult(null); commit(null); fn(); } },
        ],
      });
    } else fn();
  };

  /* ============================== SCREENS ============================== */
  let body = null;

  if (screen === "menu") {
    const broke = save.money < 25 && !tour;
    body = (
      <div className="tl-app menu-bg">
        {[{ top: 40, left: -20, transform: "rotate(-20deg)" }, { top: 160, right: -20, transform: "rotate(15deg)" }, { bottom: 60, left: 10 }, { bottom: 200, right: 0 }].map((st, i) => (
          <div key={i} className="deco" style={st}>{(theme.deco || ["♠", "♥", "♦", "♣"])[i]}</div>
        ))}
        <div className="topbar" style={{ background: "transparent" }}>
          <button className="btn ghost sm" onClick={() => setScreen("settings")}>{L.settings}</button>
          <div><Cash v={save.money} onClick={() => {
            const q = tapSeq.current;
            const ok = q.armed && Date.now() - q.armed < 20000;
            q.armed = 0; q.i = 0;
            if (ok) setBankEdit(String(Math.floor(saveRef.current.money)));
          }} /><div className="tier">{tierOf(save.money)}</div></div>
          <button className="btn ghost sm" onClick={() => setScreen("rules")}>{L.help}</button>
        </div>
        <div className="scroll" style={{ position: "relative" }}>
          <div style={{ display: "flex", justifyContent: "center", margin: "10px 0 14px", height: 96, position: "relative" }}>
            {[44, 51, 47, 0].map((c, i) => (
              <Card key={c} c={c} w={58} cls="static" style={{ left: `calc(50% - 29px + ${(i - 1.5) * 34}px)`, top: Math.abs(i - 1.5) * 8, transform: `rotate(${(i - 1.5) * 12}deg)` }} />
            ))}
          </div>
          <div className="title" style={{ fontSize: 68 }}>{"CHOP".split("").map((ch, i) => (
            <span key={i} onClick={() => {
              const q = tapSeq.current;
              if (ch === "CHOP"[q.i]) q.i++; else q.i = ch === "C" ? 1 : 0;
              if (q.i === 4) { q.i = 0; q.armed = Date.now(); }
            }}>{ch}</span>
          ))}</div>
          <div className="rule">♠ ♥ ♦ ♣</div>
          <div className="sub">{L.tagline}</div>
          <div style={{ height: 22 }} />
          {activeGame && (
            <button className="btn gold menu-btn" onClick={() => { sfx("click"); setScreen("game"); }}>
              <span className="mi"><i>▶</i></span><span>{cfg.mode === "online" ? "Back to the Table" : "Continue Game"}<small>{cfg.mode === "single" ? `Single · stake ${money(cfg.stake)}` : cfg.mode === "tournament" ? "Tournament game" : cfg.mode === "online" ? `Online · table ${cfg.code}` : "Friends game"}</small></span>
            </button>
          )}
          <button className="btn menu-btn" onClick={() => { sfx("click"); setScreen("single"); }}>
            <span className="mi"><i>{L.icons[0]}</i></span><span>{L.single}<small>{L.singleSub}</small></span>
          </button>
          <button className="btn purple menu-btn" onClick={() => { sfx("click"); setScreen("tournament"); }}>
            <span className="mi"><i>{L.icons[1]}</i></span><span>{L.tour}<small>{tour ? `${cn(tourCup)} in progress · game ${tour.gameIdx + 1}/${tourCup.games}` : L.tourSub}</small></span>
          </button>
          <button className="btn green menu-btn" onClick={() => { sfx("click"); setScreen("friends"); }}>
            <span className="mi"><i>{L.icons[2]}</i></span><span>{L.friends}<small>{L.friendsSub}</small></span>
          </button>
          <button className="btn menu-btn online-btn" onClick={() => { sfx("click"); setScreen("online"); }}>
            <span className="mi"><i>{theme.emoji ? "📲" : "⇄"}</i></span><span>Play Online{net && net.phase !== "error" ? " · Live" : ""}<small>{net && net.code ? `At table ${net.code}` : "Host or join with a code · phone to phone"}</small></span>
          </button>
          <button className="btn purple menu-btn" onClick={() => { sfx("click"); setScreen("other"); }}>
            <span className="mi"><i>{theme.emoji ? "🎰" : "◎"}</i></span><span>Other Games<small>Roulette, Blackjack & more · unlock with your bankroll</small></span>
          </button>
          <div className="grid2">
            <button className="btn ghost" onClick={() => setScreen("stats")}>{L.stats}</button>
            <button className="btn ghost" onClick={() => setScreen("rules")}>{L.rules}</button>
          </div>
          {broke && (
            <div className="panel" style={{ marginTop: 16, textAlign: "center" }}>
              <div className="sub" style={{ marginTop: 0, marginBottom: 10 }}>Your account is running low.</div>
              <button className="btn gold" onClick={() => {
                update((s) => ({ ...s, money: s.money + 500, stats: { ...s.stats, bailouts: s.stats.bailouts + 1 } }));
                sfx("coin");
                showToast("Line of credit · +$500");
              }}>Extend $500 Line of Credit</button>
            </div>
          )}
          <div style={{ textAlign: "center", marginTop: 18, color: "var(--mute2)", fontSize: 12 }}>
            {L.footer}
          </div>
        </div>
      </div>
    );
  }

  if (screen === "single") {
    const { difficulty, players, stake } = S;
    const stakeOk = save.money >= stake && stake >= 25;
    body = (
      <div className="tl-app menu-bg">
        <Back onClick={() => setScreen("menu")} title={L.single} right={<Cash v={save.money} />} />
        <div className="scroll">
          <div className="lbl">Difficulty</div>
          <div className="chips">
            {Object.entries(DIFFS).map(([k, d]) => (
              <button key={k} className={"chip" + (difficulty === k ? " on" : "")} onClick={() => setSetting("difficulty", k)}>
                <div style={{ color: d.color }}>{d.label}</div>
                <div style={{ fontSize: 11, opacity: 0.8 }}>×{d.mult} payout</div>
              </button>
            ))}
          </div>
          <div className="lbl">Players at the table</div>
          <div className="chips">
            {[2, 3, 4].map((n) => (
              <button key={n} className={"chip" + (players === n ? " on" : "")} onClick={() => setSetting("players", n)}>
                {n} Players<div style={{ fontSize: 11, opacity: 0.8 }}>You + {n - 1} AI</div>
              </button>
            ))}
          </div>
          <ModePicker variant={S.variant} clock={S.clock} onVariant={(v) => setSetting("variant", v)} onClock={(v) => setSetting("clock", v)} />
          <div className="lbl">Stake</div>
          <StakePicker stake={stake} bank={save.money} onStake={(v) => setSetting("stake", v)} />
          <div className="panel" style={{ marginTop: 18 }}>
            <div className="lbl" style={{ marginTop: 0 }}>Payouts</div>
            {S.variant === "count" ? (
              <div style={{ fontSize: 13, lineHeight: 1.5 }}>
                Losers pay <b>{money(Math.round(stake / 10))}</b> per card left, and <b>{money(Math.round(stake * 0.3))}</b> for each 2 (max {money(Math.round(stake * 1.5))}). Go out first to collect it all{DIFFS[difficulty].mult !== 1 ? ` ×${DIFFS[difficulty].mult}` : ""}.
              </div>
            ) : Array.from({ length: players }, (_, i) => {
              const net = netForPlace(i + 1, players, stake, difficulty, S.variant);
              return (
                <div key={i} className="row" style={{ justifyContent: "space-between", padding: "4px 0" }}>
                  <span><span className="pl">{ordinal(i + 1)}</span> place</span>
                  <b style={{ color: net > 0 ? "var(--pos)" : net < 0 ? "var(--neg)" : "var(--ink2)" }}>{net > 0 ? "+" : ""}{money(net)}</b>
                </div>
              );
            })}
            <div className="muted" style={{ fontSize: 12, marginTop: 8 }}>More players & harder AI = bigger wins.{S.variant === "pure" ? " No chops in Pure Play." : ` Land a chop for a bonus of ${money(Math.max(25, stake * 0.5) * (S.variant === "frenzy" ? 2 : 1))}!`}{S.variant === "sudden" ? " Sudden Death: winner takes all." : ""}</div>
          </div>
          <div style={{ height: 16 }} />
          <button className="btn gold wide" disabled={!stakeOk} onClick={() => confirmNew(startSingle)}>
            {stakeOk ? `Deal Cards · ${money(stake)}` : stake < 25 ? "Minimum bet $25" : "Not enough money"}
          </button>
        </div>
      </div>
    );
  }

  if (screen === "tournament") {
    body = (
      <div className="tl-app menu-bg">
        <Back onClick={() => setScreen("menu")} title="Tournaments" right={<Cash v={save.money} />} />
        <div className="scroll">
          {tour ? (
            <div>
              <div className="panel" style={{ textAlign: "center", borderColor: tourCup.color }}>
                <div style={{ display: "flex", justifyContent: "center", marginBottom: 10 }}><Crest cup={tourCup} size={78} /></div>
                <div className="cupname" style={{ fontSize: 22, color: tourCup.color }}>{cn(tourCup)}</div>
                <div style={{ color: "var(--mute)", fontSize: 13, margin: "4px 0 12px" }}>
                  Game {Math.min(tour.gameIdx + 1, tourCup.games)} of {tourCup.games} · {DIFFS[tourCup.diff].label} AI · Prize {money(tourCup.prize)}
                </div>
                <div style={{ display: "flex", gap: 4, justifyContent: "center", marginBottom: 12 }}>
                  {Array.from({ length: tourCup.games }, (_, i) => (
                    <div key={i} style={{ width: 22, height: 8, borderRadius: 4, background: i < tour.gameIdx ? tourCup.color : "rgba(255,255,255,.15)" }} />
                  ))}
                </div>
                <table className="tbl">
                  <thead><tr><th>#</th><th>Player</th><th>Wins</th><th>Pts</th></tr></thead>
                  <tbody>
                    {tour.names.map((nm, i) => ({ nm, i, pts: tour.points[i], w: tour.wins[i] }))
                      .sort((a, b) => b.pts - a.pts || b.w - a.w || a.i - b.i)
                      .map((r, k) => (
                        <tr key={r.i} className={r.i === 0 ? "me" : ""}>
                          <td className="pl">{k + 1}</td><td>{theme.emoji ? tour.avatars[r.i] + " " : ""}{r.nm}</td><td>{r.w}</td><td>{r.pts}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
                <div style={{ fontSize: 12, color: "var(--mute)", margin: "10px 0" }}>Points per game: 1st 5 · 2nd 3 · 3rd 1 · 4th 0. Finish 1st overall for the full prize, 2nd for 30%.</div>
                {activeGame && cfg.mode === "tournament" ? (
                  <button className="btn gold wide" onClick={() => setScreen("game")}>▶ Resume Game</button>
                ) : (
                  <button className="btn gold wide" onClick={() => confirmNew(playCupGame)}>Play Game {tour.gameIdx + 1}</button>
                )}
                <div style={{ height: 10 }} />
                <button className="btn red sm" onClick={() => setModal({
                  title: "Withdraw from cup?",
                  text: `You'll lose your ${money(tourCup.entry)} entry fee.`,
                  buttons: [
                    { label: "Keep playing", cls: "ghost", act: () => setModal(null) },
                    {
                      label: "Withdraw", cls: "red", act: () => {
                        if (gameRef.current && !gameRef.current.over && cfgRef.current.mode === "tournament") commit(null);
                        update((s) => ({ ...s, tournament: null, stats: { ...s.stats, cupsPlayed: s.stats.cupsPlayed + 1 } }));
                        setModal(null);
                      },
                    },
                  ],
                })}>Withdraw</button>
              </div>
            </div>
          ) : (
            <div>
              <div style={{ color: "var(--mute)", fontSize: 13, marginBottom: 12, textAlign: "center" }}>
                Four-seat invitationals. Win a cup to receive an invitation to the next.
              </div>
              {CUPS.map((cup) => {
                const locked = !save.unlocked.includes(cup.id);
                const t = save.trophies[cup.id] || 0;
                return (
                  <div key={cup.id} className={"cup" + (locked ? " locked" : "")} style={{ borderColor: locked ? undefined : cup.color + "55" }}>
                    <Crest cup={cup} locked={locked} />
                    <div style={{ flex: 1 }}>
                      <div className="cupname" style={{ color: cup.color }}>{cn(cup)} {t ? <span style={{ fontSize: 12, color: "var(--accent)" }}>♛×{t}</span> : null}</div>
                      <div style={{ fontSize: 12, color: "var(--ink2)" }}>{cup.games} games · <span style={{ color: DIFFS[cup.diff].color }}>{DIFFS[cup.diff].label}</span></div>
                      <div style={{ fontSize: 12, color: "var(--accent)", fontWeight: 800 }}>{L.purse} {money(cup.prize)}</div>
                    </div>
                    <button className="btn gold sm" disabled={locked || save.money < cup.entry} onClick={() => enterCup(cup)}>
                      {locked ? L.invite : `${L.buyIn} ${money(cup.entry)}`}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (screen === "friends") {
    const f = save.friends;
    const setF = (k, v) => update((s) => ({ ...s, friends: { ...s.friends, [k]: v } }));
    body = (
      <div className="tl-app menu-bg">
        <Back onClick={() => setScreen("menu")} title={L.friends} />
        <div className="scroll">
          <div className="panel" style={{ fontSize: 13, color: "var(--ink2)" }}>
            Pass-and-play: everyone shares this device. After each turn your cards flip face-down — hand the device to the next player and they tap <b>Start Turn</b>.
          </div>
          <div className="lbl">Number of players</div>
          <div className="chips">
            {[2, 3, 4].map((n) => (
              <button key={n} className={"chip" + (f.count === n ? " on" : "")} onClick={() => setF("count", n)}>{n} Players</button>
            ))}
          </div>
          <div className="lbl">Names</div>
          {Array.from({ length: f.count }, (_, i) => (
            <div key={i} className="row" style={{ marginBottom: 8 }}>
              <Mono name={f.names[i] || String(i + 1)} av={FRIEND_AVATARS[i]} size={40} />
              <input className="txt" maxLength={14} value={f.names[i]} onChange={(e) => {
                const names = [...f.names];
                names[i] = e.target.value;
                setF("names", names);
              }} />
            </div>
          ))}
          <ModePicker variant={S.variant} clock={S.clock} onVariant={(v) => setSetting("variant", v)} onClock={(v) => setSetting("clock", v)} />
          <div style={{ height: 16 }} />
          <button className="btn green wide" onClick={() => confirmNew(startFriends)}>Start Game</button>
          {Object.keys(f.tallies).length > 0 && (
            <div className="panel" style={{ marginTop: 18 }}>
              <div className="lbl" style={{ marginTop: 0 }}>Salon Leaderboard</div>
              <table className="tbl"><tbody>
                {Object.entries(f.tallies).sort((a, b) => b[1] - a[1]).map(([nm, w]) => (
                  <tr key={nm}><td>{nm}</td><td style={{ textAlign: "right" }}>{w} win{w === 1 ? "" : "s"}</td></tr>
                ))}
              </tbody></table>
              <button className="btn ghost sm" style={{ marginTop: 8 }} onClick={() => setF("tallies", {})}>Reset leaderboard</button>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (screen === "online") {
    const N = net;
    const back = () => { if (N && N.phase !== "error" && N.phase !== "connecting") setModal({
      title: "Leave the table?", text: N.role === "host" ? "Everyone at your table will be disconnected." : "You'll leave this table.",
      buttons: [{ label: "Stay", cls: "ghost", act: () => setModal(null) }, { label: "Leave table", cls: "red", act: () => { setModal(null); leaveOnline(); setScreen("menu"); } }],
    }); else { leaveOnline(); setScreen("menu"); } };
    let inner;
    if (!N) {
      inner = (
        <>
          <div className="panel" style={{ fontSize: 13, color: "var(--ink2)", lineHeight: 1.45 }}>
            Play from your own phones. {onClaude() ? <>Everyone opens this CHOP page on Claude (signed in).</> : <>Everyone opens this same CHOP web page — no account needed.</>} The host gets a <b>4-digit code</b> — friends type it in to join. Your hand is encrypted to your device, so nobody can peek.
          </div>
          <div className="lbl">Your name</div>
          <input className="txt" maxLength={14} value={S.name} onChange={(e) => setSetting("name", e.target.value)} />
          <div style={{ height: 18 }} />
          <button className="btn gold wide" onClick={() => confirmNew(hostOnline)}>Host a Table</button>
          <div className="lbl" style={{ textAlign: "center" }}>— or join a friend —</div>
          <input className="txt codein" inputMode="numeric" maxLength={4} placeholder="0000" value={joinCode}
            onChange={(e) => setJoinCode(e.target.value.replace(/\D/g, "").slice(0, 4))} />
          <div style={{ height: 10 }} />
          <button className="btn green wide" disabled={joinCode.length !== 4} onClick={() => confirmNew(() => joinOnline(joinCode))}>Join Table</button>
        </>
      );
    } else if (N.phase === "connecting") {
      inner = (
        <div className="panel" style={{ textAlign: "center", padding: "30px 16px" }}>
          <div className="mtitle foil pulse" style={{ fontSize: 20 }}>{N.status || "Connecting…"}</div>
          <div style={{ height: 16 }} />
          <button className="btn ghost" onClick={() => { leaveOnline(); }}>Cancel</button>
        </div>
      );
    } else if (N.phase === "error") {
      inner = (
        <div className="panel" style={{ textAlign: "center", padding: "26px 16px" }}>
          <div style={{ color: "var(--neg)", fontWeight: 800, fontSize: 16, marginBottom: 14 }}>{N.error}</div>
          <button className="btn gold" onClick={() => leaveOnline()}>OK</button>
        </div>
      );
    } else {
      const host = N.role === "host";
      const seats = N.seats || [];
      const lc = host ? { n: Math.max(seats.length, S.onlineSeats || 2), variant: S.variant, clock: S.clock, diff: S.difficulty, bi: S.onlineBuyIn || 0 } : N.cfg || { n: 2, variant: "classic", clock: 0, diff: "medium", bi: 0 };
      const bots = Math.max(0, lc.n - seats.length);
      const inGame = activeGame && cfg.mode === "online";
      inner = (
        <>
          <div className="panel" style={{ textAlign: "center" }}>
            <div className="lbl" style={{ margin: 0 }}>{host ? "Your table code" : `${N.hostName || "Host"}'s table`}</div>
            <div className="code">{N.code}</div>
            <div className="muted" style={{ fontSize: 12 }}>{host ? "Friends tap Play Online → enter this code" : N.inSeats ? "You're seated · waiting for the host to deal" : "Table is full"}</div>
          </div>
          <div className="lbl">Players</div>
          <div className="panel" style={{ padding: "6px 14px" }}>
            {seats.map((x, i) => (
              <div key={x.cid || i} className="seatrow">
                <Mono name={x.nm} av={FRIEND_AVATARS[i % 4]} size={34} me={!host ? x.cid === getCid() : i === 0} />
                <b>{x.nm}</b>
                <span className="tagx">{i === 0 ? "Host" : (x.cid === getCid() ? "You" : "Guest")}{x.ok === false ? " · can't cover buy-in" : ""}</span>
              </div>
            ))}
            {Array.from({ length: bots }, (_, i) => (
              <div key={"b" + i} className="seatrow muted">
                <div className="av" style={{ width: 34, height: 34, fontSize: 15 }}>🤖</div>
                <span>Bot · {DIFFS[lc.diff].label}</span>
                <span className="tagx">{host ? "fills seat" : "bot"}</span>
              </div>
            ))}
            {host && seats.length < 4 && <div className="seatrow muted pulse" style={{ fontSize: 13 }}>Waiting for friends to join…</div>}
          </div>
          {host ? (
            <>
              <div className="lbl">Table size</div>
              <div className="chips">
                {[2, 3, 4].map((k) => (
                  <button key={k} disabled={k < seats.length} className={"chip" + (lc.n === k ? " on" : "")} onClick={() => setSetting("onlineSeats", k)}>{k} seats</button>
                ))}
              </div>
              <ModePicker variant={S.variant} clock={S.clock} onVariant={(v) => setSetting("variant", v)} onClock={(v) => setSetting("clock", v)} />
              {bots > 0 && (
                <>
                  <div className="lbl">Bot skill</div>
                  <div className="chips">
                    {Object.entries(DIFFS).map(([k, d]) => (
                      <button key={k} className={"chip" + (S.difficulty === k ? " on" : "")} onClick={() => setSetting("difficulty", k)}><span style={{ color: d.color }}>{d.label}</span></button>
                    ))}
                  </div>
                </>
              )}
              <div className="lbl">Buy-in (each player)</div>
              <div className="chips">
                {[0, 100, 500, 1000, 5000, 25000, 100000].filter((v) => v <= Math.max(save.money, 0) || v === 0).map((v) => (
                  <button key={v} className={"chip" + ((S.onlineBuyIn || 0) === v ? " on" : "")} onClick={() => setSetting("onlineBuyIn", v)}>{v ? money(v) : "Friendly"}</button>
                ))}
              </div>
              {lc.bi > 0 && <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>Pot {money(lc.bi * lc.n)} · split {ONLINE_SPLIT[lc.n].filter((x) => x).map((x) => Math.round(x * 100) + "%").join(" / ")} by place.</div>}
              <div style={{ height: 18 }} />
              {inGame ? <button className="btn gold wide" onClick={() => setScreen("game")}>▶ Back to the Game</button>
                : <button className="btn gold wide" disabled={seats.length < 2} onClick={startOnline}>{seats.length < 2 ? "Waiting for players…" : `Deal · ${lc.n} players`}</button>}
            </>
          ) : (
            <>
              <div className="lbl">Table rules</div>
              <div className="panel" style={{ fontSize: 14, lineHeight: 1.6 }}>
                <div><b>{VARIANTS[lc.variant].icon} {VARIANTS[lc.variant].name}</b> · {VARIANTS[lc.variant].desc}</div>
                <div>{clockName(lc.clock)} · {lc.n} seats</div>
                <div>{lc.bi ? <>Buy-in <b>{money(lc.bi)}</b> · pot {money(lc.bi * lc.n)}</> : "Friendly game · no money"}</div>
                {lc.bi > save.money && <div style={{ color: "var(--neg)", fontWeight: 800 }}>You can't cover the buy-in.</div>}
              </div>
              <div style={{ height: 18 }} />
              {inGame ? <button className="btn gold wide" onClick={() => setScreen("game")}>▶ Back to the Game</button>
                : <div className="mtitle foil pulse" style={{ fontSize: 18, textAlign: "center" }}>Waiting for {N.hostName || "the host"} to deal…</div>}
            </>
          )}
          <div style={{ height: 14 }} />
          <button className="btn red sm wide" onClick={back}>Leave Table</button>
        </>
      );
    }
    body = (
      <div className="tl-app menu-bg">
        <Back onClick={() => (N && N.phase !== "error" && N.phase !== "connecting" ? setScreen("menu") : back())} title="Play Online" right={<Cash v={save.money} />} />
        <div className="scroll">{inner}</div>
      </div>
    );
  }

  if (screen === "other") {
    body = (
      <div className="tl-app menu-bg">
        <Back onClick={() => setScreen("menu")} title="Other Games" right={<Cash v={save.money} />} />
        <div className="scroll">
          <div className="muted" style={{ fontSize: 13, textAlign: "center", marginBottom: 12 }}>High-roller tables. Each one unlocks when your bankroll reaches its level — and locks again if you drop below it.</div>
          {OTHER_GAMES.map((x) => {
            const open = save.money >= x.need;
            return (
              <div key={x.id} className={"cup" + (open ? "" : " locked")}>
                <div className="gicon">{open ? x.icon : "🔒"}</div>
                <div style={{ flex: 1 }}>
                  <div className="cupname">{x.name}</div>
                  <div style={{ fontSize: 12, color: "var(--ink2)" }}>{x.desc}</div>
                  <div style={{ fontSize: 12, color: "var(--accent)", fontWeight: 800 }}>{open ? `Min bet ${moneyShort(x.min)}` : `Unlocks at ${x.needTxt}`}</div>
                </div>
                <button className="btn gold sm" disabled={!open} onClick={() => { sfx("click"); setOg(x.id); setScreen("othergame"); }}>{open ? "Play" : "Locked"}</button>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (screen === "othergame" && og) {
    const gdef = OTHER_GAMES.find((x) => x.id === og);
    const View = OTHER_GAME_VIEWS[og];
    const settleSide = (net, label) => {
      update((s) => {
        const st = { ...s.stats };
        if (net > 0) { st.totalWon += net; st.biggestWin = Math.max(st.biggestWin, net); } else st.totalLost += -net;
        return { ...s, money: Math.min(MAX_BANK, Math.max(0, s.money + net)), stats: st, history: [{ t: Date.now(), mode: gdef.name, detail: label, net }, ...s.history].slice(0, 25) };
      });
    };
    body = (
      <div className="tl-app menu-bg">
        <Back onClick={() => setScreen("other")} title={gdef.name} right={<Cash v={save.money} />} />
        <div className="scroll">
          <View key={og} bank={save.money} g={gdef} locked={save.money < gdef.need} onSettle={settleSide} onBack={() => setScreen("other")} sfx={sfx} />
        </div>
      </div>
    );
  }

  if (screen === "stats") {
    const st = save.stats;
    const wr = st.played ? Math.round((st.wins / st.played) * 100) : 0;
    body = (
      <div className="tl-app menu-bg">
        <Back onClick={() => setScreen("menu")} title={L.stats.replace(/^\S+ (?=\S)/u, (m) => (/[a-z]/i.test(m) ? m : ""))} right={<Cash v={save.money} />} />
        <div className="scroll">
          <div className="grid3">
            <div className="stat"><b>{st.played}</b><span>Games</span></div>
            <div className="stat"><b>{st.wins}</b><span>Wins</span></div>
            <div className="stat"><b>{wr}%</b><span>Win rate</span></div>
            <div className="stat"><b>{st.streak}</b><span>Streak</span></div>
            <div className="stat"><b>{st.bestStreak}</b><span>Best streak</span></div>
            <div className="stat"><b>{st.chops}</b><span>Chops</span></div>
          </div>
          <div style={{ height: 10 }} />
          <div className="grid2">
            <div className="stat"><b style={{ color: "var(--pos)" }}>{money(st.totalWon)}</b><span>Total won</span></div>
            <div className="stat"><b style={{ color: "var(--neg)" }}>{money(st.totalLost)}</b><span>Total lost</span></div>
            <div className="stat"><b>{money(st.biggestWin)}</b><span>Biggest win</span></div>
            <div className="stat"><b>{st.cupsWon}/{st.cupsPlayed}</b><span>Cups won</span></div>
          </div>
          <div className="lbl">By difficulty</div>
          <div className="grid3">
            {Object.entries(DIFFS).map(([k, d]) => (
              <div key={k} className="stat"><b style={{ color: d.color }}>{st.byDiff[k].w}/{st.byDiff[k].p}</b><span>{d.label}</span></div>
            ))}
          </div>
          <div className="lbl">Trophy cabinet</div>
          <div className="panel" style={{ display: "flex", justifyContent: "space-around" }}>
            {CUPS.map((c) => (
              <div key={c.id} style={{ textAlign: "center", opacity: save.trophies[c.id] ? 1 : 0.25 }}>
                <div style={{ display: "flex", justifyContent: "center" }}><Crest cup={c} size={42} /></div>
                <div style={{ fontSize: 12, fontWeight: 800 }}>×{save.trophies[c.id] || 0}</div>
              </div>
            ))}
          </div>
          <div className="lbl">Recent results</div>
          {save.history.length === 0 && <div style={{ color: "var(--mute2)", fontSize: 14 }}>No games yet — go play!</div>}
          {save.history.map((h, i) => (
            <div key={i} className="row" style={{ justifyContent: "space-between", padding: "8px 0", borderBottom: "1px solid rgba(255,255,255,.06)", fontSize: 14 }}>
              <span><b>{h.mode}</b> <span style={{ color: "var(--mute)" }}>{h.detail}</span></span>
              <b style={{ color: h.net > 0 ? "var(--pos)" : h.net < 0 ? "var(--neg)" : "var(--ink2)" }}>{h.net > 0 ? "+" : ""}{money(h.net)}</b>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (screen === "settings") {
    body = (
      <div className="tl-app menu-bg">
        <Back onClick={() => setScreen("menu")} title="Settings" />
        <div className="scroll">
          <div className="lbl" style={{ marginTop: 4 }}>Table style</div>
          <div className="tgrid">
            {THEME_ORDER.map((k) => {
              const t = THEMES[k];
              return (
                <button key={k} className={"tprev t-" + k + (theme.id === k ? " on" : "")} onClick={() => { setSetting("theme", k); sfx("click"); }}>
                  <div className="tp-felt">
                    <div className="card back" style={{ width: 34, height: 48, left: 14, top: 13, transform: "rotate(-8deg)" }} />
                    <div className="card static" style={{ width: 34, height: 48, left: 40, top: 11, fontSize: 12, color: "var(--red)" }}>
                      <div className="cr">A<br /><span>♥</span></div><div className="cs">♥</div>
                    </div>
                    <div className="av" style={{ width: 30, height: 30, fontSize: 14, position: "absolute", right: 12, top: 10 }}>{t.emoji ? "😀" : "A"}</div>
                    <div className="place-badge" style={{ position: "absolute", right: 8, bottom: 10, fontSize: 9 }}>{theme.id === k ? "✓ ON" : "PLAY"}</div>
                  </div>
                  <div className="tp-name">{t.name}</div>
                  <div className="tp-desc">{t.desc}</div>
                </button>
              );
            })}
          </div>
          <div className="lbl">Your name</div>
          <input className="txt" maxLength={14} value={S.name} onChange={(e) => setSetting("name", e.target.value)} />
          <div className="lbl">Sound</div>
          <div className="chips">
            <button className={"chip" + (S.sound ? " on" : "")} onClick={() => setSetting("sound", true)}>On</button>
            <button className={"chip" + (!S.sound ? " on" : "")} onClick={() => setSetting("sound", false)}>Off</button>
          </div>
          <div className="lbl">Hint button</div>
          <div className="chips">
            <button className={"chip" + (S.hints !== false ? " on" : "")} onClick={() => setSetting("hints", true)}>Shown</button>
            <button className={"chip" + (S.hints === false ? " on" : "")} onClick={() => setSetting("hints", false)}>Hidden</button>
          </div>
          <div className="lbl">Computer speed</div>
          <div className="chips">
            {["slow", "normal", "fast"].map((k) => (
              <button key={k} className={"chip" + (S.speed === k ? " on" : "")} onClick={() => setSetting("speed", k)}>{k[0].toUpperCase() + k.slice(1)}</button>
            ))}
          </div>
          <div className="lbl">Save data</div>
          <div className="panel" style={{ fontSize: 13, color: "var(--ink2)" }}>
            Your money, stats, trophies, tournaments and any game in progress are saved automatically in this browser.
            <div style={{ height: 10 }} />
            <button className="btn red sm" onClick={() => setModal({
              title: "Reset all progress?",
              text: "This wipes your money, stats, trophies and any game in progress. This can't be undone.",
              buttons: [
                { label: "Cancel", cls: "ghost", act: () => setModal(null) },
                { label: "Reset everything", cls: "red", act: () => { const d = DEFAULT_SAVE(); d.lastBonus = new Date().toDateString(); update(d); commit(null); setConfig(null); setModal(null); showToast("Progress reset — $1,000 to start"); } },
              ],
            })}>Reset progress</button>
          </div>
        </div>
      </div>
    );
  }

  if (screen === "rules") {
    body = (
      <div className="tl-app menu-bg">
        <Back onClick={() => setScreen(game && !game.over && cfg ? "game" : "menu")} title={L.rules.replace(/^\S+ (?=\S)/u, (m) => (/[a-z]/i.test(m) ? m : ""))} />
        <div className="scroll rules">
          <p><b>Goal:</b> be the first to get rid of all 13 of your cards.</p>
          <h3>Card order</h3>
          <p>Lowest → highest: 3 4 5 6 7 8 9 10 J Q K A <b>2</b>. Within a rank, suits go ♠ &lt; ♣ &lt; ♦ &lt; ♥. So 3♠ is the lowest card and 2♥ the highest.</p>
          <h3>Combinations</h3>
          <ul>
            <li><b>Single</b> — one card</li>
            <li><b>Pair / Triple</b> — 2 or 3 cards of the same rank</li>
            <li><b>Straight</b> — 3+ consecutive ranks (e.g. 7-8-9). 2s can't be in a straight.</li>
            <li><b>Four of a kind</b> ✦ bomb</li>
            <li><b>Consecutive pairs</b> ✦ bomb — 3+ pairs in a row (e.g. 55-66-77)</li>
          </ul>
          <h3>Playing</h3>
          <p>The player with the lowest card starts and must include it. Each next player must beat the last play with the <b>same type and size</b> but higher (compared by the highest card), or pass. Once you pass, you're out until the trick ends. When everyone passes, the last player to play leads anything.</p>
          <h3>Chopping</h3>
          <ul>
            <li><b>Chops</b> are four of a kind, or 3+ consecutive pairs — e.g. 77-88-99 or JJ-QQ-KK</li>
            <li>A chop can be played on top of <b>anything</b>: singles, pairs, straights, even 2s</li>
            <li>Chop vs chop: 3 pairs &lt; four of a kind &lt; 4 pairs &lt; 5 pairs. Same kind → highest card wins</li>
            <li>Tip: the Hint button thinks ahead — it plays out hundreds of possible futures using only the cards you can know about, saves your chops for the perfect moment, and picks the move that wins most often</li>
          </ul>
          <h3>Instant wins</h3>
          <p>Dealt four 2s, a Dragon (one of every rank 3 → A), or six pairs? You win immediately!</p>
          <h3>Money</h3>
          <p>You start with $1,000. In single player, choose a stake: 1st place wins stake × (players − 1) × difficulty multiplier (Easy ×1, Medium ×1.5, Hard ×2, Extra Hard ×3). Last place loses the stake. Land a chop for a bonus. Daily login bonus: $200.</p>
          <p>Bigger stakes unlock as your bankroll grows (all the way to $1,000,000), or type a custom bet — or go ALL IN. Win a hand and you can <b>Let It Ride</b> to double your stake on the next one.</p>
          <h3>Other Games</h3>
          <p>Rich enough? Other Games opens high-roller tables that unlock with your bankroll: Roulette at $1 million, Blackjack at $1 trillion, Lucky Slots at $10 trillion, Higher or Lower at $100 trillion and Baccarat at $1 quadrillion. Drop below a table's level and it locks again.</p>
          <h3>Extra Hard bots</h3>
          <p>Extra Hard bots think like the Hint button: before every move they play out hundreds of possible futures and pick the move that wins most often. They play fair and never see your cards. Payouts are ×3.</p>
          <h3>Game modes</h3>
          <p><b>Classic</b> — the standard game. <b>Sudden Death</b> — the first player out wins; everyone else loses. <b>Chop Frenzy</b> — three of a kind counts as a chop too (the lowest chop), and chop bonuses are doubled. <b>Quick Deal</b> — 8 cards each for fast, swingy games. Add a <b>shot clock</b> (20s or 10s): run out of time and you pass — or lead your lowest card.</p>
          <p><b>Pure Play</b> — no chops at all: a 2 can only be beaten by a higher 2. <b>No Mercy</b> — if you can beat what's on the table, you must play. <b>Card Count</b> — the game ends when the first player goes out; everyone else pays for each card left in their hand, and each 2 left costs triple. <b>Open Hands</b> — every hand is face up, so it's pure skill (no passing the phone in pass &amp; play).</p>
          <h3>Play online</h3>
          <p>Everyone opens this CHOP page on Claude on their own phone. One player taps <b>Host a Table</b> and gets a 4-digit code; friends tap <b>Join</b> and type it in. Empty seats can be filled with bots. Hands are encrypted to each phone. With a buy-in, the pot is split by place (2 players: winner takes all · 3: 70/30 · 4: 60/30/10).</p>
          <h3>Tournaments</h3>
          <p>Pay an entry fee and play a series of 4-player games. Earn points each game (5/3/1/0). Top the standings to win the prize and unlock the next cup!</p>
        </div>
      </div>
    );
  }

  /* ------------------------------- GAME ------------------------------- */
  if (screen === "game" && game && cfg) {
    const g = game;
    const n = g.players.length;
    const friends = cfg.mode === "friends";
    const NR = netRef.current;
    const viewer = friends ? g.turn : onlineMode && NR && NR.seat != null ? NR.seat : 0;
    const me = g.players[viewer];
    const sentAlready = isGuest && NR && NR.sent === g.moveNo;
    const myTurn = !g.over && g.turn === viewer && me.human && (!friends || revealed) && !sentAlready;
    const cur = g.current ? g.current.combo : null;
    const selCombo = sel.length ? classify(sel) : null;
    const mustOk = g.mustInclude == null || !me.hand.includes(g.mustInclude) || sel.includes(g.mustInclude);
    const canPlay = myTurn && selCombo && beats(selCombo, cur) && mustOk;
    const canBeat = myTurn && cur ? generatePlays(me.hand).some((c) => beats(c, cur)) : true;
    const forced = myTurn && cur && canBeat && g.rules && g.rules.variant === "nomercy";
    const oppIdx = [];
    for (let k = n - 1; k >= 1; k--) oppIdx.push((viewer + k) % n);
    const hideHand = friends && !revealed;

    let selInfo = null;
    if (myTurn && sel.length) {
      if (!selCombo) selInfo = <span style={{ color: "var(--neg)" }}>Not a valid combination</span>;
      else if (!mustOk) selInfo = <span style={{ color: "var(--neg)" }}>Must include {cardName(g.mustInclude)}</span>;
      else if (!beats(selCombo, cur)) selInfo = <span style={{ color: "var(--neg)" }}>{comboName(selCombo)} doesn't beat {comboName(cur)}</span>;
      else selInfo = <span style={{ color: "var(--pos)" }}>{comboName(selCombo)} ✓{isChop(selCombo, cur) ? " CHOP!" : ""}</span>;
    }
    if (myTurn && hint && hint.msg) selInfo = <span style={{ color: hint.chop ? "var(--neg)" : "var(--accent2)" }}>💡 {hint.msg}</span>;

    let status = "";
    if (g.over) status = "";
    else if (friends && !revealed) status = `Waiting for ${g.players[g.turn].name}…`;
    else if (sentAlready && g.turn === viewer) status = "Sending your move…";
    else if (myTurn) {
      if (g.mustInclude != null && me.hand.includes(g.mustInclude)) status = `You start — include ${cardName(g.mustInclude)}`;
      else status = !cur ? "Your lead — play anything!" : !canBeat ? `Nothing beats ${comboName(cur)} — pass` : forced ? `No Mercy — you must beat ${comboName(cur)}` : `Beat ${comboName(cur)} or pass`;
      if (friends) status = `${me.name}: ` + status;
    } else status = `${g.players[g.turn].name} is thinking…`;

    const toggle = (c) => {
      if (!myTurn) return;
      if (saveRef.current.settings.sound) tone(700, 0.025, "square", 0.015);
      setHint(null);
      setSel((s) => (s.includes(c) ? s.filter((x) => x !== c) : [...s, c]));
    };
    const doHint = () => {
      if (thinking) return;
      const srch = createSearch(g, viewer);
      const key = g.moveNo, t0 = Date.now();
      setThinking(true);
      setHint({ msg: "Thinking ahead…" });
      setSel([]);
      const step = () => {
        const now = gameRef.current;
        if (!now || now.moveNo !== key || now.over) { setThinking(false); setHint(null); return; }
        srch.run(45);
        if (srch.done() || Date.now() - t0 > 1300) {
          const h = srch.best();
          setHint(h);
          setSel(h.cards || []);
          setThinking(false);
        } else setTimeout(step, 0);
      };
      setTimeout(step, 30);
    };

    const vName = g.rules && g.rules.variant !== "classic" ? VARIANTS[g.rules.variant].name : "";
    const topLabel = cfg.mode === "single"
      ? `${DIFFS[cfg.difficulty].label} · Stake ${money(cfg.stake)}${vName ? " · " + vName : ""}`
      : cfg.mode === "tournament" && tour
        ? `${cn(tourCup)} · ${tour.gameIdx + 1}/${tourCup.games}`
        : onlineMode ? `Online · Table ${cfg.code}${vName ? " · " + vName : ""}${cfg.buyIn ? " · Pot " + money(cfg.buyIn * n) : ""}`
        : L.friends + (vName ? " · " + vName : "");
    const away = (net && net.away) || [];

    body = (
      <div className="tl-app felt">
        <div className="topbar">
          <button className="btn ghost sm" onClick={() => setModal({ pause: true })}>☰</button>
          <div style={{ fontWeight: 700, fontSize: 12, letterSpacing: 1, color: "var(--accent2)", textAlign: "center" }}>{topLabel}</div>
          {friends ? <div style={{ width: 44 }} /> : <Cash v={save.money} />}
        </div>

        <div style={{ display: "flex", padding: "6px 6px 0", justifyContent: "center" }}>
          {oppIdx.map((i) => (
            <Seat key={i} p={g.players[i]} active={!g.over && g.turn === i} last={g.last[i]} showDiff={cfg.mode === "single" || (onlineMode && !g.players[i].human)} emote={emotes[i]} away={g.players[i].cid && away.includes(g.players[i].cid)} open={g.rules && g.rules.variant === "open"} />
          ))}
        </div>

        <div className="table">
          <div className="ring" />
          <div className="notice">{g.notice}</div>
          {g.pile.map((e, k) => {
            const older = g.pile.length - 1 - k;
            const w = 44, ov = e.cards.length > 6 ? 26 : 20;
            return (
              <div
                key={e.key}
                className={"play" + (older === 0 && !g.stale ? " pop" : "")}
                style={{
                  transform: `translate(-50%,-50%) translateY(${-older * 16}px) rotate(${e.rot}deg) scale(${1 - older * 0.1})`,
                  opacity: g.stale ? 0.3 : older ? 0.45 : 1,
                  zIndex: k,
                }}
              >
                {e.cards.map((c, j) => (
                  <Card key={c} c={c} w={w} cls="static" style={{ position: "relative", marginLeft: j ? -ov : 0 }} />
                ))}
                {older === 0 && <div className="by">{g.players[e.by].name}</div>}
              </div>
            );
          })}
          {!g.pile.length && !g.over && (
            <div className="watermark" style={{ fontSize: 30 }}>CHOP{L.wm && <small>{L.wm}</small>}</div>
          )}
          <div className="status">{status}</div>
        </div>

        <ClockBar deadline={deadline} />
        <div className="row" style={{ justifyContent: "center", padding: "2px 12px", gap: 8, position: "relative" }}>
          {emotes[viewer] && <div key={emotes[viewer].id} className="emote" style={{ top: -18 }}>{emotes[viewer].e}</div>}
          <Mono name={me.name} av={me.avatar} size={34} me={!hideHand} on={myTurn} hidden={hideHand} />
          <b style={{ fontSize: 14 }}>{hideHand ? "Hidden hand" : me.name}</b>
          {!hideHand && g.last[viewer] && <div className={"bubble" + (g.last[viewer] === "Pass" ? " pass" : "")}>{g.last[viewer]}</div>}
          {!hideHand && me.finished && <div className="place-badge">{ordinal(me.place)}</div>}
        </div>

        {!me.finished || friends ? (
          <>
            <div className="actions">
              <button className={"btn red" + (myTurn && cur && !canBeat ? " nudge" : "")} disabled={!myTurn || !cur || forced} onClick={() => handleMove(viewer, null)}>{forced ? "Must play" : L.pass}</button>
              {S.hints !== false && <button className="btn ghost" disabled={!myTurn || thinking} onClick={doHint}>{thinking ? "…" : L.hint}</button>}
              <button className="btn green" disabled={!canPlay} onClick={() => handleMove(viewer, sel)}>{L.play}</button>
            </div>
            <div className="selinfo">{selInfo}</div>
            {onlineMode && (
              <div className="emobar">{EMOTES.map((e) => <button key={e} onClick={() => sendEmote(e)}>{e}</button>)}</div>
            )}
            <div className="handwrap">
              <Hand cards={me.hand} sel={sel} onToggle={toggle} hidden={hideHand} w={n === 2 ? 62 : 60} />
            </div>
          </>
        ) : (
          <div style={{ textAlign: "center", padding: "26px 16px 40px" }}>
            <div className="mtitle foil">You finished {ordinal(me.place)}</div>
            <div className="sub" style={{ fontSize: 16, margin: "6px 0 14px" }}>The others are playing for the remaining places…</div>
            {!g.over && !onlineMode && <button className="btn gold" onClick={skipToEnd}>Skip to Results</button>}
            {onlineMode && <div className="emobar" style={{ marginTop: 10 }}>{EMOTES.map((e) => <button key={e} onClick={() => sendEmote(e)}>{e}</button>)}</div>}
          </div>
        )}

        {friends && !revealed && !g.over && (
          <div className="handoff">
            <Mono name={g.players[g.turn].name} av={g.players[g.turn].avatar} size={64} on />
            <div className="mtitle foil">{g.players[g.turn].name}'s Turn</div>
            <div className="sub" style={{ fontSize: 17, marginTop: 0 }}>{L.handoff(g.players[g.turn].name)}</div>
            <button className="btn gold" style={{ padding: "14px 34px", fontSize: 18 }} onClick={() => { sfx("click"); setRevealed(true); setSel([]); setHint(null); }}>
              {L.startTurn}
            </button>
          </div>
        )}

        {result && <ResultView result={result} save={save} cfg={cfg} onAgain={() => {
          if (result.kind === "single") startSingle();
          else if (result.kind === "friends") startFriends();
          else if (result.kind === "tournament" && !result.done) playCupGame();
          else if (result.kind === "online" && result.role === "host") startOnline();
        }} onRide={result.kind === "single" && result.place === 1 && save.money >= cfg.stake * 2 ? () => {
          setSetting("stake", cfg.stake * 2);
          setTimeout(() => live.current.startSingle(), 0);
        } : null} onLobby={result.kind === "online" && result.role === "host" ? hostToLobby : null}
        onMenu={() => {
          if (result.kind === "online") { leaveOnline(); setScreen("online"); return; }
          setResult(null); commit(null); setScreen(result.kind === "tournament" ? "tournament" : "menu");
        }} />}
      </div>
    );
  }

  /* ------------------------------ modal ------------------------------ */
  let modalEl = null;
  if (bankEdit != null) {
    const val = Math.min(MAX_BANK, parseInt(bankEdit || "0", 10) || 0);
    const add = (x) => setBankEdit(String(Math.min(MAX_BANK, val + x)));
    modalEl = (
      <Modal onClose={() => setBankEdit(null)}>
        <div className="mtitle foil" style={{ fontSize: 20, marginBottom: 10 }}>Edit Balance</div>
        <input className="txt" inputMode="numeric" value={bankEdit} onChange={(e) => setBankEdit(e.target.value.replace(/\D/g, "").slice(0, 19))} />
        <div className="muted" style={{ fontSize: 12, margin: "6px 0 10px", textAlign: "center" }}>{money(val)}</div>
        <div className="chips">
          {[[1e6, "+1M"], [1e9, "+1B"], [1e12, "+1T"], [1e15, "+1Q"]].map(([x, t]) => <button key={t} className="chip" onClick={() => add(x)}>{t}</button>)}
        </div>
        <div style={{ height: 14 }} />
        <button className="btn gold wide" onClick={() => { update((s) => ({ ...s, money: val })); setBankEdit(null); sfx("coin"); }}>Set Balance</button>
        <div style={{ height: 10 }} />
        <button className="btn ghost wide" onClick={() => setBankEdit(null)}>Cancel</button>
      </Modal>
    );
  }
  if (modalEl) { /* balance editor open */ } else if (modal && modal.pause) {
    const c = cfg || {};
    modalEl = (
      <Modal onClose={() => setModal(null)}>
        <div className="mtitle foil" style={{ marginBottom: 4 }}>{L.pause}</div>
        <div className="rule" style={{ marginBottom: 16 }}>♠ ♥ ♦ ♣</div>
        <button className="btn green wide" onClick={() => setModal(null)}>Resume</button>
        <div style={{ height: 10 }} />
        {c.mode === "online" ? (
          <>
            <div className="muted" style={{ fontSize: 12, textAlign: "center", marginBottom: 10 }}>Online games keep running while this menu is open.</div>
            <button className="btn red wide" onClick={() => { setModal(null); leaveOnline(); setScreen("online"); }}>Leave the Table</button>
          </>
        ) : (<>
        <button className="btn wide" onClick={() => { setModal(null); setScreen("rules"); }}>{L.rules}</button>
        <div style={{ height: 10 }} />
        <button className="btn ghost wide" onClick={() => { setModal(null); setScreen("menu"); }}>Save & Leave the Table</button>
        <div style={{ height: 10 }} />
        </>)}
        {game && !game.over && c.mode !== "online" && (
          <button className="btn red wide" onClick={() => setModal({
            title: c.mode === "friends" ? "End this game?" : "Forfeit this game?",
            text: c.mode === "single" ? `You'll finish last and lose your ${money(c.stake)} stake.` : c.mode === "tournament" ? "You'll finish last in this game (0 points)." : "The game will be discarded.",
            buttons: [
              { label: "Cancel", cls: "ghost", act: () => setModal({ pause: true }) },
              { label: c.mode === "friends" ? "End game" : "Forfeit", cls: "red", act: forfeit },
            ],
          })}>{c.mode === "friends" ? "End Game" : "Forfeit"}</button>
        )}
      </Modal>
    );
  } else if (modal) {
    modalEl = (
      <Modal onClose={() => setModal(null)}>
        <div className="mtitle foil" style={{ fontSize: 19, marginBottom: 10 }}>{modal.title}</div>
        <div style={{ color: "var(--ink2)", fontSize: 14, marginBottom: 18, textAlign: "center" }}>{modal.text}</div>
        {modal.buttons.map((b, i) => (
          <button key={i} className={"btn wide " + (b.cls || "")} style={{ marginBottom: 10 }} onClick={b.act}>{b.label}</button>
        ))}
      </Modal>
    );
  }

  return (
    <ThemeCtx.Provider value={theme}>
    <div className={"tl-root t-" + theme.id}>
      <style>{CSS + THEME_CSS}</style>
      {(screen === "settings" ? THEME_ORDER.map((k) => THEMES[k]) : [theme]).filter((t) => t.fonts).map((t) => (
        <link key={t.id} rel="stylesheet" href={t.fonts} />
      ))}
      <div style={{ position: "relative", width: "100%", maxWidth: 480 }}>
        {body}
        {modalEl && <div style={{ position: "absolute", inset: 0, zIndex: 90 }}>{modalEl}</div>}
        {toast && <div key={toast.id} className="toast">{toast.msg}</div>}
      </div>
    </div>
    </ThemeCtx.Provider>
  );
}

/* ---------------------------- Other Games ---------------------------- */
// High-roller side games. Each unlocks at a bankroll and locks again if you drop below it.
// Bets settle when a round ends, so money only moves once per round.
const OTHER_GAMES = [
  { id: "roulette", name: "Roulette", icon: "◎", need: 1e6, needTxt: "$1 million", min: 1000, desc: "European single-zero wheel" },
  { id: "blackjack", name: "Blackjack", icon: "♠", need: 1e12, needTxt: "$1 trillion", min: 1e9, desc: "Beat the dealer to 21 · blackjack pays 3:2" },
  { id: "slots", name: "Lucky Slots", icon: "7", need: 1e13, needTxt: "$10 trillion", min: 1e10, desc: "Three reels · up to 200×" },
  { id: "hilo", name: "Higher or Lower", icon: "⇅", need: 1e14, needTxt: "$100 trillion", min: 1e11, desc: "Build a streak, cash out any time" },
  { id: "baccarat", name: "Baccarat", icon: "♦", need: 1e15, needTxt: "$1 quadrillion", min: 1e12, desc: "Bet on Player, Banker or Tie" },
];
const MAX_BANK = 1e18;
// compact money for big numbers: $4.21T
function moneyShort(n) {
  const a = Math.abs(n), sg = n < 0 ? "-$" : "$";
  const units = [[1e18, "Qi"], [1e15, "Q"], [1e12, "T"], [1e9, "B"], [1e6, "M"]];
  for (const [v, u] of units) if (a >= v) {
    let t = (a / v).toFixed(a / v >= 100 ? 0 : 2);
    if (t.includes(".")) t = t.replace(/0+$/, "").replace(/\.$/, "");
    return sg + t + u;
  }
  return money(n);
}
const rollCard = () => Math.floor(Math.random() * 52);
// bring the table back into view when a round starts
const toTop = () => { const el = document.querySelector(".tl-app .scroll"); if (el && el.scrollTop > 0) el.scrollTo({ top: 0, behavior: "smooth" }); };
const buzz = (ms = 12) => { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* no haptics */ } };
let outcomeId = 0;
const mkRes = (net, text, bet) => ({ net, text, id: ++outcomeId, big: bet ? net >= bet * 10 : false });

function BetPicker({ bank, min, bet, setBet, disabled, label = "Bet" }) {
  const [custom, setCustom] = useState(false);
  const opts = [min, bank * 0.01, bank * 0.05, bank * 0.1, bank * 0.25, bank * 0.5].map((x) => Math.floor(x)).filter((x, i, a) => x >= min && x <= bank && a.indexOf(x) === i);
  const all = Math.floor(bank);
  const low = bet && bet < min, high = bet > bank;
  return (
    <div className="betpick">
      <div className="betrow">
        <span className="betlbl">{label}</span>
        {opts.map((v) => <button key={v} disabled={disabled} className={"chip" + (bet === v && !custom ? " on" : "")} onClick={() => { setBet(v); setCustom(false); buzz(8); }}>{moneyShort(v)}</button>)}
        {all >= min && <button disabled={disabled} className={"chip allin" + (bet === all && !custom ? " on" : "")} onClick={() => { setBet(all); setCustom(false); buzz(8); }}>ALL IN</button>}
        <button disabled={disabled} className={"chip" + (custom ? " on" : "")} onClick={() => setCustom((x) => !x)}>✎ Other</button>
      </div>
      {custom && (
        <input className="txt" inputMode="numeric" autoFocus disabled={disabled} value={bet ? String(bet) : ""} placeholder={String(min)} style={{ marginTop: 8 }}
          onChange={(e) => setBet(Math.min(MAX_BANK, parseInt(e.target.value.replace(/\D/g, "") || "0", 10)))} />
      )}
      <div className="betinfo" style={{ color: low || high ? "var(--neg)" : undefined }}>
        {low ? `Minimum bet is ${moneyShort(min)}` : high ? "That's more than you have" : <>{label} <b>{money(bet || 0)}</b> · min {moneyShort(min)}</>}
      </div>
    </div>
  );
}
function Locked({ g, onBack }) {
  return (
    <div className="panel" style={{ textAlign: "center", padding: "28px 16px" }}>
      <div style={{ fontSize: 40 }}>🔒</div>
      <div className="mtitle foil" style={{ fontSize: 20, margin: "8px 0" }}>{g.name} is locked</div>
      <div className="muted" style={{ fontSize: 14, marginBottom: 16 }}>Your bankroll dropped below {g.needTxt}. Win it back to play again.</div>
      <button className="btn gold" onClick={onBack}>Back to Other Games</button>
    </div>
  );
}
function Outcome({ r, hint }) {
  if (!r) return <div className="outcome idle">{hint || ""}</div>;
  return (
    <div key={r.id} className={"outcome pop " + (r.net > 0 ? "up" : r.net < 0 ? "down" : "") + (r.big ? " big" : "")}>
      <span>{r.text}</span>{r.net ? <b>{r.net > 0 ? "+" : "−"}{moneyShort(Math.abs(r.net))}</b> : null}
    </div>
  );
}

/* ------------------------------ Roulette ------------------------------ */
const RL_RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
const RL_WHEEL = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
const rlColor = (n) => (n === 0 ? "#0f8a4b" : RL_RED.has(n) ? "#c0392b" : "#15171c");
const RL_NAMES = { red: "Red", black: "Black", odd: "Odd", even: "Even", low: "1–18", high: "19–36", d1: "1st 12", d2: "2nd 12", d3: "3rd 12", c1: "column 1", c2: "column 2", c3: "column 3" };
// profit multiple if this bet wins, else -1
function rlPay(k, n) {
  if (k.startsWith("n")) return +k.slice(1) === n ? 35 : -1;
  if (n === 0) return -1;
  const m = {
    red: RL_RED.has(n), black: !RL_RED.has(n), odd: n % 2 === 1, even: n % 2 === 0, low: n <= 18, high: n >= 19,
    d1: n <= 12, d2: n > 12 && n <= 24, d3: n > 24, c1: n % 3 === 1, c2: n % 3 === 2, c3: n % 3 === 0,
  };
  return m[k] ? (k[0] === "d" || k[0] === "c" ? 2 : 1) : -1;
}
const RL_SEG = 360 / 37;
const RL_GRAD = "conic-gradient(" + RL_WHEEL.map((n, i) => `${rlColor(n)} ${i * RL_SEG}deg ${(i + 1) * RL_SEG}deg`).join(",") + ")";
const RL_SPIN_MS = 4200;
function Roulette({ bank, g, locked, onSettle, onBack, sfx }) {
  const [chip, setChip] = useState(g.min);
  const [bets, setBets] = useState({});
  const [stack, setStack] = useState([]);
  const [last, setLast] = useState(null);
  const [spinning, setSpinning] = useState(false);
  const [rot, setRot] = useState(0);
  const [ball, setBall] = useState(0);
  const [landed, setLanded] = useState(true);
  const [res, setRes] = useState(null);
  const [win, setWin] = useState(null);
  const [hist, setHist] = useState([]);
  const [sheet, setSheet] = useState(false);
  const total = Object.values(bets).reduce((a, x) => a + x, 0);
  if (locked && !spinning && !total) return <Locked g={g} onBack={onBack} />;
  const place = (k) => {
    if (spinning || !chip || chip < g.min || total + chip > bank) return;
    sfx("click"); buzz(8);
    setRes(null); setWin(null);
    setBets((b) => ({ ...b, [k]: (b[k] || 0) + chip }));
    setStack((s) => [...s, [k, chip]]);
  };
  const undo = () => {
    const top = stack[stack.length - 1];
    if (!top || spinning) return;
    setStack((s) => s.slice(0, -1));
    setBets((b) => { const v = (b[top[0]] || 0) - top[1]; const nb = { ...b }; if (v > 0) nb[top[0]] = v; else delete nb[top[0]]; return nb; });
  };
  const spin = () => {
    if (!total || spinning || total > bank) return;
    const n = Math.floor(Math.random() * 37);
    const idx = RL_WHEEL.indexOf(n);
    // the wheel turns clockwise until the winning pocket is under the marker; the ball circles the other way and drops in there
    setRot((r) => Math.ceil(r / 360) * 360 + 360 * 5 + (360 - (idx * RL_SEG + RL_SEG / 2)));
    setBall((b) => Math.floor(b / 360) * 360 - 360 * 8);
    setSpinning(true); setLanded(false); setRes(null); setWin(null); sfx("play"); buzz(20); toTop();
    const placed = bets;
    setTimeout(() => { setLanded(true); sfx("click"); buzz(25); }, RL_SPIN_MS - 450);
    setTimeout(() => {
      let net = 0;
      const winners = [];
      for (const [k, v] of Object.entries(placed)) { const m = rlPay(k, n); if (m > 0) { net += v * m; winners.push(k.startsWith("n") ? String(n) : RL_NAMES[k]); } else net -= v; }
      setSpinning(false); setLast(placed); setBets({}); setStack([]); setWin(n);
      setHist((h) => [n, ...h].slice(0, 14));
      const col = n === 0 ? "green" : RL_RED.has(n) ? "red" : "black";
      setRes(mkRes(net, winners.length ? `${n} ${col} · won on ${winners.slice(0, 3).join(", ")}` : `${n} ${col}`, Object.values(placed).reduce((a, x) => a + x, 0)));
      onSettle(net, `Roulette · ${n} ${col}`);
      net > 0 ? sfx("win") : sfx("lose");
    }, RL_SPIN_MS + 100);
  };
  const cell = (k, children, cls = "", style) => (
    <button key={k} className={"rcell " + cls + (win != null && rlPay(k, win) > 0 ? " hot" : "")} style={style} onClick={() => place(k)}>
      {children}{bets[k] ? <span className="rchip">{moneyShort(bets[k])}</span> : null}
    </button>
  );
  const nBets = Object.keys(bets).length;
  const canRebet = !total && last && Object.values(last).reduce((a, x) => a + x, 0) <= bank;
  const doSpin = () => { setSheet(false); spin(); };
  return (
    <>
      <div className="wheelwrap">
        <div className="rim" />
        <div className="wheel" style={{ background: RL_GRAD, transform: `rotate(${rot}deg)`, transition: spinning ? `transform ${RL_SPIN_MS}ms cubic-bezier(.12,.6,.18,1)` : "none" }}>
          {RL_WHEEL.map((n, i) => (
            <span key={n} style={{ transform: `rotate(${i * RL_SEG + RL_SEG / 2}deg) translateY(-98px)` }}>{n}</span>
          ))}
          <div className="hub"><i /></div>
        </div>
        <div className="balltrack" style={{ transform: `rotate(${ball}deg)`, transition: spinning ? `transform ${RL_SPIN_MS - 300}ms cubic-bezier(.2,.55,.25,1)` : "none" }}>
          <div className={"ball" + (landed ? " in" : "")} />
        </div>
        <div className="marker" />
        {win != null && !spinning && <div className="wnum" style={{ background: rlColor(win) }}>{win}</div>}
      </div>
      <div className="rhist">{hist.map((n, i) => <span key={hist.length - i} className={i === 0 ? "new" : ""} style={{ background: rlColor(n) }}>{n}</span>)}</div>
      <Outcome r={res} hint={spinning ? "No more bets…" : total ? `${nBets} bet${nBets > 1 ? "s" : ""} · ${moneyShort(total)} on the table` : "Open the table to place your bets"} />
      {total > 0 && !spinning && (
        <div className="betsum">{Object.entries(bets).map(([k, v]) => <span key={k}>{k.startsWith("n") ? k.slice(1) : RL_NAMES[k]} <b>{moneyShort(v)}</b></span>)}</div>
      )}
      <div className="gamefoot">
        <div className="ractions">
          <button className="btn ghost" disabled={spinning} onClick={() => { setSheet(true); buzz(8); }}>{total ? `Bets · ${nBets}` : "Bets"}</button>
          <button className="btn ghost" disabled={spinning || (!total && !canRebet)} onClick={() => {
            if (total) { setBets({}); setStack([]); return; }
            setRes(null); setWin(null); setBets(last); setStack(Object.entries(last));
          }}>{total ? "Clear" : "Rebet"}</button>
          <button className="btn gold" disabled={!total || spinning} onClick={doSpin}>{spinning ? "Spinning…" : "Spin"}</button>
        </div>
      </div>
      <div className="muted" style={{ fontSize: 12, marginTop: 10 }}>Pays: number 35:1 · dozens & columns 2:1 · red/black, odd/even, 1–18/19–36 1:1.</div>
      {sheet && (
        <div className="sheet-bg" onClick={() => setSheet(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-head">
              <div><b>Place Your Bets</b><small>{total ? `${moneyShort(total)} on the table` : "Pick a chip, tap the board"}</small></div>
              <button className="btn ghost sm" onClick={() => setSheet(false)}>Done</button>
            </div>
            <BetPicker bank={Math.max(0, bank - total)} min={g.min} bet={chip} setBet={setChip} label="Chip" />
            <div className="rboard">
              {cell("n0", "0", "zero", { background: rlColor(0) })}
              {Array.from({ length: 36 }, (_, i) => i + 1).map((n) => cell("n" + n, n, "", { background: rlColor(n) }))}
              {["c1", "c2", "c3"].map((k) => cell(k, "2:1", "out"))}
            </div>
            <div className="rout">
              {[["d1", "1st 12"], ["d2", "2nd 12"], ["d3", "3rd 12"]].map(([k, t]) => cell(k, t, "out"))}
            </div>
            <div className="rout six">
              {[["low", "1–18"], ["even", "Even"], ["red", "◆"], ["black", "◆"], ["odd", "Odd"], ["high", "19–36"]].map(([k, t]) => cell(k, t, "out" + (k === "red" ? " red" : k === "black" ? " black" : "")))}
            </div>
            <div className="ractions sheet-foot">
              <button className="btn ghost" disabled={!stack.length} onClick={undo}>Undo</button>
              <button className="btn ghost" disabled={!total} onClick={() => { setBets({}); setStack([]); }}>Clear</button>
              <button className="btn gold" disabled={!total} onClick={doSpin}>{total ? `Spin · ${moneyShort(total)}` : "Spin"}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/* ------------------------------ Blackjack ------------------------------ */
const bjVal = (c) => { const r = rankOf(c); return r <= 7 ? r + 3 : r <= 10 ? 10 : r === 11 ? 11 : 2; };
export function bjTotal(cards) {
  let t = 0, aces = 0;
  for (const c of cards) { t += bjVal(c); if (rankOf(c) === 11) aces++; }
  while (t > 21 && aces) { t -= 10; aces--; }
  return { t, soft: aces > 0 && t <= 21 };
}
const bjLabel = (cards) => { const { t, soft } = bjTotal(cards); return t > 21 ? `${t} · bust` : cards.length === 2 && t === 21 ? "Blackjack" : soft && t < 21 ? `soft ${t}` : String(t); };
const isBJ = (cards) => cards.length === 2 && bjTotal(cards).t === 21;
function Blackjack({ bank, g, locked, onSettle, onBack, sfx }) {
  const shoe = useRef([]);
  const [bet, setBet] = useState(g.min);
  const [phase, setPhase] = useState("bet");
  const [hands, setHands] = useState([]);
  const [dealer, setDealer] = useState([]);
  const [active, setActive] = useState(0);
  const [res, setRes] = useState(null);
  const [round, setRound] = useState(0);
  const handsRef = useRef([]);
  // walking away mid-hand forfeits what's on the table
  const liveBet = useRef(0);
  const settleRef = useRef(onSettle); settleRef.current = onSettle;
  useEffect(() => () => { if (liveBet.current) settleRef.current(-liveBet.current, "Blackjack · left mid-hand"); }, []);
  if (locked && phase === "bet") return <Locked g={g} onBack={onBack} />;
  const draw = () => {
    if (shoe.current.length < 60) shoe.current = shuffle([].concat(...Array.from({ length: 6 }, () => [...Array(52).keys()])));
    return shoe.current.pop();
  };
  const committed = (hs) => hs.reduce((a, h) => a + h.bet, 0);
  const finish = (hs, d) => {
    const dt = bjTotal(d).t, dBJ = isBJ(d);
    let net = 0;
    const out = hs.map((h) => {
      const pt = bjTotal(h.cards).t;
      const bj = isBJ(h.cards) && hs.length === 1;
      let r;
      if (pt > 21) r = -1;
      else if (bj && !dBJ) r = 1.5;
      else if (dBJ && !bj) r = -1;
      else if (dt > 21 || pt > dt) r = 1;
      else if (pt === dt) r = 0;
      else r = -1;
      net += Math.floor(h.bet * r);
      return { ...h, r };
    });
    handsRef.current = out;
    setHands(out); setDealer(d); setPhase("bet");
    const one = out[0];
    const text = out.length > 1 ? out.map((h, i) => `Hand ${i + 1} ${h.r > 0 ? "wins" : h.r < 0 ? "loses" : "pushes"}`).join(" · ")
      : one.r === 1.5 ? "Blackjack! Pays 3:2" : one.r > 0 ? (dt > 21 ? "Dealer busts — you win" : "You win") : one.r < 0 ? (bjTotal(one.cards).t > 21 ? "Bust" : dBJ ? "Dealer has blackjack" : "Dealer wins") : "Push";
    setRes(mkRes(net, text, committed(hs)));
    onSettle(net, "Blackjack");
    net > 0 ? sfx("win") : net < 0 ? sfx("lose") : sfx("coin");
  };
  const dealerPlay = (hs, d0) => {
    liveBet.current = 0;
    setPhase("dealer");
    const live = hs.some((h) => bjTotal(h.cards).t <= 21);
    let d = d0.slice();
    const stepD = () => {
      if (live && bjTotal(d).t < 17) { d = [...d, draw()]; setDealer(d); sfx("play"); setTimeout(stepD, 650); }
      else setTimeout(() => finish(hs, d), 350);
    };
    setTimeout(stepD, 650);
  };
  const advance = (hs, idx, d) => {
    let i = idx;
    while (i < hs.length && hs[i].done) i++;
    handsRef.current = hs;
    setHands(hs);
    if (i >= hs.length) dealerPlay(hs, d);
    else setActive(i);
  };
  const deal = () => {
    if (bet < g.min || bet > bank || phase !== "bet") return;
    const p = [draw(), draw()], d = [draw(), draw()];
    setRes(null); setDealer(d); setActive(0); setRound((r) => r + 1); sfx("play"); buzz(15); toTop();
    const hs = [{ cards: p, bet, done: false }];
    handsRef.current = hs; setHands(hs); liveBet.current = bet;
    const up = bjVal(d[0]);
    // naturals end the hand at once (dealer peeks under a 10 or an ace)
    if (isBJ(p) || ((up === 11 || up === 10) && isBJ(d))) { liveBet.current = 0; setPhase("dealer"); setTimeout(() => finish(hs, d), 1400); }
    else { setPhase("deal"); setTimeout(() => setPhase("play"), 1100); }
  };
  const act = (kind) => {
    if (phase !== "play") return;
    const hs = handsRef.current.map((h) => ({ ...h, cards: h.cards.slice() }));
    const h = hs[active];
    buzz(8);
    if (kind === "hit") {
      h.cards.push(draw()); sfx("play");
      if (bjTotal(h.cards).t >= 21) h.done = true;
      if (h.done) { setPhase("wait"); setTimeout(() => { setPhase("play"); advance(hs, active + 1, dealer); }, 450); handsRef.current = hs; setHands(hs); return; }
      handsRef.current = hs; setHands(hs); return;
    }
    if (kind === "stand") { h.done = true; return advance(hs, active + 1, dealer); }
    if (kind === "double") {
      if (committed(hs) + h.bet > bank) return;
      h.bet *= 2; h.cards.push(draw()); h.done = true; sfx("coin"); liveBet.current = committed(hs);
      handsRef.current = hs; setHands(hs); setPhase("wait");
      return void setTimeout(() => { setPhase("play"); advance(hs, active + 1, dealer); }, 500);
    }
    if (kind === "split") {
      if (committed(hs) + h.bet > bank) return;
      const aces = rankOf(h.cards[0]) === 11;
      const a = { cards: [h.cards[0], draw()], bet: h.bet, done: aces }, b = { cards: [h.cards[1], draw()], bet: h.bet, done: aces };
      if (bjTotal(a.cards).t === 21) a.done = true;
      if (bjTotal(b.cards).t === 21) b.done = true;
      sfx("coin"); liveBet.current = a.bet + b.bet;
      return advance([a, b], 0, dealer);
    }
  };
  const showHole = phase === "dealer" || (phase === "bet" && res);
  const cur = hands[active];
  const playing = phase === "play" || phase === "wait" || phase === "deal";
  const canDouble = phase === "play" && cur && cur.cards.length === 2 && committed(hands) + cur.bet <= bank;
  const canSplit = phase === "play" && hands.length === 1 && cur && cur.cards.length === 2 && bjVal(cur.cards[0]) === bjVal(cur.cards[1]) && committed(hands) + cur.bet <= bank;
  const dLabel = dealer.length ? (showHole ? bjLabel(dealer) : String(bjVal(dealer[0]))) : "";
  // first deal: player, dealer, player, dealer — staggered
  const delay = (who, j) => (j < 2 ? (who === "p" ? j * 0.5 : 0.25 + j * 0.5) : 0);
  return (
    <>
      <div className="felt-box bj">
        <div className="bjrow">
          <div className="bjtag">Dealer{dLabel ? <b>{dLabel}</b> : null}</div>
          <div className="cardrow">
            {dealer.map((c, i) => (i === 1 && !showHole
              ? <Card key={round + "h"} c={c} w={56} back cls="static deal" style={{ animationDelay: delay("d", i) + "s" }} />
              : <Card key={round + "-" + i + (i === 1 ? "f" : "")} c={c} w={56} cls={"static " + (i === 1 ? "flip" : "deal")} style={{ animationDelay: (i === 1 ? 0 : delay("d", i)) + "s" }} />))}
          </div>
        </div>
        <div className="bjline">{hands.length ? "Dealer stands on 17 · Blackjack pays 3:2" : ""}</div>
        {hands.map((h, i) => (
          <div key={i} className={"bjrow" + (playing && i === active && hands.length > 1 ? " act" : "") + (h.r != null ? (h.r > 0 ? " won" : h.r < 0 ? " lost" : " push") : "")}>
            <div className="bjtag">{hands.length > 1 ? `Hand ${i + 1}` : "You"}<b>{bjLabel(h.cards)}</b><span>{moneyShort(h.bet)}</span></div>
            <div className="cardrow">{h.cards.map((c, j) => <Card key={round + "-" + i + "-" + j} c={c} w={56} cls="static deal" style={{ animationDelay: (hands.length === 1 ? delay("p", j) : 0) + "s" }} />)}</div>
          </div>
        ))}
        {!hands.length && <div className="muted" style={{ textAlign: "center", padding: "34px 0", color: "#d8e9dc" }}>Place your bet and deal.</div>}
      </div>
      <Outcome r={res} hint={phase === "dealer" ? "Dealer plays…" : playing ? (cur ? `Your move · ${bjLabel(cur.cards)}` : "") : "Dealer stands on all 17s"} />
      {playing || phase === "dealer" ? (
        <div className="gamefoot">
          <div className="bjacts">
            <button className="btn green" disabled={phase !== "play"} onClick={() => act("hit")}>Hit</button>
            <button className="btn red" disabled={phase !== "play"} onClick={() => act("stand")}>Stand</button>
            <button className="btn" disabled={!canDouble} onClick={() => act("double")}>Double</button>
            <button className="btn purple" disabled={!canSplit} onClick={() => act("split")}>Split</button>
          </div>
        </div>
      ) : (
        <>
          <BetPicker bank={bank} min={g.min} bet={bet} setBet={setBet} />
          <div className="gamefoot">
            <button className="btn gold wide" disabled={bet < g.min || bet > bank} onClick={deal}>{res ? "Deal Again" : "Deal"} · {moneyShort(bet)}</button>
          </div>
        </>
      )}
      <div className="muted" style={{ fontSize: 12, marginTop: 10 }}>6 decks · dealer stands on all 17s · blackjack pays 3:2 · double on any two cards · split once (split aces get one card).</div>
    </>
  );
}

/* ------------------------------- Slots ------------------------------- */
// weights and 3-of-a-kind returns tuned to ~95.6% return to player
export const SLOT_SYMS = [{ s: "🍒", w: 30, pay: 5 }, { s: "🍋", w: 25, pay: 10 }, { s: "🔔", w: 18, pay: 20 }, { s: "⭐", w: 12, pay: 40 }, { s: "💎", w: 9, pay: 80 }, { s: "7", w: 6, pay: 200 }];
export const slotRoll = () => { let x = Math.random() * 100; for (let i = 0; i < SLOT_SYMS.length; i++) { x -= SLOT_SYMS[i].w; if (x < 0) return i; } return 0; };
const CELL = 66;
function Sym({ i }) { const s = SLOT_SYMS[i].s; return <div className="sym">{s === "7" ? <span className="seven">7</span> : s}</div>; }
function Slots({ bank, g, locked, onSettle, onBack, sfx }) {
  const [bet, setBet] = useState(g.min);
  const [strips, setStrips] = useState([[5, 0, 1], [4, 2, 3], [3, 1, 0]]);
  const [pos, setPos] = useState([1, 1, 1]);
  const [anim, setAnim] = useState(false);
  const [spinning, setSpinning] = useState(false);
  const [res, setRes] = useState(null);
  const [winLine, setWinLine] = useState(false);
  const [auto, setAuto] = useState(0);
  const betRef = useRef(bet); betRef.current = bet;
  const bankRef = useRef(bank); bankRef.current = bank;
  const autoRef = useRef(0); autoRef.current = auto;
  const spinRef = useRef(null);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; autoRef.current = 0; }, []);
  const spin = () => {
    const b = betRef.current;
    if (!alive.current) return;
    if (spinning || b < g.min || b > bankRef.current) { setAuto(0); return; }
    const out = [slotRoll(), slotRoll(), slotRoll()];
    // fresh strips: the current symbols on top, a blur of random ones, the result in the middle row
    const ns = strips.map((st, k) => {
      const cur = [st[pos[k] - 1], st[pos[k]], st[pos[k] + 1]];
      const filler = Array.from({ length: 18 + k * 7 }, () => Math.floor(Math.random() * 6));
      return [...cur, ...filler, out[k], Math.floor(Math.random() * 6)];
    });
    setAnim(false); setStrips(ns); setPos([1, 1, 1]); setRes(null); setWinLine(false); setSpinning(true); toTop();
    sfx("play"); buzz(15);
    requestAnimationFrame(() => requestAnimationFrame(() => { setAnim(true); setPos(ns.map((st) => st.length - 2)); }));
    [1250, 1700, 2150].forEach((t) => setTimeout(() => { sfx("click"); buzz(10); }, t));
    setTimeout(() => {
      let mult = 0, text = "No win";
      if (out[0] === out[1] && out[1] === out[2]) { mult = SLOT_SYMS[out[0]].pay; text = `Three ${SLOT_SYMS[out[0]].s === "7" ? "7s" : SLOT_SYMS[out[0]].s}! ${mult}×`; }
      else if (out.filter((x) => x === 0).length === 2) { mult = 2; text = "Two cherries · 2×"; }
      const net = Math.floor(b * mult) - b;
      setWinLine(mult > 0); setSpinning(false);
      setRes(mkRes(net, text, b));
      onSettle(net, "Slots");
      net > 0 ? sfx("win") : sfx("lose");
      if (autoRef.current > 0) {
        const left = autoRef.current - 1;
        autoRef.current = left;
        setAuto(left);
        if (left > 0) setTimeout(() => spinRef.current && spinRef.current(), net > 0 ? 1200 : 650);
      }
    }, 2350);
  };
  spinRef.current = spin;
  if (locked && !spinning) return <Locked g={g} onBack={onBack} />;
  return (
    <>
      <div className="slotbox">
        <div className="slotlights" />
        <div className={"reels" + (winLine ? " win" : "")}>
          {strips.map((st, k) => (
            <div key={k} className="reel">
              <div className="strip" style={{ transform: `translateY(${-(pos[k] - 1) * CELL}px)`, transition: anim ? `transform ${1.25 + k * 0.45}s cubic-bezier(.18,.82,.28,1.06)` : "none" }}>
                {st.map((x, j) => <Sym key={j} i={x} />)}
              </div>
            </div>
          ))}
          <div className="payline" />
        </div>
      </div>
      <Outcome r={res} hint={spinning ? "Good luck…" : auto ? `Auto-spin · ${auto} left` : "Match three on the middle line"} />
      <BetPicker bank={bank} min={g.min} bet={bet} setBet={setBet} disabled={spinning || auto > 0} />
      <div className="gamefoot"><div className="ractions two">
        <button className="btn ghost" disabled={bet < g.min || bet > bank} onClick={() => { if (auto) setAuto(0); else { setAuto(10); if (!spinning) setTimeout(() => spinRef.current(), 0); } }}>{auto ? "Stop Auto" : "Auto ×10"}</button>
        <button className="btn gold" disabled={spinning || auto > 0 || bet < g.min || bet > bank} onClick={spin}>{spinning ? "Spinning…" : `Spin · ${moneyShort(bet)}`}</button>
      </div></div>
      <div className="panel" style={{ marginTop: 12, fontSize: 13 }}>
        <div className="lbl" style={{ marginTop: 0 }}>Paytable · middle line</div>
        <div className="paytable">
          {SLOT_SYMS.slice().reverse().map((x) => <div key={x.s}><span>{x.s === "7" ? <span className="seven">777</span> : x.s + x.s + x.s}</span><b>{x.pay}×</b></div>)}
          <div><span>🍒🍒</span><b>2×</b></div>
        </div>
      </div>
    </>
  );
}

/* --------------------------- Higher or Lower --------------------------- */
const hlRank = (c) => (rankOf(c) === 12 ? 0 : rankOf(c) + 1); // 2 low … A high
function HiLo({ bank, g, locked, onSettle, onBack, sfx }) {
  const [bet, setBet] = useState(g.min);
  const [card, setCard] = useState(null);
  const [draws, setDraws] = useState(0);
  const [mult, setMult] = useState(1);
  const [stake, setStake] = useState(0);
  const [streak, setStreak] = useState(0);
  const [trail, setTrail] = useState([]);
  const [res, setRes] = useState(null);
  const [note, setNote] = useState("");
  const live = stake > 0;
  const runRef = useRef(null); runRef.current = { stake, mult, streak, onSettle };
  useEffect(() => () => { const r = runRef.current; if (r.stake > 0 && r.streak > 0) r.onSettle(Math.floor(r.stake * r.mult) - r.stake, "Higher or Lower · auto cash-out"); }, []);
  if (locked && !live) return <Locked g={g} onBack={onBack} />;
  const k = card != null ? hlRank(card) : 0;
  const hiN = 12 - k, loN = k;
  const f = (n) => (n ? 0.97 * 12 / n : 0);
  const pct = (n) => Math.round((n / 13) * 100);
  const start = () => {
    if (bet < g.min || bet > bank) return;
    const c = rollCard();
    setStake(bet); setMult(1); setStreak(0); setRes(null); setNote(""); setTrail([]); setCard(c); setDraws((d) => d + 1); sfx("play"); buzz(12); toTop();
  };
  const guess = (hi) => {
    const c = rollCard();
    const nk = hlRank(c);
    setTrail((t) => [...t, card].slice(-8)); setCard(c); setDraws((d) => d + 1); sfx("play"); buzz(10);
    if (nk === k) { setNote("Same rank — push. Go again."); return; }
    if ((hi && nk > k) || (!hi && nk < k)) {
      const m = mult * f(hi ? hiN : loN);
      setMult(m); setStreak((s) => s + 1); setNote(`Correct! Now ×${m.toFixed(2)}`); sfx("coin");
    } else {
      setNote(""); setRes(mkRes(-stake, `Wrong — it was ${cardName(c)}`)); onSettle(-stake, "Higher or Lower"); setStake(0); sfx("lose"); buzz(40);
    }
  };
  const cashOut = () => {
    const net = Math.floor(stake * mult) - stake;
    setNote(""); setRes(mkRes(net, `Cashed out · streak ${streak} at ×${mult.toFixed(2)}`, stake)); onSettle(net, "Higher or Lower"); setStake(0); sfx("win"); buzz(25);
  };
  return (
    <>
      <div className="felt-box hilo">
        <div className="trail">{trail.map((c, i) => <Card key={draws - trail.length + i} c={c} w={30} cls="static" />)}</div>
        <div className="hlcard">
          {card != null ? <Card key={draws} c={card} w={96} cls="static flip" /> : <Card c={0} w={96} back cls="static" />}
        </div>
        <div className="hlinfo">{live ? <>Streak <b>{streak}</b> · ×<b>{mult.toFixed(2)}</b> · worth <b>{moneyShort(Math.floor(stake * mult))}</b></> : "2 is lowest · A is highest"}</div>
      </div>
      <Outcome r={res} hint={note || (live ? "Higher or lower than this card?" : "Set a stake and draw")} />
      {live ? (
        <div className="gamefoot">
          <div className="grid2">
            <button className="btn green hlbtn" disabled={!hiN} onClick={() => guess(true)}>Higher<small>{hiN ? `${pct(hiN)}% · ×${f(hiN).toFixed(2)}` : "can't go higher"}</small></button>
            <button className="btn red hlbtn" disabled={!loN} onClick={() => guess(false)}>Lower<small>{loN ? `${pct(loN)}% · ×${f(loN).toFixed(2)}` : "can't go lower"}</small></button>
          </div>
          <div style={{ height: 8 }} />
          <button className="btn gold wide" disabled={!streak} onClick={cashOut}>{streak ? `Cash Out · ${moneyShort(Math.floor(stake * mult))}` : "Win one guess to cash out"}</button>
        </div>
      ) : (
        <>
          <BetPicker bank={bank} min={g.min} bet={bet} setBet={setBet} />
          <div className="gamefoot">
            <button className="btn gold wide" disabled={bet < g.min || bet > bank} onClick={start}>Draw · {moneyShort(bet)}</button>
          </div>
        </>
      )}
      <div className="muted" style={{ fontSize: 12, marginTop: 10 }}>Same rank is a push. Each correct guess multiplies your stake; one wrong guess loses it.</div>
    </>
  );
}

/* ------------------------------- Baccarat ------------------------------- */
const bacVal = (c) => { const r = rankOf(c); return r === 12 ? 2 : r === 11 ? 1 : r <= 6 ? r + 3 : 0; };
const bacTot = (cs) => cs.reduce((a, c) => a + bacVal(c), 0) % 10;
export function bacDeal() {
  const P = [rollCard(), rollCard()], B = [rollCard(), rollCard()];
  let p = bacTot(P), b = bacTot(B);
  if (p < 8 && b < 8) {
    let third = null;
    if (p <= 5) { third = rollCard(); P.push(third); }
    const t = third == null ? null : bacVal(third);
    b = bacTot(B);
    const draw = t == null ? b <= 5 : b <= 2 || (b === 3 && t !== 8) || (b === 4 && t >= 2 && t <= 7) || (b === 5 && t >= 4 && t <= 7) || (b === 6 && t >= 6 && t <= 7);
    if (draw) B.push(rollCard());
  }
  return { P, B, p: bacTot(P), b: bacTot(B) };
}
function Baccarat({ bank, g, locked, onSettle, onBack, sfx }) {
  const [bet, setBet] = useState(g.min);
  const [side, setSide] = useState("player");
  const [hand, setHand] = useState(null);
  const [shown, setShown] = useState(0);
  const [res, setRes] = useState(null);
  const [road, setRoad] = useState([]);
  const [winner, setWinner] = useState(null);
  const dealing = !!hand && shown < hand.P.length + hand.B.length + 1;
  if (locked && !dealing) return <Locked g={g} onBack={onBack} />;
  const deal = () => {
    if (dealing || bet < g.min || bet > bank) return;
    const h = bacDeal();
    setHand(h); setShown(0); setRes(null); setWinner(null); buzz(12); toTop();
    const total = h.P.length + h.B.length;
    // four quick cards, then a slower beat for each third card
    const at = (i) => (i <= 4 ? i * 420 : 4 * 420 + (i - 4) * 750);
    for (let i = 1; i <= total; i++) setTimeout(() => { setShown((v) => Math.max(v, i)); sfx("play"); }, at(i));
    const endT = at(total) + 550;
    setTimeout(() => {
      const win = h.p > h.b ? "player" : h.b > h.p ? "banker" : "tie";
      let net;
      if (win === "tie") net = side === "tie" ? bet * 8 : 0;
      else net = side === win ? (win === "banker" ? Math.floor(bet * 0.95) : bet) : -bet;
      const natural = h.P.length === 2 && h.B.length === 2 && (h.p >= 8 || h.b >= 8);
      setShown(total + 1); setWinner(win);
      setRoad((r) => [...r, win[0].toUpperCase()].slice(-48));
      setRes(mkRes(net, (win === "tie" ? `Tie ${h.p}–${h.b}${side !== "tie" ? " · bets push" : ""}` : `${win === "player" ? "Player" : "Banker"} wins ${Math.max(h.p, h.b)}–${Math.min(h.p, h.b)}`) + (natural ? " · natural" : ""), bet));
      onSettle(net, "Baccarat");
      net > 0 ? sfx("win") : net < 0 ? sfx("lose") : sfx("coin");
    }, endT);
  };
  // deal order: P1, B1, P2, B2, then any third cards
  const order = hand ? [["P", 0], ["B", 0], ["P", 1], ["B", 1], ...(hand.P[2] != null ? [["P", 2]] : []), ...(hand.B[2] != null ? [["B", 2]] : [])] : [];
  const vis = (who, i) => order.findIndex(([w, j]) => w === who && j === i) < shown;
  const cols = Math.max(8, Math.ceil(road.length / 6));
  return (
    <>
      <div className="felt-box bac">
        {["P", "B"].map((who) => {
          const cs = hand ? hand[who] : [];
          const seen = cs.filter((_, i) => vis(who, i));
          const won = winner && winner[0].toUpperCase() === who;
          return (
            <div key={who} className={"bacside " + who + (won ? " won" : "")}>
              <div className="bjtag">{who === "P" ? "Player" : "Banker"}{seen.length ? <b>{bacTot(seen)}</b> : null}</div>
              <div className="cardrow">{cs.map((c, i) => (vis(who, i) ? <Card key={i} c={c} w={52} cls={"static deal" + (i === 2 ? " third" : "")} /> : null))}</div>
            </div>
          );
        })}
      </div>
      <Outcome r={res} hint={dealing ? "Dealing…" : "Closest to 9 wins"} />
      <div className="chips bacbets">
        {[["player", "Player", "1:1"], ["banker", "Banker", "0.95:1"], ["tie", "Tie", "8:1"]].map(([k, t, p]) => (
          <button key={k} disabled={dealing} className={"chip " + k + (side === k ? " on" : "")} onClick={() => { setSide(k); buzz(8); }}>{t}<small>{p}</small></button>
        ))}
      </div>
      <div style={{ height: 10 }} />
      <BetPicker bank={bank} min={g.min} bet={bet} setBet={setBet} disabled={dealing} />
      <div className="gamefoot">
        <button className="btn gold wide" disabled={dealing || bet < g.min || bet > bank} onClick={deal}>{dealing ? "Dealing…" : `Deal · ${moneyShort(bet)} on ${side === "player" ? "Player" : side === "banker" ? "Banker" : "Tie"}`}</button>
      </div>
      <div className="lbl">Scoreboard</div>
      <div className="road" style={{ gridTemplateColumns: `repeat(${cols}, 12px)` }}>
        {Array.from({ length: cols * 6 }, (_, i) => { const x = road[i]; return <span key={i} className={x ? "r" + x : ""} />; })}
      </div>
      <div className="muted" style={{ fontSize: 12, marginTop: 10 }}>Closest to 9 wins. Banker wins pay 0.95:1. Player and Banker bets push on a tie.</div>
    </>
  );
}
const OTHER_GAME_VIEWS = { roulette: Roulette, blackjack: Blackjack, slots: Slots, hilo: HiLo, baccarat: Baccarat };

/* ----------------------------- Result view ----------------------------- */
function ResultView({ result: r, save, cfg, onAgain, onMenu, onRide, onLobby }) {
  const theme = useContext(ThemeCtx);
  const L = theme.labels;
  const medal = (p) => ["I", "II", "III", "IV"][p - 1];
  let head, sub, color = "var(--accent)";
  if (r.kind === "single") {
    head = r.place === 1 ? L.win : `You finished ${ordinal(r.place)}`;
    color = r.place === 1 ? "foil" : r.net >= 0 ? "var(--pos)" : "var(--neg)";
    sub = (
      <div style={{ fontSize: 30, fontWeight: 900, color: r.net > 0 ? "var(--pos)" : r.net < 0 ? "var(--neg)" : "var(--ink2)" }}>
        {r.net > 0 ? "+" : ""}{money(r.net)}
      </div>
    );
  } else if (r.kind === "tournament") {
    if (r.done) {
      head = r.rank === 1 ? L.champion : `Cup finished: ${ordinal(r.rank)}`;
      color = r.rank === 1 ? "foil" : "var(--ink2)";
      sub = (
        <div>
          <div style={{ fontSize: 28, fontWeight: 900, color: r.prize ? "var(--pos)" : "var(--neg)" }}>{r.prize ? `+${money(r.prize)}` : "No prize"}</div>
          {r.rank === 1 && <div style={{ fontSize: 13, color: "var(--accent2)" }}>Trophy added to your cabinet!</div>}
        </div>
      );
    } else {
      head = r.myPlace === 1 ? L.handWon : `Game ${r.gameIdx}: ${ordinal(r.myPlace)} place`;
      sub = <div style={{ fontSize: 16, fontWeight: 800, color: "var(--pos)" }}>+{POINTS[r.myPlace - 1]} points</div>;
    }
  } else if (r.kind === "online") {
    head = r.place === 1 ? L.win : `You finished ${ordinal(r.place)}`;
    color = r.place === 1 ? "foil" : "var(--ink2)";
    if (r.buyIn) {
      const net = r.won - r.buyIn;
      sub = <div style={{ fontSize: 30, fontWeight: 900, color: net > 0 ? "var(--pos)" : net < 0 ? "var(--neg)" : "var(--ink2)" }}>{net > 0 ? "+" : ""}{money(net)}</div>;
    }
  } else {
    head = `${r.places[0].name} Wins`;
    color = "foil";
  }
  const host = r.role === "host";
  const btnLabel = r.kind === "single" ? `Play Again · ${money(cfg ? cfg.stake : 0)}` : r.kind === "friends" ? "Rematch"
    : r.kind === "online" ? (host ? `Rematch${r.buyIn ? " · " + money(r.buyIn) : ""}` : "Waiting for host…") : r.done ? null : `Next Game (${r.gameIdx + 1}/${r.cup.games})`;
  const canAgain = r.kind === "online" ? host && save.money >= (r.buyIn || 0) : r.kind !== "single" || (cfg && save.money >= cfg.stake);
  // losers: last place, plus 3rd place at a 4-player table (the places that lose money)
  const nP = r.places.length;
  const losers = r.places.filter((p) => (firstOutEnds(r.variant) ? p.place > 1 : p.place === nP || (nP === 4 && p.place === 3))).sort((a, b) => b.place - a.place);
  const loserNames = losers.map((p) => p.name);
  const loserText = loserNames.length > 1 ? loserNames.slice(0, -1).join(", ") + " & " + loserNames[loserNames.length - 1] : loserNames[0];
  return (
    <div className="overlay">
      <div className="modal" style={{ textAlign: "center" }}>
        {r.instant && <div style={{ fontSize: 13, color: "var(--accent)", fontWeight: 800, marginBottom: 6 }}>Instant win · {r.instant.reason}</div>}
        {r.kind === "tournament" && r.done && r.rank === 1 && <div style={{ display: "flex", justifyContent: "center", marginBottom: 10 }}><Crest cup={r.cup} size={72} /></div>}
        <div className={"mtitle" + (color === "foil" ? " foil" : "")} style={{ fontSize: 30, color: color === "foil" ? undefined : color }}>{head}</div>
        <div className="rule" style={{ marginTop: 6 }}>♠ ♥ ♦ ♣</div>
        <div style={{ margin: "8px 0 12px" }}>{sub}</div>
        {losers.length > 0 && (
          <div className="chopped">
            <div className="ch-names">{loserText}</div>
            <div className="ch-stamp">You got CHOPPED</div>
          </div>
        )}
        <table className="tbl">
          <tbody>
            {r.places.map((p) => (
              <tr key={p.idx} className={(r.kind === "online" ? p.idx === r.seat : r.kind !== "friends" && p.idx === 0) ? "me" : ""}>
                <td style={{ width: 34 }} className="pl">{medal(p.place)}</td>
                <td>{theme.emoji ? p.avatar + " " : ""}{p.name}</td>
                {r.kind === "single" && cfg && (
                  <td style={{ textAlign: "right" }}>{r.nets && p.place > 1 ? <span className="muted" style={{ fontSize: 11, marginRight: 6 }}>{r.left[p.idx]}</span> : null}{(() => { const v = r.nets ? r.nets[p.idx] : netForPlace(p.place, r.n, cfg.stake, cfg.difficulty, r.variant); return (v > 0 ? "+" : "") + money(v); })()}</td>
                )}
                {r.kind === "online" && r.buyIn > 0 && (
                  <td style={{ textAlign: "right" }}>{money(Math.round(r.buyIn * r.n * ONLINE_SPLIT[r.n][p.place - 1]))}</td>
                )}
                {r.kind === "tournament" && <td style={{ textAlign: "right" }}>+{POINTS[p.place - 1]} pts</td>}
              </tr>
            ))}
          </tbody>
        </table>
        {r.kind === "tournament" && (
          <>
            <div className="lbl" style={{ textAlign: "left" }}>{r.done ? "Final standings" : "Cup standings"}</div>
            <table className="tbl">
              <tbody>
                {r.standings.map((s, k) => (
                  <tr key={s.idx} className={s.idx === 0 ? "me" : ""}>
                    <td style={{ width: 34 }} className="pl">{k + 1}</td><td>{theme.emoji ? s.avatar + " " : ""}{s.name}</td><td style={{ textAlign: "right" }}>{s.pts} pts</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
        <div style={{ height: 16 }} />
        {btnLabel && (
          <button className={"btn gold wide" + (r.kind === "online" && !host ? " pulse" : "")} disabled={!canAgain} onClick={onAgain}>{canAgain || (r.kind === "online" && !host) ? btnLabel : "Not enough money"}</button>
        )}
        {onRide && (
          <>
            <div style={{ height: 10 }} />
            <button className="btn red wide" onClick={onRide}>Let It Ride · Double to {money(cfg.stake * 2)}</button>
          </>
        )}
        {onLobby && (
          <>
            <div style={{ height: 10 }} />
            <button className="btn wide" onClick={onLobby}>Back to Lobby</button>
          </>
        )}
        <div style={{ height: 10 }} />
        <button className="btn ghost wide" onClick={onMenu}>{r.kind === "tournament" ? (r.done ? "Back to Cups" : "Cup Overview") : r.kind === "online" ? "Leave Table" : "Main Menu"}</button>
      </div>
    </div>
  );
}
