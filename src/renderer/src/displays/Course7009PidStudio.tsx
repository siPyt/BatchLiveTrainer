import { useEffect, useState } from 'react'
import { useStore } from '../engine/store'
import { useLibrary } from '../engine/libraryStore'
import {
  useDv09Cm, assignToNode, saveModule, setFilters, studioBlockSelected, studioOnline, studioOpened
} from '../engine/dv09Cm'
import {
  ALARM_NAMES, ALARM_ORDER, CONTROL_OPTS, IO_OPTS, pidControlOpts, pidIoOpts, propertiesOpened, setBlockAlarm, setLoopIo,
  setPidOptions, setScale, setTuningParameter, uploadDifferences, uploadOpened
} from '../engine/dv09Loops'
import { analogBindingError } from '../engine/traditionalIo'
import { ENGINEERING_UNITS } from '../engine/classLibrary'
import { SimulatorDialog } from '../components/SimulatorDialog'
import { DvRobot, W10HelpDialog, W10MessageBox, W10PickDialog } from '../components/W10Dialogs'
import { ContextMenu } from '../components/LibraryExplorer'
import {
  BlockIcon, Cs7Chrome, Cs7ParameterView, DownloadFlow, ErrorBox, FilterDialog, IO_PALETTE, IoBrowse, ModulePropsDialog,
  NOT_IN_WORKSHOP, PALETTE_AFTER, PALETTE_BEFORE, PaletteHead, ParamSheet, channelPath, type Cs7ParamRow, type Cs7Tab
} from './Course7009ControlStudio'
import {
  ioLicenseDemand7009, uploadParameters7009, uploadRows7009, viewIoLicenseDemand7009
} from '../engine/course7009M7'
import { pidNormalMode, pidPermittedModes } from '../engine/pidModes'
import type { HardwareState } from '../engine/hardware'
import type { AlarmPriority, AlarmType, PidModule, PidTargetMode } from '../engine/types'

// Course 7009 Module 7 (DeltaV Regulatory Control, PDF pp. 259-294):
// Authentic DeltaV v15 Control Studio for PID_LOOP modules (FIC-102), plus the Class 7009 Upload dialog (pp. 281-286)
// and Setup > Licenses > I/O License Demand dialog (pp. 263, 272, 275). Every input is validated before calling engine
// helpers so errors appear in Windows-style dialogs (zero browser window.alert popups).

type Dialog =
  | { t: 'filter' } | { t: 'assign' } | { t: 'props' } | { t: 'download' } | { t: 'uploadBeforeDl' }
  | { t: 'io'; port: 'IO_IN' | 'IO_OUT' } | { t: 'scale' } | { t: 'tuning'; name: 'GAIN' | 'RESET' | 'RATE' }
  | { t: 'ioOpts' } | { t: 'controlOpts' } | { t: 'mode' } | { t: 'alarms'; initial?: AlarmType }
  | { t: 'onlineValue'; name: 'SP' | 'OUT' | 'GAIN' | 'RESET' | 'RATE' | 'MODE' }
  | { t: 'msg'; text: string }

export function Course7009PidStudio({ tag }: { tag: string }): JSX.Element {
  const cm = useDv09Cm(s => s.cms[tag])
  const m = useStore(s => s.modules[tag])
  const hardware = useStore(s => s.hardware)
  const liveAlarms = useStore(s => s.alarms)
  const controller = useLibrary(s => s.assignments[tag])
  useStore(s => s.rev)

  const [online, setOnline] = useState(false)
  const [tab, setTab] = useState<Cs7Tab>('Home')
  const [sel, setSel] = useState<'PID1' | null>('PID1')
  const [row, setRow] = useState<string | null>(null)
  const [paletteOpen, setPaletteOpen] = useState('IO')
  const [zoom, setZoom] = useState(1)
  const [onlineFilters, setOnlineFilters] = useState<string[]>(['Quick Configuration', 'Common Configuration'])
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)

  useEffect(() => { studioOpened(tag) }, [tag])

  if (!cm || m?.type !== 'PID') {
    return <div className="display studio cs7"><div className="exp-empty">{tag} is not a PID_LOOP module.</div></div>
  }
  const pid = m as PidModule
  const binding = hardware.analogBindings?.[tag] ?? {}
  const inDst = binding.input ?? ''
  const outDst = binding.output ?? ''
  const filters = online ? onlineFilters : cm.filters
  const show = (text: string): void => setDialog({ t: 'msg', text })

  const goOnline = (next: boolean): void => {
    if (next && !pid.downloaded) { show(`${tag} has not been downloaded yet. Save and Download the module first.`); return }
    setOnline(next)
    setMenu(null)
    if (next) studioOnline(tag)
  }
  const selectPid = (): void => {
    setSel('PID1')
    setRow(null)
    if (online) studioBlockSelected(tag, 'PID1')
  }
  const save = (): void => { const e = saveModule(tag); if (e) show(e) }
  const startDownload = (): void => {
    if (uploadDifferences(tag).length > 0) setDialog({ t: 'uploadBeforeDl' })
    else setDialog({ t: 'download' })
  }

  const cfgGain = Number(cm.loop?.cfgGain ?? pid.gain)
  const cfgReset = Number(cm.loop?.cfgReset ?? pid.reset)
  const cfgRate = Number(cm.loop?.cfgRate ?? pid.rate)
  const hiLim = pid.alarms.find(a => a.type === 'HI')?.limit ?? 100
  const loLim = pid.alarms.find(a => a.type === 'LO')?.limit ?? 0

  const rows: Cs7ParamRow[] = [
    { name: 'CONTROL_OPTS', groups: ['Quick Configuration', 'Common Configuration'], edit: pidControlOpts(pid), live: pidControlOpts(pid) },
    { name: 'GAIN', groups: ['Quick Configuration', 'Common Configuration', 'Operator', 'Tuning'], edit: String(cfgGain), live: String(pid.gain) },
    { name: 'HI_LIM', groups: ['Quick Configuration', 'Common Configuration', 'Operator', 'Alarming'], edit: String(hiLim), live: String(hiLim) },
    { name: 'IO_IN', groups: ['Quick Configuration', 'Common Configuration'], edit: inDst ? `${inDst}/FIELD_VAL_PCT` : '', live: inDst ? `${inDst}/FIELD_VAL_PCT` : '' },
    { name: 'IO_OPTS', groups: ['Quick Configuration', 'Common Configuration'], edit: pidIoOpts(pid), live: pidIoOpts(pid) },
    { name: 'IO_OUT', groups: ['Quick Configuration', 'Common Configuration'], edit: outDst ? `${outDst}/OUT` : '', live: outDst ? `${outDst}/OUT` : '' },
    { name: 'LO_LIM', groups: ['Quick Configuration', 'Common Configuration', 'Operator', 'Alarming'], edit: String(loLim), live: String(loLim) },
    { name: 'MODE', groups: ['Quick Configuration', 'Common Configuration', 'Operator'], edit: `${pid.mode}`, live: `${pid.actualMode} (Tgt ${pid.mode})` },
    { name: 'OUT', groups: ['Quick Configuration', 'Common Configuration', 'Operator'], edit: '0', live: `${pid.out.toFixed(1)} %` },
    { name: 'OUT_SCALE', groups: ['Common Configuration'], edit: '0 - 100 %', live: '0 - 100 %' },
    { name: 'PV', groups: ['Quick Configuration', 'Common Configuration', 'Operator'], edit: '0', live: `${pid.pv.toFixed(pid.decimals)} ${pid.unit}` },
    { name: 'PV_SCALE', groups: ['Quick Configuration', 'Common Configuration'], edit: `${pid.pvMin} - ${pid.pvMax} ${pid.unit}`, live: `${pid.pvMin} - ${pid.pvMax} ${pid.unit}` },
    { name: 'RATE', groups: ['Common Configuration', 'Operator', 'Tuning'], edit: String(cfgRate), live: String(pid.rate) },
    { name: 'RESET', groups: ['Quick Configuration', 'Common Configuration', 'Operator', 'Tuning'], edit: String(cfgReset), live: String(pid.reset) },
    { name: 'SP', groups: ['Quick Configuration', 'Common Configuration', 'Operator'], edit: '0', live: `${pid.sp.toFixed(pid.decimals)} ${pid.unit}` }
  ]

  const openParam = (name: string): void => {
    if (online) {
      if (name === 'SP' || name === 'OUT' || name === 'GAIN' || name === 'RESET' || name === 'RATE' || name === 'MODE') {
        setDialog({ t: 'onlineValue', name })
      } else {
        show(`Switch to Edit mode to change ${name} in the configuration database.`)
      }
      return
    }
    if (name === 'IO_IN' || name === 'IO_OUT') setDialog({ t: 'io', port: name })
    else if (name === 'PV_SCALE') setDialog({ t: 'scale' })
    else if (name === 'GAIN' || name === 'RESET' || name === 'RATE') setDialog({ t: 'tuning', name })
    else if (name === 'IO_OPTS') setDialog({ t: 'ioOpts' })
    else if (name === 'CONTROL_OPTS') setDialog({ t: 'controlOpts' })
    else if (name === 'MODE') setDialog({ t: 'mode' })
    else if (name === 'HI_LIM') setDialog({ t: 'alarms', initial: 'HI' })
    else if (name === 'LO_LIM') setDialog({ t: 'alarms', initial: 'LO' })
    else show(`${name} is read-only or uses its template default in this workshop.`)
  }

  const ioLines: string[] = []
  if (inDst) {
    const p = channelPath(inDst)
    if (p) ioLines.push(`IO_IN=${p}/FIELD_VAL_PCT`)
    ioLines.push(`IO_IN=${inDst}/FIELD_VAL_PCT`)
  }
  if (outDst) {
    const p = channelPath(outDst)
    if (p) ioLines.push(`IO_OUT=${p}/OUT`)
    ioLines.push(`IO_OUT=${outDst}/OUT`)
  }

  const onlineWritable = online && (row === 'SP' || row === 'OUT' || row === 'GAIN' || row === 'RESET' || row === 'RATE' || row === 'MODE')
    ? (row as 'SP' | 'OUT' | 'GAIN' | 'RESET' | 'RATE' | 'MODE') : null

  const title = online
    ? `[Control Network/${controller ?? 'CTLR'}/Assigned Modules/${tag}] - Control Studio On-Line`
    : `[${cm.area}/${tag}] - Control Studio`

  return (
    <Cs7Chrome
      tag={tag}
      title={title}
      online={online}
      tab={tab}
      setTab={setTab}
      zoom={zoom}
      setZoom={setZoom}
      controller={controller}
      onSave={save}
      onDownload={startDownload}
      onAssign={() => setDialog({ t: 'assign' })}
      onProps={() => { propertiesOpened(tag); setDialog({ t: 'props' }) }}
      goOnline={goOnline}
      alarmOff="Edit HI_ALM and LO_ALM directly in the Alarm View below or right-click PID1 > Assign Alarm"
      setValue={onlineWritable
        ? { run: () => setDialog({ t: 'onlineValue', name: onlineWritable }) }
        : { off: online ? 'Select SP, OUT, GAIN, RESET, RATE or MODE in the Parameter View first' : NOT_IN_WORKSHOP, run: () => undefined }}
    >
      <div className="cs7-main">
        <div className="cs7-left">
          <div className="cs7-hier" aria-label="Hierarchy View">
            <div className="cs7-hier-tree">
              <button type="button" className={'cs7-node' + (sel === null ? ' on' : '')} onClick={() => setSel(null)}>
                <span className="cs7-appicon small" aria-hidden="true"><i /><i /><i /></span>{tag}
              </button>
            </div>
            <div className="cs7-hier-list">
              <button
                type="button"
                className={'cs7-node' + (sel === 'PID1' ? ' on' : '')}
                data-hier-block="PID1"
                aria-label="Select PID1"
                onClick={selectPid}
              >
                <BlockIcon size={14} analog />PID1
              </button>
            </div>
          </div>

          <Cs7ParameterView
            label={`${tag}${sel ? '/' + sel : ''}`}
            rows={rows}
            filters={filters}
            online={online}
            row={row}
            setRow={r => setRow(r)}
            onFilter={() => setDialog({ t: 'filter' })}
            onOpen={openParam}
          />
        </div>

        <div className="cs7-right">
          <div className="cs7-upper">
            <div className="cs7-diagram" role="document" aria-label={`${tag} diagram`} onClick={() => setSel(null)}>
              <div className="cs7-canvas" style={{ transform: `scale(${zoom})` }}>
                <div className="cs7-desc" style={{ top: 6 }}>PID control loop</div>
                <div className="cs7-block-wrap" style={{ top: 28, left: 175, right: 'auto', width: 232 }}>
                  <div className="cs7-block-type">PID</div>
                  <div
                    className={'cs7-block' + (sel === 'PID1' ? ' selected' : '')}
                    data-block="PID1"
                    role="button"
                    aria-label="PID1 function block"
                    tabIndex={0}
                    onClick={e => { e.stopPropagation(); selectPid() }}
                    onContextMenu={e => { e.preventDefault(); e.stopPropagation(); selectPid(); setMenu({ x: e.clientX, y: e.clientY }) }}
                  >
                    <div className="cs7-block-title">PID1<BlockIcon analog /></div>
                    <div className="cs7-pins"><span className="in">IN</span><span className="out">OUT</span>{online && <em>{pid.out.toFixed(1)}</em>}</div>
                    <div className="cs7-pins"><span className="in">CAS_IN</span><span className="out">BKCAL_OUT</span>{online && <em>{pid.sp.toFixed(1)}</em>}</div>
                    <div className="cs7-pins"><span className="in">BKCAL_IN</span><span /></div>
                    <div className="cs7-pins"><span className="in">FF_VAL</span><span /></div>
                    <div className="cs7-pins"><span className="in">TRK_VAL</span><span /></div>
                    <div className="cs7-pins"><span className="in">TRK_IN_D</span><span /></div>
                    <div className="cs7-block-foot">#1</div>
                    {sel === 'PID1' && <><i className="h tl" /><i className="h tr" /><i className="h bl" /><i className="h br" /></>}
                  </div>
                  {ioLines.length > 0 && <div className="cs7-io-text">{ioLines.map((t, i) => <div key={i}>{t}</div>)}</div>}
                </div>
              </div>
            </div>

            <div className="cs7-palette" aria-label="Palette">
              {PALETTE_BEFORE.map(c => <PaletteHead key={c} label={c} />)}
              <PaletteHead label="IO" open={paletteOpen === 'IO'} onClick={() => setPaletteOpen(p => (p === 'IO' ? '' : 'IO'))} />
              {paletteOpen === 'IO' && (
                <div className="cs7-pal-grid">
                  {IO_PALETTE.slice(0, 6).map((label, i) => (
                    <div key={i} className="cs7-pal-item" data-palette={label} title={`${tag} uses the pre-configured PID_LOOP block`}>
                      <BlockIcon size={34} analog={/Analog|Alarm/.test(label)} /><span>{label}</span>
                    </div>
                  ))}
                </div>
              )}
              {PALETTE_AFTER.map(c => <PaletteHead key={c} label={c} />)}
            </div>
          </div>

          <div className="cs7-alarms" aria-label="Alarm View">
            <table aria-label={`${tag} alarm view`}>
              <thead>
                <tr>
                  {['Alarm', 'Word', 'State', 'Parameter', 'Limit value', 'Enable', 'Inverted', 'Priority', '%P1 parameter', '%P2 parameter',
                    'Functional Classification', 'Alarm Help', 'Alarm Description'].map(h => <th key={h}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {ALARM_ORDER.map(type => {
                  const info = ALARM_NAMES[type]!
                  const a = pid.alarms.find(x => x.type === type)
                  const active = liveAlarms.some(x => x.moduleTag === tag && x.type === type && x.active)
                  return (
                    <tr
                      key={type}
                      data-alarm={info.name}
                      onDoubleClick={() => { if (!online) setDialog({ t: 'alarms', initial: type }); else show('Switch to Edit mode before changing alarm configuration.') }}
                    >
                      <td>{online && active && <span className="cs7-bell" aria-label="Active alarm">🔔</span>}{info.name}</td>
                      <td>{info.word}</td>
                      <td>{online ? (active ? 'Active' : 'Inactive') : ''}</td>
                      <td>PID1/{info.type}</td>
                      <td
                        className={!online ? 'edit' : undefined}
                        onClick={() => { if (!online) setDialog({ t: 'alarms', initial: type }) }}
                      >
                        {a?.limit ?? 0}
                      </td>
                      <td
                        className={!online ? 'edit' : undefined}
                        onClick={() => {
                          if (online) { show('Switch to Edit mode before enabling or disabling alarms.'); return }
                          const e = setBlockAlarm(tag, type, { enabled: !a?.enabled })
                          if (e) show(e)
                        }}
                      >
                        {a?.enabled ? 'True' : 'False'}
                      </td>
                      <td>False</td>
                      <td className="trunc">{a?.priority ?? 'WARNING'}</td>
                      <td />
                      <td />
                      <td>Not classified</td>
                      <td>False</td>
                      <td />
                    </tr>
                  )
                })}
                <tr className="pad"><td colSpan={13} /></tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {menu && (
        <ContextMenu
          onClose={() => setMenu(null)}
          menu={{
            x: menu.x,
            y: menu.y,
            label: 'PID1',
            items: [
              { label: 'Drill Down', disabled: NOT_IN_WORKSHOP },
              { label: 'Assign Alarm...', onClick: () => setDialog({ t: 'alarms' }), disabled: online ? 'Close the On-Line view first' : undefined },
              { label: '', separator: true },
              { label: 'Help', disabled: NOT_IN_WORKSHOP }
            ]
          }}
        />
      )}

      {dialog?.t === 'filter' && (
        <FilterDialog
          current={filters}
          onClose={() => setDialog(null)}
          onOk={picked => {
            if (online) setOnlineFilters(picked)
            else { const e = setFilters(tag, picked); if (e) show(e) }
          }}
        />
      )}
      {dialog?.t === 'assign' && (
        <W10PickDialog
          title="Assign to Node"
          prompt="Select the node to assign this module to:"
          label="Node"
          options={Object.values(hardware.controllers).filter(c => c.commissioned).map(c => c.tag)}
          value={controller ?? ''}
          empty="No controller is commissioned: commission one in DeltaV Explorer first."
          onPick={node => assignToNode(tag, node)}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.t === 'props' && <ModulePropsDialog tag={tag} onClose={() => setDialog(null)} />}
      {dialog?.t === 'uploadBeforeDl' && (
        <Course7009UploadDialog
          tag={tag}
          onClose={() => setDialog(null)}
          onCompleted={() => setDialog({ t: 'download' })}
        />
      )}
      {dialog?.t === 'download' && <DownloadFlow tag={tag} onClose={() => setDialog(null)} />}
      {dialog?.t === 'io' && (
        <PidIoDialog
          tag={tag}
          port={dialog.port}
          currentDst={dialog.port === 'IO_IN' ? inDst : outDst}
          hardware={hardware}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.t === 'scale' && <PidScaleDialog tag={tag} pid={pid} onClose={() => setDialog(null)} />}
      {dialog?.t === 'tuning' && (
        <PidTuningParamDialog
          tag={tag}
          name={dialog.name}
          current={dialog.name === 'GAIN' ? cfgGain : dialog.name === 'RESET' ? cfgReset : cfgRate}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.t === 'ioOpts' && <PidIoOptsDialog tag={tag} current={pidIoOpts(pid)} onClose={() => setDialog(null)} />}
      {dialog?.t === 'controlOpts' && <PidControlOptsDialog tag={tag} current={pidControlOpts(pid)} onClose={() => setDialog(null)} />}
      {dialog?.t === 'mode' && <PidModeDialog tag={tag} pid={pid} onClose={() => setDialog(null)} />}
      {dialog?.t === 'alarms' && <PidAlarmsDialog tag={tag} pid={pid} initial={dialog.initial ?? 'HI'} onClose={() => setDialog(null)} />}
      {dialog?.t === 'onlineValue' && <PidOnlineValueDialog tag={tag} pid={pid} name={dialog.name} onClose={() => setDialog(null)} />}
      {dialog?.t === 'msg' && <ErrorBox text={dialog.text} onClose={() => setDialog(null)} />}
    </Cs7Chrome>
  )
}

function PidIoDialog({ tag, port, currentDst, hardware, onClose }: {
  tag: string; port: 'IO_IN' | 'IO_OUT'; currentDst: string; hardware: HardwareState; onClose: () => void
}): JSX.Element {
  const isOut = port === 'IO_OUT'
  const suffix = isOut ? 'OUT' : 'FIELD_VAL_PCT'
  const [text, setText] = useState(currentDst ? `${currentDst}/${suffix}` : '')
  const [browse, setBrowse] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const m = useStore(s => s.modules[tag])

  const dstFrom = (raw: string): string => {
    const s = raw.trim().toUpperCase()
    if (!s) return ''
    const parts = s.split('/').filter(Boolean)
    if (parts.length <= 2) return parts[0]
    return parts[parts.length - 2] ?? parts[0]
  }
  const ok = (): void => {
    const dst = dstFrom(text)
    const pre = analogBindingError(hardware, m, isOut ? 'output' : 'input', dst)
    if (pre) { setError(pre); return }
    const e = setLoopIo(tag, port, dst)
    if (e) setError(e); else onClose()
  }
  return (
    <ParamSheet name={port} type="External reference" category="I/O" onOk={ok} onClose={onClose}>
      <label className="cs7-ps-path">Reference path:<span className="w10-row">
        <input aria-label={`${port} path`} value={text} onChange={e => setText(e.target.value)} placeholder={`FT-2/${suffix}`} />
        <button type="button" className="w10-btn" onClick={() => setBrowse(true)}>Browse...</button>
      </span></label>
      {browse && (
        <IoBrowse
          kind={isOut ? 'AO' : 'AI'}
          onPick={path => { setText(path); setBrowse(false) }}
          onClose={() => setBrowse(false)}
        />
      )}
      {error && <ErrorBox text={error} onClose={() => setError(null)} />}
    </ParamSheet>
  )
}

function PidScaleDialog({ tag, pid, onClose }: { tag: string; pid: PidModule; onClose: () => void }): JSX.Element {
  const [high, setHigh] = useState(String(pid.pvMax))
  const [low, setLow] = useState(String(pid.pvMin))
  const [unit, setUnit] = useState(pid.unit || '%')
  const [error, setError] = useState<string | null>(null)
  const units = ENGINEERING_UNITS.includes('GPM' as never) ? ENGINEERING_UNITS : [...ENGINEERING_UNITS, 'GPM']
  const ok = (): void => {
    const hi = Number(high), lo = Number(low)
    if (!high.trim() || !low.trim() || !Number.isFinite(hi) || !Number.isFinite(lo) || lo >= hi) {
      setError('Enter finite 0% and 100% values with 0% strictly less than 100%.')
      return
    }
    const e = setScale(tag, { low: lo, high: hi, unit: unit.trim() || '%' })
    if (e) setError(e); else onClose()
  }
  return (
    <ParamSheet name="PV_SCALE" type="Scaling" category="Scaling" onOk={ok} onClose={onClose}>
      <label className="cs7-ps-path">100%:<input aria-label="100% scale" value={high} onChange={e => setHigh(e.target.value)} /></label>
      <label className="cs7-ps-path">0%:<input aria-label="0% scale" value={low} onChange={e => setLow(e.target.value)} /></label>
      <label className="cs7-ps-path">Units:
        <input aria-label="Scale units" list="cs7-pid-units" value={unit} onChange={e => setUnit(e.target.value)} />
        <datalist id="cs7-pid-units">{units.map(u => <option key={u} value={u} />)}</datalist>
      </label>
      {error && <ErrorBox text={error} onClose={() => setError(null)} />}
    </ParamSheet>
  )
}

function PidTuningParamDialog({ tag, name, current, onClose }: {
  tag: string; name: 'GAIN' | 'RESET' | 'RATE'; current: number; onClose: () => void
}): JSX.Element {
  const [val, setVal] = useState(String(current))
  const [error, setError] = useState<string | null>(null)
  const unitHint = name === 'RESET' ? ' (seconds/repeat)' : name === 'RATE' ? ' (seconds)' : ''
  const ok = (): void => {
    const n = Number(val)
    if (!val.trim() || !Number.isFinite(n) || n < 0) {
      setError(`${name} must be a number of 0 or more.`)
      return
    }
    const e = setTuningParameter(tag, name, n)
    if (e) setError(e); else onClose()
  }
  return (
    <ParamSheet name={name} type="Floating point" category="Tuning" onOk={ok} onClose={onClose}>
      <label className="cs7-ps-path">Value{unitHint}:
        <input aria-label={`${name} value`} value={val} onChange={e => setVal(e.target.value)} />
      </label>
      {error && <ErrorBox text={error} onClose={() => setError(null)} />}
    </ParamSheet>
  )
}

function PidIoOptsDialog({ tag, current, onClose }: {
  tag: string; current: typeof IO_OPTS[number]; onClose: () => void
}): JSX.Element {
  const [val, setVal] = useState<typeof IO_OPTS[number]>(current)
  const [error, setError] = useState<string | null>(null)
  const ok = (): void => {
    const e = setPidOptions(tag, { ioOpts: val })
    if (e) setError(e); else onClose()
  }
  return (
    <ParamSheet name="IO_OPTS" type="Option bitstring" category="Options" onOk={ok} onClose={onClose}>
      <div className="cs7-ps-path">Valve Output Action:</div>
      <div className="cs7-bitlist" role="group" aria-label="IO_OPTS">
        {IO_OPTS.map(opt => (
          <label key={opt} className="w10-check w10-check-tight">
            <input type="radio" name="pid-io-opts" aria-label={opt} checked={val === opt} onChange={() => setVal(opt)} />
            <span>{opt}</span>
          </label>
        ))}
      </div>
      {error && <ErrorBox text={error} onClose={() => setError(null)} />}
    </ParamSheet>
  )
}

function PidControlOptsDialog({ tag, current, onClose }: {
  tag: string; current: typeof CONTROL_OPTS[number]; onClose: () => void
}): JSX.Element {
  const [val, setVal] = useState<typeof CONTROL_OPTS[number]>(current)
  const [error, setError] = useState<string | null>(null)
  const ok = (): void => {
    const e = setPidOptions(tag, { controlOpts: val })
    if (e) setError(e); else onClose()
  }
  return (
    <ParamSheet name="CONTROL_OPTS" type="Option bitstring" category="Options" onOk={ok} onClose={onClose}>
      <div className="cs7-ps-path">Controller Action:</div>
      <div className="cs7-bitlist" role="group" aria-label="CONTROL_OPTS">
        {CONTROL_OPTS.map(opt => (
          <label key={opt} className="w10-check w10-check-tight">
            <input type="radio" name="pid-control-opts" aria-label={opt} checked={val === opt} onChange={() => setVal(opt)} />
            <span>{opt}</span>
          </label>
        ))}
      </div>
      {error && <ErrorBox text={error} onClose={() => setError(null)} />}
    </ParamSheet>
  )
}

function PidModeDialog({ tag, pid, onClose }: { tag: string; pid: PidModule; onClose: () => void }): JSX.Element {
  const permitted = pidPermittedModes(pid)
  const [target, setTarget] = useState<PidTargetMode>(pid.mode)
  const [normal, setNormal] = useState<PidTargetMode>(pidNormalMode(pid))
  const [error, setError] = useState<string | null>(null)
  const ok = (): void => {
    if (!useStore.getState().setPidModeFields(tag, { normalMode: normal, permittedModes: permitted })) {
      setError('Could not update MODE.NORMAL.')
      return
    }
    if (target !== pid.mode && !useStore.getState().setMode(tag, target)) {
      setError(`Could not set Target mode to ${target}.`)
      return
    }
    onClose()
  }
  return (
    <ParamSheet name="MODE" type="Mode" category="Operating" onOk={ok} onClose={onClose}>
      <label className="cs7-ps-path">Target mode:
        <select aria-label="Target mode" value={target} onChange={e => setTarget(e.target.value as PidTargetMode)}>
          {(['AUTO', 'MAN', 'CAS', 'OOS'] as PidTargetMode[]).map(m => <option key={m} value={m}>{m}</option>)}
        </select>
      </label>
      <label className="cs7-ps-path">Normal mode:
        <select aria-label="Normal mode" value={normal} onChange={e => setNormal(e.target.value as PidTargetMode)}>
          {(['AUTO', 'MAN', 'CAS'] as PidTargetMode[]).map(m => <option key={m} value={m}>{m}</option>)}
        </select>
      </label>
      {error && <ErrorBox text={error} onClose={() => setError(null)} />}
    </ParamSheet>
  )
}

function PidAlarmsDialog({ tag, pid, initial, onClose }: {
  tag: string; pid: PidModule; initial: AlarmType; onClose: () => void
}): JSX.Element {
  const [current, setCurrent] = useState<AlarmType>(initial)
  const [draft, setDraft] = useState(() => Object.fromEntries(ALARM_ORDER.map(t => {
    const a = pid.alarms.find(x => x.type === t)
    return [t, { enabled: !!a?.enabled, limit: String(a?.limit ?? 0), priority: (a?.priority ?? 'WARNING') as AlarmPriority }]
  })) as Record<AlarmType, { enabled: boolean; limit: string; priority: AlarmPriority }>)
  const [error, setError] = useState<string | null>(null)
  const d = draft[current]

  const ok = (): void => {
    for (const t of ALARM_ORDER) {
      const item = draft[t]
      const lim = Number(item.limit)
      if (!item.limit.trim() || !Number.isFinite(lim)) {
        setError(`Enter a valid numeric limit for ${ALARM_NAMES[t]!.name}.`)
        return
      }
      const prev = pid.alarms.find(x => x.type === t)
      if (prev && (prev.enabled !== item.enabled || prev.limit !== lim || prev.priority !== item.priority)) {
        const e = setBlockAlarm(tag, t, { enabled: item.enabled, limit: lim, priority: item.priority })
        if (e) { setError(e); return }
      }
    }
    onClose()
  }

  return (
    <SimulatorDialog className="module-download-dialog w10-sheet cs7-ba" label="Assign Alarm - PID1" onClose={onClose}>
      <div className="cs7-ba-body">
        <div className="cs7-ba-list">
          <div className="cs7-ba-cap">Alarm Detection Parameters:</div>
          <div className="w10-listbox" role="listbox" aria-label="Alarm Detection Parameters">
            {ALARM_ORDER.map(t => (
              <div key={t} role="option" aria-selected={t === current} className={t === current ? 'on' : ''} onClick={() => setCurrent(t)}>
                <input
                  type="checkbox"
                  aria-label={`${ALARM_NAMES[t]!.name} assigned`}
                  checked={draft[t].enabled}
                  onClick={e => e.stopPropagation()}
                  onChange={e => setDraft(x => ({ ...x, [t]: { ...x[t], enabled: e.target.checked } }))}
                />{' '}
                {ALARM_NAMES[t]!.name}
              </div>
            ))}
          </div>
        </div>
        <fieldset className="w10-group cs7-ba-props">
          <legend>Alarm Properties For {ALARM_NAMES[current]!.name}</legend>
          <label className="w10-check w10-check-tight">
            <input
              type="checkbox"
              aria-label="Enabled"
              checked={d.enabled}
              onChange={e => setDraft(x => ({ ...x, [current]: { ...x[current], enabled: e.target.checked } }))}
            />
            <span>Enabled</span>
          </label>
          <label className="w10-tb">
            <span>Limit value:</span>
            <input
              aria-label="Limit value"
              value={d.limit}
              onChange={e => setDraft(x => ({ ...x, [current]: { ...x[current], limit: e.target.value } }))}
            />
          </label>
          <label className="w10-tb">
            <span>Priority:</span>
            <select
              aria-label="Priority"
              value={d.priority}
              onChange={e => setDraft(x => ({ ...x, [current]: { ...x[current], priority: e.target.value as AlarmPriority } }))}
            >
              <option value="CRITICAL">CRITICAL</option>
              <option value="WARNING">WARNING</option>
              <option value="ADVISORY">ADVISORY</option>
            </select>
          </label>
        </fieldset>
      </div>
      <div className="w10-buttons">
        <button type="button" className="w10-btn w10-default" onClick={ok}>OK</button>
        <button type="button" className="w10-btn" onClick={onClose}>Cancel</button>
      </div>
      {error && <ErrorBox text={error} onClose={() => setError(null)} />}
    </SimulatorDialog>
  )
}

function PidOnlineValueDialog({ tag, pid, name, onClose }: {
  tag: string; pid: PidModule; name: 'SP' | 'OUT' | 'GAIN' | 'RESET' | 'RATE' | 'MODE'; onClose: () => void
}): JSX.Element {
  const initial = name === 'SP' ? String(pid.sp) : name === 'OUT' ? String(pid.out) :
    name === 'GAIN' ? String(pid.gain) : name === 'RESET' ? String(pid.reset) :
    name === 'RATE' ? String(pid.rate) : pid.mode
  const [val, setVal] = useState(initial)
  const [error, setError] = useState<string | null>(null)
  const ok = (): void => {
    const s = useStore.getState()
    if (name === 'MODE') {
      if (!s.setMode(tag, val as PidTargetMode)) setError(`Could not change mode to ${val}.`)
      else onClose()
      return
    }
    const n = Number(val)
    if (!val.trim() || !Number.isFinite(n)) { setError('Enter a valid numeric value.'); return }
    if (name === 'SP') {
      if (n < pid.pvMin || n > pid.pvMax) { setError(`SP must be between ${pid.pvMin} and ${pid.pvMax} ${pid.unit}.`); return }
      if (!s.setSetpoint(tag, n)) setError('Could not write SP.'); else onClose()
    } else if (name === 'OUT') {
      if (pid.mode !== 'MAN' && pid.mode !== 'ROUT') { setError('Set MODE to MAN before writing OUT.'); return }
      if (n < 0 || n > 100) { setError('OUT must be between 0 and 100 %.'); return }
      if (!s.setOutput(tag, n)) setError('Could not write OUT.'); else onClose()
    } else {
      if (n < 0) { setError(`${name} must be 0 or greater.`); return }
      const patch = name === 'GAIN' ? { gain: n } : name === 'RESET' ? { reset: n } : { rate: n }
      if (!s.setTuning(tag, patch)) setError(`Could not write ${name}.`); else onClose()
    }
  }
  return (
    <ParamSheet name={name} type={name === 'MODE' ? 'Mode' : 'Floating point'} category="Operating" onOk={ok} onClose={onClose}>
      {name === 'MODE' ? (
        <label className="cs7-ps-path">On-line mode:
          <select aria-label="On-line mode" value={val} onChange={e => setVal(e.target.value)}>
            <option value="AUTO">AUTO</option>
            <option value="MAN">MAN</option>
            <option value="OOS">OOS</option>
          </select>
        </label>
      ) : (
        <label className="cs7-ps-path">On-line value:
          <input aria-label="On-line value" value={val} onChange={e => setVal(e.target.value)} />
        </label>
      )}
      {error && <ErrorBox text={error} onClose={() => setError(null)} />}
    </ParamSheet>
  )
}

/** Authentic DeltaV v15 Upload & Upload complete dialogs (Slides 281, 283, 284, 285). */
export function Course7009UploadDialog({ tag, onClose, onCompleted }: {
  tag: string; onClose: () => void; onCompleted?: () => void
}): JSX.Element {
  useStore(s => s.rev)
  useEffect(() => { uploadOpened(tag) }, [tag])
  const rows = uploadRows7009(tag)
  const [selected, setSelected] = useState<string[]>([])
  const [readOnline, setReadOnline] = useState(false)
  const [doneLog, setDoneLog] = useState<string[] | null>(null)
  const [help, setHelp] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const toggleAll = (checked: boolean): void => setSelected(checked ? rows.map(r => r.key) : [])
  const toggleOne = (key: string, checked: boolean): void =>
    setSelected(cur => (checked ? [...cur, key] : cur.filter(k => k !== key)))

  const finish = (): void => {
    onClose()
    onCompleted?.()
  }

  if (doneLog) {
    return (
      <SimulatorDialog className="module-download-dialog w10-sheet dls-sheet" label="Upload complete" onClose={finish}>
        <div style={{ display: 'flex', gap: 14, padding: '12px 14px' }}>
          <div style={{ flex: '0 0 64px', textAlign: 'center' }}><DvRobot /></div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
              <div>
                <div style={{ fontSize: 12 }}>Uploading:</div>
                <div style={{ fontSize: 12, fontWeight: 600 }} data-upload-result="complete">Upload complete</div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <button type="button" className="w10-btn" disabled>Cancel</button>
                <button type="button" className="w10-btn w10-default" autoFocus onClick={finish}>Close</button>
              </div>
            </div>
            <div style={{ fontSize: 12, marginBottom: 4 }}>Log:</div>
            <textarea
              readOnly
              aria-label="Upload log"
              value={doneLog.join('\n')}
              style={{ width: '100%', height: 140, fontFamily: 'Consolas, monospace', fontSize: 11, resize: 'none', padding: 6 }}
            />
            <div style={{ marginTop: 8, height: 18, background: '#1e88e5', color: '#fff', textAlign: 'center', fontSize: 11, lineHeight: '18px', fontWeight: 700 }}>
              100%
            </div>
          </div>
        </div>
      </SimulatorDialog>
    )
  }

  return (
    <SimulatorDialog className="w10-sheet" label={`Upload - ${tag}`} onClose={onClose}>
      <div style={{ display: 'flex', gap: 14, padding: '10px 12px', width: 780, maxWidth: '90vw', boxSizing: 'border-box' }}>
        <div style={{ flex: 1, fontSize: 12 }}>
          <p style={{ margin: '0 0 6px' }}>Uploadable parameter changes have been made, but not yet uploaded to the configuration database. Refer to Help for configuring uploadable parameters.</p>
          <p style={{ margin: '0 0 6px' }}>Select the desired parameters that you wish to upload into the database. Any parameters that are not selected will not be uploaded and the parameter changes will be lost.</p>
          <p style={{ margin: '0 0 6px' }}>If an online value has been read, the Online Value will be uploaded. Otherwise, the Operator Change Value will be uploaded.</p>
          <div style={{ textAlign: 'right', fontWeight: 600, marginBottom: 4 }}>Selected : {selected.length}</div>
          <div className="w10-listbox" style={{ maxHeight: 200, overflow: 'auto' }}>
            <table className="w10-list" aria-label="Parameters to upload" style={{ width: '100%' }}>
              <thead>
                <tr>
                  <th style={{ width: 26 }}>
                    <input
                      type="checkbox"
                      aria-label="Select all upload parameters"
                      checked={rows.length > 0 && selected.length === rows.length}
                      onChange={e => toggleAll(e.target.checked)}
                    />
                  </th>
                  <th>Parameter Path</th>
                  <th>Field Name</th>
                  <th>Operator Change Value</th>
                  <th>Online Value</th>
                  <th>User Name</th>
                  <th>Lock</th>
                  <th>Same Time</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr><td colSpan={8} style={{ color: '#666', padding: 8 }}>No un-uploaded parameter changes exist for {tag}.</td></tr>
                ) : rows.map(r => (
                  <tr key={r.key} className={selected.includes(r.key) ? 'sel' : ''}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Upload ${r.key}`}
                        checked={selected.includes(r.key)}
                        onChange={e => toggleOne(r.key, e.target.checked)}
                      />
                    </td>
                    <td>{r.parameterPath}</td>
                    <td>{r.fieldName}</td>
                    <td>{r.operatorChangeValue}</td>
                    <td>{readOnline ? r.onlineValue : ''}</td>
                    <td>{r.userName}</td>
                    <td>{r.lock}</td>
                    <td />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: '0 0 116px' }}>
          <button
            type="button"
            className="w10-btn w10-default"
            onClick={() => {
              const res = uploadParameters7009(tag, selected)
              if (!res.ok) setError(res.error)
              else setDoneLog(res.log)
            }}
          >
            OK
          </button>
          <button type="button" className="w10-btn" onClick={onClose}>Cancel</button>
          <button type="button" className="w10-btn" onClick={() => setHelp(true)}>Help</button>
          <div style={{ height: 10 }} />
          <button type="button" className="w10-btn" onClick={() => setReadOnline(true)}>Read Online Value</button>
          <button type="button" className="w10-btn" disabled title={NOT_IN_WORKSHOP}>Save to XML ...</button>
        </div>
      </div>
      {help && (
        <W10HelpDialog
          title="Uploading Parameter Changes"
          intro="Upload writes selected online parameter values (such as GAIN, RESET, and RATE adjusted in DeltaV Operate or DeltaV Tune) back to the configuration database."
          items={[
            ['Read Online Value', 'Retrieves current live values from the controller before uploading.'],
            ['Select None (OK)', 'By default no parameters are selected; clicking OK without ticking rows performs housekeeping without overwriting database values.']
          ]}
          onClose={() => setHelp(false)}
        />
      )}
      {error && <W10MessageBox icon="warning" title="Upload" onClose={() => setError(null)} buttons={[{ label: 'OK', onClick: () => setError(null), isDefault: true }]}>{error}</W10MessageBox>}
    </SimulatorDialog>
  )
}

/** Authentic DeltaV v15 Setup > Licenses > I/O License Demand... dialog (Slide 263, 272, 275). */
export function Course7009IoLicenseDemandDialog({ onClose }: { onClose: () => void }): JSX.Element {
  useStore(s => s.rev)
  const hw = useStore(s => s.hardware)
  const modules = useStore(s => s.modules)
  const report = ioLicenseDemand7009(hw, modules)
  const [copied, setCopied] = useState(false)
  const [help, setHelp] = useState(false)

  useEffect(() => {
    viewIoLicenseDemand7009()
  }, [hw, modules])

  const deficit = (['DI', 'DO', 'AI', 'AO'] as const).some(t => report.difference[t] < 0)
  const byCard = new Map<string, typeof report.details>()
  for (const row of report.details) {
    const list = byCard.get(row.cardLabel) ?? []
    list.push(row)
    byCard.set(row.cardLabel, list)
  }
  const ctlName = report.details[0]?.controller ?? (Object.values(hw.controllers).find(c => c.commissioned)?.tag ?? 'CTLR')

  return (
    <SimulatorDialog className="w10-sheet" label="I/O License Demand" onClose={onClose}>
      <div style={{ padding: '8px 12px', width: 840, maxWidth: '92vw', boxSizing: 'border-box', fontSize: 12 }}>
        <div style={{ marginBottom: 8 }}>
          Summary: {deficit ? 'The I/O license capacity is not sufficient. Some downloads will be prevented.' : 'The I/O license capacity is sufficient.'}
        </div>
        <table className="w10-list" aria-label="I/O License Demand Summary" style={{ width: 340, marginBottom: 10, background: '#fff' }}>
          <thead>
            <tr><th>I/O License Types</th><th>DI</th><th>DO</th><th>AI</th><th>AO</th></tr>
          </thead>
          <tbody>
            <tr><td>Capacity</td><td>{report.capacity.DI}</td><td>{report.capacity.DO}</td><td>{report.capacity.AI}</td><td>{report.capacity.AO}</td></tr>
            <tr data-license-configured>
              <td>Configured</td>
              <td data-dst-di={report.configured.DI}>{report.configured.DI}</td>
              <td data-dst-do={report.configured.DO}>{report.configured.DO}</td>
              <td data-dst-ai={report.configured.AI}>{report.configured.AI}</td>
              <td data-dst-ao={report.configured.AO}>{report.configured.AO}</td>
            </tr>
            <tr><td>Difference</td><td>{report.difference.DI}</td><td>{report.difference.DO}</td><td>{report.difference.AI}</td><td>{report.difference.AO}</td></tr>
          </tbody>
        </table>

        <div style={{ marginBottom: 4 }}>Details:</div>
        <div className="w10-listbox" style={{ maxHeight: 250, overflow: 'auto', background: '#fff' }}>
          <table className="w10-list" aria-label="I/O License Demand Details" style={{ width: '100%' }}>
            <thead>
              <tr>
                <th>I/O License Types</th><th>DI</th><th>DO</th><th>AI</th><th>AO</th>
                <th>Channel</th><th>Parameter</th><th>Module Reference</th><th>Device Signal Tag</th>
              </tr>
            </thead>
            <tbody>
              <tr style={{ fontWeight: 600 }}>
                <td>⊟ Configured</td>
                <td>{report.configured.DI}</td><td>{report.configured.DO}</td><td>{report.configured.AI}</td><td>{report.configured.AO}</td>
                <td colSpan={4} />
              </tr>
              <tr>
                <td style={{ paddingLeft: 16 }}>⊟ Control Network / {ctlName} / I/O</td>
                <td>{report.configured.DI}</td><td>{report.configured.DO}</td><td>{report.configured.AI}</td><td>{report.configured.AO}</td>
                <td colSpan={4} />
              </tr>
              {[...byCard.entries()].map(([cardLabel, items]) => {
                const t = items[0].type
                return [
                  <tr key={cardLabel} style={{ background: '#f5f7fa' }}>
                    <td style={{ paddingLeft: 30 }}>⊟ {cardLabel}</td>
                    <td>{t === 'DI' ? items.length : ''}</td>
                    <td>{t === 'DO' ? items.length : ''}</td>
                    <td>{t === 'AI' ? items.length : ''}</td>
                    <td>{t === 'AO' ? items.length : ''}</td>
                    <td>Channel</td><td>Parameter</td><td>Module Reference</td><td>Device Signal Tag</td>
                  </tr>,
                  ...items.map(it => (
                    <tr key={`${cardLabel}:${it.dst}`}>
                      <td style={{ paddingLeft: 46 }} />
                      <td>{it.type === 'DI' ? 1 : ''}</td>
                      <td>{it.type === 'DO' ? 1 : ''}</td>
                      <td>{it.type === 'AI' ? 1 : ''}</td>
                      <td>{it.type === 'AO' ? 1 : ''}</td>
                      <td>{it.channel}</td>
                      <td>{it.parameter}</td>
                      <td>{it.moduleRef}</td>
                      <td>{it.dst}</td>
                    </tr>
                  ))
                ]
              })}
            </tbody>
          </table>
        </div>

        <div style={{ marginTop: 8, padding: '4px 8px', background: '#eceff3', fontSize: 11, color: '#333' }}>
          <div># indicates a free I/O reference because this is one of the free 15.</div>
          <div>* indicates a free I/O reference because this has already been counted.</div>
        </div>

        <div className="w10-buttons" style={{ marginTop: 10 }}>
          <button type="button" className="w10-btn" onClick={() => setHelp(true)}>Help</button>
          <button type="button" className="w10-btn" onClick={() => setCopied(true)}>{copied ? 'Copied' : 'Copy selected rows'}</button>
          <button type="button" className="w10-btn w10-default" autoFocus onClick={onClose}>Exit</button>
        </div>
      </div>
      {help && (
        <W10HelpDialog
          title="I/O License Demand"
          intro="Displays configured Device Signal Tag (DST) demand across Discrete Inputs (DI), Discrete Outputs (DO), Analog Inputs (AI), and Analog Outputs (AO)."
          items={[
            ['Configured', 'Counts distinct hardware channels or CHARMs referenced by control module function blocks.'],
            ['Substitution', 'More functional DST licenses (e.g., Analog Output) can substitute for less functional DSTs (e.g., Analog Input).']
          ]}
          onClose={() => setHelp(false)}
        />
      )}
    </SimulatorDialog>
  )
}
