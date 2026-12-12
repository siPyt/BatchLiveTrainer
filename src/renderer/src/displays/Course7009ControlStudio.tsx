import { useEffect, useState, type ReactNode } from 'react'
import { useStore } from '../engine/store'
import { useLibrary } from '../engine/libraryStore'
import {
  useDv09Cm, COURSE7009_FILTER_GROUPS, cmExtensions, addBlock, assignToNode, cmDirty, downloadModule, saveModule, setDiscreteAlarm,
  setFilters, setIoDst, setModeTarget, setPrimaryDisplay, studioBlockSelected, studioOnline, studioOpened, writeSpD
} from '../engine/dv09Cm'
import { compositeDoBindingError, discreteBindingError, findDst } from '../engine/traditionalIo'
import { browseDeviceTags } from '../engine/course7009M2'
import { DOWNLOAD_BEHAVIORS, propertiesOpened, setModuleGeneral } from '../engine/dv09Loops'
import { controllerIsDown } from '../engine/hardware'
import { SimulatorDialog } from '../components/SimulatorDialog'
import { DvRobot, W10MessageBox, W10PickDialog } from '../components/W10Dialogs'
import { RibbonGlyph, type GlyphName } from '../components/StudioRibbonIcons'
import { useUi } from '../ui/uiStore'
import { useM9ExplorerUi } from '../components/Course7009M9ExplorerUi'

// Course 7009 Module 3, Workshop "Creating Module XV-101" (slides 113 - 123, 135): the Control Studio screens the workshop steps use,
// drawn like DeltaV v15 Control Studio. Scope is the workshop only: commands no step needs are shown greyed with a tooltip.
// Every engine call is validated first so a Windows message box (never a browser alert) reports a problem.
//
// Reuse in other classes (for example Class 7016) - see COURSE-7009-PROGRESS.txt section 11 "NOTES FOR PORTING":
// - Gate: ControlStudioDisplay() routes here only when course === '7009' and the module came from the DISCRETE template.
// - Course-independent pieces (props only, no engine calls): RBtn / RGroup / RStack, BlockIcon, PaletteHead, ParamSheet,
//   FilterDialog, ErrorBox, and the .cs7-* CSS at the end of styles.css.
// - Engine-bound pieces (DV-09/7009 engine, engine/dv09Cm.ts - 7016 uses the saved-lifecycle functions of engine/store.ts
//   instead): IoDialog, IoBrowse, ModeDialog, DiscLimDialog, SpdDialog, ModulePropsDialog, DownloadFlow, the Alarm View
//   cells and the Parameter View rows (a hand-written list for the XV-101 DI1 / DO1 blocks).

type Sel = null | 'DI1' | 'DO1'
type Dialog =
  | { t: 'filter' } | { t: 'assign' } | { t: 'props' } | { t: 'download' }
  | { t: 'io'; block: 'DI1' | 'DO1' } | { t: 'mode'; block: 'DI1' | 'DO1' } | { t: 'disclim' } | { t: 'spd' }
  | { t: 'msg'; text: string; icon?: 'warning' | 'question' }

export const NOT_IN_WORKSHOP = 'Not used in the Course 7009 workshops'
export const DND = 'application/x-cs7009-palette'
const FILTER_LABEL: Record<string, string> = {
  'Quick Configuration': 'Quick config', 'User-defined 1': 'User-defined 1', 'User-defined 2': 'User-defined 2',
  'Common Configuration': 'Common configuration', 'Advanced Configuration': 'Advanced configuration',
  'I/O References': 'I/O References', Connectors: 'Connectors', 'On-line': 'On-line'
}
const USER_GROUPS = COURSE7009_FILTER_GROUPS.slice(0, 3)
const SYSTEM_GROUPS = COURSE7009_FILTER_GROUPS.slice(3)
const MODE_NAME: Record<string, string> = { OOS: 'Out of service', MAN: 'Manual', AUTO: 'Auto', CAS: 'Cascade' }
export const IO_PALETTE = ['Alarm Detection', 'Analog Input', 'Analog Output', 'Discrete Input', 'Discrete Output', 'Fieldbus Multiple Dis...',
  'Fieldbus Multipl...', 'Fieldbus Multiplexed ...', 'Fieldbus Multiplexed ...', 'H1 Carrier Multiple Dis...', 'H1 Carrier Multiple...',
  'Pulse Input', 'Smart HART Discrete Input', 'Smart HART Discrete O...']
export const PALETTE_BEFORE = ['Advanced Control', 'Advanced Functions', 'Analog Control', 'Energy_Metering']
export const PALETTE_AFTER = ['Logical', 'Math', 'Special Items', 'Timer Counter']

/** The dark-blue function block icon of the diagram, hierarchy and IO palette (pulse train). */
export function BlockIcon({ size = 16, analog = false }: { size?: number; analog?: boolean }): JSX.Element {
  return <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" className="cs7-bicon">
    <rect x={0.5} y={0.5} width={15} height={15} fill="#1d2a8c" stroke="#0b1250" />
    <path d={analog ? 'M2,10 Q4,3 6,8 T10,8 T14,5' : 'M2,11 H4 V5 H7 V11 H9 V5 H12 V11 H14'} fill="none" stroke="#ffe23b" strokeWidth={1.4} />
  </svg>
}

/** A ribbon button: large (icon over label) or small (icon beside label). */
export function RBtn({ glyph, label, small, active, onClick, off }: { glyph: GlyphName; label: string; small?: boolean; active?: boolean; onClick?: () => void; off?: string }): JSX.Element {
  return <button type="button" className={'cs7-rb' + (small ? ' small' : '') + (active ? ' active' : '')} disabled={!!off} title={off ?? label}
    aria-label={label} aria-pressed={active} onClick={onClick}>
    <RibbonGlyph name={glyph} size={small ? 14 : 30} /><span>{label}</span>
  </button>
}
export const RGroup = ({ label, children }: { label: string; children: ReactNode }): JSX.Element =>
  <div className="cs7-rgroup"><div className="cs7-rgroup-body">{children}</div><div className="cs7-rgroup-label">{label}</div></div>
export const RStack = ({ children }: { children: ReactNode }): JSX.Element => <div className="cs7-rstack">{children}</div>

/** "CTLR/C03/CH01" -> "CTLR/IO1/C03/CH01"; CHARMs keep "CIOC-33343A/CHM1-07". */
export function channelPath(dst: string): string {
  const row = browseDeviceTags(useStore.getState().hardware, 'all').find(r => r.name === dst)
  if (!row?.channel) return ''
  const parts = row.channel.split('/')
  return /^C\d+$/.test(parts[1] ?? '') ? [parts[0], 'IO1', ...parts.slice(1)].join('/') : row.channel
}

export function Course7009ControlStudio({ tag }: { tag: string }): JSX.Element {
  const cm = useDv09Cm(s => s.cms[tag])
  const m = useStore(s => s.modules[tag])
  const hardware = useStore(s => s.hardware)
  const liveAlarms = useStore(s => s.alarms)
  const controller = useLibrary(s => s.assignments[tag])
  useStore(s => s.rev)
  const [online, setOnline] = useState(false)
  const [tab, setTab] = useState<'Home' | 'On-Line' | 'Diagram' | 'View'>('Home')
  const [sel, setSel] = useState<Sel>(null)
  const [row, setRow] = useState<string | null>(null)
  const [onlineFilters, setOnlineFilters] = useState<string[]>(['On-line'])
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [zoom, setZoom] = useState(1)
  const [paletteOpen, setPaletteOpen] = useState('IO')
  const [dropping, setDropping] = useState(false)
  useEffect(() => { studioOpened(tag) }, [tag])
  if (!cm || m?.type !== 'DI') return <div className="display studio"><div className="exp-empty">{tag} was not found.</div></div>

  const hasDo = cm.blocks.some(b => b.type === 'DO') && !!m.hasDoBlock
  const inDst = hardware.discreteBindings?.[tag] ?? ''
  const outDst = hardware.discreteOutputBindings?.[tag] ?? ''
  const alarm = m.alarms.find(a => a.type === 'HI')
  const alarmActive = liveAlarms.some(a => a.moduleTag === tag && a.type === 'HI' && a.active)
  const running = m.downloaded !== false && cm.deployed !== undefined
  const show = (text: string, icon: 'warning' | 'question' = 'warning'): void => setDialog({ t: 'msg', text, icon })
  const filters = online ? onlineFilters : cm.filters
  const title = online ? `[${cm.area}/${tag} [On-Line Mode ] ${running ? 'Running' : 'Not Downloaded'}] - Control Studio` : `[${cm.area}/${tag}] - Control Studio`

  const select = (s: Sel): void => {
    setSel(s); setRow(null)
    if (online && s) studioBlockSelected(tag, s)
  }
  const goOnline = (value: boolean): void => {
    setOnline(value); setSel(null); setRow(null); setTab(value ? 'On-Line' : 'Home')
    if (value) studioOnline(tag)
  }
  const save = (): void => { const e = saveModule(tag); if (e) show(e) }
  const dropBlock = (label: string): void => {
    setDropping(false)
    if (online) return show('Switch to Edit mode (Diagram Mode > Edit) before adding function blocks.')
    if (label !== 'Discrete Output') return show(`${label} is not used in this workshop. Step 9 adds a Discrete Output function block (DO1) from the IO palette.`)
    if (hasDo) return show(`${tag} already contains the Discrete Output block DO1.`)
    const e = addBlock(tag, 'DO')
    if (e) show(e); else select('DO1')
  }
  const openParam = (name: string): void => {
    const b = sel
    if (name === 'IO_IN' && b === 'DI1' && !online) setDialog({ t: 'io', block: 'DI1' })
    else if (name === 'IO_OUT' && b === 'DO1' && !online) setDialog({ t: 'io', block: 'DO1' })
    else if (name === 'MODE' && b && !online) setDialog({ t: 'mode', block: b })
    else if (name === 'DISC_LIM' && b === 'DI1' && !online) setDialog({ t: 'disclim' })
    else if (name === 'SP_D' && b === 'DO1' && online) setDialog({ t: 'spd' })
  }

  // ---- Parameter View rows ----------------------------------------------------------------------------------------------------
  const val = (v: boolean | undefined): string => (v ? '1' : '0')
  const doOut = !!m.doCommanded
  type PRow = { name: string; groups: string[]; edit: string; live: string; status?: string }
  const good = m.ioBad ? 'Bad:NonSpecific:NotLimited' : 'GoodNonCascade:NonSpecific:NotLimited'
  const doGood = m.doIoBad ? 'Bad:NonSpecific:NotLimited' : 'GoodCascade:NonSpecific:NotLimited'
  const rows: PRow[] = sel === 'DI1' ? [
    { name: 'DISC_ACT', groups: ['On-line'], edit: 'False', live: alarmActive ? 'True' : 'False' },
    { name: 'DISC_LIM', groups: ['Quick Configuration', 'Common Configuration'], edit: m.alarmOnValue === false ? '0' : '1', live: m.alarmOnValue === false ? '0' : '1' },
    { name: 'FIELD_VAL_D', groups: ['On-line'], edit: '0', live: val(m.state), status: good },
    { name: 'IO_IN', groups: ['Quick Configuration', 'I/O References'], edit: inDst ? `${inDst}/FIELD_VAL_D` : '', live: inDst ? `${inDst}/FIELD_VAL_D` : '' },
    { name: 'IO_OPTS', groups: ['Quick Configuration', 'Advanced Configuration'], edit: '', live: '' },
    { name: 'MODE', groups: ['Common Configuration'], edit: 'Auto', live: 'Auto' },
    { name: 'OUT_D', groups: ['Connectors', 'On-line'], edit: '0', live: val(m.state), status: good },
    { name: 'PV_D', groups: ['On-line'], edit: '0', live: val(m.state), status: good }
  ] : sel === 'DO1' ? [
    { name: 'BKCAL_OUT_D', groups: ['Connectors', 'On-line'], edit: '0', live: val(doOut), status: doGood },
    { name: 'CAS_IN_D', groups: ['Connectors'], edit: '0', live: '0' },
    { name: 'IO_OPTS', groups: ['Quick Configuration', 'Advanced Configuration'], edit: '', live: '' },
    { name: 'IO_OUT', groups: ['Quick Configuration', 'I/O References'], edit: outDst ? `${outDst}/OUT_D` : '', live: outDst ? `${outDst}/OUT_D` : '' },
    { name: 'IO_READBACK', groups: ['Quick Configuration', 'I/O References'], edit: '', live: '' },
    { name: 'MODE', groups: ['Quick Configuration', 'Common Configuration'], edit: MODE_NAME[m.doModeTarget ?? 'CAS'], live: MODE_NAME[m.doModeTarget ?? 'CAS'] },
    { name: 'OUT_D', groups: ['Connectors', 'On-line'], edit: '0', live: val(doOut), status: doGood },
    { name: 'PV_D', groups: ['On-line'], edit: '0', live: val(m.doState), status: doGood },
    { name: 'SP_D', groups: ['Common Configuration', 'On-line'], edit: '0', live: val(doOut), status: doGood }
  ] : [
    { name: 'ABNORM_ACTIVE', groups: ['On-line'], edit: '', live: 'False' },
    { name: 'BAD_ACTIVE', groups: ['On-line'], edit: '', live: m.ioBad ? 'True' : 'False' },
    { name: 'BLOCK_ERR', groups: ['On-line'], edit: '', live: '' },
    { name: 'EXEC_TIME', groups: ['On-line'], edit: '', live: running ? '16' : '0' },
    { name: 'MCOMMAND', groups: ['On-line'], edit: '', live: 'In Service' },
    { name: 'MERROR', groups: ['On-line'], edit: '', live: '' },
    { name: 'MSTATE', groups: ['On-line'], edit: '', live: running ? 'In Service' : 'Not Downloaded' },
    { name: 'MSTATUS', groups: ['On-line'], edit: '', live: '' },
    { name: 'ONTIME', groups: ['On-line'], edit: '', live: running ? 'True' : 'False' },
    { name: 'VERSION', groups: ['On-line'], edit: '', live: '1' }
  ]
  const shown = rows.filter(r => r.groups.some(g => filters.includes(g)))

  // ---- Diagram block --------------------------------------------------------------------------------------------------------
  const block = (name: 'DI1' | 'DO1', top: number): JSX.Element => {
    const isDo = name === 'DO1'
    const dst = isDo ? outDst : inDst
    const pin = isDo ? 'IO_OUT' : 'IO_IN'
    const field = isDo ? 'OUT_D' : 'FIELD_VAL_D'
    const hw = dst ? channelPath(dst) : ''
    return <div className="cs7-block-wrap" style={{ top }}>
      <div className="cs7-block-type">{isDo ? 'DO' : 'DI'}</div>
      <div className={'cs7-block' + (sel === name ? ' selected' : '')} data-block={name} role="button" aria-label={`${name} function block`}
        onClick={e => { e.stopPropagation(); select(name) }}>
        <div className="cs7-block-title">{name}<BlockIcon /></div>
        {isDo ? <>
          <div className="cs7-pins"><span className="in">CAS_IN_D</span><span className="out">BKCAL_OUT_D</span>{online && <em>{val(doOut)}</em>}</div>
          <div className="cs7-pins"><span /><span className="out">OUT_D</span>{online && <em>{val(doOut)}</em>}</div>
        </> : <div className="cs7-pins"><span className="in">SIMULATE_IN_D</span><span className="out">OUT_D</span>{online && <em>{val(m.state)}</em>}</div>}
        <div className="cs7-block-foot">#{isDo ? 2 : 1}</div>
        {sel === name && <><i className="h tl" /><i className="h tr" /><i className="h bl" /><i className="h br" /></>}
      </div>
      {dst && <div className="cs7-io-text">{hw && <div>{pin}={hw}/{field}</div>}<div>{pin}={dst}/{field}</div></div>}
    </div>
  }

  return (
    <Cs7Chrome tag={tag} title={title} online={online} tab={tab} setTab={setTab} zoom={zoom} setZoom={setZoom} controller={controller}
      onSave={save} onDownload={() => setDialog({ t: 'download' })} onAssign={() => setDialog({ t: 'assign' })} onProps={() => setDialog({ t: 'props' })}
      goOnline={goOnline} alarmOff="DISC_ALM is already defined: edit it in the Alarm View"
      setValue={{ off: sel === 'DO1' && row === 'SP_D' ? undefined : 'Select DO1, then the SP_D parameter', run: () => setDialog({ t: 'spd' }) }}>

      <div className="cs7-main">
        <div className="cs7-left">
          <div className="cs7-hier" aria-label="Hierarchy View">
            <div className="cs7-hier-tree">
              <button type="button" className={'cs7-node' + (sel === null ? ' on' : '')} onClick={() => select(null)}>
                <span className="cs7-appicon small" aria-hidden="true"><i /><i /><i /></span>{tag}</button>
            </div>
            <div className="cs7-hier-list">
              {cm.blocks.filter(b => b.type === 'DI' || b.type === 'DO').map(b =>
                <button key={b.name} type="button" className={'cs7-node' + (sel === b.name ? ' on' : '')} aria-label={`Select ${b.name}`}
                  onClick={() => select(b.name as Sel)}><BlockIcon size={14} />{b.name}</button>)}
            </div>
          </div>
          <div className="cs7-params" aria-label="Parameter View">
            <div className="cs7-filterbar" data-filtered-by role="button" tabIndex={0} aria-label="Filtered by"
              title="Double-click to open Parameter Filtering" onDoubleClick={() => setDialog({ t: 'filter' })}>
              <span>Filtered by:</span>
              {USER_GROUPS.map(g => <i key={g} className={filters.includes(g) ? 'on' : ''} title={FILTER_LABEL[g]} />)}
              <b />
              {SYSTEM_GROUPS.map(g => <i key={g} className={filters.includes(g) ? 'on' : ''} title={FILTER_LABEL[g]} />)}
            </div>
            <div className="cs7-ptabs"><span className="on">Alphabetic</span><span title={NOT_IN_WORKSHOP}>Categorized</span></div>
            <div className="cs7-ptable">
              <table aria-label={`${tag}${sel ? '/' + sel : ''} parameters`}>
                <thead><tr><th>Parameter</th>{online ? <><th>On-line value</th><th>On Line Status Value</th></> : <th>Default</th>}</tr></thead>
                <tbody>
                  {shown.map(r => <tr key={r.name} data-param={r.name} className={row === r.name ? 'on' : ''}
                    onClick={() => setRow(r.name)} onDoubleClick={() => openParam(r.name)}>
                    <td>{r.name}</td>{online ? <><td>{r.live}</td><td>{r.status ?? ''}</td></> : <td>{r.edit}</td>}
                  </tr>)}
                  {Array.from({ length: Math.max(0, 10 - shown.length) }, (_, i) => <tr key={'pad' + i} className="pad"><td /><td />{online && <td />}</tr>)}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="cs7-right">
          <div className="cs7-upper">
            <div className={'cs7-diagram' + (dropping ? ' over' : '')} aria-label={`${tag} diagram`} onClick={() => select(null)}
              onDragOver={e => { if (e.dataTransfer.types.includes(DND)) { e.preventDefault(); setDropping(true) } }}
              onDragLeave={() => setDropping(false)}
              onDrop={e => { const label = e.dataTransfer.getData(DND); if (label) { e.preventDefault(); dropBlock(label) } }}>
              <div className="cs7-canvas" style={{ transform: `scale(${zoom})` }}>
                <div className="cs7-desc">Discrete Input monitoring module with alarm</div>
                {block('DI1', 40)}
                {hasDo && block('DO1', inDst ? 205 : 180)}
                <div className="cs7-tips" style={{ top: hasDo ? (outDst ? 380 : 345) : (inDst ? 205 : 170) }}>
                  <p>Configuration Tips:</p>
                  <ol>
                    <li>Select the function block (DI1) on the diagram, then set filtering to just &quot;Quick Config&quot;.</li>
                    <li>Modify the parameters presented as needed.<br />Configure the Device Signal Tag for IO_IN.<br />DISC_LIM is the alarm state, 1 or 0, for PV_D.<br />IO_OPTS may be used to Invert the input to determine PV_D.</li>
                    <li>Enable and modify priority of DISC_ALM from Alarms view if desired.</li>
                    <li>Set module properties:<br />Type a description (up to 24 characters).<br />Type the name of the primary control display (without extension).</li>
                    <li>Modify the History Collection parameters as desired.</li>
                  </ol>
                </div>
              </div>
            </div>
            <div className="cs7-palette" aria-label="Palette">
              {PALETTE_BEFORE.map(c => <PaletteHead key={c} label={c} />)}
              <PaletteHead label="IO" open={paletteOpen === 'IO'} onClick={() => setPaletteOpen(p => (p === 'IO' ? '' : 'IO'))} />
              {paletteOpen === 'IO' && <div className="cs7-pal-grid">
                {IO_PALETTE.map((label, i) => <div key={i} className="cs7-pal-item" data-palette={label} draggable={!online}
                  title={label === 'Discrete Output' ? 'Drag onto the diagram' : label}
                  onDragStart={e => { e.dataTransfer.setData(DND, label); e.dataTransfer.setData('text/plain', label); e.dataTransfer.effectAllowed = 'copy' }}>
                  <BlockIcon size={34} analog={/Analog|Alarm/.test(label)} /><span>{label}</span></div>)}
              </div>}
              {PALETTE_AFTER.map(c => <PaletteHead key={c} label={c} />)}
            </div>
          </div>
          <div className="cs7-alarms" aria-label="Alarm View">
            <table aria-label={`${tag} alarm view`}>
              <thead><tr>{['Alarm', 'Word', 'State', 'Parameter', 'Limit value', 'Enable', 'Inverted', 'Priority', '%P1 parameter', '%P2 parameter',
                'Functional Classification', 'Alarm Help', 'Alarm Description'].map(h => <th key={h}>{h}</th>)}</tr></thead>
              <tbody>
                <tr data-alarm="DISC_ALM">
                  <td>{online && alarmActive && <span className="cs7-bell" aria-label="Active alarm">🔔</span>}DISC_ALM</td>
                  <td>CFN</td>
                  <td>{online ? (alarmActive ? 'Active' : 'Inactive') : ''}</td>
                  <td>DI1/DISC_ACT</td>
                  <td>{online ? (m.alarmOnValue === false ? '0' : '1') :
                    <select aria-label="DISC_ALM Limit value" value={m.alarmOnValue === false ? '0' : '1'}
                      onChange={e => { const r = setDiscreteAlarm(tag, e.target.value === '1', !!alarm?.enabled); if (r) show(r) }}>
                      <option value="0">0</option><option value="1">1</option></select>}</td>
                  <td>{online ? (alarm?.enabled ? 'True' : 'False') :
                    <select aria-label="DISC_ALM Enable" value={alarm?.enabled ? 'True' : 'False'}
                      onChange={e => { const r = setDiscreteAlarm(tag, m.alarmOnValue !== false, e.target.value === 'True'); if (r) show(r) }}>
                      <option>False</option><option>True</option></select>}</td>
                  <td>False</td><td className="trunc">WARNING</td><td>DI1/DISC_LIM</td><td /><td>Not classified</td><td>False</td><td />
                </tr>
                <tr className="pad"><td colSpan={13} /></tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {dialog?.t === 'msg' && <W10MessageBox title="DeltaV Control Studio" icon={dialog.icon ?? 'warning'} onClose={() => setDialog(null)}
        buttons={[{ label: 'OK', onClick: () => setDialog(null), isDefault: true }]}><p role="alert">{dialog.text}</p></W10MessageBox>}
      {dialog?.t === 'filter' && <FilterDialog current={filters} onClose={() => setDialog(null)}
        onOk={picked => { if (online) setOnlineFilters(picked); else { const e = setFilters(tag, picked); if (e) show(e) } }} />}
      {dialog?.t === 'io' && <IoDialog tag={tag} block={dialog.block} onClose={() => setDialog(null)} />}
      {dialog?.t === 'mode' && <ModeDialog tag={tag} block={dialog.block} onClose={() => setDialog(null)} />}
      {dialog?.t === 'disclim' && <DiscLimDialog tag={tag} onClose={() => setDialog(null)} />}
      {dialog?.t === 'spd' && <SpdDialog tag={tag} onClose={() => setDialog(null)} />}
      {dialog?.t === 'assign' && <W10PickDialog title="Assign to Node" prompt="Select the node to assign this module to:" label="Node"
        options={Object.values(hardware.controllers).filter(c => c.commissioned).map(c => c.tag)} value={controller ?? ''}
        empty="No controller is commissioned: commission one in DeltaV Explorer first." onPick={node => assignToNode(tag, node)} onClose={() => setDialog(null)} />}
      {dialog?.t === 'props' && <ModulePropsDialog tag={tag} onClose={() => setDialog(null)} />}
      {dialog?.t === 'download' && <DownloadFlow tag={tag} onClose={() => setDialog(null)} />}
    </Cs7Chrome>
  )
}

export function PaletteHead({ label, open, onClick }: { label: string; open?: boolean; onClick?: () => void }): JSX.Element {
  return <button type="button" className={'cs7-pal-head' + (open ? ' open' : '')} disabled={!onClick} title={onClick ? label : NOT_IN_WORKSHOP} onClick={onClick}>
    <span className="cs7-pal-ico" aria-hidden="true">⟳</span>{label}</button>
}

/** The left column of a parameter Properties dialog (slides 245 / 269): greyed name, type, category, restore option. */
export function ParamSheet({ name, type, category, restoreChecked, children, onOk, onClose, okDisabled }: {
  name: string; type: string; category: string; restoreChecked?: boolean; children: ReactNode; onOk: () => void; onClose: () => void; okDisabled?: boolean
}): JSX.Element {
  return (
    <SimulatorDialog className="module-download-dialog w10-sheet cs7-psheet" label={`${name} Properties`} onClose={onClose}>
      <div className="cs7-ps-top">
        <div className="cs7-ps-fields">
          <label>Parameter name:<input aria-label="Parameter name" value={name} disabled /></label>
          <label>Parameter type:<select aria-label="Parameter type" disabled value={type}><option>{type}</option></select></label>
          <label>Parameter category:<select aria-label="Parameter category" disabled value={category}><option>{category}</option></select></label>
          <label className="w10-check"><input type="checkbox" aria-label="Restore parameter value after restart" disabled checked={!!restoreChecked} /><span>Restore parameter value after restart</span></label>
        </div>
        <div className="cs7-ps-buttons">
          <button type="button" className="w10-btn w10-default" disabled={okDisabled} onClick={onOk}>OK</button>
          <button type="button" className="w10-btn" onClick={onClose}>Cancel</button>
          <button type="button" className="w10-btn" disabled title={NOT_IN_WORKSHOP}>Help</button>
          <button type="button" className="w10-btn" disabled title={NOT_IN_WORKSHOP}>Filter...</button>
        </div>
      </div>
      <fieldset className="w10-group cs7-ps-props"><legend>Properties</legend>{children}</fieldset>
    </SimulatorDialog>
  )
}

export function ErrorBox({ text, onClose }: { text: string; onClose: () => void }): JSX.Element {
  return <W10MessageBox title="DeltaV Control Studio" icon="warning" onClose={onClose} buttons={[{ label: 'OK', onClick: onClose, isDefault: true }]}>
    <p role="alert">{text}</p></W10MessageBox>
}

/** Parameter Filtering (DeltaV-Configuration p 28): User group and System group check boxes; OK, Cancel, Select All. */
export function FilterDialog({ current, onOk, onClose }: { current: string[]; onOk: (picked: string[]) => void; onClose: () => void }): JSX.Element {
  const [picked, setPicked] = useState<string[]>(current)
  const box = (g: string): JSX.Element => <label key={g} className="w10-check w10-check-tight"><input type="checkbox" aria-label={FILTER_LABEL[g]}
    checked={picked.includes(g)} onChange={() => setPicked(p => p.includes(g) ? p.filter(x => x !== g) : [...p, g])} /><span>{FILTER_LABEL[g]}</span></label>
  return (
    <SimulatorDialog className="module-download-dialog w10-sheet cs7-filter" label="Parameter Filtering" onClose={onClose}>
      <div className="cs7-filter-body">
        <div className="cs7-filter-groups">
          <fieldset className="w10-group"><legend>User group</legend><div className="w10-checks">{USER_GROUPS.map(box)}</div></fieldset>
          <fieldset className="w10-group"><legend>System group</legend><div className="w10-checks">{SYSTEM_GROUPS.map(box)}</div></fieldset>
        </div>
        <div className="cs7-ps-buttons">
          <button type="button" className="w10-btn w10-default" onClick={() => { onOk(picked); onClose() }}>OK</button>
          <button type="button" className="w10-btn" onClick={onClose}>Cancel</button>
          <button type="button" className="w10-btn" onClick={() => setPicked([...COURSE7009_FILTER_GROUPS])}>Select All</button>
        </div>
      </div>
    </SimulatorDialog>
  )
}

const CARD_TYPE: Record<string, string> = { DI: 'Discrete Input', DO: 'Discrete Output', AI: 'Analog Input', AO: 'Analog Output' }
const DST_PARAMS: Record<string, string[]> = { DI: ['FIELD_VAL_D'], DO: ['OUT_D', 'READBACK_D'], AI: ['FIELD_VAL'], AO: ['OUT'] }

/** IO_IN / IO_OUT Properties (Steps 7 and 10; DeltaV-Configuration pp 290-291): a path box with Browse... */
function IoDialog({ tag, block, onClose }: { tag: string; block: 'DI1' | 'DO1'; onClose: () => void }): JSX.Element {
  const isDo = block === 'DO1'
  const param = isDo ? 'IO_OUT' : 'IO_IN'
  const hw = useStore(s => s.hardware)
  const current = (isDo ? hw.discreteOutputBindings?.[tag] : hw.discreteBindings?.[tag]) ?? ''
  const [path, setPath] = useState(current ? `${current}/${isDo ? 'OUT_D' : 'FIELD_VAL_D'}` : '')
  const [browse, setBrowse] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ok = (): void => {
    const s = useStore.getState()
    const dst = path.split('/')[0].trim().toUpperCase()
    const m = s.modules[tag]
    const err = isDo ? compositeDoBindingError(s.hardware, m, dst) : discreteBindingError(s.hardware, m, dst)
    if (err) { setError(dst ? `${dst}: ${err}.` : err); return }
    const e = setIoDst(tag, dst, isDo ? 'DO' : 'DI')
    if (e) { setError(e); return }
    onClose()
  }
  return (
    <ParamSheet name={param} type={isDo ? 'Output hardware reference' : 'Input hardware reference'} category="I/O" onOk={ok} onClose={onClose}>
      <label className="cs7-ps-path">Path:<span className="w10-row"><input aria-label={`${param} path`} value={path} onChange={e => setPath(e.target.value)} />
        <button type="button" className="w10-btn" onClick={() => setBrowse(true)}>Browse...</button></span></label>
      {browse && <IoBrowse kind={isDo ? 'DO' : 'DI'} onPick={p => setPath(p)} onClose={() => setBrowse(false)} />}
      {error && <ErrorBox text={error} onClose={() => setError(null)} />}
    </ParamSheet>
  )
}

/** Browse: Look in All Device Tags -> double-click a Device Tag -> double-click its parameter. */
export function IoBrowse({ kind, onPick, onClose }: { kind: 'DI' | 'DO' | 'AI' | 'AO'; onPick: (path: string) => void; onClose: () => void }): JSX.Element {
  const hw = useStore(s => s.hardware)
  const [lookIn, setLookIn] = useState<'all' | 'unassigned'>('all')
  const [device, setDevice] = useState<string | null>(null)
  const [picked, setPicked] = useState<string | null>(null)
  const tags = browseDeviceTags(hw, lookIn).map(r => ({ name: r.name, type: CARD_TYPE[findDst(hw, r.name)?.card.type ?? ''] ?? 'Device Tag' }))
  const params = device ? (DST_PARAMS[findDst(hw, device)?.card.type ?? kind] ?? []).map(p => ({ name: p, type: 'Parameter' })) : []
  const rows = device ? params : tags
  const open = (name: string | null): void => {
    if (!name) return
    if (!device) { setDevice(name); setPicked(null); return }
    onPick(`${device}/${name}`); onClose()
  }
  return (
    <SimulatorDialog className="module-download-dialog w10-sheet w10-child w10-browse" label="Browse" onClose={onClose}>
      <label className="w10-lr w10-lookin"><span>Look in:</span>
        {device ? <span className="cs7-lookin-dev"><input aria-label="Look in" value={device} readOnly />
          <button type="button" className="w10-btn cs7-up" title="Up one level" aria-label="Up one level" onClick={() => { setDevice(null); setPicked(null) }}>↑</button></span>
          : <select aria-label="Look in" value={lookIn} onChange={e => { setLookIn(e.target.value as 'all' | 'unassigned'); setPicked(null) }}>
            <option value="all">All Device Tags</option><option value="unassigned">Unassigned I/O References</option></select>}
      </label>
      <div className="w10-listbox">
        <table className="w10-list" aria-label={device ? `${device} parameters` : 'Device Tags'}>
          <thead><tr><th>Object Name</th><th>Object Type</th></tr></thead>
          <tbody>{rows.map(r => <tr key={r.name} className={picked === r.name ? 'sel' : ''} onClick={() => setPicked(r.name)} onDoubleClick={() => open(r.name)}>
            <td>{r.name}</td><td>{r.type}</td></tr>)}</tbody>
        </table>
      </div>
      <div className="w10-buttons">
        <button type="button" className="w10-btn" disabled={!picked} onClick={() => open(picked)}>OK</button>
        <button type="button" className="w10-btn" onClick={onClose}>Cancel</button>
        <button type="button" className="w10-btn" disabled title={NOT_IN_WORKSHOP}>Help</button>
      </div>
    </SimulatorDialog>
  )
}

/** MODE Properties (slide 269; Step 11 changes DO1 Target from Cascade to Auto). */
function ModeDialog({ tag, block, onClose }: { tag: string; block: 'DI1' | 'DO1'; onClose: () => void }): JSX.Element {
  const m = useStore(s => s.modules[tag])
  const isDo = block === 'DO1'
  const current = isDo && m?.type === 'DI' ? m.doModeTarget ?? 'CAS' : 'AUTO'
  const [target, setTarget] = useState<string>(current)
  const [error, setError] = useState<string | null>(null)
  const permitted = isDo ? ['OOS', 'MAN', 'AUTO', 'CAS'] : ['OOS', 'MAN', 'AUTO']
  const ok = (): void => {
    if (!isDo || target === current) { onClose(); return }
    const e = setModeTarget(tag, target as 'CAS' | 'AUTO' | 'MAN' | 'OOS')
    if (e) setError(e); else onClose()
  }
  const box = (k: string, label: string): JSX.Element => <label className="w10-check w10-check-tight"><input type="checkbox" disabled checked={permitted.includes(k)} /><span>{label}</span></label>
  return (
    <ParamSheet name="MODE" type="Mode" category="Operating" onOk={ok} onClose={onClose}>
      <fieldset className="w10-group cs7-permitted"><legend>Permitted Modes</legend>
        <div className="cs7-perm-grid">
          {box('OOS', 'Out of service')}{box('CAS', 'Cascade')}{box('MAN', 'Manual')}{box('RCAS', 'Remote Cascade')}{box('AUTO', 'Auto')}{box('ROUT', 'Remote Out')}
        </div>
      </fieldset>
      <div className="cs7-mode-row">
        <label>Normal mode:<select aria-label="Normal mode" disabled value={isDo ? 'CAS' : 'AUTO'}>{permitted.map(k => <option key={k} value={k}>{MODE_NAME[k]}</option>)}</select></label>
        <label>Actual mode:<input aria-label="Actual mode" disabled value="" /></label>
      </div>
      <label className="cs7-mode-target">Target:<select aria-label="Target" value={target} disabled={!isDo} onChange={e => setTarget(e.target.value)}>
        {permitted.map(k => <option key={k} value={k}>{MODE_NAME[k]}</option>)}</select></label>
      {error && <ErrorBox text={error} onClose={() => setError(null)} />}
    </ParamSheet>
  )
}

/** DISC_LIM Properties: the alarm state (1 or 0) of PV_D - the same value as the DISC_ALM Limit value in the Alarm View. */
function DiscLimDialog({ tag, onClose }: { tag: string; onClose: () => void }): JSX.Element {
  const m = useStore(s => s.modules[tag])
  const di = m?.type === 'DI' ? m : undefined
  const [v, setV] = useState(di?.alarmOnValue === false ? '0' : '1')
  const [error, setError] = useState<string | null>(null)
  const ok = (): void => {
    const e = setDiscreteAlarm(tag, v === '1', !!di?.alarms.find(a => a.type === 'HI')?.enabled)
    if (e) setError(e); else onClose()
  }
  return <ParamSheet name="DISC_LIM" type="Unsigned8" category="Alarms" onOk={ok} onClose={onClose}>
    <label className="cs7-ps-path">Value:<select aria-label="DISC_LIM value" value={v} onChange={e => setV(e.target.value)}><option value="0">0</option><option value="1">1</option></select></label>
    {error && <ErrorBox text={error} onClose={() => setError(null)} />}
  </ParamSheet>
}

/** On-line SP_D (Step 17): modeled on the SP_D Properties box (slide 245) with the value to write. */
function SpdDialog({ tag, onClose }: { tag: string; onClose: () => void }): JSX.Element {
  const m = useStore(s => s.modules[tag])
  const di = m?.type === 'DI' ? m : undefined
  const [v, setV] = useState(di?.doCommanded ? '1' : '0')
  const [error, setError] = useState<string | null>(null)
  const ok = (): void => {
    if (!di?.hasDoBlock) return setError(`${tag} has no DO1 block.`)
    if (di.downloaded === false) return setError(`${tag} is not downloaded. Download the module before writing SP_D.`)
    if (di.doModeTarget !== 'AUTO' && di.doModeTarget !== 'MAN') return setError(`${tag}/DO1/SP_D cannot be written: the DO1 MODE target is ${MODE_NAME[di.doModeTarget ?? 'CAS']}, not Auto.`)
    const e = writeSpD(tag, v === '1' ? 1 : 0)
    if (e) setError(e); else onClose()
  }
  return <ParamSheet name="SP_D" type="Named Set" category="Operating" onOk={ok} onClose={onClose}>
    <label className="cs7-ps-path">Named set:<input aria-label="Named set" disabled value="$on_off" /></label>
    <label className="cs7-ps-path">Named state:<select aria-label="SP_D value" value={v} onChange={e => setV(e.target.value)}>
      <option value="0">0 (Off)</option><option value="1">1 (On)</option></select></label>
    {error && <ErrorBox text={error} onClose={() => setError(null)} />}
  </ParamSheet>
}

/** Module Properties (Step 13; slide 169): General | Execution | Displays | Tools; Displays > Primary control = Tank101. */
export function ModulePropsDialog({ tag, onClose }: { tag: string; onClose: () => void }): JSX.Element {
  const cm = useDv09Cm(s => s.cms[tag])
  const m = useStore(s => s.modules[tag])
  const [tab, setTab] = useState('General')
  const [primary, setPrimary] = useState(m && 'primaryDisplay' in m ? m.primaryDisplay ?? '' : '')
  const [detail, setDetail] = useState(m && 'detailDisplay' in m ? m.detailDisplay ?? '' : '')
  const [restore, setRestore] = useState(!!cm?.restoreAfterRestart)
  const [behavior, setBehavior] = useState<string>(cm?.downloadBehavior ?? 'Preserve critical block values')
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { propertiesOpened(tag) }, [tag])
  const ok = (): void => {
    const before = m && 'primaryDisplay' in m ? m.primaryDisplay ?? '' : ''
    const beforeDetail = m && 'detailDisplay' in m ? m.detailDisplay ?? '' : ''
    if (primary.trim() !== before || detail.trim() !== beforeDetail) {
      if (!m) { setError(`${tag} has no function block yet. Add a block from the palette before setting its displays.`); return }
      const e = setPrimaryDisplay(tag, primary.replace(/\.grf$/i, ''), detail.replace(/\.grf$/i, ''))
      if (e) { setError(e); return }
    }
    if (restore !== !!cm?.restoreAfterRestart || behavior !== (cm?.downloadBehavior ?? 'Preserve critical block values')) {
      const e = setModuleGeneral(tag, { restoreAfterRestart: restore, downloadBehavior: behavior })
      if (e) { setError(e); return }
    }
    onClose()
  }
  return (
    <SimulatorDialog className="module-download-dialog w10-sheet cs7-mprops" label={`${tag} Properties`} onClose={onClose}>
      <div className="w10-tabs" role="tablist">{['General', 'Execution', 'Displays', 'Tools'].map(t =>
        <button key={t} type="button" role="tab" aria-selected={t === tab} className={t === tab ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>)}</div>
      <div className="w10-page cs7-mprops-page">
        {tab === 'General' && <>
          <div className="w10-info"><span>Object type:</span><span>Module</span><span>Area:</span><span>{cm?.area}</span><span>Template:</span><span>{cm?.template ?? ''}</span></div>
          <label className="w10-tb">Description:<input aria-label="Description" value={cm?.description ?? ''} disabled /></label>
          <div className="cs7-mprops-checks">
            <label className="w10-check w10-check-tight"><input type="checkbox" disabled /><span>Work in progress</span></label>
            <label className="w10-check w10-check-tight"><input type="checkbox" aria-label="Restore parameter values after restart" checked={restore} onChange={e => setRestore(e.target.checked)} /><span>Restore parameter values after restart</span></label>
          </div>
          <label className="w10-tb">Parameter download behavior:<select aria-label="Parameter download behavior" value={behavior} onChange={e => setBehavior(e.target.value)}>
            {DOWNLOAD_BEHAVIORS.map(b => <option key={b}>{b}</option>)}</select></label>
        </>}
        {tab === 'Execution' && <label className="w10-tb">Scan rate:<select disabled aria-label="Scan rate"><option>1 sec</option></select></label>}
        {tab === 'Displays' && <>
          <label className="w10-tb">Primary control:<input aria-label="Primary control" value={primary} onChange={e => setPrimary(e.target.value)} /></label>
          <label className="w10-tb">Detail:<input aria-label="Detail" list="cs7-detail-displays" value={detail} onChange={e => setDetail(e.target.value)} /></label>
          <datalist id="cs7-detail-displays">
            <option value="ILOCK2_DETAIL" />
            <option value="ILOCK4_DETAIL" />
            <option value="ILOCK8_DETAIL" />
            <option value="ILOCK16_DETAIL" />
          </datalist>
          <label className="w10-tb">Instrument:<input aria-label="Instrument" disabled value="" /></label>
          <p className="w10-note">Type the display name without the .grf extension.</p>
        </>}
        {tab === 'Tools' && <p className="w10-note">No tools are configured for this module.</p>}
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

const DL_STEPS = ['Performing Upload Checks', 'Performing Pre-download Checks', 'Verifying Configuration', 'Generating', 'Downloading', 'Updating Download Status'] as const

/** Download (Step 15): pre-checks with message boxes, save prompt, confirmation, then the Downloading window of Module 2. */
export function DownloadFlow({ tag, onClose }: { tag: string; onClose: () => void }): JSX.Element {
  const cm = useDv09Cm(s => s.cms[tag])
  const controller = useLibrary(s => s.assignments[tag])
  const ctl = useStore(s => (controller ? s.hardware.controllers[controller] : undefined))
  const [stage, setStage] = useState<'check' | 'save' | 'confirm' | 'run'>('check')
  const [step, setStep] = useState(0)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (stage !== 'check' || !cm) return
    if (!controller) setError(`${tag} is not assigned to a node. Click Assign To Node first.`)
    else if (!useStore.getState().modules[tag]) setError(`${tag} has no function block, so there is nothing to download.`)
    else if (!ctl || !ctl.commissioned || controllerIsDown(ctl)) setError(`Controller ${controller} is not available.`)
    else setStage(cmDirty(cm) ? 'save' : 'confirm')
  }, [stage, cm, controller, ctl, tag])
  useEffect(() => {
    if (stage !== 'run' || step >= DL_STEPS.length) return
    const t = window.setTimeout(() => setStep(s => s + 1), 250)
    return () => window.clearTimeout(t)
  }, [stage, step])
  if (error) return <ErrorBox text={error} onClose={onClose} />
  if (stage === 'save') return <W10MessageBox title="DeltaV Control Studio" icon="question" onClose={onClose} buttons={[
    { label: 'Yes', isDefault: true, onClick: () => { const e = saveModule(tag); if (e) setError(e); else setStage('confirm') } },
    { label: 'No', onClick: onClose }]}><p>{cm?.area}/{tag} has been modified. It must be saved before it is downloaded. Save it now?</p></W10MessageBox>
  if (stage === 'confirm') return <W10MessageBox title="Confirm Download" icon="question" onClose={onClose} buttons={[
    { label: 'Yes', onClick: () => {
      const blocked = cmExtensions.downloadError?.(tag)
      if (blocked) { setError(blocked); return }
      const e = downloadModule(tag)
      if (e) setError(e); else { setStep(0); setStage('run') }
    } },
    { label: 'No', isDefault: true, onClick: onClose }]}>
    <p>This will download &apos;{cm?.area}/{tag}&apos; to &apos;{controller}&apos;.</p><p>Are you sure you want to download?</p></W10MessageBox>
  if (stage !== 'run') return <></>
  const done = step >= DL_STEPS.length
  const pct = Math.round(100 * step / DL_STEPS.length)
  return (
    <SimulatorDialog className="module-download-dialog w10-sheet w10-downloading" label={done ? 'Download complete' : 'Downloading Selected Objects'} onClose={done ? onClose : () => undefined}>
      <div className="dls-top">
        <p className="dls-info">The items you selected are being downloaded. The download process is fully automatic. When the download completes, the items you selected will be updated to indicate their status.</p>
        <DvRobot bubble={done ? 'Complete' : undefined} />
      </div>
      <div className="dls-mid">
        <ul className="dls-steps" aria-label="Downloading Selected Objects">
          {DL_STEPS.map((name, i) => { const st = i < step ? 'done' : i === step ? 'now' : 'todo'
            return <li key={name} className={`dls-${st}`}><span className="dls-check">{st === 'done' ? '✓' : ''}</span>{name}</li> })}
        </ul>
        <div className="dls-log" role="log" aria-label="Download log">{done && <div>{cm?.area}/{tag}: downloaded to {controller}</div>}</div>
      </div>
      <div className="dls-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}><div className="dls-fill" style={{ width: `${pct}%` }} /><span>{pct}%</span></div>
      {done && <p className="dls-status" role="status" data-module-download-done>Download complete</p>}
      <div className="w10-buttons">
        <button type="button" className="w10-btn" disabled>Cancel</button>
        <button type="button" className="w10-btn w10-default" disabled={!done} onClick={onClose}>Close</button>
      </div>
    </SimulatorDialog>
  )
}

export type Cs7Tab = 'Home' | 'On-Line' | 'Diagram' | 'View'

/** The frame of a Course 7009 Control Studio window (slides 113 / 135): quick access toolbar + title, tabs, ribbon, and the blue
 *  status bar. `children` is the main area (Hierarchy / Parameter / Diagram / Palette / Alarm views) and the dialogs. */
export function Cs7Chrome({ tag, title, online, tab, setTab, zoom, setZoom, controller, onSave, onDownload, onAssign, onProps, goOnline, alarmOff, setValue, onDrillDown, onBackOut, children }: {
  tag: string; title: string; online: boolean; tab: Cs7Tab; setTab: (t: Cs7Tab) => void; zoom: number; setZoom: (f: (z: number) => number) => void
  controller: string | undefined; onSave: () => void; onDownload: () => void; onAssign: () => void; onProps: () => void; goOnline: (v: boolean) => void
  alarmOff: string; setValue: { off?: string; run: () => void }; onDrillDown?: () => void; onBackOut?: () => void; children: ReactNode
}): JSX.Element {
  const [fileOpen, setFileOpen] = useState(false)
  const zoomIn = (): void => setZoom(z => Math.min(2, +(z + 0.1).toFixed(2)))
  const zoomOut = (): void => setZoom(z => Math.max(0.5, +(z - 0.1).toFixed(2)))
  const closeFirst = online ? 'Close the On-Line view first' : undefined
  return (
    <div className="display studio cs7" data-dv09-studio={tag} data-cs7009-studio={tag} onClick={() => { if (fileOpen) setFileOpen(false) }}>
      <div className="cs7-titlebar">
        <div className="cs7-qat" role="toolbar" aria-label="Quick access">
          <span className="cs7-appicon" aria-hidden="true"><i /><i /><i /></span>
          <button type="button" title="Save" aria-label="Save" disabled={online} onClick={onSave}><RibbonGlyph name="save" size={14} /></button>
          <button type="button" title={NOT_IN_WORKSHOP} aria-label="Undo" disabled><RibbonGlyph name="undo" size={14} /></button>
          <button type="button" title={NOT_IN_WORKSHOP} aria-label="Redo" disabled><RibbonGlyph name="redo" size={14} /></button>
          <button type="button" title={NOT_IN_WORKSHOP} aria-label="Download" disabled><RibbonGlyph name="download" size={14} /></button>
          <button type="button" title={NOT_IN_WORKSHOP} aria-label="Customize Quick Access Toolbar" disabled>▾</button>
        </div>
        <div className="cs7-title" data-cs7-title>{title}</div>
      </div>
      <div className="cs7-tabs" role="tablist" style={{ position: 'relative' }}>
        <button type="button" className="cs7-file" aria-label="File" onClick={e => { e.stopPropagation(); setFileOpen(v => !v) }}>File</button>
        {fileOpen && (
          <div className="ctx-menu" role="menu" aria-label="Control Studio File menu" style={{ position: 'absolute', left: 4, top: 26, zIndex: 50 }} onClick={e => e.stopPropagation()}>
            <button type="button" role="menuitem" className="ctx-item" onClick={() => { setFileOpen(false); useUi.setState({ studioTag: null }) }}>
              New...
            </button>
            <button type="button" role="menuitem" className="ctx-item" disabled={online} onClick={() => { setFileOpen(false); onSave() }}>
              Save
            </button>
          </div>
        )}
        {(online ? ['On-Line', 'Home', 'Diagram', 'View'] as const : ['Home', 'Diagram', 'View'] as const).map(t =>
          <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>)}
        <span className="cs7-help" aria-hidden="true">?</span>
      </div>
      <div className="cs7-ribbon">
        {tab === 'On-Line' && <>
          <RGroup label="Value">
            <RBtn glyph="parameters" label="Set Value" onClick={setValue.run} off={setValue.off} />
            <RBtn glyph="history" label="Trend" off={NOT_IN_WORKSHOP} />
          </RGroup>
          <RGroup label="Advanced"><RBtn glyph="tune" label="Tune with Insight" off={NOT_IN_WORKSHOP} /><RBtn glyph="predict" label="MPC Operate" off={NOT_IN_WORKSHOP} /><RBtn glyph="neural" label="Neural" off={NOT_IN_WORKSHOP} /></RGroup>
          <RGroup label="Close"><RBtn glyph="edit" label="Close On-Line View" onClick={() => goOnline(false)} /><RBtn glyph="onlineDebug" label="Debug" off={NOT_IN_WORKSHOP} /></RGroup>
        </>}
        {tab === 'Home' && <>
          <RGroup label="Clipboard"><RBtn glyph="paste" label="Paste" off={NOT_IN_WORKSHOP} /><RStack><RBtn small glyph="cut" label="Cut" off={NOT_IN_WORKSHOP} /><RBtn small glyph="copy" label="Copy" off={NOT_IN_WORKSHOP} /></RStack></RGroup>
          <RGroup label="Module">
            <RBtn glyph="download" label="Download" onClick={onDownload} off={closeFirst} />
            <RBtn glyph="assign" label="Assign To Node" onClick={onAssign} off={closeFirst} />
            <RStack>
              <RBtn small glyph="collection" label="History Collection" onClick={() => useM9ExplorerUi.getState().open({ t: 'historyCollection', tag })} off={closeFirst} />
              <RBtn small glyph="recorder" label="History Recorder" off={NOT_IN_WORKSHOP} />
              <RBtn small glyph="properties" label="Properties" onClick={onProps} off={closeFirst} />
            </RStack>
          </RGroup>
          <RGroup label="Insert">
            <RBtn glyph="moduleParameter" label="Module Parameter" off={NOT_IN_WORKSHOP} />
            <RStack><RBtn small glyph="custom" label="Custom" off={NOT_IN_WORKSHOP} /><RBtn small glyph="textBox" label="Text Box" off={NOT_IN_WORKSHOP} /><RBtn small glyph="stateItem" label="State Item" off={NOT_IN_WORKSHOP} /></RStack>
            <RStack><RBtn small glyph="generic" label="Step Action" off={NOT_IN_WORKSHOP} /><RBtn small glyph="generic" label="Phase Parameter" off={NOT_IN_WORKSHOP} /><RBtn small glyph="generic" label="Batch Parameter" off={NOT_IN_WORKSHOP} /></RStack>
          </RGroup>
          <RGroup label="Alarms">
            <RBtn glyph="alarm" label="Alarm" off={alarmOff} />
            <RBtn glyph="alarmGroups" label="Alarm Groups Configuration" off={NOT_IN_WORKSHOP} />
            <RBtn glyph="alarmGroupRefs" label="Alarm Groups Assignment References" off={NOT_IN_WORKSHOP} />
          </RGroup>
          <RGroup label="Algorithm">
            <RBtn glyph="editObject" label="Edit Object" onClick={onDrillDown} off={onDrillDown ? closeFirst : NOT_IN_WORKSHOP} />
            <RBtn glyph="drillDown" label="Drill Down" onClick={onDrillDown} off={onDrillDown ? closeFirst : NOT_IN_WORKSHOP} />
            <RBtn glyph="backOut" label="Back Out" onClick={onBackOut} off={onBackOut ? closeFirst : NOT_IN_WORKSHOP} />
          </RGroup>
          <RGroup label="Diagram Mode">
            <RBtn glyph="onlineDebug" label="On-Line" active={online} onClick={() => goOnline(true)} off={online ? 'Already on-line' : undefined} />
            <RBtn glyph="onlineDebug" label="Debug" off={NOT_IN_WORKSHOP} />
            <RBtn glyph="edit" label="Edit" active={!online} onClick={() => goOnline(false)} off={online ? undefined : 'Already in Edit mode'} />
          </RGroup>
          <RGroup label="Class"><RBtn glyph="configure" label="Configure" off={NOT_IN_WORKSHOP} /><RBtn glyph="namedSet" label="Named Set" off={NOT_IN_WORKSHOP} /></RGroup>
          <RGroup label="Advanced"><RBtn glyph="tune" label="Tune with Insight" off={NOT_IN_WORKSHOP} /><RBtn glyph="predict" label="Predict" off={NOT_IN_WORKSHOP} /><RBtn glyph="neural" label="Neural" off={NOT_IN_WORKSHOP} /></RGroup>
        </>}
        {(tab === 'Diagram' || tab === 'View') && <RGroup label="Zoom">
          <RBtn glyph="zoomIn" label="Zoom In" onClick={zoomIn} />
          <RBtn glyph="zoomOut" label="Zoom Out" onClick={zoomOut} />
          <RBtn glyph="reset" label="100%" onClick={() => setZoom(() => 1)} />
        </RGroup>}
      </div>
      {children}
      <div className="cs7-status">
        <span>Press F1 for Help.</span>
        <span className="cs7-status-r" data-cs7-assigned>Assigned to: {controller ?? '<unassigned>'}</span>
        <span>{Math.round(zoom * 100)}%</span>
        <button type="button" aria-label="Zoom out" onClick={zoomOut}>−</button>
        <span className="cs7-slider" aria-hidden="true"><i style={{ left: `${(zoom - 0.5) / 1.5 * 100}%` }} /></span>
        <button type="button" aria-label="Zoom in" onClick={zoomIn}>+</button>
      </div>
    </div>
  )
}

/** The Parameter View of a Course 7009 Control Studio: Filtered by (3 user + 5 system boxes), Alphabetic tab, and the table
 *  (Edit: Parameter | Default; On-line: Parameter | On-line value | On Line Status Value). */
export interface Cs7ParamRow { name: string; groups: string[]; edit: string; live: string; status?: string }
export function Cs7ParameterView({ label, rows, filters, online, row, setRow, onFilter, onOpen }: {
  label: string; rows: Cs7ParamRow[]; filters: string[]; online: boolean; row: string | null; setRow: (r: string) => void; onFilter: () => void; onOpen: (name: string) => void
}): JSX.Element {
  const shown = rows.filter(r => r.groups.some(g => filters.includes(g)))
  return (
    <div className="cs7-params" aria-label="Parameter View">
      <div className="cs7-filterbar" data-filtered-by role="button" tabIndex={0} aria-label="Filtered by" title="Double-click to open Parameter Filtering" onDoubleClick={onFilter}>
        <span>Filtered by:</span>
        {USER_GROUPS.map(g => <i key={g} className={filters.includes(g) ? 'on' : ''} title={FILTER_LABEL[g]} />)}
        <b />
        {SYSTEM_GROUPS.map(g => <i key={g} className={filters.includes(g) ? 'on' : ''} title={FILTER_LABEL[g]} />)}
      </div>
      <div className="cs7-ptabs"><span className="on">Alphabetic</span><span title={NOT_IN_WORKSHOP}>Categorized</span></div>
      <div className="cs7-ptable">
        <table aria-label={`${label} parameters`}>
          <thead><tr><th>Parameter</th>{online ? <><th>On-line value</th><th>On Line Status Value</th></> : <th>Default</th>}</tr></thead>
          <tbody>
            {shown.map(r => <tr key={r.name} data-param={r.name} className={row === r.name ? 'on' : ''} onClick={() => setRow(r.name)} onDoubleClick={() => onOpen(r.name)}>
              <td>{r.name}</td>{online ? <><td>{r.live}</td><td>{r.status ?? ''}</td></> : <td>{r.edit}</td>}
            </tr>)}
            {Array.from({ length: Math.max(0, 10 - shown.length) }, (_, i) => <tr key={'pad' + i} className="pad"><td /><td />{online && <td />}</tr>)}
          </tbody>
        </table>
      </div>
    </div>
  )
}
