import { useStore } from './store'
import { useSecurity } from './security'
import { isValidDeltaVTag } from './naming'
import { cloneNamedSet, namedSetError, type NamedSetDefinition } from './namedSets'
import { useDv09Cm, fail, log, nameInUse, patchModule, setCmsPatch, type Dv09Cm } from './dv09Cm'
import { controllerIsDown } from './hardware'
import type { MotorModule, ValveModule } from './types'

// Course 7009 Module 6 (DeltaV Motor Control, PDF pp. 238-258):
// - Standard read-only DeltaV Named Sets (mtr2-sp, mtr2-pv, vlvnc, vlvnc-pv) shown in Explorer > Setup > Named Sets
//   and in DC1 SP_D / PV_D Properties Browse (pp. 244-245), plus Copy/Paste into 4-entry custom Named Sets (p. 257).
// - VLVNC-11 module template (Library > ModuleTemplates > Valves-NormallyClosed > VLVNC-11) for Optional Workshop XV-OPTION.
// - DC1 custom SP_D / PV_D Named Set bindings and SIMULATE_D support (for CHARM configurations without spare DI/DO slots).

export const VLVNC11 = 'VLVNC-11'

export const BUILTIN_7009_NAMED_SETS: Record<string, NamedSetDefinition> = {
  'mtr2-sp': {
    name: 'mtr2-sp',
    description: 'Command state names for two-state motor modules',
    entries: [
      { name: 'STOP', value: 0, visible: true, userSelectable: true },
      { name: 'START', value: 1, visible: true, userSelectable: true },
      { name: 'not used 1', value: 2, visible: false, userSelectable: false },
      { name: 'not used 2', value: 255, visible: false, userSelectable: false }
    ]
  },
  'mtr2-pv': {
    name: 'mtr2-pv',
    description: 'Feedback state names for two-state motor modules',
    entries: [
      { name: 'STOPPED', value: 0, visible: true, userSelectable: true },
      { name: 'RUNNING', value: 1, visible: true, userSelectable: true },
      { name: 'not used 1', value: 2, visible: false, userSelectable: false },
      { name: 'not used 2', value: 255, visible: false, userSelectable: false }
    ]
  },
  vlvnc: {
    name: 'vlvnc',
    description: 'Command state names for normally-closed valve modules',
    entries: [
      { name: 'CLOSE', value: 0, visible: true, userSelectable: true },
      { name: 'OPEN', value: 1, visible: true, userSelectable: true },
      { name: 'not used 1', value: 2, visible: false, userSelectable: false },
      { name: 'not used 2', value: 255, visible: false, userSelectable: false }
    ]
  },
  'vlvnc-pv': {
    name: 'vlvnc-pv',
    description: 'Feedback state names for normally-closed valve modules',
    entries: [
      { name: 'CLOSED', value: 0, visible: true, userSelectable: true },
      { name: 'OPEN', value: 1, visible: true, userSelectable: true },
      { name: 'not used 1', value: 2, visible: false, userSelectable: false },
      { name: 'not used 2', value: 255, visible: false, userSelectable: false }
    ]
  }
}

export const isBuiltin7009NamedSet = (name: string): boolean => Object.hasOwn(BUILTIN_7009_NAMED_SETS, name)

function needKey(key: 'CAN_CONFIGURE' | 'CAN_DOWNLOAD' | 'CONTROL', action: string): string | null {
  const sec = useSecurity.getState()
  if (sec.locked) return 'Workstation is locked (FlexLock)'
  if (!sec.requireLock(key, action)) {
    return key === 'CAN_CONFIGURE' ? 'Requires the Can Configure key' : key === 'CAN_DOWNLOAD' ? 'Requires the Can Download key' : 'Requires the Control key'
  }
  return null
}

/** Combined lookup of built-in DeltaV Named Sets and user-configured Named Sets. */
export function allNamedSets7009(): Record<string, NamedSetDefinition> {
  return { ...BUILTIN_7009_NAMED_SETS, ...useStore.getState().namedSets.configured }
}

/** Copy an existing Named Set (built-in or custom) into a new 4-entry custom Named Set (Optional Workshop XV-OPTION Hint 2, p. 257). */
export function copyNamedSet7009(sourceName: string, targetName: string): string | null {
  const err = needKey('CAN_CONFIGURE', `Copy Named Set ${sourceName}`)
  if (err) return err
  const src = allNamedSets7009()[sourceName]
  if (!src) return `Named Set "${sourceName}" does not exist.`
  const trimmed = targetName.trim()
  if (!isValidDeltaVTag(trimmed) || trimmed !== targetName) {
    return 'Named Set name must use 1-16 characters with a letter and only letters, digits, $, - or _.'
  }
  if (isBuiltin7009NamedSet(trimmed) || Object.keys(BUILTIN_7009_NAMED_SETS).some(k => k.toLowerCase() === trimmed.toLowerCase())) {
    return `"${trimmed}" is a read-only system Named Set. Choose a new name.`
  }
  const s = useStore.getState()
  if (s.namedSets.configured[trimmed]) return `Named Set "${trimmed}" already exists.`
  const copy: NamedSetDefinition = {
    name: trimmed,
    description: src.description ? `Copy of ${sourceName}: ${src.description}` : `Copy of ${sourceName}`,
    entries: src.entries.map(e => ({ ...e }))
  }
  const vErr = namedSetError(copy)
  if (vErr) return vErr
  useStore.setState(st => ({
    namedSets: {
      ...st.namedSets,
      configured: { ...st.namedSets.configured, [trimmed]: cloneNamedSet(copy) }
    },
    rev: st.rev + 1
  }))
  s.logEvent('CONFIGURE', trimmed, `Named Set ${trimmed} pasted from ${sourceName} (${copy.entries.length} states)`)
  return null
}

/** Library > ModuleTemplates > Valves-NormallyClosed > VLVNC-11 dropped on a Plant Area (p. 257). */
export function createVlvnc11(area: string): { tag: string } | { error: string } {
  const s = useStore.getState()
  if (!s.areas.includes(area)) return { error: fail(VLVNC11, `Area ${area} does not exist`) }
  let tag = VLVNC11
  for (let n = 1; nameInUse(tag); n++) tag = `${VLVNC11}_${n}`
  const err = needKey('CAN_CONFIGURE', `Create module ${tag}`)
  if (err) return { error: err }
  if (!s.createModule({ tag, type: 'VALVE', description: 'Two-Way Valve, Normally Closed', area })) {
    return { error: 'The module could not be created (see the Event Journal)' }
  }
  patchModule(tag, {
    downloaded: false,
    permissiveRequired: false,
    resetRequired: false,
    passiveOnTimeout: true,
    spTrack: true,
    tripEnabled: false,
    ioInputBad: true,
    ioOutputBad: true,
    alarms: [],
    stateNames: { passive: 'CLOSED', active: 'OPEN' }
  })
  const inherited = Object.values(useDv09Cm.getState().cms).find(c => c.filters.length)?.filters ?? ['Quick Configuration', 'Common Configuration']
  const cm: Dv09Cm = {
    tag,
    description: 'Two-Way Valve, Normally Closed',
    area,
    template: VLVNC11,
    blocks: [{ name: 'DC1', type: 'DC' }],
    filters: inherited,
    loop: {
      passiveWhenConfirmed: false,
      interlockOption: false,
      detailDefault: '',
      spNamedSet: 'vlvnc',
      pvNamedSet: 'vlvnc-pv',
      simulateD: false
    }
  }
  useDv09Cm.setState(st => ({ cms: { ...st.cms, [tag]: cm } }))
  log(tag, `Module created from template ${VLVNC11}`)
  return { tag }
}

/** Resolve the configured SP_D and PV_D Named Set names for a DC-block module. */
export function dcNamedSetNames7009(tag: string): { spSet: string; pvSet: string } {
  const cm = useDv09Cm.getState().cms[tag]
  const m = useStore.getState().modules[tag]
  const isValve = m?.type === 'VALVE' || cm?.template === VLVNC11
  const spSet = typeof cm?.loop?.spNamedSet === 'string' && cm.loop.spNamedSet ? cm.loop.spNamedSet : isValve ? 'vlvnc' : 'mtr2-sp'
  const pvSet = typeof cm?.loop?.pvNamedSet === 'string' && cm.loop.pvNamedSet ? cm.loop.pvNamedSet : isValve ? 'vlvnc-pv' : 'mtr2-pv'
  return { spSet, pvSet }
}

/** Resolve [passive(0), active(1)] labels for SP_D and PV_D from the DC block's assigned Named Sets. */
export function dcStateLabels7009(tag: string): { sp: [string, string]; pv: [string, string]; spSet: string; pvSet: string } {
  const { spSet, pvSet } = dcNamedSetNames7009(tag)
  const sets = allNamedSets7009()
  const m = useStore.getState().modules[tag]
  const isValve = m?.type === 'VALVE'
  const spDef = sets[spSet]
  const pvDef = sets[pvSet]
  const sp0 = spDef?.entries.find(e => e.value === 0)?.name ?? (isValve ? 'CLOSE' : 'STOP')
  const sp1 = spDef?.entries.find(e => e.value === 1)?.name ?? (isValve ? 'OPEN' : 'START')
  const pv0 = pvDef?.entries.find(e => e.value === 0)?.name ?? (isValve ? 'CLOSED' : 'STOPPED')
  const pv1 = pvDef?.entries.find(e => e.value === 1)?.name ?? (isValve ? 'OPEN' : 'RUNNING')
  return { sp: [sp0, sp1], pv: [pv0, pv1], spSet, pvSet }
}

/** Assign a Named Set to DC1 SP_D or PV_D (p. 245, p. 257). Validates 4 states with values 0 and 1 visible. */
export function setDcNamedSet7009(tag: string, param: 'SP_D' | 'PV_D', setName: string): string | null {
  const err = needKey('CAN_CONFIGURE', `Configure ${tag}/DC1/${param}`)
  if (err) return err
  const cm = useDv09Cm.getState().cms[tag]
  const m = useStore.getState().modules[tag]
  if (!cm || !m || (m.type !== 'MOTOR' && m.type !== 'VALVE') || !cm.blocks.some(b => b.type === 'DC')) {
    return `${tag} has no Device Control (DC1) block.`
  }
  const def = allNamedSets7009()[setName]
  if (!def) return `Named Set "${setName}" does not exist.`
  if (def.entries.length !== 4) return `Named Set "${setName}" must have 4 names (currently ${def.entries.length}).`
  const e0 = def.entries.find(e => e.value === 0)
  const e1 = def.entries.find(e => e.value === 1)
  if (!e0 || !e1) return `Named Set "${setName}" must define states for values 0 (Passive) and 1 (Active 1).`
  if (!e0.visible || !e1.visible) return `States 0 (${e0.name}) and 1 (${e1.name}) in "${setName}" must be Visible.`
  if (param === 'SP_D' && (!e0.userSelectable || !e1.userSelectable)) {
    return `Setpoint states 0 (${e0.name}) and 1 (${e1.name}) in "${setName}" must be User Selectable.`
  }
  const key = param === 'SP_D' ? 'spNamedSet' : 'pvNamedSet'
  setCmsPatch(tag, { loop: { ...cm.loop, [key]: setName } })
  if (m.type === 'VALVE' && param === 'PV_D') {
    patchModule(tag, { stateNames: { passive: e0.name, active: e1.name } })
  }
  log(tag, `DC1/${param} Named Set set to ${setName} (0=${e0.name}, 1=${e1.name})`)
  return null
}

/** Enable/disable DC1 SIMULATE_D so a DC module on CHARMs without spare DI/DO slots can simulate its I/O (p. 257 Hint 3). */
export function setDcSimulate7009(tag: string, simulate: boolean): string | null {
  const err = needKey('CAN_CONFIGURE', `Configure ${tag}/DC1/SIMULATE_D`)
  if (err) return err
  const cm = useDv09Cm.getState().cms[tag]
  const m = useStore.getState().modules[tag]
  if (!cm || !m || (m.type !== 'MOTOR' && m.type !== 'VALVE') || !cm.blocks.some(b => b.type === 'DC')) {
    return `${tag} has no Device Control (DC1) block.`
  }
  setCmsPatch(tag, { loop: { ...cm.loop, simulateD: simulate } })
  patchModule(tag, {
    feedbackUnavailable: simulate,
    ...(simulate ? { ioInputBad: false, ioOutputBad: false } : {})
  })
  log(tag, `DC1/SIMULATE_D ${simulate ? 'enabled' : 'disabled'}`)
  return null
}

/** Command a downloaded DC1 module (MOTOR or VALVE) to Active (1) or Passive (0) without browser alerts. */
export function commandDc7009(tag: string, active: boolean): string | null {
  const err = needKey('CONTROL', `Write ${tag}/DC1/SP_D`)
  if (err) return err
  const s = useStore.getState()
  const m = s.modules[tag] as MotorModule | ValveModule | undefined
  if (!m || (m.type !== 'MOTOR' && m.type !== 'VALVE')) return `${tag} is not a motor or valve device module.`
  if (m.downloaded === false) return `${tag} is not downloaded. Save and download ${tag} before commanding SP_D.`
  const ctl = m.controllerTag ? s.hardware.controllers[m.controllerTag] : undefined
  if (!ctl || !ctl.commissioned || controllerIsDown(ctl)) return `Controller ${m.controllerTag ?? '(unassigned)'} is not available.`
  if (active && (m.interlock || m.locked || (m.permissiveRequired && !m.permissiveOk && !(m.type === 'MOTOR' ? m.running : m.open)))) {
    return m.interlock
      ? `${tag} cannot transition to Active while INTERLOCK_D is tripped (Shutdown).`
      : m.locked
        ? `${tag} is Locked (Reset required). Reset ${tag} before commanding Active.`
        : `${tag} permissive condition is not satisfied.`
  }
  const labels = dcStateLabels7009(tag)
  if (m.type === 'MOTOR') {
    if (active) s.startMotor(tag); else s.stopMotor(tag)
  } else {
    if (active) s.openValve(tag); else s.closeValve(tag)
    const word = active ? labels.sp[1] : labels.sp[0]
    log(tag, `${tag}/DC1/SP_D set to ${active ? 1 : 0} (${word})`, 'OPERATOR')
  }
  return null
}
