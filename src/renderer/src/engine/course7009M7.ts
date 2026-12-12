import { useStore } from './store'
import { useSecurity, requireUnlockedKey } from './security'
import { useDv09Cm } from './dv09Cm'
import { uploadDifferences, uploadParameters } from './dv09Loops'
import { useFlowColors } from './flowColorStore'
import { flowTableError, type FlowCondition } from './pictureFlow'
import { usePictures } from './pictureStore'
import { totalCapacity, useLicensing } from './licensing'
import { findDst, traditionalChannels, type TraditionalCardType } from './traditionalIo'
import { charmController, type HardwareState } from './hardware'
import { charmSlotName } from './course7009M2'
import type { AnyModule, PidModule } from './types'

// Course 7009 Module 7 (DeltaV Regulatory Control, PDF pp. 259-294):
// - Setup > Licenses > I/O License Demand... (pp. 263, 272, 275)
// - PID_LOOP FIC-102 (pp. 270-279) & Upload Parameter Changes (pp. 280-287)
// - Optional Workshop 1: Tune FIC-102 with 2.6 s input FILTER & DeltaV Tune (pp. 288-289)
// - Optional Workshop 2: Global User Threshold Table flow_color (pp. 290-291)
// - Optional Workshop 3: Mode not Normal (ISAN red flash / invisible, pp. 292-293)

export interface IoLicenseDemandDetail {
  cardLabel: string
  controller: string
  type: TraditionalCardType
  channel: string
  parameter: string
  moduleRef: string
  dst: string
}

export interface IoLicenseDemandReport7009 {
  capacity: Record<TraditionalCardType, number>
  configured: Record<TraditionalCardType, number>
  difference: Record<TraditionalCardType, number>
  details: IoLicenseDemandDetail[]
}

const CARD_DESC: Record<TraditionalCardType, string> = {
  AI: 'AI Card, 8 Ch., 4-20 mA, HART, S Series',
  AO: 'AO Card, 8 Ch., 4-20 mA, HART, S Series',
  DI: 'DI Card, 8 Ch., 24 VDC, Isolated, S Series',
  DO: 'DO Card, 8 Ch., 24VDC, High Side, S Series'
}

const PARAM_BY_TYPE: Record<TraditionalCardType, string> = {
  AI: 'FIELD_VAL_PCT',
  AO: 'OUT',
  DI: 'FIELD_VAL_D',
  DO: 'OUT_D'
}

/** Computes the exact I/O License Demand summary & hierarchical detail rows (Slide 263), including composite DO1 & CHARMs. */
export function ioLicenseDemand7009(
  hw: HardwareState = useStore.getState().hardware,
  modules: Record<string, AnyModule> = useStore.getState().modules
): IoLicenseDemandReport7009 {
  const cap = totalCapacity(useLicensing.getState().files)
  const dstInfo = new Map<string, { controller: string; cardLabel: string; channel: string; type: TraditionalCardType }>()

  for (const { card, channel } of traditionalChannels(hw)) {
    if (!channel.dst) continue
    if (card.charm) continue
    const cardCode = card.id.includes('/') ? card.id.split('/')[1] : card.id
    dstInfo.set(channel.dst.toUpperCase(), {
      controller: card.controllerTag,
      cardLabel: `${cardCode} (${CARD_DESC[card.type]})`,
      channel: `CH${String(channel.channel).padStart(2, '0')}`,
      type: card.type
    })
  }

  for (const cioc of Object.values(hw.ciocs ?? {})) {
    if (!cioc.commissioned) continue
    for (const ch of cioc.charms) {
      if (!ch.enabled || !ch.dst) continue
      const type: TraditionalCardType | null =
        ch.functionality === 'Analog Input 4-20mA' ? 'AI' :
        ch.functionality === 'Analog Output 4-20mA' ? 'AO' :
        ch.functionality === 'Discrete Input' ? 'DI' :
        ch.functionality === 'Discrete Output' ? 'DO' : null
      const ctl = charmController(cioc, ch)
      if (!type || !ctl) continue
      dstInfo.set(ch.dst.toUpperCase(), {
        controller: ctl,
        cardLabel: `${cioc.tag} (Electronic Marshalling CHARMs)`,
        channel: charmSlotName(ch.slot),
        type
      })
    }
  }

  const refsByDst = new Map<string, string[]>()
  const addRef = (dst: string | undefined, ref: string): void => {
    if (!dst) return
    const key = dst.toUpperCase()
    if (!dstInfo.has(key)) return
    const list = refsByDst.get(key) ?? []
    if (!list.includes(ref)) list.push(ref)
    refsByDst.set(key, list)
  }

  for (const [tag, dst] of Object.entries(hw.discreteBindings ?? {})) {
    const m = modules[tag]
    if (!m) continue
    addRef(dst, m.type === 'DO' ? `${tag}/DO1/IO_OUT` : `${tag}/DI1/IO_IN`)
  }
  for (const [tag, dst] of Object.entries(hw.discreteOutputBindings ?? {})) {
    if (modules[tag]) addRef(dst, `${tag}/DO1/IO_OUT`)
  }
  for (const [tag, b] of Object.entries(hw.deviceBindings ?? {})) {
    if (!modules[tag]) continue
    addRef(b.input, `${tag}/DC1/IO_IN_1`)
    addRef(b.output, `${tag}/DC1/IO_OUT_1`)
  }
  for (const [tag, b] of Object.entries(hw.analogBindings ?? {})) {
    const m = modules[tag]
    if (!m) continue
    const inBlock = m.type === 'PID' ? 'PID1/IO_IN' : 'AI1/IO_IN'
    const outBlock = m.type === 'PID' ? 'PID1/IO_OUT' : 'AO1/IO_OUT'
    addRef(b.input, `${tag}/${inBlock}`)
    addRef(b.output, `${tag}/${outBlock}`)
    addRef(b.output2, `${tag}/PID1/IO_OUT_2`)
  }

  const configured: Record<TraditionalCardType, number> = { DI: 0, DO: 0, AI: 0, AO: 0 }
  const details: IoLicenseDemandDetail[] = []
  for (const [dstKey, refs] of refsByDst.entries()) {
    const info = dstInfo.get(dstKey)!
    configured[info.type] += 1
    details.push({
      cardLabel: info.cardLabel,
      controller: info.controller,
      type: info.type,
      channel: info.channel,
      parameter: PARAM_BY_TYPE[info.type],
      moduleRef: refs.join(', '),
      dst: dstKey
    })
  }
  details.sort((a, b) => a.cardLabel.localeCompare(b.cardLabel) || a.channel.localeCompare(b.channel))

  const difference: Record<TraditionalCardType, number> = {
    DI: cap.DI - configured.DI,
    DO: cap.DO - configured.DO,
    AI: cap.AI - configured.AI,
    AO: cap.AO - configured.AO
  }
  return { capacity: cap, configured, difference, details }
}

/** Records that Setup > Licenses > I/O License Demand... was opened in DeltaV Explorer (Steps 1-3 & 12-14). */
export function viewIoLicenseDemand7009(): IoLicenseDemandReport7009 {
  const report = ioLicenseDemand7009()
  const c = report.configured
  useStore.getState().logEvent(
    'DIAGNOSTIC',
    'LICENSES',
    `I/O License Demand viewed: DI ${c.DI}, DO ${c.DO}, AI ${c.AI}, AO ${c.AO}`
  )
  return report
}

/** Reads the configured & deployed input FILTER time constant (seconds) on an AI channel or CHARM DST (e.g. FT-2 / FT-2C). */
export function channelInputFilterOf7009(hw: HardwareState, dst: string): {
  cardId: string
  channel: number
  configured: number
  deployed: number
} | null {
  const found = findDst(hw, dst.trim().toUpperCase())
  if (!found || found.card.type !== 'AI') return null
  return {
    cardId: found.card.id,
    channel: found.channel.channel,
    configured: found.channel.configuredFilterSeconds ?? found.channel.filterSeconds ?? 0,
    deployed: found.channel.filterSeconds ?? 0
  }
}

/** Optional Workshop 1 (p. 289): configure FILTER (seconds, e.g. 2.6 s) on an AI channel or CHARM without triggering browser alerts. */
export function setChannelInputFilter7009(dst: string, seconds: number): string | null {
  if (!Number.isFinite(seconds) || seconds < 0 || seconds > 60) {
    return 'Input FILTER time constant must be a number from 0 to 60 seconds.'
  }
  const s = useStore.getState()
  const found = findDst(s.hardware, dst.trim().toUpperCase())
  if (!found || found.card.type !== 'AI') {
    return `AI channel or CHARM "${dst}" was not found.`
  }
  if (!requireUnlockedKey('CAN_CONFIGURE', `Configure input FILTER on ${found.channel.dst}`)) {
    return useSecurity.getState().lastDenied ?? 'Requires the Can Configure key.'
  }
  const ok = s.configureInputFilter(found.card.id, found.channel.channel, seconds)
  if (!ok) return 'Input FILTER could not be updated.'
  return null
}

/** Download an I/O card (or CHARM mirror card) after changing channel FILTER in Explorer (Optional Workshop 1, p. 289). */
export function downloadChannelCard7009(cardId: string): string | null {
  const s = useStore.getState()
  const card = s.hardware.traditionalCards?.[cardId]
  if (!card) return `Card "${cardId}" was not found.`
  const ctl = s.hardware.controllers[card.controllerTag]
  if (!ctl || !ctl.commissioned) return `Controller ${card.controllerTag} is not commissioned.`
  if (!requireUnlockedKey('CAN_DOWNLOAD', `Download I/O card ${cardId}`)) {
    return useSecurity.getState().lastDenied ?? 'Requires the Can Download key.'
  }
  const ok = card.type === 'AI' ? s.downloadInputFilters(cardId) : true
  if (ok) s.logEvent('CONFIGURE', cardId, `Card ${card.slot} downloaded`)
  return ok ? null : `Card ${cardId} could not be downloaded.`
}

export interface UploadRow7009 {
  key: string
  nodeName: string
  moduleTag: string
  parameterPath: string
  fieldName: string
  operatorChangeValue: string
  onlineValue: string
  userName: string
  lock: string
}

/** Builds the rows of the Class 7009 Upload dialog (Slides 281, 283, 285). */
export function uploadRows7009(tag: string): UploadRow7009[] {
  const s = useStore.getState()
  const m = s.modules[tag]
  const cm = useDv09Cm.getState().cms[tag]
  if (!m || !cm || !('downloaded' in m) || !m.downloaded) return []
  const user = (useSecurity.getState().currentUser || 'ADMIN123').toUpperCase()
  const ctl = Object.values(s.hardware.controllers).find(c => c.commissioned)?.tag ?? 'CTLR'
  const rows: UploadRow7009[] = []
  if (m.type === 'PID') {
    const p = m as PidModule
    for (const d of uploadDifferences(tag)) {
      rows.push({
        key: d.name,
        nodeName: ctl,
        moduleTag: tag,
        parameterPath: `PID1/${d.name}`,
        fieldName: 'CV',
        operatorChangeValue: String(d.online),
        onlineValue: String(d.online),
        userName: user,
        lock: 'Tuning'
      })
    }
    if (p.sp !== 0) {
      rows.push({
        key: 'SP',
        nodeName: ctl,
        moduleTag: tag,
        parameterPath: 'PID1/SP',
        fieldName: 'CV',
        operatorChangeValue: String(Number(p.sp.toFixed(2))),
        onlineValue: String(Number(p.sp.toFixed(2))),
        userName: user,
        lock: 'Control'
      })
    }
    if (Math.round(p.out * 10) !== 0) {
      rows.push({
        key: 'OUT',
        nodeName: ctl,
        moduleTag: tag,
        parameterPath: 'PID1/OUT',
        fieldName: 'CV',
        operatorChangeValue: String(Number(p.out.toFixed(2))),
        onlineValue: String(Number(p.out.toFixed(3))),
        userName: user,
        lock: 'Control'
      })
    }
  }
  return rows
}

/** Writes selected online PID parameters back to the configuration database (Slides 281-286). */
export function uploadParameters7009(tag: string, selectedKeys: string[]): { ok: true; log: string[] } | { ok: false; error: string } {
  const rows = uploadRows7009(tag)
  const tuningKeys = selectedKeys.filter(k => k === 'GAIN' || k === 'RESET' || k === 'RATE')
  const err = uploadParameters(tag, tuningKeys)
  if (err) return { ok: false, error: err }
  const pickedRows = rows.filter(r => selectedKeys.includes(r.key))
  const log = [
    'Getting recorded parameter changes from the online system ...',
    `Start upload ${tag}`,
    ...pickedRows.map(r => `${r.parameterPath}.${r.fieldName} ${r.onlineValue}`),
    `Finish ${tag}`,
    'Upload complete'
  ]
  return { ok: true, log }
}

/** Optional Workshop 2 (pp. 290-291): create or update a Global User Threshold Table (e.g. flow_color) without browser alerts. */
export function saveGlobalFlowTable7009(name: string, flowColor: string, noFlowColor: string): string | null {
  const trimmed = name.trim()
  const candidate = { name: trimmed, flowColor, noFlowColor }
  const err = flowTableError(candidate)
  if (err) return err
  if (!requireUnlockedKey('CAN_CONFIGURE', `Configure threshold table ${trimmed}`)) {
    return useSecurity.getState().lastDenied ?? 'Requires the Can Configure key.'
  }
  const existed = !!useFlowColors.getState().tables[trimmed]
  const prev = useFlowColors.getState().tables[trimmed]
  const ok = useFlowColors.getState().applyTable(candidate)
  if (!ok) return 'Threshold table could not be saved.'
  useStore.getState().logEvent(
    'CONFIGURE',
    trimmed,
    existed && prev && prev.flowColor !== flowColor
      ? `Global threshold table ${trimmed} updated: flow=${flowColor}, noFlow=${noFlowColor}`
      : `Global threshold table ${trimmed} created: flow=${flowColor}, noFlow=${noFlowColor}`
  )
  return null
}

/** Default flow condition for a picture element when linking it to a Global Threshold Table (e.g. flow_color). */
export function defaultFlowConditions7009(
  tag: string | undefined,
  dynamoSet: string | undefined,
  modules: Record<string, AnyModule>
): FlowCondition[] {
  if (tag && modules[tag]?.type === 'PID') return [{ tag, path: 'PID1/OUT', greaterThan: 0 }]
  if (tag && (modules[tag]?.type === 'MOTOR' || modules[tag]?.type === 'VALVE' || modules[tag]?.type === 'DI' || modules[tag]?.type === 'DO')) {
    return [{ tag, path: 'STATE', greaterThan: 0 }]
  }
  if (dynamoSet === 'VALVE14' && modules['FIC-102']?.type === 'PID') return [{ tag: 'FIC-102', path: 'PID1/OUT', greaterThan: 0 }]
  if (dynamoSet === 'PUMPS_ANIM' && modules['MTR-102']) return [{ tag: 'MTR-102', path: 'STATE', greaterThan: 0 }]
  if (dynamoSet === 'VALVE12' && modules['XV-101']) return [{ tag: 'XV-101', path: 'STATE', greaterThan: 0 }]
  const conds: FlowCondition[] = []
  if (modules['MTR-102']) conds.push({ tag: 'MTR-102', path: 'STATE', greaterThan: 0 })
  if (modules['XV-101']) conds.push({ tag: 'XV-101', path: 'STATE', greaterThan: 0 })
  if (modules['FIC-102']?.type === 'PID') conds.push({ tag: 'FIC-102', path: 'PID1/OUT', greaterThan: 0 })
  if (conds.length) return conds
  const first = Object.values(modules)[0]
  return first ? [{ tag: first.tag, path: first.type === 'PID' ? 'PID1/OUT' : 'STATE', greaterThan: 0 }] : []
}

/** Links a Line (pipe), PumpAnimC1, Valve12, or Valve14 on a picture to a Global User Threshold Table (Optional Workshop 2, p. 291). */
export function applyFlowTableToObject7009(pic: string, elementId: string, tableName: string, customConditions?: FlowCondition[]): string | null {
  const key = pic.trim().toUpperCase()
  const p = usePictures.getState().pictures[key]
  const el = p?.elements.find(e => e.id === elementId)
  if (!p || !el) return 'Select a pipe/line, pump, or valve on the picture first.'
  const tbl = useFlowColors.getState().tables[tableName]
  if (!tbl) return `Global threshold table "${tableName}" does not exist. Create it under Globals > User first.`
  const modules = useStore.getState().modules
  const conditions = customConditions?.length ? customConditions : defaultFlowConditions7009(el.tag, el.dynamoSet, modules)
  if (!conditions.length) return 'Download at least one process module before linking a flow threshold table.'
  if (!requireUnlockedKey('CAN_CONFIGURE', `Link ${tableName} on ${key}`)) {
    return useSecurity.getState().lastDenied ?? 'Requires the Can Configure key.'
  }
  const ok = usePictures.getState().configureDynamics(key, elementId, {
    flowAnimation: { table: tableName, conditions }
  })
  if (!ok) return 'Could not link the global threshold table to this object.'
  useStore.getState().logEvent('CONFIGURE', key, `Object ${el.dynamoSet ?? el.type} linked to global threshold table ${tableName}`)
  return null
}

/** Step 23 (p. 278): draw a horizontal or vertical connecting Line (`pipe` element) on the picture without browser alerts. */
export function addLine7009(pic: string, x1: number, y1: number, x2: number, y2: number): string | null {
  const key = pic.trim().toUpperCase()
  const p = usePictures.getState().pictures[key]
  if (!p) return `Picture ${pic} is not open.`
  if (!requireUnlockedKey('CAN_CONFIGURE', `Draw line on ${key}`)) {
    return useSecurity.getState().lastDenied ?? 'Requires the Can Configure key.'
  }
  const dx = Math.abs(x2 - x1)
  const dy = Math.abs(y2 - y1)
  const horizontal = dx >= dy
  const x = Math.max(0, Math.round(Math.min(x1, x2)))
  const y = Math.max(0, Math.round(Math.min(y1, y2)))
  const width = horizontal ? Math.max(24, Math.round(dx || 90)) : 10
  const height = horizontal ? 10 : Math.max(24, Math.round(dy || 70))
  usePictures.getState().addElement(key, { type: 'pipe', x, y, width, height })
  useStore.getState().logEvent('CONFIGURE', key, `Line (${width}x${height}) added at (${x}, ${y})`)
  return null
}

/** Steps 18-20 (pp. 276-277): configure Valve14 ForegroundColor animation (DVSYS.FIC-102/PID1/OUT.F_CV >= 1, 0 -> Blank1, 1 -> UDF112). */
export function setValve14ColorAnimation7009(
  pic: string,
  elementId: string,
  opts: { dataSource: string; color0Hex: string; color0Label: string; color1Hex: string; color1Label: string }
): string | null {
  const key = pic.trim().toUpperCase()
  const p = usePictures.getState().pictures[key]
  const el = p?.elements.find(e => e.id === elementId)
  if (!p || !el || el.type !== 'dynamo') return 'Select the Valve14 dynamo first.'
  const ds = opts.dataSource.trim()
  const m = /^(?:DVSYS\.)?([A-Za-z0-9_-]+)\/(?:PID1|AO1)\/OUT(?:\.F_CV|\.CV)?(?:\s*(?:>=|>)\s*([0-9.]+))?$/i.exec(ds)
  if (!m) {
    return 'Enter Data Source DVSYS.FIC-102/PID1/OUT.F_CV >= 1 (or <MODULE>/PID1/OUT.F_CV >= 1).'
  }
  const modTag = m[1].toUpperCase()
  const mod = useStore.getState().modules[modTag]
  if (!mod || (mod.type !== 'PID' && mod.type !== 'AO')) {
    return `Module "${modTag}" does not exist or is not a regulatory control module.`
  }
  if (!/^#[0-9a-f]{6}$/i.test(opts.color0Hex) || !/^#[0-9a-f]{6}$/i.test(opts.color1Hex)) {
    return 'Select colors for both 0 (False) and 1 (True).'
  }
  if (!requireUnlockedKey('CAN_CONFIGURE', `Animate Valve14 color on ${key}`)) {
    return useSecurity.getState().lastDenied ?? 'Requires the Can Configure key.'
  }
  const ok = usePictures.getState().configureDynamics(key, elementId, {
    tag: modTag,
    dynamoColors: { inactive: opts.color0Hex, active: opts.color1Hex },
    flowAnimation: undefined
  })
  if (!ok) return 'Valve14 color animation could not be saved.'
  useStore.getState().logEvent(
    'CONFIGURE',
    key,
    `Valve14 color animated by ${ds}: 0=${opts.color0Hex} (${opts.color0Label}), 1=${opts.color1Hex} (${opts.color1Label})`
  )
  return null
}

/** Optional Workshop 3 (pp. 292-293): animate MODE.A_ACTUAL datalink with ISAN (flashes red when not AUTO, invisible when AUTO). */
export function setModeNotNormalAnimation7009(pic: string, elementId: string, expression: string): string | null {
  const key = pic.trim().toUpperCase()
  const p = usePictures.getState().pictures[key]
  const el = p?.elements.find(e => e.id === elementId)
  if (!p || !el || el.type !== 'datalink') return 'Select the MODE.A_ACTUAL datalink first.'
  if (!/MODE\.A_ACTUAL/i.test(el.path ?? '')) {
    return 'Mode not Normal animation requires a MODE.A_ACTUAL datalink (e.g. DVSYS.FIC-102/PID1/MODE.A_ACTUAL).'
  }
  const expr = expression.trim()
  if (!/ISAN/i.test(expr)) {
    return 'Use the ISAN (Is Actual Normal) field in the animation expression, e.g. DVSYS.FIC-102/PID1/MODE.F_ISAN = 0.'
  }
  if (!requireUnlockedKey('CAN_CONFIGURE', `Configure ISAN animation on ${key}`)) {
    return useSecurity.getState().lastDenied ?? 'Requires the Can Configure key.'
  }
  const ok = usePictures.getState().configureDynamics(key, elementId, {
    flashWhenNotNormal: true
  })
  if (!ok) return 'Could not apply Mode not Normal animation.'
  useStore.getState().logEvent('CONFIGURE', key, `MODE.A_ACTUAL ISAN animation applied (${expr}): flash red when not normal, invisible when normal`)
  return null
}
