// Drum Ex Machina on Push: a Machinedrum-style drum machine, MachineModule's,
// as a Pung device.
//
// The Machinedrum is played through one display and a row of trig keys, and
// so was MachineModule on Push: a red display, the sixteen tracks, the steps
// of the track you edit, eight parameter cells with a bar each. The screens
// keep that face, in its red:
//
//   MACHINE   the instrument: the header (track, machine, kit, pattern, step,
//             tempo, Live or internal sync), the sixteen tracks as keys (the
//             edited one lit, each one flashing as it is hit), the edited
//             track's steps in the pattern (trigs, locks, accents, the step
//             playing), and the cells under the encoders, named as the
//             machine names its parameters (PTCH, DEC, RAMP ...). The jog
//             wheel, one level in, walks the tracks; its press hits the track.
//   EFFECTS   the track's effect chain as it shapes the sound (amplitude
//             modulation, the EQ's bell, the high- and low-pass band, the
//             sample-rate reduction), then its routing: the sends, where it
//             sits in the stereo field, and its LFO with the parameter it moves.
//   MASTER    the global effects: the delay's echoes, the reverb's tail, the
//             compressor's curve, the master EQ.
//   PATTERN   every track's steps in the pattern at once, with the accent,
//             swing and slide rows and the step playing.
//   MIXER     sixteen channel strips (level, the hit, mute), eight a page.
//   SAMPLE    Pung's own page: a UserWave slot and its file.
//
// Values are the module's raw 0..127 (or its own names); the engine's tables
// say what they mean (dsp/xm_engine.cpp), and so does this file.

function known(v, k) { return !!(v[k] && v[k].known); }
function raw(v, k, d) { if (!known(v, k)) return d; var n = parseFloat(v[k].value); return isNaN(n) ? d : n; }
function frac(v, k, d) { return known(v, k) ? v[k].frac : d; }
function disp(v, k) { return known(v, k) ? String(v[k].display || v[k].value) : ""; }
function str(v, k) { return v[k] && v[k].value !== undefined && v[k].value !== null ? String(v[k].value) : ""; }
function f127(v, k, d) { return raw(v, k, d === undefined ? 0 : d) / 127; }
function three(n) { n = Math.round(n); return n < 0 ? String(n) : ("00" + n).slice(-3); }

// ---- the display's colours (MachineModule's own) --------------------------------------
var BG = "#c42622", INK = "#1c0606", DIM = "#8e1a18", LIGHT = "#e85c46", WARN = "#ffe278", DEEP = "#5a0e0c";
var TRACKS = ["BD", "SD", "HT", "MT", "LT", "CP", "RS", "CB", "CH", "OH", "RC", "CC", "M1", "M2", "M3", "M4"];
var PATS = "ABCDEFGH";
function patName(n) { n = Math.max(0, Math.min(127, n | 0)); var k = n % 16 + 1; return PATS.charAt(n >> 4) + (k < 10 ? "0" : "") + k; }

// ---- what the module tells the screens ------------------------------------------------
// seq_pos: playing, step, pattern playing, queued (-1), song row (-1), pattern edited, its length, Live sync, tempo
function pos(v) {
  var f = str(v, "seq_pos").split(",");
  return { playing: f[0] === "1", step: +f[1] || 0, pat: +f[2] || 0, next: f[3] === undefined ? -1 : +f[3], row: f[4] === undefined ? -1 : +f[4],
    edit: +f[5] || 0, len: +f[6] || 16, live: f[7] !== "0", tempo: +f[8] || 120 };
}
// grid: a row a track, then accent, swing and slide ('.' rest, 'x' trig, 'L' trig with locks)
function grid(v) { var s = str(v, "grid"); return s ? s.split(",") : []; }
// machine_info: name|group|eight parameter names|the slot's sample
function machine(v) {
  var f = str(v, "machine_info").split("|");
  return { name: f[0] || "", group: f[1] || "", params: (f[2] || "P1,P2,P3,P4,P5,P6,P7,P8").split(","), sample: f[3] || "" };
}
// kit_info: name|slot|every track's machine|the mutes (a bit a track)
function kit(v) {
  var f = str(v, "kit_info").split("|");
  return { name: f[0] || "", slot: +f[1] || 0, machines: (f[2] || "").split(","), mutes: +f[3] || 0 };
}
function levels(v) { var s = str(v, "levels"); return s ? s.split(",").map(Number) : []; }
function trackIndex(v) { var t = disp(v, "track"); var i = TRACKS.indexOf(t); return i < 0 ? 0 : i; }

// ---- the parts of the display -----------------------------------------------------------
function box(g, x, y, w, h, c) { g.fill(x, y, w, 1, c); g.fill(x, y + h - 1, w, 1, c); g.fill(x, y, 1, h, c); g.fill(x + w - 1, y, 1, h, c); }
// a cell's bar, as MachineModule draws one: a frame, filled to the value (from the middle when it is centred)
function bar(g, x, y, w, h, f, centre, c) {
  box(g, x, y, w, h, c);
  f = Math.max(0, Math.min(1, f));
  if (centre) {
    var m = x + w / 2, e = x + 1 + (w - 2) * f;
    g.fill(Math.min(m, e), y + 2, Math.max(1, Math.abs(e - m)), h - 4, c);
    g.fill(m, y, 1, h, c);
  } else {
    g.fill(x + 2, y + 2, Math.round((w - 4) * f), h - 4, c);
  }
}
var CENTRED = { pan: 1, eqg: 1, elg: 1, ehg: 1 };

// the header: T01 BD  TRX-BD  KIT01  A01 05/16  120.0 LIVE  PLAY
function header(g, v, p, title) {
  var t = trackIndex(v), m = machine(v), k = kit(v);
  g.fill(0, 0, 960, 20, BG);
  g.fill(4, 2, 64, 15, INK);
  g.text(36, 14, "T" + (t < 9 ? "0" : "") + (t + 1) + " " + TRACKS[t], BG, 0);
  g.text(78, 14, m.name, INK, -1);
  g.text(162, 14, "KIT" + (k.slot < 9 ? "0" : "") + (k.slot + 1) + " " + k.name.toUpperCase(), INK, -1, 150);
  var ps = patName(p.pat) + " " + (p.step < 9 ? "0" : "") + (p.step + 1) + "/" + (p.len < 10 ? "0" : "") + p.len;
  g.text(322, 14, ps, INK, -1);
  if (p.next >= 0) g.text(322 + g.measure(ps) + 6, 14, ">" + patName(p.next), WARN, -1);
  else if (p.edit !== p.pat) g.text(322 + g.measure(ps) + 6, 14, "EDIT " + patName(p.edit), WARN, -1);
  g.text(500, 14, p.tempo.toFixed(1) + (p.live ? " LIVE" : " INT"), INK, -1);
  var flags = (p.playing ? "PLAY " : "") + (disp(v, "record") === "On" ? "REC " : "") + (p.row >= 0 || (disp(v, "song") && disp(v, "song") !== "Off") ? "SONG" : "");
  g.text(600, 14, flags, flags.indexOf("REC") >= 0 ? WARN : INK, -1);
  if (title) g.text(954, 14, title, INK, 1, 200);
  g.fill(0, 20, 960, 1, DIM);
}

// the sixteen tracks as keys: the edited one lit, a hit flashes its LED, a muted one dim
var FLASH = [];
function trackKeys(g, v, x0, y0, w, h) {
  var t = trackIndex(v), k = kit(v), lv = levels(v), tw = w / 16;
  for (var i = 0; i < 16; i++) {
    var x = x0 + i * tw, sel = i === t, muted = (k.mutes >> i) & 1;
    // a peak is read once: keep it a moment so a hit is seen
    var l = lv[i] || 0;
    FLASH[i] = Math.max(l, (FLASH[i] || 0) * 0.82);
    if (sel) g.fill(x + 1, y0, tw - 2, h, INK);
    else box(g, x + 1, y0, tw - 2, h, muted ? DIM : INK);
    var c = sel ? BG : (muted ? DIM : INK);
    g.text(x + tw / 2, y0 + 13, TRACKS[i], c, 0);
    var mn = (k.machines[i] || "").replace(/^(TRX|EFM|PI|GND|UW)-/, "");
    var grp = (k.machines[i] || "").split("-")[0];
    g.text(x + tw / 2, y0 + 25, muted ? "MUTE" : (grp + " " + mn), sel ? LIGHT : (muted ? WARN : DEEP), 0, tw - 6);
    // the LED
    var f = Math.min(1, FLASH[i] * 1.6);
    g.fill(x + 5, y0 + h - 7, tw - 10, 3, sel ? DEEP : DIM);
    if (f > 0.02) g.fill(x + 5, y0 + h - 7, Math.round((tw - 10) * f), 3, sel ? WARN : LIGHT);
  }
}

// the edited track's steps, as its trig keys show them: a trig filled, a lock
// notched, an accent marked over it, the step playing outlined
function trackSteps(g, v, p, x0, y0, w, h) {
  var gr = grid(v), t = trackIndex(v), row = gr[t] || "", acc = gr[16] || "", sw = gr[17] || "", sl = gr[18] || "";
  var len = Math.max(1, row.length || p.len), rows = Math.ceil(len / 16), per = Math.min(16, len);
  var cw = w / 16, rh = h / rows, showHead = p.playing && p.edit === p.pat;
  for (var s = 0; s < len; s++) {
    var r = Math.floor(s / 16), c = s % 16;
    var x = x0 + c * cw + 2, y = y0 + r * rh + 1, bw = cw - 4, bh = rh - 3;
    var on = row.charAt(s) === "x" || row.charAt(s) === "L";
    if (on) g.fill(x, y, bw, bh, INK);
    else box(g, x, y, bw, bh, (c % 4) === 0 ? INK : DIM);
    if (row.charAt(s) === "L") g.fill(x + bw - 8, y + 2, 6, Math.min(6, bh - 4), WARN);
    if (acc.charAt(s) === "x") g.fill(x + 2, y + 2, Math.min(8, bw - 4), 2, on ? LIGHT : INK);
    if (sw.charAt(s) === "x") g.fill(x + 2, y + bh - 4, Math.min(8, bw - 4), 2, on ? LIGHT : DIM);
    if (sl.charAt(s) === "x") g.fill(x + bw - 10, y + bh - 4, 8, 2, on ? LIGHT : DIM);
    if (showHead && s === p.step) { box(g, x - 2, y - 1, bw + 4, bh + 2, WARN); box(g, x - 1, y, bw + 2, bh, WARN); }
  }
  if (per < 16) g.text(x0 + per * cw + 8, y0 + h / 2 + 4, "LENGTH " + len, DIM, -1);
}

// the cells under the encoders: name, value, bar; the touched one lit
function cells(g, v, y0, names, maxBottom) {
  var knobs = v.$knobs || [], t = v.$touched || "";
  for (var i = 0; i < 8; i++) {
    var k = knobs[i], x0 = i * 120;
    if (i > 0) g.fill(x0, y0 + 4, 1, (maxBottom || 156) - y0 - 6, DIM);
    if (!k || !v[k]) continue;
    var hot = k === t;
    var nm = (names && names[i]) ? names[i] : String(v[k].name || k).toUpperCase();
    if (hot) { g.fill(x0 + 6, y0 + 3, 108, 13, INK); g.text(x0 + 60, y0 + 13, nm, BG, 0, 100); }
    else g.text(x0 + 60, y0 + 13, nm, INK, 0, 104);
    var val = "--";
    if (known(v, k)) {
      var d = disp(v, k);
      val = /^-?\d+$/.test(d) && v[k].type === "int" && v[k].max === 127 && v[k].min === 0 ? three(+d) : d;
      if (v[k].unit) val += " " + v[k].unit;
    }
    g.value(x0 + 60, y0 + 33, val, hot ? WARN : INK, 0, 108);
    if (v[k].type !== "enum" && v[k].type !== "filepath") bar(g, x0 + 12, y0 + 38, 96, 10, frac(v, k, 0), !!CENTRED[k], INK);
  }
}

// ---- MACHINE: the instrument ----------------------------------------------------------------
push.theme({ ground: BG, panel: INK, ink: INK, dim: DEEP, rule: DEEP, faint: "#a8201d", accent: WARN, fill: DIM, knob: "ring" });

push.compartment({
  id: "machine", label: "Machine", front_panel: true,
  pages: [
    { label: "Synth", keys: ["s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8"] },
    { label: "Track", keys: ["track", "machine", "vol", "pan", "del", "rev", "pattern", "tempo"] }
  ],
  wheel: "track", wheel_press: "audition",
  extra_keys: ["machine_info", "kit_info", "record", "song", "play"],
  live_keys: ["seq_pos", "grid", "levels"],
  screen: function (g, v) {
    var p = pos(v), m = machine(v);
    g.fill(0, 0, 960, 160, BG);
    var ps = v.$pages || [], title = (ps[v.$page] || "").toUpperCase() + (ps.length > 1 ? "  " + ((v.$page || 0) + 1) + "/" + ps.length : "");
    if (v.$wheel) title = "JOG: TRACK";
    header(g, v, p, title);
    trackKeys(g, v, 0, 24, 960, 36);
    trackSteps(g, v, p, 0, 64, 960, 38);
    // the Synth page's cells carry the machine's own names; a UW track shows its sample
    var names = null;
    if ((v.$page || 0) === 0 && !v.$segmode) names = m.params;
    g.fill(0, 104, 960, 1, DIM);
    cells(g, v, 104, names);
    if (m.group === "UW" && (v.$page || 0) === 0) g.text(954, 14, "", INK, 1);
  }
});

// ---- EFFECTS: the track's effect chain, then its routing -------------------------------------
function amPicture(g, x, y, w, h, depth, rate, c) {
  // a tone under the amplitude modulation: the depth is how far it dips, the rate how often
  var pts = [], env = [], mid = y + h / 2, a = h / 2 - 4;
  var cycles = 1 + rate * 7;
  for (var px = 0; px <= w; px += 2) {
    var q = px / w, m = 1 - depth * (0.5 - 0.5 * Math.sin(2 * Math.PI * cycles * q));
    pts.push(x + px, mid - Math.sin(q * 2 * Math.PI * 9) * a * m);
    env.push(x + px, mid - a * m);
  }
  g.poly(pts, 1.5, DEEP);
  g.poly(env, 2, c);
}
function eqPicture(g, x, y, w, h, freq, gain, c) {
  // the bell: +-18 dB, from 40 Hz to 12 kHz across the box
  var pts = [], mid = y + h / 2, db = (gain - 0.5) * 36;
  g.fill(x, mid, w, 1, DIM);
  for (var px = 0; px <= w; px += 3) {
    var q = px / w, d = (q - freq) / 0.09, b = db * Math.exp(-d * d);
    pts.push(x + px, mid - b / 18 * (h / 2 - 4));
  }
  g.poly(pts, 2, c);
}
function srrPicture(g, x, y, w, h, amt, c) {
  // a sine held in steps: the reduction makes the stairs
  var step = 1 + amt * amt * 47, pts = [], mid = y + h / 2, a = h / 2 - 6, held = 0, acc = step;
  for (var px = 0; px <= w; px++) {
    var s = Math.sin(px / w * 2 * Math.PI * 2);
    acc++;
    if (acc >= step / 3 + 1) { acc = 0; held = s; }
    pts.push(x + px, mid - (amt > 0.02 ? held : s) * a);
  }
  g.poly(pts, 2, c);
}
var LFO_SHAPES = { SIN: "Sine", TRI: "Triangle", SAW: "Saw Down", "S&H": "S&H" };
push.compartment({
  id: "effects", label: "Effects",
  pages: [
    { label: "Effect", keys: ["amd", "amf", "eqf", "eqg", "fltf", "fltw", "fltq", "srr"] },
    { label: "Route", keys: ["del", "rev", "pan", "vol", "lfop", "lfos", "lfod", "lfom"] }
  ],
  extra_keys: ["machine_info", "track"],
  screen: function (g, v) {
    var t = v.$touched || "", h = g.h;
    g.fill(0, 0, 3, h, BG);
    g.text(8, 11, "T" + (trackIndex(v) + 1) + " " + TRACKS[trackIndex(v)] + "  " + machine(v).name, "dim", -1);
    if ((v.$page || 0) === 0) {
      amPicture(g, 8, 14, 224, h - 18, f127(v, "amd"), f127(v, "amf", 64), t === "amd" || t === "amf" ? "slot" : "fg");
      eqPicture(g, 248, 14, 224, h - 18, f127(v, "eqf", 64), f127(v, "eqg", 64), t === "eqf" || t === "eqg" ? "slot" : "fg");
      // the band: a high-pass at its base, a low-pass its width above (10 octaves at full)
      var base = f127(v, "fltf"), width = f127(v, "fltw", 1);
      var hpOn = base > 0.008, hpHz = 20 * Math.pow(700, base), lpHz = (hpOn ? hpHz : 20) * Math.pow(2, width * 10);
      var at = function (hz) { return Math.max(0, Math.min(1, Math.log(hz / 20) / Math.log(1000))); };
      if (hpOn) g.filter(488, 14, 112, h - 18, { cutoff: "fltf", resonance: "fltq", type: "HP", at: at(hpHz) });
      else g.text(544, h / 2 + 4, "NO HP", "dim", 0);
      if (lpHz < 16500) g.filter(608, 14, 232, h - 18, { cutoff: "fltw", resonance: "fltq", type: "LP", at: at(lpHz) });
      else g.text(724, h / 2 + 4, "OPEN", "dim", 0);
      srrPicture(g, 848, 14, 100, h - 18, f127(v, "srr"), t === "srr" ? "slot" : "fg");
    } else {
      // the sends, as two levels
      g.mix(8, 14, 224, h - 18, ["del", "rev"]);
      // the stereo field: the track where it sits, as loud as its volume
      var px = 248 + 12 + (224 - 24) * f127(v, "pan", 64), vol = f127(v, "vol", 100 / 127);
      g.fill(248, h / 2 + 6, 224, 1, "dim");
      g.text(252, h - 6, "L", "dim", -1);
      g.text(468, h - 6, "R", "dim", 1);
      g.fill(360, 18, 1, h - 26, "faint");
      g.dot(px, h / 2 + 6, 4 + 10 * vol, t === "pan" || t === "vol" ? "slot" : "fg");
      // the LFO: what it moves, and its wave
      var dest = disp(v, "lfop") || "OFF", shape = LFO_SHAPES[disp(v, "lfom")] || "Sine", depth = f127(v, "lfod");
      g.text(492, 30, "LFO TO", "dim", -1);
      var dn = dest;
      var syn = /^SYN(\d)$/.exec(dest);
      if (syn) dn = machine(v).params[+syn[1] - 1] || dest;
      g.value(492, 56, depth > 0.003 ? dn : "OFF", t === "lfop" ? "slot" : "fg", -1, 110);
      g.lfo(608, 14, 340, h - 18, { shape: shape, rate: "lfos", trig: true });
    }
  }
});

// ---- MASTER: the global effects ---------------------------------------------------------------
push.compartment({
  id: "master", label: "Master",
  pages: [
    { label: "Delay Reverb", keys: ["dtim", "dsyn", "dfb", "dlp", "dlev", "rdec", "rdmp", "rlev"] },
    { label: "Dynamics", keys: ["cthr", "crat", "crel", "cmkp", "cmix", "elg", "ehg", "mvol"] }
  ],
  screen: function (g, v) {
    var t = v.$touched || "", h = g.h;
    g.fill(0, 0, 3, h, BG);
    if ((v.$page || 0) === 0) {
      // the delay: echoes at its time, each the feedback quieter, darker as damped
      var fb = f127(v, "dfb") * 0.92, lev = f127(v, "dlev"), damp = f127(v, "dlp", 1);
      var x0 = 12, w = 580, base = h - 8, hot = t.charAt(0) === "d";
      g.fill(x0, base, w, 1, "dim");
      var gap = 18 + 80 * f127(v, "dtim", 0.4);
      if (disp(v, "dsyn") && disp(v, "dsyn") !== "FREE") gap = 22 + 60 * (raw(v, "dsyn", 0) / 127);
      var a = lev;
      for (var i = 0, x = x0 + 8; x < x0 + w && a > 0.01; i++, x += gap) {
        var hh = Math.max(2, (h - 22) * a), side = i % 2;
        g.fill(x, base - hh, 5, hh, hot ? "slot" : (side ? "dim" : "fg"));
        a *= fb * (0.55 + 0.45 * damp);
        if (i > 40) break;
      }
      g.text(x0, 12, "PING-PONG DELAY " + (disp(v, "dsyn") === "FREE" || !disp(v, "dsyn") ? disp(v, "dtim") : disp(v, "dsyn")), "dim", -1);
      // the reverb's tail: as long as its decay, as loud as its level
      var rx = 610, rw = 336, dec = 0.7 + f127(v, "rdec", 0.6) * 0.28, rl = f127(v, "rlev", 0.7);
      var pts = [rx, base], len = Math.log(0.001) / Math.log(dec) / 22;
      for (var px = 0; px <= rw; px += 4) {
        var q = px / rw, e = Math.exp(-q * 6 / Math.max(0.3, len)) * rl;
        pts.push(rx + px, base - (h - 22) * e * (0.85 + 0.15 * Math.sin(px * 1.7)));
      }
      pts.push(rx + rw, base);
      g.area(pts, base, "faint");
      g.poly(pts, 2, t.charAt(0) === "r" ? "slot" : "fg");
      g.text(rx, 12, "REVERB", "dim", -1);
    } else {
      // the compressor's curve: input against output, the threshold where it bends
      var thr = -(1 - f127(v, "cthr", 0.7)) * 40, ratio = 1 + Math.pow(f127(v, "crat", 0.3), 2) * 19;
      var mk = f127(v, "cmkp", 0.3) * 12, mix = f127(v, "cmix", 0.7);
      var cx = 12, cw = 460, cy = 10, ch = h - 16, pts2 = [];
      box(g, cx, cy, cw, ch, "faint");
      for (var px2 = 0; px2 <= cw; px2 += 4) {
        var inDb = -60 + 60 * px2 / cw, over = inDb - thr, outDb = inDb + mk;
        if (over > 0) outDb = inDb - over * (1 - 1 / ratio) + mk;
        outDb = inDb + (outDb - inDb) * mix;
        pts2.push(cx + px2, cy + ch - (Math.max(-60, Math.min(0, outDb)) + 60) / 60 * ch);
      }
      g.line(cx, cy + ch, cx + cw, cy, 1, "dim");
      var tx = cx + (thr + 60) / 60 * cw;
      g.fill(tx, cy, 1, ch, t === "cthr" ? "slot" : "dim");
      g.poly(pts2, 2, t.charAt(0) === "c" ? "slot" : "fg");
      g.text(cx + 6, cy + 12, "COMPRESSOR 1:" + ratio.toFixed(1), "dim", -1);
      // the master EQ: a low shelf at 120 Hz, a high one at 8 kHz, +-12 dB
      var ex = 488, ew = 330, mid = h / 2 + 4, lo = (f127(v, "elg", 64 / 127) - 0.5) * 24, hi = (f127(v, "ehg", 64 / 127) - 0.5) * 24, pts3 = [];
      g.fill(ex, mid, ew, 1, "dim");
      for (var px3 = 0; px3 <= ew; px3 += 3) {
        var q3 = px3 / ew, l3 = lo / (1 + Math.exp((q3 - 0.25) * 18)), h3 = hi / (1 + Math.exp(-(q3 - 0.8) * 18));
        pts3.push(ex + px3, mid - (l3 + h3) / 12 * (h / 2 - 10));
      }
      g.poly(pts3, 2, t === "elg" || t === "ehg" ? "slot" : "fg");
      g.text(ex, 12, "MASTER EQ", "dim", -1);
      // the master volume
      bar(g, 840, 24, 100, 12, f127(v, "mvol", 88 / 127), false, t === "mvol" ? "slot" : "fg");
      g.text(890, 56, "VOLUME", "dim", 0);
    }
  }
});

// ---- PATTERN: every track's steps ---------------------------------------------------------------
push.compartment({
  id: "pattern", label: "Pattern",
  pages: [
    { label: "Pattern", keys: ["pattern", "pat_len", "pat_scale", "pat_swing", "pat_accent", "pat_kit", "tempo", "sync"] },
    { label: "Transport", keys: ["play", "song", "record", "sync", "tempo"] }
  ],
  extra_keys: ["track", "kit_info"],
  // the last five are for the module's web page (web_ui.html), which gets
  // every live key with Pung's frames
  live_keys: ["seq_pos", "grid", "pat_json", "kit_json", "song_json", "pat_used", "uw_names"],
  screen: function (g, v) {
    var p = pos(v), gr = grid(v), h = g.h, sel = trackIndex(v), k = kit(v);
    g.fill(0, 0, 3, h, BG);
    // sixteen rows of steps under three thin rows of accent, swing and slide;
    // the edited track lit, a muted one faint, the step playing outlined
    var len = Math.max(1, (gr[0] || "").length || p.len), x0 = 40, w = 952 - x0 - 6, cw = w / len;
    var top = 12, rh = (h - top - 1) / 16, head = p.playing && p.edit === p.pat;
    var bw = Math.max(2, Math.min(cw - 3, 22)), bh = Math.max(2, rh - 1.5);
    for (var b = 0; b < len; b += 4) g.fill(x0 + b * cw, top - 1, 1, h - top + 1, "faint");
    for (var L = 0; L < 3; L++) {
      var lr = gr[16 + L] || "";
      for (var s0 = 0; s0 < len; s0++)
        if (lr.charAt(s0) === "x") g.fill(x0 + s0 * cw + (cw - bw) / 2 + L * Math.min(6, bw / 3), 2 + L * 3, Math.max(2, Math.min(5, bw / 3)), 2, L === 0 ? WARN : "fg");
    }
    g.text(6, 10, "ACC", "fg", -1);
    for (var r = 0; r < 16; r++) {
      var y = top + r * rh, row = gr[r] || "", muted = (k.mutes >> r) & 1;
      if (r === sel) {
        g.fill(4, y, 30, rh, "slot");
        g.fill(x0, y + rh / 2, w, 1, "slot");
      }
      for (var s = 0; s < len; s++) {
        var c = row.charAt(s), x = x0 + s * cw + (cw - bw) / 2;
        if (c === "x" || c === "L") {
          g.fill(x, y + 0.75, bw, bh, muted ? "faint" : (r === sel ? "slot" : "fg"));
          if (c === "L") g.fill(x + bw - Math.min(4, bw / 2), y + 0.75, Math.min(4, bw / 2), bh, WARN);
        }
      }
    }
    // the edited track's name, and every fourth track's, at the left
    for (var r2 = 0; r2 < 16; r2 += 4) if (Math.abs(r2 - sel) > 1) g.text(6, top + r2 * rh + 8, TRACKS[r2], "dim", -1);
    g.text(6, top + sel * rh + Math.min(8, rh + 2), TRACKS[sel], "black", -1);
    if (head) {
      var hx = x0 + p.step * cw;
      g.fill(hx, top - 1, 2, h - top + 1, WARN);
      g.fill(hx + cw - 2, top - 1, 2, h - top + 1, WARN);
    }
    g.text(950, 9, patName(p.edit) + (p.next >= 0 ? " > " + patName(p.next) : "") + "  " + len + " STEPS", "fg", 1);
  }
});

// ---- MIXER: sixteen channel strips ---------------------------------------------------------------
var MIXFLASH = [];
push.compartment({
  id: "mixer", label: "Mixer",
  pages: [
    { label: "Levels 1-8", keys: ["lvl_1", "lvl_2", "lvl_3", "lvl_4", "lvl_5", "lvl_6", "lvl_7", "lvl_8"] },
    { label: "Levels 9-16", keys: ["lvl_9", "lvl_10", "lvl_11", "lvl_12", "lvl_13", "lvl_14", "lvl_15", "lvl_16"] },
    { label: "Mutes 1-8", keys: ["mute_1", "mute_2", "mute_3", "mute_4", "mute_5", "mute_6", "mute_7", "mute_8"] },
    { label: "Mutes 9-16", keys: ["mute_9", "mute_10", "mute_11", "mute_12", "mute_13", "mute_14", "mute_15", "mute_16"] }
  ],
  extra_keys: ["kit_info", "track", "lvl_1", "lvl_2", "lvl_3", "lvl_4", "lvl_5", "lvl_6", "lvl_7", "lvl_8", "lvl_9", "lvl_10", "lvl_11",
    "lvl_12", "lvl_13", "lvl_14", "lvl_15", "lvl_16"],
  live_keys: ["levels"],
  screen: function (g, v) {
    var pg = v.$page || 0, first = (pg % 2) * 8, k = kit(v), lv = levels(v), sel = trackIndex(v), h = g.h, t = v.$touched || "";
    g.fill(0, 0, 3, h, BG);
    for (var i = 0; i < 8; i++) {
      var tr = first + i, x = i * 120 + 8, muted = (k.mutes >> tr) & 1, lk = "lvl_" + (tr + 1), hot = t === lk || t === "mute_" + (tr + 1);
      MIXFLASH[tr] = Math.max(lv[tr] || 0, (MIXFLASH[tr] || 0) * 0.85);
      g.text(x, 12, TRACKS[tr], tr === sel ? "slot" : "fg", -1);
      g.text(x + 24, 12, (k.machines[tr] || ""), "dim", -1, 80);
      // the fader: volume 100 is about -4 dB, 127 +4 dB (the engine's v*v*1.6)
      var f = f127(v, lk, 100 / 127), fy = h - 8 - (h - 30) * f;
      g.fill(x + 20, 20, 2, h - 28, "faint");
      g.fill(x + 13, fy - 2, 16, 5, hot ? "slot" : (muted ? "faint" : "fg"));
      // the meter: the track's hits
      var m = Math.min(1, MIXFLASH[tr] * 1.4), mh = (h - 28) * m;
      g.fill(x + 40, 20, 8, h - 28, "faint");
      if (mh > 1) g.fill(x + 40, h - 8 - mh, 8, mh, muted ? "faint" : WARN);
      if (muted) { g.fill(x + 56, 22, 42, 14, WARN); g.text(x + 77, 33, "MUTE", "black", 0); }
      else g.text(x + 77, 33, "ON", "dim", 0);
      var db = 20 * Math.log(Math.max(1e-4, f * f * 1.6)) / Math.LN10;
      g.text(x + 56, h - 10, (f < 0.01 ? "-INF" : (db >= 0 ? "+" : "") + db.toFixed(1)) + " DB", "dim", -1);
    }
  }
});

// ---- SAMPLE: Pung's own page (a slot and its file) -----------------------------------------------
push.compartment({
  id: "sample", label: "Sample",
  pages: [{ label: "UserWave", keys: ["uw_slot", "uw_file"] }]
});

// values in the engine's own words where a bare number says nothing
push.display(function (key, raw) {
  var n = parseFloat(raw);
  if (isNaN(n)) return undefined;
  if (key === "lfos") return { value: (0.03 * Math.pow(40 / 0.03, n / 127)).toFixed(n < 64 ? 2 : 1), unit: "Hz" };
  if (key === "amf") return { value: String(Math.round(0.3 * Math.pow(3000 / 0.3, n / 127))), unit: "Hz" };
  if (key === "eqf") return { value: String(Math.round(40 * Math.pow(12000 / 40, n / 127))), unit: "Hz" };
  if (key === "fltf") return n / 127 > 0.008 ? { value: String(Math.round(20 * Math.pow(700, n / 127))), unit: "Hz" } : "OFF";
  if (key === "pat_swing") return { value: String(Math.round(n)), unit: "%" };
  return undefined;
});
