import type { ReactNode } from "react";
import type { CategoryKind } from "@orbyte/shared";
import { luminance } from "@/lib/format";
import type { Dims } from "@/lib/types";

/*
 * Devices drawn as technical front elevations (docs/design.md, "the bench"). Coordinates are in
 * millimetres: when the product's measured height and width are known, the drawing is to scale and
 * can carry dimension lines. Until staff upload real photographs, this is how a product is shown:
 * an honest drawing, never a borrowed photo.
 */

export type Family =
  | "phone"
  | "tablet"
  | "watch"
  | "laptop"
  | "tower"
  | "monitor"
  | "gpu"
  | "console"
  | "headphones"
  | "earbuds"
  | "speaker"
  | "chip"
  | "ram"
  | "board"
  | "psu"
  | "drive"
  | "cooler"
  | "keyboard"
  | "mouse"
  | "charger"
  | "cable"
  | "powerbank"
  | "router"
  | "phonecase"
  | "protector"
  | "controller"
  | "smarthome"
  | "box";

const KIND_FAMILY: Record<CategoryKind, Family> = {
  PHONE: "phone",
  TABLET: "tablet",
  WATCH: "watch",
  LAPTOP: "laptop",
  DESKTOP: "tower",
  GAMING_PC: "tower",
  CONSOLE: "console",
  GAMING_ACCESSORY: "controller",
  CPU: "chip",
  GPU: "gpu",
  RAM: "ram",
  MOTHERBOARD: "board",
  PSU: "psu",
  COOLER: "cooler",
  PC_CASE: "tower",
  STORAGE: "drive",
  HEADPHONES: "headphones",
  SPEAKER: "speaker",
  MONITOR: "monitor",
  TV: "monitor",
  KEYBOARD: "keyboard",
  MOUSE: "mouse",
  CHARGER: "charger",
  CABLE: "cable",
  POWER_BANK: "powerbank",
  NETWORK: "router",
  SMART_HOME: "smarthome",
  PHONE_CASE: "phonecase",
  SCREEN_PROTECTOR: "protector",
  SOFTWARE: "box",
  SPARE_PART: "box",
  GROUP: "box",
  REFURBISHED: "phone",
};

const FAMILIES = new Set<string>(Object.values(KIND_FAMILY).concat(["earbuds"]));

/** The drawing for a product: its own model family when set, else its category's. */
export function familyFor(kind: CategoryKind | string, model?: { family?: string } | null): Family {
  const own = model?.family;
  if (own && own !== "generic" && FAMILIES.has(own)) return own as Family;
  return KIND_FAMILY[kind as CategoryKind] ?? "box";
}

const MATERIAL_FILL: Record<string, string> = {
  titanium: "#8E8B84",
  aluminium: "#C8CBCD",
  carbon: "#2B2D30",
  copper: "#A9714B",
  glass: "#2A3038",
  circuit: "#24412F",
  ceramic: "#ECEBE6",
  graphite: "#3A3D42",
};

const GLASS = "#11161B";
const GOLD = "#C9A54A";

interface Paint {
  body: string;
  /** Lines drawn on the body: dark on light bodies, light on dark ones. */
  detail: string;
  accent: string;
  aspect?: number;
}

interface Shape {
  w: number;
  h: number;
  /** Offsets of the drawing's own box, for parts that stick out (buttons, brackets). */
  x0?: number;
  y0?: number;
  x1?: number;
  y1?: number;
  el: ReactNode;
}

const line = { vectorEffect: "non-scaling-stroke" as const, fill: "none" };
const outline = { stroke: "var(--draw-line)", strokeWidth: 1.2, vectorEffect: "non-scaling-stroke" as const };

function screenGlint(x: number, y: number, w: number, h: number, r: number) {
  const k = r * 0.3;
  return <path className="glint" d={`M${x + k} ${y + k} L${x + w * 0.58} ${y + k} L${x + k} ${y + h * 0.38} Z`} fill="#fff" opacity={0.035} />;
}

function fan(cx: number, cy: number, r: number, p: Paint, blades = 9): ReactNode {
  const hub = r * 0.3;
  const paths = Array.from({ length: blades }, (_, i) => {
    const a = (i / blades) * Math.PI * 2;
    const p1 = [cx + hub * Math.cos(a), cy + hub * Math.sin(a)];
    const c = [cx + r * 0.72 * Math.cos(a + 0.42), cy + r * 0.72 * Math.sin(a + 0.42)];
    const p2 = [cx + r * 0.93 * Math.cos(a + 0.78), cy + r * 0.93 * Math.sin(a + 0.78)];
    return <path key={i} d={`M${p1[0]} ${p1[1]} Q${c[0]} ${c[1]} ${p2[0]} ${p2[1]}`} stroke={p.detail} strokeWidth={0.9} {...line} />;
  });
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill={GLASS} {...outline} />
      {paths}
      <circle cx={cx} cy={cy} r={hub} fill={p.body} {...outline} />
    </g>
  );
}

const SHAPES: Record<Family, (d: Dims, p: Paint) => Shape> = {
  phone(d, p) {
    const w = d?.w ?? 75;
    const h = d?.h ?? 160;
    const r = w * 0.15;
    const b = Math.max(1.6, w * 0.024);
    return {
      w,
      h,
      x0: -0.8,
      x1: w + 0.9,
      el: (
        <>
          <rect x={w - 0.2} y={h * 0.24} width={1.1} height={h * 0.11} rx={0.5} fill={p.body} {...outline} />
          <rect x={-0.9} y={h * 0.19} width={1.1} height={h * 0.06} rx={0.5} fill={p.body} {...outline} />
          <rect x={-0.9} y={h * 0.27} width={1.1} height={h * 0.06} rx={0.5} fill={p.body} {...outline} />
          <rect width={w} height={h} rx={r} fill={p.body} {...outline} />
          <rect x={b} y={b} width={w - 2 * b} height={h - 2 * b} rx={r - b} fill={GLASS} />
          {screenGlint(b, b, w - 2 * b, h - 2 * b, r)}
          <rect x={w / 2 - w * 0.13} y={b + 2.4} width={w * 0.26} height={3.4} rx={1.7} fill="#000" />
        </>
      ),
    };
  },
  tablet(d, p) {
    const w = d?.w ?? 178;
    const h = d?.h ?? 247;
    const r = Math.min(w, h) * 0.07;
    const b = Math.min(w, h) * 0.045;
    return {
      w,
      h,
      el: (
        <>
          <rect width={w} height={h} rx={r} fill={p.body} {...outline} />
          <rect x={b} y={b} width={w - 2 * b} height={h - 2 * b} rx={r * 0.55} fill={GLASS} />
          {screenGlint(b, b, w - 2 * b, h - 2 * b, r)}
          <circle cx={w / 2} cy={b / 2} r={1.3} fill="#000" />
        </>
      ),
    };
  },
  watch(_d, p) {
    const cw = 42;
    const ch = 50;
    const band = cw * 0.76;
    const bx = (cw - band) / 2;
    const top = 26;
    const h = ch + top * 2;
    const holes = [0, 1, 2, 3].map((i) => <circle key={i} cx={cw / 2} cy={top + ch + 8 + i * 4.4} r={0.9} fill={p.detail} />);
    return {
      w: cw,
      h,
      x1: cw + 3,
      el: (
        <>
          <path d={`M${bx + 1.5} 0 H${bx + band - 1.5} L${bx + band} ${top + 4} H${bx} Z`} fill={p.body} {...outline} />
          <path d={`M${bx} ${top + ch - 4} H${bx + band} L${bx + band - 1.5} ${h} H${bx + 1.5} Z`} fill={p.body} {...outline} />
          {holes}
          <rect x={cw - 1} y={top + ch * 0.28} width={3.2} height={ch * 0.17} rx={1.2} fill={p.body} {...outline} />
          <rect x={cw - 0.6} y={top + ch * 0.56} width={2} height={ch * 0.14} rx={0.8} fill={p.body} {...outline} />
          <rect y={top} width={cw} height={ch} rx={cw * 0.27} fill={p.body} {...outline} />
          <rect x={3} y={top + 3} width={cw - 6} height={ch - 6} rx={cw * 0.2} fill={GLASS} />
          {screenGlint(3, top + 3, cw - 6, ch - 6, cw * 0.2)}
        </>
      ),
    };
  },
  laptop(d, p) {
    const w = d?.w ?? 312;
    const lid = w * 0.66;
    const t = Math.max(9, Math.min(22, d?.h && d.h < 40 ? d.h : 16));
    const bz = w * 0.022;
    return {
      w,
      h: lid + t,
      x0: -w * 0.025,
      x1: w * 1.025,
      y1: lid + t + 1.2,
      el: (
        <>
          <rect width={w} height={lid} rx={w * 0.025} fill={p.body} {...outline} />
          <rect x={bz} y={bz * 1.4} width={w - 2 * bz} height={lid - bz * 2.4} rx={w * 0.01} fill={GLASS} />
          {screenGlint(bz, bz * 1.4, w - 2 * bz, lid - bz * 2.4, w * 0.02)}
          <circle cx={w / 2} cy={bz * 0.75} r={1.6} fill="#000" />
          <rect x={-w * 0.025} y={lid} width={w * 1.05} height={t * 0.62} rx={t * 0.25} fill={p.body} {...outline} />
          <rect x={w / 2 - w * 0.07} y={lid} width={w * 0.14} height={t * 0.16} rx={1} fill={p.detail} opacity={0.5} />
          <rect x={w * 0.08} y={lid + t * 0.62} width={w * 0.06} height={1.2} fill="var(--draw-line)" />
          <rect x={w * 0.86} y={lid + t * 0.62} width={w * 0.06} height={1.2} fill="var(--draw-line)" />
        </>
      ),
    };
  },
  tower(d, p) {
    const w = d?.w ?? 230;
    const h = d?.h ?? 470;
    const slots = [];
    for (let x = 22; x < w - 22; x += 8) slots.push(<line key={x} x1={x} y1={h * 0.16} x2={x} y2={h * 0.9} stroke={p.detail} strokeWidth={0.8} {...line} opacity={0.6} />);
    return {
      w,
      h,
      y1: h + 6,
      el: (
        <>
          <rect x={w * 0.08} y={h} width={w * 0.16} height={6} rx={1.5} fill="var(--draw-line)" />
          <rect x={w * 0.76} y={h} width={w * 0.16} height={6} rx={1.5} fill="var(--draw-line)" />
          <rect width={w} height={h} rx={w * 0.04} fill={p.body} {...outline} />
          <rect x={14} y={h * 0.13} width={w - 28} height={h * 0.8} rx={6} stroke={p.detail} strokeWidth={0.9} {...line} />
          {slots}
          <circle cx={w / 2} cy={h * 0.065} r={w * 0.035} stroke={p.detail} strokeWidth={1} {...line} />
          <rect x={w / 2 - w * 0.22} y={h * 0.055} width={w * 0.07} height={w * 0.03} rx={1} fill={p.detail} opacity={0.7} />
          <rect x={w / 2 + w * 0.15} y={h * 0.055} width={w * 0.07} height={w * 0.03} rx={1} fill={p.detail} opacity={0.7} />
          <rect x={w - 10} y={h * 0.16} width={2.2} height={h * 0.74} rx={1.1} fill={p.accent} opacity={0.9} />
        </>
      ),
    };
  },
  monitor(d, p) {
    const w = d?.w ?? 614;
    // The picture's real shape (16:9, 21:9 ultrawide...), plus the bezel.
    const panel = w / (p.aspect ?? 16 / 9) + w * 0.024;
    const h = d?.h && d.h > panel ? d.h : panel + w * 0.24;
    const neck = w * 0.07;
    const bz = w * 0.012;
    return {
      w,
      h,
      el: (
        <>
          <rect x={w / 2 - neck / 2} y={panel - 4} width={neck} height={h - panel - 6} fill={p.body} {...outline} />
          <path d={`M${w / 2 - w * 0.17} ${h} L${w / 2 - w * 0.13} ${h - 9} H${w / 2 + w * 0.13} L${w / 2 + w * 0.17} ${h} Z`} fill={p.body} {...outline} />
          <rect width={w} height={panel} rx={w * 0.008} fill={p.body} {...outline} />
          <rect x={bz} y={bz} width={w - 2 * bz} height={panel - bz * 3.2} fill={GLASS} />
          {screenGlint(bz, bz, w - 2 * bz, panel - bz * 3.2, 4)}
          <circle cx={w * 0.5} cy={panel - bz * 1.1} r={1.6} fill={p.accent} />
        </>
      ),
    };
  },
  gpu(d, p) {
    const w = d?.w ?? 304;
    const h = d?.h && d.h < 180 ? d.h : 126;
    const fans = w > 260 ? 3 : 2;
    const r = Math.min(h * 0.4, (w * 0.9) / fans / 2.2);
    const gap = w / fans;
    const fingers = [];
    for (let x = w * 0.14; x < w * 0.5; x += 2.2) fingers.push(<line key={x} x1={x} y1={h + 0.6} x2={x} y2={h + 7.4} stroke="#000" strokeWidth={0.5} {...line} opacity={0.35} />);
    return {
      w,
      h,
      x0: -6,
      y0: -6,
      y1: h + 12,
      el: (
        <>
          <rect x={w * 0.13} y={h} width={w * 0.38} height={8} rx={1} fill={GOLD} {...outline} />
          {fingers}
          <rect x={-6} y={-6} width={5} height={h + 18} rx={1} fill="#9EA3A8" {...outline} />
          <rect width={w} height={h} rx={9} fill={p.body} {...outline} />
          {Array.from({ length: fans }, (_, i) => (
            <g key={i}>{fan(gap * i + gap / 2, h / 2, r, p)}</g>
          ))}
          <rect x={w * 0.04} y={h - 7} width={w * 0.92} height={2.4} rx={1.2} fill={p.accent} opacity={0.85} />
        </>
      ),
    };
  },
  console(d, p) {
    const w = d?.w ?? 104;
    const h = d?.h ?? 300;
    return {
      w,
      h,
      y1: h + 8,
      el: (
        <>
          <rect x={w * 0.15} y={h} width={w * 0.7} height={8} rx={3} fill="var(--draw-line)" />
          <rect width={w} height={h} rx={w * 0.18} fill={p.body} {...outline} />
          <rect x={w * 0.3} y={4} width={w * 0.4} height={h - 8} rx={w * 0.12} fill={GLASS} />
          <line x1={w * 0.36} y1={h * 0.12} x2={w * 0.36} y2={h * 0.4} stroke={p.accent} strokeWidth={1.4} {...line} />
          <circle cx={w / 2} cy={h * 0.86} r={3.4} stroke="#C8CBCD" strokeWidth={1} {...line} />
        </>
      ),
    };
  },
  headphones(_d, p) {
    const w = 176;
    const h = 196;
    const cup = (x: number) => (
      <g>
        <rect x={x - 20} y={112} width={40} height={84} rx={20} fill={p.body} {...outline} />
        <rect x={x - 12} y={122} width={24} height={64} rx={12} stroke={p.detail} strokeWidth={0.9} {...line} />
      </g>
    );
    return {
      w,
      h,
      el: (
        <>
          <path d={`M22 120 C 18 18, 158 18, 154 120`} stroke="var(--draw-line)" strokeWidth={11.5} fill="none" strokeLinecap="round" />
          <path d={`M22 120 C 18 18, 158 18, 154 120`} stroke={p.body} strokeWidth={9} fill="none" strokeLinecap="round" />
          <path d={`M30 100 C 30 36, 146 36, 146 100`} stroke={p.detail} strokeWidth={0.9} {...line} />
          <rect x={18} y={96} width={8} height={22} rx={3} fill={p.body} {...outline} />
          <rect x={150} y={96} width={8} height={22} rx={3} fill={p.body} {...outline} />
          {cup(22)}
          {cup(154)}
        </>
      ),
    };
  },
  earbuds(_d, p) {
    return {
      w: 96,
      h: 64,
      el: (
        <>
          <rect x={0} y={12} width={64} height={52} rx={24} fill={p.body} {...outline} />
          <line x1={4} y1={30} x2={60} y2={30} stroke={p.detail} strokeWidth={0.9} {...line} />
          <circle cx={32} cy={48} r={1.4} fill={p.accent} />
          <rect x={78} y={20} width={8} height={38} rx={4} fill={p.body} {...outline} />
          <circle cx={82} cy={14} r={12} fill={p.body} {...outline} />
          <circle cx={82} cy={14} r={6} fill={GLASS} />
        </>
      ),
    };
  },
  speaker(_d, p) {
    const w = 96;
    const h = 170;
    const holes = [];
    for (let y = 30; y < h - 16; y += 6) for (let x = 14; x < w - 12; x += 6) holes.push(<circle key={`${x}-${y}`} cx={x + ((y / 6) % 2) * 3} cy={y} r={1.1} fill={p.detail} opacity={0.55} />);
    return {
      w,
      h,
      el: (
        <>
          <rect width={w} height={h} rx={w * 0.36} fill={p.body} {...outline} />
          {holes}
          <rect x={w / 2 - 16} y={10} width={32} height={6} rx={3} stroke={p.detail} strokeWidth={0.9} {...line} />
        </>
      ),
    };
  },
  chip(_d, p) {
    const s = 45;
    return {
      w: s,
      h: s,
      el: (
        <>
          <rect width={s} height={s} rx={2} fill="#2F4A3A" {...outline} />
          <rect x={6} y={6} width={s - 12} height={s - 12} rx={3} fill={p.body === MATERIAL_FILL.circuit ? "#C8CBCD" : p.body} {...outline} />
          <path d={`M2.5 ${s - 2.5} l6 0 l-6 -6 Z`} fill={GOLD} />
          <line x1={12} y1={s / 2} x2={s - 12} y2={s / 2} stroke={p.detail} strokeWidth={0.6} {...line} opacity={0.4} />
        </>
      ),
    };
  },
  ram(_d, p) {
    const w = 133;
    const h = 34;
    const pins = [];
    for (let x = 4; x < w - 4; x += 1.6) if (Math.abs(x - 72) > 2.4) pins.push(<line key={x} x1={x} y1={h - 6} x2={x} y2={h - 0.6} stroke="#000" strokeWidth={0.4} {...line} opacity={0.3} />);
    return {
      w,
      h,
      el: (
        <>
          <rect y={4} width={w} height={h - 4} rx={1.5} fill="#24412F" {...outline} />
          <rect x={2} y={h - 6.5} width={w - 4} height={6} fill={GOLD} />
          {pins}
          <rect x={70} y={h - 7} width={4} height={7} fill="var(--plate)" />
          <path d={`M0 2 H${w * 0.42} l4 -2 H${w} V${h - 8} H0 Z`} fill={p.body} {...outline} />
          <rect x={w * 0.62} y={8} width={w * 0.3} height={12} rx={1} stroke={p.detail} strokeWidth={0.8} {...line} />
        </>
      ),
    };
  },
  board(_d, p) {
    const w = 244;
    const h = 244;
    const dimms = [0, 1, 2, 3].map((i) => <rect key={i} x={160 + i * 9} y={18} width={5} height={110} rx={1} fill={GLASS} opacity={0.8} />);
    const pcie = [0, 1, 2].map((i) => <rect key={i} x={20} y={150 + i * 28} width={i === 0 ? 120 : 90} height={6} rx={1} fill={GLASS} opacity={0.8} />);
    return {
      w,
      h,
      el: (
        <>
          <rect width={w} height={h} rx={3} fill={p.body === MATERIAL_FILL.circuit ? "#1E2A24" : p.body} {...outline} />
          <rect x={6} y={6} width={30} height={90} rx={3} fill="#3A3D42" {...outline} />
          <rect x={74} y={34} width={58} height={58} rx={3} stroke={p.detail} strokeWidth={1} {...line} />
          <rect x={86} y={46} width={34} height={34} rx={2} fill="#C8CBCD" opacity={0.9} />
          {dimms}
          {pcie}
          <rect x={160} y={168} width={50} height={50} rx={4} fill="#3A3D42" {...outline} />
          <rect x={44} y={136} width={80} height={6} rx={1} fill={p.accent} opacity={0.7} />
        </>
      ),
    };
  },
  psu(_d, p) {
    const s = 150;
    const h = 140;
    const rings = [0.92, 0.72, 0.52, 0.32].map((k) => <circle key={k} cx={s / 2} cy={h / 2} r={58 * k} stroke={p.detail} strokeWidth={0.9} {...line} />);
    return {
      w: s,
      h,
      el: (
        <>
          <rect width={s} height={h} rx={4} fill={p.body} {...outline} />
          <circle cx={s / 2} cy={h / 2} r={60} fill={GLASS} {...outline} />
          {rings}
          <line x1={s / 2 - 58} y1={h / 2} x2={s / 2 + 58} y2={h / 2} stroke={p.detail} strokeWidth={0.9} {...line} />
          <line x1={s / 2} y1={h / 2 - 58} x2={s / 2} y2={h / 2 + 58} stroke={p.detail} strokeWidth={0.9} {...line} />
          <circle cx={s / 2} cy={h / 2} r={9} fill={p.body} {...outline} />
        </>
      ),
    };
  },
  drive(_d, p) {
    const w = 80;
    const h = 22;
    return {
      w,
      h,
      el: (
        <>
          <rect width={w} height={h} rx={1.5} fill="#24412F" {...outline} />
          <rect x={0} y={1.5} width={3.4} height={h - 3} fill={GOLD} />
          <rect x={0} y={5.5} width={3.6} height={1.8} fill="var(--plate)" />
          <path d={`M${w} ${h / 2 - 3} a3 3 0 0 0 0 6`} fill="var(--plate)" stroke="var(--draw-line)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          <rect x={8} y={2.5} width={w - 18} height={h - 5} rx={1} fill={p.body} {...outline} />
          <line x1={12} y1={h / 2} x2={w * 0.5} y2={h / 2} stroke={p.detail} strokeWidth={0.8} {...line} />
        </>
      ),
    };
  },
  cooler(_d, p) {
    const s = 124;
    const h = 156;
    const fins = [];
    for (let y = 6; y < h - 4; y += 3.4) fins.push(<line key={y} x1={2} y1={y} x2={s - 2} y2={y} stroke={p.detail} strokeWidth={0.6} {...line} opacity={0.5} />);
    return {
      w: s,
      h,
      el: (
        <>
          <rect width={s} height={h} rx={2} fill={p.body} {...outline} />
          {fins}
          <rect x={2} y={(h - s) / 2 + 2} width={s - 4} height={s - 4} rx={10} fill="#2B2D30" {...outline} />
          {fan(s / 2, h / 2, s * 0.43, { ...p, detail: "rgba(255,255,255,0.3)" })}
        </>
      ),
    };
  },
  keyboard(_d, p) {
    const w = 360;
    const h = 128;
    const keys = [];
    const rows = [14, 14, 13, 12];
    rows.forEach((n, r) => {
      const kw = (w - 24 - (n - 1) * 3) / n;
      for (let i = 0; i < n; i++) keys.push(<rect key={`${r}-${i}`} x={12 + i * (kw + 3)} y={12 + r * 22} width={kw} height={18} rx={2.5} stroke={p.detail} strokeWidth={0.8} {...line} />);
    });
    keys.push(<rect key="space" x={w * 0.3} y={12 + 4 * 22} width={w * 0.4} height={18} rx={2.5} stroke={p.detail} strokeWidth={0.8} {...line} />);
    return { w, h, el: (<><rect width={w} height={h} rx={9} fill={p.body} {...outline} />{keys}</>) };
  },
  mouse(_d, p) {
    const w = 64;
    const h = 120;
    return {
      w,
      h,
      el: (
        <>
          <path d={`M${w / 2} 0 C ${w + 2} 0, ${w} 40, ${w - 2} 78 C ${w - 4} 112, ${w * 0.7} ${h}, ${w / 2} ${h} C ${w * 0.3} ${h}, 4 112, 2 78 C 0 40, -2 0, ${w / 2} 0 Z`} fill={p.body} {...outline} />
          <line x1={w / 2} y1={2} x2={w / 2} y2={42} stroke={p.detail} strokeWidth={0.9} {...line} />
          <rect x={w / 2 - 3.5} y={14} width={7} height={16} rx={3.5} fill={GLASS} />
          <circle cx={w / 2} cy={92} r={1.6} fill={p.accent} />
        </>
      ),
    };
  },
  charger(_d, p) {
    const s = 48;
    return {
      w: s,
      h: s,
      el: (
        <>
          <rect width={s} height={s} rx={9} fill={p.body} {...outline} />
          <rect x={s / 2 - 4.4} y={12} width={8.8} height={3.2} rx={1.6} fill={GLASS} />
          <rect x={s / 2 - 4.4} y={21} width={8.8} height={3.2} rx={1.6} fill={GLASS} />
          <rect x={s / 2 - 6} y={31} width={12} height={4.6} rx={0.8} fill={GLASS} />
          <circle cx={s / 2} cy={41} r={1} fill={p.accent} />
        </>
      ),
    };
  },
  cable(_d, p) {
    return {
      w: 110,
      h: 96,
      el: (
        <>
          <circle cx={52} cy={50} r={36} stroke="var(--draw-line)" strokeWidth={6.2} fill="none" />
          <circle cx={52} cy={50} r={36} stroke={p.body} strokeWidth={4} fill="none" />
          <circle cx={52} cy={50} r={28} stroke="var(--draw-line)" strokeWidth={6.2} fill="none" />
          <circle cx={52} cy={50} r={28} stroke={p.body} strokeWidth={4} fill="none" />
          <rect x={80} y={6} width={12} height={26} rx={4} fill={p.body} {...outline} />
          <rect x={83} y={-4} width={6} height={10} rx={1.5} fill="#C8CBCD" {...outline} />
          <rect x={14} y={70} width={12} height={26} rx={4} fill={p.body} {...outline} />
        </>
      ),
    };
  },
  powerbank(_d, p) {
    const w = 72;
    const h = 148;
    return {
      w,
      h,
      el: (
        <>
          <rect width={w} height={h} rx={12} fill={p.body} {...outline} />
          <rect x={w / 2 - 5} y={5} width={10} height={3.4} rx={1.7} fill={GLASS} />
          {[0, 1, 2, 3].map((i) => (
            <circle key={i} cx={w / 2 - 9 + i * 6} cy={h - 14} r={1.4} fill={i < 3 ? p.accent : p.detail} />
          ))}
        </>
      ),
    };
  },
  router(_d, p) {
    const w = 230;
    const h = 120;
    const ant = [0.14, 0.38, 0.62, 0.86].map((k) => <rect key={k} x={w * k - 3.5} y={0} width={7} height={70} rx={3.5} fill={p.body} {...outline} />);
    return {
      w,
      h,
      el: (
        <>
          {ant}
          <rect y={70} width={w} height={46} rx={8} fill={p.body} {...outline} />
          {[0, 1, 2, 3, 4].map((i) => (
            <circle key={i} cx={w / 2 - 24 + i * 12} cy={98} r={1.5} fill={i === 0 ? p.accent : p.detail} />
          ))}
          <rect x={w * 0.42} y={116} width={w * 0.16} height={4} rx={2} fill="var(--draw-line)" />
        </>
      ),
    };
  },
  phonecase(_d, p) {
    const w = 80;
    const h = 166;
    return {
      w,
      h,
      el: (
        <>
          <rect width={w} height={h} rx={14} fill={p.body} fillOpacity={0.55} {...outline} />
          <rect x={6} y={6} width={30} height={32} rx={8} fill="var(--plate)" {...outline} />
          <circle cx={w / 2} cy={h * 0.55} r={20} stroke={p.detail} strokeWidth={0.9} {...line} opacity={0.6} />
        </>
      ),
    };
  },
  protector(_d) {
    const w = 72;
    const h = 156;
    return {
      w,
      h,
      el: (
        <>
          <rect width={w} height={h} rx={11} fill="#9FC3D6" fillOpacity={0.28} {...outline} />
          <rect x={w / 2 - 9} y={5} width={18} height={3.4} rx={1.7} fill="none" stroke="var(--draw-line)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          <line x1={w * 0.12} y1={h * 0.3} x2={w * 0.45} y2={h * 0.12} stroke="#fff" strokeWidth={1.2} {...line} opacity={0.7} />
          <line x1={w * 0.12} y1={h * 0.4} x2={w * 0.62} y2={h * 0.12} stroke="#fff" strokeWidth={0.8} {...line} opacity={0.5} />
        </>
      ),
    };
  },
  controller(_d, p) {
    const w = 156;
    const h = 104;
    return {
      w,
      h,
      el: (
        <>
          <path d={`M40 6 H116 C 140 6, 150 24, 154 52 C 158 84, 150 102, 134 102 C 120 102, 114 84, 104 74 H52 C 42 84, 36 102, 22 102 C 6 102, -2 84, 2 52 C 6 24, 16 6, 40 6 Z`} fill={p.body} {...outline} />
          <circle cx={56} cy={62} r={10} fill={GLASS} />
          <circle cx={100} cy={62} r={10} fill={GLASS} />
          <path d="M28 34 h6 v-6 h6 v6 h6 v6 h-6 v6 h-6 v-6 h-6 Z" fill="none" stroke={p.detail} strokeWidth={0.9} vectorEffect="non-scaling-stroke" />
          {[[124, 26], [134, 36], [124, 46], [114, 36]].map(([x, y]) => (
            <circle key={`${x}-${y}`} cx={x} cy={y} r={3.6} stroke={p.detail} strokeWidth={0.9} {...line} />
          ))}
          <circle cx={78} cy={30} r={2} fill={p.accent} />
        </>
      ),
    };
  },
  smarthome(_d, p) {
    return {
      w: 64,
      h: 118,
      el: (
        <>
          <circle cx={32} cy={32} r={31} fill={p.body} {...outline} />
          <path d="M14 56 L20 76 H44 L50 56" fill={p.body} {...outline} />
          <rect x={20} y={76} width={24} height={26} rx={3} fill="#C8CBCD" {...outline} />
          {[82, 88, 94].map((y) => (
            <line key={y} x1={20} y1={y} x2={44} y2={y + 2} stroke="#5A5E63" strokeWidth={0.8} {...line} />
          ))}
          <path d="M28 102 h8 l-2 8 h-4 Z" fill="#3A3D42" />
          <circle cx={32} cy={30} r={10} stroke={p.detail} strokeWidth={0.9} {...line} opacity={0.6} />
        </>
      ),
    };
  },
  box(_d, p) {
    const w = 130;
    const h = 170;
    return {
      w,
      h,
      el: (
        <>
          <rect width={w} height={h} rx={4} fill={p.body} {...outline} />
          <rect x={0} y={h * 0.62} width={w} height={h * 0.1} fill={p.accent} opacity={0.85} />
          <rect x={w / 2 - 22} y={h * 0.2} width={44} height={44} rx={6} stroke={p.detail} strokeWidth={1} {...line} />
          <rect x={w / 2 - 12} y={h * 0.2 + 10} width={24} height={24} rx={2} fill={p.detail} opacity={0.4} />
        </>
      ),
    };
  },
};

export interface DeviceDrawingProps {
  family: Family;
  /** The variant's colour; falls back to the material's. */
  color?: string | null;
  material?: string | null;
  /** The category colour (calibration patch), used for small lights and stripes. */
  accent?: string;
  dims?: Dims;
  /** Draw dimension lines (only when dims are known). */
  measure?: { w: string; h?: string } | null;
  title?: string;
  className?: string;
  /** Outline only, in the current text colour (for small marks on coloured patches). */
  line?: boolean;
  /** Screen width ÷ height, from the resolution, for monitors and televisions. */
  aspect?: number;
}

export function DeviceDrawing({ family, color, material, accent = "#505BA6", dims = null, measure = null, title, className, line: asLine, aspect }: DeviceDrawingProps) {
  const body = color && /^#[0-9a-f]{6}$/i.test(color) ? color : MATERIAL_FILL[material ?? ""] ?? "#C8CBCD";
  const dark = luminance(body) < 0.18;
  const paint: Paint = { body, detail: dark ? "rgba(255,255,255,0.32)" : "rgba(20,24,28,0.38)", accent, aspect: aspect && aspect > 0.5 && aspect < 4 ? aspect : undefined };
  const s = SHAPES[family](dims, paint);
  const x0 = Math.min(0, s.x0 ?? 0);
  const y0 = Math.min(0, s.y0 ?? 0);
  const x1 = Math.max(s.w, s.x1 ?? s.w);
  const y1 = Math.max(s.h, s.y1 ?? s.h);
  const big = Math.max(x1 - x0, y1 - y0);
  const pad = big * 0.05;
  const withDims = Boolean(measure && dims);
  const off = big * 0.09;
  const fs = big * 0.042;
  const vb = withDims
    ? [x0 - pad, y0 - off - fs * 1.6, x1 - x0 + pad * 2 + (measure?.h ? off + fs * 1.8 : 0), y1 - y0 + off + fs * 1.6 + pad]
    : [x0 - pad, y0 - pad, x1 - x0 + pad * 2, y1 - y0 + pad * 2];
  const tick = fs * 0.45;
  return (
    <svg className={[className, asLine ? "device-line" : ""].filter(Boolean).join(" ") || undefined} viewBox={vb.map((n) => n.toFixed(2)).join(" ")} role="img" aria-label={title} preserveAspectRatio="xMidYMid meet">
      {title ? <title>{title}</title> : null}
      {s.el}
      {withDims && measure ? (
        <g className="dims">
          {/* Width, above the device */}
          <line className="dl-fade" x1={0} y1={-pad * 0.4} x2={0} y2={-off - tick} stroke="var(--draw-ext)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          <line className="dl-fade" x1={s.w} y1={-pad * 0.4} x2={s.w} y2={-off - tick} stroke="var(--draw-ext)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          <line className="dl-x" x1={0} y1={-off} x2={s.w} y2={-off} stroke="var(--draw-dim)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          <path className="dl-fade" d={`M${-tick} ${-off + tick} L${tick} ${-off - tick} M${s.w - tick} ${-off + tick} L${s.w + tick} ${-off - tick}`} stroke="var(--draw-dim)" strokeWidth={1.4} vectorEffect="non-scaling-stroke" />
          <text className="dim-text" x={s.w / 2} y={-off - fs * 0.55} fontSize={fs} textAnchor="middle">
            {measure.w}
          </text>
          {measure.h ? (
            <>
              <line className="dl-fade" x1={x1 + pad * 0.4} y1={0} x2={x1 + off + tick} y2={0} stroke="var(--draw-ext)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
              <line className="dl-fade" x1={x1 + pad * 0.4} y1={s.h} x2={x1 + off + tick} y2={s.h} stroke="var(--draw-ext)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
              <line className="dl-y" x1={x1 + off} y1={0} x2={x1 + off} y2={s.h} stroke="var(--draw-dim)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
              <path className="dl-fade" d={`M${x1 + off - tick} ${tick} L${x1 + off + tick} ${-tick} M${x1 + off - tick} ${s.h + tick} L${x1 + off + tick} ${s.h - tick}`} stroke="var(--draw-dim)" strokeWidth={1.4} vectorEffect="non-scaling-stroke" />
              <text className="dim-text" x={x1 + off + fs * 0.6} y={s.h / 2} fontSize={fs} textAnchor="middle" transform={`rotate(90 ${x1 + off + fs * 0.6} ${s.h / 2})`}>
                {measure.h}
              </text>
            </>
          ) : null}
        </g>
      ) : null}
    </svg>
  );
}

/** Which dimension lines make sense for a family (a laptop's height is its thickness). */
export function measuredSides(family: Family): "both" | "width" | "none" {
  if (["phone", "tablet", "tower", "monitor", "console"].includes(family)) return "both";
  if (["laptop", "gpu"].includes(family)) return "width";
  return "none";
}
