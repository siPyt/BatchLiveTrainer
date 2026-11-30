import type { Course7009Ctx } from './course7009Registry'
import type { StepCheck } from './workshopChecks'
import type { EventLogEntry } from './types'
import { signatureFor, useDv09Cm } from './dv09Cm'
import type { Picture } from './pictureStore'
import { PICTURE_TEMPLATES } from './pictureObjects'
import { MAIN_TEMPLATE_TEXT, OVW_REF, savedPicture, sameName } from './dv09Operate'

const check = (id: string, ok: boolean, detail: string): StepCheck => ({ id, verdict: ok ? 'verified' : 'pending', detail })

const find = (events: EventLogEntry[], tag: string, re: RegExp, after = -1): number =>
  events.findIndex((e, i) => i > after && e.tag === tag && re.test(e.description))
const findAny = (events: EventLogEntry[], re: RegExp, after = -1): number =>
  events.findIndex((e, i) => i > after && re.test(e.description))

interface SavedSig {
  ioDst: string
  doIoDst?: string
  modeTarget: string | null
  alarmOn: boolean | null
  alarmEnabled: boolean | null
  primary: string
  controller: string
}
const parseSig = (text: string | undefined): SavedSig | null => {
  try { return text ? JSON.parse(text) as SavedSig : null } catch { return null }
}

const matchesDstBase = (actual: string | undefined, base: string): boolean => {
  const up = (actual ?? '').trim().toUpperCase()
  return up === base || (up.startsWith(base) && /^[A-Z0-9_-]+$/.test(up.slice(base.length)))
}

/** Course 7009 Module 3 (pp 118-159): composite XV-101 (DI1 + DO1), Tank101 picture, SP_D & PV_D datalinks, static text, Valve12 dynamo, and Run verification. */
export function checkCourse7009Ch3(ctx: Course7009Ctx): StepCheck[] {
  const { main, library, pictures } = ctx
  const cms = useDv09Cm.getState().cms
  const events = main.eventLog
  const controller = Object.values(main.hardware.controllers).find(c => c.trackDownload && c.commissioned)
  const ctl = controller?.tag ?? ''
  const out: StepCheck[] = []

  // ---- 1. Workshop – Creating Module XV-101 (pp 118-123) ---------------------------------------------------------
  {
    const tag = 'XV-101'
    const cm = cms[tag]
    const anyDisc = Object.values(cms).find(c => c.template === 'DISCRETE' && c.area === 'PLANT_AREA_A')
    const m = main.modules[tag]
    const di = m?.type === 'DI' ? m : undefined
    const alarm = di?.alarms.find(a => a.type === 'HI')
    const inDst = main.hardware.discreteBindings?.[tag] ?? ''
    const outDst = main.hardware.discreteOutputBindings?.[tag] ?? ''
    const saved = parseSig(cm?.saved)
    const deployed = parseSig(cm?.deployed)
    const curSig = signatureFor(main, library.assignments, cm)

    const step2Ok = !!anyDisc
    const step3Ok = !!cm && cm.template === 'DISCRETE' && cm.area === 'PLANT_AREA_A'
    const step4Ok = !!cm && find(events, tag, /^Control Studio opened/) >= 0
    const step5Ok = !!cm && cm.filters.includes('Quick Configuration') && cm.filters.includes('Common Configuration')
    const step7Ok = !!di && matchesDstBase(inDst, 'LSO-1')
    const step8Ok = !!di && di.alarmOnValue === false && !!alarm?.enabled
    const step9Ok = !!cm && cm.blocks.some(b => b.type === 'DO') && !!di?.hasDoBlock
    const step10Ok = !!di?.hasDoBlock && matchesDstBase(outDst, 'XV-1')
    const step11Ok = !!di?.hasDoBlock && di.doModeTarget === 'AUTO'
    const step12Ok = !!ctl && library.assignments[tag] === ctl
    const step13Ok = !!di && sameName(di.primaryDisplay, 'Tank101')
    const step14Ok = !!cm && !!saved && matchesDstBase(saved.ioDst, 'LSO-1') && matchesDstBase(saved.doIoDst, 'XV-1')
      && saved.modeTarget === 'AUTO' && saved.alarmOn === false && saved.alarmEnabled === true
      && saved.primary.toUpperCase() === 'TANK101' && saved.controller === ctl && ctl !== ''
    const downloadAt = find(events, tag, /^Module downloaded to /)
    const step15Ok = step14Ok && !!deployed && matchesDstBase(deployed.ioDst, 'LSO-1') && matchesDstBase(deployed.doIoDst, 'XV-1')
      && deployed.controller === ctl && di?.downloaded === true && downloadAt >= 0 && cm?.deployed === curSig
    const onlineAt = downloadAt >= 0 ? find(events, tag, /^On-Line view selected in Control Studio/, downloadAt) : -1
    const writeOneAt = onlineAt >= 0 ? find(events, tag, /^XV-101\/DO1\/SP_D set to 1$/, onlineAt) : -1
    const pvOneOk = writeOneAt >= 0 && (
      find(events, tag, /^XV-101\/DI1\/PV_D changed to 1/, writeOneAt) >= 0 ||
      find(events, tag, /^XV-101\/DO1\/OUT_D: card .* is on/, writeOneAt) >= 0 ||
      (di?.state === true && !di.ioBad)
    )

    out.push(check('7009-3a-2', step2Ok, step2Ok ? 'DISCRETE copied to PLANT_AREA_A' : 'Drag DISCRETE template to PLANT_AREA_A'))
    out.push(check('7009-3a-3', step3Ok, step3Ok ? 'Renamed to XV-101' : 'Rename DISCRETE module to XV-101'))
    out.push(check('7009-3a-4', step4Ok, step4Ok ? 'Opened in Control Studio' : 'Open XV-101 with Control Studio'))
    out.push(check('7009-3a-5', step5Ok, step5Ok ? 'Quick & Common Configuration checked' : 'Check Quick & Common Configuration in Filtered by'))
    out.push(check('7009-3a-7', step7Ok, step7Ok ? `DI1/IO_IN bound to ${inDst}` : 'Set DI1 IO_IN to LSO-1'))
    out.push(check('7009-3a-8', step8Ok, step8Ok ? 'DISC_ALM enabled on value 0' : 'Enable Discrete Alarm on value 0'))
    out.push(check('7009-3a-9', step9Ok, step9Ok ? 'DO1 block added from IO palette' : 'Drag Discrete Output onto diagram'))
    out.push(check('7009-3a-10', step10Ok, step10Ok ? `DO1/IO_OUT bound to ${outDst}` : 'Set DO1 IO_OUT to XV-1'))
    out.push(check('7009-3a-11', step11Ok, step11Ok ? 'DO1 MODE target is Auto' : 'Change DO1 MODE target from Cascade to Auto'))
    out.push(check('7009-3a-12', step12Ok, step12Ok ? `Assigned to ${ctl}` : 'Click Assign To Node'))
    out.push(check('7009-3a-13', step13Ok, step13Ok ? 'Primary control set to Tank101' : 'Set Primary control display to Tank101'))
    out.push(check('7009-3a-14', step14Ok, step14Ok ? 'XV-101 saved' : 'Save XV-101 after configuring all fields'))
    out.push(check('7009-3a-15', step15Ok, step15Ok ? `Downloaded to ${ctl}` : 'Download XV-101 from Control Studio'))
    out.push(check('7009-3a-16', onlineAt >= 0, onlineAt >= 0 ? 'On-Line view opened' : 'Click On-Line after downloading'))
    out.push(check('7009-3a-17', pvOneOk, pvOneOk ? 'DO1/SP_D = 1 drove DI1/PV_D = 1' : 'Select DO1, set SP_D = 1 & verify DI1/PV_D = 1'))
  }

  // ---- 2. Workshop – Creating a New Picture (pp 129-132) ---------------------------------------------------------
  const now: Picture | undefined = pictures.TANK101
  const saved = savedPicture(now)
  const launchAt = findAny(events, /^DeltaV Operate launched/)
  const configureAt = findAny(events, /^Operate switched to Configure/, launchAt)
  const picCreated = !!now && now.template === 'MAIN'
  const bgChanged = !!now && now.background !== undefined && now.background !== PICTURE_TEMPLATES.MAIN.background
  const midDeleted = !!now && now.template === 'MAIN' && !now.elements.some(e => e.type === 'text' && e.content === MAIN_TEMPLATE_TEXT)
  const navSet = !!now && sameName(now.previousPicture, 'Ovw_ref') && sameName(now.nextPicture, 'alarmList')
  const picSaved = !!saved && saved.template === 'MAIN' && sameName(saved.previousPicture, 'Ovw_ref')
    && sameName(saved.nextPicture, 'alarmList') && !saved.elements.some(e => e.content === MAIN_TEMPLATE_TEXT)

  out.push(check('7009-3b-1', launchAt >= 0, launchAt >= 0 ? 'DeltaV Operate launched' : 'Click DeltaV Operate (Run) on Explorer'))
  out.push(check('7009-3b-2', launchAt >= 0 && configureAt >= 0, configureAt >= 0 ? 'Switched to Configure (CTRL-W)' : 'Press CTRL-W to switch to Configure'))
  out.push(check('7009-3b-3', picCreated, picCreated ? 'Tank101 created from main template' : 'Create Tank101 from main template'))
  out.push(check('7009-3b-4', bgChanged, bgChanged ? `Background set to ${now?.background}` : 'Change background via Edit > Picture...'))
  out.push(check('7009-3b-5', midDeleted, midDeleted ? 'Middle template text deleted' : 'Select "Template" text and delete it'))
  out.push(check('7009-3b-6', navSet, navSet ? 'Previous = Ovw_ref.grf, Next = alarmList.grf' : 'Set Previous = Ovw_ref.grf & Next = alarmList.grf'))
  out.push(check('7009-3b-7', picSaved, picSaved ? 'Tank101 saved' : 'Save Tank101 (File > Save)'))

  // ---- 3. Workshop – Adding a Datalink (pp 140-143) --------------------------------------------------------------
  const stamperAt = findAny(events, /^Datalink Stamper selected/)
  const builderAt = stamperAt >= 0 ? findAny(events, /^Expression Builder opened/, stamperAt) : -1
  const browseAt = builderAt >= 0 ? findAny(events, /^Browse DeltaV Control Parameters started/, builderAt) : -1
  const dl = (tag: string, path: string) => now?.elements.find(e => e.type === 'datalink' && e.tag === tag && e.path?.toUpperCase() === path)
  const spLink = dl('XV-101', 'DO1/SP_D')
  const pvLink = dl('XV-101', 'DI1/PV_D')
  const spOk = !!spLink && spLink.entry?.method === 'DISCRETE'
  const pvOk = !!pvLink && !pvLink.entry
  const dlColored = (!!spLink && spLink.color !== undefined) || (!!pvLink && pvLink.color !== undefined)

  out.push(check('7009-3c-1', stamperAt >= 0, stamperAt >= 0 ? 'Datalink Stamper selected' : 'Click Datalink Stamper in DeltaV_ToolBox'))
  out.push(check('7009-3c-2', builderAt >= 0, builderAt >= 0 ? 'Expression Builder opened' : 'Click ellipsis (…) to open Expression Builder'))
  out.push(check('7009-3c-3', browseAt >= 0, browseAt >= 0 ? 'Parameter Browser opened' : 'Click DeltaV tab > Browse DeltaV Control Parameters'))
  out.push(check('7009-3c-4', spOk, spOk ? 'XV-101/DO1/SP_D (In-Place) stamped' : 'Stamp XV-101/DO1/SP_D.F_CV with In-Place entry'))
  out.push(check('7009-3c-5', pvOk, pvOk ? 'XV-101/DI1/PV_D (None) stamped' : 'Stamp XV-101/DI1/PV_D.F_CV with Data Entry None'))
  out.push(check('7009-3c-6', dlColored, dlColored ? 'Datalink color modified' : 'Modify datalink color via View > Color Selections'))

  // ---- 4. Workshop – Creating Text (pp 147-152) ------------------------------------------------------------------
  const texts = now?.elements.filter(e => e.type === 'text' && !!e.content && e.group !== 'TITLE' && e.content !== MAIN_TEMPLATE_TEXT) ?? []
  const txtAdded = texts.length >= 2
  const txtColored = texts.some(e => e.color !== undefined)
  const propCaptionOk = find(events, 'TANK101', /Text caption changed to .* \(Property Window\)/) >= 0
  const capEditorOk = findAny(events, /^Text Caption Editor opened/) >= 0 && find(events, 'TANK101', /^Text Caption Editor: Write Caption/) >= 0
  const fontMenuOk = find(events, 'TANK101', /^Text font set in the Font dialog/) >= 0
  const fontAltOk = find(events, 'TANK101', /^(Text font set with the Font button|Text FontName \/ FontSize \/ FontStyle set in the Property Window)/) >= 0

  out.push(check('7009-3d-1', txtAdded, txtAdded ? `${texts.length} text label(s) placed` : 'Place at least 2 text labels for your datalinks'))
  out.push(check('7009-3d-2', txtColored, txtColored ? 'Text color modified' : 'Change text color via Color button or View > Color Selections'))
  out.push(check('7009-3d-3', propCaptionOk, propCaptionOk ? 'Caption changed in Property Window' : 'Edit text Caption in View > Property Window'))
  out.push(check('7009-3d-4', capEditorOk, capEditorOk ? 'Updated via Text Caption Editor' : 'Use Text Caption Editor -> Write Caption'))
  out.push(check('7009-3d-5', fontMenuOk, fontMenuOk ? 'Font changed via right-click Font' : 'Right-click text -> Font...'))
  out.push(check('7009-3d-6', fontAltOk, fontAltOk ? 'Font changed via Font button / Property Window' : 'Use Toolbox Font button or Property Window Font settings'))

  // ---- 5. Workshop – Adding a Dynamo (pp 156-159) ----------------------------------------------------------------
  const hasValveDynamo = (p: Picture | null | undefined): boolean =>
    !!p && p.elements.some(e => e.type === 'dynamo' && (e.dynamoSet === 'VALVE12' || e.dynamoSet === 'VALVE17'))
  const setOpened = findAny(events, /^Dynamo set Valves2 opened/) >= 0
  const valvePlaced = hasValveDynamo(now)
  const closedAfterSave = hasValveDynamo(saved) && events.some((e, i) =>
    e.tag === 'TANK101' && /^Picture closed \(File > Close\)/.test(e.description)
    && events.slice(0, i).some(p => p.tag === 'TANK101' && /^Picture saved/.test(p.description)))
  const ovwSaved = savedPicture(pictures[OVW_REF])
  const ovwOk = !!ovwSaved && sameName(ovwSaved.nextPicture, 'Tank101')
  const closeAllAt = findAny(events, /^Window > Close All/)
  const runAt = closeAllAt >= 0 ? findAny(events, /^Operate switched to Run/, closeAllAt) : -1
  const openRunAt = runAt >= 0 ? find(events, 'TANK101', /^Picture opened in Run \(Open Main Display\)/, runAt) : -1
  const runWriteAt = openRunAt >= 0 ? find(events, 'XV-101', /^XV-101\/DO1\/SP_D set to [01]$/, openRunAt) : -1
  const runMatchOk = runWriteAt >= 0 && find(events, 'XV-101', /^XV-101\/DI1\/PV_D changed to [01]/, runWriteAt) >= 0
  const alarmOk = openRunAt >= 0 && (
    events.some((e, i) => i > openRunAt && e.tag === 'XV-101' && e.category === 'ALARM') ||
    main.alarms.some(a => a.moduleTag === 'XV-101' && a.active)
  )
  const nextAt = openRunAt >= 0 ? find(events, 'TANK101', /^Picture navigation: Next Picture to alarmList/, openRunAt) : -1
  const prevAt = openRunAt >= 0 ? find(events, 'TANK101', /^Picture navigation: Previous Picture to Ovw_ref/, openRunAt) : -1

  out.push(check('7009-3e-1', setOpened, setOpened ? 'Valves2.fds opened' : 'Double-click Valves2 under Dynamo Sets'))
  out.push(check('7009-3e-2', valvePlaced, valvePlaced ? 'Valve12 placed on Tank101' : 'Drag Valve12 from Valves2 onto Tank101'))
  out.push(check('7009-3e-3', closedAfterSave, closedAfterSave ? 'Tank101 saved & closed' : 'Save Tank101 and select File > Close'))
  out.push(check('7009-3e-4', ovwOk, ovwOk ? 'Ovw_ref Next Picture = Tank101 saved' : 'Set Ovw_ref Next Picture = Tank101 & Save'))
  out.push(check('7009-3e-5', closeAllAt >= 0 && runAt >= 0, runAt >= 0 ? 'Closed all & switched to Run' : 'Window > Close All, then WorkSpace > Switch to Run'))
  out.push(check('7009-3e-6', openRunAt >= 0, openRunAt >= 0 ? 'Tank101 opened via Open Main Display' : 'Click Open Main Display -> Tank101'))
  out.push(check('7009-3e-7', runMatchOk, runMatchOk ? 'SP_D toggled in Run & DI1/PV_D matched' : 'Toggle XV-101 SP_D in Run & verify PV_D follows'))
  out.push(check('7009-3e-8', alarmOk, alarmOk ? 'XV-101 alarm on PV = 0 verified' : 'Set SP_D = 0 in Run & verify XV-101 alarm'))
  out.push(check('7009-3e-9', nextAt >= 0 && prevAt >= 0, nextAt >= 0 && prevAt >= 0 ? 'Previous & Next navigation verified' : 'Test both Previous and Next buttons on Tank101 in Run'))

  return out
}
