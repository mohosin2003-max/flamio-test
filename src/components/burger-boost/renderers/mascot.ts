/**
 * FLAMIO superhero cat sprinting with a burger (procedural Canvas 2D, visual only, browser only).
 * Animation is driven by the caller's existing `now` timestamp and by
 * already-resolved game state (lane, layers, spoiledHits). It never decides
 * lanes, outcomes, score or timing.
 *
 * Everything is drawn in a fixed "unit space" (ctx.scale), so gradients are
 * created once per canvas context and reused every frame.
 */
import type { Ingredient, Lane } from "@/lib/burger-boost-rules";
import { victoryPose } from "@/lib/burger-boost-victory";

type Ctx = CanvasRenderingContext2D;

/* palette */
const FUR = "#f7902f", FUR_DARK = "#cf5f10", FUR_LIGHT = "#ffb766", CREAM = "#fff1d8", PINK = "#ffb3a7";
const SUIT = "#23201e", SUIT_DARK = "#121010", SUIT_LIGHT = "#4a423d";

/** Approved visual spec (Step 48): charcoal suit, branding on jersey AND cape. */
export const MASCOT_PALETTE = { suit: SUIT, suitDark: SUIT_DARK, suitLight: SUIT_LIGHT } as const;
export const MASCOT_BRANDING = { jersey: "FLAMIO", cape: "FLAMIO" } as const;
/**
 * Three-quarter carry: upper torso turned slightly so the burger is held out in
 * front of the chest on the player's right, clear of the lower-back seam.
 */
export const BURGER_GRIP = { bx: 1, by: -55, halfSpan: 17 } as const;
/** Periodic backward glance: every 4.5 s, lasting 700 ms. */
export const GLANCE_PERIOD_MS = 4500;
export const GLANCE_MS = 700;

/** Symmetric paw positions around the burger centre for a given stride (-1..1). */
export function gripPoints(stride: number): { left: { x: number; y: number }; right: { x: number; y: number } } {
  const { bx, by, halfSpan } = BURGER_GRIP;
  const dy = stride * 0.8;
  return { left: { x: bx - halfSpan, y: by - 6 - dy }, right: { x: bx + halfSpan, y: by - 6 + dy } };
}

/** 0..1 head-turn amount; smooth in/out, zero outside the glance window. */
export function glanceAmount(now: number): number {
  if (!Number.isFinite(now) || now < 0) return 0;
  const t = now % GLANCE_PERIOD_MS;
  const start = GLANCE_PERIOD_MS - GLANCE_MS;
  if (t < start) return 0;
  return Math.sin(((t - start) / GLANCE_MS) * Math.PI);
}
const ACCENT = "#ff7a1a", GOLD = "#f4c14a", MASK = "#10b981", MASK_DARK = "#047857";
const CAPE = "#ff6a13", CAPE_DARK = "#c2410c";

export const RUN_CYCLE_MS = 320;
export const SWITCH_MS = 180;
export const COLLECT_MS = 200;
export const FLINCH_MS = 350;
const MAX_BANK = (8 * Math.PI) / 180;

/** Presentation-only animation memory; mutated in place (no per-frame allocation). */
export type MascotAnim = {
  lane: Lane; fromX: number; toX: number; switchAt: number;
  prevLayers: number; prevSpoiled: number; collectAt: number; flinchAt: number;
};
export function createMascotAnim(): MascotAnim {
  return { lane: 0, fromX: NaN, toX: NaN, switchAt: -1e9, prevLayers: 0, prevSpoiled: 0, collectAt: -1e9, flinchAt: -1e9 };
}
export function resetMascotAnim(a: MascotAnim) { Object.assign(a, createMascotAnim()); }

const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/**
 * Observe resolved state; returns the interpolated x for drawing.
 * Reactions trigger only from changes in verified local state.
 */
export function updateMascot(a: MascotAnim, lane: Lane, laneX: number, layers: number, spoiledHits: number, now: number): number {
  if (Number.isNaN(a.toX)) { a.toX = a.fromX = laneX; a.lane = lane; }
  if (lane !== a.lane) {
    const t = ease((now - a.switchAt) / SWITCH_MS);
    a.fromX = a.fromX + (a.toX - a.fromX) * t; a.toX = laneX; a.switchAt = now; a.lane = lane;
  } else a.toX = laneX;
  if (spoiledHits > a.prevSpoiled) a.flinchAt = now;
  else if (layers > a.prevLayers) a.collectAt = now;
  a.prevLayers = layers; a.prevSpoiled = spoiledHits;
  return a.fromX + (a.toX - a.fromX) * ease((now - a.switchAt) / SWITCH_MS);
}

/* --------------------------- cached gradients ------------------------------ */

type Grads = {
  suit: CanvasGradient; suitRim: CanvasGradient; head: CanvasGradient; leg: CanvasGradient;
  cape: CanvasGradient; letters: CanvasGradient; mask: CanvasGradient;
  bunTop: CanvasGradient; bunGloss: CanvasGradient; bunBottom: CanvasGradient; patty: CanvasGradient;
  cheese: CanvasGradient; tomato: CanvasGradient; plate: CanvasGradient;
  vSuit: CanvasGradient; vHead: CanvasGradient;
};
const gradCache = new WeakMap<Ctx, Grads>();

function lin(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, stops: ReadonlyArray<readonly [number, string]>) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (const [o, c] of stops) g.addColorStop(o, c);
  return g;
}
function rad(ctx: Ctx, x0: number, y0: number, r0: number, x1: number, y1: number, r1: number, stops: ReadonlyArray<readonly [number, string]>) {
  const g = ctx.createRadialGradient(x0, y0, r0, x1, y1, r1);
  for (const [o, c] of stops) g.addColorStop(o, c);
  return g;
}

function grads(ctx: Ctx): Grads {
  let g = gradCache.get(ctx);
  if (g) return g;
  g = {
    // running cat (unit space: feet at y=0, head ≈ y=-100)
    suit: lin(ctx, -26, 0, 26, 0, [[0, SUIT_DARK], [0.45, SUIT], [0.75, SUIT_LIGHT], [1, SUIT_DARK]]),
    suitRim: lin(ctx, 0, -80, 0, -30, [[0, "rgba(255,190,120,0.35)"], [0.3, "rgba(255,190,120,0)"]]),
    head: rad(ctx, 6, -104, 2, 0, -96, 24, [[0, FUR_LIGHT], [0.6, FUR], [1, FUR_DARK]]),
    leg: lin(ctx, -8, 0, 8, 0, [[0, SUIT_DARK], [0.5, SUIT], [1, SUIT_DARK]]),
    cape: lin(ctx, 0, -78, 0, -20, [[0, CAPE], [1, CAPE_DARK]]),
    letters: lin(ctx, 0, -70, 0, -55, [[0, "#fff6c2"], [0.45, GOLD], [1, ACCENT]]),
    mask: lin(ctx, 0, -100, 0, -92, [[0, "#34d399"], [1, MASK_DARK]]),
    // burger (unit space: width 100, bottom at y=0)
    bunTop: rad(ctx, -14, -30, 4, 0, -12, 56, [[0, "#ffd08a"], [0.45, "#e59a3c"], [0.85, "#b8661f"], [1, "#8a4513"]]),
    bunGloss: lin(ctx, 0, -40, 0, -16, [[0, "rgba(255,255,255,0.55)"], [1, "rgba(255,255,255,0)"]]),
    bunBottom: lin(ctx, 0, -12, 0, 0, [[0, "#f0b25e"], [0.6, "#c97b2c"], [1, "#8a4a16"]]),
    patty: lin(ctx, 0, -10, 0, 0, [[0, "#7a3b1a"], [0.5, "#5a2a12"], [1, "#3a1a0a"]]),
    cheese: lin(ctx, 0, -4, 0, 6, [[0, "#ffe27a"], [0.5, "#f7b928"], [1, "#e09412"]]),
    tomato: lin(ctx, 0, -5, 0, 0, [[0, "#ff6b55"], [1, "#b8231a"]]),
    plate: rad(ctx, -20, -4, 2, 0, 0, 70, [[0, "#fff6d0"], [0.5, GOLD], [1, "#a8781c"]]),
    // victory (front view)
    vSuit: rad(ctx, -8, -50, 4, 0, -36, 40, [[0, SUIT_LIGHT], [0.6, SUIT], [1, SUIT_DARK]]),
    vHead: rad(ctx, -8, -96, 4, 0, -88, 30, [[0, FUR_LIGHT], [0.6, FUR], [1, FUR_DARK]]),
  };
  gradCache.set(ctx, g);
  return g;
}

/* ------------------------------- burger ----------------------------------- */

const GREEN = ["#2f9e44", "#69db7c", "#b2f2bb"] as const;

/** One ingredient layer in burger unit space; returns its height. Top of layer at y. */
function layer(ctx: Ctx, G: Grads, kind: Ingredient, y: number, i: number): number {
  const wob = (i % 2 ? 1 : -1) * 1.5;
  switch (kind) {
    case "cheese": {
      ctx.fillStyle = G.cheese;
      ctx.save(); ctx.translate(0, y);
      ctx.beginPath(); ctx.moveTo(-47, 0); ctx.lineTo(47, 0); ctx.lineTo(47, 3);
      // melted drips
      ctx.quadraticCurveTo(40, 3, 38, 10); ctx.quadraticCurveTo(35, 14, 32, 4);
      ctx.lineTo(8, 4); ctx.quadraticCurveTo(4, 4, 3, 12); ctx.quadraticCurveTo(0, 16, -3, 5);
      ctx.lineTo(-26, 5); ctx.quadraticCurveTo(-30, 5, -31, 11); ctx.quadraticCurveTo(-34, 14, -37, 4);
      ctx.lineTo(-47, 3); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.55)"; ctx.fillRect(-30, 0.6, 22, 1.2);
      ctx.restore();
      return 4;
    }
    case "lettuce": {
      ctx.save(); ctx.translate(wob, y);
      for (let k = 0; k < 3; k++) {
        ctx.fillStyle = GREEN[k]!;
        const w = 52 - k * 4, dy = k * 1.2;
        ctx.beginPath(); ctx.moveTo(-w, dy + 3);
        for (let j = 0; j <= 10; j++) { const x = -w + (2 * w * j) / 10; ctx.quadraticCurveTo(x - w / 10, dy + (j % 2 ? 7 : -1), x, dy + 3); }
        ctx.lineTo(w - 4, dy + 6); ctx.lineTo(-w + 4, dy + 6); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
      return 6;
    }
    case "tomato": {
      ctx.save(); ctx.translate(0, y);
      for (const cx of [-22, 22]) {
        ctx.fillStyle = G.tomato; ctx.beginPath(); ctx.ellipse(cx, 2.5, 25, 3.5, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#ffd36a";
        for (const sx of [-12, -4, 4, 12]) { ctx.beginPath(); ctx.ellipse(cx + sx, 2, 1.6, 0.9, 0, 0, Math.PI * 2); ctx.fill(); }
        ctx.fillStyle = "rgba(255,255,255,0.45)"; ctx.beginPath(); ctx.ellipse(cx - 10, 0.8, 7, 0.8, 0, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
      return 5;
    }
    case "cucumber": {
      ctx.save(); ctx.translate(0, y);
      for (const cx of [-30, -10, 10, 30]) {
        ctx.fillStyle = "#1f6f3a"; ctx.beginPath(); ctx.ellipse(cx, 2, 11, 2.6, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#b9e4a0"; ctx.beginPath(); ctx.ellipse(cx, 1.6, 9, 1.8, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#e9f7dc"; ctx.beginPath(); ctx.ellipse(cx, 1.6, 3, 0.8, 0, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
      return 4;
    }
    case "sausage": {
      ctx.save(); ctx.translate(0, y);
      ctx.fillStyle = G.patty; ctx.beginPath(); ctx.roundRect(-46, 0, 92, 8, 4); ctx.fill();
      ctx.strokeStyle = "#2a1006"; ctx.lineWidth = 1.4;
      for (const gx of [-30, -14, 2, 18, 34]) { ctx.beginPath(); ctx.moveTo(gx - 4, 1.5); ctx.lineTo(gx + 4, 6.5); ctx.stroke(); }
      ctx.fillStyle = "rgba(255,190,140,0.35)"; ctx.fillRect(-38, 1, 60, 1);
      ctx.restore();
      return 8;
    }
    case "sauce": {
      ctx.save(); ctx.translate(0, y);
      ctx.fillStyle = "#c81e1e";
      ctx.beginPath(); ctx.moveTo(-46, 0); ctx.lineTo(46, 0); ctx.lineTo(46, 2);
      ctx.quadraticCurveTo(22, 2, 20, 7); ctx.quadraticCurveTo(18, 9, 16, 3);
      ctx.lineTo(-14, 3); ctx.quadraticCurveTo(-16, 8, -19, 3); ctx.lineTo(-46, 2); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.6)"; ctx.beginPath(); ctx.ellipse(-20, 1, 10, 0.7, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      return 3;
    }
    case "mayo": {
      ctx.save(); ctx.translate(0, y);
      ctx.strokeStyle = "#fffaf0"; ctx.lineWidth = 3; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(-44, 2);
      for (let j = 1; j <= 8; j++) ctx.quadraticCurveTo(-44 + j * 11 - 5.5, j % 2 ? -1 : 5, -44 + j * 11, 2);
      ctx.stroke();
      ctx.strokeStyle = "rgba(220,205,170,0.8)"; ctx.lineWidth = 0.8; ctx.stroke();
      ctx.lineCap = "butt";
      ctx.restore();
      return 3;
    }
    case "carrot": {
      ctx.save(); ctx.translate(0, y);
      for (const cx of [-32, -11, 11, 32]) {
        ctx.fillStyle = "#e8590c"; ctx.beginPath(); ctx.ellipse(cx, 2, 10, 2.4, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#ffa94d"; ctx.beginPath(); ctx.ellipse(cx, 1.6, 6, 1.4, 0, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
      return 4;
    }
    case "onion": {
      ctx.save(); ctx.translate(0, y);
      ctx.lineWidth = 2.2;
      for (const cx of [-30, -10, 10, 30]) {
        ctx.strokeStyle = "#8e3a7c"; ctx.beginPath(); ctx.ellipse(cx, 2, 10, 2.6, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = "#f2dcec"; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.ellipse(cx, 2, 6.5, 1.6, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.lineWidth = 2.2;
      }
      ctx.restore();
      return 4;
    }
    case "capsicum": {
      ctx.save(); ctx.translate(wob, y);
      for (const cx of [-28, 0, 28]) {
        ctx.fillStyle = "#1f7a32"; ctx.beginPath(); ctx.ellipse(cx, 2, 13, 3, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#b9e4a0"; ctx.beginPath(); ctx.ellipse(cx, 1.8, 10, 2, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#1f7a32"; ctx.fillRect(cx - 0.6, 0.2, 1.2, 3.4);
      }
      ctx.restore();
      return 4;
    }
    default: return 0;
  }
}

/**
 * Juicy burger centred at (x, bottomY) with `w` px width. Always has a grilled
 * patty; collected `layers` stack above it in order (verified game state only).
 */
function burger(ctx: Ctx, x: number, bottomY: number, w: number, layers: readonly Ingredient[], plate: boolean) {
  const G = grads(ctx);
  ctx.save();
  ctx.translate(x, bottomY); ctx.scale(w / 100, w / 100);
  if (plate) {
    ctx.fillStyle = "rgba(0,0,0,0.25)"; ctx.beginPath(); ctx.ellipse(0, 4, 64, 9, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = G.plate; ctx.beginPath(); ctx.ellipse(0, 0, 62, 8, 0, 0, Math.PI * 2); ctx.fill();
  }
  // bottom bun
  ctx.fillStyle = G.bunBottom; ctx.beginPath(); ctx.roundRect(-46, -12, 92, 12, [3, 3, 10, 10]); ctx.fill();
  ctx.fillStyle = "rgba(255,230,180,0.35)"; ctx.fillRect(-42, -11, 84, 1.5);
  let y = -12;
  // grilled beef patty (always present)
  y -= 10;
  ctx.fillStyle = G.patty; ctx.beginPath();
  ctx.moveTo(-48, y + 3); ctx.quadraticCurveTo(-50, y + 10, -44, y + 10.5); ctx.lineTo(44, y + 10.5);
  ctx.quadraticCurveTo(50, y + 10, 48, y + 3); ctx.quadraticCurveTo(46, y - 0.5, 38, y); ctx.lineTo(-38, y);
  ctx.quadraticCurveTo(-46, y - 0.5, -48, y + 3); ctx.fill();
  ctx.strokeStyle = "#241005"; ctx.lineWidth = 1.6;
  for (const gx of [-32, -16, 0, 16, 32]) { ctx.beginPath(); ctx.moveTo(gx - 5, y + 2); ctx.lineTo(gx + 5, y + 8); ctx.stroke(); }
  ctx.fillStyle = "rgba(170,90,50,0.6)";
  for (const [dx, dy] of [[-22, 4], [10, 6], [28, 3], [-4, 7]] as const) { ctx.beginPath(); ctx.arc(dx, y + dy, 1, 0, Math.PI * 2); ctx.fill(); }
  // collected layers (latest on top)
  for (let i = 0; i < layers.length; i++) {
    const h = layer(ctx, G, layers[i]!, y - 4, i);
    y -= Math.max(3, h * 0.8);
  }
  // top bun
  ctx.fillStyle = G.bunTop; ctx.beginPath();
  ctx.moveTo(-48, y); ctx.bezierCurveTo(-48, y - 34, 48, y - 34, 48, y);
  ctx.quadraticCurveTo(0, y + 4, -48, y); ctx.fill();
  ctx.save(); ctx.translate(0, y + 12);
  ctx.fillStyle = G.bunGloss; ctx.beginPath(); ctx.ellipse(-12, -32, 22, 6, -0.15, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  // sesame seeds with shadow
  for (const [dx, dy, r] of [[-26, 10, 0.5], [-12, 18, -0.4], [4, 21, 0.3], [20, 16, -0.6], [32, 8, 0.4], [-34, 4, -0.3], [-2, 11, 0.7], [14, 6, -0.2], [-18, 6, 0.2]] as const) {
    ctx.fillStyle = "rgba(110,55,15,0.45)"; ctx.beginPath(); ctx.ellipse(dx + 0.6, y - dy + 0.8, 2.6, 1.3, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#fff4d6"; ctx.beginPath(); ctx.ellipse(dx, y - dy, 2.6, 1.3, r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

/* -------------------------- FLAMIO superhero cat --------------------------- */

/** Rounded limb stroke with a dark suit edge and orange highlight. */
function limb(ctx: Ctx, points: readonly [number, number][], width: number, highlight = true) {
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = SUIT_DARK;
  ctx.lineWidth = width + 3;
  ctx.beginPath();
  ctx.moveTo(points[0]![0], points[0]![1]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i]![0], points[i]![1]);
  ctx.stroke();
  ctx.strokeStyle = highlight ? SUIT_LIGHT : SUIT;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.lineCap = "butt";
}

/** Distinctive orange cat head with ears, cream muzzle and a green hero mask. */
function catHead(ctx: Ctx, y: number, turn = 0, sad = false) {
  ctx.save();
  ctx.translate(turn * 3, y);
  // ears sit behind the head
  ctx.fillStyle = FUR_DARK;
  ctx.beginPath();
  ctx.moveTo(-17, -12); ctx.lineTo(-20, -36); ctx.quadraticCurveTo(-7, -31, -4, -17);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(5, -17); ctx.quadraticCurveTo(9, -32, 22, -36); ctx.lineTo(19, -10);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = PINK;
  ctx.beginPath(); ctx.moveTo(-15, -17); ctx.lineTo(-17, -30); ctx.lineTo(-8, -19); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(10, -19); ctx.lineTo(19, -30); ctx.lineTo(17, -15); ctx.closePath(); ctx.fill();

  // head and cheek silhouette
  ctx.fillStyle = grads(ctx).head;
  ctx.beginPath(); ctx.ellipse(0, 0, 22, 23, 0, 0, Math.PI * 2); ctx.fill();
  // green superhero eye mask, slightly three-quarter so one eye reads clearly
  ctx.fillStyle = MASK;
  ctx.beginPath();
  ctx.moveTo(-19, -5); ctx.quadraticCurveTo(-5, -13, 3, -7);
  ctx.quadraticCurveTo(13, -14, 20, -5); ctx.lineTo(17, 3);
  ctx.quadraticCurveTo(7, -1, 2, 4); ctx.quadraticCurveTo(-8, -1, -17, 4);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#fff7ed";
  ctx.beginPath(); ctx.ellipse(-8, -2, 3.3, 4.1, -0.1, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(9, -2, 3.3, 4.1, 0.1, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#171311";
  ctx.beginPath(); ctx.arc(-7, -1, 1.4, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(10, -1, 1.4, 0, Math.PI * 2); ctx.fill();
  // cream muzzle and nose
  ctx.fillStyle = CREAM;
  ctx.beginPath(); ctx.ellipse(1, 11, 12, 8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#7f1d1d";
  ctx.beginPath(); ctx.moveTo(-2, 8); ctx.lineTo(3, 8); ctx.lineTo(0.5, 11); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = sad ? "#7f1d1d" : "#5b321f";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  if (sad) ctx.arc(0.5, 17, 4, Math.PI * 1.1, Math.PI * 1.9);
  else { ctx.moveTo(0.5, 11); ctx.lineTo(0.5, 15); ctx.quadraticCurveTo(-3, 18, -5, 15); ctx.moveTo(0.5, 15); ctx.quadraticCurveTo(4, 18, 6, 15); }
  ctx.stroke();
  // whisker dots
  ctx.fillStyle = FUR_DARK;
  for (const sx of [-1, 1]) for (const sy of [0, 4]) { ctx.beginPath(); ctx.arc(sx * 10, 10 + sy, 0.9, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
}

/** Cape flows behind the running cat; FLAMIO stays readable on the back. */
function drawCape(ctx: Ctx, flutter: number, victory = false) {
  ctx.save();
  const wave = Math.sin(flutter) * (victory ? 2 : 5);
  ctx.fillStyle = grads(ctx).cape;
  ctx.beginPath();
  ctx.moveTo(-12, -91);
  ctx.quadraticCurveTo(-29, -83, -31 - wave, -60);
  ctx.quadraticCurveTo(-36 - wave, -39, -22, -24);
  ctx.quadraticCurveTo(-9, -35, 0, -27);
  ctx.quadraticCurveTo(12, -44, 22, -26);
  ctx.quadraticCurveTo(17, -61, 13, -89);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = CAPE_DARK; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.restore();
}

/** Visible cape-edge lettering, drawn after the torso so it cannot be hidden. */
function drawCapeBrand(ctx: Ctx) {
  ctx.save();
  ctx.translate(-26, -45);
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = "#fff6c2";
  ctx.font = "900 5px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("FLAMIO", 0, 0);
  ctx.restore();
}

/**
 * Superhero cat sprinting forward. Rear three-quarter view keeps the branded
 * cape visible; both paws reach around a burger held in front of the chest.
 * No motorcycle, delivery box, or back-mounted food.
 */
export function drawMascot(ctx: Ctx, a: MascotAnim, x: number, footY: number, size: number, layers: readonly Ingredient[], now: number, travel = now / 300) {
  const G = grads(ctx);
  ctx.save();
  try {
    const u = size / 100;
    const sw = (now - a.switchAt) / SWITCH_MS;
    const dir = Math.sign(a.toX - a.fromX);
    const bank = sw >= 0 && sw < 1.6 ? dir * Math.sin(Math.min(1, sw / 1.6) * Math.PI) * MAX_BANK * 1.2 : 0;
    const phase = (now / RUN_CYCLE_MS) * Math.PI * 2 + (travel % 1) * 0.12;
    const stride = Math.sin(phase);
    const bob = Math.abs(Math.cos(phase)) * 2.2;
    const ct = (now - a.collectAt) / COLLECT_MS;
    const ft = (now - a.flinchAt) / FLINCH_MS;
    const collecting = ct >= 0 && ct < 1.5;
    const flinching = ft >= 0 && ft < 1;
    const wob = flinching ? Math.sin(ft * Math.PI * 6) * 0.05 * (1 - ft) : 0;

    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.beginPath(); ctx.ellipse(x + 4 * u, footY - 1 * u, 29 * u, 7 * u, 0, 0, Math.PI * 2); ctx.fill();
    ctx.translate(x, footY - bob * u);
    ctx.rotate(bank + wob);
    ctx.scale(u, u);

    // orange tail swishes behind the cape
    ctx.strokeStyle = FUR_DARK; ctx.lineWidth = 9; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(-10, -39); ctx.bezierCurveTo(-34, -36 + stride * 3, -38, -13, -25, -9 - stride * 4); ctx.stroke();
    ctx.strokeStyle = FUR; ctx.lineWidth = 6; ctx.stroke(); ctx.lineCap = "butt";

    // running legs and boots
    for (const side of [-1, 1] as const) {
      const swing = stride * side;
      limb(ctx, [[side * 9, -35], [side * (13 + swing * 5), -20], [side * (12 - swing * 10), -4]], 9);
      ctx.fillStyle = SUIT_DARK;
      ctx.beginPath(); ctx.roundRect(side * (12 - swing * 10) - 7, -7, 15, 7, 3); ctx.fill();
      ctx.fillStyle = "#f97316";
      ctx.fillRect(side * (12 - swing * 10) - 5, -6, 8, 1.4);
    }

    // flowing cape behind the torso, with the brand visible from the rear
    drawCape(ctx, now / 145, false);

    // compact charcoal superhero suit
    ctx.fillStyle = G.suit;
    ctx.beginPath(); ctx.roundRect(-20, -91, 40, 58, 12); ctx.fill();
    ctx.fillStyle = G.suitRim;
    ctx.beginPath(); ctx.roundRect(-18, -88, 36, 51, 10); ctx.fill();
    ctx.strokeStyle = "#0c0a09"; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(0, -86); ctx.lineTo(0, -38); ctx.stroke();
    ctx.fillStyle = ACCENT; ctx.fillRect(-19, -48, 38, 3);
    ctx.fillStyle = "#fff6c2"; ctx.font = "900 7px system-ui, sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("FLAMIO", 0, -78);
    drawCapeBrand(ctx);

    // shoulders and arms reach forward around the burger
    limb(ctx, [[-14, -82], [-25, -74], [-18, -61]], 8);
    limb(ctx, [[14, -82], [28, -75], [20, -61]], 8);
    // forearms angle inward so both paws visibly hold the burger in front
    limb(ctx, [[-18, -61], [-8, -57], [-1, -62]], 7, false);
    limb(ctx, [[20, -61], [10, -57], [3, -62]], 7, false);

    // cat head with pointed ears and hero mask
    catHead(ctx, -111 + Math.sin(now / 120) * 1.2, Math.sin(now / 420), false);

    // burger in front of the chest, never on the back
    const stack = layers.length > 8 ? layers.slice(-8) : layers;
    const lift = collecting ? Math.sin(Math.min(1, ct) * Math.PI) * 3 : 0;
    burger(ctx, 1, -55 - lift, 38, stack, false);
    for (const side of [-1, 1] as const) {
      ctx.fillStyle = FUR_LIGHT;
      ctx.beginPath(); ctx.arc(side * 17, -62 - lift, 4.2, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = FUR_DARK; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(side * 17, -62 - lift, 4.2, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = "#fff1d8";
      ctx.beginPath(); ctx.arc(side * 17 + 0.8, -63.2 - lift, 1.1, 0, Math.PI * 2); ctx.fill();
    }
    if (collecting) {
      ctx.fillStyle = `rgba(255,190,90,${0.45 * (1 - Math.min(1, ct / 1.5))})`;
      ctx.beginPath(); ctx.ellipse(0, -70, 31, 18, 0, 0, Math.PI * 2); ctx.fill();
    }
    if (flinching) {
      ctx.strokeStyle = `rgba(255,220,120,${0.75 * (1 - ft)})`;
      ctx.lineWidth = 2;
      for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.moveTo(-26 + k * 24, -105); ctx.lineTo(-31 + k * 24, -115); ctx.stroke(); }
    }
  } catch { /* keep the gameplay loop alive if a cosmetic draw fails */ }
  ctx.restore();
}

/* ------------------------------- victory ---------------------------------- */

export { VICTORY_MS } from "@/lib/burger-boost-victory";

/** Animated superhero-cat celebration; the pose is a pure function of elapsed time. */
export function drawVictory(ctx: Ctx, W: number, H: number, t: number, layers: readonly Ingredient[], loss = false) {
  const G = grads(ctx);
  const p = victoryPose(t, loss);
  ctx.save();
  try {
    ctx.clearRect(0, 0, W, H);
    const u = Math.min(W, H) / 170;
    ctx.globalAlpha = 0.25 + 0.75 * p.appear;
    ctx.translate(W / 2, H * 0.95);
    ctx.scale(u * (0.9 + 0.1 * p.appear), u * (0.9 + 0.1 * p.appear));
    const bob = p.chew * 1.5 - p.cheer * 4;
    const headY = -111 + p.headDrop * 5 + bob * 0.3;

    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.beginPath(); ctx.ellipse(0, 0, 54, 7, 0, 0, Math.PI * 2); ctx.fill();
    // tail and cape behind the cat
    ctx.strokeStyle = FUR_DARK; ctx.lineWidth = 9; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(-12, -36); ctx.quadraticCurveTo(-48, -18, -31, -5); ctx.stroke();
    ctx.strokeStyle = FUR; ctx.lineWidth = 6; ctx.stroke(); ctx.lineCap = "butt";
    drawCape(ctx, t / 180, true);

    // boots and suit
    ctx.fillStyle = SUIT_DARK;
    ctx.beginPath(); ctx.roundRect(-17, -38, 13, 34, 5); ctx.fill();
    ctx.beginPath(); ctx.roundRect(4, -38, 13, 34, 5); ctx.fill();
    ctx.fillStyle = "#0c0a09";
    ctx.beginPath(); ctx.roundRect(-20, -7, 17, 7, 3); ctx.fill();
    ctx.beginPath(); ctx.roundRect(3, -7, 17, 7, 3); ctx.fill();
    ctx.fillStyle = G.suit;
    ctx.beginPath(); ctx.roundRect(-23, -88, 46, 54, 12); ctx.fill();
    ctx.fillStyle = ACCENT; ctx.fillRect(-22, -49, 44, 3);
    ctx.fillStyle = "#fff6c2"; ctx.font = "900 8px system-ui, sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("FLAMIO", 0, -75);
    drawCapeBrand(ctx);

    // arms reach around the burger and lift it during the victory bite
    const burgerY = -43 - p.lift * 36 - p.cheer * 22 + bob;
    ctx.lineCap = "round"; ctx.strokeStyle = SUIT_DARK; ctx.lineWidth = 10;
    for (const side of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(side * 18, -80); ctx.quadraticCurveTo(side * 34, burgerY - 5, side * 22, burgerY - 8); ctx.stroke();
      ctx.strokeStyle = ACCENT; ctx.lineWidth = 6; ctx.stroke();
      ctx.strokeStyle = SUIT_DARK; ctx.lineWidth = 10;
    }
    ctx.lineCap = "butt";

    catHead(ctx, headY, 0, p.sad);
    if (p.chew !== 0) {
      ctx.fillStyle = "rgba(255,140,140,0.45)";
      for (const side of [-1, 1]) { ctx.beginPath(); ctx.ellipse(side * 14, headY + 10 + Math.abs(p.chew), 3, 2, 0, 0, Math.PI * 2); ctx.fill(); }
    }
    const stack = layers.length > 10 ? layers.slice(-10) : layers;
    ctx.save();
    if (p.bites) {
      ctx.beginPath(); ctx.rect(-120, -260, 240, 280);
      ctx.moveTo(2, burgerY - 40); ctx.arc(-6, burgerY - 40, 8, 0, Math.PI * 2);
      ctx.moveTo(11, burgerY - 42); ctx.arc(4, burgerY - 42, 7, 0, Math.PI * 2);
      ctx.clip("evenodd");
    }
    burger(ctx, 0, burgerY, 46, stack, false);
    ctx.restore();
    for (const side of [-1, 1]) {
      ctx.fillStyle = FUR_LIGHT;
      ctx.beginPath(); ctx.arc(side * 24, burgerY - 9, 4.5, 0, Math.PI * 2); ctx.fill();
    }
    if (p.cheer > 0) {
      ctx.fillStyle = `rgba(251,191,36,${p.cheer})`;
      for (const [x, y] of [[-56, -120], [58, -116], [-64, -76], [66, -70], [0, -150]] as const) {
        ctx.beginPath(); ctx.moveTo(x, y - 6); ctx.lineTo(x + 2.4, y); ctx.lineTo(x, y + 6); ctx.lineTo(x - 2.4, y); ctx.closePath(); ctx.fill();
      }
    }
  } catch { /* procedural fallback */ }
  ctx.restore();
}
