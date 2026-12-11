import { useEffect, useRef, useState } from 'react'
import { useStore } from '../engine/store'
import { useLibrary } from '../engine/libraryStore'
import {
  useDv09Cm, assignToNode, saveModule, setFilters, studioBlockSelected, studioOnline, studioOpened
} from '../engine/dv09Cm'
import { ALARM_NAMES, ALARM_ORDER, addInputParameter, addLoopBlock, alarmMessage, connectWire, setBlockAlarm, setLoopIo, setScale, setSpLimits } from '../engine/dv09Loops'
import { analogBindingError } from '../engine/traditionalIo'
import { aoConfigurationError } from '../engine/standaloneAo'
import { moduleNameError } from '../engine/naming'
import { ENGINEERING_UNITS } from '../engine/classLibrary'
import { SimulatorDialog } from '../components/SimulatorDialog'
import { W10MessageBox, W10PickDialog } from '../components/W10Dialogs'
import { ContextMenu } from '../components/LibraryExplorer'
import { StudioCustomAlarmDialog } from './Dv09LoopStudio'
import {
  BlockIcon, Cs7Chrome, Cs7ParameterView, DND, DownloadFlow, ErrorBox, FilterDialog, IO_PALETTE, IoBrowse, ModulePropsDialog, NOT_IN_WORKSHOP,
  PALETTE_AFTER, PALETTE_BEFORE, PaletteHead, ParamSheet, channelPath, type Cs7ParamRow, type Cs7Tab
} from './Course7009ControlStudio'
import { setInputParameterProps } from '../engine/course7009M5'
import { aoOperatorError } from '../engine/moduleLifecycle'
import type { AlarmType, AnalogIndicator, AnalogOutputModule } from '../engine/types'

// Course 7009 Module 4 (slides 165 - 175): Control Studio for LEVEL-101 (New > Control Module, then Analog Output AO1 + Input
// Parameter CAS_SP wired to Cas_In) and the ANALOG-template modules LI-101 / TI-101 (AI1 with HI / LO alarms), in the same
// DeltaV look as the XV-101 studio (Course7009ControlStudio.tsx, slides 113 / 135). Scope is the workshop steps only.
// Every engine call is validated first, so problems appear in a "DeltaV Control Studio" message box (never a browser alert).
// Porting notes for other classes: COURSE-7009-PROGRESS.txt section 11.

type Sel = null | 'AO1' | 'AI1' | 'CAS_SP' | string
type Dialog =
  | { t: 'filter' } | { t: 'assign' } | { t: 'props' } | { t: 'download' } | { t: 'param' } | { t: 'customAlarm' }
  | { t: 'io' } | { t: 'scale' } | { t: 'value'; name: string } | { t: 'alarms' }
  | { t: 'paramProps'; name: string } | { t: 'paramValue'; name: string }
  | { t: 'msg'; text: string }

const SPECIAL_ITEMS = ['Input Parameter', 'Output Parameter', 'Internal Read Parameter', 'Internal Write Parameter', 'Text Box']
const CX = 305 // centre of the AO function block on the diagram canvas (fits 400px diagram unclipped)
const BLOCK_W = 168
const AO_TOP = 10 // top of the "AO" label; the block starts 15 px lower
const ROW1_Y = AO_TOP + 15 + 21 + 9 // centre of the first pin row (Cas_In)

export function Course7009AnalogStudio({ tag }: { tag: string }): JSX.Element {
  const cm = useDv09Cm(s => s.cms[tag])
  const m = useStore(s => s.modules[tag])
  const hardware = useStore(s => s.hardware)
  const liveAlarms = useStore(s => s.alarms)
  const condDefs = useStore(s => s.conditionDelayAlarms)
  const deployedTypes = useStore(s => s.customAlarmTypes.deployed)
  const controller = useLibrary(s => s.assignments[tag])
  useStore(s => s.rev)
  const [online, setOnline] = useState(false)
  const [tab, setTab] = useState<Cs7Tab>('Home')
  const [sel, setSel] = useState<Sel>(null)
  const [row, setRow] = useState<string | null>(null)
  const [onlineFilters, setOnlineFilters] = useState<string[]>(['On-line'])
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [zoom, setZoom] = useState(1)
  const [paletteOpen, setPaletteOpen] = useState('IO')
  const [dropping, setDropping] = useState(false)
  const [wiring, setWiring] = useState<string | null>(null)
  const wireDown = useRef<string | null>(null)
  const [menu, setMenu] = useState<{ x: number; y: number; kind: 'block' | 'alarms'; block?: string } | null>(null)
  useEffect(() => { studioOpened(tag) }, [tag])
  useEffect(() => {
    if (!menu) return
    const close = (): void => setMenu(null)
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [menu])
  if (!cm) return <div className="display studio"><div className="exp-empty">{tag} was not found.</div></div>

  const ao = m?.type === 'AO' ? m as AnalogOutputModule : undefined
  const ai = m?.type === 'AI' ? m as AnalogIndicator : undefined
  const blockName = ao ? 'AO1' : ai ? 'AI1' : null
  const binding = hardware.analogBindings?.[tag]
  const ioDst = ao ? binding?.output ?? '' : binding?.input ?? ''
  const params = ao ? cm.params ?? [] : []
  const wired = ao ? cm.wires?.find(w => w.to === 'AO1.CAS_IN')?.from : undefined
  const running = !!(ao ?? ai) && (ao ?? ai)!.downloaded !== false && cm.deployed !== undefined
  const filters = online ? onlineFilters : cm.filters
  const title = online ? `[${cm.area}/${tag} [On-Line Mode ] ${running ? 'Running' : 'Not Downloaded'}] - Control Studio` : `[${cm.area}/${tag}] - Control Studio`
  const show = (text: string): void => setDialog({ t: 'msg', text })
  const select = (s: Sel): void => { setSel(s); setRow(null); if (online && s) studioBlockSelected(tag, s) }
  const goOnline = (value: boolean): void => { setOnline(value); setSel(null); setRow(null); setWiring(null); setTab(value ? 'On-Line' : 'Home'); if (value) studioOnline(tag) }
  const save = (): void => { const e = saveModule(tag); if (e) show(e) }

  const dropItem = (label: string): void => {
    setDropping(false)
    if (online) return show('Switch to Edit mode (Diagram Mode > Edit) before changing the diagram.')
    if (label === 'Input Parameter') {
      if (!ao) return show('Input parameters are added to a module with an Analog Output block (LEVEL-101 Step 3).')
      return setDialog({ t: 'param' })
    }
    if (label === 'Analog Output' || label === 'Analog Input') {
      if (m) return show(`${tag} already contains the ${blockName} block.`)
      const e = addLoopBlock(tag, label === 'Analog Output' ? 'AO' : 'AI')
      if (e) show(e); else select(label === 'Analog Output' ? 'AO1' : 'AI1')
      return
    }
    show(`${label} is not used in this workshop.${m ? '' : ' LEVEL-101 Step 1 adds an Analog Output function block from the IO palette.'}`)
  }
  const finishWire = (to: string): void => {
    const from = wiring
    setWiring(null)
    if (!from) return
    if (to !== 'AO1.CAS_IN') return show(`${to.split('.')[1]} is not an input that can be wired here; connect ${from} to Cas_In.`)
    const e = connectWire(tag, from, to)
    if (e) show(e)
  }

  // ---- Parameter View rows ------------------------------------------------------------------------------------------------
  const num = (n: number | undefined, d = 1): string => (n === undefined || !Number.isFinite(n) ? '' : n.toFixed(d))
  const good = (bad?: boolean): string => (bad ? 'Bad:NonSpecific:NotLimited' : 'GoodCascade:NonSpecific:NotLimited')
  const scale = (x: AnalogOutputModule | AnalogIndicator): string => `${x.pvMin} - ${x.pvMax} ${x.unit}`
  let rows: Cs7ParamRow[] = []
  if (sel === 'AO1' && ao) {
    rows = [
      { name: 'BKCAL_OUT', groups: ['Connectors', 'On-line'], edit: '0', live: num(ao.sp), status: good(ao.bad) },
      { name: 'CAS_IN', groups: ['Connectors'], edit: '0', live: num(ao.sp), status: good(ao.bad) },
      { name: 'IO_OPTS', groups: ['Quick Configuration', 'Advanced Configuration'], edit: '', live: '' },
      { name: 'IO_OUT', groups: ['Quick Configuration', 'I/O References'], edit: ioDst ? `${ioDst}/OUT` : '', live: ioDst ? `${ioDst}/OUT` : '' },
      { name: 'MODE', groups: ['Common Configuration'], edit: 'Cascade', live: ao.actualMode ?? '' },
      { name: 'OUT', groups: ['Connectors', 'On-line'], edit: '0', live: num(ao.out), status: good(ao.bad) },
      { name: 'PV', groups: ['On-line'], edit: '0', live: num(ao.pv), status: good(ao.bad) },
      { name: 'PV_SCALE', groups: ['Quick Configuration', 'Common Configuration'], edit: scale(ao), live: scale(ao) },
      { name: 'SP', groups: ['On-line'], edit: '0', live: num(ao.sp), status: good(ao.bad) },
      { name: 'SP_HI_LIM', groups: ['Quick Configuration', 'Common Configuration'], edit: String(ao.spHigh), live: String(ao.spHigh) },
      { name: 'SP_LO_LIM', groups: ['Quick Configuration', 'Common Configuration'], edit: String(ao.spLow), live: String(ao.spLow) }
    ]
  } else if (sel === 'AI1' && ai) {
    const lim = (t: AlarmType): string => String(ai.alarms.find(a => a.type === t)?.limit ?? '')
    rows = [
      { name: 'FIELD_VAL', groups: ['On-line'], edit: '0', live: num(ai.pv), status: good(ai.pvBad) },
      { name: 'HI_HI_LIM', groups: ['Common Configuration'], edit: lim('HI_HI'), live: lim('HI_HI') },
      { name: 'HI_LIM', groups: ['Quick Configuration', 'Common Configuration'], edit: lim('HI'), live: lim('HI') },
      { name: 'IO_IN', groups: ['Quick Configuration', 'I/O References'], edit: ioDst ? `${ioDst}/FIELD_VAL` : '', live: ioDst ? `${ioDst}/FIELD_VAL` : '' },
      { name: 'IO_OPTS', groups: ['Quick Configuration', 'Advanced Configuration'], edit: '', live: '' },
      { name: 'LO_LIM', groups: ['Quick Configuration', 'Common Configuration'], edit: lim('LO'), live: lim('LO') },
      { name: 'LO_LO_LIM', groups: ['Common Configuration'], edit: lim('LO_LO'), live: lim('LO_LO') },
      { name: 'MODE', groups: ['Common Configuration'], edit: 'Auto', live: 'Auto' },
      { name: 'OUT', groups: ['Connectors', 'On-line'], edit: '0', live: num(ai.pv), status: good(ai.pvBad) },
      { name: 'OUT_SCALE', groups: ['Quick Configuration', 'Common Configuration'], edit: scale(ai), live: scale(ai) },
      { name: 'PV', groups: ['On-line'], edit: '0', live: num(ai.pv), status: good(ai.pvBad) },
      { name: 'SIMULATE_IN', groups: ['Connectors'], edit: '', live: '' }
    ]
  } else if (sel && ao?.parameters[sel]) {
    rows = [{ name: 'CV', groups: ['Common Configuration', 'On-line'], edit: String(params.find(p => p.name === sel)?.value ?? 0), live: num(ao.parameters[sel].value) }]
  } else {
    rows = [
      ...params.map(p => ({ name: p.name, groups: ['Common Configuration', 'On-line'], edit: String(p.value ?? 0), live: num(ao?.parameters[p.name]?.value) })),
      { name: 'BAD_ACTIVE', groups: ['On-line'], edit: '', live: (ao?.bad || ai?.pvBad) ? 'True' : 'False' },
      { name: 'EXEC_TIME', groups: ['On-line'], edit: '', live: running ? '16' : '0' },
      { name: 'MSTATE', groups: ['On-line'], edit: '', live: running ? 'In Service' : 'Not Downloaded' },
      { name: 'ONTIME', groups: ['On-line'], edit: '', live: running ? 'True' : 'False' },
      { name: 'VERSION', groups: ['On-line'], edit: '', live: '1' }
    ]
  }
  const openParam = (name: string): void => {
    // Module 5 (slides 231, 235): a module parameter such as CAS_SP opens its Properties in Edit mode, its value on-line.
    const param = !ao ? undefined : sel === null ? params.find(p => p.name === name)?.name : sel && ao.parameters[sel] && name === 'CV' ? sel : undefined
    if (param) { setDialog(online ? { t: 'paramValue', name: param } : { t: 'paramProps', name: param }); return }
    if (online) return
    if ((name === 'IO_OUT' && sel === 'AO1') || (name === 'IO_IN' && sel === 'AI1')) setDialog({ t: 'io' })
    else if ((name === 'PV_SCALE' && sel === 'AO1') || (name === 'OUT_SCALE' && sel === 'AI1')) setDialog({ t: 'scale' })
    else if (/^(SP_HI_LIM|SP_LO_LIM)$/.test(name) && sel === 'AO1') setDialog({ t: 'value', name })
    else if (/^(HI_HI_LIM|HI_LIM|LO_LIM|LO_LO_LIM)$/.test(name) && sel === 'AI1') setDialog({ t: 'value', name })
  }

  // ---- Diagram ------------------------------------------------------------------------------------------------------------
  const handles = <><i className="h tl" /><i className="h tr" /><i className="h bl" /><i className="h br" /></>
  const ioLines = (pin: string, field: string): JSX.Element | null => {
    if (!ioDst) return null
    const hw = channelPath(ioDst)
    return <div className="cs7-io-text">{hw && <div>{pin}={hw}/{field}</div>}<div>{pin}={ioDst}/{field}</div></div>
  }
  const pinIn = (label: string, pinId: string): JSX.Element =>
    <span className={'in' + (wiring ? ' cs7-wire-target' : '')} data-pin={pinId} role="button" aria-label={`${label} input pin`}
      onMouseUp={e => { if (wiring) { e.stopPropagation(); wireDown.current = null; finishWire(pinId) } }}
      onClick={e => { e.stopPropagation(); if (wiring) { wireDown.current = null; finishWire(pinId) } }}>{label}</span>
  const aoBlock = ao && <div className="cs7-block-wrap" style={{ top: AO_TOP, left: CX - 120, right: 'auto', width: 240 }}>
    <div className="cs7-block-type">AO</div>
    <div className={'cs7-block' + (sel === 'AO1' ? ' selected' : '')} data-block="AO1" role="button" aria-label="AO1 function block"
      onClick={e => { e.stopPropagation(); if (!wiring) select('AO1') }} onContextMenu={e => { e.preventDefault(); e.stopPropagation(); select('AO1'); setMenu({ x: e.clientX, y: e.clientY, kind: 'block', block: 'AO1' }) }}>
      <div className="cs7-block-title">AO1<BlockIcon analog /></div>
      <div className="cs7-pins">{pinIn('Cas_In', 'AO1.CAS_IN')}<span className="out">BKCAL_OUT</span>{online && <em>{num(ao.sp)}</em>}</div>
      <div className="cs7-pins"><span /><span className="out">OUT</span>{online && <em>{num(ao.out)}</em>}</div>
      <div className="cs7-block-foot">#1</div>
      {sel === 'AO1' && handles}
    </div>
    {ioLines('IO_OUT', 'OUT')}
  </div>
  const aiBlock = ai && <div className="cs7-block-wrap" style={{ top: 24 }}>
    <div className="cs7-block-type">AI</div>
    <div className={'cs7-block' + (sel === 'AI1' ? ' selected' : '')} data-block="AI1" role="button" aria-label="AI1 function block"
      onClick={e => { e.stopPropagation(); select('AI1') }} onContextMenu={e => { e.preventDefault(); e.stopPropagation(); select('AI1'); setMenu({ x: e.clientX, y: e.clientY, kind: 'block', block: 'AI1' }) }}>
      <div className="cs7-block-title">AI1<BlockIcon analog /></div>
      <div className="cs7-pins"><span className="in">SIMULATE_IN</span><span className="out">OUT</span>{online && <em>{num(ai.pv)}</em>}</div>
      <div className="cs7-block-foot">#1</div>
      {sel === 'AI1' && handles}
    </div>
    {ioLines('IO_IN', 'FIELD_VAL')}
  </div>
  const paramBoxes = params.map((p, i) => {
    const top = ROW1_Y - 10 + i * 40
    return <div key={p.name} className={'cs7-param' + (sel === p.name ? ' selected' : '')} style={{ top, left: CX - BLOCK_W / 2 - 200 }} data-param-box={p.name}
      onClick={e => { e.stopPropagation(); select(p.name) }} onDoubleClick={e => { e.stopPropagation(); setDialog(online ? { t: 'paramValue', name: p.name } : { t: 'paramProps', name: p.name }) }}>
      <span>{p.name}</span>{online && <em>{num(ao?.parameters[p.name]?.value)}</em>}
      <span className={'cs7-param-pin' + (wiring === p.name ? ' on' : '')} data-pin={`${p.name}.OUT`} role="button" aria-label={`${p.name} output pin`}
        title="Drag or click, then click Cas_In on AO1 to connect"
        onMouseDown={e => { if (!online) { e.stopPropagation(); if (wiring !== p.name) { wireDown.current = p.name; setWiring(p.name) } } }}
        onMouseUp={e => e.stopPropagation()}
        onClick={e => { e.stopPropagation(); if (online) return; if (wireDown.current === p.name) { wireDown.current = null; return } setWiring(w => (w === p.name ? null : p.name)) }} />
    </div>
  })
  const wireIdx = wired ? params.findIndex(p => p.name === wired) : -1
  const wireSvg = ao && wireIdx >= 0 && <svg className="cs7-wires" width={420} height={400} aria-hidden="true">
    <defs><marker id="cs7-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 Z" fill="#000" /></marker></defs>
    <polyline data-wire={`${wired}->AO1.CAS_IN`} points={`${CX - BLOCK_W / 2 - 200 + 120},${ROW1_Y + wireIdx * 40} ${CX - BLOCK_W / 2 - 42},${ROW1_Y + wireIdx * 40} ${CX - BLOCK_W / 2 - 42},${ROW1_Y} ${CX - BLOCK_W / 2 - 2},${ROW1_Y}`}
      fill="none" stroke="#000" strokeWidth={1.2} markerEnd="url(#cs7-arrow)" />
  </svg>

  // ---- Alarm View ---------------------------------------------------------------------------------------------------------
  const alarmRows = ai ? ALARM_ORDER.map(t => ai.alarms.find(a => a.type === t)).filter((a): a is NonNullable<typeof a> => !!a) : []
  const customs = Object.entries(condDefs).filter(([, d]) => d.hostTag === tag)
  const typeNames = Object.keys(deployedTypes)

  const onlineTargetParam = online && ao ? (sel && ao.parameters[sel] ? sel : sel === null && row && ao.parameters[row] ? row : undefined) : undefined

  return (
    <Cs7Chrome tag={tag} title={title} online={online} tab={tab} setTab={setTab} zoom={zoom} setZoom={setZoom} controller={controller}
      onSave={save} onDownload={() => setDialog({ t: 'download' })} onAssign={() => setDialog({ t: 'assign' })} onProps={() => setDialog({ t: 'props' })}
      goOnline={goOnline} alarmOff={ai ? 'The ANALOG template already has HI_ALM, HI_HI_ALM, LO_ALM and LO_LO_ALM: edit them in the Alarm View or right-click AI1 > Assign Alarm' : NOT_IN_WORKSHOP}
      setValue={onlineTargetParam ? { run: () => setDialog({ t: 'paramValue', name: onlineTargetParam }) }
        : { off: online && ao ? 'Select CAS_SP first to set its on-line value' : NOT_IN_WORKSHOP, run: () => undefined }}>
      <div className="cs7-main">
        <div className="cs7-left">
          <div className="cs7-hier" aria-label="Hierarchy View">
            <div className="cs7-hier-tree">
              <button type="button" className={'cs7-node' + (sel === null ? ' on' : '')} onClick={() => select(null)}>
                <span className="cs7-appicon small" aria-hidden="true"><i /><i /><i /></span>{tag}</button>
            </div>
            <div className="cs7-hier-list">
              {blockName && <button type="button" className={'cs7-node' + (sel === blockName ? ' on' : '')} aria-label={`Select ${blockName}`} onClick={() => select(blockName)}>
                <BlockIcon size={14} analog />{blockName}</button>}
              {params.map(p => <button key={p.name} type="button" className={'cs7-node' + (sel === p.name ? ' on' : '')} data-hier-param={p.name} onClick={() => select(p.name)}
                onDoubleClick={() => { select(p.name); setDialog(online ? { t: 'paramValue', name: p.name } : { t: 'paramProps', name: p.name }) }}>
                <span className="cs7-param-ico" aria-hidden="true">▸</span>{p.name}</button>)}
            </div>
          </div>
          <Cs7ParameterView label={`${tag}${sel ? '/' + sel : ''}`} rows={rows} filters={filters} online={online} row={row} setRow={setRow}
            onFilter={() => setDialog({ t: 'filter' })} onOpen={openParam} />
        </div>
        <div className="cs7-right">
          <div className="cs7-upper">
            <div className={'cs7-diagram' + (dropping ? ' over' : '') + (wiring ? ' wiring' : '')} aria-label={`${tag} diagram`} onClick={() => { wireDown.current = null; setWiring(null); select(null) }}
              onMouseUp={() => { if (wiring && wireDown.current) { wireDown.current = null; setWiring(null) } }}
              onDragOver={e => { if (e.dataTransfer.types.includes(DND)) { e.preventDefault(); setDropping(true) } }}
              onDragLeave={() => setDropping(false)}
              onDrop={e => { const label = e.dataTransfer.getData(DND); if (label) { e.preventDefault(); dropItem(label) } }}>
              <div className="cs7-canvas" style={{ transform: `scale(${zoom})` }}>
                {wireSvg}
                {paramBoxes}
                {aoBlock}
                {aiBlock}
                {ai && <div className="cs7-desc" style={{ top: 4 }}>Analog Input monitoring module with alarms</div>}
              </div>
              {wiring && <div className="cs7-wire-hint" role="status">Click Cas_In on AO1 to connect {wiring}</div>}
            </div>
            <div className="cs7-palette" aria-label="Palette">
              {PALETTE_BEFORE.map(c => <PaletteHead key={c} label={c} />)}
              <PaletteHead label="IO" open={paletteOpen === 'IO'} onClick={() => setPaletteOpen(p => (p === 'IO' ? '' : 'IO'))} />
              {paletteOpen === 'IO' && <div className="cs7-pal-grid">
                {IO_PALETTE.map((label, i) => <PaletteItem key={i} label={label} online={online} />)}
              </div>}
              {PALETTE_AFTER.filter(c => c !== 'Special Items' && c !== 'Timer Counter').map(c => <PaletteHead key={c} label={c} />)}
              <PaletteHead label="Special Items" open={paletteOpen === 'Special Items'} onClick={() => setPaletteOpen(p => (p === 'Special Items' ? '' : 'Special Items'))} />
              {paletteOpen === 'Special Items' && <div className="cs7-pal-grid">
                {SPECIAL_ITEMS.map(label => <PaletteItem key={label} label={label} online={online} special />)}
              </div>}
              <PaletteHead label="Timer Counter" />
            </div>
          </div>
          <div className="cs7-alarms" aria-label="Alarm View"
            onContextMenu={e => { if (ai) { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, kind: 'alarms' }) } }}>
            <table aria-label={`${tag} alarm view`}>
              <thead><tr>{['Alarm', 'Word', 'State', 'Parameter', 'Limit value', 'Enable', 'Inverted', 'Priority', '%P1 parameter', '%P2 parameter',
                'Functional Classification', 'Alarm Help', 'Alarm Description'].map(h => <th key={h}>{h}</th>)}</tr></thead>
              <tbody>
                {alarmRows.map(a => {
                  const info = ALARM_NAMES[a.type]!
                  const active = liveAlarms.some(x => x.moduleTag === tag && x.type === a.type && x.active)
                  const param = `AI1/${a.type}_ACT`
                  return <tr key={a.type} data-alarm={info.name}>
                    <td>{online && active && <span className="cs7-bell" aria-label="Active alarm">🔔</span>}{info.name}</td>
                    <td>{info.word}</td>
                    <td>{online ? (active ? 'Active' : 'Inactive') : ''}</td>
                    <td>{param}</td>
                    <td>{online ? String(a.limit ?? '') : <LimitCell label={`${info.name} Limit value`} value={a.limit ?? 0}
                      onCommit={n => { const e = setBlockAlarm(tag, a.type, { limit: n }); if (e) show(e) }} onBad={() => show('The limit value must be a number.')} />}</td>
                    <td>{online ? (a.enabled ? 'True' : 'False') :
                      <select aria-label={`${info.name} Enable`} value={a.enabled ? 'True' : 'False'}
                        onChange={e => { const r = setBlockAlarm(tag, a.type, { enabled: e.target.value === 'True' }); if (r) show(r) }}>
                        <option>False</option><option>True</option></select>}</td>
                    <td>False</td><td className="trunc">{a.priority}</td><td>AI1/{a.type}_LIM</td><td /><td>Not classified</td><td>False</td><td />
                  </tr>
                })}
                {customs.map(([name, def]) => {
                  const live = liveAlarms.find(x => x.id === `CONDALM.${name}`)
                  return <tr key={'c:' + name} data-alarm={name}>
                    <td>{online && live?.active && <span className="cs7-bell" aria-label="Active alarm">🔔</span>}{name}</td><td>{def.customType}</td>
                    <td>{online ? (live?.active ? 'Active' : 'Inactive') : ''}</td><td>{def.conditionA} AND {def.conditionB}</td><td>{def.delaySeconds} s</td>
                    <td>True</td><td>False</td><td className="trunc">{deployedTypes[def.customType]?.priority ?? 'ADVISORY'}</td><td /><td /><td>Not classified</td><td>False</td><td />
                  </tr>
                })}
                <tr className="pad"><td colSpan={13} /></tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {menu?.kind === 'block' && <ContextMenu onClose={() => setMenu(null)} menu={{ x: menu.x, y: menu.y, label: menu.block ?? '', items: [
        { label: 'Drill Down', disabled: NOT_IN_WORKSHOP }, { label: 'Back Out', disabled: NOT_IN_WORKSHOP }, { label: 'Edit Object', disabled: NOT_IN_WORKSHOP },
        { label: 'Tune with InSight', disabled: NOT_IN_WORKSHOP }, { label: 'Advanced Control', disabled: NOT_IN_WORKSHOP, submenu: [] }, { label: '', separator: true },
        { label: 'Properties...', disabled: NOT_IN_WORKSHOP }, { label: 'Delete', disabled: NOT_IN_WORKSHOP }, { label: '', separator: true },
        { label: 'Wire', disabled: NOT_IN_WORKSHOP, submenu: [] }, { label: '', separator: true },
        { label: 'Convert', disabled: NOT_IN_WORKSHOP, submenu: [] }, { label: 'Rename...', disabled: NOT_IN_WORKSHOP }, { label: '', separator: true },
        { label: 'Assign I/O', disabled: NOT_IN_WORKSHOP, submenu: [] }, { label: '', separator: true },
        { label: 'Show Parameter...', disabled: NOT_IN_WORKSHOP }, { label: 'Hide Parameter...', disabled: NOT_IN_WORKSHOP },
        { label: 'Extensible Parameters...', disabled: NOT_IN_WORKSHOP }, { label: 'Expression...', disabled: NOT_IN_WORKSHOP },
        { label: 'Assign Alarm', onClick: () => setDialog({ t: 'alarms' }), disabled: online ? 'Close the On-Line view first' : menu.block === 'AI1' ? undefined : 'The Analog Output block of LEVEL-101 has no alarms in this workshop' },
        { label: 'Block Scan Rate...', disabled: NOT_IN_WORKSHOP }, { label: '', separator: true }, { label: 'Help', disabled: NOT_IN_WORKSHOP }
      ] }} />}
      {menu?.kind === 'alarms' && <ContextMenu onClose={() => setMenu(null)} menu={{ x: menu.x, y: menu.y, label: 'Alarm View', items: [
        { label: 'New Custom Alarm...', onClick: () => setDialog({ t: 'customAlarm' }),
          disabled: online ? 'Close the On-Line view first' : typeNames.length ? undefined : 'Create and download a custom alarm type in DeltaV Explorer > Setup > Alarm Types first' }
      ] }} />}

      {dialog?.t === 'msg' && <W10MessageBox title="DeltaV Control Studio" icon="warning" onClose={() => setDialog(null)}
        buttons={[{ label: 'OK', onClick: () => setDialog(null), isDefault: true }]}><p role="alert">{dialog.text}</p></W10MessageBox>}
      {dialog?.t === 'filter' && <FilterDialog current={filters} onClose={() => setDialog(null)}
        onOk={picked => { if (online) setOnlineFilters(picked); else { const e = setFilters(tag, picked); if (e) show(e) } }} />}
      {dialog?.t === 'assign' && <W10PickDialog title="Assign to Node" prompt="Select the node to assign this module to:" label="Node"
        options={Object.values(hardware.controllers).filter(c => c.commissioned).map(c => c.tag)} value={controller ?? ''}
        empty="No controller is commissioned: commission one in DeltaV Explorer first."
        onPick={node => (m ? assignToNode(tag, node) : `${tag} has no function block yet; add one from the palette before assigning it to a node.`)} onClose={() => setDialog(null)} />}
      {dialog?.t === 'props' && <ModulePropsDialog tag={tag} onClose={() => setDialog(null)} />}
      {dialog?.t === 'download' && <DownloadFlow tag={tag} onClose={() => setDialog(null)} />}
      {dialog?.t === 'param' && <InputParameterDialog tag={tag} onClose={() => setDialog(null)} />}
      {dialog?.t === 'io' && (ao || ai) && <AnalogIoDialog tag={tag} isOut={!!ao} onClose={() => setDialog(null)} />}
      {dialog?.t === 'scale' && (ao || ai) && <ScaleDialog tag={tag} m={(ao ?? ai)!} onClose={() => setDialog(null)} />}
      {dialog?.t === 'value' && (ao || ai) && <LimitDialog tag={tag} name={dialog.name} onClose={() => setDialog(null)} />}
      {dialog?.t === 'alarms' && ai && <BlockAlarmsDialog tag={tag} m={ai} onClose={() => setDialog(null)} />}
      {dialog?.t === 'customAlarm' && <StudioCustomAlarmDialog hostTag={tag} typeNames={typeNames} onClose={() => setDialog(null)} />}
      {dialog?.t === 'paramProps' && <ParamPropsDialog tag={tag} name={dialog.name} onClose={() => setDialog(null)} />}
      {dialog?.t === 'paramValue' && <ParamValueDialog tag={tag} name={dialog.name} onClose={() => setDialog(null)} />}
    </Cs7Chrome>
  )
}

function PaletteItem({ label, online, special }: { label: string; online: boolean; special?: boolean }): JSX.Element {
  return <div className="cs7-pal-item" data-palette={label} draggable={!online} title={label}
    onDragStart={e => { e.dataTransfer.setData(DND, label); e.dataTransfer.setData('text/plain', label); e.dataTransfer.effectAllowed = 'copy' }}>
    {special ? <span className="cs7-pal-special" aria-hidden="true">{label === 'Text Box' ? 'A' : '▸'}</span> : <BlockIcon size={34} analog={/Analog|Alarm/.test(label)} />}
    <span>{label}</span></div>
}

/** A number cell of the Alarm View: committed on Enter or when the cell loses focus. */
function LimitCell({ label, value, onCommit, onBad }: { label: string; value: number; onCommit: (n: number) => void; onBad: () => void }): JSX.Element {
  const [text, setText] = useState(String(value))
  useEffect(() => { setText(String(value)) }, [value])
  const commit = (): void => {
    if (text.trim() === String(value)) return
    const n = Number(text)
    if (text.trim() === '' || !Number.isFinite(n)) { setText(String(value)); onBad(); return }
    onCommit(n)
  }
  return <input className="cs7-cell" aria-label={label} value={text} onChange={e => setText(e.target.value)} onBlur={commit}
    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); commit() } }} />
}

/** Special Items > Input Parameter (LEVEL-101 Step 3): name CAS_SP, type Floating Point. */
function InputParameterDialog({ tag, onClose }: { tag: string; onClose: () => void }): JSX.Element {
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const ok = (): void => {
    const key = name.trim().toUpperCase()
    const m = useStore.getState().modules[tag]
    const err = !key ? 'Enter a parameter name.' : moduleNameError(key) ?? (m?.type === 'AO' && m.parameters[key] ? `Parameter ${key} already exists.` :
      ['AO1', 'PV', 'SP', 'OUT', 'MODE', 'CAS_IN', 'IO_OUT'].includes(key) ? `${key} is already used by the AO1 block.` : null)
    if (err) { setError(err); return }
    const e = addInputParameter(tag, key)
    if (e) setError(e); else onClose()
  }
  return (
    <SimulatorDialog className="module-download-dialog w10-sheet cs7-psheet" label="Input Parameter" onClose={onClose}>
      <div className="cs7-ps-top">
        <div className="cs7-ps-fields cs7-ps-edit">
          <label>Parameter name:<input aria-label="Parameter name" autoFocus value={name} onChange={e => setName(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); ok() } }} /></label>
          <label>Parameter type:<select aria-label="Parameter type" value="Floating Point" onChange={() => undefined}><option>Floating Point</option></select></label>
          <label>Parameter category:<select aria-label="Parameter category" disabled value="Input"><option>Input</option></select></label>
        </div>
        <div className="cs7-ps-buttons">
          <button type="button" className="w10-btn w10-default" onClick={ok}>OK</button>
          <button type="button" className="w10-btn" onClick={onClose}>Cancel</button>
          <button type="button" className="w10-btn" disabled title={NOT_IN_WORKSHOP}>Help</button>
        </div>
      </div>
      {error && <ErrorBox text={error} onClose={() => setError(null)} />}
    </SimulatorDialog>
  )
}

/** IO_OUT (AO1) / IO_IN (AI1) Properties: path + Browse... (Device Tag, then its parameter). */
function AnalogIoDialog({ tag, isOut, onClose }: { tag: string; isOut: boolean; onClose: () => void }): JSX.Element {
  const param = isOut ? 'IO_OUT' : 'IO_IN'
  const field = isOut ? 'OUT' : 'FIELD_VAL'
  const hw = useStore(s => s.hardware)
  const current = (isOut ? hw.analogBindings?.[tag]?.output : hw.analogBindings?.[tag]?.input) ?? ''
  const [path, setPath] = useState(current ? `${current}/${field}` : '')
  const [browse, setBrowse] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ok = (): void => {
    const s = useStore.getState()
    const dst = path.split('/')[0].trim().toUpperCase()
    const err = analogBindingError(s.hardware, s.modules[tag], isOut ? 'output' : 'input', dst)
    if (err) { setError(dst ? `${dst}: ${err}.` : err); return }
    const e = setLoopIo(tag, param, dst)
    if (e) setError(e); else onClose()
  }
  return (
    <ParamSheet name={param} type={isOut ? 'Output hardware reference' : 'Input hardware reference'} category="I/O" onOk={ok} onClose={onClose}>
      <label className="cs7-ps-path">Path:<span className="w10-row"><input aria-label={`${param} path`} value={path} onChange={e => setPath(e.target.value)} />
        <button type="button" className="w10-btn" onClick={() => setBrowse(true)}>Browse...</button></span></label>
      {browse && <IoBrowse kind={isOut ? 'AO' : 'AI'} onPick={p => setPath(p)} onClose={() => setBrowse(false)} />}
      {error && <ErrorBox text={error} onClose={() => setError(null)} />}
    </ParamSheet>
  )
}

/** PV_SCALE (AO1) / OUT_SCALE (AI1) Properties: EU at 100%, EU at 0%, engineering unit. */
function ScaleDialog({ tag, m, onClose }: { tag: string; m: AnalogOutputModule | AnalogIndicator; onClose: () => void }): JSX.Element {
  const cm = useDv09Cm(s => s.cms[tag])
  const name = m.type === 'AI' ? 'OUT_SCALE' : 'PV_SCALE'
  const [high, setHigh] = useState(String(m.pvMax))
  const [low, setLow] = useState(String(m.pvMin))
  const [unit, setUnit] = useState(m.unit)
  const [error, setError] = useState<string | null>(null)
  const ok = (): void => {
    const hi = Number(high)
    const lo = Number(low)
    if (high.trim() === '' || low.trim() === '' || !Number.isFinite(hi) || !Number.isFinite(lo)) { setError('EU at 100% and EU at 0% must be numbers.'); return }
    if (lo >= hi) { setError('EU at 0% must be below EU at 100%.'); return }
    if (m.type === 'AO') { const e = aoConfigurationError(m, { pvMin: lo, pvMax: hi }); if (e) { setError(e); return } }
    const e = setScale(tag, { low: lo, high: hi, unit })
    if (e) setError(e); else onClose()
  }
  return (
    <ParamSheet name={name} type="Scaling" category="Process" restoreChecked={m.type === 'AO' && !!cm?.restoreAfterRestart} onOk={ok} onClose={onClose}>
      <label className="cs7-ps-path">EU at 100%:<input aria-label="EU at 100%" value={high} onChange={e => setHigh(e.target.value)} /></label>
      <label className="cs7-ps-path">EU at 0%:<input aria-label="EU at 0%" value={low} onChange={e => setLow(e.target.value)} /></label>
      <label className="cs7-ps-path">Engineering unit:<input aria-label="Units" list="cs7-units" value={unit} onChange={e => setUnit(e.target.value)} /></label>
      <datalist id="cs7-units">{ENGINEERING_UNITS.map(u => <option key={u} value={u} />)}</datalist>
      <label className="cs7-ps-path">Decimal places:<input aria-label="Decimal places" disabled value="1" /></label>
      {error && <ErrorBox text={error} onClose={() => setError(null)} />}
    </ParamSheet>
  )
}

/** SP_HI_LIM / SP_LO_LIM (AO1) and HI_LIM / LO_LIM / HI_HI_LIM / LO_LO_LIM (AI1) Properties: one value. */
function LimitDialog({ tag, name, onClose }: { tag: string; name: string; onClose: () => void }): JSX.Element {
  const m = useStore(s => s.modules[tag])
  const cm = useDv09Cm(s => s.cms[tag])
  const alarmType = name.replace(/_LIM$/, '') as AlarmType
  const initial = m?.type === 'AO' ? (name === 'SP_HI_LIM' ? m.spHigh : m.spLow) : m?.type === 'AI' ? m.alarms.find(a => a.type === alarmType)?.limit ?? 0 : 0
  const [text, setText] = useState(String(initial))
  const [error, setError] = useState<string | null>(null)
  const ok = (): void => {
    const n = Number(text)
    if (text.trim() === '' || !Number.isFinite(n)) { setError(`${name} must be a number.`); return }
    let e: string | null = null
    if (m?.type === 'AO') {
      const patch = name === 'SP_HI_LIM' ? { high: n } : { low: n }
      e = aoConfigurationError(m, name === 'SP_HI_LIM' ? { spHigh: n } : { spLow: n }) ?? setSpLimits(tag, patch)
    } else if (m?.type === 'AI') e = setBlockAlarm(tag, alarmType, { limit: n })
    if (e) setError(e); else onClose()
  }
  return <ParamSheet name={name} type="Floating point" category={m?.type === 'AI' ? 'Alarms' : 'Process'} restoreChecked={m?.type === 'AO' && !!cm?.restoreAfterRestart} onOk={ok} onClose={onClose}>
    <label className="cs7-ps-path">Value:<input aria-label={`${name} value`} autoFocus value={text} onChange={e => setText(e.target.value)}
      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); ok() } }} /></label>
    {error && <ErrorBox text={error} onClose={() => setError(null)} />}
  </ParamSheet>
}

/** Right-click AI1 > Assign Alarm (slide 172): Alarm Detection Parameters list and the properties of the selected alarm. */
function BlockAlarmsDialog({ tag, m, onClose }: { tag: string; m: AnalogIndicator; onClose: () => void }): JSX.Element {
  const [draft, setDraft] = useState(() => Object.fromEntries(ALARM_ORDER.map(t => {
    const a = m.alarms.find(x => x.type === t)
    return [t, { enabled: !!a?.enabled, limit: String(a?.limit ?? 0), priority: a?.priority ?? 'WARNING' }]
  })) as Record<AlarmType, { enabled: boolean; limit: string; priority: string }>)
  const [current, setCurrent] = useState<AlarmType>('HI')
  const [error, setError] = useState<string | null>(null)
  const d = draft[current]
  const set = (patch: Partial<typeof d>): void => setDraft(x => ({ ...x, [current]: { ...x[current], ...patch } }))
  const ok = (): void => {
    for (const t of ALARM_ORDER) {
      const n = Number(draft[t].limit)
      if (draft[t].limit.trim() === '' || !Number.isFinite(n)) { setError(`The ${ALARM_NAMES[t]!.name} limit value must be a number.`); return }
    }
    for (const t of ALARM_ORDER) {
      const a = m.alarms.find(x => x.type === t)
      if (!a) continue
      const n = Number(draft[t].limit)
      if (a.enabled !== draft[t].enabled || a.limit !== n || a.priority !== draft[t].priority) {
        const e = setBlockAlarm(tag, t, { enabled: draft[t].enabled, limit: n, priority: draft[t].priority as typeof a.priority })
        if (e) { setError(e); return }
      }
    }
    onClose()
  }
  const sample = m.alarms.find(a => a.type === current)
  return (
    <SimulatorDialog className="module-download-dialog w10-sheet cs7-balarms" label="AI1: Block Alarms" onClose={onClose}>
      <div className="cs7-ba-body">
        <div className="cs7-ba-left">
          <span>Alarm Detection Parameters:</span>
          <div className="cs7-ba-list" role="listbox" aria-label="Alarm Detection Parameters">
            {ALARM_ORDER.map(t => <div key={t} role="option" aria-selected={t === current} className={t === current ? 'on' : ''} onClick={() => setCurrent(t)}>
              <input type="checkbox" aria-label={`${ALARM_NAMES[t]!.name} assigned`} checked={draft[t].enabled} onClick={e => e.stopPropagation()}
                onChange={e => setDraft(x => ({ ...x, [t]: { ...x[t], enabled: e.target.checked } }))} /> {ALARM_NAMES[t]!.name}</div>)}
          </div>
        </div>
        <fieldset className="w10-group cs7-ba-props"><legend>Alarm Properties For {ALARM_NAMES[current]!.name}</legend>
          <label className="w10-check w10-check-tight"><input type="checkbox" aria-label="Enabled" checked={d.enabled} onChange={e => set({ enabled: e.target.checked })} /><span>Enabled</span></label>
          <label className="cs7-ps-path">Alarm type:<input aria-label="Alarm type" disabled value={ALARM_NAMES[current]!.type} /></label>
          <label className="cs7-ps-path">Alarm priority:<select aria-label="Alarm priority" value={d.priority} onChange={e => set({ priority: e.target.value })}>
            <option>ADVISORY</option><option>WARNING</option><option>CRITICAL</option></select></label>
          <label className="cs7-ps-path">Limit value:<input aria-label="Limit value" value={d.limit} onChange={e => set({ limit: e.target.value })} /></label>
          <label className="cs7-ps-path">Alarm message:<input aria-label="Alarm message" disabled value={sample ? alarmMessage({ ...sample, limit: Number(d.limit) }) : ''} /></label>
        </fieldset>
      </div>
      <div className="w10-buttons">
        <button type="button" className="w10-btn w10-default" onClick={ok}>OK</button>
        <button type="button" className="w10-btn" onClick={onClose}>Cancel</button>
        <button type="button" className="w10-btn" disabled title={NOT_IN_WORKSHOP}>Help</button>
      </div>
      {error && <ErrorBox text={error} onClose={() => setError(null)} />}
    </SimulatorDialog>
  )
}

/** Edit mode: double-click CAS_SP > "CAS_SP Properties" (Module 5 slides 231 and 235): name, type, category, the
 *  "Restore parameter value after restart" box and the configured Value. Save and Download make the change take effect. */
function ParamPropsDialog({ tag, name, onClose }: { tag: string; name: string; onClose: () => void }): JSX.Element {
  const p = useDv09Cm(s => s.cms[tag]?.params?.find(x => x.name === name))
  const [restore, setRestore] = useState(!!p?.restore)
  const [value, setValue] = useState(String(p?.value ?? 0))
  const [error, setError] = useState<string | null>(null)
  const ok = (): void => {
    const n = Number(value)
    if (value.trim() === '' || !Number.isFinite(n)) { setError('Value must be a number.'); return }
    if (restore === !!p?.restore && n === (p?.value ?? 0)) { onClose(); return }
    const e = setInputParameterProps(tag, name, { restore, value: n })
    if (e) setError(e); else onClose()
  }
  return (
    <SimulatorDialog className="module-download-dialog w10-sheet cs7-psheet" label={`${name} Properties`} onClose={onClose}>
      <div className="cs7-ps-top">
        <div className="cs7-ps-fields cs7-ps-edit">
          <label>Parameter name:<input aria-label="Parameter name" disabled value={name} /></label>
          <label>Parameter type:<select aria-label="Parameter type" disabled value="Floating point"><option>Floating point</option></select></label>
          <label>Parameter category:<select aria-label="Parameter category" disabled value=""><option value="" /></select></label>
          <label className="w10-check w10-check-tight"><input type="checkbox" aria-label="Restore parameter value after restart" checked={restore}
            onChange={e => setRestore(e.target.checked)} /><span>Restore parameter value after restart</span></label>
          <fieldset className="w10-group"><legend>Properties</legend>
            <label className="cs7-ps-path">Value:<input aria-label="Value" value={value} onChange={e => setValue(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); ok() } }} /></label>
          </fieldset>
        </div>
        <div className="cs7-ps-buttons">
          <button type="button" className="w10-btn w10-default" onClick={ok}>OK</button>
          <button type="button" className="w10-btn" onClick={onClose}>Cancel</button>
          <button type="button" className="w10-btn" disabled title={NOT_IN_WORKSHOP}>Help</button>
          <button type="button" className="w10-btn" disabled title={NOT_IN_WORKSHOP}>Filter...</button>
        </div>
      </div>
      {error && <ErrorBox text={error} onClose={() => setError(null)} />}
    </SimulatorDialog>
  )
}

/** On-line: double-click CAS_SP writes its current (on-line) value in the controller (Module 5 Step 7). */
function ParamValueDialog({ tag, name, onClose }: { tag: string; name: string; onClose: () => void }): JSX.Element {
  const m = useStore(s => s.modules[tag])
  const current = m?.type === 'AO' ? m.parameters[name]?.value : undefined
  const [value, setValue] = useState(current === undefined ? '' : String(current))
  const [error, setError] = useState<string | null>(null)
  const ok = (): void => {
    const s = useStore.getState()
    const mod = s.modules[tag]
    const n = Number(value)
    if (value.trim() === '' || !Number.isFinite(n)) { setError('Value must be a number.'); return }
    if (mod?.type !== 'AO' || !mod.parameters[name]) { setError(`${name} is not a parameter of ${tag}.`); return }
    const blocked = aoOperatorError(mod, s.hardware)
    if (blocked) { setError(`${tag}/${name}: ${blocked}.`); return }
    if (!s.setAoParameter(tag, name, n)) { setError(`${tag}/${name} was not written. Check your Control key.`); return }
    onClose()
  }
  return (
    <SimulatorDialog className="module-download-dialog w10-sheet cs7-psheet" label={`${name} Properties`} onClose={onClose}>
      <div className="cs7-ps-top">
        <div className="cs7-ps-fields cs7-ps-edit">
          <label>Parameter name:<input aria-label="Parameter name" disabled value={name} /></label>
          <label className="cs7-ps-path">On-line value:<input aria-label="On-line value" autoFocus value={value} onChange={e => setValue(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); ok() } }} /></label>
        </div>
        <div className="cs7-ps-buttons">
          <button type="button" className="w10-btn w10-default" onClick={ok}>OK</button>
          <button type="button" className="w10-btn" onClick={onClose}>Cancel</button>
        </div>
      </div>
      {error && <ErrorBox text={error} onClose={() => setError(null)} />}
    </SimulatorDialog>
  )
}
