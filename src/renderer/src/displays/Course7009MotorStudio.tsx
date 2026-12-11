import { useEffect, useState } from 'react'
import { useStore } from '../engine/store'
import { useLibrary } from '../engine/libraryStore'
import {
  useDv09Cm, assignToNode, saveModule, setFilters, studioBlockSelected, studioOnline, studioOpened
} from '../engine/dv09Cm'
import {
  DEVICE_OPTIONS, deviceOptions, setCondition, setDeviceOption, setLoopIo, type DeviceOption
} from '../engine/dv09Loops'
import {
  allNamedSets7009, commandDc7009, dcStateLabels7009, setDcNamedSet7009, setDcSimulate7009
} from '../engine/course7009M6'
import { deviceBindingError } from '../engine/traditionalIo'
import { conditionSourceError } from '../engine/fbCondition'
import { SimulatorDialog } from '../components/SimulatorDialog'
import { W10MessageBox, W10PickDialog } from '../components/W10Dialogs'
import { ContextMenu } from '../components/LibraryExplorer'
import {
  BlockIcon, Cs7Chrome, Cs7ParameterView, DownloadFlow, ErrorBox, FilterDialog, IO_PALETTE, IoBrowse, ModulePropsDialog, NOT_IN_WORKSHOP,
  PALETTE_AFTER, PALETTE_BEFORE, PaletteHead, ParamSheet, channelPath, type Cs7ParamRow, type Cs7Tab
} from './Course7009ControlStudio'
import type { MotorModule, ValveModule } from '../engine/types'

// Course 7009 Module 6 (DeltaV Motor Control, PDF pp. 238-258):
// Authentic DeltaV v15 Control Studio for MTR-102 (MTR-11_ILOCK template, pp. 242-251) and XV-OPTION (VLVNC-11 / MTR-11, p. 257).
// Scope is strictly the Course 7009 workshops; every input is validated before calling engine helpers so errors appear in a
// Windows-style "DeltaV Control Studio" box (zero browser alerts).

type Dialog =
  | { t: 'filter' } | { t: 'assign' } | { t: 'props' } | { t: 'download' }
  | { t: 'io'; port: 'IO_IN_1' | 'IO_OUT_1' }
  | { t: 'opts' } | { t: 'masks' }
  | { t: 'named'; param: 'SP_D' | 'PV_D' }
  | { t: 'spdOnline' }
  | { t: 'simulate' }
  | { t: 'cndDesc'; block: 'CND1' | 'CND2' }
  | { t: 'cndDur'; block: 'CND1' | 'CND2' }
  | { t: 'cndExpr'; block: 'CND1' | 'CND2' }
  | { t: 'msg'; text: string }

export function Course7009MotorStudio({ tag }: { tag: string }): JSX.Element {
  const cm = useDv09Cm(s => s.cms[tag])
  const m = useStore(s => s.modules[tag])
  const hardware = useStore(s => s.hardware)
  const liveAlarms = useStore(s => s.alarms)
  const controller = useLibrary(s => s.assignments[tag])
  useStore(s => s.rev)

  const [online, setOnline] = useState(false)
  const [tab, setTab] = useState<Cs7Tab>('Home')
  const [sel, setSel] = useState<string | null>('DC1')
  const [row, setRow] = useState<string | null>(null)
  const [onlineFilters, setOnlineFilters] = useState<string[]>(['Common Configuration', 'On-line'])
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [zoom, setZoom] = useState(1)
  const [paletteOpen, setPaletteOpen] = useState('Logical')
  const [menu, setMenu] = useState<{ x: number; y: number; block: string } | null>(null)

  useEffect(() => { studioOpened(tag) }, [tag])
  useEffect(() => {
    if (!menu) return
    const close = (): void => setMenu(null)
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [menu])

  if (!cm || !m || (m.type !== 'MOTOR' && m.type !== 'VALVE')) {
    return <div className="display studio"><div className="exp-empty">{tag} was not found.</div></div>
  }

  const dev = m as MotorModule | ValveModule
  const motor = m.type === 'MOTOR' ? (m as MotorModule) : undefined
  const hasInterlockBlocks = !!motor?.ownedBlocks?.CND1
  const binding = hardware.deviceBindings?.[tag]
  const inDst = binding?.input ?? ''
  const outDst = binding?.output ?? ''
  const simulateD = cm.loop?.simulateD === true
  const running = dev.downloaded !== false && cm.deployed !== undefined
  const active = m.type === 'MOTOR' ? m.running : m.open
  const commanded = m.type === 'MOTOR' ? m.commanded : m.commandedOpen
  const labels = dcStateLabels7009(tag)
  const pvText = labels.pv[active ? 1 : 0]
  const spText = labels.sp[commanded ? 1 : 0]
  const filters = online ? onlineFilters : cm.filters
  const title = online
    ? `[${cm.area}/${tag} [On-Line Mode ] ${running ? 'Running' : 'Not Downloaded'}] - Control Studio`
    : `[${cm.area}/${tag}] - Control Studio`

  const show = (text: string): void => setDialog({ t: 'msg', text })
  const select = (b: string | null): void => {
    setSel(b); setRow(null)
    if (online && b) studioBlockSelected(tag, b)
  }
  const goOnline = (v: boolean): void => {
    setOnline(v); setRow(null); setTab(v ? 'On-Line' : 'Home')
    if (v) studioOnline(tag)
  }
  const save = (): void => { const e = saveModule(tag); if (e) show(e) }

  // ---- Parameter View rows (pp. 242, 247, 249) ---------------------------------------------------------------------------
  const bad = !!(dev.ioInputBad || dev.ioOutputBad) && !simulateD
  const statusGood = bad ? 'Bad:NonSpecific:NotLimited' : 'GoodNonCascade:NonSpecific:NotLimited'
  const cnd = sel && (sel === 'CND1' || sel === 'CND2') ? motor?.ownedBlocks?.[sel] : undefined

  let rows: Cs7ParamRow[] = []
  if (sel === 'DC1') {
    const optsCount = Object.values(deviceOptions(dev, cm)).filter(Boolean).length
    rows = [
      { name: 'CFM_ACT1_TIME', groups: ['Quick Configuration', 'Common Configuration'], edit: '5', live: '5' },
      { name: 'CFM_ACT2_TIME', groups: ['Common Configuration'], edit: '10', live: '10' },
      { name: 'CFM_PASS_TIME', groups: ['Quick Configuration', 'Common Configuration'], edit: '5', live: '5' },
      { name: 'DC_STATE', groups: ['On-line'], edit: 'Confirmed Passive', live: dev.dcState },
      { name: 'DEVICE_OPTS', groups: ['Quick Configuration', 'Common Configuration'], edit: optsCount ? 'Non-zero' : 'Zero', live: optsCount ? 'Non-zero' : 'Zero' },
      { name: 'FV_D', groups: ['Common Configuration', 'On-line'], edit: labels.pv[0], live: pvText, status: statusGood },
      { name: 'INTERLOCK_D', groups: ['Connectors', 'On-line'], edit: '0', live: dev.interlock ? '1' : '0' },
      { name: 'IO_IN_1', groups: ['Quick Configuration', 'Common Configuration', 'I/O References'], edit: inDst ? `${inDst}/FIELD_VAL_D` : '', live: inDst ? `${inDst}/FIELD_VAL_D` : '' },
      { name: 'IO_IN_2', groups: ['Common Configuration', 'I/O References'], edit: '', live: '' },
      { name: 'IO_OUT_1', groups: ['Quick Configuration', 'Common Configuration', 'I/O References'], edit: outDst ? `${outDst}/OUT_D` : '', live: outDst ? `${outDst}/OUT_D` : '' },
      { name: 'IO_OUT_2', groups: ['Common Configuration', 'I/O References'], edit: '', live: '' },
      { name: 'MODE', groups: ['Common Configuration', 'On-line'], edit: 'Auto/', live: 'Auto' },
      { name: 'OUT_D', groups: ['Connectors', 'On-line'], edit: '0', live: dev.outputCommand ? '1' : '0', status: statusGood },
      { name: 'PERMISSIVE_D', groups: ['Connectors', 'On-line'], edit: '1', live: dev.permissiveOk ? '1' : '0' },
      { name: 'PV_D', groups: ['Common Configuration', 'On-line'], edit: labels.pv[0], live: pvText, status: statusGood },
      { name: 'SIMULATE_D', groups: ['Advanced Configuration', 'Common Configuration'], edit: simulateD ? 'Enabled' : 'Disabled', live: simulateD ? 'Enabled' : 'Disabled' },
      { name: 'SP_D', groups: ['Common Configuration', 'On-line'], edit: labels.sp[0], live: spText, status: statusGood },
      { name: 'STATE_MASKS', groups: ['Quick Configuration', 'Common Configuration'], edit: '', live: '' }
    ]
  } else if (cnd && (sel === 'CND1' || sel === 'CND2')) {
    rows = [
      { name: 'DESC', groups: ['Quick Configuration', 'Common Configuration'], edit: cnd.description, live: cnd.description },
      { name: 'DISABLE', groups: ['Connectors', 'On-line'], edit: '0', live: cnd.bypass ? '1' : '0' },
      { name: 'ERROR_OPT', groups: ['Common Configuration'], edit: 'False', live: 'False' },
      { name: 'EXPRESSION', groups: ['Quick Configuration', 'Common Configuration'], edit: cnd.expr, live: cnd.expr },
      { name: 'OUT_D', groups: ['Connectors', 'On-line'], edit: '0', live: cnd.out ? '1' : '0', status: cnd.bad ? 'Bad:NonSpecific' : 'GoodNonCascade:NonSpecific' },
      { name: 'TIME_DURATION', groups: ['Quick Configuration', 'Common Configuration'], edit: String(cnd.delaySec), live: String(cnd.delaySec) }
    ]
  } else if (sel && motor?.ownedBlocks?.[sel]) {
    const ob = motor.ownedBlocks[sel]
    rows = [
      { name: 'DESC', groups: ['Common Configuration'], edit: ob.description, live: ob.description },
      ...(sel === 'BFI1' ? [{ name: 'FIRST_OUT', groups: ['Common Configuration', 'On-line'], edit: '0', live: String(ob.firstOut ?? 0) }] : []),
      { name: 'OUT_D', groups: ['Common Configuration', 'Connectors', 'On-line'], edit: '0', live: ob.out ? '1' : '0' }
    ]
  } else {
    rows = [
      { name: 'BAD_ACTIVE', groups: ['On-line'], edit: '', live: bad ? 'True' : 'False' },
      { name: 'EXEC_TIME', groups: ['On-line'], edit: '', live: running ? '16' : '0' },
      { name: 'MSTATE', groups: ['On-line'], edit: '', live: running ? 'In Service' : 'Not Downloaded' },
      { name: 'ONTIME', groups: ['On-line'], edit: '', live: running ? 'True' : 'False' },
      { name: 'VERSION', groups: ['On-line'], edit: '', live: '1' }
    ]
  }

  const openParam = (name: string): void => {
    if (sel === 'DC1') {
      if (name === 'SP_D') { setDialog(online ? { t: 'spdOnline' } : { t: 'named', param: 'SP_D' }); return }
      if (online) return
      if (name === 'PV_D' || name === 'FV_D') setDialog({ t: 'named', param: 'PV_D' })
      else if (name === 'IO_IN_1' || name === 'IO_OUT_1') setDialog({ t: 'io', port: name })
      else if (name === 'DEVICE_OPTS') setDialog({ t: 'opts' })
      else if (name === 'STATE_MASKS') setDialog({ t: 'masks' })
      else if (name === 'SIMULATE_D') setDialog({ t: 'simulate' })
      return
    }
    if ((sel === 'CND1' || sel === 'CND2') && !online) {
      if (name === 'DESC') setDialog({ t: 'cndDesc', block: sel })
      else if (name === 'TIME_DURATION') setDialog({ t: 'cndDur', block: sel })
      else if (name === 'EXPRESSION') setDialog({ t: 'cndExpr', block: sel })
    }
  }

  // ---- Diagram blocks (pp. 242, 247, 249) --------------------------------------------------------------------------------
  const handles = <><i className="h tl" /><i className="h tr" /><i className="h bl" /><i className="h br" /></>
  const ioLines = (): JSX.Element | null => {
    if (!inDst && !outDst && !simulateD) return null
    const inHw = inDst ? channelPath(inDst) : ''
    const outHw = outDst ? channelPath(outDst) : ''
    return (
      <div className="cs7-io-text">
        {inDst && <>{inHw && <div>IO_IN_1={inHw}/FIELD_VAL_D</div>}<div>IO_IN_1={inDst}/FIELD_VAL_D</div></>}
        {outDst && <>{outHw && <div>IO_OUT_1={outHw}/OUT_D</div>}<div>IO_OUT_1={outDst}/OUT_D</div></>}
        {simulateD && <div>SIMULATE_D=Enabled</div>}
      </div>
    )
  }

  const renderBox = (
    bName: string,
    bType: string,
    foot: string,
    left: number,
    top: number,
    width: number,
    pinRows: [string, string, string?][],
    extraBelow?: JSX.Element | null
  ): JSX.Element => (
    <div key={bName} className="cs7-block-wrap" style={{ left, top, right: 'auto', width }}>
      <div className="cs7-block-type">{bType}</div>
      <div
        className={'cs7-block' + (sel === bName ? ' selected' : '')}
        data-block={bName}
        role="button"
        aria-label={`${bName} function block`}
        style={{ width }}
        onClick={e => { e.stopPropagation(); select(bName) }}
        onContextMenu={e => {
          e.preventDefault(); e.stopPropagation(); select(bName)
          setMenu({ x: e.clientX, y: e.clientY, block: bName })
        }}
      >
        <div className="cs7-block-title">{bName}<BlockIcon /></div>
        {pinRows.map(([pinL, pinR, liveVal], idx) => (
          <div key={idx} className="cs7-pins">
            {pinL ? <span className="in">{pinL}</span> : <span />}
            {pinR ? <span className="out">{pinR}</span> : <span />}
            {online && liveVal !== undefined && <em>{liveVal}</em>}
          </div>
        ))}
        <div className="cs7-block-foot">{foot}</div>
        {sel === bName && handles}
      </div>
      {extraBelow}
    </div>
  )

  const dcPins: [string, string, string?][] = [
    ['CAS_IN_D', 'OUT_D', dev.outputCommand ? '1' : '0'],
    ['SHUTDOWN_D', ''],
    ['PERMISSIVE_D', ''],
    ['TRK_IN_D', ''],
    ['SIMULATE_IN_D', ''],
    ['INTERLOCK_D', '']
  ]

  const failAlarm = dev.alarms.find(a => a.type === 'FAIL')
  const failActive = liveAlarms.some(a => a.moduleTag === tag && a.type === 'FAIL' && a.active)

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
      onDownload={() => setDialog({ t: 'download' })}
      onAssign={() => setDialog({ t: 'assign' })}
      onProps={() => setDialog({ t: 'props' })}
      goOnline={goOnline}
      alarmOff="Device alarms (FAIL_ALM) are pre-configured by the DC template"
      setValue={{
        off: sel === 'DC1' && row === 'SP_D' ? undefined : 'Select DC1, then the SP_D parameter',
        run: () => setDialog({ t: 'spdOnline' })
      }}
    >
      <div className="cs7-main">
        <div className="cs7-left">
          <div className="cs7-hier" aria-label="Hierarchy View">
            <div className="cs7-hier-tree">
              <button type="button" className={'cs7-node' + (sel === null ? ' on' : '')} onClick={() => select(null)}>
                <span className="cs7-appicon small" aria-hidden="true"><i /><i /><i /></span>{tag}
              </button>
            </div>
            <div className="cs7-hier-list">
              {cm.blocks.map(b => (
                <button
                  key={b.name}
                  type="button"
                  className={'cs7-node' + (sel === b.name ? ' on' : '')}
                  aria-label={`Select ${b.name}`}
                  onClick={() => select(b.name)}
                >
                  <BlockIcon size={14} />{b.name}
                </button>
              ))}
            </div>
          </div>
          <Cs7ParameterView
            label={`${tag}${sel ? '/' + sel : ''}`}
            rows={rows}
            filters={filters}
            online={online}
            row={row}
            setRow={setRow}
            onFilter={() => setDialog({ t: 'filter' })}
            onOpen={openParam}
          />
        </div>

        <div className="cs7-right">
          <div className="cs7-upper">
            <div className="cs7-diagram" aria-label={`${tag} diagram`} onClick={() => select(null)}>
              <div className="cs7-canvas" style={{ transform: `scale(${zoom})`, minWidth: hasInterlockBlocks ? 740 : 480, minHeight: 390 }}>
                <div className="cs7-desc">{cm.description}</div>
                {hasInterlockBlocks ? (
                  <>
                    <svg className="cs7-wires" width={730} height={370} aria-hidden="true">
                      <defs>
                        <marker id="cs7-m6-arrow" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
                          <path d="M0,0 L7,3.5 L0,7 Z" fill="#1d2a8c" />
                        </marker>
                      </defs>
                      {/* CND1 / CND2 -> BFI1 & OR1 */}
                      <polyline points="126,74 166,74 166,92 186,92" fill="none" stroke="#1d2a8c" strokeWidth={1.2} markerEnd="url(#cs7-m6-arrow)" />
                      <polyline points="126,184 156,184 156,110 186,110" fill="none" stroke="#1d2a8c" strokeWidth={1.2} markerEnd="url(#cs7-m6-arrow)" />
                      <polyline points="126,92 146,92 146,246 186,246" fill="none" stroke="#1d2a8c" strokeWidth={1.2} markerEnd="url(#cs7-m6-arrow)" />
                      <polyline points="126,202 138,202 138,264 186,264" fill="none" stroke="#1d2a8c" strokeWidth={1.2} markerEnd="url(#cs7-m6-arrow)" />
                      {/* BFI1 -> NOT1 -> DC1.INTERLOCK_D */}
                      <polyline points="326,92 356,92 356,88 370,88" fill="none" stroke="#1d2a8c" strokeWidth={1.2} markerEnd="url(#cs7-m6-arrow)" />
                      <polyline points="484,88 504,88 504,164 526,164" fill="none" stroke="#1d2a8c" strokeWidth={1.2} markerEnd="url(#cs7-m6-arrow)" />
                      {/* AND1 -> DC1.PERMISSIVE_D */}
                      <polyline points="484,218 496,218 496,110 526,110" fill="none" stroke="#1d2a8c" strokeWidth={1.2} markerEnd="url(#cs7-m6-arrow)" />
                    </svg>
                    {renderBox('CND1', 'CND', '#1', 16, 28, 110, [
                      ['', 'OUT_D', motor?.ownedBlocks?.CND1?.out ? '1' : '0'],
                      ['', 'DISABLE']
                    ])}
                    {renderBox('CND2', 'CND', '#2', 16, 138, 110, [
                      ['', 'OUT_D', motor?.ownedBlocks?.CND2?.out ? '1' : '0'],
                      ['', 'DISABLE']
                    ])}
                    {renderBox('BFI1', 'BFI', '#9', 186, 28, 140, [
                      ['RESET_IN', 'OUT_INT'],
                      ['IN_D1', 'OUT_D', motor?.ownedBlocks?.BFI1?.out ? '1' : '0'],
                      ['IN_D2', 'FIRST_OUT', String(motor?.ownedBlocks?.BFI1?.firstOut ?? 0)],
                      ['ARM_TRAP', '']
                    ])}
                    {renderBox('OR1', 'OR', '#10', 186, 200, 140, [
                      ['IN_D1', 'OUT_D', motor?.ownedBlocks?.OR1?.out ? '1' : '0'],
                      ['IN_D2', '']
                    ])}
                    {renderBox('NOT1', 'NOT', '#11', 370, 42, 114, [
                      ['IN_D', 'OUT_D', motor?.ownedBlocks?.NOT1?.out ? '1' : '0']
                    ])}
                    {renderBox('AND1', 'AND', '#13', 370, 172, 114, [
                      ['IN_D1', 'OUT_D', motor?.ownedBlocks?.AND1?.out ? '1' : '0'],
                      ['IN_D2', '']
                    ])}
                    {renderBox('DC1', 'DC', '#12', 526, 28, 176, dcPins, ioLines())}
                  </>
                ) : (
                  renderBox('DC1', 'DC', '#1', 150, 36, 184, dcPins, ioLines())
                )}
              </div>
            </div>
            <div className="cs7-palette" aria-label="Palette">
              {PALETTE_BEFORE.map(c => <PaletteHead key={c} label={c} />)}
              <PaletteHead label="IO" open={paletteOpen === 'IO'} onClick={() => setPaletteOpen(p => (p === 'IO' ? '' : 'IO'))} />
              {paletteOpen === 'IO' && (
                <div className="cs7-pal-grid">
                  {IO_PALETTE.slice(0, 6).map((label, i) => (
                    <div key={i} className="cs7-pal-item" data-palette={label} title={`${tag} uses the pre-configured template blocks`}>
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
                <tr data-alarm="FAIL_ALM">
                  <td>{online && failActive && <span className="cs7-bell" aria-label="Active alarm">🔔</span>}FAIL_ALM</td>
                  <td>CFN</td>
                  <td>{online ? (failActive ? 'Active' : 'Inactive') : ''}</td>
                  <td>DC1/FAIL_ACT</td>
                  <td>1</td>
                  <td>{failAlarm ? (failAlarm.enabled ? 'True' : 'False') : 'True'}</td>
                  <td>False</td>
                  <td className="trunc">WARNING</td>
                  <td />
                  <td />
                  <td>Not classified</td>
                  <td>False</td>
                  <td />
                </tr>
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
            label: menu.block,
            items: [
              { label: 'Show Parameter...', disabled: NOT_IN_WORKSHOP },
              { label: 'Hide Parameter...', disabled: NOT_IN_WORKSHOP },
              { label: 'Extensible Parameters...', disabled: NOT_IN_WORKSHOP },
              {
                label: 'Expression...',
                disabled: online
                  ? 'Close the On-Line view before editing expressions'
                  : menu.block === 'CND1' || menu.block === 'CND2'
                    ? undefined
                    : 'Expression applies to Condition (CND) blocks',
                onClick: () => {
                  if (menu.block === 'CND1' || menu.block === 'CND2') setDialog({ t: 'cndExpr', block: menu.block })
                }
              },
              { label: 'Assign Alarm', disabled: 'Not used on this block in Module 6' },
              { label: 'Block Scan Rate...', disabled: NOT_IN_WORKSHOP },
              { label: 'Help', disabled: NOT_IN_WORKSHOP }
            ]
          }}
        />
      )}

      {dialog?.t === 'msg' && (
        <W10MessageBox
          title="DeltaV Control Studio"
          icon="warning"
          onClose={() => setDialog(null)}
          buttons={[{ label: 'OK', onClick: () => setDialog(null), isDefault: true }]}
        >
          <p role="alert">{dialog.text}</p>
        </W10MessageBox>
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
      {dialog?.t === 'io' && <DcIoDialog tag={tag} port={dialog.port} onClose={() => setDialog(null)} />}
      {dialog?.t === 'opts' && <DcDeviceOptsDialog tag={tag} dev={dev} onClose={() => setDialog(null)} />}
      {dialog?.t === 'masks' && <DcStateMasksDialog onClose={() => setDialog(null)} />}
      {dialog?.t === 'named' && <DcNamedSetDialog tag={tag} param={dialog.param} onClose={() => setDialog(null)} />}
      {dialog?.t === 'spdOnline' && <DcSpdOnlineDialog tag={tag} onClose={() => setDialog(null)} />}
      {dialog?.t === 'simulate' && <DcSimulateDialog tag={tag} current={simulateD} onClose={() => setDialog(null)} />}
      {dialog?.t === 'cndDesc' && motor && <CndDescDialog tag={tag} block={dialog.block} initial={motor.ownedBlocks?.[dialog.block]?.description ?? ''} onClose={() => setDialog(null)} />}
      {dialog?.t === 'cndDur' && motor && <CndDurationDialog tag={tag} block={dialog.block} initial={motor.ownedBlocks?.[dialog.block]?.delaySec ?? 0} onClose={() => setDialog(null)} />}
      {dialog?.t === 'cndExpr' && motor && <CndExpressionDialog tag={tag} block={dialog.block} initial={motor.ownedBlocks?.[dialog.block]?.expr ?? ''} onClose={() => setDialog(null)} />}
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
      {dialog?.t === 'download' && <DownloadFlow tag={tag} onClose={() => setDialog(null)} />}
    </Cs7Chrome>
  )
}

/** IO_IN_1 / IO_OUT_1 Properties on DC1 (p. 249-250): Path with Browse... */
function DcIoDialog({ tag, port, onClose }: { tag: string; port: 'IO_IN_1' | 'IO_OUT_1'; onClose: () => void }): JSX.Element {
  const isOut = port === 'IO_OUT_1'
  const hw = useStore(s => s.hardware)
  const current = (isOut ? hw.deviceBindings?.[tag]?.output : hw.deviceBindings?.[tag]?.input) ?? ''
  const [path, setPath] = useState(current ? `${current}/${isOut ? 'OUT_D' : 'FIELD_VAL_D'}` : '')
  const [browse, setBrowse] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ok = (): void => {
    const s = useStore.getState()
    const dst = path.split('/')[0].trim().toUpperCase()
    const m = s.modules[tag]
    const err = deviceBindingError(s.hardware, m, isOut ? 'output' : 'input', dst)
    if (err) { setError(dst ? `${dst}: ${err}.` : err); return }
    const e = setLoopIo(tag, port, dst)
    if (e) { setError(e); return }
    onClose()
  }
  return (
    <ParamSheet name={port} type="I/O Reference" category="I/O" onOk={ok} onClose={onClose}>
      <label className="cs7-ps-path">Path:<span className="w10-row">
        <input aria-label={`${port} path`} value={path} onChange={e => setPath(e.target.value)} />
        <button type="button" className="w10-btn" onClick={() => setBrowse(true)}>Browse...</button>
      </span></label>
      {browse && <IoBrowse kind={isOut ? 'DO' : 'DI'} onPick={p => setPath(p)} onClose={() => setBrowse(false)} />}
      {error && <ErrorBox text={error} onClose={() => setError(null)} />}
    </ParamSheet>
  )
}

/** DEVICE_OPTS Properties (slides 246 & 250): Option bitstring with the 7 DC options. */
function DcDeviceOptsDialog({ tag, dev, onClose }: { tag: string; dev: MotorModule | ValveModule; onClose: () => void }): JSX.Element {
  const cm = useDv09Cm(s => s.cms[tag])
  const [draft, setDraft] = useState(() => deviceOptions(dev, cm))
  const [error, setError] = useState<string | null>(null)
  const ok = (): void => {
    const now = deviceOptions(dev, cm)
    for (const o of DEVICE_OPTIONS) {
      if (now[o] !== draft[o]) {
        const e = setDeviceOption(tag, o, draft[o])
        if (e) { setError(e); return }
      }
    }
    onClose()
  }
  return (
    <ParamSheet name="DEVICE_OPTS" type="Option bitstring" category="Tuning" onOk={ok} onClose={onClose}>
      <div className="cs7-ps-path">Value:</div>
      <div className="w10-listbox" style={{ padding: '6px 8px', maxHeight: 170 }}>
        {DEVICE_OPTIONS.map((o: DeviceOption) => (
          <label key={o} className="w10-check w10-check-tight" style={{ display: 'flex', marginBottom: 3 }}>
            <input
              type="checkbox"
              aria-label={o}
              checked={draft[o]}
              onChange={e => setDraft(d => ({ ...d, [o]: e.target.checked }))}
            />
            <span>{o}</span>
          </label>
        ))}
      </div>
      {error && <ErrorBox text={error} onClose={() => setError(null)} />}
    </ParamSheet>
  )
}

/** STATE_MASKS Properties (slide 243): Inputs 1-4 and Outputs 1-4 for Passive, Active 1, Active 2. */
function DcStateMasksDialog({ onClose }: { onClose: () => void }): JSX.Element {
  return (
    <ParamSheet name="STATE_MASKS" type="DC state mask" category="Tuning" onOk={onClose} onClose={onClose}>
      <table className="w10-list" aria-label="STATE_MASKS table" style={{ textAlign: 'center' }}>
        <thead>
          <tr><th /><th colSpan={4}>Inputs</th><th colSpan={4}>Outputs</th></tr>
          <tr><th /><th>1</th><th>2</th><th>3</th><th>4</th><th>1</th><th>2</th><th>3</th><th>4</th></tr>
        </thead>
        <tbody>
          <tr><td style={{ textAlign: 'left' }}>Passive:</td><td>☐</td><td>▣</td><td>▣</td><td>▣</td><td>☐</td><td>▣</td><td>▣</td><td>▣</td></tr>
          <tr><td style={{ textAlign: 'left' }}>Active 1:</td><td>☑</td><td>▣</td><td>▣</td><td>▣</td><td>☑</td><td>▣</td><td>▣</td><td>▣</td></tr>
          <tr style={{ opacity: 0.45 }}><td style={{ textAlign: 'left' }}>Active 2:</td><td>▣</td><td>▣</td><td>▣</td><td>▣</td><td>▣</td><td>▣</td><td>▣</td><td>▣</td></tr>
        </tbody>
      </table>
      <label className="w10-check w10-check-tight" style={{ marginTop: 8 }}>
        <input type="checkbox" disabled checked={false} /><span>Use active 2</span>
      </label>
    </ParamSheet>
  )
}

/** SP_D / PV_D Properties (slide 245, p. 257): Named set + Browse... + Named state. */
function DcNamedSetDialog({ tag, param, onClose }: { tag: string; param: 'SP_D' | 'PV_D'; onClose: () => void }): JSX.Element {
  const current = dcStateLabels7009(tag)
  const initialSet = param === 'SP_D' ? current.spSet : current.pvSet
  const [setName, setSetName] = useState(initialSet)
  const [browse, setBrowse] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const sets = allNamedSets7009()
  const def = sets[setName]
  const visibleStates = def?.entries.filter(e => e.visible) ?? []

  const ok = (): void => {
    if (setName.trim() !== initialSet) {
      const e = setDcNamedSet7009(tag, param, setName.trim())
      if (e) { setError(e); return }
    }
    onClose()
  }

  return (
    <ParamSheet name={param} type="Named Set" category="Operating" onOk={ok} onClose={onClose}>
      <label className="cs7-ps-path">Named set:<span className="w10-row">
        <input aria-label="Named set" value={setName} onChange={e => setSetName(e.target.value)} />
        <button type="button" className="w10-btn" onClick={() => setBrowse(true)}>Browse...</button>
      </span></label>
      <label className="cs7-ps-path">Named state:
        <select aria-label="Named state" value={visibleStates[0]?.name ?? ''} disabled>
          {visibleStates.map(s => <option key={s.value} value={s.name}>{s.name}</option>)}
        </select>
      </label>
      <label className="w10-check w10-check-tight" style={{ marginTop: 6 }}>
        <input type="checkbox" checked disabled /><span>Allow named set changes for new instances</span>
      </label>
      {browse && (
        <NamedSetBrowseDialog
          current={setName}
          onPick={picked => { setSetName(picked); setBrowse(false) }}
          onClose={() => setBrowse(false)}
        />
      )}
      {error && <ErrorBox text={error} onClose={() => setError(null)} />}
    </ParamSheet>
  )
}

/** Browse dialog for Named Sets (slide 245 bottom-right: Look in Named Sets). */
function NamedSetBrowseDialog({ current, onPick, onClose }: { current: string; onPick: (s: string) => void; onClose: () => void }): JSX.Element {
  const names = Object.keys(allNamedSets7009()).sort((a, b) => a.localeCompare(b))
  const [picked, setPicked] = useState(current && names.includes(current) ? current : names[0] ?? '')
  return (
    <SimulatorDialog className="module-download-dialog w10-sheet w10-child w10-browse" label="Browse" onClose={onClose}>
      <label className="w10-lr w10-lookin"><span>Look in:</span>
        <select aria-label="Look in" value="Named Sets" disabled><option>Named Sets</option></select>
      </label>
      <div className="w10-listbox">
        <table className="w10-list" aria-label="Named Sets">
          <thead><tr><th>Object Name</th><th>States</th></tr></thead>
          <tbody>
            {names.map(n => (
              <tr
                key={n}
                className={picked === n ? 'sel' : ''}
                onClick={() => setPicked(n)}
                onDoubleClick={() => onPick(n)}
              >
                <td>{n}</td>
                <td>{allNamedSets7009()[n].entries.filter(e => e.visible).map(e => `${e.name}(${e.value})`).join(', ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="w10-buttons">
        <button type="button" className="w10-btn w10-default" disabled={!picked} onClick={() => onPick(picked)}>OK</button>
        <button type="button" className="w10-btn" onClick={onClose}>Cancel</button>
        <button type="button" className="w10-btn" disabled title={NOT_IN_WORKSHOP}>Help</button>
      </div>
    </SimulatorDialog>
  )
}

/** On-line SP_D Set Value dialog for DC1. */
function DcSpdOnlineDialog({ tag, onClose }: { tag: string; onClose: () => void }): JSX.Element {
  const m = useStore(s => s.modules[tag])
  const labels = dcStateLabels7009(tag)
  const initial = m?.type === 'MOTOR' ? (m.commanded ? '1' : '0') : m?.type === 'VALVE' ? (m.commandedOpen ? '1' : '0') : '0'
  const [v, setV] = useState(initial)
  const [error, setError] = useState<string | null>(null)
  const ok = (): void => {
    const e = commandDc7009(tag, v === '1')
    if (e) setError(e); else onClose()
  }
  return (
    <ParamSheet name="SP_D" type="Named Set" category="Operating" onOk={ok} onClose={onClose}>
      <label className="cs7-ps-path">Named set:<input aria-label="Named set" disabled value={labels.spSet} /></label>
      <label className="cs7-ps-path">Named state:
        <select aria-label="SP_D value" value={v} onChange={e => setV(e.target.value)}>
          <option value="0">0 ({labels.sp[0]})</option>
          <option value="1">1 ({labels.sp[1]})</option>
        </select>
      </label>
      {error && <ErrorBox text={error} onClose={() => setError(null)} />}
    </ParamSheet>
  )
}

/** SIMULATE_D Properties on DC1 (Optional Workshop XV-OPTION Hint 3: simulate I/O when using CHARMs). */
function DcSimulateDialog({ tag, current, onClose }: { tag: string; current: boolean; onClose: () => void }): JSX.Element {
  const [enabled, setEnabled] = useState(current)
  const [error, setError] = useState<string | null>(null)
  const ok = (): void => {
    const e = setDcSimulate7009(tag, enabled)
    if (e) setError(e); else onClose()
  }
  return (
    <ParamSheet name="SIMULATE_D" type="Simulate discrete" category="Operating" onOk={ok} onClose={onClose}>
      <label className="w10-check w10-check-tight">
        <input type="checkbox" aria-label="Enable Simulate" checked={enabled} onChange={e => setEnabled(e.target.checked)} />
        <span>Enable simulated I/O confirmation (CHARMs / no spare field wiring)</span>
      </label>
      {error && <ErrorBox text={error} onClose={() => setError(null)} />}
    </ParamSheet>
  )
}

function CndDescDialog({ tag, block, initial, onClose }: { tag: string; block: 'CND1' | 'CND2'; initial: string; onClose: () => void }): JSX.Element {
  const [text, setText] = useState(initial)
  const [error, setError] = useState<string | null>(null)
  const ok = (): void => {
    if (text.length > 24) { setError('DESC is at most 24 characters.'); return }
    const e = setCondition(tag, block, { description: text })
    if (e) setError(e); else onClose()
  }
  return (
    <ParamSheet name="DESC" type="Unicode string" category="Common" onOk={ok} onClose={onClose}>
      <label className="cs7-ps-path">Value:<input aria-label={`${block} DESC`} autoFocus maxLength={24} value={text} onChange={e => setText(e.target.value)} /></label>
      {error && <ErrorBox text={error} onClose={() => setError(null)} />}
    </ParamSheet>
  )
}

function CndDurationDialog({ tag, block, initial, onClose }: { tag: string; block: 'CND1' | 'CND2'; initial: number; onClose: () => void }): JSX.Element {
  const [text, setText] = useState(String(initial))
  const [error, setError] = useState<string | null>(null)
  const ok = (): void => {
    const n = Number(text)
    if (text.trim() === '' || !Number.isFinite(n) || n < 0) { setError('TIME_DURATION must be 0 or more seconds.'); return }
    const e = setCondition(tag, block, { delaySec: n })
    if (e) setError(e); else onClose()
  }
  return (
    <ParamSheet name="TIME_DURATION" type="Floating point" category="Common" onOk={ok} onClose={onClose}>
      <label className="cs7-ps-path">Value (seconds):<input aria-label={`${block} TIME_DURATION`} autoFocus value={text} onChange={e => setText(e.target.value)} /></label>
      {error && <ErrorBox text={error} onClose={() => setError(null)} />}
    </ParamSheet>
  )
}

/** Right-click CND1/CND2 > Expression... (slides 247 & 251). */
function CndExpressionDialog({ tag, block, initial, onClose }: { tag: string; block: 'CND1' | 'CND2'; initial: string; onClose: () => void }): JSX.Element {
  const [expr, setExpr] = useState(initial === 'IN1 != 0' ? '' : initial)
  const [error, setError] = useState<string | null>(null)
  const ok = (): void => {
    const normalized = expr.trim().replace(/[\u2018\u2019]/g, "'")
    if (!normalized) { setError('Enter a condition expression (for example \'//XV-101/DI1/PV_D.CV\'=0).'); return }
    const vErr = conditionSourceError(normalized, useStore.getState().modules)
    if (vErr) { setError(`${block}: ${vErr}`); return }
    const e = setCondition(tag, block, { expr: normalized })
    if (e) setError(e); else onClose()
  }
  return (
    <SimulatorDialog className="module-download-dialog w10-sheet" label={`${block} - Expression`} onClose={onClose}>
      <div className="w10-page">
        <label className="w10-tb">Expression:
          <textarea
            aria-label={`${block} Expression`}
            autoFocus
            rows={3}
            style={{ width: '100%', fontFamily: 'Consolas, monospace', fontSize: 12, padding: 6 }}
            value={expr}
            placeholder={block === 'CND1' ? "'//XV-101/DI1/PV_D.CV'=0" : "'//LI-101/AI1/PV.CV'<50"}
            onChange={e => setExpr(e.target.value)}
          />
        </label>
        <p className="w10-note">Enclose external parameter paths in single quotes, e.g. &apos;//XV-101/DI1/PV_D.CV&apos;=0.</p>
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
