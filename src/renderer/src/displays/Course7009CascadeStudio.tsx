import { useEffect, useState } from 'react'
import { useStore } from '../engine/store'
import { useLibrary } from '../engine/libraryStore'
import { useUi } from '../ui/uiStore'
import {
  useDv09Cm, assignToNode, saveModule, setFilters, studioBlockSelected, studioOnline, studioOpened
} from '../engine/dv09Cm'
import {
  ALARM_NAMES, ALARM_ORDER, CONTROL_OPTS, IO_OPTS, pidControlOpts, pidIoOpts, propertiesOpened,
  setBlockAlarm, setPidOptions, setScale, setTuningParameter, uploadDifferences
} from '../engine/dv09Loops'
import { ENGINEERING_UNITS } from '../engine/classLibrary'
import { pidPermittedModes } from '../engine/pidModes'
import { SimulatorDialog } from '../components/SimulatorDialog'
import { W10MessageBox, W10PickDialog } from '../components/W10Dialogs'
import { ContextMenu } from '../components/LibraryExplorer'
import {
  BlockIcon, Cs7Chrome, Cs7ParameterView, DND, DownloadFlow, ErrorBox, FilterDialog,
  ModulePropsDialog, NOT_IN_WORKSHOP, PaletteHead, ParamSheet, type Cs7ParamRow, type Cs7Tab
} from './Course7009ControlStudio'
import { Course7009UploadDialog } from './Course7009PidStudio'
import {
  CASCADE_MASTER_TEMPLATE, CASCADE_SLAVE_TEMPLATE, addFlowSimCalc7009, addFlowSimComposite7009,
  addFlowSimFilter7009, addIntegratorBlock7009, addLevSimInputParam7009, addLevSimOutputParam7009,
  browseExternalParameterPaths7009, configureCascadeMasterExtInput7009, configureIntegrator7009,
  renameFlowSimParam7009, resetIntegratorOnline7009, setCascadeMasterOutScale7009,
  setFlowSimCalcExpression7009, setFlowSimCalcExtensible7009, setFlowSimFilterTimeConst7009,
  setPidSpLimits7009, useCourse7009M9, wireFlowSimInner7009, wireFlowSimOuter7009, wireLevSim7009
} from '../engine/course7009M9'
import type { AlarmPriority, AlarmType, PidModule, PidTargetMode } from '../engine/types'

// Course 7009 Module 9 (DeltaV Cascade Control, PDF pp. 342–380):
// Authentic DeltaV v15 Control Studio for:
// 1. FIC-20X (CASCADE_SLAVE + FLOWSIM Embedded Composite drill-down with CALC1 + FILTER)
// 2. LEV2-SIM (Math > INTEGRATOR + Select All parameter filter + External References TANK_INLET, TANK_OUTLET + 201_LEV + OP_CMD_INT)
// 3. LIC-20X (CASCADE_MASTER with PID1 + FIC-20X Module Block, OUT_SCALE, SP_HI_LIM/SP_LO_LIM, HI/LO alarms, External Reference 201_LEV)
// Zero browser window.alert popups — all errors display in Windows-style ErrorBox / W10MessageBox dialogs.

type Dialog =
  | { t: 'filter' }
  | { t: 'assign' }
  | { t: 'props' }
  | { t: 'download' }
  | { t: 'uploadBeforeDl' }
  | { t: 'scale' }
  | { t: 'outScale' }
  | { t: 'spLim'; which: 'SP_HI_LIM' | 'SP_LO_LIM' }
  | { t: 'tuning'; name: 'GAIN' | 'RESET' | 'RATE' }
  | { t: 'ioOpts' }
  | { t: 'controlOpts' }
  | { t: 'mode' }
  | { t: 'alarms'; initial?: AlarmType }
  | { t: 'onlinePid'; name: 'SP' | 'OUT' | 'GAIN' | 'RESET' | 'RATE' | 'MODE' }
  | { t: 'customBlock' }
  | { t: 'calcExtensible' }
  | { t: 'calcExpr' }
  | { t: 'filterTau' }
  | { t: 'renameFsParam'; kind: 'in' | 'out' }
  | { t: 'extInParam'; editName?: string }
  | { t: 'outParam' }
  | { t: 'integParam'; name: 'ENABLE_IN_2' | 'INTEG_TYPE' | 'REV_FLOW2' | 'TIME_UNIT1' | 'TIME_UNIT2' }
  | { t: 'onlineOpCmdInt' }
  | { t: 'msg'; text: string }

export function Course7009CascadeStudio({ tag }: { tag: string }): JSX.Element {
  const cm = useDv09Cm(s => s.cms[tag])
  const m = useStore(s => s.modules[tag])
  const modules = useStore(s => s.modules)
  const hardware = useStore(s => s.hardware)
  const liveAlarms = useStore(s => s.alarms)
  const controller = useLibrary(s => s.assignments[tag])
  const m9 = useCourse7009M9()
  useStore(s => s.rev)

  const isMaster = cm?.template === CASCADE_MASTER_TEMPLATE
  const isSlave = cm?.template === CASCADE_SLAVE_TEMPLATE
  const isLevSim = !isMaster && !isSlave

  const [online, setOnline] = useState(false)
  const [tab, setTab] = useState<Cs7Tab>('Home')
  const [drilledFlowSim, setDrilledFlowSim] = useState(false)
  const [sel, setSel] = useState<string | null>(isMaster || isSlave ? 'PID1' : m9.levSims[tag]?.hasIntegrator ? 'INTEGRATOR' : null)
  const [row, setRow] = useState<string | null>(null)
  const [paletteOpen, setPaletteOpen] = useState<string>(isLevSim ? 'Math' : 'Special Items')
  const [zoom, setZoom] = useState(1)
  const [onlineFilters, setOnlineFilters] = useState<string[]>(['Quick Configuration', 'Common Configuration', 'On-line'])
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [menu, setMenu] = useState<{ x: number; y: number; target: string } | null>(null)
  const [dropping, setDropping] = useState(false)
  const [wireFrom, setWireFrom] = useState<string | null>(null)
  const [innerSegs, setInnerSegs] = useState<{ s1?: boolean; s2?: boolean; s3?: boolean }>({})
  const [outerSegs, setOuterSegs] = useState<{ s1?: boolean; s2?: boolean }>({})

  useEffect(() => { studioOpened(tag) }, [tag])

  if (!cm) {
    return <div className="display studio cs7"><div className="exp-empty">{tag} was not found.</div></div>
  }

  const show = (text: string): void => setDialog({ t: 'msg', text })
  const filters = online ? onlineFilters : cm.filters
  const save = (): void => { const e = saveModule(tag); if (e) show(e) }
  const startDownload = (): void => {
    if ((isMaster || isSlave) && uploadDifferences(tag).length > 0) setDialog({ t: 'uploadBeforeDl' })
    else setDialog({ t: 'download' })
  }

  const goOnline = (next: boolean): void => {
    const downloaded = m && 'downloaded' in m ? m.downloaded : false
    if (next && !downloaded) { show(`${tag} has not been downloaded yet. Save and Download the module first.`); return }
    setOnline(next)
    setDrilledFlowSim(false)
    setMenu(null)
    if (next) studioOnline(tag)
  }

  const flowSim = m9.flowSims[tag]
  const masterCfg = m9.cascadeMasters[tag]
  const levSim = m9.levSims[tag]
  const levRt = m9.levSimRuntime[tag]
  const pid = (isMaster || isSlave) && m?.type === 'PID' ? (m as PidModule) : undefined

  // ---- Pin-to-Pin Wiring Handler -----------------------------------------------------------------------------------
  const clickPin = (pinId: string): void => {
    if (online) return
    if (!wireFrom) {
      setWireFrom(pinId)
      return
    }
    if (wireFrom === pinId) {
      setWireFrom(null)
      return
    }
    const pair = `${wireFrom}->${pinId}`
    setWireFrom(null)

    if (isSlave && drilledFlowSim && flowSim) {
      const next = { ...innerSegs }
      if (pair === 'FS_IN->CALC1.IN1' || pair === 'CALC1.IN1->FS_IN') next.s1 = true
      else if (pair === 'CALC1.OUT1->FILTER.IN' || pair === 'FILTER.IN->CALC1.OUT1') next.s2 = true
      else if (pair === 'FILTER.OUT->FS_OUT' || pair === 'FS_OUT->FILTER.OUT') next.s3 = true
      else { show('Connect VO -> CALC1.IN1, CALC1.OUT1 -> FILTER.IN, and FILTER.OUT -> PV.'); return }
      setInnerSegs(next)
      if (next.s1 && next.s2 && next.s3) {
        const e = wireFlowSimInner7009(tag)
        if (e) show(e)
      }
      return
    }

    if (isSlave && !drilledFlowSim && flowSim) {
      const next = { ...outerSegs }
      if (pair === 'PID1.OUT->FLOWSIM.IN' || pair === 'FLOWSIM.IN->PID1.OUT') next.s1 = true
      else if (pair === 'FLOWSIM.OUT->PID1.IN' || pair === 'PID1.IN->FLOWSIM.OUT') next.s2 = true
      else { show(`Connect PID1.OUT -> ${flowSim.blockName}.${flowSim.inParamName} and ${flowSim.blockName}.${flowSim.outParamName} -> PID1.IN.`); return }
      setOuterSegs(next)
      if (next.s1 && next.s2) {
        const e = wireFlowSimOuter7009(tag)
        if (e) show(e)
      }
      return
    }

    if (isMaster && masterCfg?.extInParam) {
      const pName = masterCfg.extInParam.name
      if (pair === `EXT:${pName}->PID1.IN` || pair === `PID1.IN->EXT:${pName}`) {
        const e = configureCascadeMasterExtInput7009(tag, pName, masterCfg.extInParam.path, true)
        if (e) show(e)
      } else {
        show(`Connect ${pName} output pin to PID1 IN pin.`)
      }
      return
    }

    if (isLevSim && levSim) {
      if (wireFrom.startsWith('INP:') && (pinId === 'INTEGRATOR.IN_1' || pinId === 'INTEGRATOR.IN_2')) {
        const e = wireLevSim7009(tag, wireFrom.slice(4), pinId)
        if (e) show(e)
      } else if (wireFrom === 'INTEGRATOR.OUT' && pinId.startsWith('OUTP:')) {
        const e = wireLevSim7009(tag, 'INTEGRATOR.OUT', pinId.slice(5))
        if (e) show(e)
      } else {
        show('Wire Input Parameters to INTEGRATOR IN_1 / IN_2, and INTEGRATOR OUT to Output Parameter 201_LEV.')
      }
    }
  }

  // ---- Palette Drop Handler ----------------------------------------------------------------------------------------
  const onDropPalette = (item: string): void => {
    setDropping(false)
    if (online) { show('Switch to Edit mode before modifying the diagram.'); return }
    if (isSlave && drilledFlowSim) {
      if (item === 'CALC/LOGIC') {
        const e = addFlowSimCalc7009(tag)
        if (e) show(e); else setSel('CALC1')
        return
      }
      if (item === 'FILTER') {
        const e = addFlowSimFilter7009(tag)
        if (e) show(e); else setSel('FILTER')
        return
      }
      show(`Inside FLOWSIM, drag CALC/LOGIC and FILTER from the Analog Control palette.`)
      return
    }
    if (isSlave && !drilledFlowSim) {
      if (item === 'Custom Block') { setDialog({ t: 'customBlock' }); return }
      show(`On ${tag}, drag Custom Block from Special Items to create Embedded Composite FLOWSIM.`)
      return
    }
    if (isMaster) {
      if (item === 'Input Parameter') { setDialog({ t: 'extInParam' }); return }
      show(`On ${tag}, drag Input Parameter from Special Items to add External Reference 201_LEV.`)
      return
    }
    if (isLevSim) {
      if (item === 'Integrator') {
        const e = addIntegratorBlock7009(tag)
        if (e) show(e); else setSel('INTEGRATOR')
        return
      }
      if (item === 'Input Parameter') { setDialog({ t: 'extInParam' }); return }
      if (item === 'Output Parameter') { setDialog({ t: 'outParam' }); return }
      show(`On ${tag}, use Math > Integrator and Special Items > Input Parameter / Output Parameter.`)
    }
  }

  // ---- Parameter Rows ----------------------------------------------------------------------------------------------
  let rows: Cs7ParamRow[] = []
  if ((isMaster || isSlave) && pid && !drilledFlowSim) {
    const cfgGain = Number(cm.loop?.cfgGain ?? pid.gain)
    const cfgReset = Number(cm.loop?.cfgReset ?? pid.reset)
    const cfgRate = Number(cm.loop?.cfgRate ?? pid.rate)
    const hiLim = pid.alarms.find(a => a.type === 'HI')?.limit ?? pid.pvMax
    const loLim = pid.alarms.find(a => a.type === 'LO')?.limit ?? pid.pvMin
    const spHi = pid.spHigh ?? pid.pvMax
    const spLo = pid.spLow ?? pid.pvMin
    const outScaleStr = isMaster && masterCfg
      ? `${masterCfg.outScale.low} - ${masterCfg.outScale.high} ${masterCfg.outScale.unit}`
      : '0 - 100 %'
    rows = [
      { name: 'CONTROL_OPTS', groups: ['Quick Configuration', 'Common Configuration'], edit: pidControlOpts(pid), live: pidControlOpts(pid) },
      { name: 'GAIN', groups: ['Quick Configuration', 'Common Configuration', 'On-line'], edit: String(cfgGain), live: String(pid.gain) },
      { name: 'HI_LIM', groups: ['Quick Configuration', 'Common Configuration', 'On-line'], edit: String(hiLim), live: String(hiLim) },
      { name: 'IO_OPTS', groups: ['Quick Configuration', 'Common Configuration'], edit: pidIoOpts(pid), live: pidIoOpts(pid) },
      { name: 'LO_LIM', groups: ['Quick Configuration', 'Common Configuration', 'On-line'], edit: String(loLim), live: String(loLim) },
      { name: 'MODE', groups: ['Quick Configuration', 'Common Configuration', 'On-line'], edit: `${pid.mode}`, live: `${pid.actualMode} (Tgt ${pid.mode})` },
      { name: 'OUT', groups: ['Quick Configuration', 'Common Configuration', 'On-line'], edit: '0', live: `${pid.out.toFixed(1)} %` },
      { name: 'OUT_SCALE', groups: ['Quick Configuration', 'Common Configuration'], edit: outScaleStr, live: outScaleStr },
      { name: 'PV', groups: ['Quick Configuration', 'Common Configuration', 'On-line'], edit: '0', live: `${pid.pv.toFixed(pid.decimals)} ${pid.unit}` },
      { name: 'PV_SCALE', groups: ['Quick Configuration', 'Common Configuration'], edit: `${pid.pvMin} - ${pid.pvMax} ${pid.unit}`, live: `${pid.pvMin} - ${pid.pvMax} ${pid.unit}` },
      { name: 'RATE', groups: ['Common Configuration', 'On-line'], edit: String(cfgRate), live: String(pid.rate) },
      { name: 'RESET', groups: ['Quick Configuration', 'Common Configuration', 'On-line'], edit: String(cfgReset), live: String(pid.reset) },
      { name: 'SP', groups: ['Quick Configuration', 'Common Configuration', 'On-line'], edit: '0', live: `${pid.sp.toFixed(pid.decimals)} ${pid.unit}` },
      { name: 'SP_HI_LIM', groups: ['Common Configuration', 'Advanced Configuration', 'On-line'], edit: String(spHi), live: String(spHi) },
      { name: 'SP_LO_LIM', groups: ['Common Configuration', 'Advanced Configuration', 'On-line'], edit: String(spLo), live: String(spLo) }
    ]
  } else if (isSlave && drilledFlowSim && flowSim) {
    if (sel === 'FILTER' && flowSim.filterAdded) {
      rows = [
        { name: 'IN', groups: ['Common Configuration', 'Connectors', 'On-line'], edit: '0', live: '0' },
        { name: 'OUT', groups: ['Common Configuration', 'Connectors', 'On-line'], edit: '0', live: `${pid?.pv.toFixed(1) ?? '0'}` },
        { name: 'TIMECONST', groups: ['Quick Configuration', 'Common Configuration'], edit: String(flowSim.filterTimeConst), live: String(flowSim.filterTimeConst) }
      ]
    } else if (sel === 'CALC1' && flowSim.calcAdded) {
      rows = [
        { name: 'EXP', groups: ['Quick Configuration', 'Common Configuration'], edit: flowSim.calcExpr || '(double-click to edit)', live: flowSim.calcExpr || '' },
        { name: 'IN1', groups: ['Common Configuration', 'Connectors', 'On-line'], edit: '0', live: '0' },
        { name: 'OUT1', groups: ['Common Configuration', 'Connectors', 'On-line'], edit: '0', live: '0' }
      ]
    } else {
      rows = [
        { name: flowSim.inParamName, groups: ['Quick Configuration', 'Common Configuration', 'Connectors'], edit: '0', live: '0' },
        { name: flowSim.outParamName, groups: ['Quick Configuration', 'Common Configuration', 'Connectors'], edit: '0', live: `${pid?.pv.toFixed(1) ?? '0'}` }
      ]
    }
  } else if (isLevSim && levSim?.hasIntegrator) {
    const curLevel = levRt?.level ?? (m?.type === 'AI' ? m.pv : 0)
    rows = [
      { name: 'ENABLE_IN_2', groups: ['Advanced Configuration'], edit: levSim.enableIn2 ? '1 (True)' : '0 (False)', live: levSim.enableIn2 ? '1 (True)' : '0 (False)' },
      { name: 'IN_1', groups: ['Connectors', 'On-line'], edit: '0', live: `${(modules['FIC-102']?.type === 'PID' ? modules['FIC-102'].pv : 0).toFixed(1)}` },
      { name: 'IN_2', groups: ['Connectors', 'On-line'], edit: '0', live: `${(modules['FIC-20X']?.type === 'PID' ? modules['FIC-20X'].pv : 0).toFixed(1)}` },
      { name: 'INTEG_TYPE', groups: ['Common Configuration', 'Advanced Configuration'], edit: levSim.integType, live: levSim.integType },
      { name: 'MODE', groups: ['Common Configuration', 'On-line'], edit: 'Auto', live: 'Auto' },
      { name: 'OP_CMD_INT', groups: ['Common Configuration', 'Advanced Configuration', 'On-line'], edit: '0', live: String(levRt?.opCmdInt ?? 0) },
      { name: 'OUT', groups: ['Common Configuration', 'Connectors', 'On-line'], edit: '0', live: `${curLevel.toFixed(2)} gal` },
      { name: 'REV_FLOW2', groups: ['Advanced Configuration'], edit: levSim.revFlow2 ? '1 (negative integration)' : '0 (positive integration)', live: levSim.revFlow2 ? '1 (negative integration)' : '0 (positive integration)' },
      { name: 'TIME_UNIT1', groups: ['Common Configuration', 'Advanced Configuration'], edit: levSim.timeUnit1, live: levSim.timeUnit1 },
      { name: 'TIME_UNIT2', groups: ['Advanced Configuration'], edit: levSim.timeUnit2, live: levSim.timeUnit2 }
    ]
  }

  const openParam = (name: string): void => {
    if (online) {
      if (isLevSim && name === 'OP_CMD_INT') { setDialog({ t: 'onlineOpCmdInt' }); return }
      if (pid && (name === 'SP' || name === 'OUT' || name === 'GAIN' || name === 'RESET' || name === 'RATE' || name === 'MODE')) {
        setDialog({ t: 'onlinePid', name })
        return
      }
      show(`Switch to Edit mode to modify ${name} in the configuration database.`)
      return
    }
    if (isSlave && drilledFlowSim) {
      if (name === 'TIMECONST') setDialog({ t: 'filterTau' })
      else if (name === 'EXP') setDialog({ t: 'calcExpr' })
      else if (flowSim && name === flowSim.inParamName) setDialog({ t: 'renameFsParam', kind: 'in' })
      else if (flowSim && name === flowSim.outParamName) setDialog({ t: 'renameFsParam', kind: 'out' })
      return
    }
    if (isLevSim) {
      if (name === 'ENABLE_IN_2' || name === 'INTEG_TYPE' || name === 'REV_FLOW2' || name === 'TIME_UNIT1' || name === 'TIME_UNIT2') {
        setDialog({ t: 'integParam', name })
      } else {
        show(`${name} is set dynamically at runtime or wired on the diagram.`)
      }
      return
    }
    if (name === 'PV_SCALE') setDialog({ t: 'scale' })
    else if (name === 'OUT_SCALE' && isMaster) setDialog({ t: 'outScale' })
    else if (name === 'SP_HI_LIM' || name === 'SP_LO_LIM') setDialog({ t: 'spLim', which: name })
    else if (name === 'GAIN' || name === 'RESET' || name === 'RATE') setDialog({ t: 'tuning', name })
    else if (name === 'IO_OPTS') setDialog({ t: 'ioOpts' })
    else if (name === 'CONTROL_OPTS') setDialog({ t: 'controlOpts' })
    else if (name === 'MODE') setDialog({ t: 'mode' })
    else if (name === 'HI_LIM') setDialog({ t: 'alarms', initial: 'HI' })
    else if (name === 'LO_LIM') setDialog({ t: 'alarms', initial: 'LO' })
    else show(`${name} uses its template configuration in this workshop.`)
  }

  const onlineWritablePid = online && pid && (row === 'SP' || row === 'OUT' || row === 'GAIN' || row === 'RESET' || row === 'RATE' || row === 'MODE')
    ? (row as 'SP' | 'OUT' | 'GAIN' | 'RESET' | 'RATE' | 'MODE') : null
  const onlineWritableInteg = online && isLevSim && row === 'OP_CMD_INT'

  const title = online
    ? `[Control Network/${controller ?? 'CTLR'}/Assigned Modules/${tag}] - Control Studio On-Line`
    : drilledFlowSim && flowSim
      ? `[${cm.area}/${tag}/${flowSim.blockName}] - Control Studio`
      : `[${cm.area}/${tag}] - Control Studio`

  const paletteCategories = [
    { name: 'Analog Control', items: ['CALC/LOGIC', 'FILTER', 'PID'] },
    { name: 'IO', items: ['Analog Input', 'Analog Output', 'Discrete Input', 'Discrete Output'] },
    { name: 'Logical', items: ['AND', 'OR', 'NOT', 'Condition'] },
    { name: 'Math', items: ['Add', 'Integrator', 'Multiply'] },
    { name: 'Special Items', items: ['Custom Block', 'Input Parameter', 'Output Parameter'] }
  ]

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
      alarmOff={isLevSim ? NOT_IN_WORKSHOP : 'Edit HI_ALM and LO_ALM in the Alarm View below'}
      onDrillDown={isSlave && !drilledFlowSim && flowSim?.added ? () => { setDrilledFlowSim(true); setPaletteOpen('Analog Control'); setSel(null) } : undefined}
      onBackOut={isSlave && drilledFlowSim ? () => { setDrilledFlowSim(false); setSel('PID1'); setPaletteOpen('Special Items') } : undefined}
      setValue={
        onlineWritableInteg
          ? { run: () => setDialog({ t: 'onlineOpCmdInt' }) }
          : onlineWritablePid
            ? { run: () => setDialog({ t: 'onlinePid', name: onlineWritablePid }) }
            : { off: online ? (isLevSim ? 'Select OP_CMD_INT in Parameter View first' : 'Select SP, OUT, GAIN, RESET, RATE or MODE first') : NOT_IN_WORKSHOP, run: () => undefined }
      }
    >
      <div className="cs7-main">
        <div className="cs7-left">
          <div className="cs7-hier" aria-label="Hierarchy View">
            <div className="cs7-hier-tree">
              <button
                type="button"
                className={'cs7-node' + (!drilledFlowSim && sel === null ? ' on' : '')}
                onClick={() => { setDrilledFlowSim(false); setSel(null) }}
              >
                <span className="cs7-appicon small" aria-hidden="true"><i /><i /><i /></span>{tag}
              </button>
              {isSlave && flowSim?.added && (
                <button
                  type="button"
                  style={{ paddingLeft: 18 }}
                  className={'cs7-node' + (drilledFlowSim ? ' on' : '')}
                  data-hier-block={flowSim.blockName}
                  onClick={() => { if (!online) { setDrilledFlowSim(true); setPaletteOpen('Analog Control'); setSel(null) } }}
                >
                  <BlockIcon size={14} analog />{flowSim.blockName}
                </button>
              )}
            </div>
            <div className="cs7-hier-list">
              {(isMaster || isSlave) && !drilledFlowSim && (
                <button
                  type="button"
                  className={'cs7-node' + (sel === 'PID1' ? ' on' : '')}
                  data-hier-block="PID1"
                  aria-label="Select PID1"
                  onClick={() => { setSel('PID1'); if (online) studioBlockSelected(tag, 'PID1') }}
                >
                  <BlockIcon size={14} analog />PID1
                </button>
              )}
              {isMaster && masterCfg && !drilledFlowSim && (
                <button
                  type="button"
                  className={'cs7-node' + (sel === masterCfg.slaveTag ? ' on' : '')}
                  data-hier-block={masterCfg.slaveTag}
                  onClick={() => setSel(masterCfg.slaveTag)}
                >
                  <BlockIcon size={14} analog />{masterCfg.slaveTag} (Module Block)
                </button>
              )}
              {isSlave && drilledFlowSim && flowSim?.calcAdded && (
                <button type="button" className={'cs7-node' + (sel === 'CALC1' ? ' on' : '')} onClick={() => setSel('CALC1')}>
                  <BlockIcon size={14} />CALC1
                </button>
              )}
              {isSlave && drilledFlowSim && flowSim?.filterAdded && (
                <button type="button" className={'cs7-node' + (sel === 'FILTER' ? ' on' : '')} onClick={() => setSel('FILTER')}>
                  <BlockIcon size={14} analog />FILTER
                </button>
              )}
              {isLevSim && levSim?.hasIntegrator && (
                <button
                  type="button"
                  className={'cs7-node' + (sel === 'INTEGRATOR' ? ' on' : '')}
                  data-hier-block="INTEGRATOR"
                  aria-label="Select INTEGRATOR"
                  onClick={() => { setSel('INTEGRATOR'); if (online) studioBlockSelected(tag, 'INTEGRATOR') }}
                >
                  <BlockIcon size={14} analog />INTEGRATOR
                </button>
              )}
            </div>
          </div>

          <Cs7ParameterView
            label={`${tag}${drilledFlowSim && flowSim ? '/' + flowSim.blockName : ''}${sel ? '/' + sel : ''}`}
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
            <div
              className={'cs7-diagram' + (dropping ? ' over' : '')}
              role="document"
              aria-label={`${tag} diagram`}
              onClick={() => { setWireFrom(null) }}
              onContextMenu={e => {
                if (drilledFlowSim) {
                  e.preventDefault()
                  setMenu({ x: e.clientX, y: e.clientY, target: 'FLOWSIM_BG' })
                }
              }}
              onDragOver={e => { if (e.dataTransfer.types.includes(DND)) { e.preventDefault(); setDropping(true) } }}
              onDragLeave={() => setDropping(false)}
              onDrop={e => {
                const label = e.dataTransfer.getData(DND)
                if (label) { e.preventDefault(); onDropPalette(label) }
              }}
            >
              <div className="cs7-canvas" style={{ transform: `scale(${zoom})`, minHeight: 330 }}>
                {drilledFlowSim && flowSim && (
                  <div style={{ position: 'absolute', top: 6, left: 10, right: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', zIndex: 5 }}>
                    <span className="cs7-desc" style={{ position: 'static' }}>
                      Embedded Composite: <b>{flowSim.blockName}</b>
                    </span>
                    <button
                      type="button"
                      className="w10-btn"
                      aria-label="Back Out"
                      onClick={e => { e.stopPropagation(); setDrilledFlowSim(false); setSel('PID1'); setPaletteOpen('Special Items') }}
                    >
                      ↑ Back Out
                    </button>
                  </div>
                )}

                {wireFrom && (
                  <div style={{ position: 'absolute', top: 6, right: 14, background: '#1e40af', color: '#fff', fontSize: 11, padding: '2px 8px', borderRadius: 3, zIndex: 8 }}>
                    Wiring from <b>{wireFrom}</b> — click destination pin
                  </div>
                )}

                {/* ---- 1A. FIC-20X Top-Level Diagram ---- */}
                {isSlave && !drilledFlowSim && pid && (
                  <>
                    <div className="cs7-desc" style={{ top: 6 }}>Slave PID control loop ({tag})</div>
                    <svg width={560} height={310} style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none' }}>
                      {(flowSim?.outerWired || outerSegs.s1) && (
                        <path d="M 272 78 L 330 78 L 330 105 L 352 105" fill="none" stroke="#1d4ed8" strokeWidth={2} />
                      )}
                      {(flowSim?.outerWired || outerSegs.s2) && (
                        <path d="M 526 105 L 544 105 L 544 225 L 56 225 L 56 78 L 76 78" fill="none" stroke="#1d4ed8" strokeWidth={2} />
                      )}
                    </svg>

                    <div className="cs7-block-wrap" style={{ top: 34, left: 76, right: 'auto', width: 196 }}>
                      <div className="cs7-block-type">PID</div>
                      <div
                        className={'cs7-block' + (sel === 'PID1' ? ' selected' : '')}
                        data-block="PID1"
                        onClick={e => { e.stopPropagation(); setSel('PID1'); if (online) studioBlockSelected(tag, 'PID1') }}
                      >
                        <div className="cs7-block-title">PID1<BlockIcon analog /></div>
                        <div className="cs7-pins">
                          <span className="in" data-pin="PID1.IN" style={{ cursor: 'crosshair', fontWeight: wireFrom === 'PID1.IN' ? 800 : 600 }} onClick={e => { e.stopPropagation(); clickPin('PID1.IN') }}>● IN</span>
                          <span className="out" data-pin="PID1.OUT" style={{ cursor: 'crosshair', fontWeight: wireFrom === 'PID1.OUT' ? 800 : 600 }} onClick={e => { e.stopPropagation(); clickPin('PID1.OUT') }}>OUT ●</span>
                          {online && <em>{pid.out.toFixed(1)}</em>}
                        </div>
                        <div className="cs7-pins"><span className="in">CAS_IN</span><span className="out">BKCAL_OUT</span>{online && <em>{pid.sp.toFixed(1)}</em>}</div>
                        <div className="cs7-pins"><span className="in">BKCAL_IN</span><span /></div>
                        <div className="cs7-block-foot">#1</div>
                      </div>
                    </div>

                    {flowSim?.added && (
                      <div className="cs7-block-wrap" style={{ top: 60, left: 352, right: 'auto', width: 174 }}>
                        <div className="cs7-block-type">Composite</div>
                        <div
                          className={'cs7-block' + (sel === flowSim.blockName ? ' selected' : '')}
                          data-block={flowSim.blockName}
                          onClick={e => { e.stopPropagation(); setSel(flowSim.blockName) }}
                          onDoubleClick={e => { e.stopPropagation(); if (!online) { setDrilledFlowSim(true); setPaletteOpen('Analog Control'); setSel(null) } }}
                          onContextMenu={e => {
                            e.preventDefault()
                            e.stopPropagation()
                            setSel(flowSim.blockName)
                            setMenu({ x: e.clientX, y: e.clientY, target: 'FLOWSIM' })
                          }}
                        >
                          <div className="cs7-block-title">{flowSim.blockName}<BlockIcon analog /></div>
                          <div className="cs7-pins">
                            <span className="in" data-pin="FLOWSIM.IN" style={{ cursor: 'crosshair', fontWeight: wireFrom === 'FLOWSIM.IN' ? 800 : 600 }} onClick={e => { e.stopPropagation(); clickPin('FLOWSIM.IN') }}>● {flowSim.inParamName}</span>
                            <span className="out" data-pin="FLOWSIM.OUT" style={{ cursor: 'crosshair', fontWeight: wireFrom === 'FLOWSIM.OUT' ? 800 : 600 }} onClick={e => { e.stopPropagation(); clickPin('FLOWSIM.OUT') }}>{flowSim.outParamName} ●</span>
                            {online && <em>{pid.pv.toFixed(1)}</em>}
                          </div>
                          <div className="cs7-block-foot">#2 (Double-click / Right-click: Drill Down)</div>
                        </div>
                      </div>
                    )}
                  </>
                )}

                {/* ---- 1B. FLOWSIM Drill-Down Diagram ---- */}
                {isSlave && drilledFlowSim && flowSim && (
                  <>
                    <svg width={560} height={280} style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none' }}>
                      {(flowSim.innerWired || innerSegs.s1) && <line x1={108} y1={115} x2={150} y2={115} stroke="#1d4ed8" strokeWidth={2} />}
                      {(flowSim.innerWired || innerSegs.s2) && <line x1={296} y1={115} x2={334} y2={115} stroke="#1d4ed8" strokeWidth={2} />}
                      {(flowSim.innerWired || innerSegs.s3) && <line x1={462} y1={115} x2={492} y2={115} stroke="#1d4ed8" strokeWidth={2} />}
                    </svg>

                    {/* Input Parameter PARAM1 / VO */}
                    <div
                      data-fs-param="in"
                      style={{
                        position: 'absolute', top: 98, left: 16, width: 92, padding: '5px 7px', background: '#fef9c3',
                        border: '1.5px solid #854d0e', borderRadius: 3, fontSize: 11, fontWeight: 700, display: 'flex', justifyContent: 'space-between', cursor: 'pointer'
                      }}
                      onClick={e => { e.stopPropagation(); setSel(null); setRow(flowSim.inParamName) }}
                      onDoubleClick={e => { e.stopPropagation(); setDialog({ t: 'renameFsParam', kind: 'in' }) }}
                      onContextMenu={e => { e.preventDefault(); e.stopPropagation(); setMenu({ x: e.clientX, y: e.clientY, target: 'FS_IN' }) }}
                    >
                      <span>{flowSim.inParamName}</span>
                      <span data-pin="FS_IN" style={{ cursor: 'crosshair', color: '#1d4ed8' }} onClick={e => { e.stopPropagation(); clickPin('FS_IN') }}>●</span>
                    </div>

                    {/* CALC1 Block */}
                    {flowSim.calcAdded && (
                      <div className="cs7-block-wrap" style={{ top: 68, left: 150, right: 'auto', width: 146 }}>
                        <div className="cs7-block-type">CALC</div>
                        <div
                          className={'cs7-block' + (sel === 'CALC1' ? ' selected' : '')}
                          data-block="CALC1"
                          onClick={e => { e.stopPropagation(); setSel('CALC1') }}
                          onDoubleClick={e => { e.stopPropagation(); setDialog({ t: 'calcExpr' }) }}
                          onContextMenu={e => {
                            e.preventDefault()
                            e.stopPropagation()
                            setSel('CALC1')
                            setMenu({ x: e.clientX, y: e.clientY, target: 'CALC1' })
                          }}
                        >
                          <div className="cs7-block-title">CALC1<BlockIcon /></div>
                          {Array.from({ length: Math.max(flowSim.calcInCount, flowSim.calcOutCount) }, (_, idx) => (
                            <div key={idx} className="cs7-pins">
                              {idx < flowSim.calcInCount ? (
                                <span className="in" data-pin={idx === 0 ? 'CALC1.IN1' : undefined} style={{ cursor: idx === 0 ? 'crosshair' : 'default' }}
                                  onClick={idx === 0 ? e => { e.stopPropagation(); clickPin('CALC1.IN1') } : undefined}>● IN{idx + 1}</span>
                              ) : <span />}
                              {idx < flowSim.calcOutCount ? (
                                <span className="out" data-pin={idx === 0 ? 'CALC1.OUT1' : undefined} style={{ cursor: idx === 0 ? 'crosshair' : 'default' }}
                                  onClick={idx === 0 ? e => { e.stopPropagation(); clickPin('CALC1.OUT1') } : undefined}>OUT{idx + 1} ●</span>
                              ) : <span />}
                            </div>
                          ))}
                          <div className="cs7-block-foot">#1</div>
                        </div>
                      </div>
                    )}

                    {/* FILTER Block */}
                    {flowSim.filterAdded && (
                      <div className="cs7-block-wrap" style={{ top: 68, left: 334, right: 'auto', width: 128 }}>
                        <div className="cs7-block-type">FLTR</div>
                        <div
                          className={'cs7-block' + (sel === 'FILTER' ? ' selected' : '')}
                          data-block="FILTER"
                          onClick={e => { e.stopPropagation(); setSel('FILTER') }}
                          onDoubleClick={e => { e.stopPropagation(); setDialog({ t: 'filterTau' }) }}
                        >
                          <div className="cs7-block-title">FILTER<BlockIcon analog /></div>
                          <div className="cs7-pins">
                            <span className="in" data-pin="FILTER.IN" style={{ cursor: 'crosshair' }} onClick={e => { e.stopPropagation(); clickPin('FILTER.IN') }}>● IN</span>
                            <span className="out" data-pin="FILTER.OUT" style={{ cursor: 'crosshair' }} onClick={e => { e.stopPropagation(); clickPin('FILTER.OUT') }}>OUT ●</span>
                          </div>
                          <div className="cs7-block-foot">#2 (τ={flowSim.filterTimeConst}s)</div>
                        </div>
                      </div>
                    )}

                    {/* Output Parameter PARAM2 / PV */}
                    <div
                      data-fs-param="out"
                      style={{
                        position: 'absolute', top: 98, left: 492, width: 88, padding: '5px 7px', background: '#dcfce7',
                        border: '1.5px solid #166534', borderRadius: 3, fontSize: 11, fontWeight: 700, display: 'flex', justifyContent: 'space-between', cursor: 'pointer'
                      }}
                      onClick={e => { e.stopPropagation(); setSel(null); setRow(flowSim.outParamName) }}
                      onDoubleClick={e => { e.stopPropagation(); setDialog({ t: 'renameFsParam', kind: 'out' }) }}
                      onContextMenu={e => { e.preventDefault(); e.stopPropagation(); setMenu({ x: e.clientX, y: e.clientY, target: 'FS_OUT' }) }}
                    >
                      <span data-pin="FS_OUT" style={{ cursor: 'crosshair', color: '#1d4ed8' }} onClick={e => { e.stopPropagation(); clickPin('FS_OUT') }}>●</span>
                      <span>{flowSim.outParamName}</span>
                    </div>
                  </>
                )}

                {/* ---- 2. LIC-20X (CASCADE_MASTER) Diagram ---- */}
                {isMaster && pid && masterCfg && (
                  <>
                    <div className="cs7-desc" style={{ top: 6 }}>Master PID control loop ({tag} → {masterCfg.slaveTag})</div>
                    <svg width={580} height={310} style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none' }}>
                      {masterCfg.extInParam?.wiredToIn && (
                        <line x1={134} y1={82} x2={166} y2={82} stroke="#1d4ed8" strokeWidth={2} />
                      )}
                      {/* Pre-configured template cascade & back-calc wires between PID1 and Slave Module Block */}
                      <line x1={356} y1={82} x2={398} y2={82} stroke="#1d4ed8" strokeWidth={2} />
                      <path d="M 398 102 L 378 102 L 378 122 L 150 122 L 150 116 L 166 116" fill="none" stroke="#0f766e" strokeWidth={1.6} strokeDasharray="4 2" />
                    </svg>

                    {masterCfg.extInParam && (
                      <div
                        data-ext-param={masterCfg.extInParam.name}
                        style={{
                          position: 'absolute', top: 66, left: 14, width: 120, padding: '5px 6px', background: '#fef9c3',
                          border: '1.5px solid #854d0e', borderRadius: 3, fontSize: 10, fontWeight: 700, cursor: 'pointer'
                        }}
                        onDoubleClick={e => { e.stopPropagation(); if (!online) setDialog({ t: 'extInParam', editName: masterCfg.extInParam!.name }) }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span>{masterCfg.extInParam.name}</span>
                          <span
                            data-pin={`EXT:${masterCfg.extInParam.name}`}
                            style={{ cursor: 'crosshair', color: '#1d4ed8' }}
                            onClick={e => { e.stopPropagation(); clickPin(`EXT:${masterCfg.extInParam!.name}`) }}
                          >●</span>
                        </div>
                        <div style={{ fontSize: 9, fontWeight: 500, color: '#475569', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {masterCfg.extInParam.path}
                        </div>
                      </div>
                    )}

                    <div className="cs7-block-wrap" style={{ top: 38, left: 166, right: 'auto', width: 190 }}>
                      <div className="cs7-block-type">PID</div>
                      <div
                        className={'cs7-block' + (sel === 'PID1' ? ' selected' : '')}
                        data-block="PID1"
                        onClick={e => { e.stopPropagation(); setSel('PID1'); if (online) studioBlockSelected(tag, 'PID1') }}
                      >
                        <div className="cs7-block-title">PID1<BlockIcon analog /></div>
                        <div className="cs7-pins">
                          <span className="in" data-pin="PID1.IN" style={{ cursor: 'crosshair' }} onClick={e => { e.stopPropagation(); clickPin('PID1.IN') }}>● IN</span>
                          <span className="out">OUT</span>
                          {online && <em>{pid.out.toFixed(1)}%</em>}
                        </div>
                        <div className="cs7-pins"><span className="in">CAS_IN</span><span className="out">BKCAL_OUT</span></div>
                        <div className="cs7-pins"><span className="in">BKCAL_IN</span><span /></div>
                        <div className="cs7-block-foot">#1</div>
                      </div>
                    </div>

                    <div className="cs7-block-wrap" style={{ top: 38, left: 398, right: 'auto', width: 172 }}>
                      <div className="cs7-block-type">Module Block</div>
                      <div
                        className={'cs7-block' + (sel === masterCfg.slaveTag ? ' selected' : '')}
                        data-block={masterCfg.slaveTag}
                        title="Double-click to open slave module in Control Studio"
                        onClick={e => { e.stopPropagation(); setSel(masterCfg.slaveTag) }}
                        onDoubleClick={e => { e.stopPropagation(); useUi.getState().openStudio(masterCfg.slaveTag) }}
                      >
                        <div className="cs7-block-title">{masterCfg.slaveTag}<BlockIcon analog /></div>
                        <div className="cs7-pins"><span className="in">CAS_IN</span><span className="out">PV</span></div>
                        <div className="cs7-pins"><span /><span className="out">BKCAL_OUT</span></div>
                        <div className="cs7-block-foot">Slave Module Block</div>
                      </div>
                    </div>
                  </>
                )}

                {/* ---- 3. LEV2-SIM (INTEGRATOR) Diagram ---- */}
                {isLevSim && (
                  <>
                    <div className="cs7-desc" style={{ top: 6 }}>Tank 201 Level Simulation ({tag})</div>
                    <svg width={580} height={310} style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none' }}>
                      {levSim?.wires.map(w => {
                        if (w.to === 'INTEGRATOR.IN_1') {
                          const idx = levSim.inParams.findIndex(p => p.name === w.from)
                          const y1 = 76 + Math.max(0, idx) * 62
                          return <path key={w.from + w.to} d={`M 148 ${y1} L 176 ${y1} L 176 86 L 198 86`} fill="none" stroke="#1d4ed8" strokeWidth={2} />
                        }
                        if (w.to === 'INTEGRATOR.IN_2') {
                          const idx = levSim.inParams.findIndex(p => p.name === w.from)
                          const y1 = 76 + Math.max(0, idx) * 62
                          return <path key={w.from + w.to} d={`M 148 ${y1} L 182 ${y1} L 182 106 L 198 106`} fill="none" stroke="#1d4ed8" strokeWidth={2} />
                        }
                        if (w.from === 'INTEGRATOR.OUT') {
                          return <line key={w.from + w.to} x1={392} y1={86} x2={436} y2={86} stroke="#1d4ed8" strokeWidth={2} />
                        }
                        return null
                      })}
                    </svg>

                    {levSim?.inParams.map((p, idx) => (
                      <div
                        key={p.name}
                        data-lev-in={p.name}
                        style={{
                          position: 'absolute', top: 58 + idx * 62, left: 16, width: 132, padding: '5px 7px',
                          background: '#fef9c3', border: '1.5px solid #854d0e', borderRadius: 3, fontSize: 10, fontWeight: 700
                        }}
                        onDoubleClick={e => { e.stopPropagation(); if (!online) setDialog({ t: 'extInParam', editName: p.name }) }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span>{p.name}</span>
                          <span data-pin={`INP:${p.name}`} style={{ cursor: 'crosshair', color: '#1d4ed8' }} onClick={e => { e.stopPropagation(); clickPin(`INP:${p.name}`) }}>●</span>
                        </div>
                        <div style={{ fontSize: 9, fontWeight: 500, color: '#475569' }}>{p.path}</div>
                      </div>
                    ))}

                    {levSim?.hasIntegrator ? (
                      <div className="cs7-block-wrap" style={{ top: 42, left: 198, right: 'auto', width: 194 }}>
                        <div className="cs7-block-type">INTEG</div>
                        <div
                          className={'cs7-block' + (sel === 'INTEGRATOR' ? ' selected' : '')}
                          data-block="INTEGRATOR"
                          onClick={e => { e.stopPropagation(); setSel('INTEGRATOR'); if (online) studioBlockSelected(tag, 'INTEGRATOR') }}
                        >
                          <div className="cs7-block-title">INTEGRATOR<BlockIcon analog /></div>
                          <div className="cs7-pins">
                            <span className="in" data-pin="INTEGRATOR.IN_1" style={{ cursor: 'crosshair' }} onClick={e => { e.stopPropagation(); clickPin('INTEGRATOR.IN_1') }}>● IN_1</span>
                            <span className="out" data-pin="INTEGRATOR.OUT" style={{ cursor: 'crosshair' }} onClick={e => { e.stopPropagation(); clickPin('INTEGRATOR.OUT') }}>OUT ●</span>
                            {online && <em>{(levRt?.level ?? 0).toFixed(1)}</em>}
                          </div>
                          <div className="cs7-pins">
                            <span className="in" data-pin="INTEGRATOR.IN_2" style={{ cursor: 'crosshair' }} onClick={e => { e.stopPropagation(); clickPin('INTEGRATOR.IN_2') }}>● IN_2</span>
                            <span />
                          </div>
                          <div className="cs7-pins"><span className="in">RESET_IN</span><span /></div>
                          <div className="cs7-block-foot">#1</div>
                        </div>
                      </div>
                    ) : (
                      <div style={{ position: 'absolute', top: 110, left: 160, color: '#64748b', fontSize: 12 }}>
                        Drag <b>Integrator</b> from the <b>Math</b> palette onto the diagram.
                      </div>
                    )}

                    {levSim?.outParam && (
                      <div
                        data-lev-out={levSim.outParam.name}
                        style={{
                          position: 'absolute', top: 68, left: 436, width: 112, padding: '6px 8px',
                          background: '#dcfce7', border: '1.5px solid #166534', borderRadius: 3, fontSize: 11, fontWeight: 700,
                          display: 'flex', justifyContent: 'space-between'
                        }}
                      >
                        <span data-pin={`OUTP:${levSim.outParam.name}`} style={{ cursor: 'crosshair', color: '#1d4ed8' }} onClick={e => { e.stopPropagation(); clickPin(`OUTP:${levSim.outParam!.name}`) }}>●</span>
                        <span>{levSim.outParam.name}</span>
                        {online && <em style={{ fontSize: 10, color: '#166534' }}>{(levRt?.level ?? 0).toFixed(1)}</em>}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>

            <div className="cs7-palette" aria-label="Palette">
              {paletteCategories.map(cat => (
                <div key={cat.name}>
                  <PaletteHead label={cat.name} open={paletteOpen === cat.name} onClick={() => setPaletteOpen(p => (p === cat.name ? '' : cat.name))} />
                  {paletteOpen === cat.name && (
                    <div className="cs7-pal-grid">
                      {cat.items.map(label => (
                        <div
                          key={label}
                          className="cs7-pal-item"
                          data-palette={label}
                          draggable={!online}
                          title={online ? 'Switch to Edit mode first' : `Drag ${label} onto the diagram (or double-click)`}
                          onDragStart={e => {
                            e.dataTransfer.setData(DND, label)
                            e.dataTransfer.setData('text/plain', label)
                            e.dataTransfer.effectAllowed = 'copy'
                          }}
                          onDoubleClick={() => { if (!online) onDropPalette(label) }}
                        >
                          <BlockIcon size={32} analog={/FILTER|PID|Integrator|Analog|Output|Input|Custom/i.test(label)} />
                          <span>{label}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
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
                {pid ? ALARM_ORDER.map(type => {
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
                      <td className={!online ? 'edit' : undefined} onClick={() => { if (!online) setDialog({ t: 'alarms', initial: type }) }}>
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
                      <td /><td />
                      <td>Not classified</td>
                      <td>False</td>
                      <td />
                    </tr>
                  )
                }) : null}
                <tr className="pad"><td colSpan={13} /></tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* ---- Context Menus ---- */}
      {menu && (
        <ContextMenu
          onClose={() => setMenu(null)}
          menu={{
            x: menu.x,
            y: menu.y,
            label: menu.target,
            items:
              menu.target === 'FLOWSIM'
                ? [
                    { label: 'Drill Down', onClick: () => { if (!online) { setDrilledFlowSim(true); setPaletteOpen('Analog Control'); setSel(null) } } }
                  ]
                : menu.target === 'CALC1'
                  ? [
                      { label: 'Extensible Parameters...', onClick: () => setDialog({ t: 'calcExtensible' }) },
                      { label: 'Open Expression...', onClick: () => setDialog({ t: 'calcExpr' }) }
                    ]
                  : menu.target === 'FS_IN'
                    ? [{ label: 'Rename...', onClick: () => setDialog({ t: 'renameFsParam', kind: 'in' }) }]
                    : menu.target === 'FS_OUT'
                      ? [{ label: 'Rename...', onClick: () => setDialog({ t: 'renameFsParam', kind: 'out' }) }]
                      : [{ label: 'Back Out', onClick: () => { setDrilledFlowSim(false); setSel('PID1'); setPaletteOpen('Special Items') } }]
          }}
        />
      )}

      {/* ---- Dialogs ---- */}
      {dialog?.t === 'msg' && (
        <W10MessageBox title="DeltaV Control Studio" icon="warning" onClose={() => setDialog(null)}
          buttons={[{ label: 'OK', onClick: () => setDialog(null), isDefault: true }]}>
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
      {dialog?.t === 'assign' && (
        <W10PickDialog
          title="Assign to Node"
          prompt="Select the node to assign this module to:"
          label="Node"
          options={Object.values(hardware.controllers).filter(c => c.commissioned).map(c => c.tag)}
          value={controller ?? ''}
          empty="No controller is commissioned: commission one in DeltaV Explorer first."
          onPick={node => { const e = assignToNode(tag, node); if (e) show(e) }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.t === 'props' && <ModulePropsDialog tag={tag} onClose={() => setDialog(null)} />}
      {dialog?.t === 'uploadBeforeDl' && (
        <Course7009UploadDialog tag={tag} onClose={() => setDialog(null)} onCompleted={() => setDialog({ t: 'download' })} />
      )}
      {dialog?.t === 'download' && <DownloadFlow tag={tag} onClose={() => setDialog(null)} />}
      {dialog?.t === 'customBlock' && <CustomBlockDialog tag={tag} onClose={() => setDialog(null)} />}
      {dialog?.t === 'calcExtensible' && flowSim && <CalcExtensibleDialog tag={tag} inCount={flowSim.calcInCount} outCount={flowSim.calcOutCount} onClose={() => setDialog(null)} />}
      {dialog?.t === 'calcExpr' && flowSim && <CalcExpressionDialog tag={tag} initial={flowSim.calcExpr} onClose={() => setDialog(null)} />}
      {dialog?.t === 'filterTau' && flowSim && <FilterTauDialog tag={tag} initial={flowSim.filterTimeConst} onClose={() => setDialog(null)} />}
      {dialog?.t === 'renameFsParam' && flowSim && (
        <RenameFsParamDialog tag={tag} kind={dialog.kind} current={dialog.kind === 'in' ? flowSim.inParamName : flowSim.outParamName} onClose={() => setDialog(null)} />
      )}
      {dialog?.t === 'extInParam' && (
        <ExtInputParamDialog tag={tag} isMaster={isMaster} editName={dialog.editName} onClose={() => setDialog(null)} />
      )}
      {dialog?.t === 'outParam' && <LevOutputParamDialog tag={tag} current={levSim?.outParam?.name} onClose={() => setDialog(null)} />}
      {dialog?.t === 'integParam' && levSim && <IntegParamDialog tag={tag} name={dialog.name} cfg={levSim} onClose={() => setDialog(null)} />}
      {dialog?.t === 'onlineOpCmdInt' && <OnlineOpCmdIntDialog tag={tag} onClose={() => setDialog(null)} />}

      {/* PID Dialogs */}
      {dialog?.t === 'scale' && pid && <PidScaleSheet tag={tag} pid={pid} onClose={() => setDialog(null)} />}
      {dialog?.t === 'outScale' && masterCfg && <OutScaleSheet tag={tag} scale={masterCfg.outScale} onClose={() => setDialog(null)} />}
      {dialog?.t === 'spLim' && pid && <SpLimSheet tag={tag} pid={pid} which={dialog.which} onClose={() => setDialog(null)} />}
      {dialog?.t === 'tuning' && pid && <PidTuningSheet tag={tag} name={dialog.name} current={Number(cm.loop?.[dialog.name === 'GAIN' ? 'cfgGain' : dialog.name === 'RESET' ? 'cfgReset' : 'cfgRate'] ?? pid[dialog.name.toLowerCase() as 'gain' | 'reset' | 'rate'])} onClose={() => setDialog(null)} />}
      {dialog?.t === 'ioOpts' && pid && <PidOptSheet tag={tag} kind="IO_OPTS" options={IO_OPTS} current={pidIoOpts(pid)} onClose={() => setDialog(null)} />}
      {dialog?.t === 'controlOpts' && pid && <PidOptSheet tag={tag} kind="CONTROL_OPTS" options={CONTROL_OPTS} current={pidControlOpts(pid)} onClose={() => setDialog(null)} />}
      {dialog?.t === 'mode' && pid && <PidModeSheet tag={tag} pid={pid} onClose={() => setDialog(null)} />}
      {dialog?.t === 'alarms' && pid && <PidAlarmSheet tag={tag} pid={pid} initial={dialog.initial ?? 'HI'} onClose={() => setDialog(null)} />}
      {dialog?.t === 'onlinePid' && pid && <PidOnlineValueSheet tag={tag} pid={pid} name={dialog.name} onClose={() => setDialog(null)} />}
    </Cs7Chrome>
  )
}

// ---- Sub-Dialogs ----------------------------------------------------------------------------------------------------

function CustomBlockDialog({ tag, onClose }: { tag: string; onClose: () => void }): JSX.Element {
  const [name, setName] = useState('FLOWSIM')
  const [blockType, setBlockType] = useState<'Embedded Composite' | 'Linked Composite'>('Embedded Composite')
  const [error, setError] = useState<string | null>(null)
  return (
    <SimulatorDialog className="module-download-dialog w10-sheet" label="Custom Block" onClose={onClose}>
      <div className="w10-page">
        <label className="w10-tb">Block name:
          <input aria-label="Custom Block name" autoFocus value={name} onChange={e => { setName(e.target.value); setError(null) }} />
        </label>
        <fieldset className="w10-group" style={{ marginTop: 8 }}>
          <legend>Composite type</legend>
          <label className="w10-check">
            <input type="radio" name="comptype" aria-label="Embedded Composite" checked={blockType === 'Embedded Composite'} onChange={() => setBlockType('Embedded Composite')} />
            <span>Embedded Composite</span>
          </label>
          <label className="w10-check">
            <input type="radio" name="comptype" aria-label="Linked Composite" checked={blockType === 'Linked Composite'} onChange={() => setBlockType('Linked Composite')} />
            <span>Linked Composite</span>
          </label>
        </fieldset>
      </div>
      <div className="w10-buttons">
        <button type="button" className="w10-btn w10-default" onClick={() => {
          const e = addFlowSimComposite7009(tag, name, blockType)
          if (e) setError(e); else onClose()
        }}>OK</button>
        <button type="button" className="w10-btn" onClick={onClose}>Cancel</button>
      </div>
      {error && <ErrorBox text={error} onClose={() => setError(null)} />}
    </SimulatorDialog>
  )
}

function CalcExtensibleDialog({ tag, inCount, outCount, onClose }: { tag: string; inCount: number; outCount: number; onClose: () => void }): JSX.Element {
  const [ins, setIns] = useState(String(inCount))
  const [outs, setOuts] = useState(String(outCount))
  const [error, setError] = useState<string | null>(null)
  return (
    <SimulatorDialog className="module-download-dialog w10-sheet" label="Extensible Parameters" onClose={onClose}>
      <div className="w10-page">
        <label className="w10-tb">Number of IN parameters:
          <input aria-label="Number of IN parameters" type="number" min={1} max={8} value={ins} onChange={e => setIns(e.target.value)} />
        </label>
        <label className="w10-tb">Number of OUT parameters:
          <input aria-label="Number of OUT parameters" type="number" min={1} max={8} value={outs} onChange={e => setOuts(e.target.value)} />
        </label>
      </div>
      <div className="w10-buttons">
        <button type="button" className="w10-btn w10-default" onClick={() => {
          const e = setFlowSimCalcExtensible7009(tag, Number(ins), Number(outs))
          if (e) setError(e); else onClose()
        }}>OK</button>
        <button type="button" className="w10-btn" onClick={onClose}>Cancel</button>
      </div>
      {error && <ErrorBox text={error} onClose={() => setError(null)} />}
    </SimulatorDialog>
  )
}

function CalcExpressionDialog({ tag, initial, onClose }: { tag: string; initial: string; onClose: () => void }): JSX.Element {
  const templateExpr =
    "IF '//MTR-203/DC1/PV_D.CV' = 'mtr2-pv:RUNNING' THEN\n  'OUT1.CV' := 'IN1.CV';\nELSE\n  'OUT1.CV' := 0;\nENDIF;"
  const [expr, setExpr] = useState(initial || '')
  const [verified, setVerified] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  return (
    <SimulatorDialog className="module-download-dialog w10-sheet" label="CALC1 - Expression" onClose={onClose}>
      <div className="w10-page">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
          <span style={{ fontSize: 11, fontWeight: 600 }}>Expression (CALC1/EXP):</span>
          <button type="button" className="w10-btn" onClick={() => { setExpr(templateExpr); setError(null); setVerified(null) }}>
            Insert MTR-203 Template
          </button>
        </div>
        <textarea
          aria-label="CALC1 Expression"
          rows={6}
          style={{ width: '100%', fontFamily: 'Consolas, monospace', fontSize: 12 }}
          value={expr}
          onChange={e => { setExpr(e.target.value); setError(null); setVerified(null) }}
          placeholder={templateExpr}
        />
        {verified && <p style={{ color: '#166534', fontSize: 11, fontWeight: 600, marginTop: 4 }}>{verified}</p>}
      </div>
      <div className="w10-buttons">
        <button type="button" className="w10-btn" onClick={() => {
          const norm = expr.trim().replace(/[\u2018\u2019]/g, "'")
          if (!/IF\b/i.test(norm) || !/MTR-203\/DC1\/PV_D/i.test(norm) || !/OUT1\.CV/i.test(norm) || !/IN1\.CV/i.test(norm) || !/ENDIF/i.test(norm)) {
            setError("Syntax check failed: test '//MTR-203/DC1/PV_D.CV' = 'mtr2-pv:RUNNING', assign 'OUT1.CV' := 'IN1.CV' or 0, and end with ENDIF;")
          } else {
            setVerified('Parse complete — 0 error(s), 0 warning(s).')
          }
        }}>Verify</button>
        <button type="button" className="w10-btn w10-default" onClick={() => {
          const e = setFlowSimCalcExpression7009(tag, expr)
          if (e) setError(e); else onClose()
        }}>OK</button>
        <button type="button" className="w10-btn" onClick={onClose}>Cancel</button>
      </div>
      {error && <ErrorBox text={error} onClose={() => setError(null)} />}
    </SimulatorDialog>
  )
}

function FilterTauDialog({ tag, initial, onClose }: { tag: string; initial: number; onClose: () => void }): JSX.Element {
  const [val, setVal] = useState(String(initial))
  const [error, setError] = useState<string | null>(null)
  return (
    <ParamSheet name="TIMECONST" type="Floating Point" category="Tuning" onOk={() => {
      const e = setFlowSimFilterTimeConst7009(tag, Number(val))
      if (e) setError(e); else onClose()
    }} onClose={onClose}>
      <label className="cs7-ps-path">Value (seconds):
        <input aria-label="TIMECONST value" value={val} onChange={e => setVal(e.target.value)} />
      </label>
      {error && <ErrorBox text={error} onClose={() => setError(null)} />}
    </ParamSheet>
  )
}

function RenameFsParamDialog({ tag, kind, current, onClose }: { tag: string; kind: 'in' | 'out'; current: string; onClose: () => void }): JSX.Element {
  const [name, setName] = useState(current)
  const [error, setError] = useState<string | null>(null)
  return (
    <SimulatorDialog className="module-download-dialog w10-sheet" label={`Rename ${current}`} onClose={onClose}>
      <div className="w10-page">
        <label className="w10-tb">Parameter name:
          <input aria-label="Composite Parameter name" autoFocus value={name} onChange={e => { setName(e.target.value); setError(null) }} />
        </label>
      </div>
      <div className="w10-buttons">
        <button type="button" className="w10-btn w10-default" onClick={() => {
          const e = renameFlowSimParam7009(tag, kind, name)
          if (e) setError(e); else onClose()
        }}>OK</button>
        <button type="button" className="w10-btn" onClick={onClose}>Cancel</button>
      </div>
      {error && <ErrorBox text={error} onClose={() => setError(null)} />}
    </SimulatorDialog>
  )
}

function ExtInputParamDialog({ tag, isMaster, editName, onClose }: { tag: string; isMaster: boolean; editName?: string; onClose: () => void }): JSX.Element {
  const m9 = useCourse7009M9.getState()
  const existing = isMaster
    ? m9.cascadeMasters[tag]?.extInParam
    : m9.levSims[tag]?.inParams.find(p => p.name === editName)
  const defaultName = existing?.name ?? (isMaster ? '201_LEV' : (m9.levSims[tag]?.inParams.length ? 'TANK_OUTLET' : 'TANK_INLET'))
  const [name, setName] = useState(defaultName)
  const [paramType, setParamType] = useState<'External Reference' | 'Floating Point'>(existing?.type ?? 'External Reference')
  const [path, setPath] = useState(existing?.path ?? '')
  const [browse, setBrowse] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const candidates = browseExternalParameterPaths7009()
  return (
    <SimulatorDialog className="module-download-dialog w10-sheet" label="Input Parameter Properties" onClose={onClose}>
      <div className="w10-page">
        <label className="w10-tb">Parameter name:
          <input aria-label="Input Parameter name" autoFocus value={name} onChange={e => { setName(e.target.value); setError(null) }} />
        </label>
        <label className="w10-tb">Parameter type:
          <select aria-label="Input Parameter type" value={paramType} onChange={e => setParamType(e.target.value as 'External Reference' | 'Floating Point')}>
            <option value="External Reference">External Reference</option>
            <option value="Floating Point">Floating Point</option>
          </select>
        </label>
        {paramType === 'External Reference' && (
          <>
            <label className="w10-tb">Reference path:
              <span className="w10-row">
                <input aria-label="External Reference path" value={path} onChange={e => { setPath(e.target.value); setError(null) }} placeholder={isMaster ? 'LEV2-SIM/201_LEV' : 'FIC-102/PID1/PV'} />
                <button type="button" className="w10-btn" onClick={() => setBrowse(v => !v)}>Browse...</button>
              </span>
            </label>
            {browse && (
              <select aria-label="External Reference Browser" size={6} style={{ width: '100%', marginTop: 4 }} value={path}
                onChange={e => { setPath(e.target.value); setBrowse(false) }}>
                <option value="">-- Select parameter --</option>
                {candidates.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            )}
          </>
        )}
      </div>
      <div className="w10-buttons">
        <button type="button" className="w10-btn w10-default" onClick={() => {
          const e = isMaster
            ? configureCascadeMasterExtInput7009(tag, name, path, m9.cascadeMasters[tag]?.extInParam?.wiredToIn ?? false)
            : addLevSimInputParam7009(tag, name, paramType, path)
          if (e) setError(e); else onClose()
        }}>OK</button>
        <button type="button" className="w10-btn" onClick={onClose}>Cancel</button>
      </div>
      {error && <ErrorBox text={error} onClose={() => setError(null)} />}
    </SimulatorDialog>
  )
}

function LevOutputParamDialog({ tag, current, onClose }: { tag: string; current?: string; onClose: () => void }): JSX.Element {
  const [name, setName] = useState(current ?? '201_LEV')
  const [error, setError] = useState<string | null>(null)
  return (
    <SimulatorDialog className="module-download-dialog w10-sheet" label="Output Parameter Properties" onClose={onClose}>
      <div className="w10-page">
        <label className="w10-tb">Parameter name:
          <input aria-label="Output Parameter name" autoFocus value={name} onChange={e => { setName(e.target.value); setError(null) }} />
        </label>
        <label className="w10-tb">Parameter type:
          <select aria-label="Output Parameter type" disabled value="Floating Point"><option>Floating Point</option></select>
        </label>
      </div>
      <div className="w10-buttons">
        <button type="button" className="w10-btn w10-default" onClick={() => {
          const e = addLevSimOutputParam7009(tag, name)
          if (e) setError(e); else onClose()
        }}>OK</button>
        <button type="button" className="w10-btn" onClick={onClose}>Cancel</button>
      </div>
      {error && <ErrorBox text={error} onClose={() => setError(null)} />}
    </SimulatorDialog>
  )
}

function IntegParamDialog({
  tag, name, cfg, onClose
}: {
  tag: string
  name: 'ENABLE_IN_2' | 'INTEG_TYPE' | 'REV_FLOW2' | 'TIME_UNIT1' | 'TIME_UNIT2'
  cfg: { enableIn2: boolean; integType: string; revFlow2: boolean; timeUnit1: 'Seconds' | 'Minutes' | 'Hours'; timeUnit2: 'Seconds' | 'Minutes' | 'Hours' }
  onClose: () => void
}): JSX.Element {
  const init =
    name === 'ENABLE_IN_2' ? (cfg.enableIn2 ? '1' : '0') :
    name === 'REV_FLOW2' ? (cfg.revFlow2 ? '1' : '0') :
    name === 'INTEG_TYPE' ? cfg.integType :
    name === 'TIME_UNIT1' ? cfg.timeUnit1 : cfg.timeUnit2
  const [val, setVal] = useState(init)
  const [error, setError] = useState<string | null>(null)
  return (
    <ParamSheet name={name} type="Named Set" category="Configuration" onOk={() => {
      const patch =
        name === 'ENABLE_IN_2' ? { enableIn2: val === '1' } :
        name === 'REV_FLOW2' ? { revFlow2: val === '1' } :
        name === 'INTEG_TYPE' ? { integType: val } :
        name === 'TIME_UNIT1' ? { timeUnit1: val as 'Seconds' | 'Minutes' | 'Hours' } :
        { timeUnit2: val as 'Seconds' | 'Minutes' | 'Hours' }
      const e = configureIntegrator7009(tag, patch)
      if (e) setError(e); else onClose()
    }} onClose={onClose}>
      <label className="cs7-ps-path">Value:
        <select aria-label={`${name} value`} value={val} onChange={e => setVal(e.target.value)}>
          {name === 'ENABLE_IN_2' && <><option value="0">0 (False)</option><option value="1">1 (True)</option></>}
          {name === 'REV_FLOW2' && <><option value="0">0 (positive integration)</option><option value="1">1 (negative integration)</option></>}
          {name === 'INTEG_TYPE' && (
            <>
              <option value="Continuous">Continuous</option>
              <option value="0 to ? - auto reset">0 to ? - auto reset</option>
              <option value="0 to ? - demand reset">0 to ? - demand reset</option>
              <option value="? to 0 - demand reset">? to 0 - demand reset</option>
            </>
          )}
          {(name === 'TIME_UNIT1' || name === 'TIME_UNIT2') && (
            <><option value="Seconds">Seconds</option><option value="Minutes">Minutes</option><option value="Hours">Hours</option></>
          )}
        </select>
      </label>
      {error && <ErrorBox text={error} onClose={() => setError(null)} />}
    </ParamSheet>
  )
}

function OnlineOpCmdIntDialog({ tag, onClose }: { tag: string; onClose: () => void }): JSX.Element {
  const [val, setVal] = useState('1')
  const [error, setError] = useState<string | null>(null)
  return (
    <ParamSheet name="OP_CMD_INT" type="Integer" category="Operating" onOk={() => {
      const e = resetIntegratorOnline7009(tag, Number(val))
      if (e) setError(e); else onClose()
    }} onClose={onClose}>
      <label className="cs7-ps-path">Value (1 = Reset Integrator):
        <select aria-label="OP_CMD_INT value" value={val} onChange={e => setVal(e.target.value)}>
          <option value="0">0 (No action)</option>
          <option value="1">1 (Reset to zero)</option>
        </select>
      </label>
      {error && <ErrorBox text={error} onClose={() => setError(null)} />}
    </ParamSheet>
  )
}

function PidScaleSheet({ tag, pid, onClose }: { tag: string; pid: PidModule; onClose: () => void }): JSX.Element {
  const [high, setHigh] = useState(String(pid.pvMax))
  const [low, setLow] = useState(String(pid.pvMin))
  const [unit, setUnit] = useState(pid.unit || 'GPM')
  const [error, setError] = useState<string | null>(null)
  const units = [...new Set(['GPM', 'gal', '%', 'degF', ...ENGINEERING_UNITS])]
  return (
    <ParamSheet name="PV_SCALE" type="Scaling" category="Process" onOk={() => {
      const lo = Number(low), hi = Number(high)
      if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi <= lo) { setError('100% scale value must be greater than 0% scale value.'); return }
      const e = setScale(tag, { low: lo, high: hi, unit })
      if (e) setError(e); else onClose()
    }} onClose={onClose}>
      <label className="cs7-ps-path">100% scale:<input aria-label="100% scale" value={high} onChange={e => setHigh(e.target.value)} /></label>
      <label className="cs7-ps-path">0% scale:<input aria-label="0% scale" value={low} onChange={e => setLow(e.target.value)} /></label>
      <label className="cs7-ps-path">Units:<select aria-label="Units" value={unit} onChange={e => setUnit(e.target.value)}>
        {units.map(u => <option key={u} value={u}>{u}</option>)}
      </select></label>
      {error && <ErrorBox text={error} onClose={() => setError(null)} />}
    </ParamSheet>
  )
}

function OutScaleSheet({ tag, scale, onClose }: { tag: string; scale: { low: number; high: number; unit: string }; onClose: () => void }): JSX.Element {
  const [high, setHigh] = useState(String(scale.high))
  const [low, setLow] = useState(String(scale.low))
  const [unit, setUnit] = useState(scale.unit || 'GPM')
  const [error, setError] = useState<string | null>(null)
  const units = [...new Set(['GPM', 'gal', '%', ...ENGINEERING_UNITS])]
  return (
    <ParamSheet name="OUT_SCALE" type="Scaling" category="Process" onOk={() => {
      const e = setCascadeMasterOutScale7009(tag, { low: Number(low), high: Number(high), unit })
      if (e) setError(e); else onClose()
    }} onClose={onClose}>
      <label className="cs7-ps-path">100% scale:<input aria-label="OUT_SCALE 100%" value={high} onChange={e => setHigh(e.target.value)} /></label>
      <label className="cs7-ps-path">0% scale:<input aria-label="OUT_SCALE 0%" value={low} onChange={e => setLow(e.target.value)} /></label>
      <label className="cs7-ps-path">Units:<select aria-label="OUT_SCALE Units" value={unit} onChange={e => setUnit(e.target.value)}>
        {units.map(u => <option key={u} value={u}>{u}</option>)}
      </select></label>
      {error && <ErrorBox text={error} onClose={() => setError(null)} />}
    </ParamSheet>
  )
}

function SpLimSheet({ tag, pid, which, onClose }: { tag: string; pid: PidModule; which: 'SP_HI_LIM' | 'SP_LO_LIM'; onClose: () => void }): JSX.Element {
  const cur = which === 'SP_HI_LIM' ? (pid.spHigh ?? pid.pvMax) : (pid.spLow ?? pid.pvMin)
  const [val, setVal] = useState(String(cur))
  const [error, setError] = useState<string | null>(null)
  return (
    <ParamSheet name={which} type="Floating Point" category="Limits" onOk={() => {
      const n = Number(val)
      const e = setPidSpLimits7009(tag, which === 'SP_HI_LIM' ? { high: n } : { low: n })
      if (e) setError(e); else onClose()
    }} onClose={onClose}>
      <label className="cs7-ps-path">Limit value:
        <input aria-label={`${which} value`} value={val} onChange={e => setVal(e.target.value)} />
      </label>
      {error && <ErrorBox text={error} onClose={() => setError(null)} />}
    </ParamSheet>
  )
}

function PidTuningSheet({ tag, name, current, onClose }: { tag: string; name: 'GAIN' | 'RESET' | 'RATE'; current: number; onClose: () => void }): JSX.Element {
  const [val, setVal] = useState(String(current))
  const [error, setError] = useState<string | null>(null)
  return (
    <ParamSheet name={name} type="Floating Point" category="Tuning" onOk={() => {
      const e = setTuningParameter(tag, name, Number(val))
      if (e) setError(e); else onClose()
    }} onClose={onClose}>
      <label className="cs7-ps-path">Value:<input aria-label={`${name} value`} value={val} onChange={e => setVal(e.target.value)} /></label>
      {error && <ErrorBox text={error} onClose={() => setError(null)} />}
    </ParamSheet>
  )
}

function PidOptSheet({ tag, kind, options, current, onClose }: { tag: string; kind: 'IO_OPTS' | 'CONTROL_OPTS'; options: readonly string[]; current: string; onClose: () => void }): JSX.Element {
  const [picked, setPicked] = useState(current)
  const [error, setError] = useState<string | null>(null)
  return (
    <ParamSheet name={kind} type="Bitstring" category="Options" onOk={() => {
      const e = setPidOptions(
        tag,
        kind === 'IO_OPTS'
          ? { ioOpts: picked as typeof IO_OPTS[number] }
          : { controlOpts: picked as typeof CONTROL_OPTS[number] }
      )
      if (e) setError(e); else onClose()
    }} onClose={onClose}>
      <div className="w10-checks">
        {options.map(opt => (
          <label key={opt} className="w10-check">
            <input type="radio" name={kind} aria-label={opt} checked={picked === opt} onChange={() => setPicked(opt)} />
            <span>{opt}</span>
          </label>
        ))}
      </div>
      {error && <ErrorBox text={error} onClose={() => setError(null)} />}
    </ParamSheet>
  )
}

function PidModeSheet({ tag, pid, onClose }: { tag: string; pid: PidModule; onClose: () => void }): JSX.Element {
  const [target, setTarget] = useState<PidTargetMode>(pid.mode)
  const [normal, setNormal] = useState<PidTargetMode>(pid.normalMode ?? (pid.templateId === CASCADE_SLAVE_TEMPLATE ? 'CAS' : 'AUTO'))
  const [permitted, setPermitted] = useState<PidTargetMode[]>(pidPermittedModes(pid))
  const [error, setError] = useState<string | null>(null)
  const allModes: PidTargetMode[] = ['MAN', 'AUTO', 'CAS', 'RCAS', 'ROUT', 'OOS']
  return (
    <ParamSheet name="MODE" type="Mode" category="Mode" onOk={() => {
      if (!permitted.includes(target) || !permitted.includes(normal)) { setError('Target and Normal modes must be included in Permitted modes.'); return }
      useStore.setState(s => ({
        modules: { ...s.modules, [tag]: { ...(s.modules[tag] as PidModule), mode: target, normalMode: normal, permittedModes: permitted } },
        rev: s.rev + 1
      }))
      onClose()
    }} onClose={onClose}>
      <div className="cs7-mode-cols">
        <fieldset className="w10-group"><legend>Permitted</legend>
          {allModes.map(md => (
            <label key={md} className="w10-check w10-check-tight">
              <input type="checkbox" checked={permitted.includes(md)} onChange={() => setPermitted(p => p.includes(md) ? p.filter(x => x !== md) : [...p, md])} />
              <span>{md}</span>
            </label>
          ))}
        </fieldset>
        <fieldset className="w10-group"><legend>Target</legend>
          {allModes.filter(md => permitted.includes(md)).map(md => (
            <label key={md} className="w10-check w10-check-tight">
              <input type="radio" name="tgt" checked={target === md} onChange={() => setTarget(md)} />
              <span>{md}</span>
            </label>
          ))}
        </fieldset>
        <fieldset className="w10-group"><legend>Normal</legend>
          {allModes.filter(md => permitted.includes(md)).map(md => (
            <label key={md} className="w10-check w10-check-tight">
              <input type="radio" name="nrm" checked={normal === md} onChange={() => setNormal(md)} />
              <span>{md}</span>
            </label>
          ))}
        </fieldset>
      </div>
      {error && <ErrorBox text={error} onClose={() => setError(null)} />}
    </ParamSheet>
  )
}

function PidAlarmSheet({ tag, pid, initial, onClose }: { tag: string; pid: PidModule; initial: AlarmType; onClose: () => void }): JSX.Element {
  const cur = pid.alarms.find(a => a.type === initial)
  const [enabled, setEnabled] = useState(!!cur?.enabled)
  const [limit, setLimit] = useState(String(cur?.limit ?? 0))
  const [priority, setPriority] = useState<AlarmPriority>(cur?.priority ?? 'WARNING')
  const [error, setError] = useState<string | null>(null)
  const info = ALARM_NAMES[initial]!
  return (
    <ParamSheet name={info.name} type="Alarm" category="Alarms" onOk={() => {
      const lim = Number(limit)
      if (!Number.isFinite(lim)) { setError('Enter a numeric alarm limit.'); return }
      const e = setBlockAlarm(tag, initial, { enabled, limit: lim, priority })
      if (e) setError(e); else onClose()
    }} onClose={onClose}>
      <label className="w10-check"><input type="checkbox" aria-label={`${info.name} Enabled`} checked={enabled} onChange={e => setEnabled(e.target.checked)} /><span>Enabled</span></label>
      <label className="cs7-ps-path">Limit:<input aria-label={`${info.name} Limit`} value={limit} onChange={e => setLimit(e.target.value)} /></label>
      <label className="cs7-ps-path">Priority:
        <select aria-label={`${info.name} Priority`} value={priority} onChange={e => setPriority(e.target.value as AlarmPriority)}>
          <option value="ADVISORY">ADVISORY</option>
          <option value="WARNING">WARNING</option>
          <option value="CRITICAL">CRITICAL</option>
        </select>
      </label>
      {error && <ErrorBox text={error} onClose={() => setError(null)} />}
    </ParamSheet>
  )
}

function PidOnlineValueSheet({ tag, pid, name, onClose }: { tag: string; pid: PidModule; name: 'SP' | 'OUT' | 'GAIN' | 'RESET' | 'RATE' | 'MODE'; onClose: () => void }): JSX.Element {
  const init =
    name === 'MODE' ? pid.mode :
    name === 'SP' ? String(pid.sp) :
    name === 'OUT' ? String(pid.out) :
    String(pid[name.toLowerCase() as 'gain' | 'reset' | 'rate'])
  const [val, setVal] = useState(init)
  const [error, setError] = useState<string | null>(null)
  return (
    <ParamSheet name={name} type={name === 'MODE' ? 'Mode' : 'Floating Point'} category="Operating" onOk={() => {
      if (name === 'MODE') {
        if (!useStore.getState().setMode(tag, val as PidTargetMode)) { setError(`Could not change mode to ${val}.`); return }
        onClose(); return
      }
      const n = Number(val)
      if (!Number.isFinite(n)) { setError('Enter a finite numeric value.'); return }
      if (name === 'SP') { useStore.getState().setSetpoint(tag, n); onClose(); return }
      if (name === 'OUT') { useStore.getState().setOutput(tag, n); onClose(); return }
      useStore.setState(s => ({
        modules: { ...s.modules, [tag]: { ...(s.modules[tag] as PidModule), [name.toLowerCase()]: n } },
        rev: s.rev + 1
      }))
      onClose()
    }} onClose={onClose}>
      {name === 'MODE' ? (
        <label className="cs7-ps-path">Target mode:
          <select aria-label="Online target mode" value={val} onChange={e => setVal(e.target.value)}>
            {pidPermittedModes(pid).map(md => <option key={md} value={md}>{md}</option>)}
          </select>
        </label>
      ) : (
        <label className="cs7-ps-path">On-line value:
          <input aria-label={`Online ${name}`} value={val} onChange={e => setVal(e.target.value)} />
        </label>
      )}
      {error && <ErrorBox text={error} onClose={() => setError(null)} />}
    </ParamSheet>
  )
}
