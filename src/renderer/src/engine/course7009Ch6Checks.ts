import type { Course7009Ctx } from './course7009Registry'
import type { StepCheck } from './workshopChecks'
import type { EventLogEntry, MotorModule, ValveModule } from './types'
import { useDv09Cm, type Dv09Cm } from './dv09Cm'
import { deviceOptions } from './dv09Loops'
import { type PicElement, type Picture } from './pictureStore'
import { savedPicture, sameName } from './dv09Operate'
import { findDst } from './traditionalIo'
import { allNamedSets7009, dcStateLabels7009, VLVNC11 } from './course7009M6'

const check = (id: string, ok: boolean, detail: string): StepCheck => ({
  id,
  verdict: ok ? 'verified' : 'pending',
  detail
})

const find = (events: EventLogEntry[], tag: string | null, re: RegExp, after = -1): number =>
  events.findIndex((e, i) => i > after && (tag === null || e.tag === tag) && re.test(e.description))

const ext = (text: string | undefined): Record<string, unknown> | null => {
  try {
    return text ? (JSON.parse(text) as { ext?: Record<string, unknown> }).ext ?? null : null
  } catch {
    return null
  }
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b)
const squash = (text: string): string => text.replace(/\s+/g, '').replace(/[\u2018\u2019]/g, "'").toUpperCase()
const numberIn = (e: EventLogEntry | undefined): number => Number(/set to (-?[\d.]+)/.exec(e?.description ?? '')?.[1] ?? NaN)

const isXi2 = (dst: unknown): boolean => typeof dst === 'string' && /^XI-2[A-Z0-9_-]*$/i.test(dst)
const isZx2 = (dst: unknown): boolean => typeof dst === 'string' && /^ZX-2[A-Z0-9_-]*$/i.test(dst)
const cnd1DescOk = (d: unknown): boolean => typeof d === 'string' && /^XV-101\s+is\s+closed$/i.test(d.trim())
const cnd1ExprOk = (x: unknown): boolean => {
  if (typeof x !== 'string') return false
  const s = squash(x)
  return s === "'//XV-101/DI1/PV_D.CV'=0" || s === "'//XV-101/DI1/PV_D'=0"
}
const cnd2DescOk = (d: unknown): boolean => typeof d === 'string' && /^Tank101\s+level\s+is\s*<\s*50$/i.test(d.trim())
const cnd2ExprOk = (x: unknown): boolean => {
  if (typeof x !== 'string') return false
  const s = squash(x)
  return s === "'//LI-101/AI1/PV.CV'<50" || s === "'//LI-101/AI1/PV'<50"
}
const detailOk = (text: unknown): boolean =>
  typeof text === 'string' && /(^|\D)2(\D|$)/.test(text) && !/16/.test(text) && text.toUpperCase() !== 'ILOCK16_DETAIL'

const datalink = (p: Picture | null | undefined, tag: string, path: string): PicElement | undefined =>
  p?.elements.find(e => e.type === 'datalink' && e.tag === tag && e.path === path)

export function checkCourse7009Ch6(ctx: Course7009Ctx): StepCheck[] {
  const { main, library, pictures } = ctx
  const cms = useDv09Cm.getState().cms
  const events = main.eventLog
  const ctl = Object.values(main.hardware.controllers).find(c => c.commissioned)?.tag ?? ''
  const out: StepCheck[] = []

  const savedMeta = (cm: Dv09Cm | undefined): { controller?: string; primary?: string } => {
    try {
      return JSON.parse(cm?.saved ?? '') as { controller?: string; primary?: string }
    } catch {
      return {}
    }
  }

  // ---- Core Workshop: Creating MTR-102 (pp 248-255) ------------------------------------------------------------------------
  const anyMtrTemplate = Object.values(cms).some(c => c.template === 'MTR-11_ILOCK' && c.area === 'PLANT_AREA_A')
  const cm = cms['MTR-102']
  const m = main.modules['MTR-102']?.type === 'MOTOR' ? (main.modules['MTR-102'] as MotorModule) : undefined
  const opts = m ? deviceOptions(m, cm) : undefined
  const binding = main.hardware.deviceBindings?.['MTR-102']
  const cnd1 = m?.ownedBlocks?.CND1
  const cnd2 = m?.ownedBlocks?.CND2
  const savedOf = ext(cm?.saved)
  const deployedOf = ext(cm?.deployed)
  const meta = savedMeta(cm)

  // Slide 250 Step 3b DEVICE_OPTS: Passive on Active Timeout (true), Passive when confirmed (false), Trip (false),
  // Reset required (true), Permissive (true), SP Track (true), Interlock (true).
  // Snapshot options tuple: [passiveOnTimeout, tripEnabled, resetRequired, permissiveRequired, spTrack, hasInterlock]
  const optsLiveOk =
    !!opts &&
    opts['Passive on Active Timeout'] &&
    !opts['Passive when confirmed'] &&
    !opts.Trip &&
    opts['Reset required'] &&
    opts.Permissive &&
    opts['SP Track'] &&
    opts.Interlock

  const motorSnapshotOk = (e: Record<string, unknown> | null): boolean => {
    if (!e || !Array.isArray(e.io)) return false
    const c = (e.conditions ?? []) as [string, string, number, string][]
    const one = c.find(x => x[0] === 'CND1')
    const two = c.find(x => x[0] === 'CND2')
    const loop = (e.loop ?? {}) as { passiveWhenConfirmed?: boolean }
    return (
      isXi2(e.io[0]) &&
      isZx2(e.io[1]) &&
      same(e.options, [true, false, true, true, true, true]) &&
      loop.passiveWhenConfirmed === false &&
      !!one &&
      cnd1DescOk(one[1]) &&
      cnd1ExprOk(one[3]) &&
      !!two &&
      cnd2DescOk(two[1]) &&
      two[2] === 4 &&
      cnd2ExprOk(two[3]) &&
      detailOk(e.detail)
    )
  }

  out.push(check(
    '7009-6a-1',
    anyMtrTemplate,
    anyMtrTemplate ? 'MTR-11_ILOCK template copied to PLANT_AREA_A' : 'Drag Motors-2State > MTR-11_ILOCK to PLANT_AREA_A'
  ))
  out.push(check(
    '7009-6a-2',
    !!cm && cm.template === 'MTR-11_ILOCK' && cm.area === 'PLANT_AREA_A',
    cm ? 'Module renamed MTR-102' : 'Rename the copied module MTR-102'
  ))
  out.push(check(
    '7009-6a-3',
    !!cm && find(events, 'MTR-102', /^Control Studio opened/) >= 0,
    cm ? 'MTR-102 opened in Control Studio' : 'Open MTR-102 in Control Studio'
  ))
  out.push(check(
    '7009-6a-3a',
    isXi2(binding?.input) && isZx2(binding?.output),
    `IO_IN_1 = ${binding?.input || '(unset)'}, IO_OUT_1 = ${binding?.output || '(unset)'}`
  ))
  out.push(check(
    '7009-6a-3b',
    optsLiveOk,
    optsLiveOk
      ? 'DEVICE_OPTS: Passive on Active Timeout, Reset required, Permissive, SP Track, Interlock checked'
      : 'Check Reset required in DC1 DEVICE_OPTS (keeping Passive on Active Timeout, Permissive, SP Track, Interlock checked)'
  ))
  out.push(check(
    '7009-6a-4a',
    !!cnd1 && cnd1DescOk(cnd1.description) && cnd1ExprOk(cnd1.expr),
    cnd1 ? `CND1: DESC="${cnd1.description}", Expr=${cnd1.expr}` : 'Configure CND1 DESC and Expression'
  ))
  out.push(check(
    '7009-6a-4b',
    !!cnd2 && cnd2DescOk(cnd2.description) && cnd2.delaySec === 4 && cnd2ExprOk(cnd2.expr),
    cnd2 ? `CND2: DESC="${cnd2.description}", Duration=${cnd2.delaySec}s, Expr=${cnd2.expr}` : 'Configure CND2 DESC, 4s Duration, and Expression'
  ))
  out.push(check(
    '7009-6a-5',
    !!ctl && library.assignments['MTR-102'] === ctl,
    library.assignments['MTR-102'] ? `MTR-102 assigned to ${library.assignments['MTR-102']}` : 'Assign MTR-102 to controller'
  ))
  out.push(check(
    '7009-6a-6',
    !!m && sameName(m.primaryDisplay, 'Tank101') && detailOk(m.detailDisplay),
    m ? `Primary = ${m.primaryDisplay || '(none)'}, Detail = ${m.detailDisplay || '(none)'}` : 'Set Primary control = Tank101 and Detail = ILOCK2_DETAIL'
  ))

  const savedOk = !!cm && motorSnapshotOk(savedOf) && meta.controller === ctl && ctl !== '' && sameName(meta.primary, 'Tank101')
  const dlAt = find(events, 'MTR-102', /^Module downloaded to /)
  const deployedOk = !!cm && motorSnapshotOk(deployedOf) && m?.downloaded === true && dlAt >= 0 && cm.saved === cm.deployed
  out.push(check(
    '7009-6a-7',
    savedOk && deployedOk,
    deployedOk ? `MTR-102 saved and downloaded to ${ctl}` : !savedOk ? 'Save MTR-102 with all Step 3–6 settings' : 'Download MTR-102 to controller'
  ))

  // ---- Steps 8-15: Modifying Tank101 in DeltaV Operate (Configure) --------------------------------------------------------
  const now = pictures.TANK101
  const saved = savedPicture(now)
  const cfgAt = dlAt >= 0 ? find(events, 'TANK101', /^Picture opened in Configure/, dlAt) : -1
  const al = datalink(now, 'MTR-102', 'ALARMS[1].A_LAALM')
  const pump = now?.elements.find(e => e.type === 'dynamo' && e.dynamoSet === 'PUMPS_ANIM' && e.tag === 'MTR-102')
  const colorAt = cfgAt >= 0 ? find(events, 'TANK101', /^Pump color animation: /, cfgAt) : find(events, 'TANK101', /^Pump color animation: /)
  const colorText = colorAt >= 0 ? events[colorAt]?.description ?? '' : ''
  const fpExpertOpened = cfgAt >= 0 ? find(events, 'TANK101', /^Faceplate Expert opened/, cfgAt) : find(events, 'TANK101', /^Faceplate Expert opened/)
  const fpExpertSet = cfgAt >= 0 ? find(events, 'TANK101', /^Faceplate Expert: MODULE set to DVSYS\.MTR-102/, cfgAt) : find(events, 'TANK101', /^Faceplate Expert: MODULE set to DVSYS\.MTR-102/)

  out.push(check(
    '7009-6a-8',
    cfgAt >= 0,
    cfgAt >= 0 ? 'Tank101 opened in DeltaV Operate (Configure)' : 'Open Tank101 in DeltaV Operate (Configure) after downloading MTR-102'
  ))
  out.push(check(
    '7009-6a-9',
    !!al?.alarmVisibility,
    al ? (al.alarmVisibility ? 'MTR-102/ALARMS[1].A_LAALM added with active-alarm visibility' : 'Apply Visibility Expert (> 0) to MTR-102/ALARMS[1].A_LAALM') : 'Add datalink MTR-102/ALARMS[1].A_LAALM with Visibility Expert'
  ))
  out.push(check(
    '7009-6a-10',
    !!pump,
    pump ? 'PumpAnimC1 dynamo added from PumpsAnim' : 'Drag PumpAnimC1 from Dynamo Sets > PumpsAnim onto Tank101'
  ))
  out.push(check(
    '7009-6a-11',
    !!pump?.dynamoColors && colorAt >= 0,
    pump?.dynamoColors ? 'Color By dialog used on PumpAnimC1' : 'Open Pump Dynamo > Animate Pump Color / Color... to open Color By'
  ))
  const colorsMatch =
    !!pump?.dynamoColors &&
    /MTR-102\/DC1\/PV_D\.F_CV/.test(colorText) &&
    /Current Value, Exact Match/.test(colorText) &&
    pump.dynamoColors.inactive === '#e2e5ea' &&
    pump.dynamoColors.active === '#4caf50'
  out.push(check(
    '7009-6a-12',
    colorsMatch,
    colorsMatch
      ? 'Color By: MTR-102/DC1/PV_D.F_CV, Exact Match (0 = Blank1, 1 = UDF112)'
      : 'Configure Color By: MTR-102/DC1/PV_D.F_CV, Current Value, Exact Match, 0 = Shades of Silver Theme – Blank1, 1 = Shades of Silver Theme – UDF112'
  ))
  out.push(check(
    '7009-6a-13',
    fpExpertOpened >= 0 && fpExpertSet >= 0 && pump?.faceplateModule === 'DVSYS.MTR-102',
    pump?.faceplateModule === 'DVSYS.MTR-102' ? 'Faceplate Expert MODULE = DVSYS.MTR-102' : 'Select Pump dynamo, click Faceplate Expert on DeltaV_ToolBox, and set MODULE to DVSYS.MTR-102'
  ))

  const savePicAt = cfgAt >= 0 ? find(events, 'TANK101', /^Picture saved/, Math.max(cfgAt, colorAt, fpExpertSet)) : -1
  const savedPicOk =
    savePicAt >= 0 &&
    !!datalink(saved, 'MTR-102', 'ALARMS[1].A_LAALM')?.alarmVisibility &&
    !!saved?.elements.some(
      e =>
        e.dynamoSet === 'PUMPS_ANIM' &&
        e.tag === 'MTR-102' &&
        e.dynamoColors?.inactive === '#e2e5ea' &&
        e.dynamoColors?.active === '#4caf50' &&
        e.faceplateModule === 'DVSYS.MTR-102'
    )
  out.push(check(
    '7009-6a-15',
    savedPicOk,
    savedPicOk ? 'Tank101 saved with MTR-102 alarm datalink, animated PumpAnimC1, and Faceplate Expert' : 'Save the Tank101 display'
  ))

  // ---- Steps 16-21: Operating Verification in DeltaV Operate (Run) ---------------------------------------------------------
  const runAt = savePicAt >= 0 ? find(events, null, /^(Operate switched to Run|Picture opened in Run)/, savePicAt) : -1
  const openXvAt = runAt >= 0 ? find(events, 'XV-101', /^XV-101\/DO1\/SP_D set to 1$/, runAt) : -1
  const fill500At = runAt >= 0 ? events.findIndex((e, i) => i > runAt && e.tag === 'LEVEL-101' && /^CAS_SP\.CV set to /.test(e.description) && numberIn(e) === 500) : -1
  const startAt = runAt >= 0 ? find(events, 'MTR-102', /^Start command issued/, Math.max(runAt, fill500At)) : -1
  const runningAt = startAt >= 0 ? find(events, 'MTR-102', /DC1\/PV_D changed to RUNNING/, startAt) : -1
  const closeXvAt = runningAt >= 0 ? find(events, 'XV-101', /^XV-101\/DO1\/SP_D set to 0$/, runningAt) : -1
  const trip1At = closeXvAt >= 0 ? find(events, 'MTR-102', /INTERLOCK_D tripped \(first out CND1/, closeXvAt) : -1
  const low10At = trip1At >= 0
    ? events.findIndex((e, i) => i > trip1At && e.tag === 'LEVEL-101' && /^CAS_SP\.CV set to /.test(e.description) && numberIn(e) < 50)
    : -1
  const trip2At = low10At >= 0 ? find(events, 'MTR-102', /INTERLOCK_D tripped \(first out CND2/, low10At) : -1

  out.push(check(
    '7009-6a-16',
    runAt >= 0,
    runAt >= 0 ? 'DeltaV Operate running' : 'Switch DeltaV Operate to Run after saving Tank101'
  ))
  out.push(check(
    '7009-6a-17',
    openXvAt >= 0 || runningAt >= 0,
    openXvAt >= 0 || runningAt >= 0 ? 'XV-101 energized (open)' : 'Energize (open) XV-101 in Run'
  ))
  out.push(check(
    '7009-6a-18',
    fill500At >= 0,
    fill500At >= 0 ? 'Tank101 filled to 500 gallons' : 'Set LEVEL-101/CAS_SP to 500 gallons in Run'
  ))
  out.push(check(
    '7009-6a-19',
    runningAt >= 0,
    runningAt >= 0 ? 'MTR-102 started and confirmed RUNNING via SP_D' : 'Manipulate MTR-102 SP_D (START) and verify RUNNING feedback'
  ))
  out.push(check(
    '7009-6a-20',
    trip1At >= 0,
    trip1At >= 0 ? 'Closing XV-101 tripped MTR-102 interlock (first out CND1)' : 'De-energize (close) XV-101 and verify MTR-102 interlocks on CND1'
  ))
  out.push(check(
    '7009-6a-21',
    trip2At >= 0,
    trip2At >= 0 ? 'Lowering level to 10 gal tripped MTR-102 interlock after 4 s (first out CND2)' : 'Re-open XV-101, set Tank101 level to 10 gal (< 50 for > 4 s), and verify CND2 interlock trip'
  ))

  // ---- Optional Workshop: XV-OPTION (pp 256-257) ---------------------------------------------------------------------------
  const xvCm = cms['XV-OPTION']
  const xvMod = main.modules['XV-OPTION'] as (ValveModule | MotorModule | undefined)
  const sets = allNamedSets7009()
  const customSets = Object.values(main.namedSets.configured)

  const spSetMatch = customSets.find(s =>
    s.entries.length === 4 &&
    s.entries.some(e => e.value === 0 && e.visible && e.userSelectable && /^hold$/i.test(e.name.trim())) &&
    s.entries.some(e => e.value === 1 && e.visible && e.userSelectable && /^flush$/i.test(e.name.trim()))
  )
  const pvSetMatch = customSets.find(s =>
    s.entries.length === 4 &&
    s.entries.some(e => e.value === 0 && e.visible && /^holding$/i.test(e.name.trim())) &&
    s.entries.some(e => e.value === 1 && e.visible && /^flushing$/i.test(e.name.trim()))
  )

  const xvLabels = xvCm ? dcStateLabels7009('XV-OPTION') : null
  const xvNamesBound =
    !!xvLabels &&
    !!sets[xvLabels.spSet] &&
    sets[xvLabels.spSet].entries.length === 4 &&
    /^hold$/i.test(xvLabels.sp[0]) &&
    /^flush$/i.test(xvLabels.sp[1]) &&
    !!sets[xvLabels.pvSet] &&
    sets[xvLabels.pvSet].entries.length === 4 &&
    /^holding$/i.test(xvLabels.pv[0]) &&
    /^flushing$/i.test(xvLabels.pv[1])

  const xvBind = main.hardware.deviceBindings?.['XV-OPTION']
  const xvInFound = xvBind?.input ? findDst(main.hardware, xvBind.input) : undefined
  const xvOutFound = xvBind?.output ? findDst(main.hardware, xvBind.output) : undefined
  const xvIoOk =
    xvCm?.loop?.simulateD === true ||
    (!!xvInFound &&
      !!xvOutFound &&
      ((xvInFound.card.slot === 3 && xvInFound.channel.channel === 4 && xvOutFound.card.slot === 4 && xvOutFound.channel.channel === 4) ||
        (!!xvInFound.card.charm && !!xvOutFound.card.charm)))

  const xvDownloadedOk =
    !!xvCm &&
    !!xvMod &&
    xvNamesBound &&
    xvIoOk &&
    library.assignments['XV-OPTION'] === ctl &&
    ctl !== '' &&
    xvMod.downloaded === true &&
    xvCm.saved !== undefined &&
    xvCm.saved === xvCm.deployed

  const flushedAt = find(events, 'XV-OPTION', /DC1\/PV_D changed to flushing/i)
  const heldAt = find(events, 'XV-OPTION', /DC1\/PV_D changed to holding/i)

  out.push(check(
    '7009-6b-1',
    !!xvCm && xvCm.area === 'PLANT_AREA_A' && xvCm.blocks.some(b => b.type === 'DC') && (xvCm.template === VLVNC11 || !!xvMod),
    xvCm ? `XV-OPTION created in PLANT_AREA_A (${xvCm.template ?? 'DC'})` : 'Copy VLVNC-11 to PLANT_AREA_A and rename it XV-OPTION'
  ))
  out.push(check(
    '7009-6b-2',
    !!spSetMatch && !!pvSetMatch,
    spSetMatch && pvSetMatch
      ? `4-state Named Sets created: ${spSetMatch.name} (Hold/Flush) & ${pvSetMatch.name} (Holding/Flushing)`
      : 'Create two 4-state Named Sets in Setup > Named Sets: Hold(0)/Flush(1) and Holding(0)/Flushing(1)'
  ))
  out.push(check(
    '7009-6b-3',
    xvDownloadedOk,
    xvDownloadedOk
      ? `XV-OPTION configured, saved, and downloaded to ${ctl}`
      : 'Bind SP_D & PV_D Named Sets, configure C03CH04/C04CH04 (or SIMULATE_D), assign to CTLR, Save, and Download'
  ))
  out.push(check(
    '7009-6b-4',
    xvDownloadedOk && flushedAt >= 0 && heldAt >= 0,
    flushedAt >= 0 && heldAt >= 0
      ? 'XV-OPTION verified: Flush → Flushing and Hold → Holding'
      : 'Open XV-OPTION faceplate and command Flush (Flushing) and Hold (Holding)'
  ))

  return out
}
