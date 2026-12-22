// Drawing kit for short cartoon videos on a 1920x1080 canvas.
//
// Every frame is a pure function of time: the same time always draws the same
// picture. Never use Math.random() or Date in a story; use rnd(seed) instead.
//
// A story page loads this file and then calls Toon.play({ scenes: [...] }).
(() => {
  const W = 1920, H = 1080, GROUND = 800;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  document.body.style.margin = "0";
  document.body.append(canvas);
  const c = canvas.getContext("2d");

  const INK = "#0a0b3d", WHITE = "#fff";
  const COLORS = {
    yellow: "#ffd12f", pink: "#fea8cd", green: "#66c800", teal: "#3de0d0",
    orange: "#ff9b3d", red: "#ff5a5a", blue: "#3c8aff", white: WHITE,
  };
  const FONT = '"Arial Rounded MT Bold", "Nunito", "Helvetica Neue", Arial, sans-serif';
  const { sin, cos, PI, abs, max, min, floor } = Math;

  // --- Timing helpers -----------------------------------------------------

  const clamp = (x, lo = 0, hi = 1) => max(lo, min(hi, x));
  const lerp = (a, b, k) => a + (b - a) * k;
  /** Fast start, soft landing. */
  const ease = (x) => 1 - (1 - clamp(x)) ** 3;
  /** Springs from 0 to about 1.25, then settles at 1. Leave room for that around wide text. */
  const pop = (x) => {
    const k = clamp(x);
    return k === 0 || k === 1 ? k : 1 - 2 ** (-9 * k) * cos(k * 14);
  };
  /** Repeatable "random" number from 0 to 1. */
  const rnd = (seed) => {
    const x = sin(seed * 12.9898 + 4.1) * 43758.5453;
    return x - floor(x);
  };

  // --- Shapes -------------------------------------------------------------

  function paint(fill, width, stroke = INK) {
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (width) { c.lineWidth = width; c.strokeStyle = stroke; c.stroke(); }
  }
  function box(x, y, w, h, r, fill, width = 6, stroke = INK) {
    if (w <= 0 || h <= 0) return;
    c.beginPath();
    c.roundRect(x, y, w, h, min(r, w / 2, h / 2));
    paint(fill, width, stroke);
  }
  function circle(x, y, r, fill, width = 0, stroke = INK) {
    c.beginPath();
    c.arc(x, y, max(0, r), 0, PI * 2);
    paint(fill, width, stroke);
  }
  function line(points, width, color = INK) {
    c.beginPath();
    points.forEach(([x, y]) => c.lineTo(x, y));
    c.lineCap = c.lineJoin = "round";
    paint(null, width, color);
  }
  /** Runs `draw` with the origin moved to (x, y), scaled and rotated. */
  function at(x, y, scale, rotation, draw) {
    if (scale <= 0) return;
    c.save();
    c.translate(x, y);
    c.scale(scale, scale);
    c.rotate(rotation);
    draw();
    c.restore();
  }

  // --- Text ---------------------------------------------------------------

  // Everything written in the current frame, for `render.mjs --check`.
  let written = [];

  const textWidth = (s, size) => {
    c.font = `${size}px ${FONT}`;
    return c.measureText(s).width;
  };
  /**
   * One line of text, centred on y.
   *   color   align: left, center, right   maxWidth: shrinks the text to fit
   *   outline: thickness   outlineColor
   */
  function text(s, x, y, size, o = {}) {
    const natural = textWidth(s, size);
    if (o.maxWidth && natural > o.maxWidth) size *= o.maxWidth / natural;
    const width = textWidth(s, size);
    c.textAlign = o.align || "center";
    c.textBaseline = "middle";
    if (o.outline) {
      c.lineWidth = o.outline;
      c.strokeStyle = o.outlineColor || INK;
      c.lineJoin = "round";
      c.strokeText(s, x, y);
    }
    c.fillStyle = o.color || INK;
    c.fillText(s, x, y);

    const left = { left: x, center: x - width / 2, right: x - width }[c.textAlign];
    const m = c.getTransform();
    const corners = [[left, y - size / 2], [left + width, y - size / 2],
      [left, y + size / 2], [left + width, y + size / 2]]
      .map(([px, py]) => m.transformPoint(new DOMPoint(px, py)));
    written.push({
      text: s,
      left: min(...corners.map((p) => p.x)), right: max(...corners.map((p) => p.x)),
      top: min(...corners.map((p) => p.y)), bottom: max(...corners.map((p) => p.y)),
    });
  }
  /**
   * Speech bubble centred on (x, y). Use \n for more lines.
   *   show: 0 to 1 as it pops in   size: of the text   color: of the bubble
   *   tail: how far sideways the tail points   think: true for a thought bubble
   */
  function bubble(s, x, y, o = {}) {
    const lines = s.split("\n"), size = o.size || 44, fill = o.color || WHITE;
    const w = max(...lines.map((l) => textWidth(l, size))) + 56;
    const h = lines.length * size * 1.2 + 38, tail = o.tail || 0;
    at(x, y, pop(o.show ?? 1), 0, () => {
      if (o.think) {
        circle(tail * 0.5, h / 2 + 16, 14, fill, 5);
        circle(tail, h / 2 + 42, 8, fill, 4);
      } else {
        c.beginPath();
        c.moveTo(-22, h / 2 - 6);
        c.lineTo(tail, h / 2 + 40);
        c.lineTo(16, h / 2 - 6);
        paint(fill, 6);
      }
      box(-w / 2, -h / 2, w, h, o.think ? h / 2 : 24, fill);
      if (!o.think) { c.fillStyle = fill; c.fillRect(-18, h / 2 - 9, 30, 12); }
      lines.forEach((l, i) =>
        text(l, 0, (i - (lines.length - 1) / 2) * size * 1.2 + 2, size));
    });
  }
  /** A sign `w` wide, centred on (x, y). Options: color, textColor, size. */
  function sign(s, x, y, w, o = {}) {
    box(x - w / 2, y - 50, w, 100, 16, o.color || COLORS.blue, 8);
    text(s, x, y + 3, o.size || 60, { color: o.textColor || WHITE, maxWidth: w - 40 });
  }
  function caption(s, age, left, color) {
    const w = min(textWidth(s, 54) + 90, W - 80);
    const show = min(pop(age / 0.45), clamp(left / 0.15));
    at(W / 2, 1010, show, 0, () => {
      box(-w / 2 + 8, -36, w, 96, 26, INK, 0);
      box(-w / 2, -46, w, 96, 26, color || WHITE, 7);
      text(s, 0, 4, 54, { maxWidth: w - 70 });
    });
  }

  // --- Characters ---------------------------------------------------------

  const HATS = {
    santa(s, lw, t) {
      c.beginPath();
      c.moveTo(-0.46 * s, -1.13 * s);
      c.quadraticCurveTo(-0.2 * s, -1.72 * s, 0.36 * s, -1.6 * s);
      c.quadraticCurveTo(0.3 * s, -1.4 * s, 0.46 * s, -1.13 * s);
      c.closePath();
      paint("#e23a3a", lw);
      box(-0.55 * s, -1.22 * s, 1.1 * s, 0.17 * s, 0.08 * s, WHITE, lw);
      circle((0.4 + sin(t * 6) * 0.03) * s, -1.57 * s, 0.105 * s, WHITE, lw);
    },
    chef(s, lw) {
      for (const [dx, r] of [[-0.27, 0.23], [0.27, 0.23], [0, 0.28]]) {
        circle(dx * s, -1.52 * s, r * s, WHITE, lw);
      }
      box(-0.38 * s, -1.42 * s, 0.76 * s, 0.32 * s, 0.05 * s, WHITE, lw);
      c.fillStyle = WHITE;
      c.fillRect(-0.34 * s, -1.5 * s, 0.68 * s, 0.14 * s);
    },
    top(s) {
      box(-0.36 * s, -1.62 * s, 0.72 * s, 0.46 * s, 0.05 * s, INK, 0);
      box(-0.58 * s, -1.22 * s, 1.16 * s, 0.1 * s, 0.05 * s, INK, 0);
    },
    hard(s, lw) {
      c.beginPath();
      c.arc(0, -1.14 * s, 0.44 * s, PI, 0);
      c.closePath();
      paint(COLORS.yellow, lw);
      box(-0.58 * s, -1.2 * s, 1.16 * s, 0.1 * s, 0.05 * s, COLORS.yellow, lw);
    },
  };

  function mouth(mood, s) {
    const y = -0.45 * s;
    c.beginPath();
    if (mood === "sad") c.arc(0, y + 0.12 * s, 0.13 * s, PI * 1.15, PI * 1.85);
    else if (mood === "angry") c.arc(0, y + 0.13 * s, 0.14 * s, PI * 1.2, PI * 1.8);
    else if (mood === "sleep") c.arc(0, y, 0.05 * s, 0, PI * 2);
    else if (mood === "wow") c.ellipse(0, y + 0.03 * s, 0.09 * s, 0.12 * s, 0, 0, PI * 2);
    else if (mood === "yay") { c.arc(0, y - 0.04 * s, 0.17 * s, 0, PI); c.closePath(); }
    else c.arc(0, y - 0.08 * s, 0.16 * s, 0.15 * PI, 0.85 * PI);
    paint(mood === "wow" || mood === "yay" ? INK : null, max(2.5, s * 0.045));
  }

  /**
   * A square character. (x, y) is between the feet and `s` is the body size.
   *   color: of the body
   *   mood: happy, yay, wow, sad, angry, cool, sleep
   *   arms: down, up, wave, point, none        hat: santa, chef, top, hard
   *   hop: height off the ground   walk: pass the time while moving
   *   look: -1 left to 1 right   sweat: true for flying drops
   *   rotate: in radians   squash: overrides the idle wobble, 0.2 is very squashed
   *   seed: gives each character its own blink and wobble
   */
  function guy(x, y, s, o = {}) {
    const t = now, seed = o.seed || 0, hop = o.hop || 0, mood = o.mood || "happy";
    const lw = max(2.5, s * 0.045), squash = o.squash ?? sin(t * 4 * PI + seed) * 0.025;

    c.save();
    c.globalAlpha *= 0.25;
    c.beginPath();
    c.ellipse(x, y + 4, s * 0.5 * (1 - clamp(hop / 600) * 0.6), s * 0.09, 0, 0, PI * 2);
    paint(INK, 0);
    c.restore();

    c.save();
    c.translate(x, y - hop);
    c.rotate(o.rotate || 0);
    c.scale(1 + squash, 1 - squash);

    const step = o.walk ? sin(o.walk * 14) * 0.16 : 0;
    line([[-0.2 * s, -0.2 * s], [(-0.2 + step) * s, 0]], lw * 1.5);
    line([[0.2 * s, -0.2 * s], [(0.2 - step) * s, 0]], lw * 1.5);

    const arm = (side, dx, dy) =>
      line([[side * 0.48 * s, -0.6 * s], [side * (0.48 + dx) * s, (-0.6 + dy) * s]], lw * 1.4);
    const flap = sin(t * 18 + seed) * 0.06;
    if (o.arms === "up") { arm(-1, 0.18 + flap, -0.42); arm(1, 0.18 - flap, -0.42); }
    else if (o.arms === "wave") { arm(-1, 0.12, 0.25); arm(1, 0.24 + sin(t * 12) * 0.08, -0.36); }
    else if (o.arms === "point") { arm(-1, 0.12, 0.25); arm(1, 0.42, -0.05); }
    else if (o.arms !== "none") { arm(-1, 0.12, 0.25); arm(1, 0.12, 0.25); }

    box(-s / 2, -1.17 * s, s, s, s * 0.16, o.color || COLORS.yellow, lw);

    if (mood === "cool") {
      for (const dx of [-0.4, 0.06]) box(dx * s, -0.87 * s, 0.34 * s, 0.2 * s, 0.06 * s, INK, 0);
      line([[-0.45 * s, -0.81 * s], [0.45 * s, -0.81 * s]], lw * 1.3);
    } else {
      const blink = mood === "sleep" || (t + rnd(seed + 3) * 3) % 3.1 < 0.12;
      for (const d of [-1, 1]) {
        const ex = d * 0.19 * s, ey = -0.75 * s;
        if (blink) line([[ex - 0.08 * s, ey], [ex + 0.08 * s, ey]], lw);
        else {
          const r = (mood === "wow" ? 0.155 : 0.125) * s;
          circle(ex, ey, r, WHITE, lw * 0.7);
          circle(ex + (o.look || 0) * 0.05 * s, ey, r * 0.5, INK);
        }
        if (mood === "angry") line([[ex - d * 0.1 * s, ey - 0.1 * s], [ex + d * 0.12 * s, ey - 0.2 * s]], lw * 1.2);
        if (mood === "sad") line([[ex - d * 0.08 * s, ey - 0.22 * s], [ex + d * 0.12 * s, ey - 0.15 * s]], lw);
      }
    }
    mouth(mood, s);
    if (o.hat) HATS[o.hat](s, lw, t);
    if (o.sweat) {
      for (let i = 0; i < 3; i++) {
        const q = (t * 1.6 + i / 3) % 1;
        c.globalAlpha = 1 - q;
        circle((i - 1) * (0.55 + q * 0.3) * s, (-1.25 - sin(q * PI) * 0.25) * s, 0.055 * s, COLORS.blue, lw * 0.5);
      }
    }
    c.restore();
  }

  /** A packed grid of tiny characters, for showing big numbers. `jump` is hop height, 0 to 1. */
  function crowd(x, y, cols, rows, size, o = {}) {
    const palette = Object.values(COLORS);
    for (let r = 0; r < rows; r++) {
      for (let i = 0; i < cols; i++) {
        const id = r * 97 + i;
        const hop = abs(sin(now * (o.jump ? 9 : 4) + rnd(id) * 6)) * size * (o.jump || 0.12);
        const px = x + (i + (r % 2) * 0.5) * size * 1.12, py = y + r * size * 0.72 - hop;
        box(px, py, size, size, 2, palette[floor(rnd(id + 7) * palette.length)], 2);
        c.fillStyle = INK;
        c.fillRect(px + size * 0.22, py + size * 0.3, size * 0.15, size * 0.22);
        c.fillRect(px + size * 0.63, py + size * 0.3, size * 0.15, size * 0.22);
      }
    }
  }

  // --- Sets and props -----------------------------------------------------

  /** Background and floor. Options: top and bottom sky colors, floor, stars. The floor starts at y = 800; feet look best at 880 to 920. */
  function stage(o = {}) {
    const g = c.createLinearGradient(0, 0, 0, GROUND);
    g.addColorStop(0, o.top || "#000088");
    g.addColorStop(1, o.bottom || "#2a4dff");
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    if (o.stars) {
      for (let i = 0; i < 70; i++) {
        const z = 3 + rnd(i) * 6;
        c.globalAlpha = 0.35 + 0.5 * abs(sin(now * 1.5 + i));
        c.fillStyle = WHITE;
        c.fillRect(rnd(i + 50) * W, rnd(i + 90) * 480, z, z);
      }
      c.globalAlpha = 1;
    }
    c.fillStyle = o.floor || "#c9d6ff";
    c.fillRect(0, GROUND, W, H - GROUND);
    line([[0, GROUND], [W, GROUND]], 8);
  }
  /** Spinning rays, for title cards and big moments. */
  function burst(a, b) {
    for (let i = 0; i < 24; i++) {
      const q = (i * PI) / 12 + now * 0.25;
      c.beginPath();
      c.moveTo(W / 2, H / 2);
      c.lineTo(W / 2 + cos(q) * 1500, H / 2 + sin(q) * 1500);
      c.lineTo(W / 2 + cos(q + PI / 12) * 1500, H / 2 + sin(q + PI / 12) * 1500);
      paint(i % 2 ? a : b, 0);
    }
  }
  function snow() {
    for (let i = 0; i < 190; i++) {
      const z = 2 + rnd(i) * 6;
      const x = (rnd(i + 300) * 2100 + sin(now * 1.2 + i) * 34 + 2000) % 2000;
      const y = (rnd(i + 700) * 1100 + now * (60 + z * 22)) % 1110;
      c.globalAlpha = 0.55 + 0.4 * rnd(i + 5);
      circle(x - 40, y - 15, z, WHITE);
    }
    c.globalAlpha = 1;
  }
  function clock(x, y, r, turns, color = WHITE) {
    circle(x, y, r, color, 9);
    for (let i = 0; i < 12; i++) {
      const q = (i * PI) / 6;
      line([[x + sin(q) * r * 0.78, y - cos(q) * r * 0.78], [x + sin(q) * r * 0.88, y - cos(q) * r * 0.88]], 5);
    }
    const hand = (q, length, width, tint) =>
      line([[x, y], [x + sin(q) * r * length, y - cos(q) * r * length]], width, tint);
    hand(turns * 2 * PI, 0.65, 9, COLORS.red);
    hand((turns * 2 * PI) / 12, 0.45, 11, INK);
  }
  /**
   * Before/after bars drawn to the same scale. `before` and `after` are
   * numbers and `unit` is shown after them ("" for none). `age` is seconds since it appeared.
   */
  function bars(title, before, after, unit, age) {
    box(180, 50, 1560, 372, 26, INK, 10, COLORS.yellow);
    text(title, W / 2, 112, 56, { color: COLORS.yellow, maxWidth: 1460 });
    const full = 760, top = max(before, after);
    [["Before", before, COLORS.red, 0.3], ["After", after, COLORS.green, 1.3]].forEach(([name, value, color, start], i) => {
      const y = 220 + i * 118, k = ease((age - start) / 0.5), w = max(8, (full * value) / top) * k;
      text(name, 250, y, 54, { color: WHITE, align: "left" });
      box(500, y - 33, w, 66, 10, color, 0);
      if (k > 0.9) text(`${value.toLocaleString("en-US")} ${unit}`.trim(), 530 + w, y, 58, { color: i ? color : WHITE, align: "left", maxWidth: 1180 - w });
    });
  }

  // --- Playback -----------------------------------------------------------

  let now = 0;

  /**
   * Starts a story.
   *   scenes: [{ length, draw(sceneTime), captions, sounds, music }]
   *     captions: [text, from, to, color?]   seconds from the start of the scene
   *     sounds:   [when, name]               names are in scripts/sound.mjs
   *     music:    happy, tense, win or none
   *   snow: true to let it snow over every scene
   */
  function play(story) {
    let start = 0;
    const scenes = story.scenes.map((scene) => {
      const placed = { captions: [], sounds: [], music: "happy", ...scene, start };
      start += scene.length;
      return placed;
    });
    const duration = start;

    window.cartoon = {
      duration,
      score: scenes.map(({ start, length, music, sounds }) => ({ start, length, music, sounds })),
      captions: scenes.flatMap((s) => s.captions.map(([text, from, to]) => ({
        text, from: s.start + from, to: s.start + min(to, s.length),
      }))),
      written: () => written,
      render(t) {
        now = t;
        written = [];
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.globalAlpha = 1;
        c.clearRect(0, 0, W, H);
        const scene = scenes.findLast((s) => t >= s.start) || scenes[0];
        const local = t - scene.start;
        c.save();
        scene.draw(local);
        c.restore();
        if (story.snow) snow();
        for (const [s, from, to, color] of scene.captions) {
          if (local >= from && local < to) caption(s, local - from, to - local, color);
        }
        // Circle wipe between scenes, but not at the very start or end.
        const opening = scene.start === 0 ? 1 : clamp(local / 0.28);
        const closing = scene.start + scene.length === duration ? 1 : clamp((scene.length - local) / 0.28);
        const k = min(opening, closing);
        if (k < 1) {
          c.beginPath();
          c.rect(0, 0, W, H);
          c.arc(W / 2, H / 2, 1120 * k * k, 0, PI * 2, true);
          paint(INK, 0);
        }
      },
    };

    if (new URLSearchParams(location.search).has("render")) return;
    // Opened by hand: play on a loop, scaled to the window.
    canvas.style.width = "100%";
    const began = performance.now();
    const tick = () => {
      window.cartoon.render(((performance.now() - began) / 1000) % duration);
      requestAnimationFrame(tick);
    };
    tick();
  }

  window.Toon = {
    c, W, H, GROUND, INK, COLORS,
    clamp, lerp, ease, pop, rnd,
    paint, box, circle, line, at,
    text, textWidth, bubble, sign,
    guy, crowd, stage, burst, snow, clock, bars,
    play,
  };
})();
