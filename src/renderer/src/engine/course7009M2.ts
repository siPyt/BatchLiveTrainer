import { useStore } from './store'
import { useSecurity } from './security'
import { useUi } from '../ui/uiStore'
import { isValidDeltaVTag } from './naming'
import { defaultCommissionProperties } from './commissioning'
import { downloadControllerTotal, verifyControllerConfig, type DownloadItem, type VerifyResult } from './controllerConfig'
import {
  CIOC_SCAN_RATES_MS,
  charmController,
  charmFunctionalities,
  charmFunctionalityLabel,
  charmHardware,
  charmHardwareType,
  defaultCharmHardware,
  installedCharmHardware,
  isValidControllerTag,
  type CharmFunctionality,
  type CharmSlotConfig,
  type CiocNode,
  type CiocSettings,
  type HardwareState
} from './hardware'
import type { TraditionalCard, TraditionalCardType } from './traditionalIo'
import { channelConfigurationError } from './traditionalIo'

export const START_CIOC = 'CIOC-33343A'
export const COURSE_7009_START_CIOC = START_CIOC
export const COURSE_7009_START_CONTROLLER = 'CTLR-02F896'
export const charmSlotName = (slot: number): string => `CHM1-${String(slot).padStart(2, '0')}`

export function ciocConfigSignature(cioc: CiocNode): string {
  return JSON.stringify({
    assigned: cioc.assignedController,
    sensed: cioc.charmsSensed,
    charms: cioc.charms.map(c => {
      const row: unknown[] = [c.slot, c.functionality, c.dst, c.enabled, c.description, c.cablingId]
      // Appended only when set, so projects saved before these properties existed keep their downloaded signature.
      const extra = {
        ...(c.assignedController ? { ctl: c.assignedController } : {}),
        ...(c.hardwareType ? { hw: c.hardwareType } : {}),
        ...(c.wiringDiagram ? { wd: c.wiringDiagram } : {})
      }
      return Object.keys(extra).length ? [...row, extra] : row
    })
  })
}

export const ciocNeedsDownload = (cioc: CiocNode): boolean =>
  cioc.commissioned && cioc.downloadedConfig !== ciocConfigSignature(cioc)

/** Course 7009 Module 2 (p 96): physical CHARMs installed on the training CIOC baseplate; slots 5 and 6 hold spare AI CHARMs. */
export const COURSE_7009_INSTALLED_CHARMS: { slot: number; functionality: CharmFunctionality; hardwareType: string }[] = [
  { slot: 1, functionality: 'Analog Input 4-20mA', hardwareType: 'AI 4-20 mA HART CHARM' },
  { slot: 2, functionality: 'Analog Output 4-20mA', hardwareType: 'AO 4-20 mA HART CHARM' },
  { slot: 3, functionality: 'Analog Input 4-20mA', hardwareType: 'AI 4-20 mA HART CHARM' },
  { slot: 4, functionality: 'Analog Output 4-20mA', hardwareType: 'AO 4-20 mA HART CHARM' },
  { slot: 5, functionality: 'Not Used', hardwareType: 'AI 4-20 mA HART CHARM' },
  { slot: 6, functionality: 'Not Used', hardwareType: 'AI 4-20 mA HART CHARM' },
  { slot: 7, functionality: 'Discrete Input', hardwareType: 'DI 24V DC Low-Side Sense (Dry Contact) CHARM' },
  { slot: 8, functionality: 'Discrete Output', hardwareType: 'DO 24V DC High-Side CHARM' },
  { slot: 9, functionality: 'Discrete Input', hardwareType: 'DI 24V DC Low-Side Sense (Dry Contact) CHARM' },
  { slot: 10, functionality: 'Discrete Output', hardwareType: 'DO 24V DC High-Side CHARM' },
  { slot: 11, functionality: 'Not Used', hardwareType: 'DI 24V DC Low-Side Sense (Dry Contact) CHARM' },
  { slot: 12, functionality: 'Not Used', hardwareType: 'DO 24V DC High-Side CHARM' }
]

export function initialCourse7009Cioc(): CiocNode {
  return {
    tag: START_CIOC,
    description: '',
    commissioned: false,
    assignedController: null,
    charmsSensed: false,
    installedCharms: COURSE_7009_INSTALLED_CHARMS.map(x => ({ ...x })),
    charms: []
  }
}

export const makeDefault7009Cioc = initialCourse7009Cioc

function needConfigure(action: string): string | null {
  const sec = useSecurity.getState()
  if (sec.locked) return 'Workstation is locked (FlexLock)'
  return sec.requireLock('CAN_CONFIGURE', action) ? null : 'Requires the Can Configure key'
}

function needDownload(action: string): string | null {
  const sec = useSecurity.getState()
  if (sec.locked) return 'Workstation is locked (FlexLock)'
  return sec.requireLock('CAN_DOWNLOAD', action) ? null : 'Requires the Can Download key'
}

/** Sync hidden TraditionalCard records so assigned CHARM DSTs resolve cleanly in downstream Control Modules (Modules 3..11). */
function syncCharmTraditionalCards(cards: Record<string, TraditionalCard> | undefined, ciocs: Record<string, CiocNode>): Record<string, TraditionalCard> {
  const kept = Object.fromEntries(Object.entries(cards ?? {}).filter(([, card]) => !card.charm))
  const funcToType = (f: CharmFunctionality): TraditionalCardType | null =>
    f === 'Analog Input 4-20mA' ? 'AI' :
    f === 'Analog Output 4-20mA' ? 'AO' :
    f === 'Discrete Input' ? 'DI' :
    f === 'Discrete Output' ? 'DO' : null

  for (const cioc of Object.values(ciocs)) {
    if (!cioc.commissioned) continue
    const byController: Record<string, Record<TraditionalCardType, CharmSlotConfig[]>> = {}
    for (const ch of cioc.charms) {
      const controller = charmController(cioc, ch)
      const t = funcToType(ch.functionality)
      if (controller && t && ch.enabled && ch.dst) (byController[controller] ??= { AI: [], AO: [], DI: [], DO: [] })[t].push(ch)
    }
    const types: TraditionalCardType[] = ['AI', 'AO', 'DI', 'DO']
    for (const [controller, byType] of Object.entries(byController)) types.forEach((t, idx) => {
      if (!byType[t].length) return
      const id = `${controller}/CHARM_${cioc.tag}_${t}`
      const prevCard = cards?.[id]
      kept[id] = {
        id,
        controllerTag: controller,
        slot: 50 + idx,
        type: t,
        charm: { cioc: cioc.tag },
        channels: byType[t].map((ch, i) => {
          const prevCh = prevCard?.channels.find(p => p.dst === ch.dst)
          return {
            channel: i + 1,
            dst: ch.dst,
            description: ch.description,
            enabled: ch.enabled,
            value: prevCh?.value ?? 0,
            bad: false,
            ...(prevCh?.filterSeconds !== undefined ? { filterSeconds: prevCh.filterSeconds } : {}),
            ...(prevCh?.configuredFilterSeconds !== undefined ? { configuredFilterSeconds: prevCh.configuredFilterSeconds } : {}),
            ...(prevCh?.filteredValue !== undefined ? { filteredValue: prevCh.filteredValue } : {})
          }
        })
      }
    })
  }
  return kept
}

/** Modified / Modified by of a CHARM's General tab, stamped with the simulation clock and the logged-on user. */
function modifiedStamp(): Pick<CharmSlotConfig, 'modified' | 'modifiedBy'> {
  return { modified: useStore.getState().time, modifiedBy: useSecurity.getState().currentUser.toUpperCase() }
}

/** Workshop – Defining Plant Areas, Step 4 (p 68): assign a Plant Area to the workstation's Alarms and Events subsystem. */
export function assignWorkstationArea(area: string): string | null {
  const err = needConfigure(`Assign area ${area} to Alarms and Events`)
  if (err) return err
  const s = useStore.getState()
  if (!s.areas.includes(area)) return `Plant Area ${area} does not exist`
  const current = s.hardware.workstationAreas ?? ['AREA_A']
  const next = current.includes(area) ? current : [...current, area]
  useStore.setState(st => ({
    hardware: { ...st.hardware, workstationAreas: next },
    rev: st.rev + 1
  }))
  const sub = useUi.getState().subscribedAreas
  if (sub !== null && !sub.includes(area)) useUi.getState().setSubscribedAreas([...sub, area])
  s.logEvent('CONFIGURE', 'PROPLUS', `Area ${area} assigned to Alarms and Events`)
  return null
}

/** Workshop – Commission the Controller, Step 3 (pp 77-79, 84): view controller Status indicators Help. */
export function recordControllerStatusHelp(tag: string): void {
  useStore.getState().logEvent('DIAGNOSTIC', tag, 'Controller status indicators help viewed')
}

/** Workshop – Commission the Controller, Step 5 (pp 80-82, 85): decommission controller leaving a placeholder in Control Network. */
export function decommissionToPlaceholder(tag: string): string | null {
  const err = needConfigure(`Decommission controller ${tag}`)
  if (err) return err
  const s = useStore.getState()
  const c = s.hardware.controllers[tag]
  if (!c) return `Controller ${tag} does not exist`
  if (!c.commissioned) return `Controller ${tag} is already decommissioned`
  if (c.powerDownAt !== null) return `Controller ${tag} has no power`

  let rawTag = 'CTLR-02F896'
  let n = 1
  while (s.hardware.controllers[rawTag] && rawTag !== tag) {
    rawTag = `CTLR-02F89${n++}`
  }

  useStore.setState(st => {
    const controllers = { ...st.hardware.controllers }
    delete controllers[tag]
    controllers[rawTag] = {
      ...c,
      tag: rawTag,
      description: '',
      commissioned: false,
      controlNetworkAddress: null,
      identified: false,
      primary: 'N/A',
      secondary: 'N/A',
      downloadedConfig: undefined,
      downloadedAt: undefined
    }
    const placeholders = { ...(st.hardware.placeholders ?? {}), [tag]: { name: tag, description: c.description } }
    return {
      hardware: { ...st.hardware, controllers, placeholders },
      rev: st.rev + 1
    }
  })
  s.logEvent('CONFIGURE', tag, `Controller decommissioned to placeholder; hardware returned to Decommissioned Nodes as ${rawTag}`)
  return null
}

/** Workshop – Commission the Controller, Step 6 (p 85): commission a decommissioned controller onto an existing placeholder. */
export function recommissionToPlaceholder(decommissionedTag: string, placeholder: string): string | null {
  const s = useStore.getState()
  const c = s.hardware.controllers[decommissionedTag]
  const ph = s.hardware.placeholders?.[placeholder]
  if (!c) return `Controller ${decommissionedTag} does not exist`
  if (!ph) return `Placeholder ${placeholder} does not exist`
  const base = defaultCommissionProperties(c, s.hardware.controllerAreas?.[placeholder] ?? null)
  return s.commissionControllerWithProperties(
    decommissionedTag,
    { ...base, name: placeholder, description: ph.description || c.description, networkRedundant: c.networkRedundant },
    placeholder
  )
}

/** The node's MAC address; a decommissioned controller's default name ends with its last six hex digits (CTLR-26C6DC is 00-22-E5-26-C6-DC). */
export function controllerMacAddress(tag: string): string {
  const hex = /^CTLR-([0-9A-F]{6})$/i.exec(tag)?.[1] ?? COURSE_7009_START_CONTROLLER.slice(5)
  return `00-22-E5-${hex.slice(0, 2)}-${hex.slice(2, 4)}-${hex.slice(4, 6)}`.toUpperCase()
}

/** Channel types as DeltaV Explorer names them (Course 7009 slides 88-91). */
export const CHANNEL_TYPE_LABEL: Record<TraditionalCardType, string> = {
  AI: 'Analog Input Channel', AO: 'Analog Output Channel', DI: 'Discrete Input Channel', DO: 'Discrete Output Channel'
}

/** I/O card types as DeltaV Explorer describes them (slide 89). */
export const CARD_TYPE_LABEL: Record<TraditionalCardType, string> = {
  AI: 'AI Card, 8 Ch., 4-20 mA, HART', AO: 'AO Card, 8 Ch., 4-20 mA, HART', DI: 'DI Card, 8 Ch., 24 VDC, Isolated', DO: 'DO Card, 8 Ch., 24 VDC, High Side'
}

const pad2 = (n: number): string => String(n).padStart(2, '0')

/**
 * Auto-sense of a Course 7009 controller (slide 76). Every sensed channel gets DeltaV's default Device Tag, controller name +
 * card + channel (CTLRC01CH01), and its channel type as description (slide 89); the workshop renames and enables them.
 */
export function autoSense7009Controller(tag: string): boolean {
  const s = useStore.getState()
  if (!s.autoSenseController(tag)) return false
  useStore.setState(st => {
    const cards = { ...(st.hardware.traditionalCards ?? {}) }
    for (const card of Object.values(cards)) {
      if (card.controllerTag !== tag || card.charm || card.serial || card.fieldbus) continue
      cards[card.id] = {
        ...card,
        channels: card.channels.map(ch => {
          // DeltaV keeps the last 16 characters: CTLR-DEMO1 C01 CH02 -> TLR-DEMO1C01CH02 (slide 89).
          const dst = `${tag}C${pad2(card.slot)}CH${pad2(ch.channel)}`.slice(-16)
          return {
            ...ch,
            dst: ch.dst || (isValidDeltaVTag(dst) ? dst : ''),
            description: ch.description ?? CHANNEL_TYPE_LABEL[card.type],
            ...(ch.modified === undefined ? modifiedStamp() : {})
          }
        })
      }
    }
    return { hardware: { ...st.hardware, traditionalCards: cards }, rev: st.rev + 1 }
  })
  return true
}

/** Commissioned controller > Properties > General: Description and the area for its alarms and events. */
export function setControllerGeneral(tag: string, patch: { description: string; area: string | null }): string | null {
  const err = needConfigure(`Configure controller ${tag}`)
  if (err) return err
  const s = useStore.getState()
  const c = s.hardware.controllers[tag]
  if (!c) return `Controller ${tag} does not exist`
  const description = patch.description.trim()
  if (description.length > 255) return 'Description must have at most 255 characters'
  if (patch.area !== null && !s.areas.includes(patch.area)) return `Area ${patch.area} does not exist`
  if (description === c.description && (s.hardware.controllerAreas?.[tag] ?? null) === patch.area) return null
  useStore.setState(st => {
    const controllerAreas = { ...(st.hardware.controllerAreas ?? {}) }
    if (patch.area === null) delete controllerAreas[tag]
    else controllerAreas[tag] = patch.area
    return {
      hardware: { ...st.hardware, controllers: { ...st.hardware.controllers, [tag]: { ...st.hardware.controllers[tag], description } }, controllerAreas },
      rev: st.rev + 1
    }
  })
  s.logEvent('CONFIGURE', tag, 'Controller properties changed (General)')
  return null
}

/** CH01 Properties > OK (slide 88): validates first so the Explorer can show its own message, then saves and stamps Modified. */
export function configureChannel7009(cardId: string, channel: number, patch: { dst: string; enabled: boolean; description: string }): string | null {
  const s = useStore.getState()
  const ch = s.hardware.traditionalCards?.[cardId]?.channels.find(c => c.channel === channel)
  const full = { ...patch, dst: patch.dst.trim().toUpperCase(), tiebackDst: ch?.tiebackDst }
  if (full.enabled && !full.dst) return 'An enabled channel requires a Device Tag.'
  const invalid = channelConfigurationError(s.hardware, cardId, channel, full)
  if (invalid) return invalid
  if (!s.configureTraditionalChannel(cardId, channel, full)) return useSecurity.getState().lastDenied ?? 'The channel was not changed.'
  const stamp = modifiedStamp()
  useStore.setState(st => {
    const card = st.hardware.traditionalCards?.[cardId]
    if (!card) return {}
    return {
      hardware: { ...st.hardware, traditionalCards: { ...st.hardware.traditionalCards, [cardId]: {
        ...card, channels: card.channels.map(c => (c.channel === channel ? { ...c, ...stamp } : c)) } } },
      rev: st.rev + 1
    }
  })
  return null
}

/** Lines of the Downloading Selected Objects list box (slide 101) for a Control Network download. */
export function downloadLogLines(controllers: string[], workstation = 'PROPLUS'): string[] {
  const perController = ['Alarm Annunciation Table', 'Enumeration Sets', 'Network Configuration Parameters', 'Configurable Node Parameter Script',
    'System Zone Name', 'Adapt Licensing Table', 'IO1', 'REMIO', 'WIO', 'NVM', 'SIMULATED_IO', 'CONT', 'End Download']
  return [
    ...controllers.flatMap(c => perController.map(line => `${c}: ${line}`)),
    `${workstation}: Start Partial Download`, `${workstation}: Module Table`, `${workstation}: End Download`,
    'Data download finished', 'Updating download status', 'Update complete'
  ]
}

function ciocPropertiesError(hw: HardwareState, areas: string[], tag: string, name: string, settings: CiocSettings | undefined): string | null {
  if (!isValidControllerTag(name)) return 'CIOC name must have 1-16 characters with at least one letter, using only letters, digits, $, - or _'
  if (Object.keys(hw.ciocs ?? {}).some(k => k !== tag && k.toLowerCase() === name.toLowerCase())) return `A CIOC named ${name} already exists`
  if (settings && !areas.includes(settings.area)) return `Area ${settings.area} does not exist`
  if (settings && !CIOC_SCAN_RATES_MS.includes(settings.scanRateMs)) return `Scan Rate must be one of ${CIOC_SCAN_RATES_MS.join(', ')} ms`
  return null
}

/** Workshop – Configuring CHARM DSTs, Step 1 (pp 92, 96): commission the CIOC on the I/O Network (CIOC Properties, slide 92). */
export function commissionCioc(tag: string, name: string, description: string, settings?: CiocSettings): string | null {
  const err = needConfigure(`Commission CIOC ${tag}`) ?? needDownload(`Commission CIOC ${tag}`)
  if (err) return err
  const s = useStore.getState()
  const cioc = s.hardware.ciocs?.[tag]
  if (!cioc) return `CIOC ${tag} does not exist`
  if (cioc.commissioned) return `CIOC ${tag} is already commissioned`
  const trimmed = name.trim()
  const invalid = ciocPropertiesError(s.hardware, s.areas, tag, trimmed, settings)
  if (invalid) return invalid
  useStore.setState(st => {
    const ciocs = { ...(st.hardware.ciocs ?? {}) }
    delete ciocs[tag]
    ciocs[trimmed] = {
      ...cioc, tag: trimmed, description: description.trim(), commissioned: true,
      ...(settings ? { settings: { ...settings } } : {}), ...modifiedStamp()
    }
    return { hardware: { ...st.hardware, ciocs }, rev: st.rev + 1 }
  })
  s.logEvent('CONFIGURE', trimmed, `CIOC commissioned on I/O Network${trimmed !== tag ? ` (renamed from ${tag})` : ''}`)
  return null
}

/** Commissioned CIOC > Properties: General tab settings; a new Name renames the CIOC. */
export function setCiocProperties(tag: string, props: { name: string; description: string; settings: CiocSettings }): string | null {
  const err = needConfigure(`Configure CIOC ${tag}`)
  if (err) return err
  const s = useStore.getState()
  const cioc = s.hardware.ciocs?.[tag]
  if (!cioc) return `CIOC ${tag} does not exist`
  if (!cioc.commissioned) return `CIOC ${tag} is not commissioned`
  const name = props.name.trim()
  const invalid = ciocPropertiesError(s.hardware, s.areas, tag, name, props.settings)
  if (invalid) return invalid
  useStore.setState(st => {
    const ciocs = { ...(st.hardware.ciocs ?? {}) }
    delete ciocs[tag]
    ciocs[name] = { ...cioc, tag: name, description: props.description.trim(), settings: { ...props.settings }, ...modifiedStamp() }
    const traditionalCards = syncCharmTraditionalCards(st.hardware.traditionalCards, ciocs)
    return { hardware: { ...st.hardware, ciocs, traditionalCards }, rev: st.rev + 1 }
  })
  s.logEvent('CONFIGURE', name, name !== tag ? `CIOC renamed from ${tag}` : 'CIOC properties changed')
  return null
}

/** Auto-sense physical CHARMs installed on a commissioned CIOC (pp 92, 96). */
export function autoSenseCioc(tag: string): string | null {
  const sec = useSecurity.getState()
  if (sec.locked) return 'Workstation is locked (FlexLock)'
  if (!sec.requireLock('DIAGNOSTIC', `Auto-sense CHARMs on ${tag}`)) return 'Requires the Diagnostic key'
  const s = useStore.getState()
  const cioc = s.hardware.ciocs?.[tag]
  if (!cioc) return `CIOC ${tag} does not exist`
  if (!cioc.commissioned) return `Commission ${tag} before auto-sensing CHARMs`
  const existingBySlot = Object.fromEntries(cioc.charms.map(ch => [ch.slot, ch]))
  const stamp = modifiedStamp()
  const charms: CharmSlotConfig[] = cioc.installedCharms.map(inst => existingBySlot[inst.slot] ?? {
    slot: inst.slot,
    functionality: inst.functionality,
    dst: charmSlotName(inst.slot),
    enabled: inst.functionality !== 'Not Used',
    description: '',
    cablingId: '',
    ...stamp
  })
  useStore.setState(st => {
    const ciocs = { ...(st.hardware.ciocs ?? {}), [tag]: { ...cioc, charmsSensed: true, charms } }
    const traditionalCards = syncCharmTraditionalCards(st.hardware.traditionalCards, ciocs)
    return { hardware: { ...st.hardware, ciocs, traditionalCards }, rev: st.rev + 1 }
  })
  s.logEvent('CONFIGURE', tag, `CIOC CHARMs auto-sensed (${charms.length} CHARMs detected)`)
  return null
}

/** Workshop – Configuring CHARM DSTs, Step 2 (pp 93, 96): the CHARM Properties General tab (slide 93). */
export function configureCharmSlot(
  ciocTag: string,
  slot: number,
  patch: Partial<Pick<CharmSlotConfig, 'functionality' | 'dst' | 'enabled' | 'description' | 'cablingId' | 'wiringDiagram' | 'hardwareType'>>
): string | null {
  const err = needConfigure(`Configure ${ciocTag} ${charmSlotName(slot)}`)
  if (err) return err
  const s = useStore.getState()
  const cioc = s.hardware.ciocs?.[ciocTag]
  const current = cioc?.charms.find(ch => ch.slot === slot)
  if (!cioc || !current) return `CHARM ${ciocTag}/${charmSlotName(slot)} does not exist`

  const functionality = patch.functionality ?? current.functionality
  const installed = installedCharmHardware(cioc, slot)
  let hardwareType: string
  if (patch.hardwareType !== undefined) {
    if (!charmHardware(patch.hardwareType)) return `${patch.hardwareType} is not a CHARM hardware type`
    if (!charmFunctionalities(patch.hardwareType).includes(functionality)) {
      return `${charmFunctionalityLabel(functionality)} is not a CHARM functionality of the ${patch.hardwareType}`
    }
    hardwareType = patch.hardwareType
  } else {
    const fits = (t: string | null): t is string => !!t && charmFunctionalities(t).includes(functionality)
    const configured = charmHardwareType(cioc, current)
    hardwareType = fits(configured) ? configured : fits(installed) ? installed : defaultCharmHardware(functionality)
  }
  const next: CharmSlotConfig = {
    ...current,
    ...patch,
    dst: (patch.dst ?? current.dst).trim(),
    description: (patch.description ?? current.description).trim(),
    cablingId: (patch.cablingId ?? current.cablingId).trim(),
    wiringDiagram: (patch.wiringDiagram ?? current.wiringDiagram ?? '').trim() || undefined,
    hardwareType: hardwareType === installed ? undefined : hardwareType,
    ...modifiedStamp()
  }
  if (next.functionality === 'Not Used' && patch.enabled === true) {
    return 'A Not Used CHARM slot cannot be enabled; choose a CHARM functionality first'
  }
  if (next.enabled && !next.dst) return 'An enabled CHARM requires a Device Tag'
  if (next.dst && !isValidDeltaVTag(next.dst)) {
    return 'Device Tag must use 1-16 characters with at least one letter, and only letters, digits, $, - or _'
  }
  if (next.enabled && next.dst) {
    const upper = next.dst.toUpperCase()
    const tradConflict = Object.values(s.hardware.traditionalCards ?? {}).some(card =>
      !card.charm && card.channels.some(ch => ch.dst.toUpperCase() === upper)
    )
    if (tradConflict) return `Device Tag ${next.dst} is already used on Traditional I/O (Traditional I/O and CHARM DST names cannot be the same)`
    const charmConflict = Object.values(s.hardware.ciocs ?? {}).some(other =>
      other.charms.some(ch => !(other.tag === ciocTag && ch.slot === slot) && ch.enabled && ch.dst.toUpperCase() === upper)
    )
    if (charmConflict) return `Device Tag ${next.dst} is already used on another CHARM`
  }

  useStore.setState(st => {
    const updated: CiocNode = { ...cioc, charms: cioc.charms.map(ch => (ch.slot === slot ? next : ch)) }
    const ciocs = { ...(st.hardware.ciocs ?? {}), [ciocTag]: updated }
    const traditionalCards = syncCharmTraditionalCards(st.hardware.traditionalCards, ciocs)
    return { hardware: { ...st.hardware, ciocs, traditionalCards }, rev: st.rev + 1 }
  })
  s.logEvent('CONFIGURE', ciocTag, `CHARM ${charmSlotName(slot)} configured: ${next.functionality}, DST=${next.dst || '(none)'}, enabled=${next.enabled}`)
  return null
}

/** Workshop – Configuring CHARM DSTs, Step 3 (pp 94, 96): assign all CHARMs of a CIOC to a commissioned controller. */
export function assignCiocToController(ciocTag: string, controllerTag: string): string | null {
  const err = needConfigure(`Assign CIOC ${ciocTag} to ${controllerTag}`)
  if (err) return err
  const s = useStore.getState()
  const cioc = s.hardware.ciocs?.[ciocTag]
  if (!cioc) return `CIOC ${ciocTag} does not exist`
  if (!cioc.commissioned) return `Commission CIOC ${ciocTag} before assigning it to a controller`
  const ctl = s.hardware.controllers[controllerTag]
  if (!ctl || !ctl.commissioned) return `Controller ${controllerTag} must be commissioned first`

  const stamp = modifiedStamp()
  const charms = cioc.charms.map(ch => {
    if (!ch.assignedController && cioc.assignedController === controllerTag) return ch
    const { assignedController: _individual, ...rest } = ch
    return { ...rest, ...stamp }
  })
  useStore.setState(st => {
    const ciocs = { ...(st.hardware.ciocs ?? {}), [ciocTag]: { ...cioc, assignedController: controllerTag, charms } }
    const traditionalCards = syncCharmTraditionalCards(st.hardware.traditionalCards, ciocs)
    return { hardware: { ...st.hardware, ciocs, traditionalCards }, rev: st.rev + 1 }
  })
  s.logEvent('CONFIGURE', ciocTag, `CIOC CHARMs assigned to controller ${controllerTag}`)
  return null
}

/** CHARM Properties > Assign Now... (slide 93): assign this one CHARM to a controller. */
export function assignCharmToController(ciocTag: string, slot: number, controllerTag: string): string | null {
  const err = needConfigure(`Assign ${ciocTag} ${charmSlotName(slot)} to ${controllerTag}`)
  if (err) return err
  const s = useStore.getState()
  const cioc = s.hardware.ciocs?.[ciocTag]
  const current = cioc?.charms.find(ch => ch.slot === slot)
  if (!cioc || !current) return `CHARM ${ciocTag}/${charmSlotName(slot)} does not exist`
  if (!cioc.commissioned) return `Commission CIOC ${ciocTag} before assigning its CHARMs`
  const ctl = s.hardware.controllers[controllerTag]
  if (!ctl || !ctl.commissioned) return `Controller ${controllerTag} must be commissioned first`

  const { assignedController: _previous, ...rest } = current
  const next: CharmSlotConfig = {
    ...rest,
    ...(controllerTag === cioc.assignedController ? {} : { assignedController: controllerTag }),
    ...modifiedStamp()
  }
  useStore.setState(st => {
    const ciocs = { ...(st.hardware.ciocs ?? {}), [ciocTag]: { ...cioc, charms: cioc.charms.map(ch => (ch.slot === slot ? next : ch)) } }
    const traditionalCards = syncCharmTraditionalCards(st.hardware.traditionalCards, ciocs)
    return { hardware: { ...st.hardware, ciocs, traditionalCards }, rev: st.rev + 1 }
  })
  s.logEvent('CONFIGURE', ciocTag, `CHARM ${charmSlotName(slot)} assigned to controller ${controllerTag}`)
  return null
}

const ioReferences = (hw: HardwareState): string[] => [
  ...Object.values(hw.discreteBindings ?? {}),
  ...Object.values(hw.discreteOutputBindings ?? {}),
  ...Object.values(hw.analogBindings ?? {}).flatMap(b => Object.values(b)),
  ...Object.values(hw.deviceBindings ?? {}).flatMap(b => Object.values(b))
].filter((d): d is string => typeof d === 'string' && d.length > 0)

/** Device Tags with their hardware path: named Traditional I/O channels and the CHARMs of commissioned CIOCs. */
function assignedDeviceTags(hw: HardwareState): { name: string; channel: string }[] {
  const out: { name: string; channel: string }[] = []
  for (const card of Object.values(hw.traditionalCards ?? {})) {
    if (card.charm || card.serial || card.fieldbus) continue
    for (const ch of card.channels) if (ch.dst) out.push({ name: ch.dst, channel: `${card.id}/CH${String(ch.channel).padStart(2, '0')}` })
  }
  for (const cioc of Object.values(hw.ciocs ?? {})) {
    if (!cioc.commissioned) continue
    for (const ch of cioc.charms) if (ch.dst) out.push({ name: ch.dst, channel: `${cioc.tag}/${charmSlotName(ch.slot)}` })
  }
  return out
}

/** Unassigned I/O References: Device Tags referenced by module I/O parameters that no channel or CHARM carries. */
export function unassignedIoReferences(hw: HardwareState): string[] {
  const assigned = new Set(assignedDeviceTags(hw).map(d => d.name.toUpperCase()))
  return [...new Set(ioReferences(hw))].filter(d => !assigned.has(d.toUpperCase())).sort((a, b) => a.localeCompare(b))
}

/** The Device Tag Browse list: Look in = Unassigned I/O References or All Device Tags (with each tag's channel). */
export function browseDeviceTags(hw: HardwareState, lookIn: 'unassigned' | 'all'): { name: string; channel: string }[] {
  const unassigned = unassignedIoReferences(hw).map(name => ({ name, channel: '' }))
  if (lookIn === 'unassigned') return unassigned
  return [...assignedDeviceTags(hw), ...unassigned].sort((a, b) => a.name.localeCompare(b.name) || a.channel.localeCompare(b.channel))
}

/** Verify every commissioned controller on the Control Network (p 100, p 104). */
export function verifyControlNetwork(): { controllers: string[]; results: Record<string, VerifyResult>; problems: string[] } {
  const hw = useStore.getState().hardware
  const controllers = Object.values(hw.controllers).filter(c => c.commissioned).map(c => c.tag)
  const results: Record<string, VerifyResult> = {}
  const problems: string[] = []
  for (const tag of controllers) {
    const r = verifyControllerConfig(tag)
    results[tag] = r
    for (const p of r.problems) problems.push(`${tag}: ${p}`)
  }
  return { controllers, results, problems }
}

/** Workshop – Download Control Network (pp 103-105): right-click Control Network -> Download -> Control Network. */
export function downloadControlNetwork(verified: boolean): { ok: true; controllers: string[]; items: DownloadItem[] } | { ok: false; error: string } {
  const err = needDownload('Download Control Network')
  if (err) return { ok: false, error: err }
  const s = useStore.getState()
  const commissioned = Object.values(s.hardware.controllers).filter(c => c.commissioned)
  if (!commissioned.length) return { ok: false, error: 'No commissioned controllers on the Control Network to download' }

  if (verified) {
    s.logEvent('CONFIGURE', 'Control Network', 'Control Network configuration verified before download')
  }
  const allItems: DownloadItem[] = [
    { label: 'Creating Log File', needed: true },
    { label: 'Performing Upload Checks', needed: true },
    { label: 'Performing Pre-download Checks', needed: true },
    { label: 'Performing Dependency Checks', needed: false },
    { label: 'Verifying Configuration', needed: verified },
    { label: 'Downloading workstation setup data (PROPLUS Alarms and Events)', needed: true }
  ]
  for (const c of commissioned) {
    const r = downloadControllerTotal(c.tag)
    if (!r.ok) return r
    const v = verifyControllerConfig(c.tag)
    allItems.push({ label: `Downloading controller ${c.tag} (${v.cards} I/O subsystem(s), ${v.dsts} DST(s))`, needed: true })
  }
  allItems.push({ label: 'Updating Download Status', needed: true })

  useStore.setState(st => {
    const ciocs = st.hardware.ciocs
      ? Object.fromEntries(Object.entries(st.hardware.ciocs).map(([k, cioc]) => [
          k,
          cioc.commissioned ? { ...cioc, downloadedConfig: ciocConfigSignature(cioc) } : cioc
        ]))
      : st.hardware.ciocs
    return { hardware: { ...st.hardware, ciocs }, rev: st.rev + 1 }
  })
  useStore.getState().logEvent('CONFIGURE', 'Control Network', `Control Network download complete (${commissioned.map(c => c.tag).join(', ')}${verified ? ', configuration verified' : ''})`)
  return { ok: true, controllers: commissioned.map(c => c.tag), items: allItems }
}
