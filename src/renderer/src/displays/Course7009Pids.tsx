import { createContext, useContext, useState, type ReactNode } from 'react'

/**
 * Course 7009 Module 2 drawings "The Simulated Process" (PDF pages 62 and 63):
 * 7009-PID01 for PLANT_AREA_A (Rev C) and 7009-PID02 for PLANT_AREA_B (Rev B), redrawn with the
 * course's ISA-5.1-2009 symbols. All coordinates are PDF points of the course slides (960 x 540),
 * measured from the pages, so the drawings overlay the originals.
 */
export type PidArea = 'A' | 'B'

const INK = '#000'
const LW = 0.68
/** Electric signal dash pattern of each sheet (dash, gap), measured on the course pages. */
const DASH_A = '4.3 2.39'
const DASH_B = '4.3 2.08'
const Dash = createContext(DASH_A)
const FONT = 'Arial, Helvetica, sans-serif'
const VIEW = '186 98 580 404'

/** Text. When w (the measured ink width on the course page) is given, the text is fitted to that width. */
function T({ x, y, s = 6.8, a = 'start', w, children }: { x: number; y: number; s?: number; a?: 'start' | 'middle' | 'end'; w?: number; children: ReactNode }): JSX.Element {
  const fit = w === undefined ? {} : { textLength: w + 0.1 * s, lengthAdjust: 'spacingAndGlyphs' }
  return <text x={a === 'start' && w !== undefined ? x - 0.05 * s : x} y={y} fontSize={s} textAnchor={a} fontFamily={FONT} fill={INK} {...fit}>{children}</text>
}

function Ln({ d, dash = false }: { d: string; dash?: boolean }): JSX.Element {
  const pattern = useContext(Dash)
  return <path d={d} fill="none" stroke={INK} strokeWidth={LW} strokeDasharray={dash ? pattern : undefined} />
}

/** Electric signal (dashed). */
function Sig({ d }: { d: string }): JSX.Element {
  return <Ln d={d} dash />
}

/** Flow arrow pointing right with its tip at (x, y). */
function Arrow({ x, y }: { x: number; y: number }): JSX.Element {
  return <path d={`M${x},${y} l-2.7,-1.65 v3.3 z`} fill={INK} />
}

function Circle({ cx, cy, r }: { cx: number; cy: number; r: number }): JSX.Element {
  return <circle cx={cx} cy={cy} r={r} fill="#fff" stroke={INK} strokeWidth={LW} />
}

/** Generic primary element: a plain bubble with its tag. */
function Bubble({ cx, cy, r, tag, base, tx = cx, s = 6.8 }: { cx: number; cy: number; r: number; tag: string; base: number; tx?: number; s?: number }): JSX.Element {
  return <g><Circle cx={cx} cy={cy} r={r} /><T x={tx} y={base} s={s} a="middle">{tag}</T></g>
}

/** Transmitter with integral primary element: a bubble split by a horizontal line, tag below the line. */
function Transmitter({ cx, cy, r, line = cy, tag, base, top, topBase, s = 6.6 }: {
  cx: number; cy: number; r: number; line?: number; tag: string; base: number; top?: string; topBase?: number; s?: number
}): JSX.Element {
  const half = Math.sqrt(Math.max(0, r * r - (line - cy) ** 2))
  return (
    <g>
      <Circle cx={cx} cy={cy} r={r} />
      <Ln d={`M${cx - half},${line} H${cx + half}`} />
      {top && topBase !== undefined && <T x={cx} y={topBase} s={s} a="middle">{top}</T>}
      <T x={cx} y={base} s={s} a="middle">{tag}</T>
    </g>
  )
}

/** Function configured in the DCS: a square with an inscribed bubble split by a line, function above and loop number below. */
function Dcs({ x, y, w, h = w, line = y + h / 2, top, topBase, bottom, bottomBase, s = 6.6, tcx = x + w / 2 }: {
  x: number; y: number; w: number; h?: number; line?: number; top: string; topBase: number; bottom: string; bottomBase: number; s?: number; tcx?: number
}): JSX.Element {
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} fill="#fff" stroke={INK} strokeWidth={LW} />
      <circle cx={x + w / 2} cy={y + h / 2} r={Math.min(w, h) / 2} fill="none" stroke={INK} strokeWidth={LW} />
      <Ln d={`M${x},${line} H${x + w}`} />
      <T x={tcx} y={topBase} s={s} a="middle">{top}</T>
      <T x={tcx} y={bottomBase} s={s} a="middle">{bottom}</T>
    </g>
  )
}

function Interlock({ cx, cy, hw, hh = hw, base, s = 6.2 }: { cx: number; cy: number; hw: number; hh?: number; base: number; s?: number }): JSX.Element {
  return (
    <g>
      <path d={`M${cx},${cy - hh} L${cx + hw},${cy} L${cx},${cy + hh} L${cx - hw},${cy} Z`} fill="#fff" stroke={INK} strokeWidth={LW} />
      <T x={cx} y={base} s={s} a="middle">I</T>
    </g>
  )
}

function Bowtie({ cx, cy, hw, hh }: { cx: number; cy: number; hw: number; hh: number }): JSX.Element {
  return <path d={`M${cx - hw},${cy - hh} L${cx},${cy} L${cx - hw},${cy + hh} Z M${cx + hw},${cy - hh} L${cx},${cy} L${cx + hw},${cy + hh} Z`}
    fill="#fff" stroke={INK} strokeWidth={LW} />
}

/** Fail-close diaphragm valve: a bowtie with a domed actuator on a stem. */
function DiaphragmValve({ cx, cy, hw, hh, domeY, rx = 3.7, ry = 2.5 }: { cx: number; cy: number; hw: number; hh: number; domeY: number; rx?: number; ry?: number }): JSX.Element {
  return (
    <g>
      <Bowtie cx={cx} cy={cy} hw={hw} hh={hh} />
      <Ln d={`M${cx},${domeY} V${cy}`} />
      <path d={`M${cx - rx},${domeY} A${rx},${ry} 0 0 1 ${cx + rx},${domeY} Z`} fill="#fff" stroke={INK} strokeWidth={LW} />
    </g>
  )
}

/** Normally closed on/off valve with a solenoid actuator box (marked S on the process, blank in the legend). */
function SolenoidValve({ cx, cy, hw, hh, box, letter = false }: {
  cx: number; cy: number; hw: number; hh: number; box: { x: number; y: number; w: number; h: number }; letter?: boolean
}): JSX.Element {
  return (
    <g>
      <Bowtie cx={cx} cy={cy} hw={hw} hh={hh} />
      <Ln d={`M${cx},${box.y + box.h} V${cy}`} />
      <rect x={box.x} y={box.y} width={box.w} height={box.h} fill="#fff" stroke={INK} strokeWidth={LW} />
      {letter && <T x={box.x + box.w / 2} y={box.y + box.h - 1.1} s={6.4} a="middle">S</T>}
    </g>
  )
}

/** Centrifugal pump on its base. */
function Pump({ cx, cy, r }: { cx: number; cy: number; r: number }): JSX.Element {
  const by = cy + r * 1.185
  const fx = r * 0.52
  const fy = r * 0.855
  return (
    <g>
      <path d={`M${cx - fx},${cy + fy} L${cx - r},${by} H${cx + r} L${cx + fx},${cy + fy}`} fill="none" stroke={INK} strokeWidth={LW} />
      <Circle cx={cx} cy={cy} r={r} />
    </g>
  )
}

/** Vertical vessel with domed heads. */
function Tank({ l, r, top, bottom, apexTop, apexBottom }: { l: number; r: number; top: number; bottom: number; apexTop: number; apexBottom: number }): JSX.Element {
  const half = (r - l) / 2
  const st = top - apexTop
  const sb = apexBottom - bottom
  const rt = (st * st + half * half) / (2 * st)
  const rb = (sb * sb + half * half) / (2 * sb)
  return <path d={`M${l},${top} A${rt},${rt} 0 0 1 ${r},${top} V${bottom} A${rb},${rb} 0 0 1 ${l},${bottom} Z`} fill="#fff" stroke={INK} strokeWidth={LW} />
}

/** Off-page connector naming the drawing the line continues on. */
function OffPage({ x, y, w, h, tip, label, lx, base, lw, s = 7 }: {
  x: number; y: number; w: number; h: number; tip: number; label: string; lx: number; base: number; lw: number; s?: number
}): JSX.Element {
  return (
    <g>
      <path d={`M${x},${y} H${x + w} L${x + w + tip},${y + h / 2} L${x + w},${y + h} H${x} Z`} fill="#fff" stroke={INK} strokeWidth={LW} />
      <T x={lx} y={base} s={s} a="middle" w={lw}>{label}</T>
    </g>
  )
}

interface EmersonSpec { x: number; base: number; size: number; length: number; mark: string; tm: [number, number] }

const EMERSON_A: EmersonSpec = { x: 194.36, base: 149, size: 16.6, length: 99.16, mark: 'translate(-0.72 -0.24)', tm: [295.9, 149.2] }
const EMERSON_B: EmersonSpec = {
  x: 213.11, base: 155.48, size: 16.27, length: 94.13, tm: [309.5, 155.7],
  mark: 'translate(262 128.08) scale(1.037) translate(-262.12 -128.32) translate(214.6 155.3) scale(0.949) translate(-195.8 -149)'
}

/** Emerson mark and wordmark. */
function EmersonBlock({ id, spec }: { id: string; spec: EmersonSpec }): JSX.Element {
  const mark = 'M245.6,106.3 L255.3,117.7 L245.6,134.6 L236,123 Z'
  const bar = (y0: number): string => `M234,${y0} L258,${y0 + 8.21} V${y0 + 11.01} L234,${y0 + 2.8} Z`
  return (
    <g aria-label="Emerson">
      <defs>
        <clipPath id={`${id}-clip`}><path d={mark} /></clipPath>
        <linearGradient id={`${id}-grad`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ececec" />
          <stop offset="0.5" stopColor="#8f8f8f" />
          <stop offset="1" stopColor="#ececec" />
        </linearGradient>
      </defs>
      <g transform={spec.mark}>
        <path d={mark} fill={`url(#${id}-grad)`} />
        <g clipPath={`url(#${id}-clip)`} fill="#1c1c1c">
          <path d={bar(110.68)} />
          <path d={bar(115.0)} />
          <path d={bar(119.35)} />
        </g>
      </g>
      <text x={spec.x} y={spec.base} fontSize={spec.size} fontWeight={900} fontFamily="'Arial Black', Arial, sans-serif" fill={INK}
        textLength={spec.length} lengthAdjust="spacingAndGlyphs">EMERSON</text>
      <text x={spec.tm[0]} y={spec.tm[1]} fontSize={2.6} fontFamily={FONT} fill={INK}>TM</text>
    </g>
  )
}

interface LegendSpec {
  frame: [number, number, number, number]
  header: number
  refLine: number
  title: [number, number, number]
  ref: [number, number, number]
  s: number
  texts: [string, number, number, number][]
  circle: [number, number, number]
  tx: { cx: number; cy: number; rx: number; ry: number; line: number; base: number; s: number }
  dcs: { x: number; y: number; w: number; h: number; line: number; ab: number; xx: number; s: number }
  ilk: { cx: number; cy: number; hw: number; hh: number; base: number; s: number }
  nc: { cx: number; cy: number; hw: number; hh: number; box: [number, number, number, number]; label: [number, number]; s: number }
  fc: { cx: number; cy: number; hw: number; hh: number; dome: number; rx: number; ry: number; label: [number, number]; s: number }
  dash: [number, number, number]
}

const LEGEND_A: LegendSpec = {
  frame: [655.2, 106.05, 759.15, 320.4], header: 114.25, refLine: 311.75,
  title: [706.95, 111.8, 35.3], ref: [707.15, 317.8, 53.1], s: 6.7,
  texts: [
    ['Generic primary', 697.7, 124.32, 47], ['element', 697.7, 132.6, 23.3],
    ['Transmitter with', 697.7, 148.72, 47], ['integral primary', 697.7, 156.9, 45.6], ['element', 697.7, 165, 23.3],
    ['Functions', 697.9, 181.12, 28.1], ['configured in the', 697.7, 189.12, 48.9], ['DCS', 697.9, 197.12, 13.2],
    ['Interlock', 697.9, 213.24, 24.7],
    ['Normally closed', 697.9, 229.28, 46.8], ['On off valve with', 697.7, 237.24, 48.7], ['solenoid actuator', 697.7, 245.24, 50.6],
    ['Fail Close', 697.9, 269.64, 28.8], ['Diaphragm valve', 697.9, 277.4, 49.5],
    ['Electric signal', 697.9, 301.8, 40.3]
  ],
  circle: [673.16, 125.91, 7.72],
  tx: { cx: 673.35, cy: 152.9, rx: 7.8, ry: 6.75, line: 152.65, base: 157.7, s: 5.6 },
  dcs: { x: 665.55, y: 175.95, w: 15.6, h: 15.6, line: 183.85, ab: 182, xx: 189.5, s: 5.8 },
  ilk: { cx: 672.5, cy: 209.6, hw: 7.65, hh: 5.85, base: 211.3, s: 5.8 },
  nc: { cx: 673.4, cy: 236.9, hw: 7.8, hh: 3.34, box: [670.4, 225.6, 6, 6], label: [673.28, 251.5], s: 6.4 },
  fc: { cx: 673.4, cy: 268.26, hw: 7.8, hh: 3.34, dome: 262, rx: 3.6, ry: 2.4, label: [673.4, 282.7], s: 6.2 },
  dash: [658.3, 692.4, 298.12]
}

const LEGEND_B: LegendSpec = {
  frame: [651.35, 114.25, 750, 318.25], header: 121.95, refLine: 310.35,
  title: [700.3, 120.2, 33.6], ref: [700.6, 316.1, 50.4], s: 6.4,
  texts: [
    ['Generic primary', 689.3, 131.16, 44.9], ['element', 689, 139.1, 22.6],
    ['Transmitter with', 689, 154.2, 44.9], ['integral primary', 689.3, 162.06, 43.4], ['element', 689, 169.3, 22.6],
    ['Functions', 689.3, 185.2, 27.1], ['configured in the', 689, 192.5, 46.8], ['DCS', 689.3, 200.3, 12.7],
    ['Interlock', 689.3, 215.4, 23.7],
    ['Normally closed', 689.3, 230.76, 44.6], ['On off valve with', 689.3, 238.5, 46.5], ['solenoid actuator', 689, 245.9, 48.5],
    ['Fail Close', 689.3, 268.9, 27.8], ['Diaphragm valve', 689.3, 276.86, 47.3],
    ['Electric signal', 689.3, 299.86, 38.6]
  ],
  circle: [668.4, 133.3, 7.6],
  tx: { cx: 668.4, cy: 158.8, rx: 7.65, ry: 6.35, line: 159.15, base: 163.9, s: 5.3 },
  dcs: { x: 660.75, y: 180.75, w: 15.3, h: 14.85, line: 188.15, ab: 186.7, xx: 193.6, s: 5.6 },
  ilk: { cx: 668.8, cy: 212.05, hw: 6.35, hh: 4.9, base: 214.3, s: 5.4 },
  nc: { cx: 668.5, cy: 239.07, hw: 7.67, hh: 3.23, box: [665.6, 228.1, 5.8, 5.8], label: [668.28, 252.7], s: 6 },
  fc: { cx: 668.5, cy: 268.67, hw: 7.67, hh: 3.23, dome: 262.65, rx: 3.45, ry: 2.3, label: [668.4, 282.4], s: 5.8 },
  dash: [654.3, 684.2, 296.88]
}

/** SYMBOLS legend of the drawing. */
function Legend({ spec: L }: { spec: LegendSpec }): JSX.Element {
  const [x0, y0, x1, y1] = L.frame
  return (
    <g aria-label="Symbols legend">
      <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} fill="#fff" stroke={INK} strokeWidth={LW} />
      <Ln d={`M${x0},${L.header} H${x1} M${x0},${L.refLine} H${x1}`} />
      <T x={L.title[0]} y={L.title[1]} s={7} a="middle" w={L.title[2]}>SYMBOLS</T>
      <T x={L.ref[0]} y={L.ref[1]} s={6.9} a="middle" w={L.ref[2]}>Ref. ISA-5.1-2009</T>
      {L.texts.map(([text, x, y, w]) => <T key={`${text}${y}`} x={x} y={y} s={L.s} w={w}>{text}</T>)}
      <Circle cx={L.circle[0]} cy={L.circle[1]} r={L.circle[2]} />
      <ellipse cx={L.tx.cx} cy={L.tx.cy} rx={L.tx.rx} ry={L.tx.ry} fill="#fff" stroke={INK} strokeWidth={LW} />
      <Ln d={`M${L.tx.cx - L.tx.rx},${L.tx.line} H${L.tx.cx + L.tx.rx}`} />
      <T x={L.tx.cx} y={L.tx.base} s={L.tx.s} a="middle">?T</T>
      <rect x={L.dcs.x} y={L.dcs.y} width={L.dcs.w} height={L.dcs.h} fill="#fff" stroke={INK} strokeWidth={LW} />
      <circle cx={L.dcs.x + L.dcs.w / 2} cy={L.dcs.y + L.dcs.h / 2} r={Math.min(L.dcs.w, L.dcs.h) / 2} fill="none" stroke={INK} strokeWidth={LW} />
      <Ln d={`M${L.dcs.x},${L.dcs.line} H${L.dcs.x + L.dcs.w}`} />
      <T x={L.dcs.x + L.dcs.w / 2} y={L.dcs.ab} s={L.dcs.s} a="middle">?AB</T>
      <T x={L.dcs.x + L.dcs.w / 2} y={L.dcs.xx} s={L.dcs.s} a="middle">?XX</T>
      <Interlock cx={L.ilk.cx} cy={L.ilk.cy} hw={L.ilk.hw} hh={L.ilk.hh} base={L.ilk.base} s={L.ilk.s} />
      <SolenoidValve cx={L.nc.cx} cy={L.nc.cy} hw={L.nc.hw} hh={L.nc.hh} box={{ x: L.nc.box[0], y: L.nc.box[1], w: L.nc.box[2], h: L.nc.box[3] }} />
      <T x={L.nc.label[0]} y={L.nc.label[1]} s={L.nc.s} a="middle">NC</T>
      <DiaphragmValve cx={L.fc.cx} cy={L.fc.cy} hw={L.fc.hw} hh={L.fc.hh} domeY={L.fc.dome} rx={L.fc.rx} ry={L.fc.ry} />
      <T x={L.fc.label[0]} y={L.fc.label[1]} s={L.fc.s} a="middle">FC</T>
      <Sig d={`M${L.dash[0]},${L.dash[2]} H${L.dash[1]}`} />
    </g>
  )
}

/** 7009-PID01, PLANT_AREA_A (course page 62). */
function Pid01(): JSX.Element {
  return (
    <g data-drawing="7009-PID01">
      <EmersonBlock id="pid01-emerson" spec={EMERSON_A} />
      <Ln d="M300,106.05 H759.15 M300,106.05 V149.25 H655.2 M300,122.65 H417.6 M300,132.7 H417.6 M384,122.65 V149.25 M417.6,106.05 V149.25 M558.25,106.05 V149.25" />
      <T x={358.55} y={111.8} s={7} a="middle" w={36.5}>EMERSON</T>
      <T x={358.65} y={121} s={6.9} a="middle" w={82.3}>EDUCATIONAL SERVICES</T>
      <T x={341.9} y={129.6} s={6.9} a="middle" w={62.6}>DRAWING NUMBER</T>
      <T x={399.7} y={129.6} s={6.9} a="middle" w={13.2}>REV.</T>
      <T x={341.4} y={142.6} s={6.8} a="middle" w={34.4}>7009-PID01</T>
      <T x={400.45} y={142.6} s={6.9} a="middle">C</T>
      <T x={420.7} y={114.7} s={6.7} w={41.8}>INTERLOCKS</T>
      <Ln d="M420.5,115.45 H463.4" />
      <Interlock cx={427.6} cy={124.9} hw={6.1} hh={5.9} base={127.9} s={6} />
      <T x={432.6} y={124.1} s={6.3} w={6}>01</T>
      <T x={447.6} y={122.6} s={7} w={79.9}>LOW LEVEL S/D MTR-102</T>
      <Interlock cx={427.75} cy={142} hw={6} hh={5.9} base={144.7} s={6} />
      <T x={432.7} y={140.2} s={6.3} w={6}>02</T>
      <T x={447.1} y={142.3} s={7} w={94.1}>XV-101 CLOSED S/D MTR-102</T>
      <Legend spec={LEGEND_A} />

      {/* Tank T-101 with its sight glass */}
      <Tank l={268.2} r={350.4} top={203.2} bottom={358.7} apexTop={192.9} apexBottom={368.5} />
      <rect x={328.8} y={210} width={13.5} height={120.3} fill="#fff" stroke={INK} strokeWidth={LW} />
      <Ln d="M318.7,210.1 L328.8,219.9" />
      <T x={278.6} y={208.6} s={7.45} w={48.8}>SIGHT GLASS</T>
      <T x={301.1} y={259} s={7.8} a="middle" w={18}>T-101</T>

      {/* TI-101 temperature indication from TT-1 (high alarm) */}
      <Ln d="M262.89,270.95 H268.2" />
      <Sig d="M229.65,270.95 H244.61" />
      <Dcs x={210.7} y={261.6} w={18.95} h={18.75} line={270.95} top="TI" topBase={269.5} bottom="101" bottomBase={277.2} />
      <T x={202.1} y={266.6} s={7}>H</T>
      <Transmitter cx={253.75} cy={270.87} r={9.14} line={270.95} tag="TT-1" base={277.7} s={6.3} />

      {/* LT-1 level transmitter, LI-101 indication (H/L), LEVEL-101 simulation output LY-1, interlock 01 */}
      <Ln d="M350.4,257.7 H365.74" />
      <Sig d="M386.6,257.7 H420.5" />
      <Sig d="M376.3,219.6 V246.95" />
      <Sig d="M376.3,267.81 V305.25 H399.1 M415.2,305.25 H431.4 V268.3" />
      <Ln d="M399.1,305.25 H415.2 M402,305.25 V316.1" />
      <Transmitter cx={376.17} cy={257.38} r={10.43} line={257.7} tag="LT-1" base={264.7} />
      <Dcs x={420.5} y={247} w={21.3} line={257.65} top="LI" topBase={256.1} bottom="101" bottomBase={263.8} tcx={430.2} />
      <T x={447.6} y={251.5} s={7}>H</T>
      <T x={448.1} y={267.4} s={6.7}>L</T>
      <Ln d="M388.8,207.15 H406.36" />
      <Dcs x={364.1} y={194.6} w={24.7} h={25} line={207.15} top="LEVEL" topBase={205.2} bottom="101" bottomBase={213.4} />
      <Bubble cx={415.97} cy={206.74} r={9.61} tag="LY-1" base={209.3} tx={415.45} s={6.7} />
      <Interlock cx={401.75} cy={324.4} hw={8.15} hh={8.3} base={327.1} s={6.4} />
      <T x={410.6} y={319.9} s={6.3} w={5.6}>01</T>

      {/* Discharge pump MTR-102: run feedback XI-2, start command ZX-2 */}
      <Pump cx={396.95} cy={458.67} r={15.1} />
      <Ln d="M309.45,368.5 V458.8 H396.95" />
      <Arrow x={396.95} y={458.8} />
      <T x={396.75} y={485.3} s={7.1} a="middle" w={13.9}>ZX-2</T>
      <Ln d="M397.1,436.13 V443.65" />
      <Bubble cx={397.16} cy={426.13} r={10} tag="XI-2" base={428.6} />
      <Sig d="M397.3,405.8 V416.13" />
      <Dcs x={386.6} y={384.5} w={21.4} h={21.3} line={395.25} top="MTR" topBase={393.6} bottom="102" bottomBase={401.3} />

      {/* Block valve XV-1 (NC, solenoid), open switch LSO-1, module XV-101 (O/C), interlock 02 */}
      <Ln d="M397.1,443.65 H473.8" />
      <Arrow x={412.4} y={443.65} />
      <Arrow x={473.8} y={443.65} />
      <Ln d="M492.8,443.6 H611.25" />
      <Arrow x={611.25} y={443.6} />
      <SolenoidValve cx={483.3} cy={443.55} hw={9.5} hh={4.75} box={{ x: 479.7, y: 431.1, w: 7.5, h: 7.2 }} letter />
      <T x={482.9} y={451.2} s={7} a="middle">NC</T>
      <T x={483.45} y={460.6} s={6.7} a="middle" w={13.7}>XV-1</T>
      <Sig d="M481.2,398.65 V431.1" />
      <Sig d="M491.25,388.35 H524.9 V405.68" />
      <Ln d="M520.4,377.3 V388.35" />
      <Ln d="M525.35,425.04 V434.4 H487.2" />
      <Dcs x={470.9} y={378} w={20.35} h={20.65} line={388.35} top="XV" topBase={386.6} bottom="101" bottomBase={394.8} />
      <T x={493.4} y={382.1} s={7} w={11.1}>O/C</T>
      <Interlock cx={520.4} cy={370.2} hw={7.3} hh={7.1} base={373.4} s={6.4} />
      <T x={528.7} y={367.7} s={6.4} w={6}>02</T>
      <Bubble cx={525.53} cy={415.36} r={9.68} tag="LSO-1" base={417.4} tx={525.3} />
      <T x={534.7} y={408.7} s={6.9}>O</T>
      <T x={534.7} y={425} s={6.9}>C</T>

      {/* Flow loop FIC-102: FY-2 to the fail-close valve, FT-2, continuing on 7009-PID02 to T-201 */}
      <DiaphragmValve cx={620.6} cy={443.5} hw={9.4} hh={4.8} domeY={436.25} rx={3.75} />
      <T x={617.5} y={453.4} s={7} a="middle" w={8.2}>FC</T>
      <Ln d="M597.33,421.69 L618.6,434.15" />
      <Bubble cx={590.47} cy={414.83} r={9.7} tag="FY-2" base={417.4} tx={590.25} s={6.9} />
      <Sig d="M619.3,387.6 V433.75" />
      <Sig d="M630.75,376.05 H668.4 V434.04" />
      <Dcs x={607.9} y={364.8} w={22.85} h={22.8} line={376.05} top="FIC" topBase={374.6} bottom="102" bottomBase={382.6} />
      <T x={596.9} y={370.1} s={6.7}>H</T>
      <T x={597.4} y={386.2} s={7}>L</T>
      <Ln d="M630,443.6 H710.65" />
      <Arrow x={710.65} y={443.6} />
      <Transmitter cx={668.06} cy={443.49} r={9.45} line={443.6} tag="FT-2" base={450.5} s={5.9} />
      <OffPage x={710.65} y={439.2} w={44.65} h={8.85} tip={4.1} label="7009-PID02" lx={734.65} base={445.9} lw={38.9} s={7.2} />
      <T x={732} y={455} s={7.5} a="middle" w={17.8}>T-201</T>
    </g>
  )
}

/** 7009-PID02, PLANT_AREA_B (course page 63). */
function Pid02(): JSX.Element {
  return (
    <g data-drawing="7009-PID02">
      <EmersonBlock id="pid02-emerson" spec={EMERSON_B} />
      <Ln d="M313.45,114.25 H750 M313.45,114.25 V155.5 H651.35 M313.45,130.35 H424.8 M313.45,139.65 H424.8 M393.15,130.35 V155.5 M424.8,114.25 V155.5 M533.25,114.25 V155.5" />
      <T x={369} y={119.8} s={7} a="middle" w={34.8}>EMERSON</T>
      <T x={369.15} y={128.4} s={6.8} a="middle" w={78.7}>EDUCATIONAL SERVICES</T>
      <T x={353.4} y={136.6} s={6.8} a="middle" w={59.8}>DRAWING NUMBER</T>
      <T x={408.35} y={136.6} s={6.8} a="middle" w={12.7}>REV.</T>
      <T x={353} y={149.3} s={6.9} a="middle" w={33.6}>7009-PID02</T>
      <T x={408.95} y={149.3} s={7} a="middle">B</T>
      <Legend spec={LEGEND_B} />

      {/* Feed from 7009-PID01: FIC-102 fail-close valve and FT-2 into T-201 */}
      <OffPage x={214.8} y={275.75} w={37} h={8.65} tip={3.7} label="7009-PID01" lx={234.75} base={282.2} lw={37.1} s={7} />
      <Ln d="M255.5,279.95 H269.4" />
      <Arrow x={269.4} y={279.95} />
      <DiaphragmValve cx={278.5} cy={279.8} hw={9.1} hh={4.8} domeY={269.9} rx={3.6} />
      <T x={279.25} y={293} s={7} a="middle" w={7.9}>FC</T>
      <Ln d="M287.6,279.95 H345.15" />
      <Arrow x={345.15} y={279.95} />
      <Transmitter cx={317.21} cy={279.73} r={8.85} line={279.95} tag="FT-2" base={286.3} s={5.9} />
      <Sig d="M277.6,267.4 V231.35 H286.1 M304.35,231.35 H316.8 V270.88" />
      <Dcs x={286.1} y={222} w={18.25} h={18} line={231.35} top="FIC" topBase={229.7} bottom="102" bottomBase={237.4} />

      {/* Tank T-201 with its sight glass */}
      <Tank l={345.15} r={423.15} top={246} bottom={373.9} apexTop={236.4} apexBottom={383.1} />
      <rect x={402.2} y={252.4} width={12.75} height={114.8} fill="#fff" stroke={INK} strokeWidth={LW} />
      <Ln d="M392.6,252.3 L402.2,262" />
      <T x={353} y={251} s={7} w={46.4}>SIGHT GLASS</T>
      <T x={376.05} y={299} s={7} a="middle" w={17.3}>T-201</T>

      {/* Level 201 LEV, cascade master LIC-20X (H/L) to flow loop FIC-20X (L) */}
      <Ln d="M423.15,312 H435.28" />
      <Transmitter cx={444.4} cy={311.71} r={9.12} line={312} top="201" topBase={310.3} tag="LEV" base={317.8} s={6.4} />
      <Sig d="M444.4,302.59 V272.15 H505.2 M523.45,272.15 H622.95 V392.9" />
      <Dcs x={505.2} y={262.8} w={18.25} h={18.45} line={272.15} top="LIC" topBase={270.2} bottom="20X" bottomBase={278.2} />
      <T x={528.5} y={266.2} s={7.1}>H</T>
      <T x={529} y={281.5} s={7}>L</T>
      <Sig d="M614.2,402 H581.9 V448.93 M622.95,410.65 V448.8" />
      <Dcs x={614.2} y={392.9} w={17.75} h={17.75} line={402} top="FIC" topBase={400.3} bottom="20X" bottomBase={407.8} />
      <T x={635.3} y={413.5} s={7}>L</T>

      {/* Discharge pump MTR-203: run feedback XI-3, start command ZX-3; FT-X and the fail-close valve */}
      <Pump cx={469.89} cy={472.59} r={14.29} />
      <Ln d="M384.15,383.1 V472.45 H469.89" />
      <Arrow x={469.89} y={472.45} />
      <T x={469.7} y={497} s={7} a="middle" w={13.4}>ZX-3</T>
      <Ln d="M469.95,452.48 V458.55" />
      <Bubble cx={469.91} cy={444.58} r={7.9} tag="XI-3" base={446.9} tx={469.65} s={6.4} />
      <Sig d="M469.8,423.15 V436.68" />
      <Dcs x={460.3} y={404.4} w={18.25} h={18.75} line={414} top="MTR" topBase={412.1} bottom="203" bottomBase={419.8} s={6.4} />
      <Ln d="M469.95,458.55 H725.8" />
      <Arrow x={483.3} y={458.55} />
      <Arrow x={571.99} y={458.55} />
      <Arrow x={613.2} y={458.55} />
      <Arrow x={725.8} y={458.55} />
      <Transmitter cx={581.24} cy={458.18} r={9.25} line={458.55} tag="FT-X" base={464.9} s={5.9} />
      <DiaphragmValve cx={622.55} cy={458.45} hw={9.35} hh={4.3} domeY={451.3} rx={3.6} />
      <T x={622.45} y={467} s={7} a="middle" w={7.9}>FC</T>
    </g>
  )
}

export const PID_SHEETS: Record<PidArea, { area: string; drawing: string; rev: string; page: number }> = {
  A: { area: 'PLANT_AREA_A', drawing: '7009-PID01', rev: 'C', page: 62 },
  B: { area: 'PLANT_AREA_B', drawing: '7009-PID02', rev: 'B', page: 63 }
}

/** One P&ID sheet as an SVG that scales to its container. */
export function Course7009Pid({ area, className = 'c7009-pid-svg' }: { area: PidArea; className?: string }): JSX.Element {
  const sheet = PID_SHEETS[area]
  return (
    <svg viewBox={VIEW} className={className} preserveAspectRatio="xMidYMid meet" role="img"
      aria-label={`The Simulated Process – ${sheet.area}, drawing ${sheet.drawing} rev ${sheet.rev}`}>
      <rect x={186} y={98} width={580} height={404} fill="#fff" />
      {area === 'A' ? <Pid01 /> : <Dash.Provider value={DASH_B}><Pid02 /></Dash.Provider>}
    </svg>
  )
}

let lastArea: PidArea = 'A'

/** Chooses the drawing the viewer opens with next (the Workshops page's Open button on the PLANT_AREA_B reading step). */
export function requestPidArea(area: PidArea): void {
  lastArea = area
}

/** The two drawings with PLANT_AREA_A / PLANT_AREA_B tabs, titled like the course slides. */
export function Course7009PidViewer({ compact = false }: { compact?: boolean }): JSX.Element {
  const [area, setAreaState] = useState<PidArea>(lastArea)
  const setArea = (a: PidArea): void => { lastArea = a; setAreaState(a) }
  const sheet = PID_SHEETS[area]
  return (
    <div className={'c7009-pid' + (compact ? ' compact' : '')}>
      <div className="c7009-pid-head">
        <h2 className="c7009-pid-title">The Simulated Process – {sheet.area}</h2>
        <div className="c7009-pid-tabs" role="tablist" aria-label="Plant area drawing">
          {(['A', 'B'] as PidArea[]).map(a => (
            <button key={a} role="tab" aria-selected={a === area} className={'c7009-pid-tab' + (a === area ? ' on' : '')}
              onClick={() => setArea(a)}>{PID_SHEETS[a].area} · {PID_SHEETS[a].drawing}</button>
          ))}
        </div>
        <span className="c7009-pid-ref">Course 7009 p {sheet.page} · Rev {sheet.rev}</span>
      </div>
      <div className="c7009-pid-sheet"><Course7009Pid area={area} /></div>
    </div>
  )
}

/** Class 7009 home display: the Module 2 P&IDs of PLANT_AREA_A and PLANT_AREA_B. */
export function Course7009ProcessHome(): JSX.Element {
  return (
    <div className="plant-diagram c7009-home" data-display="7009 Simulated Process" aria-label="Simulated Process (Course 7009 P&IDs)">
      <Course7009PidViewer />
    </div>
  )
}
