import { create } from 'zustand'
import { useStore } from './store'
import { useLibrary, libraryHooks } from './libraryStore'
import { requireUnlockedKey } from './security'
import { isValidDeltaVTag, moduleNameError } from './naming'
import { findDst } from './traditionalIo'
import { configureChannel7009, configureCharmSlot, charmSlotName } from './course7009M2'
import { EXTERNAL_PV_TAGS } from './simulate'
import { pidExecutionBad } from './pidModes'
import {
  useDv09Cm, log, patchModule, setCmsPatch, nameInUse, type Dv09Cm
} from './dv09Cm'
import { usePictures } from './pictureStore'
import { useFlowColors } from './flowColorStore'
import type { AlarmLimit, AlarmPriority, AnyModule, MotorModule, PidModule } from './types'

// Course 7009 Module 9 — DeltaV Cascade Control (PDF pp. 332–404):
// - Workshop 1: Creating MTR-203 (top-down Unassigned I/O XI-3 & ZX-3 -> C03/CH03 & C04/CH03 or CHM1-11 & CHM1-12)
// - Workshop 2: Creating FIC-20X (CASCADE_MASTER -> CASCADE_SLAVE1 renamed FIC-20X + FLOWSIM Embedded Composite: CALC1 + FILTER)
// - Workshop 3: Creating Tank201 (frsModules_HighPerf: HP_MA1_VLV_, HP_MD1_PMP_, Previous=Tank101, Next=Ovw_ref)
// - Workshop 4: Creating LEV2-SIM (INTEGRATOR block + Select All filters + External References TANK_INLET, TANK_OUTLET + 201_LEV + OP_CMD_INT)
// - Workshop 5: Creating LIC-20X (rename CASCADE_MAS_1 -> LIC-20X, Gain=8, Reset=30, Direct Acting, OUT_SCALE 0-100 GPM, HI=950, LO=100, 201_LEV)
// - Workshop 6: Add LIC-20X to Tank201 Display (HP_MA3_CV_ML_, equipment/pipes, CAS/AUTO verification, IMAN tracking, HI/LO alarms)
// - Workshop 7: Continuous Historian (LIC-20X History Collection PV/SP/OUT, PROPLUS Continuous Historian Enabled + PLANT_AREA_B + Download, PHV Chart + Show Statistics)
// - Optional Workshops 1–5: Embedded Trend, Change Color Theme (Duplicate Color Table), Modify FIC-20X Scaling, Modify Navigation, Reset Integrator
// Zero window.alert popups — all helpers return string | null so UI dialogs display W10MessageBox / ErrorBox.

export interface FlowSimConfig {
  added: boolean
  blockName: string
  calcAdded: boolean
  calcInCount: number
  calcOutCount: number
  calcExpr: string
  filterAdded: boolean
  filterTimeConst: number
  inParamName: string
  outParamName: string
  innerWired: boolean
  outerWired: boolean
}

export interface CascadeMasterConfig {
  slaveTag: string
  outScale: { low: number; high: number; unit: string }
  extInParam?: { name: string; type: 'External Reference' | 'Floating Point'; path: string; wiredToIn: boolean }
}

export interface LevSimParam {
  name: string
  type: 'External Reference' | 'Floating Point'
  path: string
}

export interface LevSimConfig {
  hasIntegrator: boolean
  enableIn2: boolean
  integType: string
  revFlow2: boolean
  timeUnit1: 'Seconds' | 'Minutes' | 'Hours'
  timeUnit2: 'Seconds' | 'Minutes' | 'Hours'
  inParams: LevSimParam[]
  outParam?: { name: string; type: 'Floating Point' }
  wires: { from: string; to: string }[]
}

export interface HistoryCollectionEntry {
  path: string
  enabled: boolean
  periodSec: number
  representation: 'Automatic' | 'Step' | 'Line'
}

export interface PhvPenConfig {
  path: string
  color: string
  showStats: boolean
  showMin: boolean
  showMax: boolean
  showAvg: boolean
}

export interface PhvChartConfig {
  id: string
  title: string
  subtitle: string
  pens: PhvPenConfig[]
}

export interface HistSample {
  t: number
  values: Record<string, number>
}

export const THEME_PRESETS_7009: Record<string, { label: string; background: string; border: string; pvColor: string; spColor: string; outColor: string }> = {
  Silver: { label: 'Silver Theme (Default)', background: '#d6d9df', border: '#8c96a6', pvColor: '#1f4e8c', spColor: '#ffffff', outColor: '#4a777a' },
  LightBlue: { label: 'Light Blue Theme', background: '#cfdbe8', border: '#6e8cae', pvColor: '#163e73', spColor: '#ffffff', outColor: '#2d6f8e' },
  DarkBlue: { label: 'Dark Blue Theme', background: '#27384c', border: '#5c7899', pvColor: '#7ec8ff', spColor: '#ffffff', outColor: '#66d9b8' },
  Tan: { label: 'Tan Theme', background: '#dfd6c7', border: '#9c8d76', pvColor: '#4e3b24', spColor: '#ffffff', outColor: '#5c7352' },
  DarkGray: { label: 'Dark Gray Theme', background: '#3a3f45', border: '#757d87', pvColor: '#8ad4ff', spColor: '#ffffff', outColor: '#7fd1ae' }
}

export interface Course7009M9State {
  /** Tracks which unassigned DST was entered for DI vs DO before hardware channel assignment. */
  unassignedKinds: Record<string, 'DI' | 'DO'>
  cascadeMasters: Record<string, CascadeMasterConfig>
  deployedCascadeMasters: Record<string, CascadeMasterConfig>
  flowSims: Record<string, FlowSimConfig>
  deployedFlowSims: Record<string, FlowSimConfig>
  levSims: Record<string, LevSimConfig>
  deployedLevSims: Record<string, LevSimConfig>
  levSimRuntime: Record<string, { level: number; opCmdInt: number; resetCount: number; lastResetSeq?: number }>
  historyCollections: Record<string, HistoryCollectionEntry[]>
  historianEnabled: boolean
  historianAreas: string[]
  historianDownloaded: boolean
  historianSamples: HistSample[]
  phvCharts: PhvChartConfig[]
  activePhvChartId: string | null
  userColorTables: Record<string, { sourceTable: string; theme: string }>
}

const initialM9State = (): Course7009M9State => ({
  unassignedKinds: {},
  cascadeMasters: {},
  deployedCascadeMasters: {},
  flowSims: {},
  deployedFlowSims: {},
  levSims: {},
  deployedLevSims: {},
  levSimRuntime: {},
  historyCollections: {},
  historianEnabled: false,
  historianAreas: [],
  historianDownloaded: false,
  historianSamples: [],
  phvCharts: [],
  activePhvChartId: null,
  userColorTables: {}
})

export const useCourse7009M9 = create<Course7009M9State>(() => initialM9State())

libraryHooks.reset.push(() => useCourse7009M9.setState(initialM9State()))

const templateAlarms = (low: number, high: number, enabled: { HI: boolean; LO: boolean }): AlarmLimit[] => [
  { type: 'HI', label: 'HI', priority: 'WARNING' as AlarmPriority, limit: high, enabled: enabled.HI },
  { type: 'LO', label: 'LO', priority: 'WARNING' as AlarmPriority, limit: low, enabled: enabled.LO },
  { type: 'HI_HI', label: 'HI_HI', priority: 'CRITICAL' as AlarmPriority, limit: high, enabled: false },
  { type: 'LO_LO', label: 'LO_LO', priority: 'CRITICAL' as AlarmPriority, limit: low, enabled: false }
]

const defaultPidHistoryEntries = (): HistoryCollectionEntry[] => [
  { path: 'PID1/PV.CV', enabled: true, periodSec: 2, representation: 'Automatic' },
  { path: 'PID1/SP.CV', enabled: true, periodSec: 2, representation: 'Step' }
]

// ---- 1. Top-Down Unassigned I/O for MTR-203 (pp. 336–341) ---------------------------------------------------------

export function setTopDownDeviceIo7009(tag: string, port: 'IO_IN_1' | 'IO_OUT_1', rawDst: string): string | null {
  const s = useStore.getState()
  const cm = useDv09Cm.getState().cms[tag]
  const m = s.modules[tag]
  if (!cm || (m?.type !== 'MOTOR' && m?.type !== 'VALVE')) return `${tag} has no Device Control block.`
  const dst = rawDst.split('/')[0].trim().toUpperCase()
  if (!dst) return 'Enter or Browse for a Device Signal Tag (DST).'
  if (!isValidDeltaVTag(dst)) return `${dst} is not a valid DeltaV Device Tag.`
  if (!requireUnlockedKey('CAN_CONFIGURE', `Configure ${tag} ${port}`)) return 'Requires the Can Configure key.'

  const wantKind: 'DI' | 'DO' = port === 'IO_IN_1' ? 'DI' : 'DO'
  const found = findDst(s.hardware, dst)
  if (found && found.card.type !== wantKind) {
    return `${dst} is on a ${found.card.type} channel; ${port} requires a ${wantKind} channel.`
  }

  const key = port === 'IO_IN_1' ? 'input' : 'output'
  const cur = s.hardware.deviceBindings?.[tag] ?? {}
  useStore.setState(st => ({
    hardware: {
      ...st.hardware,
      deviceBindings: {
        ...(st.hardware.deviceBindings ?? {}),
        [tag]: { ...cur, [key]: dst }
      }
    },
    rev: st.rev + 1
  }))
  if (!found) {
    useCourse7009M9.setState(st => ({
      unassignedKinds: { ...st.unassignedKinds, [dst]: wantKind }
    }))
    log(tag, `DC1/${port} = ${dst} (Unassigned I/O Reference)`)
  } else {
    log(tag, `DC1/${port} = ${dst}`)
  }
  return null
}

export function assignUnassignedDstToChannel7009(
  rawDst: string,
  target: { kind: 'traditional'; cardId: string; channel: number } | { kind: 'charm'; ciocTag: string; slot: number }
): string | null {
  const dst = rawDst.trim().toUpperCase()
  if (!dst || !isValidDeltaVTag(dst)) return 'Invalid unassigned Device Tag.'
  const s = useStore.getState()
  const wantKind = useCourse7009M9.getState().unassignedKinds[dst]

  if (target.kind === 'traditional') {
    const card = s.hardware.traditionalCards?.[target.cardId]
    const ch = card?.channels.find(c => c.channel === target.channel)
    if (!card || !ch) return `Channel ${target.cardId}/CH0${target.channel} was not found.`
    if (wantKind && card.type !== wantKind) {
      return `${dst} is a ${wantKind} reference and cannot be assigned to ${card.type} card ${card.id}.`
    }
    const prevDst = ch.dst
    const err = configureChannel7009(target.cardId, target.channel, {
      dst,
      enabled: ch.enabled,
      description: ch.description ?? ''
    })
    if (err) return err
    log(card.id, `Unassigned I/O Reference ${dst} assigned to ${card.id}/CH0${target.channel} (replaced ${prevDst || 'none'})`)
    return null
  }

  const cioc = s.hardware.ciocs?.[target.ciocTag]
  const ch = cioc?.charms.find(c => c.slot === target.slot)
  if (!cioc || !ch) return `CHARM ${target.ciocTag}/${charmSlotName(target.slot)} was not found.`
  const hwType = ch.hardwareType ?? cioc.installedCharms.find(c => c.slot === target.slot)?.hardwareType ?? ''
  const isDiHw = /^DI /i.test(hwType)
  const isDoHw = /^DO /i.test(hwType)
  if (wantKind === 'DI' && !isDiHw) return `${dst} is a DI reference; choose a DI CHARM (such as CHM1-11).`
  if (wantKind === 'DO' && !isDoHw) return `${dst} is a DO reference; choose a DO CHARM (such as CHM1-12).`
  const nextFunc =
    ch.functionality === 'Not Used'
      ? (isDiHw ? 'Discrete Input' : isDoHw ? 'Discrete Output' : ch.functionality)
      : ch.functionality
  const prevDst = ch.dst
  const err = configureCharmSlot(target.ciocTag, target.slot, {
    functionality: nextFunc,
    dst,
    enabled: ch.enabled
  })
  if (err) return err
  log(target.ciocTag, `Unassigned I/O Reference ${dst} assigned to ${target.ciocTag}/${charmSlotName(target.slot)} (replaced ${prevDst || 'none'})`)
  return null
}

// ---- 2. CASCADE_MASTER Template, FIC-20X (FLOWSIM) & LIC-20X (pp. 342–355, 377–380) ------------------------------

export const CASCADE_MASTER_TEMPLATE = 'CASCADE_MASTER'
export const CASCADE_SLAVE_TEMPLATE = 'CASCADE_SLAVE'

function uniqueNameFrom(prefix: string): string {
  for (let n = 1; ; n++) {
    const candidate = `${prefix}${n}`
    if (!nameInUse(candidate)) return candidate
  }
}

export function createCascadeMaster7009(area: string): { tag: string; slaveTag: string } | { error: string } {
  const s = useStore.getState()
  if (!s.areas.includes(area)) return { error: `Area ${area} does not exist.` }
  if (!requireUnlockedKey('CAN_CONFIGURE', 'Create CASCADE_MASTER')) return { error: 'Requires the Can Configure key.' }

  const masterTag = uniqueNameFrom('CASCADE_MAS_')
  const slaveTag = uniqueNameFrom('CASCADE_SLAVE')

  if (!s.createModule({ tag: masterTag, type: 'PID', description: 'Master PID control loop', area, unit: '%', pvMin: 0, pvMax: 100 })) {
    return { error: `Could not create ${masterTag}.` }
  }
  if (!s.createModule({ tag: slaveTag, type: 'PID', description: 'Slave PID control loop', area, unit: '%', pvMin: 0, pvMax: 100 })) {
    return { error: `Could not create ${slaveTag}.` }
  }

  patchModule(masterTag, {
    templateId: CASCADE_MASTER_TEMPLATE,
    downloaded: false,
    gain: 1,
    reset: 10,
    rate: 0,
    direct: true,
    outputAction: 'DECREASE_TO_OPEN',
    sp: 0,
    out: 0,
    mode: 'MAN',
    actualMode: 'MAN',
    normalMode: 'AUTO',
    alarms: templateAlarms(0, 100, { HI: false, LO: false })
  })
  patchModule(slaveTag, {
    templateId: CASCADE_SLAVE_TEMPLATE,
    downloaded: false,
    gain: 1,
    reset: 10,
    rate: 0,
    direct: true,
    outputAction: 'DECREASE_TO_OPEN',
    sp: 0,
    out: 0,
    mode: 'MAN',
    actualMode: 'MAN',
    normalMode: 'CAS',
    casSource: masterTag,
    casHealthy: true,
    alarms: templateAlarms(0, 100, { HI: false, LO: false })
  })

  const filters = ['Common Configuration']
  const masterCm: Dv09Cm = {
    tag: masterTag,
    description: 'Master PID control loop',
    area,
    template: CASCADE_MASTER_TEMPLATE,
    blocks: [{ name: 'PID1', type: 'PID' }],
    filters,
    loop: { GAIN: 1, RESET: 10, RATE: 0 }
  }
  const slaveCm: Dv09Cm = {
    tag: slaveTag,
    description: 'Slave PID control loop',
    area,
    template: CASCADE_SLAVE_TEMPLATE,
    blocks: [{ name: 'PID1', type: 'PID' }],
    filters,
    loop: { GAIN: 1, RESET: 10, RATE: 0 }
  }
  useDv09Cm.setState(st => ({ cms: { ...st.cms, [masterTag]: masterCm, [slaveTag]: slaveCm } }))

  useCourse7009M9.setState(st => ({
    cascadeMasters: {
      ...st.cascadeMasters,
      [masterTag]: { slaveTag, outScale: { low: 0, high: 100, unit: '%' } }
    },
    historyCollections: {
      ...st.historyCollections,
      [masterTag]: defaultPidHistoryEntries(),
      [slaveTag]: defaultPidHistoryEntries()
    }
  }))

  log(masterTag, `Module ${masterTag} (with slave Module Block ${slaveTag}) created from template ${CASCADE_MASTER_TEMPLATE}`)
  return { tag: masterTag, slaveTag }
}

export function isCascadeNoDstPid7009(tag: string): boolean {
  const cm = useDv09Cm.getState().cms[tag]
  return cm?.template === CASCADE_MASTER_TEMPLATE || cm?.template === CASCADE_SLAVE_TEMPLATE
}

export function onModuleRenamed7009(oldTag: string, newTag: string): void {
  useCourse7009M9.setState(st => {
    const cascadeMasters = { ...st.cascadeMasters }
    const deployedCascadeMasters = { ...st.deployedCascadeMasters }
    const flowSims = { ...st.flowSims }
    const deployedFlowSims = { ...st.deployedFlowSims }
    const levSims = { ...st.levSims }
    const deployedLevSims = { ...st.deployedLevSims }
    const levSimRuntime = { ...st.levSimRuntime }
    const historyCollections = { ...st.historyCollections }

    if (cascadeMasters[oldTag]) {
      cascadeMasters[newTag] = cascadeMasters[oldTag]
      delete cascadeMasters[oldTag]
      const slaveTag = cascadeMasters[newTag].slaveTag
      if (useStore.getState().modules[slaveTag]?.type === 'PID') {
        patchModule(slaveTag, { casSource: newTag })
      }
    }
    if (deployedCascadeMasters[oldTag]) {
      deployedCascadeMasters[newTag] = deployedCascadeMasters[oldTag]
      delete deployedCascadeMasters[oldTag]
    }
    for (const [mTag, cfg] of Object.entries(cascadeMasters)) {
      if (cfg.slaveTag === oldTag) cascadeMasters[mTag] = { ...cfg, slaveTag: newTag }
    }
    for (const [mTag, cfg] of Object.entries(deployedCascadeMasters)) {
      if (cfg.slaveTag === oldTag) deployedCascadeMasters[mTag] = { ...cfg, slaveTag: newTag }
    }
    if (flowSims[oldTag]) { flowSims[newTag] = flowSims[oldTag]; delete flowSims[oldTag] }
    if (deployedFlowSims[oldTag]) { deployedFlowSims[newTag] = deployedFlowSims[oldTag]; delete deployedFlowSims[oldTag] }
    if (levSims[oldTag]) { levSims[newTag] = levSims[oldTag]; delete levSims[oldTag] }
    if (deployedLevSims[oldTag]) { deployedLevSims[newTag] = deployedLevSims[oldTag]; delete deployedLevSims[oldTag] }
    if (levSimRuntime[oldTag]) { levSimRuntime[newTag] = levSimRuntime[oldTag]; delete levSimRuntime[oldTag] }
    if (historyCollections[oldTag]) { historyCollections[newTag] = historyCollections[oldTag]; delete historyCollections[oldTag] }

    return {
      cascadeMasters,
      deployedCascadeMasters,
      flowSims,
      deployedFlowSims,
      levSims,
      deployedLevSims,
      levSimRuntime,
      historyCollections
    }
  })
}

export function m9SnapshotOf(tag: string): unknown {
  const st = useCourse7009M9.getState()
  return {
    master: st.cascadeMasters[tag] ?? null,
    flowSim: st.flowSims[tag] ?? null,
    levSim: st.levSims[tag] ?? null
  }
}

export function m9DownloadErrorOf(tag: string): string | null {
  const st = useCourse7009M9.getState()
  const cm = useDv09Cm.getState().cms[tag]
  if (!cm) return null
  if (cm.template === CASCADE_SLAVE_TEMPLATE) {
    const fs = st.flowSims[tag]
    if (!fs?.added) return `${tag}: Add the FLOWSIM Embedded Composite block before downloading.`
    if (!fs.calcAdded || !fs.filterAdded) return `${tag}/FLOWSIM: Add both CALC1 and FILTER blocks inside FLOWSIM.`
    if (!fs.innerWired) return `${tag}/FLOWSIM: Connect VO -> CALC1 -> FILTER -> PV inside FLOWSIM.`
    if (!fs.outerWired) return `${tag}: Connect PID1.OUT -> FLOWSIM.VO and FLOWSIM.PV -> PID1.IN.`
    return null
  }
  if (cm.template === CASCADE_MASTER_TEMPLATE) {
    const mc = st.cascadeMasters[tag]
    if (!mc?.extInParam?.path || !mc.extInParam.wiredToIn) {
      return `${tag}: Add External Reference input parameter (e.g. 201_LEV -> LEV2-SIM/201_LEV) and wire it to PID1.IN.`
    }
    return null
  }
  if (st.levSims[tag]) {
    const ls = st.levSims[tag]
    if (!ls.hasIntegrator) return `${tag}: Add an INTEGRATOR block from the Math palette.`
    if (!ls.outParam) return `${tag}: Add Output Parameter 201_LEV before downloading.`
    const hasIn1 = ls.wires.some(w => w.to === 'INTEGRATOR.IN_1')
    const hasIn2 = ls.wires.some(w => w.to === 'INTEGRATOR.IN_2')
    const hasOut = ls.wires.some(w => w.from === 'INTEGRATOR.OUT')
    if (!hasIn1 || !hasIn2 || !hasOut) return `${tag}: Wire TANK_INLET -> IN_1, TANK_OUTLET -> IN_2, and OUT -> 201_LEV.`
    return null
  }
  return null
}

export function onModuleDeployed7009(tag: string): void {
  const st = useCourse7009M9.getState()
  if (st.flowSims[tag]) {
    EXTERNAL_PV_TAGS.add(tag)
    useCourse7009M9.setState(s => ({
      deployedFlowSims: { ...s.deployedFlowSims, [tag]: structuredClone(s.flowSims[tag]) }
    }))
  }
  if (st.cascadeMasters[tag]) {
    EXTERNAL_PV_TAGS.add(tag)
    const cfg = structuredClone(st.cascadeMasters[tag])
    useCourse7009M9.setState(s => ({
      deployedCascadeMasters: { ...s.deployedCascadeMasters, [tag]: cfg }
    }))
    if (useStore.getState().modules[cfg.slaveTag]?.type === 'PID') {
      patchModule(cfg.slaveTag, { casSource: tag, casHealthy: true })
    }
  }
  // If slave is re-downloaded after master (Step 7 of Creating LIC-20X), ensure casSource points to master
  const masterEntry = Object.entries(st.cascadeMasters).find(([, c]) => c.slaveTag === tag)
  if (masterEntry) {
    patchModule(tag, { casSource: masterEntry[0], casHealthy: true })
  }
  if (st.levSims[tag]) {
    useCourse7009M9.setState(s => ({
      deployedLevSims: { ...s.deployedLevSims, [tag]: structuredClone(s.levSims[tag]) },
      levSimRuntime: {
        ...s.levSimRuntime,
        [tag]: s.levSimRuntime[tag] ?? { level: 0, opCmdInt: 0, resetCount: 0 }
      }
    }))
    patchModule(tag, { downloaded: true })
  }
}

// ---- FLOWSIM Authoring Helpers (Workshop 2, pp. 349–355) ----------------------------------------------------------

const defaultFlowSim = (blockName = 'FLOWSIM'): FlowSimConfig => ({
  added: true,
  blockName,
  calcAdded: false,
  calcInCount: 2,
  calcOutCount: 2,
  calcExpr: '',
  filterAdded: false,
  filterTimeConst: 1,
  inParamName: 'PARAM1',
  outParamName: 'PARAM2',
  innerWired: false,
  outerWired: false
})

export function addFlowSimComposite7009(tag: string, rawName: string, blockType: string): string | null {
  const cm = useDv09Cm.getState().cms[tag]
  if (!cm || cm.template !== CASCADE_SLAVE_TEMPLATE) return `${tag} is not a CASCADE_SLAVE PID module.`
  if (blockType !== 'Embedded Composite') return `Select Embedded Composite for ${rawName || 'FLOWSIM'} in this workshop.`
  const bName = rawName.trim().toUpperCase()
  if (!bName || !isValidDeltaVTag(bName)) return 'Enter a valid Custom Block name (for example FLOWSIM).'
  if (!requireUnlockedKey('CAN_CONFIGURE', `Add Embedded Composite ${bName} to ${tag}`)) return 'Requires the Can Configure key.'
  useCourse7009M9.setState(s => ({
    flowSims: { ...s.flowSims, [tag]: { ...(s.flowSims[tag] ?? defaultFlowSim(bName)), added: true, blockName: bName } }
  }))
  useStore.setState(s => ({ rev: s.rev + 1 }))
  log(tag, `Embedded Composite block ${bName} added`)
  return null
}

export function addFlowSimCalc7009(tag: string): string | null {
  const fs = useCourse7009M9.getState().flowSims[tag]
  if (!fs?.added) return 'Add Embedded Composite FLOWSIM first.'
  if (!requireUnlockedKey('CAN_CONFIGURE', `Configure ${tag}/FLOWSIM`)) return 'Requires the Can Configure key.'
  useCourse7009M9.setState(s => ({
    flowSims: { ...s.flowSims, [tag]: { ...s.flowSims[tag], calcAdded: true } }
  }))
  useStore.setState(s => ({ rev: s.rev + 1 }))
  log(tag, `${fs.blockName}/CALC1 block added`)
  return null
}

export function setFlowSimCalcExtensible7009(tag: string, inCount: number, outCount: number): string | null {
  const fs = useCourse7009M9.getState().flowSims[tag]
  if (!fs?.calcAdded) return 'Add CALC1 inside FLOWSIM first.'
  if (!Number.isInteger(inCount) || inCount < 1 || inCount > 8 || !Number.isInteger(outCount) || outCount < 1 || outCount > 8) {
    return 'Number of IN and OUT parameters must be integers from 1 to 8.'
  }
  if (!requireUnlockedKey('CAN_CONFIGURE', `Configure ${tag}/FLOWSIM/CALC1`)) return 'Requires the Can Configure key.'
  useCourse7009M9.setState(s => ({
    flowSims: { ...s.flowSims, [tag]: { ...s.flowSims[tag], calcInCount: inCount, calcOutCount: outCount } }
  }))
  useStore.setState(s => ({ rev: s.rev + 1 }))
  log(tag, `${fs.blockName}/CALC1 Extensible Parameters: IN = ${inCount}, OUT = ${outCount}`)
  return null
}

export function setFlowSimCalcExpression7009(tag: string, expr: string): string | null {
  const fs = useCourse7009M9.getState().flowSims[tag]
  if (!fs?.calcAdded) return 'Add CALC1 inside FLOWSIM first.'
  const cleaned = expr.trim()
  if (!cleaned) return 'Enter the CALC1 expression.'
  const norm = cleaned.replace(/[\u2018\u2019]/g, "'")
  if (!/IF\b/i.test(norm) || !/MTR-203\/DC1\/PV_D/i.test(norm) || !/OUT1\.CV/i.test(norm) || !/IN1\.CV/i.test(norm) || !/ENDIF/i.test(norm)) {
    return "Expression must test '//MTR-203/DC1/PV_D.CV' = 'mtr2-pv:RUNNING' (or 1), assign 'OUT1.CV' := 'IN1.CV' when running and 0 otherwise, and end with ENDIF;"
  }
  if (!requireUnlockedKey('CAN_CONFIGURE', `Configure ${tag}/FLOWSIM/CALC1 expression`)) return 'Requires the Can Configure key.'
  useCourse7009M9.setState(s => ({
    flowSims: { ...s.flowSims, [tag]: { ...s.flowSims[tag], calcExpr: norm } }
  }))
  useStore.setState(s => ({ rev: s.rev + 1 }))
  log(tag, `${fs.blockName}/CALC1 expression configured`)
  return null
}

export function addFlowSimFilter7009(tag: string): string | null {
  const fs = useCourse7009M9.getState().flowSims[tag]
  if (!fs?.added) return 'Add Embedded Composite FLOWSIM first.'
  if (!requireUnlockedKey('CAN_CONFIGURE', `Add FILTER to ${tag}/FLOWSIM`)) return 'Requires the Can Configure key.'
  useCourse7009M9.setState(s => ({
    flowSims: { ...s.flowSims, [tag]: { ...s.flowSims[tag], filterAdded: true } }
  }))
  useStore.setState(s => ({ rev: s.rev + 1 }))
  log(tag, `${fs.blockName}/FILTER block added`)
  return null
}

export function setFlowSimFilterTimeConst7009(tag: string, seconds: number): string | null {
  const fs = useCourse7009M9.getState().flowSims[tag]
  if (!fs?.filterAdded) return 'Add FILTER block inside FLOWSIM first.'
  if (!Number.isFinite(seconds) || seconds < 0 || seconds > 3600) return 'TIMECONST must be between 0 and 3600 seconds.'
  if (!requireUnlockedKey('CAN_CONFIGURE', `Configure ${tag}/FLOWSIM/FILTER`)) return 'Requires the Can Configure key.'
  useCourse7009M9.setState(s => ({
    flowSims: { ...s.flowSims, [tag]: { ...s.flowSims[tag], filterTimeConst: seconds } }
  }))
  useStore.setState(s => ({ rev: s.rev + 1 }))
  log(tag, `${fs.blockName}/FILTER TIMECONST = ${seconds} s`)
  return null
}

export function renameFlowSimParam7009(tag: string, kind: 'in' | 'out', rawName: string): string | null {
  const fs = useCourse7009M9.getState().flowSims[tag]
  if (!fs?.added) return 'Add Embedded Composite FLOWSIM first.'
  const pName = rawName.trim().toUpperCase()
  if (!pName || !/^[A-Z0-9_]{1,16}$/.test(pName)) return 'Parameter name must be 1–16 letters, digits, or underscores.'
  if (!requireUnlockedKey('CAN_CONFIGURE', `Rename FLOWSIM parameter ${pName}`)) return 'Requires the Can Configure key.'
  useCourse7009M9.setState(s => ({
    flowSims: {
      ...s.flowSims,
      [tag]: {
        ...s.flowSims[tag],
        ...(kind === 'in' ? { inParamName: pName } : { outParamName: pName })
      }
    }
  }))
  useStore.setState(s => ({ rev: s.rev + 1 }))
  log(tag, `${fs.blockName} ${kind === 'in' ? 'Input' : 'Output'} Parameter renamed to ${pName}`)
  return null
}

export function wireFlowSimInner7009(tag: string): string | null {
  const fs = useCourse7009M9.getState().flowSims[tag]
  if (!fs?.calcAdded || !fs.filterAdded) return 'Add both CALC1 and FILTER blocks before wiring FLOWSIM.'
  if (!requireUnlockedKey('CAN_CONFIGURE', `Wire ${tag}/FLOWSIM`)) return 'Requires the Can Configure key.'
  useCourse7009M9.setState(s => ({
    flowSims: { ...s.flowSims, [tag]: { ...s.flowSims[tag], innerWired: true } }
  }))
  useStore.setState(s => ({ rev: s.rev + 1 }))
  log(tag, `${fs.blockName} wired: ${fs.inParamName} -> CALC1.IN1, CALC1.OUT1 -> FILTER.IN, FILTER.OUT -> ${fs.outParamName}`)
  return null
}

export function wireFlowSimOuter7009(tag: string): string | null {
  const fs = useCourse7009M9.getState().flowSims[tag]
  if (!fs?.added) return 'Add Embedded Composite FLOWSIM first.'
  if (!requireUnlockedKey('CAN_CONFIGURE', `Wire ${tag} PID1 <-> FLOWSIM`)) return 'Requires the Can Configure key.'
  useCourse7009M9.setState(s => ({
    flowSims: { ...s.flowSims, [tag]: { ...s.flowSims[tag], outerWired: true } }
  }))
  useStore.setState(s => ({ rev: s.rev + 1 }))
  log(tag, `Wired PID1.OUT -> ${fs.blockName}.${fs.inParamName} and ${fs.blockName}.${fs.outParamName} -> PID1.IN`)
  return null
}

// ---- 3. LEV2-SIM Integrator Module Authoring (Workshop 4, pp. 372–376) --------------------------------------------

const defaultLevSim = (): LevSimConfig => ({
  hasIntegrator: false,
  enableIn2: false,
  integType: 'Continuous',
  revFlow2: false,
  timeUnit1: 'Seconds',
  timeUnit2: 'Seconds',
  inParams: [],
  wires: []
})

export function addIntegratorBlock7009(tag: string): string | null {
  const cm = useDv09Cm.getState().cms[tag]
  if (!cm) return `${tag} was not found.`
  if (!requireUnlockedKey('CAN_CONFIGURE', `Add INTEGRATOR to ${tag}`)) return 'Requires the Can Configure key.'
  const s = useStore.getState()
  if (!s.modules[tag]) {
    if (!s.createModule({ tag, type: 'AI', description: cm.description || 'Tank 201 level simulation', area: cm.area, unit: 'gal', pvMin: 0, pvMax: 1000 })) {
      return `Could not initialize simulation module ${tag}.`
    }
    patchModule(tag, { downloaded: false, pv: 0, pvBad: false, alarms: [], integratorBlock: 'INTEGRATOR', opCmdInt: 0, integratorResetSeq: 0 })
  } else {
    patchModule(tag, { integratorBlock: 'INTEGRATOR', opCmdInt: 0 })
  }
  setCmsPatch(tag, { blocks: [{ name: 'INTEGRATOR', type: 'AI' }] })
  useCourse7009M9.setState(st => ({
    levSims: { ...st.levSims, [tag]: { ...(st.levSims[tag] ?? defaultLevSim()), hasIntegrator: true } },
    levSimRuntime: { ...st.levSimRuntime, [tag]: st.levSimRuntime[tag] ?? { level: 0, opCmdInt: 0, resetCount: 0 } }
  }))
  useStore.setState(st => ({ rev: st.rev + 1 }))
  log(tag, 'Integrator block INTEGRATOR added from Math palette')
  return null
}

export function configureIntegrator7009(
  tag: string,
  patch: Partial<Pick<LevSimConfig, 'enableIn2' | 'integType' | 'revFlow2' | 'timeUnit1' | 'timeUnit2'>>
): string | null {
  const ls = useCourse7009M9.getState().levSims[tag]
  if (!ls?.hasIntegrator) return `${tag} has no INTEGRATOR block.`
  if (!requireUnlockedKey('CAN_CONFIGURE', `Configure ${tag}/INTEGRATOR`)) return 'Requires the Can Configure key.'
  useCourse7009M9.setState(st => ({
    levSims: { ...st.levSims, [tag]: { ...st.levSims[tag], ...patch } }
  }))
  useStore.setState(st => ({ rev: st.rev + 1 }))
  log(tag, `INTEGRATOR parameters updated: ${JSON.stringify(patch)}`)
  return null
}

export function addLevSimInputParam7009(
  tag: string,
  rawName: string,
  paramType: 'External Reference' | 'Floating Point',
  rawPath: string
): string | null {
  const ls = useCourse7009M9.getState().levSims[tag]
  if (!ls?.hasIntegrator) return `Add an INTEGRATOR block to ${tag} first.`
  const name = rawName.trim().toUpperCase()
  if (!name || !/^[A-Z0-9_]{1,16}$/.test(name)) return 'Parameter name must be 1–16 letters, digits, or underscores.'
  const path = rawPath.trim().replace(/^DVSYS\./i, '').replace(/^\/\//, '').replace(/\.CV$/i, '').toUpperCase()
  if (paramType === 'External Reference' && !path) return 'Enter or Browse for the External Reference parameter path.'
  if (!requireUnlockedKey('CAN_CONFIGURE', `Add parameter ${name} to ${tag}`)) return 'Requires the Can Configure key.'
  const nextParams = ls.inParams.some(p => p.name === name)
    ? ls.inParams.map(p => (p.name === name ? { name, type: paramType, path } : p))
    : [...ls.inParams, { name, type: paramType, path }]
  useCourse7009M9.setState(st => ({
    levSims: { ...st.levSims, [tag]: { ...st.levSims[tag], inParams: nextParams } }
  }))
  useStore.setState(st => ({ rev: st.rev + 1 }))
  log(tag, `Input parameter ${name} (${paramType}${path ? `: ${path}` : ''}) configured`)
  return null
}

export function addLevSimOutputParam7009(tag: string, rawName: string): string | null {
  const ls = useCourse7009M9.getState().levSims[tag]
  if (!ls?.hasIntegrator) return `Add an INTEGRATOR block to ${tag} first.`
  const name = rawName.trim().toUpperCase()
  // Note: 201_LEV starts with digits '201_', which DeltaV allows on module parameters!
  if (!name || !/^[A-Z0-9_]{1,16}$/.test(name)) return 'Output parameter name must be 1–16 letters, digits, or underscores.'
  if (!requireUnlockedKey('CAN_CONFIGURE', `Add output parameter ${name} to ${tag}`)) return 'Requires the Can Configure key.'
  useCourse7009M9.setState(st => ({
    levSims: { ...st.levSims, [tag]: { ...st.levSims[tag], outParam: { name, type: 'Floating Point' } } }
  }))
  patchModule(tag, { simOutParam: name })
  useStore.setState(st => ({ rev: st.rev + 1 }))
  log(tag, `Output parameter ${name} (Floating Point) added`)
  return null
}

export function wireLevSim7009(tag: string, from: string, to: string): string | null {
  const ls = useCourse7009M9.getState().levSims[tag]
  if (!ls?.hasIntegrator) return `Add an INTEGRATOR block to ${tag} first.`
  if (!requireUnlockedKey('CAN_CONFIGURE', `Wire ${tag} ${from} -> ${to}`)) return 'Requires the Can Configure key.'
  const exists = ls.wires.some(w => w.from === from && w.to === to)
  const nextWires = exists ? ls.wires : [...ls.wires.filter(w => w.to !== to), { from, to }]
  useCourse7009M9.setState(st => ({
    levSims: { ...st.levSims, [tag]: { ...st.levSims[tag], wires: nextWires } }
  }))
  useStore.setState(st => ({ rev: st.rev + 1 }))
  log(tag, `Connected ${from} -> ${to}`)
  return null
}

export function resetIntegratorOnline7009(tag: string, cmdValue = 1): string | null {
  const dep = useCourse7009M9.getState().deployedLevSims[tag]
  if (!dep) return `Download ${tag} before writing OP_CMD_INT online.`
  if (cmdValue === 1) {
    useCourse7009M9.setState(st => ({
      levSimRuntime: {
        ...st.levSimRuntime,
        [tag]: {
          level: 0,
          opCmdInt: 0,
          resetCount: (st.levSimRuntime[tag]?.resetCount ?? 0) + 1
        }
      }
    }))
    patchModule(tag, { pv: 0 })
    log(tag, `${tag}/INTEGRATOR/OP_CMD_INT set to 1: integrator reset to 0.0 gal`, 'OPERATOR')
  }
  return null
}

// ---- 4. LIC-20X Master Cascade Helpers (Workshop 5, pp. 377–380) --------------------------------------------------

export function setPidSpLimits7009(tag: string, limits: { high?: number; low?: number }): string | null {
  const m = useStore.getState().modules[tag]
  const cm = useDv09Cm.getState().cms[tag]
  if (!cm || m?.type !== 'PID') return `${tag} is not a PID module.`
  const nextLow = limits.low ?? m.spLow ?? m.pvMin
  const nextHigh = limits.high ?? m.spHigh ?? m.pvMax
  if (!Number.isFinite(nextLow) || !Number.isFinite(nextHigh) || nextHigh <= nextLow) {
    return 'SP_HI_LIM must be greater than SP_LO_LIM.'
  }
  if (!requireUnlockedKey('CAN_CONFIGURE', `Configure ${tag} SP limits`)) return 'Requires the Can Configure key.'
  patchModule(tag, { spLow: nextLow, spHigh: nextHigh, sp: Math.max(nextLow, Math.min(nextHigh, m.sp)) })
  log(tag, `PID1 SP limits: SP_LO_LIM = ${nextLow}, SP_HI_LIM = ${nextHigh}`)
  return null
}

export function setCascadeMasterOutScale7009(tag: string, scale: { low: number; high: number; unit: string }): string | null {
  const mc = useCourse7009M9.getState().cascadeMasters[tag]
  if (!mc) return `${tag} is not a CASCADE_MASTER module.`
  if (!Number.isFinite(scale.low) || !Number.isFinite(scale.high) || scale.high <= scale.low) {
    return 'OUT_SCALE requires finite 0% < 100% limits.'
  }
  if (!requireUnlockedKey('CAN_CONFIGURE', `Set ${tag} OUT_SCALE`)) return 'Requires the Can Configure key.'
  useCourse7009M9.setState(st => ({
    cascadeMasters: {
      ...st.cascadeMasters,
      [tag]: { ...st.cascadeMasters[tag], outScale: { low: scale.low, high: scale.high, unit: scale.unit.trim() || 'GPM' } }
    }
  }))
  useStore.setState(st => ({ rev: st.rev + 1 }))
  log(tag, `PID1/OUT_SCALE = ${scale.low} to ${scale.high} ${scale.unit.trim() || 'GPM'}`)
  return null
}

export function configureCascadeMasterExtInput7009(
  tag: string,
  rawName: string,
  rawPath: string,
  wiredToIn = true
): string | null {
  const mc = useCourse7009M9.getState().cascadeMasters[tag]
  if (!mc) return `${tag} is not a CASCADE_MASTER module.`
  const name = rawName.trim().toUpperCase()
  if (!name || !/^[A-Z0-9_]{1,16}$/.test(name)) return 'Parameter name must be 1–16 letters, digits, or underscores.'
  const path = rawPath.trim().replace(/^DVSYS\./i, '').replace(/^\/\//, '').replace(/\.CV$/i, '').toUpperCase()
  if (!path) return 'Enter or Browse for the External Reference path (for example LEV2-SIM/201_LEV).'
  if (!requireUnlockedKey('CAN_CONFIGURE', `Configure ${tag} input ${name}`)) return 'Requires the Can Configure key.'
  useCourse7009M9.setState(st => ({
    cascadeMasters: {
      ...st.cascadeMasters,
      [tag]: {
        ...st.cascadeMasters[tag],
        extInParam: { name, type: 'External Reference', path, wiredToIn }
      }
    }
  }))
  useStore.setState(st => ({ rev: st.rev + 1 }))
  log(tag, `External Reference ${name} (${path})${wiredToIn ? ' wired to PID1.IN' : ''}`)
  return null
}

export function browseExternalParameterPaths7009(): string[] {
  const s = useStore.getState()
  const m9 = useCourse7009M9.getState()
  const paths: string[] = []
  for (const m of Object.values(s.modules)) {
    if (m.type === 'PID') {
      paths.push(`${m.tag}/PID1/PV`, `${m.tag}/PID1/SP`, `${m.tag}/PID1/OUT`)
    } else if (m.type === 'AI' && !m9.levSims[m.tag]) {
      paths.push(`${m.tag}/AI1/PV`)
    } else if (m.type === 'AO') {
      paths.push(`${m.tag}/AO1/OUT`)
    }
  }
  for (const [lTag, ls] of Object.entries(m9.levSims)) {
    if (ls.outParam) paths.push(`${lTag}/${ls.outParam.name}`)
  }
  return [...new Set(paths)].sort((a, b) => a.localeCompare(b))
}

// ---- 5. High-Performance Dynamos, Embedded Trend & Color Themes (Workshops 3, 6 & Opt 1–2) ------------------------

export const HIGH_PERF_ITEMS = ['HP_MA1_VLV_', 'HP_MD1_PMP_', 'HP_MA3_CV_ML_'] as const
export type HighPerfItem = typeof HIGH_PERF_ITEMS[number]

export function addHighPerfDynamo7009(
  pic: string,
  item: HighPerfItem,
  rawModule: string,
  friendlyName: string,
  x: number,
  y: number
): string | null {
  const tag = rawModule.trim().replace(/^DVSYS\./i, '').toUpperCase()
  if (!tag || tag === 'MODULE') return 'Replace MODULE with the control module tag.'
  const m = useStore.getState().modules[tag]
  if (!m) return `Control module ${tag} does not exist in the database.`
  if (item === 'HP_MD1_PMP_' && m.type !== 'MOTOR') return `HP_MD1_PMP_ requires a motor module (such as MTR-203).`
  if ((item === 'HP_MA1_VLV_' || item === 'HP_MA3_CV_ML_') && m.type !== 'PID' && m.type !== 'AI') {
    return `${item} requires a PID or analog module.`
  }
  if (friendlyName.trim().length > 16) return 'Friendly Name is at most 16 characters.'
  if (!requireUnlockedKey('CAN_CONFIGURE', `Add ${item} to ${pic}`)) return 'Requires the Can Configure key.'

  const id = usePictures.getState().addElement(pic, {
    type: 'dynamo',
    dynamoSet: item,
    tag,
    content: friendlyName.trim() || undefined,
    x: Math.round(x),
    y: Math.round(y)
  })
  if (!id) return `${item} could not be added to ${pic}.`
  log(pic, `High Performance dynamo ${item} (frsModules_HighPerf) added for ${tag}${friendlyName.trim() ? ` (${friendlyName.trim()})` : ''}`)
  return null
}

export function addEmbeddedTrend7009(pic: string, x: number, y: number, pens?: string[], title = 'Tank-201'): string | null {
  if (!requireUnlockedKey('CAN_CONFIGURE', `Add Embedded Trend to ${pic}`)) return 'Requires the Can Configure key.'
  const defaultPens = pens?.length ? pens : ['LIC-20X/PID1/PV.CV', 'LIC-20X/PID1/SP.CV', 'LIC-20X/PID1/OUT.CV']
  const id = usePictures.getState().addElement(pic, {
    type: 'dynamo',
    dynamoSet: 'EMBEDDED_TREND',
    tag: defaultPens[0].split('/')[0] || 'LIC-20X',
    content: JSON.stringify({ title, subtitle: 'Primary Loop', pens: defaultPens }),
    x: Math.round(x),
    y: Math.round(y),
    width: 300,
    height: 170
  })
  if (!id) return 'Embedded Trend could not be added.'
  log(pic, `Embedded Trend added (${defaultPens.join(', ')})`)
  return null
}

export function configureEmbeddedTrend7009(pic: string, elementId: string, title: string, subtitle: string, pens: string[]): string | null {
  const cleaned = pens.map(p => p.trim().toUpperCase()).filter(Boolean)
  if (!cleaned.length) return 'Add at least one Parameter Reference to the Embedded Trend.'
  if (!requireUnlockedKey('CAN_CONFIGURE', `Configure Embedded Trend on ${pic}`)) return 'Requires the Can Configure key.'
  const ok = usePictures.getState().updateElement(pic, elementId, {
    tag: cleaned[0].split('/')[0] || 'LIC-20X',
    content: JSON.stringify({ title: title.trim() || 'Tank-201', subtitle: subtitle.trim(), pens: cleaned })
  })
  if (!ok) return 'Could not update Embedded Trend.'
  log(pic, `Embedded Trend configured: ${cleaned.join(', ')}`)
  return null
}

export function duplicateColorTables7009(theme: keyof typeof THEME_PRESETS_7009, tableNames: string[]): string | null {
  const preset = THEME_PRESETS_7009[theme]
  if (!preset) return `Unknown theme ${theme}.`
  if (!tableNames.length) return 'Select at least one Color Table to duplicate.'
  if (!requireUnlockedKey('CAN_CONFIGURE', 'Duplicate Color Table')) return 'Requires the Can Configure key.'
  useCourse7009M9.setState(st => {
    const next = { ...st.userColorTables }
    for (const t of tableNames) next[t] = { sourceTable: t, theme }
    return { userColorTables: next }
  })
  useStore.setState(st => ({ rev: st.rev + 1 }))
  log('OPERATE', `Duplicated Color Table(s) to Globals > User: ${tableNames.join(', ')} (${theme})`)
  return null
}

export function renameUserColorTable7009(oldName: string, newName: string): string | null {
  const trimmed = newName.trim()
  if (!trimmed) return 'Enter the new Color Table name.'
  if (!requireUnlockedKey('CAN_CONFIGURE', `Rename Color Table ${oldName}`)) return 'Requires the Can Configure key.'
  useCourse7009M9.setState(st => {
    const cur = st.userColorTables[oldName]
    if (!cur) return {}
    const next = { ...st.userColorTables }
    delete next[oldName]
    next[trimmed] = cur
    return { userColorTables: next }
  })
  useStore.setState(st => ({ rev: st.rev + 1 }))
  log('OPERATE', `Color Table ${oldName} renamed to ${trimmed}`)
  return null
}

// ---- 6. Continuous Historian & Process History View (Workshop 7, pp. 384–395) -------------------------------------

export function historyCollectionOf7009(tag: string): HistoryCollectionEntry[] {
  const cur = useCourse7009M9.getState().historyCollections[tag]
  if (cur) return cur
  const m = useStore.getState().modules[tag]
  return m?.type === 'PID' ? defaultPidHistoryEntries() : []
}

export function saveHistoryCollectionEntry7009(
  tag: string,
  entry: HistoryCollectionEntry
): string | null {
  const m = useStore.getState().modules[tag]
  if (!m) return `Module ${tag} was not found.`
  const path = entry.path.trim().toUpperCase().replace(/^DVSYS\./, '').replace(new RegExp(`^${tag}/`), '')
  if (!path) return 'Enter or Browse for a Parameter field path (for example PID1/OUT.CV).'
  const normalized = /\.[A-Z_]+$/.test(path) ? path : `${path}.CV`
  if (!requireUnlockedKey('CAN_CONFIGURE', `Modify History Collection on ${tag}`)) return 'Requires the Can Configure key.'

  const existing = historyCollectionOf7009(tag)
  const next = existing.some(e => e.path.toUpperCase() === normalized)
    ? existing.map(e => (e.path.toUpperCase() === normalized ? { ...entry, path: normalized } : e))
    : [...existing, { ...entry, path: normalized }]
  useCourse7009M9.setState(st => ({
    historyCollections: { ...st.historyCollections, [tag]: next }
  }))
  useStore.setState(st => ({ rev: st.rev + 1 }))
  log(tag, `History Collection: ${normalized} (${entry.enabled ? 'Enabled' : 'Disabled'}, ${entry.periodSec}s, ${entry.representation})`)
  return null
}

export function setContinuousHistorianEnabled7009(enabled: boolean): string | null {
  if (!requireUnlockedKey('CAN_CONFIGURE', 'Configure Continuous Historian')) return 'Requires the Can Configure key.'
  useCourse7009M9.setState({ historianEnabled: enabled, historianDownloaded: false })
  useStore.setState(st => ({ rev: st.rev + 1 }))
  log('PROPLUS', `Continuous Historian ${enabled ? 'Enabled' : 'Disabled'}`)
  return null
}

export function assignAreaToContinuousHistorian7009(area: string): string | null {
  const s = useStore.getState()
  if (!s.areas.includes(area)) return `Plant area ${area} does not exist.`
  if (!requireUnlockedKey('CAN_CONFIGURE', `Assign ${area} to Continuous Historian`)) return 'Requires the Can Configure key.'
  useCourse7009M9.setState(st => ({
    historianAreas: st.historianAreas.includes(area) ? st.historianAreas : [...st.historianAreas, area],
    historianDownloaded: false
  }))
  useStore.setState(st => ({ rev: st.rev + 1 }))
  log('PROPLUS', `Plant area ${area} assigned to Continuous Historian`)
  return null
}

export function downloadContinuousHistorian7009(): string | null {
  if (!requireUnlockedKey('CAN_DOWNLOAD', 'Download Continuous Historian')) return 'Requires the Can Download key.'
  const st = useCourse7009M9.getState()
  if (!st.historianEnabled) return 'Enable Continuous Historian in Continuous Historian Properties before downloading.'
  useCourse7009M9.setState({ historianDownloaded: true })
  // Seed initial sample immediately so PHV shows data right away
  recordHistorianSample7009(useStore.getState())
  useStore.setState(s => ({ rev: s.rev + 1 }))
  log('PROPLUS', `Continuous Historian downloaded (areas: ${st.historianAreas.join(', ') || 'none'})`)
  return null
}

export function browseHistorianPenPaths7009(): string[] {
  const s = useStore.getState()
  const out: string[] = []
  for (const m of Object.values(s.modules)) {
    if (m.type === 'PID') {
      out.push(`${m.tag}/PID1/PV.CV`, `${m.tag}/PID1/SP.CV`, `${m.tag}/PID1/OUT.CV`)
    } else if (m.type === 'AI') {
      out.push(`${m.tag}/AI1/PV.CV`)
    } else if (m.type === 'AO') {
      out.push(`${m.tag}/AO1/OUT.CV`)
    }
  }
  return out.sort((a, b) => a.localeCompare(b))
}

export function readLivePenValue7009(state: ReturnType<typeof useStore.getState>, penPath: string): { value: number; unit: string; desc: string; min: number; max: number } {
  const clean = penPath.trim().toUpperCase().replace(/^DVSYS\./, '')
  const [tag, ...rest] = clean.split('/')
  const param = rest.join('/')
  const m = state.modules[tag]
  const m9 = useCourse7009M9.getState()
  if (m?.type === 'PID') {
    const mc = m9.deployedCascadeMasters[tag] ?? m9.cascadeMasters[tag]
    if (/SP(\.CV)?$/.test(param)) return { value: m.sp, unit: m.unit, desc: m.description, min: m.pvMin, max: m.pvMax }
    if (/OUT(\.CV)?$/.test(param)) {
      if (mc) {
        const eu = mc.outScale.low + (m.out / 100) * (mc.outScale.high - mc.outScale.low)
        return { value: eu, unit: mc.outScale.unit, desc: m.description, min: mc.outScale.low, max: mc.outScale.high }
      }
      return { value: m.out, unit: '%', desc: m.description, min: 0, max: 100 }
    }
    return { value: m.pv, unit: m.unit, desc: m.description, min: m.pvMin, max: m.pvMax }
  }
  if (m?.type === 'AI') return { value: m.pv, unit: m.unit, desc: m.description, min: m.pvMin, max: m.pvMax }
  if (m?.type === 'AO') return { value: m.out, unit: m.unit, desc: m.description, min: m.pvMin, max: m.pvMax }
  return { value: 0, unit: '', desc: '', min: 0, max: 100 }
}

function recordHistorianSample7009(state: ReturnType<typeof useStore.getState>): void {
  const m9 = useCourse7009M9.getState()
  const values: Record<string, number> = {}
  for (const m of Object.values(state.modules)) {
    if (m.type === 'PID') {
      values[`${m.tag}/PID1/PV.CV`] = m.pv
      values[`${m.tag}/PID1/SP.CV`] = m.sp
      const mc = m9.deployedCascadeMasters[m.tag] ?? m9.cascadeMasters[m.tag]
      values[`${m.tag}/PID1/OUT.CV`] = mc ? mc.outScale.low + (m.out / 100) * (mc.outScale.high - mc.outScale.low) : m.out
    } else if (m.type === 'AI') {
      values[`${m.tag}/AI1/PV.CV`] = m.pv
    }
  }
  useCourse7009M9.setState(st => ({
    historianSamples: [...st.historianSamples.slice(-499), { t: state.time, values }]
  }))
}

export function savePhvChart7009(chart: Omit<PhvChartConfig, 'id'> & { id?: string }): { id: string } | { error: string } {
  if (!chart.pens.length) return { error: 'Add at least one Parameter Reference to the chart.' }
  if (chart.pens.length > 20) return { error: 'Process History View charts support at most 20 trends in DeltaV v15.' }
  const id = chart.id ?? `Chart${useCourse7009M9.getState().phvCharts.length + 1}`
  const full: PhvChartConfig = {
    id,
    title: chart.title.trim(),
    subtitle: chart.subtitle.trim(),
    pens: chart.pens.map(p => ({ ...p, path: p.path.trim().toUpperCase() }))
  }
  useCourse7009M9.setState(st => {
    const exists = st.phvCharts.some(c => c.id === id)
    return {
      phvCharts: exists ? st.phvCharts.map(c => (c.id === id ? full : c)) : [...st.phvCharts, full],
      activePhvChartId: id
    }
  })
  useStore.setState(st => ({ rev: st.rev + 1 }))
  log('Process History View', `Chart ${id} configured (${full.pens.map(p => p.path).join(', ')})`)
  return { id }
}

// ---- 7. Live Closed-Loop Physics Hook (FLOWSIM, LEV2-SIM, LIC-20X <-> FIC-20X Cascade, Historian) -----------------

function readExternalRefValue(modules: Record<string, AnyModule>, m9: Course7009M9State, rawPath: string): number {
  const clean = rawPath.trim().toUpperCase().replace(/^DVSYS\./, '').replace(/^\/\//, '').replace(/\.CV$/, '')
  const [tag, ...rest] = clean.split('/')
  const tail = rest.join('/')
  if (m9.levSimRuntime[tag] && m9.deployedLevSims[tag]?.outParam?.name === tail) {
    return m9.levSimRuntime[tag].level
  }
  const m = modules[tag]
  if (!m) return 0
  if (m.type === 'PID') {
    if (tail.endsWith('SP')) return m.sp
    if (tail.endsWith('OUT')) return m.out
    return m.pv
  }
  if (m.type === 'AI' || m.type === 'AO') return m.pv
  return 0
}

let inM9Step = false
let lastSampleTime = -1

useStore.subscribe((state, prev) => {
  if (inM9Step) return
  const m9 = useCourse7009M9.getState()

  // Handle immediate integrator datalink resets (OP_CMD_INT = 1) even when simulation time has not ticked yet
  for (const tag of Object.keys(m9.deployedLevSims)) {
    const mod = state.modules[tag]
    const curRt = m9.levSimRuntime[tag] ?? { level: 0, opCmdInt: 0, resetCount: 0, lastResetSeq: 0 }
    if (mod?.type === 'AI' && (mod.integratorResetSeq ?? 0) > (curRt.lastResetSeq ?? 0)) {
      useCourse7009M9.setState(st => ({
        levSimRuntime: {
          ...st.levSimRuntime,
          [tag]: {
            level: 0,
            opCmdInt: 0,
            resetCount: (st.levSimRuntime[tag]?.resetCount ?? 0) + 1,
            lastResetSeq: mod.integratorResetSeq ?? 0
          }
        }
      }))
    }
  }

  const dt = (state.time - prev.time) / 1000
  if (!(dt > 0 && dt <= 10)) return

  const m9Tick = useCourse7009M9.getState()
  const hasWork =
    Object.keys(m9Tick.deployedFlowSims).length > 0 ||
    Object.keys(m9Tick.deployedLevSims).length > 0 ||
    Object.keys(m9Tick.deployedCascadeMasters).length > 0 ||
    m9Tick.historianDownloaded
  if (!hasWork) return

  inM9Step = true
  try {
    const nextModules = { ...state.modules }
    let modulesChanged = false

    // 1. Execute deployed FLOWSIM embedded composites (e.g. FIC-20X)
    for (const [tag, fs] of Object.entries(m9.deployedFlowSims)) {
      const m = nextModules[tag]
      if (m?.type !== 'PID' || !m.downloaded || !fs.innerWired || !fs.outerWired) continue
      const mtrMatch = /\/\/([A-Z0-9_-]+)\/DC1\/PV_D/i.exec(fs.calcExpr)
      const mtrTag = mtrMatch ? mtrMatch[1].toUpperCase() : 'MTR-203'
      const mtr = nextModules[mtrTag] as MotorModule | undefined
      const pumpRunning = mtr?.type === 'MOTOR' && mtr.downloaded !== false && mtr.running
      const targetFlow = pumpRunning ? m.pvMin + (Math.max(0, Math.min(100, m.out)) / 100) * (m.pvMax - m.pvMin) : 0
      const tau = Math.max(0.1, fs.filterTimeConst)
      const alpha = Math.min(1, dt / tau)
      const nextPv = +(m.pv + (targetFlow - m.pv) * alpha).toFixed(4)
      EXTERNAL_PV_TAGS.add(tag)
      if (Math.abs(nextPv - m.pv) > 1e-5 || m.pvBad) {
        nextModules[tag] = {
          ...m,
          pv: nextPv,
          pvBad: false,
          ...(m.io ? { io: { ...m.io, ai: { ...m.io.ai, raw: nextPv, out: nextPv, rawBad: false, bad: false } } } : {})
        }
        modulesChanged = true
      }
    }

    // 2. Execute deployed LEV2-SIM integrator modules
    const curM9 = useCourse7009M9.getState()
    const nextRuntime = { ...curM9.levSimRuntime }
    let runtimeChanged = false
    for (const [tag, ls] of Object.entries(curM9.deployedLevSims)) {
      const m = nextModules[tag]
      if (!m || !ls.hasIntegrator) continue
      const w1 = ls.wires.find(w => w.to === 'INTEGRATOR.IN_1')
      const w2 = ls.wires.find(w => w.to === 'INTEGRATOR.IN_2')
      const p1 = w1 ? ls.inParams.find(p => p.name === w1.from) : undefined
      const p2 = w2 ? ls.inParams.find(p => p.name === w2.from) : undefined
      const in1 = p1 ? readExternalRefValue(nextModules, curM9, p1.path) : 0
      const in2 = p2 ? readExternalRefValue(nextModules, curM9, p2.path) : 0
      const div1 = ls.timeUnit1 === 'Hours' ? 3600 : ls.timeUnit1 === 'Minutes' ? 60 : 1
      const div2 = ls.timeUnit2 === 'Hours' ? 3600 : ls.timeUnit2 === 'Minutes' ? 60 : 1
      const rate = in1 / div1 + (ls.enableIn2 ? (ls.revFlow2 ? -in2 : in2) / div2 : 0)
      const curRt = nextRuntime[tag] ?? { level: 0, opCmdInt: 0, resetCount: 0, lastResetSeq: 0 }
      const nextLevel = +Math.max(0, Math.min(1200, curRt.level + rate * dt)).toFixed(4)
      if (Math.abs(nextLevel - curRt.level) > 1e-5) {
        nextRuntime[tag] = { ...curRt, level: nextLevel }
        runtimeChanged = true
      }
      if (m.type === 'AI' && (Math.abs(m.pv - nextLevel) > 1e-5 || m.pvBad)) {
        nextModules[tag] = { ...m, pv: nextLevel, pvBad: false }
        modulesChanged = true
      }
    }
    if (runtimeChanged) {
      useCourse7009M9.setState({ levSimRuntime: nextRuntime })
    }

    // 3. Execute deployed CASCADE_MASTER modules (e.g. LIC-20X -> FIC-20X)
    const freshM9 = useCourse7009M9.getState()
    for (const [mTag, mc] of Object.entries(freshM9.deployedCascadeMasters)) {
      const master = nextModules[mTag] as PidModule | undefined
      if (master?.type !== 'PID' || !master.downloaded) continue
      EXTERNAL_PV_TAGS.add(mTag)
      let nextMaster = master
      let masterDirty = false

      if (mc.extInParam?.wiredToIn && mc.extInParam.path) {
        const extPv = readExternalRefValue(nextModules, freshM9, mc.extInParam.path)
        if (Math.abs(extPv - nextMaster.pv) > 1e-5 || nextMaster.pvBad) {
          nextMaster = {
            ...nextMaster,
            pv: extPv,
            pvBad: false,
            ...(nextMaster.io ? { io: { ...nextMaster.io, ai: { ...nextMaster.io.ai, raw: extPv, out: extPv, rawBad: false, bad: false } } } : {})
          }
          masterDirty = true
        }
      }

      const slave = nextModules[mc.slaveTag] as PidModule | undefined
      if (slave?.type === 'PID' && slave.downloaded) {
        const outSpan = mc.outScale.high - mc.outScale.low || 1
        if (slave.actualMode === 'CAS') {
          // Master drives Slave SP across master's OUT_SCALE
          const targetSp = Math.max(
            slave.spLow ?? slave.pvMin,
            Math.min(slave.spHigh ?? slave.pvMax, mc.outScale.low + (nextMaster.out / 100) * outSpan)
          )
          if (Math.abs(slave.sp - targetSp) > 1e-4 || slave.casSource !== mTag || !slave.casHealthy) {
            nextModules[mc.slaveTag] = {
              ...slave,
              casSource: mTag,
              casHealthy: !pidExecutionBad(nextMaster),
              sp: +targetSp.toFixed(4)
            }
            modulesChanged = true
          }
        } else if (nextMaster.mode !== 'MAN' && nextMaster.mode !== 'OOS') {
          // Slave is NOT in CAS (e.g. AUTO or MAN) -> BKCAL_OUT sends Slave SP with Not Invited; Master enters IMAN and tracks Slave SP!
          const trackedOutPct = Math.max(0, Math.min(100, ((slave.sp - mc.outScale.low) / outSpan) * 100))
          const enteringIman = nextMaster.actualMode !== 'IMAN'
          if (enteringIman || Math.abs(nextMaster.out - trackedOutPct) > 1e-4) {
            nextMaster = {
              ...nextMaster,
              actualMode: 'IMAN',
              out: +trackedOutPct.toFixed(4),
              _integral: +trackedOutPct.toFixed(4)
            }
            masterDirty = true
            if (enteringIman) {
              log(mTag, `${mTag}/PID1 entered IMAN tracking ${mc.slaveTag} SP (${slave.sp.toFixed(1)} ${slave.unit})`, 'DIAGNOSTIC')
            }
          }
        }
      }

      if (masterDirty) {
        nextModules[mTag] = nextMaster
        modulesChanged = true
      }
    }

    if (modulesChanged) {
      useStore.setState({ modules: nextModules })
    }

    // 4. Continuous Historian periodic sampling (every >= 1.0 s of simulation time when downloaded)
    if (freshM9.historianDownloaded && freshM9.historianEnabled && (lastSampleTime < 0 || state.time - lastSampleTime >= 1000)) {
      lastSampleTime = state.time
      recordHistorianSample7009(useStore.getState())
    }
  } finally {
    inM9Step = false
  }
})
