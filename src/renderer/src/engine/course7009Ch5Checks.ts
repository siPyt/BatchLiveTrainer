import type { Course7009Ctx } from './course7009Registry'
import type { StepCheck } from './workshopChecks'
import type { EventLogEntry } from './types'
import { useDv09Cm } from './dv09Cm'
import { downloadedColdRestartMinutes } from './course7009M5'

// Live checks of Course 7009 Module 5, Workshop – Controller Cold Restart (pp 233-236). Each step looks for its evidence in the
// Event Journal after the evidence of the step before it, so the steps verify in the order of the workshop.

const check = (id: string, ok: boolean, detail: string): StepCheck => ({ id, verdict: ok ? 'verified' : 'pending', detail })

const find = (events: EventLogEntry[], tag: string | null, re: RegExp, after = -1): number =>
  events.findIndex((e, i) => i > after && (tag === null || e.tag === tag) && re.test(e.description))
const findLast = (events: EventLogEntry[], tag: string, re: RegExp): number => {
  for (let i = events.length - 1; i >= 0; i--) if (events[i].tag === tag && re.test(events[i].description)) return i
  return -1
}

const ext = (text: string | undefined): { restore?: boolean; params?: { name: string; restore?: boolean }[] } | null => {
  try { return text ? (JSON.parse(text) as { ext?: { restore?: boolean; params?: { name: string; restore?: boolean }[] } }).ext ?? null : null } catch { return null }
}

export function checkCourse7009Ch5(ctx: Course7009Ctx): StepCheck[] {
  const { main, library } = ctx
  const events = main.eventLog
  const ctl = Object.values(main.hardware.controllers).find(c => c.commissioned)?.tag ??
    library.assignments['LEVEL-101'] ?? Object.keys(main.hardware.controllers)[0] ?? ''
  const c = main.hardware.controllers[ctl]
  const out: StepCheck[] = []

  out.push(check('7009-5a-1', !!c && c.coldRestartMinutes === 5,
    c ? `Cold Restart of ${ctl} = ${c.coldRestartMinutes === 5 ? 'Enabled Within A Time Limit, 5 minutes' : `${c.coldRestartMinutes} min`}` : 'Commission the controller first'))

  const setup = find(events, ctl, /^Changed Setup Data downloaded to /)
  const setupOk = setup >= 0 && downloadedColdRestartMinutes(ctl) === 5
  out.push(check('7009-5a-2', setupOk,
    setupOk ? `${ctl} has cold restart 5 min in memory (Changed Setup Data)` : 'Right-click CTLR > Download > Changed Setup Data'))

  const firstRestart = setup >= 0 ? find(events, ctl, /^Cold restart succeeded/, setup) : -1
  out.push(check('7009-5a-3', firstRestart >= 0,
    firstRestart >= 0 ? `${ctl} lost power and came back by itself (cold restart)` : 'Physical Network > Power Loss on CTLR, wait about 45 s, then Restore Power'))

  const cm = useDv09Cm.getState().cms['LEVEL-101']
  const casSp = cm?.params?.find(p => p.name === 'CAS_SP')
  out.push(check('7009-5a-4', !!cm?.restoreAfterRestart,
    cm?.restoreAfterRestart ? 'LEVEL-101: Restore parameter values after restart checked' : 'LEVEL-101 Properties > General > Restore parameter values after restart'))
  out.push(check('7009-5a-5', !!casSp?.restore,
    casSp?.restore ? 'CAS_SP: Restore parameter value after restart checked' : 'Double-click CAS_SP > Restore parameter value after restart'))

  const deployed = ext(cm?.deployed)
  const level = main.modules['LEVEL-101']
  const deployedOk = !!deployed?.restore && !!deployed.params?.find(p => p.name === 'CAS_SP')?.restore && level?.type === 'AO' && level.downloaded === true
  out.push(check('7009-5a-6', deployedOk,
    deployedOk ? 'LEVEL-101 downloaded with both Restore options' : 'Save LEVEL-101 and Download it'))

  const download = deployedOk ? findLast(events, 'LEVEL-101', /^Module downloaded to /) : -1
  const wrote = download >= 0 ? find(events, 'LEVEL-101', /^CAS_SP\.CV set to 550$/, download) : -1
  out.push(check('7009-5a-7', wrote >= 0,
    wrote >= 0 ? 'On-line CAS_SP set to 550 after the download' : 'Change the on-line value of CAS_SP to 550 (after downloading LEVEL-101)'))

  const secondRestart = wrote >= 0 ? find(events, ctl, /^Cold restart succeeded/, wrote) : -1
  const restored = secondRestart >= 0 ? find(events, 'LEVEL-101', /^LEVEL-101\/CAS_SP restored to 550 from NVM/, secondRestart) : -1
  out.push(check('7009-5a-8', restored >= 0,
    restored >= 0 ? 'After the cold restart CAS_SP came back as 550 (restored from NVM)' : 'Power Loss on CTLR, wait about 30 s, Restore Power, and check CAS_SP'))

  return out
}
