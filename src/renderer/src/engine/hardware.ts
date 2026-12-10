// ---------------------------------------------------------------------------
// DeltaV Physical Network: Controller(s) -> I/O Carrier (CIOC) -> CHARM
// Baseplate -> CHARM (one field signal per CHARM, auto-characterized by
// type). Mirrors the "Physical Network" side of DeltaV Explorer, as distinct
// from the "Control Strategies" (Area/Module) side.
// ---------------------------------------------------------------------------

import { isValidDeltaVTag } from './naming'
import type { AnalogDstBindings, DeviceDstBindings, TraditionalCard, TraditionalCardType } from './traditionalIo'

export type CharmType = 'AI' | 'AI_HART' | 'AO' | 'DI' | 'DO' | 'RTD' | 'TC'

export const CHARM_TYPE_LABEL: Record<CharmType, string> = {
  AI: 'Analog Input',
  AI_HART: 'Analog Input, HART',
  AO: 'Analog Output',
  DI: 'Discrete Input',
  DO: 'Discrete Output',
  RTD: 'RTD Temperature',
  TC: 'Thermocouple'
}

export type CharmStatus = 'GOOD' | 'BAD' | 'EMPTY'

/** Which field of the bound Control Module this CHARM's signal drives/reads. */
export type BoundField = 'PV' | 'OUT' | 'CMD'

export interface CharmChannel {
  /** Terminal number within the baseplate, 1-8. */
  slot: number
  /** null = empty slot, no CHARM installed. */
  type: CharmType | null
  boundTag?: string
  boundField?: BoundField
  /** Physically pulled (simulated loose/removed CHARM — a common field fault). */
  pulled: boolean
}

export interface CharmBaseplate {
  id: string
  carrierId: string
  channels: CharmChannel[] // 8 slots
}

export interface IoCarrier {
  id: string
  controllerTag: string
  baseplateIds: string[]
}

export type RedundancyRole = 'ACTIVE' | 'STANDBY' | 'FAILED' | 'N/A'

export interface Controller {
  tag: string
  description: string
  commissioned: boolean
  redundant: boolean
  networkRedundant: boolean
  controlNetworkAddress: string | null
  identified: boolean
  /** Zero disables cold restart; otherwise the allowed power-loss window in minutes. */
  coldRestartMinutes: number
  powerDownAt: number | null
  lastAutoSense: AutoSenseResult | null
  primary: RedundancyRole
  secondary: RedundancyRole
  /** Macrocycle scan time, milliseconds. */
  scanTimeMs: number
  cpuLoadPct: number
  carrierIds: string[]
  /** Commissioning dialog: controller hardware errors raise alarms in the controller's area. */
  hardwareAlarms?: boolean
  /** Commissioning dialog: raise an integrity alarm while the node is not time-synchronized. */
  timeSyncIntegrity?: boolean
  /** False while the node is out of time sync (a diagnostic simulation); undefined means in sync. */
  timeSynced?: boolean
  /** Simplex hardware cannot be made redundant. */
  simplexOnly?: boolean
  /** Cards physically installed in the I/O subsystem; auto-sense discovers them and adds them to the configuration. */
  installedCards?: { slot: number; type: TraditionalCardType }[]
  /** Series 2 H1 interfaces physically installed (course DV-09 chapter 12: slot 5); auto-sense adds them once FOUNDATION fieldbus is enabled. */
  installedH1?: { slot: number }[]
  /** Class DV-09: Explorer shows the blue download triangle until the controller's hardware configuration (I/O cards, DSTs, cold restart, redundancy) is downloaded. */
  trackDownload?: boolean
  /** Signature of the hardware configuration at the last total download, and when that happened. */
  downloadedConfig?: string
  downloadedAt?: number
  /** Outcome of the most recent power restoration, for the cold-restart status display. */
  lastRestoration?: { at: number; outageMinutes: number; coldRestart: boolean; reason: string }
}

export interface AutoSenseResult {
  scannedAt: number
  carriersScanned: number
  baseplatesScanned: number
  channelsDetected: number
  channelsBound: number
  unresolvedBindings: string[]
}

export interface ControllerConfiguration {
  redundant: boolean
  networkRedundant: boolean
  coldRestartMinutes: number
  hardwareAlarms?: boolean
  timeSyncIntegrity?: boolean
}

export const MAX_COLD_RESTART_MINUTES = 30 * 24 * 60 + 23 * 60 + 59
export const MAX_CONTROLLER_DESCRIPTION_LENGTH = 255

/** Allocate from a documentation-only subnet so simulated addresses cannot route onto a real plant network. */
export function allocateControlNetworkAddress(controllers: Record<string, Controller>): string | null {
  const assigned = new Set(Object.values(controllers).map((controller) => controller.controlNetworkAddress))
  for (let host = 1; host <= 254; host += 1) {
    const address = `192.0.2.${host}`
    if (!assigned.has(address)) return address
  }
  return null
}

export function isValidControllerTag(tag: string): boolean {
  return isValidDeltaVTag(tag)
}

export type CharmFunctionality = 'Analog Input 4-20mA' | 'Analog Output 4-20mA' | 'Discrete Input' | 'Discrete Output' | 'Not Used'

/** How DeltaV Explorer spells each functionality in the CHARM Properties dialog (Course 7009 slide 93: "Analog Input 4-20 mA"). */
export function charmFunctionalityLabel(f: CharmFunctionality): string {
  return f === 'Analog Input 4-20mA' ? 'Analog Input 4-20 mA' : f === 'Analog Output 4-20mA' ? 'Analog Output 4-20 mA' : f
}

export type CharmClass = 'Analog Input' | 'Analog Output' | 'Discrete Input' | 'Discrete Output'
export const CHARM_CLASSES: CharmClass[] = ['Analog Input', 'Analog Output', 'Discrete Input', 'Discrete Output']

export interface CharmHardwareSpec {
  /** CHARM hardware type as listed in DeltaV Explorer: the Electronic Marshalling product name plus "CHARM". */
  type: string
  charmClass: CharmClass
  functionality: Exclude<CharmFunctionality, 'Not Used'>
  /** Read-only Features box of the CHARM Properties dialog. */
  features: string[]
}

/** CHARM types of the four classes used in Course 7009 (Emerson DeltaV Electronic Marshalling product data sheet). */
export const CHARM_HARDWARE_TYPES: CharmHardwareSpec[] = [
  { type: 'AI 4-20 mA HART CHARM', charmClass: 'Analog Input', functionality: 'Analog Input 4-20mA', features: ['Basic Functionality', '+ HART Alerts'] },
  { type: 'AO 4-20 mA HART CHARM', charmClass: 'Analog Output', functionality: 'Analog Output 4-20mA', features: ['Basic Functionality', '+ HART Alerts'] },
  { type: 'DI 24V DC Low-Side Sense (Dry Contact) CHARM', charmClass: 'Discrete Input', functionality: 'Discrete Input', features: ['Basic Functionality'] },
  { type: 'DI NAMUR CHARM', charmClass: 'Discrete Input', functionality: 'Discrete Input', features: ['Basic Functionality'] },
  { type: 'DI 24V DC Isolated CHARM', charmClass: 'Discrete Input', functionality: 'Discrete Input', features: ['Basic Functionality'] },
  { type: 'DI 120V AC Isolated CHARM', charmClass: 'Discrete Input', functionality: 'Discrete Input', features: ['Basic Functionality'] },
  { type: 'DI 230V AC Isolated CHARM', charmClass: 'Discrete Input', functionality: 'Discrete Input', features: ['Basic Functionality'] },
  { type: 'DO 24V DC High-Side CHARM', charmClass: 'Discrete Output', functionality: 'Discrete Output', features: ['Basic Functionality'] },
  { type: 'DO 24V DC 100mA Energy Limited CHARM', charmClass: 'Discrete Output', functionality: 'Discrete Output', features: ['Basic Functionality'] },
  { type: 'DO 24V DC Isolated CHARM', charmClass: 'Discrete Output', functionality: 'Discrete Output', features: ['Basic Functionality'] },
  { type: 'DO V AC Isolated CHARM', charmClass: 'Discrete Output', functionality: 'Discrete Output', features: ['Basic Functionality'] }
]

export const charmHardware = (type: string): CharmHardwareSpec | undefined => CHARM_HARDWARE_TYPES.find(h => h.type === type)
export const charmHardwareOfClass = (c: CharmClass): CharmHardwareSpec[] => CHARM_HARDWARE_TYPES.filter(h => h.charmClass === c)

/** Functionalities the CHARM functionality drop-down offers for a hardware type. */
export function charmFunctionalities(type: string): CharmFunctionality[] {
  const spec = charmHardware(type)
  return spec ? [spec.functionality, 'Not Used'] : ['Not Used']
}

/** The usual CHARM for a functionality; a Not Used slot holds a spare AI 4-20 mA HART CHARM. */
export function defaultCharmHardware(f: CharmFunctionality): string {
  return f === 'Analog Output 4-20mA' ? 'AO 4-20 mA HART CHARM'
    : f === 'Discrete Input' ? 'DI 24V DC Low-Side Sense (Dry Contact) CHARM'
      : f === 'Discrete Output' ? 'DO 24V DC High-Side CHARM'
        : 'AI 4-20 mA HART CHARM'
}

export interface CharmSlotConfig {
  slot: number
  functionality: CharmFunctionality
  dst: string
  enabled: boolean
  description: string
  cablingId: string
  /** Typical Wiring Diagram (free text). */
  wiringDiagram?: string
  /** Configured CHARM hardware type when it differs from the installed (auto-sensed) CHARM. */
  hardwareType?: string
  /** Controller this CHARM was assigned to with Assign Now; absent means the CIOC's assignment applies. */
  assignedController?: string
  modified?: number
  modifiedBy?: string
}

/** General tab of the CIOC Properties dialog (Course 7009 slide 92). */
export interface CiocSettings {
  area: string
  hardwareAlarms: boolean
  networkRedundant: boolean
  primaryCascade: boolean
  secondaryCascade: boolean
  timeSyncIntegrity: boolean
  redundant: boolean
  simulateCharms: boolean
  scanRateMs: number
}

export const DEFAULT_CIOC_SETTINGS: CiocSettings = {
  area: 'AREA_A', hardwareAlarms: true, networkRedundant: true, primaryCascade: false, secondaryCascade: false,
  timeSyncIntegrity: false, redundant: true, simulateCharms: false, scanRateMs: 250
}
export const CIOC_SCAN_RATES_MS = [50, 100, 250, 500, 1000]

export interface CiocNode {
  tag: string
  description: string
  commissioned: boolean
  /** Controller all CHARMs were assigned to from the CIOC (drag onto Assigned I/O or Assign to Controller). */
  assignedController: string | null
  charmsSensed: boolean
  installedCharms: { slot: number; functionality: CharmFunctionality; hardwareType?: string }[]
  charms: CharmSlotConfig[]
  downloadedConfig?: string
  settings?: CiocSettings
  modified?: number
  modifiedBy?: string
}

/** The physically installed CHARM type in a slot, as auto-sense reads it; null for an empty slot. */
export function installedCharmHardware(cioc: CiocNode, slot: number): string | null {
  const inst = cioc.installedCharms.find(i => i.slot === slot)
  return inst ? inst.hardwareType ?? defaultCharmHardware(inst.functionality) : null
}

/** The configured CHARM hardware type: an explicit choice, else the installed CHARM when it supports the functionality. */
export function charmHardwareType(cioc: CiocNode, ch: CharmSlotConfig): string {
  if (ch.hardwareType) return ch.hardwareType
  const installed = installedCharmHardware(cioc, ch.slot)
  return installed && charmFunctionalities(installed).includes(ch.functionality) ? installed : defaultCharmHardware(ch.functionality)
}

/** The controller a CHARM is assigned to (DeltaV assigns each CHARM; assigning the CIOC assigns all of them). */
export const charmController = (cioc: CiocNode, ch: CharmSlotConfig): string | null => ch.assignedController ?? cioc.assignedController

export const ciocCharmsOn = (cioc: CiocNode, controller: string): CharmSlotConfig[] =>
  cioc.charms.filter(ch => charmController(cioc, ch) === controller)

/** True when the CIOC, or any of its CHARMs, is assigned to the controller. */
export const ciocOnController = (cioc: CiocNode, controller: string): boolean =>
  cioc.assignedController === controller || cioc.charms.some(ch => charmController(cioc, ch) === controller)

/** Every controller a CIOC's CHARMs are assigned to. */
export function ciocControllers(cioc: CiocNode): string[] {
  const out = new Set<string>()
  if (cioc.assignedController) out.add(cioc.assignedController)
  for (const ch of cioc.charms) { const c = charmController(cioc, ch); if (c) out.add(c) }
  return [...out]
}

/** The controller shown beside the CIOC name in Explorer ("CIOC (CTLR)"), when all of its CHARMs share one. */
export function ciocDisplayController(cioc: CiocNode): string | null {
  if (cioc.assignedController) return cioc.assignedController
  const all = ciocControllers(cioc)
  return all.length === 1 && cioc.charms.length > 0 && cioc.charms.every(ch => charmController(cioc, ch) === all[0]) ? all[0] : null
}

export interface HardwareState {
  controllers: Record<string, Controller>
  carriers: Record<string, IoCarrier>
  baseplates: Record<string, CharmBaseplate>
  traditionalCards?: Record<string, TraditionalCard>
  /** Course 7009 Electronic Marshalling CIOCs (I/O Network -> CIOC -> CHARMs). */
  ciocs?: Record<string, CiocNode>
  /** Course 7009 workstation Alarms and Events area assignments (PROPLUS -> Alarms And Events). */
  workstationAreas?: string[]
  /** DV09-086..093 serial (Modbus) cards keyed by card id. */
  serialCards?: Record<string, import('./serialIo').SerialCard>
  /** DV09-096..127 FOUNDATION fieldbus H1 cards keyed by card id. */
  h1Cards?: Record<string, import('./fieldbus').H1Card>
  /** Course DV-09 chapter 12 workshop rig: the wired H1 segment (power supply, host/trunk/spur cables, terminator) and its test meter. */
  fieldbusRig?: import('./fieldbusRigModel').FieldbusRig
  /** DV09-123 area each controller (node) is assigned to; device alarms can inherit it. */
  controllerAreas?: Record<string, string>
  /** DV09-006 named Control Network slots a decommissioned controller can be dropped onto. */
  placeholders?: Record<string, { name: string; description: string }>
  /** DI IO_IN / DO IO_OUT keyed by module, independently of channel DST names. */
  discreteBindings?: Record<string, string>
  /** Course 7009 composite discrete module DO1 IO_OUT bindings (module tag -> DO DST). */
  discreteOutputBindings?: Record<string, string>
  /** Standalone AI / PID AI1, AO1, AO2 physical channel bindings. */
  analogBindings?: Record<string, AnalogDstBindings>
  deviceBindings?: Record<string, DeviceDstBindings>
  /** DV-09 training rig: a discrete input DST that reads a discrete output DST through the simulated process (input DST -> output DST). */
  simulatedWiring?: Record<string, string>
}

function channel(slot: number, type: CharmType | null, boundTag?: string, boundField?: BoundField): CharmChannel {
  return { slot, type, boundTag, boundField, pulled: false }
}

/** Seed Physical Network wiring every built-in Control Module's I/O to a CHARM. */
export function makeDefaultHardware(): HardwareState {
  const cb01: CharmBaseplate = {
    id: 'CB-01',
    carrierId: 'CIOC-01',
    channels: [
      channel(1, 'AI_HART', 'FIC-101', 'PV'),
      channel(2, 'AO', 'FIC-101', 'OUT'),
      channel(3, 'AI_HART', 'LIC-101', 'PV'),
      channel(4, 'AO', 'LIC-101', 'OUT'),
      channel(5, 'AI_HART', 'LIC-201', 'PV'),
      channel(6, 'AO', 'LIC-201', 'OUT'),
      channel(7, 'RTD', 'TIC-201', 'PV'),
      channel(8, 'AO', 'TIC-201', 'OUT')
    ]
  }
  const cb02: CharmBaseplate = {
    id: 'CB-02',
    carrierId: 'CIOC-01',
    channels: [
      channel(1, 'AI_HART', 'PIC-301', 'PV'),
      channel(2, 'AO', 'PIC-301', 'OUT'),
      channel(3, 'AI', 'AT-301', 'PV'),
      channel(4, 'RTD', 'TI-101', 'PV'),
      channel(5, 'DI', 'LSH-101', 'PV'),
      channel(6, 'DO', 'P-101', 'CMD'),
      channel(7, 'DO', 'P-201', 'CMD'),
      channel(8, 'DO', 'XV-101', 'CMD')
    ]
  }
  const cb03: CharmBaseplate = {
    id: 'CB-03',
    carrierId: 'CIOC-01',
    channels: [
      channel(1, 'DO', 'XV-201', 'CMD'),
      channel(2, 'DO', 'HS-201', 'CMD'),
      channel(3, null),
      channel(4, null),
      channel(5, null),
      channel(6, null),
      channel(7, null),
      channel(8, null)
    ]
  }

  return {
    controllers: {
      'CTLR-01': {
        tag: 'CTLR-01',
        description: 'Reactor Train Controller',
        commissioned: true,
        redundant: true,
        networkRedundant: true,
        controlNetworkAddress: '192.0.2.1',
        identified: false,
        coldRestartMinutes: 5,
        powerDownAt: null,
        lastAutoSense: null,
        primary: 'ACTIVE',
        secondary: 'STANDBY',
        scanTimeMs: 100,
        cpuLoadPct: 38,
        carrierIds: ['CIOC-01']
      }
    },
    carriers: {
      'CIOC-01': { id: 'CIOC-01', controllerTag: 'CTLR-01', baseplateIds: ['CB-01', 'CB-02', 'CB-03'] }
    },
    baseplates: { 'CB-01': cb01, 'CB-02': cb02, 'CB-03': cb03 }
  }
}

/** Empty project: no Physical Network hardware configured. */
export function makeBlankHardware(): HardwareState {
  return { controllers: {}, carriers: {}, baseplates: {} }
}

/** True if the owning controller cannot service I/O (simplex failed, or both legs of a redundant pair down). */
export function controllerIsDown(c: Controller): boolean {
  return !c.commissioned || c.powerDownAt !== null || (c.redundant ? c.primary === 'FAILED' && c.secondary === 'FAILED' : c.primary === 'FAILED')
}

/** Simulate controller auto-sensing against the configured carrier/baseplate inventory. */
export function scanControllerIo(
  hw: HardwareState,
  controllerTag: string,
  moduleTags: ReadonlySet<string>,
  scannedAt = Date.now()
): AutoSenseResult | null {
  const controller = hw.controllers[controllerTag]
  if (!controller) return null

  const carrierIds = controller.carrierIds.filter((id) => hw.carriers[id]?.controllerTag === controllerTag)
  const baseplates = carrierIds.flatMap((id) =>
    (hw.carriers[id]?.baseplateIds ?? []).map((baseplateId) => hw.baseplates[baseplateId]).filter((plate) => !!plate && plate.carrierId === id)
  )
  const installedChannels = baseplates.flatMap((plate) => plate.channels.filter((channel) => channel.type !== null))
  const traditionalCards = Object.values(hw.traditionalCards ?? {}).filter(card => card.controllerTag === controllerTag)
  const dsts = new Set(traditionalCards.flatMap(card => card.channels.map(channel => channel.dst).filter(Boolean)))
  const traditionalBindings = Object.entries(hw.discreteBindings ?? {}).filter(([, dst]) => dsts.has(dst))
  const analogBindings = Object.entries(hw.analogBindings ?? {}).flatMap(([tag, bindings]) =>
    Object.values(bindings).filter(dst => dsts.has(dst)).map(dst => ({ tag, dst })))
  const deviceBindings = Object.entries(hw.deviceBindings ?? {}).flatMap(([tag, bindings]) =>
    Object.values(bindings).filter(dst => dsts.has(dst)).map(dst => ({ tag, dst })))
  const unresolvedBindings = Array.from(
    new Set([...installedChannels.filter((channel) => channel.boundTag && !moduleTags.has(channel.boundTag)).map((channel) => channel.boundTag!),
      ...traditionalBindings.filter(([tag]) => !moduleTags.has(tag)).map(([tag]) => tag),
      ...analogBindings.filter(({ tag }) => !moduleTags.has(tag)).map(({ tag }) => tag),
      ...deviceBindings.filter(({ tag }) => !moduleTags.has(tag)).map(({ tag }) => tag)])
  ).sort()

  return {
    scannedAt,
    carriersScanned: carrierIds.length,
    baseplatesScanned: baseplates.length,
    channelsDetected: installedChannels.length + traditionalCards.reduce((sum, card) => sum + card.channels.length, 0),
    channelsBound: installedChannels.filter((channel) => !!channel.boundTag && !!channel.boundField).length +
      traditionalBindings.length + analogBindings.length + deviceBindings.length,
    unresolvedBindings
  }
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v))

/** Cosmetic scan-time/CPU-load jitter for the active leg of each controller. */
export function advanceControllers(controllers: Record<string, Controller>, dt: number): Record<string, Controller> {
  const next: Record<string, Controller> = {}
  for (const tag of Object.keys(controllers)) {
    const c = controllers[tag]
    if (controllerIsDown(c)) {
      next[tag] = { ...c, scanTimeMs: 0, cpuLoadPct: 0 }
      continue
    }
    const jitter = (amp: number): number => (Math.random() - 0.5) * 2 * amp * Math.min(dt, 1)
    next[tag] = {
      ...c,
      scanTimeMs: clamp(c.scanTimeMs + jitter(2), 95, 115),
      cpuLoadPct: clamp(c.cpuLoadPct + jitter(1.5), 28, 55)
    }
  }
  return next
}

/** Resolve whether a bound Control Module's PV or CMD channel is currently Bad. */
export function computeBadTags(hw: HardwareState): {
  badPvTags: Set<string>; badCmdTags: Set<string>; badOutTags: Set<string>
} {
  const badPvTags = new Set<string>()
  const badCmdTags = new Set<string>()
  const badOutTags = new Set<string>()
  for (const bp of Object.values(hw.baseplates)) {
    const carrier = hw.carriers[bp.carrierId]
    const ctrl = carrier ? hw.controllers[carrier.controllerTag] : undefined
    const down = ctrl ? controllerIsDown(ctrl) : false
    for (const ch of bp.channels) {
      if (!ch.boundTag || !ch.type) continue
      if (!ch.pulled && !down) continue
      if (ch.boundField === 'PV') badPvTags.add(ch.boundTag)
      if (ch.boundField === 'CMD') badCmdTags.add(ch.boundTag)
      if (ch.boundField === 'OUT') badOutTags.add(ch.boundTag)
    }
  }
  return { badPvTags, badCmdTags, badOutTags }
}
