import { useStore } from './store'
import { useSecurity } from './security'
import { useUi } from '../ui/uiStore'
import { isValidDeltaVTag } from './naming'
import { defaultCommissionProperties } from './commissioning'
import { downloadControllerTotal, verifyControllerConfig, type DownloadItem, type VerifyResult } from './controllerConfig'
import {
  isValidControllerTag,
  type CharmFunctionality,
  type CharmSlotConfig,
  type CiocNode
} from './hardware'
import type { TraditionalCard, TraditionalCardType } from './traditionalIo'

export const START_CIOC = 'CIOC-33343A'
export const COURSE_7009_START_CIOC = START_CIOC
export const COURSE_7009_START_CONTROLLER = 'CTLR-02F896'
export const charmSlotName = (slot: number): string => `CHM1-${String(slot).padStart(2, '0')}`

export function ciocConfigSignature(cioc: CiocNode): string {
  return JSON.stringify({
    assigned: cioc.assignedController,
    sensed: cioc.charmsSensed,
    charms: cioc.charms.map(c => [c.slot, c.functionality, c.dst, c.enabled, c.description, c.cablingId])
  })
}

export const ciocNeedsDownload = (cioc: CiocNode): boolean =>
  cioc.commissioned && cioc.downloadedConfig !== ciocConfigSignature(cioc)

/** Course 7009 Module 2 (p 96): physical CHARMs installed on the training CIOC baseplate. */
export const COURSE_7009_INSTALLED_CHARMS: { slot: number; functionality: CharmFunctionality }[] = [
  { slot: 1, functionality: 'Analog Input 4-20mA' },
  { slot: 2, functionality: 'Analog Output 4-20mA' },
  { slot: 3, functionality: 'Analog Input 4-20mA' },
  { slot: 4, functionality: 'Analog Output 4-20mA' },
  { slot: 5, functionality: 'Not Used' },
  { slot: 6, functionality: 'Not Used' },
  { slot: 7, functionality: 'Discrete Input' },
  { slot: 8, functionality: 'Discrete Output' },
  { slot: 9, functionality: 'Discrete Input' },
  { slot: 10, functionality: 'Discrete Output' }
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
    if (!cioc.commissioned || !cioc.assignedController) continue
    const byType: Record<TraditionalCardType, CharmSlotConfig[]> = { AI: [], AO: [], DI: [], DO: [] }
    for (const ch of cioc.charms) {
      const t = funcToType(ch.functionality)
      if (t && ch.enabled && ch.dst) byType[t].push(ch)
    }
    const types: TraditionalCardType[] = ['AI', 'AO', 'DI', 'DO']
    types.forEach((t, idx) => {
      if (!byType[t].length) return
      const id = `${cioc.assignedController}/CHARM_${cioc.tag}_${t}`
      const prevCard = cards?.[id]
      kept[id] = {
        id,
        controllerTag: cioc.assignedController!,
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
            bad: false
          }
        })
      }
    })
  }
  return kept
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

/** Workshop – Configuring CHARM DSTs, Step 1 (pp 92, 96): commission the CIOC on the I/O Network. */
export function commissionCioc(tag: string, name: string, description: string): string | null {
  const err = needConfigure(`Commission CIOC ${tag}`) ?? needDownload(`Commission CIOC ${tag}`)
  if (err) return err
  const s = useStore.getState()
  const cioc = s.hardware.ciocs?.[tag]
  if (!cioc) return `CIOC ${tag} does not exist`
  if (cioc.commissioned) return `CIOC ${tag} is already commissioned`
  const trimmed = name.trim()
  if (!isValidControllerTag(trimmed)) return 'CIOC name must have 1-16 characters with at least one letter, using only letters, digits, $, - or _'
  if (Object.keys(s.hardware.ciocs ?? {}).some(k => k !== tag && k.toLowerCase() === trimmed.toLowerCase())) {
    return `A CIOC named ${trimmed} already exists`
  }
  useStore.setState(st => {
    const ciocs = { ...(st.hardware.ciocs ?? {}) }
    delete ciocs[tag]
    ciocs[trimmed] = { ...cioc, tag: trimmed, description: description.trim(), commissioned: true }
    return { hardware: { ...st.hardware, ciocs }, rev: st.rev + 1 }
  })
  s.logEvent('CONFIGURE', trimmed, `CIOC commissioned on I/O Network${trimmed !== tag ? ` (renamed from ${tag})` : ''}`)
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
  const charms: CharmSlotConfig[] = cioc.installedCharms.map(inst => existingBySlot[inst.slot] ?? {
    slot: inst.slot,
    functionality: inst.functionality,
    dst: charmSlotName(inst.slot),
    enabled: inst.functionality !== 'Not Used',
    description: '',
    cablingId: ''
  })
  useStore.setState(st => {
    const ciocs = { ...(st.hardware.ciocs ?? {}), [tag]: { ...cioc, charmsSensed: true, charms } }
    const traditionalCards = syncCharmTraditionalCards(st.hardware.traditionalCards, ciocs)
    return { hardware: { ...st.hardware, ciocs, traditionalCards }, rev: st.rev + 1 }
  })
  s.logEvent('CONFIGURE', tag, `CIOC CHARMs auto-sensed (${charms.length} CHARMs detected)`)
  return null
}

/** Workshop – Configuring CHARM DSTs, Step 2 (pp 93, 96): edit a CHARM's functionality, Device Tag and Enable state. */
export function configureCharmSlot(
  ciocTag: string,
  slot: number,
  patch: Partial<Pick<CharmSlotConfig, 'functionality' | 'dst' | 'enabled' | 'description' | 'cablingId'>>
): string | null {
  const err = needConfigure(`Configure ${ciocTag} ${charmSlotName(slot)}`)
  if (err) return err
  const s = useStore.getState()
  const cioc = s.hardware.ciocs?.[ciocTag]
  const current = cioc?.charms.find(ch => ch.slot === slot)
  if (!cioc || !current) return `CHARM ${ciocTag}/${charmSlotName(slot)} does not exist`

  const next: CharmSlotConfig = {
    ...current,
    ...patch,
    dst: (patch.dst ?? current.dst).trim(),
    description: (patch.description ?? current.description).trim(),
    cablingId: (patch.cablingId ?? current.cablingId).trim()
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

  useStore.setState(st => {
    const ciocs = { ...(st.hardware.ciocs ?? {}), [ciocTag]: { ...cioc, assignedController: controllerTag } }
    const traditionalCards = syncCharmTraditionalCards(st.hardware.traditionalCards, ciocs)
    return { hardware: { ...st.hardware, ciocs, traditionalCards }, rev: st.rev + 1 }
  })
  s.logEvent('CONFIGURE', ciocTag, `CIOC CHARMs assigned to controller ${controllerTag}`)
  return null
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
