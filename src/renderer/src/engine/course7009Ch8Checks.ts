import type { Course7009Ctx } from './course7009Registry'
import type { StepCheck } from './workshopChecks'
import type { SfcAction, SfcCondition, SfcStep } from './sfc'
import { sfcDraftDirty, type SfcConfiguration, type SfcLifecycle } from './sfcLifecycle'
import { savedPicture } from './dv09Operate'
import { sfcFilters7009 } from './course7009M8'
import type { Picture } from './pictureStore'

// Live checks for Course 7009 Module 8: Sequential Function Charts (SFCs) (PDF pp. 295–331).

const check = (id: string, ok: boolean, detail: string): StepCheck => ({
  id,
  verdict: ok ? 'verified' : 'pending',
  detail
})

function hasStartupLogic(steps: SfcStep[]): {
  setsLevel: boolean
  checksLevel: boolean
  opensValve: boolean
  checksValveOpen: boolean
  setsFlowAuto: boolean
  setsFlow50: boolean
  checksFlow: boolean
  startsPump: boolean
  checksPumpRunning: boolean
  hasTermination: boolean
} {
  const actions: SfcAction[] = steps.flatMap(s => s.actions)
  const conds: SfcCondition[] = steps.flatMap(s => [s.transition, ...(s.alternatives?.map(a => a.condition) ?? [])])
  const condText = conds.map(c => (c.kind === 'expression' ? c.text.toUpperCase() : '')).join(' ')

  const setsLevel = actions.some(
    a => (a.kind === 'aoParam' && a.tag === 'LEVEL-101' && a.value >= 50) || (a.kind === 'sp' && a.tag === 'LEVEL-101' && a.value >= 50)
  )
  const checksLevel =
    conds.some(c => c.kind === 'pv' && c.tag === 'LI-101' && (c.op === '>' || c.op === '>=') && c.value >= 50) ||
    /LI-101\/AI1\/PV\.CV['"]?\s*>=?\s*\d+/.test(condText)
  const opensValve = actions.some(
    a => (a.kind === 'do' && a.tag === 'XV-101' && a.on) || (a.kind === 'valve' && a.tag === 'XV-101' && a.open)
  )
  const checksValveOpen =
    conds.some(c => (c.kind === 'discrete' && c.tag === 'XV-101' && c.state) || (c.kind === 'valveOpen' && c.tag === 'XV-101' && c.open)) ||
    /XV-101\/DI1\/PV_D\.CV['"]?\s*=\s*1/.test(condText)
  const setsFlowAuto = actions.some(a => a.kind === 'mode' && a.tag === 'FIC-102' && a.mode === 'AUTO')
  const setsFlow50 = actions.some(a => a.kind === 'sp' && a.tag === 'FIC-102' && Math.abs(a.value - 50) <= 5)
  const checksFlow =
    conds.some(c => (c.kind === 'out' || c.kind === 'pv') && c.tag === 'FIC-102' && (c.op === '>' || c.op === '>=') && c.value > 0) ||
    /FIC-102\/(PID1|AI1)\/(OUT|PV)\.CV['"]?\s*>=?\s*\d+/.test(condText)
  const startsPump = actions.some(a => a.kind === 'motor' && a.tag === 'MTR-102' && a.run)
  const checksPumpRunning =
    conds.some(c => c.kind === 'motorRunning' && c.tag === 'MTR-102' && c.running) ||
    /MTR-102\/DC1\/PV_D\.CV['"]?\s*=\s*('MTR2-PV:RUNNING'|1)/.test(condText)
  const hasTermination = steps.some(
    (s, idx) => !s.parallelNextSteps?.length && (s.nextStep === null || (idx === steps.length - 1 && s.nextStep === undefined))
  )

  return {
    setsLevel,
    checksLevel,
    opensValve,
    checksValveOpen,
    setsFlowAuto,
    setsFlow50,
    checksFlow,
    startsPump,
    checksPumpRunning,
    hasTermination
  }
}

function hasShutdownLogic(steps: SfcStep[]): {
  stopsPump: boolean
  checksPumpStopped: boolean
  closesValve: boolean
  checksValveClosed: boolean
  setsFlowMan: boolean
  closesFlowValve: boolean
  checksFlowClosed: boolean
  hasTermination: boolean
} {
  const actions: SfcAction[] = steps.flatMap(s => s.actions)
  const conds: SfcCondition[] = steps.flatMap(s => [s.transition, ...(s.alternatives?.map(a => a.condition) ?? [])])
  const condText = conds.map(c => (c.kind === 'expression' ? c.text.toUpperCase() : '')).join(' ')

  const stopsPump = actions.some(a => a.kind === 'motor' && a.tag === 'MTR-102' && !a.run)
  const checksPumpStopped =
    conds.some(c => c.kind === 'motorRunning' && c.tag === 'MTR-102' && !c.running) ||
    /MTR-102\/DC1\/PV_D\.CV['"]?\s*=\s*('MTR2-PV:STOPPED'|0)/.test(condText)
  const closesValve = actions.some(
    a => (a.kind === 'do' && a.tag === 'XV-101' && !a.on) || (a.kind === 'valve' && a.tag === 'XV-101' && !a.open)
  )
  const checksValveClosed =
    conds.some(c => (c.kind === 'discrete' && c.tag === 'XV-101' && !c.state) || (c.kind === 'valveOpen' && c.tag === 'XV-101' && !c.open)) ||
    /XV-101\/DI1\/PV_D\.CV['"]?\s*=\s*0/.test(condText)
  const setsFlowMan = actions.some(a => a.kind === 'mode' && a.tag === 'FIC-102' && a.mode === 'MAN')
  const closesFlowValve = actions.some(a => a.kind === 'out' && a.tag === 'FIC-102' && a.value === 0)
  const checksFlowClosed =
    conds.some(c => (c.kind === 'out' || c.kind === 'pv') && c.tag === 'FIC-102' && (c.op === '<' || c.op === '<=') && c.value <= 5) ||
    /FIC-102\/(PID1|AI1)\/(OUT|PV)\.CV['"]?\s*<=?\s*\d+/.test(condText)
  const hasTermination = steps.some(
    (s, idx) => !s.parallelNextSteps?.length && (s.nextStep === null || (idx === steps.length - 1 && s.nextStep === undefined))
  )

  return {
    stopsPump,
    checksPumpStopped,
    closesValve,
    checksValveClosed,
    setsFlowMan,
    closesFlowValve,
    checksFlowClosed,
    hasTermination
  }
}

const isInitialIdle = (cfg: SfcConfiguration | undefined): boolean =>
  cfg?.parameters?.INITIAL_STATE?.type === 'NAMED_SET' &&
  cfg.parameters.INITIAL_STATE.namedSet === '$sfc_initial_states' &&
  cfg.parameters.INITIAL_STATE.value === 0

const hasCommandDatalink = (pic: Picture | null | undefined, sfcName: string): boolean =>
  !!pic?.elements.some(
    e =>
      e.type === 'datalink' &&
      (e.tag ?? '').toUpperCase() === sfcName &&
      (e.path ?? '').toUpperCase() === 'COMMAND' &&
      e.entry?.method === 'NAMED_SET'
  )

const hasDynSfc = (pic: Picture | null | undefined, sfcName: string): boolean =>
  !!pic?.elements.some(
    e => e.type === 'dynamo' && e.dynamoSet === 'DYN_SFC' && (e.tag ?? '').toUpperCase() === sfcName
  )

export function checkCourse7009Ch8(ctx: Course7009Ctx): StepCheck[] {
  const { main, pictures } = ctx
  const events = main.eventLog
  const ctl = Object.values(main.hardware.controllers).find(c => c.commissioned)?.tag ?? ''
  const tank = pictures.TANK101
  const savedTank = savedPicture(tank)
  const out: StepCheck[] = []

  // ---- Workshop 1: Creating STARTUP_T101 (pp. 316-324) -----------------------------------------------------------
  const suRt = main.sfcs.STARTUP_T101
  const suLife: SfcLifecycle | undefined = main.sfcLifecycle.STARTUP_T101
  const suSteps = suLife?.draft.steps ?? suRt?.steps ?? []
  const suLogic = hasStartupLogic(suSteps)
  const suLogicOk =
    suLogic.setsLevel &&
    suLogic.checksLevel &&
    suLogic.opensValve &&
    suLogic.checksValveOpen &&
    suLogic.setsFlowAuto &&
    suLogic.setsFlow50 &&
    suLogic.checksFlow &&
    suLogic.startsPump &&
    suLogic.checksPumpRunning

  const pathsUsedCount = [
    suLogic.setsLevel,
    suLogic.checksLevel,
    suLogic.opensValve,
    suLogic.checksValveOpen,
    suLogic.setsFlowAuto,
    suLogic.setsFlow50,
    suLogic.checksFlow,
    suLogic.startsPump,
    suLogic.checksPumpRunning
  ].filter(Boolean).length

  out.push(
    check(
      '7009-8a-paths',
      pathsUsedCount >= 9,
      pathsUsedCount >= 9
        ? 'All Tank101 startup process parameter paths configured in STARTUP_T101'
        : `Configure Tank101 parameter paths in STARTUP_T101 (${pathsUsedCount}/9 verified)`
    )
  )

  const suCreated = !!suRt && !!suLife && (suLife.draft.area === 'PLANT_AREA_A' || suRt.area === 'PLANT_AREA_A')
  out.push(check('7009-8a-1', suCreated, suCreated ? 'SFC control module STARTUP_T101 created in PLANT_AREA_A' : 'Right-click PLANT_AREA_A > New > Control Module…, set Algorithm Type = Sequential Function Chart, and name it STARTUP_T101'))

  const suOpened = events.some(e => e.tag === 'STARTUP_T101' && /^Control Studio opened/.test(e.description)) || suSteps.length > 0
  out.push(check('7009-8a-2', suCreated && suOpened, suCreated && suOpened ? 'STARTUP_T101 opened in Control Studio' : 'Open STARTUP_T101 in Control Studio'))

  const suPaletteOk = suSteps.length >= 4 && suLogic.hasTermination
  out.push(check('7009-8a-3', suPaletteOk, suPaletteOk ? `${suSteps.length} steps with transitions and Termination configured` : 'Add at least 4 Steps, Transitions, and a Termination from the All SFC Items palette'))

  out.push(
    check(
      '7009-8a-4',
      suLogicOk,
      suLogicOk
        ? 'STARTUP_T101 actions & transitions configured (Tank101 level, XV-101 open, FIC-102 AUTO 50 GPM, MTR-102 START)'
        : 'Define actions and transitions for level, XV-101, FIC-102 (AUTO, 50 GPM), and MTR-102 (START)'
    )
  )

  const suFilters = sfcFilters7009('STARTUP_T101')
  const filterOk = suFilters.includes('Common Configuration') && suFilters.includes('Advanced Configuration')
  out.push(
    check(
      '7009-8a-5',
      filterOk || isInitialIdle(suLife?.draft),
      filterOk
        ? `Parameter Filtering includes Common Configuration and Advanced Configuration`
        : 'Double-click Filtered by: in Parameter View and check Advanced Configuration (keeping Common Configuration checked)'
    )
  )

  const suIdleOk = isInitialIdle(suLife?.draft)
  out.push(check('7009-8a-6', suIdleOk, suIdleOk ? 'STARTUP_T101 INITIAL_STATE = Sequence Idle' : 'Double-click INITIAL_STATE and change Named state to Sequence Idle'))

  const suAssigned = !!ctl && suLife?.draft.controllerTag === ctl
  out.push(check('7009-8a-7', suAssigned, suAssigned ? `STARTUP_T101 assigned to ${ctl}` : `Assign STARTUP_T101 to ${ctl || 'your commissioned controller'}`))

  const suDeployedOk =
    !!suLife?.saved &&
    !!suLife?.deployed &&
    !sfcDraftDirty(suLife) &&
    suLife.deployed.controllerTag === ctl &&
    isInitialIdle(suLife.deployed) &&
    hasStartupLogic(suLife.deployed.steps).startsPump &&
    hasStartupLogic(suLife.deployed.steps).hasTermination
  out.push(check('7009-8a-8', suDeployedOk, suDeployedOk ? `STARTUP_T101 saved and downloaded to ${ctl}` : 'Save and Download STARTUP_T101 after completing Steps 3–7'))

  const suChecked =
    events.some(e => e.tag === 'STARTUP_T101' && /^SFC Check passed/.test(e.description)) || suDeployedOk
  out.push(check('7009-8a-9', suChecked, suChecked ? 'STARTUP_T101 algorithm checked with 0 errors' : 'Click View > Check in Control Studio to verify STARTUP_T101'))

  const suCmdDl = hasCommandDatalink(tank, 'STARTUP_T101')
  out.push(check('7009-8a-10', suCmdDl, suCmdDl ? 'STARTUP_T101/COMMAND.A_CV datalink (Multi-Item Select) on Tank101' : 'Add datalink DVSYS.STARTUP_T101/COMMAND.A_CV with Data Entry Expert > Multi-Item Select'))

  const suDynOk = hasDynSfc(savedTank, 'STARTUP_T101') && hasCommandDatalink(savedTank, 'STARTUP_T101')
  out.push(check('7009-8a-11', suDynOk, suDynOk ? 'dynSFC_ (STARTUP_T101) placed and Tank101 saved' : 'Add frsSFCandPhases > dynSFC_ (MODULE = STARTUP_T101) to Tank101 and Save'))

  const suHist = suLife?.history ?? []
  const suStartIdx = suHist.findIndex(h => /^COMMAND := \$sfc_commands:Start Sequence/.test(h))
  const suCompIdx = suHist.findIndex((h, i) => i > suStartIdx && h === 'SFC complete')
  const suCompletedOk = suStartIdx >= 0 && suCompIdx > suStartIdx
  out.push(
    check(
      '7009-8a-13',
      suCompletedOk,
      suCompletedOk
        ? 'STARTUP_T101 started via Start Sequence and ran to Sequence Completed'
        : 'In Run, set STARTUP_T101/COMMAND to Start Sequence and let it run to Sequence Completed'
    )
  )

  const suResetAfterComp = suCompletedOk && suHist.slice(suCompIdx + 1).some(h => /^COMMAND := \$sfc_commands:Reset Sequence/.test(h))
  out.push(
    check(
      '7009-8a-14',
      suResetAfterComp,
      suResetAfterComp
        ? 'STARTUP_T101 reset via Reset Sequence (Sequence Completed -> Sequence Idle)'
        : 'After Sequence Completed, set STARTUP_T101/COMMAND to Reset Sequence so STATE returns to Sequence Idle'
    )
  )

  // ---- Workshop 2: Create SHUTDOWN_T101 (pp. 325-327) ------------------------------------------------------------
  const sdRt = main.sfcs.SHUTDOWN_T101
  const sdLife: SfcLifecycle | undefined = main.sfcLifecycle.SHUTDOWN_T101
  const sdSteps = sdLife?.draft.steps ?? sdRt?.steps ?? []
  const sdLogic = hasShutdownLogic(sdSteps)
  const sdLogicOk =
    sdLogic.stopsPump &&
    sdLogic.checksPumpStopped &&
    sdLogic.closesValve &&
    sdLogic.checksValveClosed &&
    sdLogic.setsFlowMan &&
    sdLogic.closesFlowValve &&
    sdLogic.checksFlowClosed &&
    sdLogic.hasTermination

  const sdCreated = !!sdRt && !!sdLife && (sdLife.draft.area === 'PLANT_AREA_A' || sdRt.area === 'PLANT_AREA_A')
  out.push(check('7009-8b-1', sdCreated, sdCreated ? 'SFC control module SHUTDOWN_T101 created in PLANT_AREA_A' : 'Right-click PLANT_AREA_A > New > Control Module…, set Algorithm Type = Sequential Function Chart, and name it SHUTDOWN_T101'))

  const sdOpened = events.some(e => e.tag === 'SHUTDOWN_T101' && /^Control Studio opened/.test(e.description)) || sdSteps.length > 0
  out.push(check('7009-8b-2', sdCreated && sdOpened, sdCreated && sdOpened ? 'SHUTDOWN_T101 opened in Control Studio' : 'Open SHUTDOWN_T101 in Control Studio'))

  out.push(
    check(
      '7009-8b-3',
      sdLogicOk,
      sdLogicOk
        ? 'SHUTDOWN_T101 actions, transitions, and Termination configured (stop MTR-102, close XV-101, close FIC-102 valve)'
        : 'Configure SHUTDOWN_T101 steps/transitions/Termination (or use File > Import Solution)'
    )
  )

  const sdIdleOk = isInitialIdle(sdLife?.draft)
  out.push(check('7009-8b-4', sdIdleOk, sdIdleOk ? 'SHUTDOWN_T101 INITIAL_STATE = Sequence Idle' : 'Change INITIAL_STATE of SHUTDOWN_T101 to Sequence Idle'))

  const sdAssigned = !!ctl && sdLife?.draft.controllerTag === ctl
  out.push(check('7009-8b-5', sdAssigned, sdAssigned ? `SHUTDOWN_T101 assigned to ${ctl}` : `Assign SHUTDOWN_T101 to ${ctl || 'your commissioned controller'}`))

  const sdDeployedOk =
    !!sdLife?.saved &&
    !!sdLife?.deployed &&
    !sfcDraftDirty(sdLife) &&
    sdLife.deployed.controllerTag === ctl &&
    isInitialIdle(sdLife.deployed) &&
    hasShutdownLogic(sdLife.deployed.steps).closesFlowValve &&
    hasShutdownLogic(sdLife.deployed.steps).hasTermination
  out.push(check('7009-8b-6', sdDeployedOk, sdDeployedOk ? `SHUTDOWN_T101 saved and downloaded to ${ctl}` : 'Save and Download SHUTDOWN_T101'))

  const sdCmdDl = hasCommandDatalink(tank, 'SHUTDOWN_T101')
  out.push(check('7009-8b-7', sdCmdDl, sdCmdDl ? 'SHUTDOWN_T101/COMMAND.A_CV datalink (Multi-Item Select) on Tank101' : 'Add datalink DVSYS.SHUTDOWN_T101/COMMAND.A_CV with Data Entry Expert > Multi-Item Select'))

  const sdDynOk = hasDynSfc(savedTank, 'SHUTDOWN_T101') && hasCommandDatalink(savedTank, 'SHUTDOWN_T101')
  out.push(check('7009-8b-8', sdDynOk, sdDynOk ? 'dynSFC_ (SHUTDOWN_T101) placed and Tank101 saved' : 'Add frsSFCandPhases > dynSFC_ (MODULE = SHUTDOWN_T101) to Tank101 and Save'))

  const sdHist = sdLife?.history ?? []
  const sdStartIdx = sdHist.findIndex(h => /^COMMAND := \$sfc_commands:Start Sequence/.test(h))
  const sdCompIdx = sdHist.findIndex((h, i) => i > sdStartIdx && h === 'SFC complete')
  const sdCompletedOk = sdStartIdx >= 0 && sdCompIdx > sdStartIdx

  out.push(check('7009-8b-9', suCompletedOk && sdDeployedOk, suCompletedOk && sdDeployedOk ? 'Tank101 started up using STARTUP_T101' : 'In Run, run STARTUP_T101 (Start Sequence) after downloading SHUTDOWN_T101'))
  out.push(
    check(
      '7009-8b-10',
      suCompletedOk && sdCompletedOk,
      suCompletedOk && sdCompletedOk
        ? 'SHUTDOWN_T101 executed via Start Sequence and shut down Tank101 to Sequence Completed'
        : 'Set SHUTDOWN_T101/COMMAND to Start Sequence and verify it shuts down MTR-102, XV-101, and FIC-102 to Sequence Completed'
    )
  )

  // ---- Optional Workshop 1: Create Messages (p. 328) -------------------------------------------------------------
  const builtinSetNames = new Set(['$sfc_initial_states', '$sfc_commands', '$sfc_states', '$phase_restart_types', 'mtr2-sp', 'mtr2-pv', 'vlvnc', 'vlvnc-pv'])
  const customMsgSets = Object.values(main.namedSets.configured).filter(ns => !builtinSetNames.has(ns.name) && ns.entries.length >= 3)
  out.push(
    check(
      '7009-8c-1',
      customMsgSets.length > 0,
      customMsgSets.length > 0
        ? `Message Named Set configured (${customMsgSets.map(s => s.name).join(', ')})`
        : 'Create a Named Set with at least 3 operator status messages in Setup > Named Sets'
    )
  )

  const msgHost = (['STARTUP_T101', 'SHUTDOWN_T101'] as const).find(n => {
    const p = main.sfcLifecycle[n]?.draft.parameters?.MESSAGE
    return p?.type === 'NAMED_SET' && !builtinSetNames.has(p.namedSet)
  })
  out.push(
    check(
      '7009-8c-2',
      !!msgHost,
      msgHost
        ? `SFC parameter MESSAGE configured on ${msgHost}`
        : 'Create an SFC parameter named MESSAGE of type Named Set on STARTUP_T101 (or SHUTDOWN_T101)'
    )
  )

  const msgDeployedAndLinked =
    !!msgHost &&
    !!main.sfcLifecycle[msgHost]?.deployed?.parameters?.MESSAGE &&
    (main.sfcLifecycle[msgHost]?.deployed?.steps ?? []).some(st =>
      st.actions.some(a => a.kind === 'namedSet' && a.parameter === 'MESSAGE')
    ) &&
    !!savedTank?.elements.some(
      e => e.type === 'datalink' && (e.tag ?? '').toUpperCase() === msgHost && (e.path ?? '').toUpperCase() === 'MESSAGE'
    )
  out.push(
    check(
      '7009-8c-3',
      msgDeployedAndLinked,
      msgDeployedAndLinked
        ? `${msgHost}/MESSAGE updated by step actions, downloaded, and displayed on saved Tank101`
        : 'Add step actions updating MESSAGE, Save & Download the SFC, and add a MESSAGE datalink to Tank101 (Save Tank101)'
    )
  )

  // ---- Optional Workshop 2: Reset MTR-102's Lock (p. 329) --------------------------------------------------------
  const resetLockDeployed = (suLife?.deployed?.steps ?? []).some(st =>
    st.actions.some(a => a.kind === 'deviceReset' && a.tag === 'MTR-102' && a.reset)
  )
  out.push(
    check(
      '7009-8d-1',
      resetLockDeployed,
      resetLockDeployed
        ? "STARTUP_T101 resets MTR-102's lock ('//MTR-102/DC1/RESET_D.CV' := 1) and is downloaded"
        : "Add an action '//MTR-102/DC1/RESET_D.CV' := 1 to STARTUP_T101, Save, and Download"
    )
  )

  // ---- Optional Workshop 3: Add Alarm (p. 330) -------------------------------------------------------------------
  const alarmHost = (['STARTUP_T101', 'SHUTDOWN_T101'] as const).find(n => {
    const dep = main.sfcLifecycle[n]?.deployed
    if (!dep) return false
    const alarms = Object.values(dep.alarms ?? {}).filter(a => a.enabled && dep.blocks?.[a.block] && dep.alarmTypes?.[a.type])
    if (!alarms.length) return false
    return dep.steps.some(st => st.actions.some(a => a.kind === 'block' && alarms.some(al => al.block === a.block)))
  })
  out.push(
    check(
      '7009-8e-1',
      !!alarmHost,
      alarmHost
        ? `Execution-time SFC alarm configured, started by Non-Boolean step action, and downloaded on ${alarmHost}`
        : 'Configure an Alarm Type, ALARM Function Block (ACTION_TIME), enabled SFC Alarm, and Non-Boolean step action, then Save & Download'
    )
  )

  return out
}
