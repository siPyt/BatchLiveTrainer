import { create } from 'zustand'
import { useStore } from './store'
import { useLibrary, libraryHooks } from './libraryStore'
import { requireUnlockedKey } from './security'
import { moduleNameError } from './naming'
import { ALL_FILTER_GROUPS, nameInUse } from './dv09Cm'
import { BUILTIN_7009_NAMED_SETS } from './course7009M6'
import { cloneNamedSet, namedSetTargetKey, type NamedSetDefinition } from './namedSets'
import { sfcConfigurationError, sfcDraftDirty } from './sfcLifecycle'
import { newStep, type SfcStep } from './sfc'
import { usePictures } from './pictureStore'

// Course 7009 Module 8 — Sequential Function Charts (SFCs) (PDF pp. 295–331):
// - System SFC Named Sets ($sfc_initial_states, $sfc_commands, $sfc_states) & parameters (INITIAL_STATE, COMMAND, STATE)
// - Workshop 1: Creating STARTUP_T101 (pp. 316–324)
// - Workshop 2: Create SHUTDOWN_T101 (pp. 325–327) + 7009_Start\Student_Solutions import hint (p. 326)
// - Optional Workshops 1–3: Create Messages (MESSAGE), Reset MTR-102's Lock, Add Execution Time Alarm (pp. 328–330)
// All helpers pre-validate before invoking store methods so UI dialogs display W10MessageBox errors with zero window.alert popups.

export const SFC_SYSTEM_NAMED_SETS: Record<string, NamedSetDefinition> = {
  $sfc_initial_states: {
    name: '$sfc_initial_states',
    description: 'System Named Set for SFC INITIAL_STATE parameter',
    entries: [
      { name: 'Sequence Idle', value: 0, visible: true, userSelectable: true },
      { name: 'Sequence Active', value: 1, visible: true, userSelectable: true }
    ]
  },
  $sfc_commands: {
    name: '$sfc_commands',
    description: 'System Named Set for SFC COMMAND parameter',
    entries: [
      { name: 'Reset Sequence', value: 0, visible: true, userSelectable: true },
      { name: 'Start Sequence', value: 1, visible: true, userSelectable: true },
      { name: 'Stop Sequence', value: 2, visible: true, userSelectable: true }
    ]
  },
  $sfc_states: {
    name: '$sfc_states',
    description: 'System Named Set for SFC STATE parameter',
    entries: [
      { name: 'Sequence Idle', value: 0, visible: true, userSelectable: false },
      { name: 'Sequence Active', value: 1, visible: true, userSelectable: false },
      { name: 'Sequence Stopped', value: 2, visible: true, userSelectable: false },
      { name: 'Sequence Completed', value: 3, visible: true, userSelectable: false },
      { name: 'Sequence Blocked', value: 4, visible: true, userSelectable: false }
    ]
  }
}

export const BUILTIN_SFC_PARAM_GROUPS: Record<string, string[]> = {
  COMMAND: ['Common Configuration', 'On-line'],
  STATE: ['Common Configuration', 'On-line'],
  INITIAL_STATE: ['Advanced Configuration']
}

export const useCourse7009Sfc = create<{ filtersBySfc: Record<string, string[]> }>(() => ({
  filtersBySfc: {}
}))

libraryHooks.reset.push(() => useCourse7009Sfc.setState({ filtersBySfc: {} }))

export function sfcFilters7009(name: string): string[] {
  return useCourse7009Sfc.getState().filtersBySfc[name] ?? ['Common Configuration']
}

export function setSfcFilters7009(name: string, groups: string[]): string | null {
  const s = useStore.getState()
  if (!s.sfcs[name]) return `SFC ${name} was not found.`
  const kept = ALL_FILTER_GROUPS.filter(g => groups.includes(g))
  if (!kept.length) return 'Select at least one parameter filter category.'
  useCourse7009Sfc.setState(st => ({ filtersBySfc: { ...st.filtersBySfc, [name]: kept } }))
  s.logEvent('CONFIGURE', name, `Parameter Filtering set to: ${kept.join(', ')}`)
  return null
}

/** Ensures built-in SFC & device Named Sets exist in configured and deployed workstation/controller tables for Class 7009. */
export function ensureSfcSystemNamedSets7009(controllerTag?: string): void {
  const builtinToSeed: Record<string, NamedSetDefinition> = {
    ...SFC_SYSTEM_NAMED_SETS,
    'mtr2-sp': BUILTIN_7009_NAMED_SETS['mtr2-sp'],
    'mtr2-pv': BUILTIN_7009_NAMED_SETS['mtr2-pv'],
    vlvnc: BUILTIN_7009_NAMED_SETS.vlvnc,
    'vlvnc-pv': BUILTIN_7009_NAMED_SETS['vlvnc-pv']
  }
  useStore.setState(st => {
    const configured = { ...st.namedSets.configured }
    for (const [k, def] of Object.entries(builtinToSeed)) {
      if (!configured[k]) configured[k] = cloneNamedSet(def)
    }
    const deployed = { ...st.namedSets.deployed }
    const wsKey = namedSetTargetKey({ kind: 'workstation' })
    const wsMap = { ...(deployed[wsKey] ?? {}) }
    for (const [k, def] of Object.entries(configured)) wsMap[k] = cloneNamedSet(def)
    deployed[wsKey] = wsMap

    const ctlTags = new Set<string>(
      Object.values(st.hardware.controllers).filter(c => c.commissioned).map(c => c.tag)
    )
    if (controllerTag) ctlTags.add(controllerTag)
    for (const ctl of ctlTags) {
      const ck = namedSetTargetKey({ kind: 'controller', tag: ctl })
      const cMap = { ...(deployed[ck] ?? {}) }
      for (const [k, def] of Object.entries(configured)) cMap[k] = cloneNamedSet(def)
      deployed[ck] = cMap
    }
    return { namedSets: { configured, deployed }, rev: st.rev + 1 }
  })
}

/** Explorer > right-click area > New > Control Module (Algorithm type: Sequential Function Chart, Slide 319). */
export function createSfc7009(rawName: string, area: string, description = ''): string | null {
  const key = rawName.trim().toUpperCase()
  if (!key) return 'Enter the Object name.'
  const nameErr = moduleNameError(key)
  if (nameErr) return nameErr
  const s = useStore.getState()
  if (nameInUse(key) || s.sfcs[key] || s.modules[key]) return `The name ${key} is already used.`
  if (!s.areas.includes(area)) return `Plant area ${area} does not exist.`
  if (!requireUnlockedKey('CAN_CONFIGURE', `Create SFC ${key}`)) return 'Requires the Can Configure key.'

  ensureSfcSystemNamedSets7009()
  if (!s.createSfc(key, area, { description: description.trim() || undefined, managed: true })) {
    return `SFC ${key} could not be created.`
  }
  const life = useStore.getState().sfcLifecycle[key]
  if (life) {
    const defaultParams = {
      ...(life.draft.parameters ?? {}),
      INITIAL_STATE: { type: 'NAMED_SET' as const, namedSet: '$sfc_initial_states', value: 1 },
      COMMAND: { type: 'NAMED_SET' as const, namedSet: '$sfc_commands', value: 0 },
      STATE: { type: 'NAMED_SET' as const, namedSet: '$sfc_states', value: 0 }
    }
    useStore.setState(st => ({
      sfcs: {
        ...st.sfcs,
        [key]: { ...st.sfcs[key], parameters: { ...defaultParams } }
      },
      sfcLifecycle: {
        ...st.sfcLifecycle,
        [key]: { ...st.sfcLifecycle[key], draft: { ...st.sfcLifecycle[key].draft, parameters: { ...defaultParams } } }
      },
      rev: st.rev + 1
    }))
  }
  useCourse7009Sfc.setState(st => ({ filtersBySfc: { ...st.filtersBySfc, [key]: ['Common Configuration'] } }))
  useStore.getState().logEvent('CONFIGURE', key, `SFC control module ${key} created in ${area} (Algorithm Type: Sequential Function Chart)`)
  return null
}

/** Change INITIAL_STATE parameter of a Class 7009 SFC to Sequence Idle (0) or Sequence Active (1) (Slide 312, Step 6). */
export function setSfcInitialState7009(name: string, stateName: 'Sequence Idle' | 'Sequence Active'): string | null {
  const s = useStore.getState()
  const life = s.sfcLifecycle[name]
  const runtime = s.sfcs[name]
  if (!life || !runtime) return `SFC ${name} was not found.`
  if (life.online || runtime.status === 'RUNNING' || runtime.status === 'HELD') {
    return 'Switch to Edit mode before changing INITIAL_STATE.'
  }
  ensureSfcSystemNamedSets7009()
  const val = stateName === 'Sequence Idle' ? 0 : 1
  const ok = useStore.getState().configureSfcParameter(
    name,
    'INITIAL_STATE',
    { type: 'NAMED_SET', namedSet: '$sfc_initial_states', value: val },
    useStore.getState().sfcLifecycle[name]!.draft
  )
  if (!ok) return 'INITIAL_STATE could not be updated.'
  useStore.getState().logEvent('CONFIGURE', name, `INITIAL_STATE set to ${stateName}`)
  return null
}

/** Assign a Class 7009 SFC to a commissioned controller without browser alerts. */
export function assignSfcToNode7009(name: string, controllerTag: string): string | null {
  const s = useStore.getState()
  const life = s.sfcLifecycle[name]
  const runtime = s.sfcs[name]
  if (!life || !runtime) return `SFC ${name} was not found.`
  if (life.online || runtime.status === 'RUNNING' || runtime.status === 'HELD') {
    return 'Switch to Edit mode before changing controller assignment.'
  }
  const ctl = s.hardware.controllers[controllerTag]
  if (!ctl || !ctl.commissioned) return `Controller ${controllerTag || '(none)'} is not commissioned.`
  if (!useStore.getState().configureSfcController(name, controllerTag, life.draft)) {
    return `Could not assign ${name} to ${controllerTag}.`
  }
  useLibrary.setState(st => ({ assignments: { ...st.assignments, [name]: controllerTag } }))
  return null
}

/** Save a Class 7009 SFC after pre-validating its steps, parameters, and blocks (zero window.alert popups). */
export function saveSfc7009(name: string): string | null {
  const s = useStore.getState()
  const life = s.sfcLifecycle[name]
  const runtime = s.sfcs[name]
  if (!life || !runtime) return `SFC ${name} was not found.`
  if (life.online) return 'Switch to Edit mode before saving changes to the SFC.'
  ensureSfcSystemNamedSets7009(life.draft.controllerTag || undefined)
  const fresh = useStore.getState()
  const err = sfcConfigurationError(fresh.sfcLifecycle[name]!.draft, fresh.modules, fresh.namedSets.configured)
  if (err) return err
  if (!requireUnlockedKey('CAN_CONFIGURE', `Save SFC ${name}`)) return 'Requires the Can Configure key.'
  return fresh.saveSfc(name) ? null : `SFC ${name} could not be saved.`
}

/** Download a Class 7009 SFC, honoring INITIAL_STATE (Sequence Idle vs Sequence Active, Slides 312 & 321). */
export function downloadSfc7009(name: string): string | null {
  const s0 = useStore.getState()
  const life0 = s0.sfcLifecycle[name]
  const runtime0 = s0.sfcs[name]
  if (!life0 || !runtime0) return `${name} is not a control module SFC.`
  if (!life0.saved) return `Save ${name} before downloading.`
  if (sfcDraftDirty(life0)) return `Save your current edits to ${name} before downloading.`
  const ctlTag = life0.saved.controllerTag
  if (!ctlTag) return `Assign ${name} to a controller (Assign To Node or Module Properties) and Save before downloading.`
  const ctl = s0.hardware.controllers[ctlTag]
  if (!ctl || !ctl.commissioned) return `Controller ${ctlTag} is not commissioned.`
  if (ctl.powerDownAt !== null) return `Controller ${ctlTag} has no power.`
  if (!requireUnlockedKey('CAN_DOWNLOAD', `Download SFC ${name}`)) return 'Requires the Can Download key.'

  // Leave On-Line / reset running state cleanly before replacing deployed copy.
  if (life0.online) {
    useStore.getState().sfcCommand(name, 'reset')
    useStore.getState().setSfcOnline(name, false)
  }

  ensureSfcSystemNamedSets7009(ctlTag)
  const s1 = useStore.getState()
  const cfgErr = sfcConfigurationError(s1.sfcLifecycle[name]!.saved!, s1.modules, s1.namedSets.configured)
  if (cfgErr) return cfgErr

  if (!useStore.getState().downloadSavedSfc(name)) return `${name} could not be downloaded.`
  if (!useStore.getState().setSfcOnline(name, true)) return `${name} could not go On-Line.`

  const initVal = useStore.getState().sfcLifecycle[name]?.deployed?.parameters?.INITIAL_STATE?.value ?? 1
  if (initVal === 1) {
    useStore.getState().sfcCommand(name, 'run')
    useStore.getState().logEvent('CONFIGURE', name, `Download complete: ${name} is executing in ${ctlTag} (INITIAL_STATE = Sequence Active)`)
  } else {
    // Sequence Idle (0): remain READY (Idle) with STATE = Sequence Idle (0) and COMMAND = Reset Sequence (0)
    useStore.setState(st => {
      const rt = st.sfcs[name]
      if (!rt) return {}
      return {
        sfcs: {
          ...st.sfcs,
          [name]: {
            ...rt,
            status: 'READY',
            active: 0,
            elapsed: 0,
            parameters: {
              ...rt.parameters,
              COMMAND: { type: 'NAMED_SET', namedSet: '$sfc_commands', value: 0 },
              STATE: { type: 'NAMED_SET', namedSet: '$sfc_states', value: 0 }
            }
          }
        },
        rev: st.rev + 1
      }
    })
    useStore.getState().logEvent('CONFIGURE', name, `Download complete: ${name} downloaded to ${ctlTag} (INITIAL_STATE = Sequence Idle)`)
  }
  return null
}

/** Slide 318 & Slide 326 canonical Student_Solutions steps for STARTUP_T101 and SHUTDOWN_T101. */
export function buildStartupT101Steps(): SfcStep[] {
  const s1 = newStep('SET_TNK_LEVEL')
  s1.actions = [{ kind: 'aoParam', tag: 'LEVEL-101', parameter: 'CAS_SP', value: 500, qualifier: 'P', name: 'A1', description: 'Fill Tank 101 half full' }]
  s1.transition = { kind: 'pv', tag: 'LI-101', op: '>', value: 495 }
  s1.transitionDescription = 'Tank 101 level > 495 gal'

  const s2 = newStep('OPEN_BLK_VLV')
  s2.actions = [{ kind: 'do', tag: 'XV-101', on: true, qualifier: 'P', name: 'A1', description: 'Open the block valve XV-101' }]
  s2.transition = { kind: 'discrete', tag: 'XV-101', state: true }
  s2.transitionDescription = 'XV-101 is open'

  const s3 = newStep('SET_FLOW_RATE')
  s3.actions = [
    { kind: 'mode', tag: 'FIC-102', mode: 'AUTO', qualifier: 'P', name: 'A1', description: 'Set FIC-102 mode to AUTO' },
    { kind: 'sp', tag: 'FIC-102', value: 50, qualifier: 'P', name: 'A2', description: 'Set flow rate to 50 GPM' }
  ]
  s3.transition = { kind: 'out', tag: 'FIC-102', op: '>', value: 30 }
  s3.transitionDescription = 'FIC-102 valve opening > 30%'

  const s4 = newStep('START_PUMP')
  s4.actions = [{ kind: 'motor', tag: 'MTR-102', run: true, qualifier: 'P', name: 'A1', description: 'Start pump MTR-102' }]
  s4.transition = { kind: 'motorRunning', tag: 'MTR-102', running: true }
  s4.transitionDescription = 'MTR-102 is RUNNING'
  s4.nextStep = null // Termination

  return [s1, s2, s3, s4]
}

export function buildShutdownT101Steps(): SfcStep[] {
  const s1 = newStep('STOP_PUMP')
  s1.actions = [{ kind: 'motor', tag: 'MTR-102', run: false, qualifier: 'P', name: 'A1', description: 'Stop pump MTR-102' }]
  s1.transition = { kind: 'motorRunning', tag: 'MTR-102', running: false }
  s1.transitionDescription = 'MTR-102 is STOPPED'

  const s2 = newStep('CLOSE_BLK_VLV')
  s2.actions = [{ kind: 'do', tag: 'XV-101', on: false, qualifier: 'P', name: 'A1', description: 'Close the block valve XV-101' }]
  s2.transition = { kind: 'discrete', tag: 'XV-101', state: false }
  s2.transitionDescription = 'XV-101 is closed'

  const s3 = newStep('CLOSE_FLOW_VLV')
  s3.actions = [
    { kind: 'mode', tag: 'FIC-102', mode: 'MAN', qualifier: 'P', name: 'A1', description: 'Set FIC-102 mode to MAN' },
    { kind: 'out', tag: 'FIC-102', value: 0, qualifier: 'P', name: 'A2', description: "Close FIC-102's valve" }
  ]
  s3.transition = { kind: 'out', tag: 'FIC-102', op: '<', value: 1 }
  s3.transitionDescription = 'FIC-102 output < 1%'
  s3.nextStep = null // Termination

  return [s1, s2, s3]
}

/** Slide 326 Hint: "You may import the SFC from 7009_Start\Student_Solutions folder instead and proceed to Step 5." */
export function importStudentSolutionSfc7009(name: string, kind?: 'STARTUP' | 'SHUTDOWN'): string | null {
  const s = useStore.getState()
  const life = s.sfcLifecycle[name]
  const runtime = s.sfcs[name]
  if (!life || !runtime) return `SFC ${name} was not found.`
  if (life.online || runtime.status === 'RUNNING' || runtime.status === 'HELD') {
    return 'Switch to Edit mode before importing an SFC solution.'
  }
  const want = kind ?? (/SHUTDOWN/i.test(name) ? 'SHUTDOWN' : 'STARTUP')
  const required = ['LEVEL-101', 'LI-101', 'XV-101', 'FIC-102', 'MTR-102'].filter(t =>
    want === 'SHUTDOWN' ? ['XV-101', 'FIC-102', 'MTR-102'].includes(t) && !s.modules[t] : !s.modules[t]
  )
  if (required.length) return `Create prerequisite module(s) ${required.join(', ')} before importing ${want}_T101.`
  ensureSfcSystemNamedSets7009()
  const steps = want === 'SHUTDOWN' ? buildShutdownT101Steps() : buildStartupT101Steps()
  useStore.getState().setSfcSteps(name, steps)
  useStore.getState().logEvent('CONFIGURE', name, `Imported ${want}_T101 from 7009_Start\\Student_Solutions`)
  return null
}

/** Adds the dynSFC_ dynamo from frsSFCandPhases onto a DeltaV Operate picture (Slides 315, 322, 327). */
export function addDynSfc7009(pic: string, sfcInput: string, x: number, y: number): string | null {
  const cleaned = sfcInput.trim().replace(/^DVSYS\./i, '').toUpperCase()
  if (!cleaned || cleaned === 'MODULE') return 'Replace MODULE with the SFC name (for example STARTUP_T101 or SHUTDOWN_T101).'
  const sfc = useStore.getState().sfcs[cleaned]
  if (!sfc) return `SFC ${cleaned} does not exist in the database.`
  const id = usePictures.getState().addElement(pic, { type: 'dynamo', dynamoSet: 'DYN_SFC', tag: sfc.name, x, y })
  if (!id) return 'The dynSFC_ dynamo could not be added.'
  useStore.getState().logEvent('CONFIGURE', pic, `Dynamo dynSFC_ from frsSFCandPhases added (MODULE = ${sfc.name})`)
  return null
}
