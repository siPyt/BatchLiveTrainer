import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useStore } from '../engine/store'
import type { AnyModule } from '../engine/types'
import { useUi } from '../ui/uiStore'
import {
  ClassicBackground, ClassicControlValve, ClassicFlag, ClassicLabel, ClassicNavButton, ClassicPipe, ClassicPump,
  ClassicSanitaryValve, ClassicTank, ClassicTitle, PALE_BORDER, PALE_EQUIP, PALE_GREEN, PALE_PIPE, PALE_RED, PALE_TEXT
} from '../components/ClassicGraphics'
import { fmt } from '../utils/format'
import { Course7009Pid, PID_SHEETS, type PidArea } from './Course7009Pids'

/**
 * Course 7009 operator graphics of the simulated process, built from the Module 2 P&IDs (7009-PID01 for
 * PLANT_AREA_A, 7009-PID02 for PLANT_AREA_B) with the same classic DeltaV Operate primitives as the Course 7016
 * Process picture. Every device on the drawings is on its picture. A dynamo goes live once its control module
 * exists and has been downloaded; until then its values read ???? and it has no faceplate.
 */

const W = 1040
const H = 640
/** The picture never spreads wider than this width-to-height ratio. */
const MAX_ASPECT = 3.2
const PIPE = 1.3
const IO_TEXT = '#4a5a68'
const NA = '????'

/** Course 7009 module and first page of the workshop that creates each module. */
const CREATED_ON: Record<string, [number, number]> = {
  'XV-101': [3, 118], 'LEVEL-101': [4, 165], 'LI-101': [4, 173], 'TI-101': [4, 221], 'MTR-102': [6, 248], 'FIC-102': [7, 270],
  'MTR-203': [9, 336], 'FIC-20X': [9, 348], 'LIC-20X': [9, 377]
}

interface Live { m?: AnyModule; live: boolean; why: string }

const notDownloaded = (m: AnyModule): boolean => (m as { downloaded?: boolean }).downloaded === false

function useLive(tag: string): Live {
  const m = useStore(s => s.modules[tag])
  const [module, page] = CREATED_ON[tag]
  if (!m) return { live: false, why: `${tag} has not been created yet (Course 7009 Module ${module} workshop, p ${page})` }
  if (notDownloaded(m)) return { m, live: false, why: `${tag} has not been downloaded yet` }
  return { m, live: true, why: `${tag}: ${m.description}` }
}

const ALARM_WORDS: [string, string][] = [['HI_HI', 'HIHI'], ['LO_LO', 'LOLO'], ['HI', 'HIGH'], ['LO', 'LOW']]

/** The highest active limit alarm of a module as the course's alarm datalink words it (HIGH, LOW, ...). */
function useAlarmWord(tag: string): string {
  return useStore(s => ALARM_WORDS.find(([type]) => s.alarms.some(a => a.moduleTag === tag && a.active && a.type === type))?.[1] ?? '')
}

/** Tank fill in percent of the level indicator's PV range. */
function useLevel(tag: string): number {
  return useStore(s => {
    const m = s.modules[tag]
    if (!m || notDownloaded(m) || (m.type !== 'AI' && m.type !== 'PID') || m.pvBad || m.pvMax <= m.pvMin) return 0
    return ((m.pv - m.pvMin) / (m.pvMax - m.pvMin)) * 100
  })
}

function IoText({ x, y, text }: { x: number; y: number; text: string }): JSX.Element {
  return <text x={x} y={y} fill={IO_TEXT} fontSize={7.5} textAnchor="middle" fontFamily="'Segoe UI', sans-serif">{text}</text>
}

/** Flat gray data box in the 7016 ClassicReadout style: tag and mode, then one row per parameter. */
function DataBox({ tag, x, y, w = 112, rows, mode, state, alarm, alarmAbove = false, io }: {
  tag: string; x: number; y: number; w?: number; rows: [string, string][]; mode?: string; state: Live; alarm?: string; alarmAbove?: boolean; io?: string
}): JSX.Element {
  const openFaceplate = useUi(s => s.openFaceplate)
  const h = rows.length === 1 ? 24 : 24 + rows.length * 10
  return (
    <g data-dynamo={tag} data-live={state.live ? 'yes' : 'no'} style={{ cursor: state.live ? 'pointer' : 'default' }}
      onClick={state.live ? () => openFaceplate(tag) : undefined}>
      <title>{state.why}</title>
      <rect x={x} y={y} width={w} height={h} fill="#eceeef" stroke="#6b7680" strokeWidth={1} />
      <text x={x + 4} y={y + 10} fill={PALE_TEXT} fontSize={8.5} fontWeight={700}>{tag}</text>
      {mode && <text x={x + w - 4} y={y + 10} fill="#1f5fa8" fontSize={8} fontWeight={700} textAnchor="end">{mode}</text>}
      {rows.map(([k, v], i) => <g key={k}>
        <text x={x + 4} y={y + 21 + i * 10} fill="#3a4550" fontSize={8}>{k}</text>
        <text x={x + w - 4} y={y + 21 + i * 10} fill={PALE_TEXT} fontSize={8} fontWeight={700} textAnchor="end">{v}</text>
      </g>)}
      {alarm && <text data-alarm={tag} x={alarmAbove ? x + w : x + w + 5} y={alarmAbove ? y - 4 : y + 12} fill={PALE_RED} fontSize={9} fontWeight={800}
        textAnchor={alarmAbove ? 'end' : 'start'}>{alarm}</text>}
      {io && <text x={x + 2} y={y + h + 10} fill={IO_TEXT} fontSize={7.5}>{io}</text>}
    </g>
  )
}

const withUnit = (v: string, unit: string): string => (unit ? `${v} ${unit}` : v)

function AnalogIndicator({ tag, x, y, w = 104, alarmAbove }: { tag: string; x: number; y: number; w?: number; alarmAbove?: boolean }): JSX.Element {
  const state = useLive(tag)
  const alarm = useAlarmWord(tag)
  const ai = state.live && state.m?.type === 'AI' ? state.m : undefined
  return <DataBox tag={tag} x={x} y={y} w={w} state={state} alarm={ai ? alarm : ''} alarmAbove={alarmAbove}
    rows={[['PV', ai && !ai.pvBad ? withUnit(fmt(ai.pv, ai.decimals), ai.unit) : NA]]} />
}

/** LEVEL-101: the analog output that simulates the T-101 level (CAS_SP drives AO1, AO1 drives LY-1). */
function AnalogOutput({ tag, x, y, w = 104, io }: { tag: string; x: number; y: number; w?: number; io: string }): JSX.Element {
  const state = useLive(tag)
  const ao = state.live && state.m?.type === 'AO' ? state.m : undefined
  const cas = ao ? ao.parameters[ao.casParameter ?? 'CAS_SP']?.value ?? ao.sp : undefined
  return <DataBox tag={tag} x={x} y={y} w={w} state={state} mode={ao?.actualMode} io={io}
    rows={[['CAS_SP', ao && cas !== undefined ? fmt(cas, ao.decimals) : NA], ['OUT', ao && !ao.bad ? `${fmt(ao.out, 1)} %` : NA]]} />
}

function PidLoop({ tag, x, y, w = 112 }: { tag: string; x: number; y: number; w?: number }): JSX.Element {
  const state = useLive(tag)
  const alarm = useAlarmWord(tag)
  const pid = state.live && state.m?.type === 'PID' ? state.m : undefined
  return <DataBox tag={tag} x={x} y={y} w={w} state={state} mode={pid?.actualMode} alarm={pid ? alarm : ''}
    rows={[
      ['PV', pid ? withUnit(fmt(pid.pv, pid.decimals), pid.unit) : NA],
      ['SP', pid ? withUnit(fmt(pid.sp, pid.decimals), pid.unit) : NA],
      ['OUT', pid ? `${fmt(pid.out, 1)} %` : NA]
    ]} />
}

/** A device whose module is not live yet: drawn de-energized, with no faceplate and a tooltip that says why. */
function NotLive({ why, box, children }: { why: string; box: [number, number, number, number]; children: ReactNode }): JSX.Element {
  return (
    <g data-not-live="">
      <g pointerEvents="none">{children}</g>
      <rect x={box[0]} y={box[1]} width={box[2]} height={box[3]} fill="transparent"><title>{why}</title></rect>
    </g>
  )
}

/** XV-101: on/off solenoid valve dynamo; colored by the open limit switch feedback (DI1/PV_D from LSO-1). */
function OnOffValve({ tag, x, y, io }: { tag: string; x: number; y: number; io: string }): JSX.Element {
  const { m, live, why } = useLive(tag)
  const open = live && !!m && (m.type === 'DI' || m.type === 'DO' ? m.state : m.type === 'VALVE' && m.open)
  const valve = <ClassicSanitaryValve x={x} y={y} open={open} tag={live ? tag : undefined} label={tag} mode="" />
  return <g data-device={tag}>
    {live ? valve : <NotLive why={why} box={[x - 23, y - 20, 46, 54]}>{valve}</NotLive>}
    <IoText x={x} y={y + 41} text={io} />
  </g>
}

/** Fail-close control valve dynamo; the bar under it is the loop's OUT. */
function ControlValve({ tag, x, y, io }: { tag: string; x: number; y: number; io?: string }): JSX.Element {
  const { m, live, why } = useLive(tag)
  const position = live && m && (m.type === 'PID' || m.type === 'AO') ? m.out : 0
  const valve = <ClassicControlValve x={x} y={y} position={position} tag={live ? tag : ''} label={tag} />
  return <g data-device={tag}>
    {live ? valve : <NotLive why={why} box={[x - 12, y - 18, 24, 48]}>{valve}</NotLive>}
    {io && <IoText x={x} y={y + 38} text={io} />}
  </g>
}

function Pump({ tag, x, y, io }: { tag: string; x: number; y: number; io: string }): JSX.Element {
  const { m, live, why } = useLive(tag)
  const running = live && m?.type === 'MOTOR' && m.running
  const pump = <ClassicPump x={x} y={y} running={running} tag={live ? tag : ''} label={tag} discharge="right" />
  return <g data-device={tag}>
    {live ? pump : <NotLive why={why} box={[x - 12, y - 16, 28, 48]}>{pump}</NotLive>}
    <IoText x={x} y={y + 39} text={io} />
  </g>
}

/** In-line flow transmitter (a field device; its signal is the flow loop's IO_IN). */
function FlowTransmitter({ x, y, tag, loop }: { x: number; y: number; tag: string; loop: string }): JSX.Element {
  return (
    <g data-device={tag}>
      <title>{`${tag}: flow transmitter (field device) - the PV of ${loop}`}</title>
      <line x1={x} y1={y - 6} x2={x} y2={y - 12} stroke={PALE_BORDER} strokeWidth={1.2} />
      <circle cx={x} cy={y - 18} r={6} fill="#eef1f3" stroke={PALE_BORDER} strokeWidth={1.2} />
      <rect x={x - 8} y={y - 6} width={16} height={12} rx={2} fill={PALE_EQUIP} stroke={PALE_BORDER} strokeWidth={1.2} />
      <ClassicLabel x={x} y={y + 19} text={tag} />
    </g>
  )
}

/** Transmitter nozzle on a tank wall, run to its indicator's data box. */
function WallTransmitter({ x1, x2, y, tag }: { x1: number; x2: number; y: number; tag: string }): JSX.Element {
  return (
    <g data-device={tag}>
      <title>{`${tag}: transmitter (field device)`}</title>
      <line x1={x1} y1={y} x2={x2} y2={y} stroke={PALE_BORDER} strokeWidth={1.2} />
      <circle cx={x1 + (x2 > x1 ? 5 : -5)} cy={y} r={3} fill="#eef1f3" stroke={PALE_BORDER} strokeWidth={1} />
      <IoText x={(x1 + x2) / 2} y={y - 5} text={tag} />
    </g>
  )
}

type InterlockState = 'OK' | 'TRIP' | '????'

/** MTR-102 interlock conditions (Course 7009 p 251): CND1 XV-101 is closed, CND2 Tank101 level is < 50. */
function useInterlock(n: '01' | '02'): InterlockState {
  return useStore(s => {
    const mtr = s.modules['MTR-102']
    if (!mtr || notDownloaded(mtr)) return '????'
    if (n === '02') { const xv = s.modules['XV-101']; return xv?.type === 'DI' && xv.state ? 'OK' : 'TRIP' }
    const li = s.modules['LI-101']
    return li?.type === 'AI' && !li.pvBad && li.pv >= 50 ? 'OK' : 'TRIP'
  })
}

function Interlock({ x, y, n, what }: { x: number; y: number; n: '01' | '02'; what: string }): JSX.Element {
  const state = useInterlock(n)
  const color = state === 'TRIP' ? PALE_RED : state === 'OK' ? PALE_GREEN : PALE_BORDER
  const s = 10
  return (
    <g data-interlock={n} data-state={state}>
      <title>{`Interlock ${n}: ${what} shuts down MTR-102 (MTR-102 interlock condition, Course 7009 Module 6, p 251)${state === '????' ? ' - MTR-102 has not been created yet' : ''}`}</title>
      <polygon points={`${x},${y - s} ${x + s},${y} ${x},${y + s} ${x - s},${y}`} fill="#eef1f3" stroke={color} strokeWidth={1.5} />
      <text x={x} y={y + 3.5} fill={PALE_TEXT} fontSize={9} fontWeight={800} textAnchor="middle">I</text>
      <text x={x + s + 1} y={y - s + 3} fill={PALE_TEXT} fontSize={8}>{n}</text>
      <text x={x + s + 16} y={y - 1} fill={PALE_TEXT} fontSize={8.5} fontWeight={700}>{what}</text>
      <text x={x + s + 16} y={y + 10} fill="#3a4550" fontSize={8}>S/D MTR-102 <tspan fill={color} fontWeight={800}>{state}</tspan></text>
    </g>
  )
}

/** Off-page connector to the other plant area; click it to go there. */
function OffPage({ x, y, text, area, onClick }: { x: number; y: number; text: string; area: string; onClick: () => void }): JSX.Element {
  return (
    <g data-offpage={area} style={{ cursor: 'pointer' }} onClick={onClick}>
      <title>{`Open the ${area} graphic`}</title>
      <ClassicFlag x={x} y={y} w={86} text={text} />
      <ClassicLabel x={x + 43} y={y + 33} text={area} />
    </g>
  )
}

type Scale = (v: number) => number

/** PLANT_AREA_A (7009-PID01): T-101, its level and temperature, discharge pump, block valve and FIC-102 to T-201. */
function AreaA({ X, onArea }: { X: Scale; onArea: (a: PidArea) => void }): JSX.Element {
  const level = useLevel('LI-101')
  const tx = X(250)
  const line = 470
  return (
    <g>
      <ClassicLabel x={tx} y={108} text="T-101" />
      <ClassicTank x={tx - 65} y={120} w={130} h={250} level={level} label="" />
      <WallTransmitter x1={tx - 65} x2={tx - 99} y={190} tag="TT-1" />
      <AnalogIndicator tag="TI-101" x={tx - 195} y={178} w={96} alarmAbove />
      <AnalogOutput tag="LEVEL-101" x={tx + 105} y={118} io="IO_OUT  LY-1" />
      <WallTransmitter x1={tx + 65} x2={tx + 105} y={210} tag="LT-1" />
      <AnalogIndicator tag="LI-101" x={tx + 105} y={198} />
      <Interlock x={tx + 118} y={262} n="01" what="LOW LEVEL (LI-101 < 50)" />

      <ClassicPipe d={`M${tx},370 V${line} H${X(380) - 10}`} width={PIPE} />
      <ClassicPipe d={`M${X(380) + 10},${line} H${X(905)}`} width={PIPE} />
      <Pump tag="MTR-102" x={X(380)} y={line} io="XI-2 · ZX-2" />
      <Interlock x={X(540)} y={414} n="02" what="XV-101 CLOSED" />
      <OnOffValve tag="XV-101" x={X(540)} y={line} io="XV-1 · LSO-1" />
      <PidLoop tag="FIC-102" x={X(720) - 56} y={380} />
      <ControlValve tag="FIC-102" x={X(720)} y={line} io="FY-2" />
      <FlowTransmitter x={X(830)} y={line} tag="FT-2" loop="FIC-102" />
      <OffPage x={X(905)} y={line - 10} text="To T-201" area="PLANT_AREA_B" onClick={() => onArea('B')} />
    </g>
  )
}

/** PLANT_AREA_B (7009-PID02): FIC-102 into T-201, LIC-20X cascaded to FIC-20X, discharge pump MTR-203. */
function AreaB({ X, onArea }: { X: Scale; onArea: (a: PidArea) => void }): JSX.Element {
  const level = useLevel('LIC-20X')
  const tx = X(560)
  const inlet = 150
  const outlet = 530
  const end = X(1000)
  return (
    <g>
      <OffPage x={X(24)} y={inlet - 10} text="From T-101" area="PLANT_AREA_A" onClick={() => onArea('A')} />
      <ClassicPipe d={`M${X(24) + 96},${inlet} H${tx - 70}`} width={PIPE} />
      <PidLoop tag="FIC-102" x={X(220) - 56} y={64} />
      <ControlValve tag="FIC-102" x={X(220)} y={inlet} io="FY-2" />
      <FlowTransmitter x={X(340)} y={inlet} tag="FT-2" loop="FIC-102" />

      <ClassicLabel x={tx} y={98} text="T-201" />
      <ClassicTank x={tx - 70} y={110} w={140} h={270} level={level} label="" />
      <WallTransmitter x1={tx + 70} x2={tx + 110} y={240} tag="201 LEV" />
      <PidLoop tag="LIC-20X" x={tx + 110} y={213} />

      <ClassicPipe d={`M${tx},380 V${outlet} H${X(660) - 10}`} width={PIPE} />
      <ClassicPipe d={`M${X(660) + 10},${outlet} H${end}`} width={PIPE} />
      <path d={`M${end},${outlet - 5} L${end + 9},${outlet} L${end},${outlet + 5} Z`} fill={PALE_PIPE} />
      <Pump tag="MTR-203" x={X(660)} y={outlet} io="XI-3 · ZX-3" />
      <FlowTransmitter x={X(790)} y={outlet} tag="FT-X" loop="FIC-20X" />
      <PidLoop tag="FIC-20X" x={X(900) - 56} y={440} />
      <ControlValve tag="FIC-20X" x={X(900)} y={outlet} />
    </g>
  )
}

function AreaPicture({ area, onArea, onPid }: { area: PidArea; onArea: (a: PidArea) => void; onPid: () => void }): JSX.Element {
  const svg = useRef<SVGSVGElement>(null)
  const [aspect, setAspect] = useState(W / H)
  useEffect(() => {
    const el = svg.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(() => {
      const r = el.getBoundingClientRect()
      if (r.width > 0 && r.height > 0) setAspect(r.width / r.height)
    })
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  // A window wider than the picture spreads the equipment apart, equally left and right; symbols keep their size.
  const width = Math.min(Math.max(W, H * aspect), H * MAX_ASPECT)
  const f = width / W
  const X = (v: number): number => Math.round(v * f * 10) / 10
  const sheet = PID_SHEETS[area]
  const other = area === 'A' ? 'B' : 'A'
  return (
    <svg ref={svg} className="c7009-area-svg" width="100%" height="100%" viewBox={`0 0 ${width} ${H}`} preserveAspectRatio="xMidYMid meet"
      role="img" aria-label={`${sheet.area} process graphic`} data-area={sheet.area}>
      <ClassicBackground w={width} h={H} />
      <ClassicTitle x={width / 2} y={26} text={sheet.area} />
      <ClassicLabel x={width / 2} y={44} text={`Tank ${area === 'A' ? 'T-101' : 'T-201'} · built from drawing ${sheet.drawing} Rev ${sheet.rev}`} />
      <ClassicNavButton x={14} y={10} w={118} h={24} text={area === 'A' ? 'PLANT_AREA_B ▶' : '◀ PLANT_AREA_A'} onClick={() => onArea(other)} />
      <ClassicNavButton x={138} y={10} w={92} h={24} text={sheet.drawing} onClick={onPid} />
      {area === 'A' ? <AreaA X={X} onArea={onArea} /> : <AreaB X={X} onArea={onArea} />}
    </svg>
  )
}

export type ProcessView = 'graphic' | 'pid'
let current: { area: PidArea; view: ProcessView } = { area: 'A', view: 'graphic' }
const VIEW_EVENT = 'c7009-process-view'

/** Chooses the area (and graphic or drawing) the Simulated Process shows next - the Workshops page's Open button. */
export function requestProcessView(area: PidArea, view: ProcessView = 'graphic'): void {
  current = { area, view }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(VIEW_EVENT))
}

/** The PLANT_AREA_A / PLANT_AREA_B graphics, with each area's P&ID one button away. */
export function Course7009ProcessViewer({ compact = false }: { compact?: boolean }): JSX.Element {
  const [state, setState] = useState(current)
  useEffect(() => {
    const sync = (): void => setState(current)
    window.addEventListener(VIEW_EVENT, sync)
    return () => window.removeEventListener(VIEW_EVENT, sync)
  }, [])
  const go = (area: PidArea, view: ProcessView): void => { current = { area, view }; setState(current) }
  if (state.view === 'graphic') {
    return (
      <div className={'c7009-area' + (compact ? ' compact' : '')}>
        <AreaPicture area={state.area} onArea={a => go(a, 'graphic')} onPid={() => go(state.area, 'pid')} />
      </div>
    )
  }
  const sheet = PID_SHEETS[state.area]
  return (
    <div className={'c7009-pid' + (compact ? ' compact' : '')}>
      <div className="c7009-pid-head">
        <button className="c7009-pid-back" onClick={() => go(state.area, 'graphic')}>◀ {sheet.area} graphic</button>
        <h2 className="c7009-pid-title">Drawing {sheet.drawing} Rev {sheet.rev} – {sheet.area}</h2>
        <div className="c7009-pid-tabs" role="tablist" aria-label="P&ID drawing">
          {(['A', 'B'] as PidArea[]).map(a => (
            <button key={a} role="tab" aria-selected={a === state.area} className={'c7009-pid-tab' + (a === state.area ? ' on' : '')}
              onClick={() => go(a, 'pid')}>{PID_SHEETS[a].drawing}</button>
          ))}
        </div>
        <span className="c7009-pid-ref">Reference drawing · Course 7009 p {sheet.page}</span>
      </div>
      <div className="c7009-pid-sheet"><Course7009Pid area={state.area} /></div>
    </div>
  )
}

/** Class 7009 home display: the Simulated Process graphics of PLANT_AREA_A and PLANT_AREA_B. */
export function Course7009ProcessHome(): JSX.Element {
  return (
    <div className="plant-diagram c7009-home" data-display="7009 Simulated Process" aria-label="Simulated Process (Course 7009 PLANT_AREA_A and PLANT_AREA_B)">
      <Course7009ProcessViewer />
    </div>
  )
}
