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
    check('7009-1a-4', logonAt >= 0, logonAt >= 0
      ? 'Step 4. Logged on to DeltaV through FlexLock / DeltaV Logon as admin123'
      : 'Step 4. Click Lock Workstation (FlexLock) and log on to DeltaV as admin123 with password admin123'),
    check('7009-1a-5', optionsOpened, optionsOpened
      ? 'Step 5. Opened the upper-left FlexLock menu and inspected the FlexLock options'
      : 'Step 5. Left-click the lock icon in the upper-left corner of the FlexLock window'),
    check('7009-1a-6', windowsDesktop, windowsDesktop
      ? 'Step 6. Selected Windows Desktop in the FlexLock window after completing DeltaV Logon'
      : 'Step 6. Click Windows Desktop in the FlexLock window after logging on as admin123'),
    check('7009-1a-7', explorerLaunched, explorerLaunched
      ? 'Step 7a. Launched DeltaV Explorer (Control Network: PROPLUS; Decommissioned Nodes: CTLR-02F896)'
      : 'Step 7a. Launch DeltaV Explorer'),
    check('7009-1a-8', studioLaunched, studioLaunched
      ? 'Step 7b. Launched DeltaV Control Studio'
      : 'Step 7b. Launch Control Studio'),
    check('7009-1a-9', operateLaunched, operateLaunched
      ? 'Step 7c. Launched DeltaV Operate with default picture DeltaV (DeltaV.grf)'
      : 'Step 7c. Launch DeltaV Operate'),
    check('7009-1a-10', diagnosticsLaunched, diagnosticsLaunched
      ? 'Step 7d. Launched DeltaV Diagnostics (Control Network: PROPLUS; Decommissioned Nodes: CTLR-02F896)'
      : 'Step 7d. Launch DeltaV Diagnostics')
  ]
}
