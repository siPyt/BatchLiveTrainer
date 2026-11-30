import type { EventLogEntry } from './types'
import type { Picture } from './pictureStore'
import type { StepCheck } from './workshopChecks'
import { DELTAV_PIC } from './dv09Operate'

const check = (id: string, ok: boolean, detail: string): StepCheck => ({ id, verdict: ok ? 'verified' : 'pending', detail })

/** Course 7009 Chapter 1 (pp 55-57): FlexLock + DeltaV Logon (admin123 / admin123), FlexLock options & Windows Desktop, and launching the four DeltaV applications. */
export function checkCourse7009Ch1(events: EventLogEntry[], pictures: Record<string, Picture>): StepCheck[] {
  let logonAt = -1
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i]
    if (e.category === 'SECURITY' && /^User logged on/.test(e.description) && e.tag.toLowerCase() === 'admin123') {
      logonAt = i
      break
    }
  }
  const firstAdminLogonAt = events.findIndex(e => e.category === 'SECURITY' && /^User logged on/.test(e.description) && e.tag.toLowerCase() === 'admin123')
  const optionsOpened = events.some(e => e.category === 'SECURITY' && e.tag === 'FlexLock' && /^FlexLock options menu opened/.test(e.description))
  const windowsDesktop = firstAdminLogonAt >= 0 && events.some((e, i) => i > firstAdminLogonAt && e.category === 'SECURITY' && e.tag === 'FlexLock' && /^FlexLock Windows Desktop selected/.test(e.description))
  const explorerLaunched = events.some(e => e.category === 'DIAGNOSTIC' && /^DeltaV Explorer launched/.test(e.description))
  const studioLaunched = events.some(e => e.category === 'DIAGNOSTIC' && /^DeltaV Control Studio launched/.test(e.description))
  const operateLaunched = events.some(e => e.category === 'DIAGNOSTIC' && /^DeltaV Operate launched/.test(e.description)) && !!pictures[DELTAV_PIC]
  const diagnosticsLaunched = events.some(e => e.category === 'DIAGNOSTIC' && /^DeltaV Diagnostics launched/.test(e.description))

  return [
    check('7009-1a-4', logonAt >= 0, logonAt >= 0 ? 'Logged on as admin123' : 'Log on as admin123 / admin123'),
    check('7009-1a-5', optionsOpened, optionsOpened ? 'FlexLock options menu opened' : 'Left-click upper-left FlexLock icon'),
    check('7009-1a-6', windowsDesktop, windowsDesktop ? 'Windows Desktop selected' : 'Click Windows Desktop in FlexLock'),
    check('7009-1a-7', explorerLaunched, explorerLaunched ? 'DeltaV Explorer launched' : 'Launch DeltaV Explorer'),
    check('7009-1a-8', studioLaunched, studioLaunched ? 'Control Studio launched' : 'Launch Control Studio'),
    check('7009-1a-9', operateLaunched, operateLaunched ? 'DeltaV Operate launched (DeltaV.grf)' : 'Launch DeltaV Operate'),
    check('7009-1a-10', diagnosticsLaunched, diagnosticsLaunched ? 'DeltaV Diagnostics launched' : 'Launch DeltaV Diagnostics')
  ]
}
