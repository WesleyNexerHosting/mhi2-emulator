// The middle display of the instrument cluster, drawn from the messages the HMI sends to it: "[car] cluster <unit> <function> <kind> <bytes>".
// Unit 40 is the telephone, 49 audio, 50 navigation. The look is this emulator's own; a real cluster has its own pages and fonts and
// cuts long texts in its own way, which only the car shows.
"use strict";
class Cluster {
  constructor(canvas) { this.c = canvas; this.g = canvas.getContext("2d"); this.v = {}; this.text = ["", "", "", ""]; this.calls = []; this.names = []; this.turn = null; this.draw() }
  static read(hex) { // the messages' building blocks: numbers low byte first, texts with their length in front
    const b = new Uint8Array((hex || "").match(/../g)?.map(x => parseInt(x, 16)) || []); let p = 0;
    return { u8: () => b[p++] ?? 0, u16() { return this.u8() | this.u8() << 8 }, u32() { return this.u16() + this.u16() * 65536 }, get left() { return b.length - p },
      str() { let n = this.u8(); if (n > 127) n = (n & 127) << 8 | this.u8(); const s = new TextDecoder().decode(b.subarray(p, p + n)).replace(/\uf861/g, "MHz").replace(/[\ue000-\uf8ff]/g, ""); p += n; return s } };
  }
  hear(a) {
    const [unit, fn, kind, hex] = a; if (+kind !== 7) return; const r = Cluster.read(hex);
    switch (unit + "/" + fn) {
      case "49/21": { const t = [r.str()]; r.u8(); r.u16(); for (let k = 0; k < 3; k++) { t.push(r.str()); r.u8() } this.text = t; break }
      case "49/17": this.source = r.str(); break;
      case "49/18": this.vol = r.u8(); break;
      case "50/17": this.route = r.u8(); break;
      case "50/18": this.dist = r.u32(); this.unit = r.u8(); this.bar = r.u8() === 1 ? r.u8() : -1; break;
      case "50/20": this.road = r.str(); break;
      case "50/21": this.todo = r.u32(); this.tunit = r.u8(); break;
      case "50/22": { const f = r.u8(), m = r.u8(), h = r.u8(); this.when = f >> 4 === 15 || h > 23 ? "" : (f >> 4 ? "" : "in ") + h + ":" + String(m).padStart(2, "0"); break }
      case "50/23": this.turn = { what: r.u8(), way: r.u8() }; break;
      case "40/22": this.calls = Array.from({ length: 7 }, () => { const x = r.u8(); return { state: x >> 4, may: r.u8() } }); break;
      case "40/23": this.names = Array.from({ length: 7 }, () => { const n = r.str(), t = r.str(); r.u8(); return n || t }); break;
      default: return;
    }
    this.draw();
  }
  static far(d, u) { if (d == null || d >= 0xffffffff || u === 255) return ""; const v = d / 10; return (v >= 10 || Number.isInteger(v) ? Math.round(v) : v.toFixed(1)) + " " + (["m", "km", "yd", "ft", "mi", "/4 mi"][u] || "") }
  arrow(x, y, t) { // direction: 256 steps, anticlockwise from straight on
    const g = this.g, w = t.way / 256 * 2 * Math.PI, round = t.what >= 21 && t.what <= 24, sx = -Math.sin(w), sy = -Math.cos(w); g.save(); g.translate(x, y); g.lineCap = g.lineJoin = "round"; g.lineWidth = 9; g.strokeStyle = g.fillStyle = "#fff";
    if (t.what === 3 || t.what === 4) { g.beginPath(); g.moveTo(-14, 30); g.lineTo(-14, -28); g.stroke(); g.fillRect(-12, -30, 34, 24) }
    else {
      const uturn = t.what === 25; g.beginPath(); g.moveTo(uturn ? 14 : 0, 34);
      if (uturn) { g.lineTo(14, -6); g.arc(0, -6, 14, 0, Math.PI, true); g.lineTo(-14, 14); g.stroke(); this.tip(-14, 24, Math.PI) }
      else { if (round) { g.lineTo(0, 14); g.moveTo(14, 0); g.arc(0, 0, 14, 0, 2 * Math.PI) } else g.lineTo(0, 0); const a = round ? 14 : 0; g.moveTo(a * sx, a * sy); g.lineTo(28 * sx, 28 * sy); g.stroke(); this.tip(36 * sx, 36 * sy, -w) }
    }
    g.restore();
  }
  tip(x, y, a) { const g = this.g; g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(0, -8); g.lineTo(13, 10); g.lineTo(-13, 10); g.fill(); g.restore() }
  line(s, x, y, size, col, w, bold) { const g = this.g; g.font = (bold ? "600 " : "") + size + "px system-ui, sans-serif"; g.fillStyle = col; let t = s || ""; if (g.measureText(t).width > w) { while (t && g.measureText(t + "…").width > w) t = t.slice(0, -1); t += "…" } g.fillText(t, x, y); this.said.push(s) }
  draw() {
    const g = this.g, W = this.c.width, H = this.c.height; this.said = []; g.fillStyle = "#05070a"; g.fillRect(0, 0, W, H); g.textBaseline = "alphabetic"; g.textAlign = "left";
    const k = this.calls.findIndex(c => c.state), busy = this.turn && this.turn.what > 1;
    if (busy) {
      this.arrow(58, 62, this.turn); this.line(Cluster.far(this.dist, this.unit), 120, 52, 30, "#fff", W - 130, 1); this.line(this.road, 120, 82, 18, "#cfd8e3", W - 130);
      if (this.bar >= 0) { g.fillStyle = "#26323f"; g.fillRect(14, 112, W - 28, 5); g.fillStyle = "#e8b339"; g.fillRect(14, 112, (W - 28) * Math.min(100, this.bar) / 100, 5) }
      this.line([Cluster.far(this.todo, this.tunit), this.when].filter(Boolean).join("   "), 120, 104, 14, "#8fa0b3", W - 130);
    } else this.line("No route in the cluster", 14, 62, 16, "#5d6b7a", W - 28);
    g.fillStyle = "#1b2530"; g.fillRect(0, 126, W, 1);
    if (k >= 0) { const c = this.calls[k]; this.line(this.names[k] || "Unknown", 14, 156, 22, "#fff", W - 28, 1); this.line({ 1: "calls", 2: "Call running", 3: "Dialling", 4: "Ends", 5: "On hold", 7: "Busy" }[c.state] || "Call", 14, 180, 15, "#7fd18b", W - 28) }
    else { const t = this.text.filter(Boolean); this.line(t[0] || this.source || "", 14, 154, 20, "#fff", W - 28, 1); this.line(t.slice(1).join(" · "), 14, 180, 15, "#cfd8e3", W - 28) }
    this.c.setAttribute("aria-label", "Instrument cluster: " + this.said.filter(Boolean).join(", "));
  }
}

// The whole cluster in a window of its own: two dials and an upright colour display with pages. The display shows what the unit sends;
// speed, fuel, coolant, distance driven and outside temperature are the stand-in car's (guest/emu/Vehicle.java); only the revs are worked out here. Drawn from scratch, not a copy of the car's pages.
class Dash extends Cluster {
  constructor(canvas) {
    super(document.createElement("canvas")); this.c.width = 460; this.c.height = 640; this.o = canvas; this.t = { kmh: 0, on: false }; this.p = { kmh: 0, rpm: 0, temp: 50, fuel: 0, lit: 0 }; this.page = 1; this.v = { fuel: 72, coolant: 90, outside: 8.5, odometer: 128456 }; this.open = 0; this.sweep = 0; this.last = 0;
    this.w = /^nl/i.test(navigator.language) ? { drive: "Rijgegevens", audio: "Audio", nav: "Navigatie", phone: "Telefoon", none: "Geen route", open: "Portier open", fuel: "Tanken a.u.b.", left: "Nog", arrive: "Aankomst", in: "Reistijd", idle: "Geen gesprek", calls: ["", "Inkomend gesprek", "In gesprek", "Kiezen", "Beëindigd", "In de wacht", "", "In gesprek"] }
      : { drive: "Driving data", audio: "Audio", nav: "Navigation", phone: "Phone", none: "No route", open: "Door open", fuel: "Please refuel", left: "Left", arrive: "Arrival", in: "Time", idle: "No call", calls: ["", "Incoming call", "Call running", "Dialling", "Ended", "On hold", "", "Busy"] };
    this.ready = true; this.draw(); addEventListener("resize", () => this.wake()); document.addEventListener("visibilitychange", () => this.wake()); setInterval(() => { if (this.t.on) this.draw() }, 5000); this.wake();
  }
  clear() { this.text = ["", "", "", ""]; this.calls = []; this.names = []; this.turn = null; this.source = this.road = this.when = ""; this.dist = this.todo = null; this.bar = -1; this.draw() }
  power(on) { if (on === this.t.on) return; this.t.on = on; this.sweep = on ? performance.now() : 0; this.wake() }
  speed(v) { this.t.kmh = v; this.wake() }
  car(v) { this.open = v.doors || 0; for (const k in this.v) if (Number.isFinite(v[k])) this.v[k] = v[k]; this.draw() }
  turnpage(n) { this.page = (this.page + n + 4) % 4; this.draw() }
  wake() { if (!this.raf) this.raf = requestAnimationFrame(t => this.step(t)) }
  static gear(v) { const per = [8, 14, 21, 29, 37, 46]; if (v < 3) return [0, 800]; let n = 0; while (n < 5 && v / per[n + 1] >= 1.4) n++; return [n + 1, Math.max(900, v / per[n] * 1000)] }
  step(now) {
    this.raf = 0; const dt = Math.min(0.1, (now - this.last) / 1000 || 0); this.last = now; const p = this.p, on = this.t.on; let to = { kmh: 0, rpm: 0, temp: 50, fuel: 0, lit: 0 }, tau = 0.35;
    if (on) { const s = (now - this.sweep) / 1000; to = { kmh: this.t.kmh, rpm: Dash.gear(p.kmh)[1], temp: Math.max(50, Math.min(130, this.v.coolant)), fuel: this.v.fuel / 100, lit: 1 }; if (s < 0.9) { to = { kmh: 320, rpm: 8000, temp: 130, fuel: 1, lit: 1 }; tau = 0.18 } else if (s < 1.8) { to = { kmh: 0, rpm: 0, temp: 50, fuel: 0, lit: 1 }; tau = 0.18 } }
    let still = !(on && now - this.sweep < 1900); const size = { kmh: 320, rpm: 8000, temp: 80, fuel: 1, lit: 1 };
    for (const k in to) { const d = to[k] - p[k]; if (Math.abs(d) < size[k] * 0.0006) p[k] = to[k]; else { p[k] += d * (1 - Math.exp(-dt / (k === "kmh" && tau > 0.2 ? 0.6 : tau))); still = false } }
    const show = Math.round(p.kmh) + "|" + Dash.gear(p.kmh)[0]; if (this.shown !== show) { this.shown = show; if (this.page === 0) this.draw(true) }
    this.paint(); if ((!still || p.kmh > 0) && !document.hidden) this.wake();
  }
  // ---- the display, 460 x 640 dots
  mid(s, y, size, col, bold, w = 420) { const g = this.g; g.textAlign = "center"; this.line(s, 230, y, size, col, w, bold); g.textAlign = "left" }
  wrap(s, y, size, col, bold, rows, gap) { // long titles: over at most so many lines, the last one cut
    const g = this.g, out = [""]; g.font = (bold ? "600 " : "") + size + "px system-ui, sans-serif"; for (const w of (s || "").split(/\s+/)) { const t = (out[out.length - 1] + " " + w).trim(); if (g.measureText(t).width <= 410 || !out[out.length - 1] || out.length >= rows) out[out.length - 1] = t; else out.push(w) }
    for (const t of out) { this.mid(t, y, size, col, bold, 410); y += gap } return y }
  sign(kind, x, y, col, k = 1) { const g = this.g; g.save(); g.translate(x, y); g.scale(k, k); g.strokeStyle = g.fillStyle = col; g.lineWidth = 3; g.lineCap = g.lineJoin = "round"; g.beginPath();
    if (kind === 0) { g.arc(0, 2, 12, Math.PI * 0.85, Math.PI * 2.15); g.moveTo(0, 2); g.lineTo(7, -5); g.stroke() }
    if (kind === 1) { g.moveTo(-5, 9); g.lineTo(-5, -9); g.lineTo(9, -12); g.lineTo(9, 6); g.stroke(); g.beginPath(); g.arc(-9, 9, 4, 0, 7); g.arc(5, 6, 4, 0, 7); g.fill() }
    if (kind === 2) { g.moveTo(0, -13); g.lineTo(10, 11); g.lineTo(0, 5); g.lineTo(-10, 11); g.closePath(); g.stroke() }
    if (kind === 3) { g.lineWidth = 6; g.moveTo(-9, -9); g.quadraticCurveTo(-8, 8, 9, 9); g.stroke(); g.lineWidth = 9; g.beginPath(); g.moveTo(-10, -10); g.lineTo(-7, -5); g.moveTo(5, 7); g.lineTo(10, 10); g.stroke() } g.restore() }
  draw(only) {
    if (!this.ready) return; const g = this.g, W = 460, H = 640, w = this.w, call = this.calls.findIndex(c => c.state), page = call >= 0 ? 3 : this.page, soft = "#9aa7b4", accent = "#3f9be8"; this.said = []; g.textBaseline = "alphabetic"; g.textAlign = "left";
    const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, "#10161d"); bg.addColorStop(0.5, "#05080b"); bg.addColorStop(1, "#0d1218"); g.fillStyle = bg; g.fillRect(0, 0, W, H);
    // clock and outside temperature
    const n = new Date(); this.line(n.getHours() + ":" + String(n.getMinutes()).padStart(2, "0"), 22, 42, 28, "#e8edf2", 200); g.textAlign = "right"; this.line(((this.v.outside < 0 ? "" : "+") + this.v.outside.toFixed(1) + " °C").replace(".", w.none === "Geen route" ? "," : "."), W - 22, 42, 28, "#e8edf2", 200); g.textAlign = "left"; g.fillStyle = "#2c3742"; g.fillRect(0, 60, W, 2);
    for (let k = 0; k < 4; k++) this.sign(k, 95 + k * 90, 92, k === page ? "#fff" : "#56636f", 1.15); g.fillStyle = accent; g.fillRect(65 + page * 90, 116, 60, 3); this.mid([w.drive, w.audio, w.nav, w.phone][page], 156, 26, soft);
    if (page === 0) { this.mid(String(Math.round(this.p.kmh)), 330, 140, "#fff", 1); this.mid("km/h", 378, 30, soft) }
    if (page === 1) { const t = this.text; if (t.some(Boolean) || this.source) { this.sign(1, 230, 222, accent, 2.3); let y = this.wrap(t[0] || this.source, 318, 42, "#fff", 1, 2, 48); y = this.wrap(t[1], y + 6, 32, "#cbd5df", 0, 2, 38); this.wrap([t[2], t[3]].filter(Boolean).join(" · "), y + 6, 26, soft, 0, 1, 32) } else this.mid("—", 340, 42, soft) }
    if (page === 2) {
      if (this.turn && this.turn.what > 1) {
        g.save(); g.translate(this.bar >= 0 ? 205 : 230, 262); g.scale(1.9, 1.9); this.arrow(0, 0, this.turn); g.restore();
        if (this.bar >= 0) { g.fillStyle = "#26323f"; g.fillRect(386, 190, 16, 150); const h = 150 * Math.min(100, this.bar) / 100; g.fillStyle = "#fff"; g.fillRect(386, 340 - h, 16, h) }
        this.mid(Cluster.far(this.dist, this.unit), 412, 50, "#fff", 1); this.wrap(this.road, 456, 30, "#cbd5df", 0, 2, 34);
        g.fillStyle = "#2c3742"; g.fillRect(30, 510, W - 60, 2); this.line(Cluster.far(this.todo, this.tunit), 34, 546, 27, soft, 190); g.textAlign = "right"; this.line((this.when || "").replace(/^in /, w.in + " "), W - 34, 546, 27, soft, 220); g.textAlign = "left";
      } else { this.sign(2, 230, 290, "#56636f", 3.2); this.mid(w.none, 400, 32, soft) } }
    if (page === 3) { const c = this.calls[call]; this.sign(3, 230, 240, c ? "#59c36a" : "#56636f", 3); if (c) { this.wrap(this.names[call] || "—", 350, 40, "#fff", 1, 2, 46); this.mid(w.calls[c.state] || "", 460, 28, "#8fd39a") } else this.mid(w.idle, 350, 32, soft) }
    if (this.open && call < 0) this.doors(g); else if (this.v.fuel < 12 && call < 0) { g.fillStyle = "#e0a52b"; g.fillRect(40, 520, W - 80, 40); this.mid(w.fuel, 549, 24, "#10161d", 1) }
    // gear and distance driven
    g.fillStyle = "#2c3742"; g.fillRect(0, 574, W, 2); const q = Dash.gear(this.p.kmh)[0]; this.line(q ? "D" + q : "P", 22, 616, 34, "#fff", 80, 1); g.textAlign = "right"; this.line(Math.floor(this.v.odometer) + " km", W - 22, 614, 28, "#e8edf2", 260); g.textAlign = "left";
    this.o.setAttribute("aria-label", "Instrument cluster: " + this.said.filter(Boolean).join(", ")); if (!only) this.wake();
  }
  doors(g) { // the car from above with what is open; shown over every page, as a warning
    g.fillStyle = "#05080b"; g.fillRect(0, 124, 460, 448); this.mid(this.w.open, 170, 30, "#fff", 1); g.save(); g.translate(230, 365); g.strokeStyle = "#b9c4ce"; g.fillStyle = "#1b242c"; g.lineWidth = 4; g.beginPath(); g.roundRect(-62, -150, 124, 300, 44); g.fill(); g.stroke(); g.strokeRect(-46, -62, 92, 34); g.strokeRect(-42, 76, 84, 24);
    g.strokeStyle = "#e04a3c"; g.lineWidth = 9; g.lineCap = "round"; for (const [bit, x, y, dx, dy] of [[1, -62, -50, -58, 30], [2, 62, -50, 58, 30], [4, -62, 14, -58, 30], [8, 62, 14, 58, 30], [16, -40, 158, 80, 0], [32, -40, -158, 80, 0]]) if (this.open & bit) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + dx, y + dy); g.stroke() } g.restore() }
  // ---- the dials, 1240 x 560 points
  static at(marks, v) { for (let k = 1; k < marks.length; k++) if (v <= marks[k]) return (k - 1 + (v - marks[k - 1]) / (marks[k] - marks[k - 1])) / (marks.length - 1); return 1 }
  dial(g, x, y, r, marks, small, red, unit) { const A = f => (-222 + f * 264) * Math.PI / 180; g.save(); g.translate(x, y);
    const f = g.createRadialGradient(0, 0, r * 0.2, 0, 0, r * 1.12); f.addColorStop(0, "#15181b"); f.addColorStop(0.86, "#0a0c0e"); f.addColorStop(0.93, "#1d2125"); f.addColorStop(1, "#050607"); g.fillStyle = f; g.beginPath(); g.arc(0, 0, r * 1.12, 0, 7); g.fill(); g.strokeStyle = "#33393f"; g.lineWidth = 2; g.stroke();
    const band = (a, b, c) => { g.strokeStyle = c; g.lineWidth = r * 0.075; g.beginPath(); g.arc(0, 0, r * 0.955, A(a), A(b)); g.stroke() }; band(0, 1, "#eef1f3"); if (red) band(red, 1, "#c4241c");
    const n = marks.length - 1; for (let k = 0; k <= n * 10; k++) { const a = A(k / n / 10), big = k % 10 === 0; g.strokeStyle = "#0a0c0e"; g.lineWidth = big ? 4 : k % 5 ? 1.2 : 2.2; g.beginPath(); g.moveTo(Math.cos(a) * r * 0.91, Math.sin(a) * r * 0.91); g.lineTo(Math.cos(a) * r, Math.sin(a) * r); g.stroke() }
    g.textAlign = "center"; g.textBaseline = "middle"; const put = (t, fr, size, col, k) => { const a = A(fr); g.font = size + "px system-ui, sans-serif"; g.fillStyle = col; g.fillText(t, Math.cos(a) * r * k, Math.sin(a) * r * k) };
    marks.forEach((m, k) => put(m, k / n, r * (n > 8 ? 0.115 : 0.135), "#f4f6f7", 0.745)); (small || []).forEach((m, k) => m && put(m, (k + 0.5) / n, r * 0.072, "#c8ced3", 0.765)); g.font = r * 0.06 + "px system-ui, sans-serif"; g.fillStyle = "#c8ced3"; unit.forEach((t, k) => g.fillText(t, -r * (n > 8 ? 0.42 : 0.6), r * (0.3 + k * 0.075))); g.restore() }
  little(g, x, y, r, names, red, sign) { const A = f => (-215 + f * 250) * Math.PI / 180; g.save(); g.translate(x, y); g.lineWidth = r * 0.14; g.strokeStyle = "#e4e8eb"; g.setLineDash([r * 0.09, r * 0.035]); g.beginPath(); g.arc(0, 0, r, A(0), A(1)); g.stroke(); g.strokeStyle = "#c4241c"; g.beginPath(); g.arc(0, 0, r, A(red[0]), A(red[1])); g.stroke(); g.setLineDash([]);
    g.font = r * 0.26 + "px system-ui, sans-serif"; g.fillStyle = "#d8dde1"; g.textAlign = "center"; g.textBaseline = "middle"; [0, 0.5, 1].forEach((f, k) => g.fillText(names[k], Math.cos(A(f)) * r * (k === 1 ? 0.68 : 0.62) + (k - 1) * -2, Math.sin(A(f)) * r * 0.66 + (k === 1 ? 0 : r * 0.08))); g.font = r * 0.2 + "px system-ui, sans-serif"; g.fillStyle = "#97a1aa"; g.fillText(sign, 0, r * 0.72); g.restore() }
  needle(g, x, y, r, a, k) { g.save(); g.translate(x, y); g.rotate(a); g.shadowColor = "rgba(0,0,0,.7)"; g.shadowBlur = 8 * k; g.shadowOffsetY = 5 * k; const c = g.createLinearGradient(0, -4 * k, 0, 4 * k); c.addColorStop(0, "#66b9ff"); c.addColorStop(0.5, "#2f8be6"); c.addColorStop(1, "#1a62ad"); g.fillStyle = c; g.beginPath(); g.moveTo(0, -5 * k); g.lineTo(r, -1.8 * k); g.lineTo(r, 1.8 * k); g.lineTo(0, 5 * k); g.fill(); g.restore();
    g.save(); g.translate(x, y); g.fillStyle = "#0c0e10"; g.beginPath(); g.arc(0, 0, 22 * k, 0, 7); g.fill(); const h = g.createLinearGradient(0, -22 * k, 0, 22 * k); h.addColorStop(0, "#f3f5f6"); h.addColorStop(0.5, "#7e868d"); h.addColorStop(1, "#d3d8dc"); g.strokeStyle = h; g.lineWidth = 3.5 * k; g.stroke(); g.restore() }
  paint() {
    const c = this.o, d = window.devicePixelRatio || 1, W = Math.round(c.clientWidth * d), H = Math.round(c.clientHeight * d); if (!W || !H) return; if (c.width !== W || c.height !== H) { c.width = W; c.height = H; this.face = null } const s = Math.min(W / 1240, H / 560), X = (W - 1240 * s) / 2, Y = (H - 560 * s) / 2, g = c.getContext("2d"), p = this.p;
    if (!this.face) { const f = this.face = document.createElement("canvas"); f.width = W; f.height = H; const q = f.getContext("2d"); q.fillStyle = "#0b0c0e"; q.fillRect(0, 0, W, H); q.translate(X, Y); q.scale(s, s);
      const b = q.createLinearGradient(0, 0, 0, 560); b.addColorStop(0, "#1b1e21"); b.addColorStop(1, "#0a0b0d"); q.fillStyle = b; q.strokeStyle = "#2b3035"; q.lineWidth = 3; q.beginPath(); q.moveTo(60, 400); q.bezierCurveTo(-30, 190, 120, 40, 330, 26); q.bezierCurveTo(520, 6, 720, 6, 910, 26); q.bezierCurveTo(1120, 40, 1270, 190, 1180, 400); q.bezierCurveTo(1120, 540, 960, 560, 850, 536); q.lineTo(390, 536); q.bezierCurveTo(280, 560, 120, 540, 60, 400); q.fill(); q.stroke();
      q.strokeStyle = "#2f7fd0"; q.lineWidth = 2.5; q.beginPath(); q.moveTo(462, 92); q.quadraticCurveTo(478, 62, 520, 60); q.quadraticCurveTo(620, 52, 720, 60); q.quadraticCurveTo(762, 62, 778, 92); q.stroke();
      this.dial(q, 290, 290, 214, [0, 1, 2, 3, 4, 5, 6, 7, 8], null, 6.4 / 8, ["1/min", "× 1000"]); this.dial(q, 950, 290, 214, [0, 20, 40, 60, 80, 100, 120, 160, 200, 260, 320], [10, 30, 50, 70, 90, 110, 140, 180, 230, 290], 0, ["km/h"]);
      this.little(q, 290, 420, 58, ["50", "90", "130"], [0.9, 1], "°C"); this.little(q, 950, 420, 58, ["0", "½", "1"], [0, 0.12], "Fuel");
      q.fillStyle = "#050607"; q.strokeStyle = "#30363b"; q.lineWidth = 3; q.beginPath(); q.roundRect(508, 100, 224, 306, 8); q.fill(); q.stroke() }
    g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(this.face, 0, 0); g.setTransform(s, 0, 0, s, X, Y); const A = (f, a, b) => (a + f * b) * Math.PI / 180;
    g.globalAlpha = p.lit; g.imageSmoothingQuality = "high"; g.drawImage(this.c, 515, 108, 210, 292); g.globalAlpha = 1;
    if (p.lit < 1) { g.fillStyle = `rgba(4,5,6,${0.45 * (1 - p.lit)})`; g.fillRect(-2000, -2000, 5240, 4560) }
    this.needle(g, 290, 420, 50, A((p.temp - 50) / 80, -215, 250), 0.5); this.needle(g, 950, 420, 50, A(p.fuel, -215, 250), 0.5);
    this.needle(g, 290, 290, 188, A(p.rpm / 8000, -222, 264), 1); this.needle(g, 950, 290, 188, A(Dash.at([0, 20, 40, 60, 80, 100, 120, 160, 200, 260, 320], p.kmh), -222, 264), 1);
    const v = g.createLinearGradient(0, 30, 0, 250); v.addColorStop(0, "rgba(255,255,255,.045)"); v.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = v; g.beginPath(); g.moveTo(70, 250); g.bezierCurveTo(90, 60, 1150, 60, 1170, 250); g.bezierCurveTo(900, 170, 340, 170, 70, 250); g.fill();
  }
}
