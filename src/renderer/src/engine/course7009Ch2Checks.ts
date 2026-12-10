import { controllerHardwarePending } from './controllerConfig'
import { DV09_DST_PLAN } from './dv09Ch2Checks'
import { ciocNeedsDownload, COURSE_7009_START_CONTROLLER, START_CIOC } from './course7009M2'
import { charmController, type CharmFunctionality, type HardwareState } from './hardware'
import type { EventLogEntry } from './types'
import type { StepCheck } from './workshopChecks'

const check = (id: string, ok: boolean, detail: string): StepCheck => ({ id, verdict: ok ? 'verified' : 'pending', detail })

export const COURSE_7009_TRAD_PLAN = DV09_DST_PLAN

export const CHARM_DST_PLAN: { slot: number; functionality: CharmFunctionality; baseDst: string; enabled: boolean }[] = [
  { slot: 1, functionality: 'Analog Input 4-20mA', baseDst: 'LT-1', enabled: true },
  { slot: 2, functionality: 'Analog Output 4-20mA', baseDst: 'LY-1', enabled: true },
  { slot: 3, functionality: 'Analog Input 4-20mA', baseDst: 'FT-2', enabled: true },
  { slot: 4, functionality: 'Analog Output 4-20mA', baseDst: 'FY-2', enabled: true },
  { slot: 5, functionality: 'Not Used', baseDst: '', enabled: false },
  { slot: 6, functionality: 'Not Used', baseDst: '', enabled: false },
  { slot: 7, functionality: 'Discrete Input', baseDst: 'LSO-1', enabled: true },
  { slot: 8, functionality: 'Discrete Output', baseDst: 'XV-1', enabled: true },
  { slot: 9, functionality: 'Discrete Input', baseDst: 'XI-2', enabled: true },
  { slot: 10, functionality: 'Discrete Output', baseDst: 'ZX-2', enabled: true }
]

export const COURSE_7009_CHARM_PLAN = CHARM_DST_PLAN

function matchesCharmDst(actual: string, baseDst: string): boolean {
  const up = actual.trim().toUpperCase()
  if (!up || up.startsWith('CHM1-')) return false
  return up === baseDst || (up.startsWith(baseDst) && /^[A-Z0-9_-]+$/.test(up.slice(baseDst.length)))
}

/** Course 7009 Module 2 (pp 66-105): Plant Areas & Alarms/Events, Controller Commissioning & Placeholders, Traditional & CHARM DSTs, Control Network Download and Diagnostics. */
export function checkCourse7009Ch2(
  areas: string[],
  hw: HardwareState,
  events: EventLogEntry[],
  subscribedAreas: string[] | null = null
): StepCheck[] {
  // 1. Defining Plant Areas (pp 66-68)
  const hasAreaA = areas.includes('PLANT_AREA_A')
  const hasAreaB = areas.includes('PLANT_AREA_B')
  const assignedAreaA = (hw.workstationAreas ?? []).includes('PLANT_AREA_A') || (subscribedAreas ?? []).includes('PLANT_AREA_A')

  // 2. Commissioning the Controller (pp 83-85)
  const decomIdentifyStart = events.findIndex(e => e.tag === COURSE_7009_START_CONTROLLER && /identify flashing started/.test(e.description))
  const decomIdentifyStop = events.findIndex((e, i) => i > decomIdentifyStart && decomIdentifyStart >= 0 && e.tag === COURSE_7009_START_CONTROLLER && /identify flashing stopped/.test(e.description))

  const firstCommAt = events.findIndex(e => /^Controller commissioned and added to the control network/.test(e.description) && e.tag !== COURSE_7009_START_CONTROLLER)
  const firstNamed = firstCommAt >= 0 ? events[firstCommAt].tag : ''
  const activeController = Object.values(hw.controllers).find(c => c.commissioned)
  const placeholder = firstNamed ? hw.placeholders?.[firstNamed] : undefined
  const hasDescription = !!(activeController?.description.trim() || placeholder?.description.trim())
  const hasRedundancy = !!(activeController ? activeController.networkRedundant : firstCommAt >= 0)
  const senseAfterComm = firstCommAt >= 0 && events.some((e, i) => i > firstCommAt && e.tag === firstNamed && /^I\/O auto-sense complete/.test(e.description))
  const step2Ok = firstCommAt >= 0 && hasDescription && hasRedundancy && senseAfterComm

  const statusHelpOk = events.some(e => e.category === 'DIAGNOSTIC' && /^Controller status indicators help viewed/.test(e.description))

  const commIdentifyStart = firstCommAt >= 0
    ? events.findIndex((e, i) => i > firstCommAt && e.tag !== COURSE_7009_START_CONTROLLER && /identify flashing started/.test(e.description))
    : -1
  const commIdentifyStop = commIdentifyStart >= 0
    ? events.findIndex((e, i) => i > commIdentifyStart && e.tag === events[commIdentifyStart].tag && /identify flashing stopped/.test(e.description))
    : -1

  const decommAt = firstCommAt >= 0
    ? events.findIndex((e, i) => i > firstCommAt && /^Controller decommissioned/.test(e.description))
    : -1
  const recommAt = decommAt >= 0
    ? events.findIndex((e, i) => i > decommAt && /dropped onto placeholder/.test(e.description))
    : -1
  const step6Ok = recommAt > decommAt && !!activeController && activeController.commissioned

  // 3A. Traditional DSTs (pp 90-91)
  const cards = Object.values(hw.traditionalCards ?? {}).filter(card => !!activeController && card.controllerTag === activeController.tag && !card.charm)
  const tradConfigured = (plan: (typeof DV09_DST_PLAN)[number]): boolean => {
    const card = cards.find(x => x.slot === plan.slot)
    return !!card && card.type === plan.type && plan.dsts.every((dst, idx) => {
      const ch = card.channels.find(x => x.channel === idx + 1)
      return !!ch && ch.dst.toUpperCase() === dst && ch.enabled
    })
  }
  const allTrad = DV09_DST_PLAN.every(tradConfigured)

  // 3B. CHARM DSTs (pp 95-96)
  const commCioc = Object.values(hw.ciocs ?? {}).find(ci => ci.commissioned && ci.tag !== START_CIOC)
  const charmStep1 = !!commCioc && commCioc.charmsSensed && commCioc.charms.length >= 10
  const charmStep2 = !!commCioc && CHARM_DST_PLAN.every(spec => {
    const ch = commCioc.charms.find(x => x.slot === spec.slot)
    if (!ch || ch.functionality !== spec.functionality || ch.enabled !== spec.enabled) return false
    return spec.enabled ? matchesCharmDst(ch.dst, spec.baseDst) : true
  })
  const charmStep3Controllers = commCioc ? [...new Set(commCioc.charms.filter(ch => ch.enabled).map(ch => charmController(commCioc, ch)))] : []
  const isCommissioned = (tag: string | null | undefined): boolean => !!tag && !!hw.controllers[tag]?.commissioned
  const charmStep3 = !!commCioc && (commCioc.charms.some(ch => ch.enabled)
    ? charmStep3Controllers.every(isCommissioned)
    : isCommissioned(commCioc.assignedController))

  // 4. Download Control Network & Launch Diagnostics (pp 103-105)
  const dstsReady = allTrad || (charmStep2 && charmStep3)
  let netDownloadAt = -1
  for (let i = events.length - 1; i >= 0; i--) {
    if (/^Control Network download complete/.test(events[i].description)) { netDownloadAt = i; break }
  }
  const verifiedDownload = netDownloadAt >= 0 && /configuration verified/.test(events[netDownloadAt].description)
  const anyCiocPending = Object.values(hw.ciocs ?? {}).some(ci => ciocNeedsDownload(ci))
  const noTriangles = !!activeController && !controllerHardwarePending(activeController, hw) && !anyCiocPending
  const stepDl1 = dstsReady && netDownloadAt >= 0
  const stepDl2 = stepDl1 && verifiedDownload && noTriangles
  const diagAfterDownload = netDownloadAt >= 0 && events.some((e, i) => i > netDownloadAt && /^DeltaV Diagnostics launched/.test(e.description))

  return [
    check('7009-2a-1', hasAreaA, hasAreaA ? 'PLANT_AREA_A created' : 'Create PLANT_AREA_A'),
    check('7009-2a-2', hasAreaB, hasAreaB ? 'PLANT_AREA_B created' : 'Create PLANT_AREA_B'),
    check('7009-2a-3', assignedAreaA, assignedAreaA ? 'PLANT_AREA_A assigned to Alarms & Events' : 'Assign PLANT_AREA_A to PROPLUS Alarms & Events'),

    check('7009-2c-1', decomIdentifyStart >= 0 && decomIdentifyStop > decomIdentifyStart,
      decomIdentifyStop > decomIdentifyStart ? 'Decommissioned controller identified' : 'Flash & stop flashing CTLR-02F896'),
    check('7009-2c-2', step2Ok,
      step2Ok ? `Commissioned ${firstNamed} with description, redundancy & Auto-sense`
        : activeController?.tag === COURSE_7009_START_CONTROLLER
          ? `The controller is commissioned under its default name ${COURSE_7009_START_CONTROLLER}; Step 2 needs a name such as CTLR`
          : 'Commission controller with name, description, redundancy & Auto-sense'),
    check('7009-2c-3', statusHelpOk,
      statusHelpOk ? 'Status indicators Help viewed' : 'Open Help > Status indicators on controller'),
    check('7009-2c-4', commIdentifyStart >= 0 && commIdentifyStop > commIdentifyStart,
      commIdentifyStop > commIdentifyStart ? 'Commissioned controller identified' : 'Flash & stop flashing commissioned controller'),
    check('7009-2c-5', decommAt >= 0,
      decommAt >= 0 ? 'Decommissioned to placeholder' : 'Right-click controller > Decommission'),
    check('7009-2c-6', step6Ok,
      step6Ok ? `Re-commissioned onto placeholder ${activeController?.tag}` : 'Commission controller back onto placeholder'),

    ...DV09_DST_PLAN.map(p => check(`7009-2t-${p.slot}`, tradConfigured(p),
      tradConfigured(p) ? `C0${p.slot} (${p.dsts[0]}, ${p.dsts[1]}) enabled` : `Configure C0${p.slot}: ${p.dsts[0]} & ${p.dsts[1]}`)),

    check('7009-2m-1', charmStep1, charmStep1 ? `${commCioc?.tag} commissioned & CHARMs sensed`
      : hw.ciocs?.[START_CIOC]?.commissioned
        ? `The CIOC is commissioned under its default name ${START_CIOC}; Step 1 asks you to name it (right-click it > Properties > Name, e.g. CIOC)`
        : 'Commission CIOC & Auto-sense CHARMs'),
    check('7009-2m-2', charmStep2, charmStep2 ? 'CHM1-01..10 configured' : 'Configure CHM1-01..04, 07..10 & uncheck 05..06'),
    check('7009-2m-3', charmStep3, charmStep3
      ? `Assigned to ${(charmStep3Controllers.length ? charmStep3Controllers : [commCioc?.assignedController]).join(', ')}`
      : 'Assign the CHARMs to the controller (drag the CIOC onto Assigned I/O)'),

    check('7009-2d-1', stepDl1, stepDl1 ? 'Control Network downloaded' : 'Configure DSTs, then Download > Control Network'),
    check('7009-2d-2', stepDl2, stepDl2 ? 'Verified & blue triangles cleared' : 'Keep Verify checked & clear blue triangles'),
    check('7009-2d-3', stepDl2 && diagAfterDownload, stepDl2 && diagAfterDownload ? 'Diagnostics launched after download' : 'Launch Diagnostics after download')
  ]
}
