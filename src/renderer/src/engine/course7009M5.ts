import { useStore } from './store'
import { useSecurity } from './security'
import { useLibrary } from './libraryStore'
import { useDv09Cm, setCmsPatch, log } from './dv09Cm'
import { controllerConfigSignature } from './controllerConfig'
import { controllerIsDown } from './hardware'
import { describeColdRestart } from './coldRestart'
import { executeStandaloneAo } from './standaloneAo'

// Course 7009 Module 5 (Cold Restart, PDF pages 225-237), workshop "Controller Cold Restart" (pp 233-236).
//  - Step 1: CTLR > Properties > Controller tab > Cold Restart (Course7009ControllerProps, already built in Module 2).
//  - Step 2: CTLR > Download > Changed Setup Data sends only the controller setup data (cold restart, redundancy, alarms, time sync).
//    The cold restart time the controller acts on is the one in its memory, i.e. the last downloaded value.
//  - Steps 3 and 8: Physical Network > Power Loss / Restore Power. When power returns within the downloaded time the controller
//    commissions and downloads itself from cold restart memory. Module parameters then come back with their configured value,
//    unless the module has "Restore parameter values after restart" AND the parameter has "Restore parameter value after restart",
//    in which case the value saved in non-volatile memory (NVM) at the power loss is restored (slide 231).
//  - Steps 4-5: LEVEL-101 Properties > General (Course7009ControlStudio ModulePropsDialog) and CAS_SP Properties (Course7009AnalogStudio).
// Only Class 7009 calls these functions; the shared store keeps its DV-09 / 7016 behavior.

const SETUP_KEYS = ['cold', 'redundant', 'network', 'alarms', 'sync'] as const

const parse = (text: string | undefined): Record<string, unknown> | null => {
  try { return text ? (JSON.parse(text) as Record<string, unknown>) : null } catch { return null }
}

function needKey(lock: 'CAN_CONFIGURE' | 'CAN_DOWNLOAD' | 'DIAGNOSTIC', action: string): string | null {
  const sec = useSecurity.getState()
  if (sec.locked) return 'Workstation is locked (FlexLock)'
  if (sec.requireLock(lock, action)) return null
  return lock === 'CAN_CONFIGURE' ? 'Requires the Can Configure key' : lock === 'CAN_DOWNLOAD' ? 'Requires the Can Download key' : 'Requires the Diagnostic key'
}

/** The cold restart time in the controller's memory: what the last (total or setup data) download sent. */
export function downloadedColdRestartMinutes(tag: string): number {
  const c = useStore.getState().hardware.controllers[tag]
  if (!c) return 0
  const cold = parse(c.downloadedConfig)?.cold
  return typeof cold === 'number' ? cold : c.trackDownload ? 0 : c.coldRestartMinutes
}

/** True when only controller setup data (not I/O) differs from what the controller has. */
export function setupDataPending(tag: string): boolean {
  const s = useStore.getState()
  const c = s.hardware.controllers[tag]
  const before = parse(c?.downloadedConfig)
  if (!c || !before) return false
  const now = parse(controllerConfigSignature(c, s.hardware))!
  return SETUP_KEYS.some(k => JSON.stringify(before[k]) !== JSON.stringify(now[k]))
}

/** CTLR > Download > Changed Setup Data (Step 2): sends the controller setup data only. Returns the download log or an error. */
export function downloadChangedSetupData7009(tag: string): { ok: true; log: string[] } | { ok: false; error: string } {
  const s = useStore.getState()
  const c = s.hardware.controllers[tag]
  if (!c) return { ok: false, error: `Controller ${tag} does not exist` }
  if (!c.commissioned) return { ok: false, error: `Controller ${tag} is not commissioned: commission it before downloading` }
  if (controllerIsDown(c)) return { ok: false, error: `Controller ${tag} is not communicating` }
  const before = parse(c.downloadedConfig)
  if (!before) return { ok: false, error: `${tag} has no configuration yet. Use Download > Controller (a total download) first.` }
  const now = parse(controllerConfigSignature(c, s.hardware))!
  const other = Object.keys({ ...before, ...now }).filter(k => !(SETUP_KEYS as readonly string[]).includes(k) && JSON.stringify(before[k]) !== JSON.stringify(now[k]))
  if (other.length) return { ok: false, error: `The I/O configuration of ${tag} has also changed. Changed Setup Data sends only the controller setup data; use Download > Controller instead.` }
  const err = needKey('CAN_DOWNLOAD', `Download Changed Setup Data ${tag}`)
  if (err) return { ok: false, error: err }
  const signature = controllerConfigSignature(c, s.hardware)
  useStore.setState(st => ({ hardware: { ...st.hardware, controllers: { ...st.hardware.controllers, [tag]: { ...st.hardware.controllers[tag], downloadedConfig: signature, downloadedAt: st.time } } }, rev: st.rev + 1 }))
  const cold = describeColdRestart(c.coldRestartMinutes)
  s.logEvent('CONFIGURE', tag, `Changed Setup Data downloaded to ${tag} (cold restart: ${cold})`)
  return { ok: true, log: [`Downloading changed setup data to ${tag}`, `${tag}: cold restart ${cold}`, `${tag}: download complete, 0 error(s)`] }
}

// NVM: the parameter values a controller holds in non-volatile memory, captured when its power is removed.
const nvm = new Map<string, Record<string, Record<string, number>>>()

const modulesOn = (tag: string): string[] => Object.entries(useLibrary.getState().assignments).filter(([, c]) => c === tag).map(([m]) => m)

/** Physical Network > Power Loss (Steps 3 and 8): remove power from the controller. */
export function removeControllerPower7009(tag: string): string | null {
  const s = useStore.getState()
  const saved: Record<string, Record<string, number>> = {}
  for (const m of modulesOn(tag)) {
    const mod = s.modules[m]
    if (mod?.type === 'AO') saved[m] = Object.fromEntries(Object.entries(mod.parameters).map(([k, p]) => [k, p.value]))
  }
  if (!s.simulateControllerPowerLoss(tag)) return useSecurity.getState().lastDenied ?? `Power could not be removed from ${tag}. Check the controller state and your Diagnostic key.`
  nvm.set(tag, saved)
  const assigned = modulesOn(tag)
  useStore.setState(st => ({
    modules: Object.fromEntries(Object.entries(st.modules).map(([k, mod]) => {
      if (!assigned.includes(k)) return [k, mod]
      if (mod.type === 'AO') return [k, { ...mod, bad: true, actualMode: 'OOS' }]
      if (mod.type === 'AI') return [k, { ...mod, pvBad: true }]
      return [k, mod]
    })),
    rev: st.rev + 1
  }))
  return null
}

/** Physical Network > Restore Power: the controller cold restarts when power returns within the downloaded cold restart time. */
export function restoreControllerPower7009(tag: string, opts?: { outageMinutes?: number }): string | null {
  const s = useStore.getState()
  const coldRestartMinutes = downloadedColdRestartMinutes(tag)
  if (!s.restoreControllerPower(tag, { coldRestartMinutes, outageMinutes: opts?.outageMinutes })) {
    return useSecurity.getState().lastDenied ?? `Power could not be restored to ${tag}.`
  }
  const after = useStore.getState()
  const restarted = !!after.hardware.controllers[tag]?.lastRestoration?.coldRestart
  const memory = nvm.get(tag) ?? {}
  nvm.delete(tag)
  const tags = modulesOn(tag)
  if (!restarted) {
    useStore.setState(st => ({
      modules: Object.fromEntries(Object.entries(st.modules).map(([k, m]) => {
        if (!tags.includes(k)) return [k, m]
        if (m.type === 'AO') return [k, { ...m, downloaded: false, bad: true, actualMode: 'OOS' }]
        if (m.type === 'AI') return [k, { ...m, downloaded: false, pvBad: true }]
        return [k, { ...m, downloaded: false }]
      })),
      hardware: { ...st.hardware, controllers: { ...st.hardware.controllers, [tag]: { ...st.hardware.controllers[tag], downloadedConfig: undefined } } },
      rev: st.rev + 1
    }))
    for (const m of tags) log(m, `${m} lost its configuration: ${tag} did not cold restart; commission and download ${tag} again`, 'DIAGNOSTIC')
    return null
  }
  useStore.setState(st => ({
    modules: Object.fromEntries(Object.entries(st.modules).map(([k, m]) => {
      if (!tags.includes(k)) return [k, m]
      if (m.type === 'AI' && m.downloaded !== false) return [k, { ...m, pvBad: false }]
      return [k, m]
    })),
    rev: st.rev + 1
  }))
  for (const m of tags) {
    const mod = useStore.getState().modules[m]
    const deployed = parse(useDv09Cm.getState().cms[m]?.deployed)?.ext as { restore?: boolean; params?: { name: string; restore?: boolean; value?: number }[] } | null | undefined
    if (mod?.type !== 'AO') continue
    if (mod.downloaded === false) continue
    const parameters = { ...mod.parameters }
    for (const p of deployed?.params ?? []) {
      if (!parameters[p.name]) continue
      const keep = !!deployed?.restore && !!p.restore && memory[m]?.[p.name] !== undefined
      const value = keep ? memory[m][p.name] : p.value ?? 0
      parameters[p.name] = { ...parameters[p.name], value }
      log(m, keep
        ? `${m}/${p.name} restored to ${value} from NVM after the cold restart of ${tag}`
        : `${m}/${p.name} = ${value} (configured value) after the cold restart of ${tag}; ${!deployed?.restore ? 'module Restore parameter values after restart is off' : 'parameter Restore parameter value after restart is off'}`, 'DIAGNOSTIC')
    }
    const nextMod = { ...mod, parameters }
    executeStandaloneAo(nextMod, false)
    useStore.setState(st => ({ modules: { ...st.modules, [m]: nextMod }, rev: st.rev + 1 }))
  }
  return null
}

/** CAS_SP Properties (Step 5, slide 235): Restore parameter value after restart and the configured Value. */
export function setInputParameterProps(tag: string, name: string, props: { restore: boolean; value: number }): string | null {
  const cm = useDv09Cm.getState().cms[tag]
  const p = cm?.params?.find(x => x.name === name)
  if (!cm || !p) return `${name} is not a parameter of ${tag}`
  if (!Number.isFinite(props.value)) return 'Value must be a number.'
  const err = needKey('CAN_CONFIGURE', `Configure ${tag}/${name}`)
  if (err) return err
  setCmsPatch(tag, { params: cm.params!.map(x => (x.name === name ? { ...x, restore: props.restore, value: props.value } : x)) })
  log(tag, `${name} properties: Restore parameter value after restart ${props.restore ? 'on' : 'off'}, value ${props.value}`)
  return null
}
