import type { Course7009Ctx } from './course7009Registry'
import type { StepCheck } from './workshopChecks'
import type { EventLogEntry, PidModule } from './types'
import { useDv09Cm } from './dv09Cm'
import { pidControlOpts, pidIoOpts } from './dv09Loops'
import { savedPicture, sameName } from './dv09Operate'
import { useFlowColors } from './flowColorStore'
import { channelInputFilterOf7009 } from './course7009M7'
import type { Picture, PicElement } from './pictureStore'

// Live checks for Course 7009 Module 7: DeltaV Regulatory Control (PDF pp. 259-294).

const check = (id: string, ok: boolean, detail: string): StepCheck => ({
  id,
  verdict: ok ? 'verified' : 'pending',
  detail
})

const find = (events: EventLogEntry[], tag: string | null, re: RegExp, after = -1): number =>
  events.findIndex((e, i) => i > after && (tag === null || e.tag === tag) && re.test(e.description))

const last = (events: EventLogEntry[], tag: string | null, re: RegExp, after = -1): number => {
  let hit = -1
  for (let i = Math.max(0, after + 1); i < events.length; i++) {
    const e = events[i]
    if ((tag === null || e.tag === tag) && re.test(e.description)) hit = i
  }
  return hit
}

const matchesDst = (actual: string | undefined, base: string): boolean => {
  const up = (actual ?? '').trim().toUpperCase()
  return up === base || up === `${base}C`
}

const parseSaved = (raw: string | undefined): { controller?: string; primary?: string; ext?: Record<string, unknown> } => {
  try {
    return raw ? (JSON.parse(raw) as { controller?: string; primary?: string; ext?: Record<string, unknown> }) : {}
  } catch {
    return {}
  }
}

const TYPES = ['DI', 'DO', 'AI', 'AO'] as const
const parseDemandCounts = (e: EventLogEntry | undefined): Record<typeof TYPES[number], number> | null => {
  if (!e) return null
  const m1 = /I\/O License Demand viewed: DI (\d+), DO (\d+), AI (\d+), AO (\d+)/.exec(e.description)
  if (m1) return { DI: Number(m1[1]), DO: Number(m1[2]), AI: Number(m1[3]), AO: Number(m1[4]) }
  const m2 = /Licensing Properties viewed: AO (\d+), AI (\d+), DO (\d+), DI (\d+)/.exec(e.description)
  if (m2) return { AO: Number(m2[1]), AI: Number(m2[2]), DO: Number(m2[3]), DI: Number(m2[4]) }
  return null
}

const datalinkOf = (pic: Picture | null | undefined, tag: string, path: string): PicElement | undefined =>
  pic?.elements.find(
    e =>
      e.type === 'datalink' &&
      (e.tag ?? '').toUpperCase() === tag.toUpperCase() &&
      (e.path ?? '').toUpperCase().replace(/^PID1\//, '') === path.toUpperCase().replace(/^PID1\//, '')
  )

export function checkCourse7009Ch7(ctx: Course7009Ctx): StepCheck[] {
  const { main, library, pictures } = ctx
  const events = main.eventLog
  const out: StepCheck[] = []

  const cm = useDv09Cm.getState().cms['FIC-102']
  const pid = main.modules['FIC-102']?.type === 'PID' ? (main.modules['FIC-102'] as PidModule) : undefined
  const binding = main.hardware.analogBindings?.['FIC-102']
  const ctl = Object.values(main.hardware.controllers).find(c => c.commissioned)?.tag ?? ''

  // ---- Steps 1-3: DST usage prior to configuring FIC-102 ----------------------------------------------------------
  const createdAt = find(events, null, /^Module created from template PID_LOOP/)
  const isLicensesDemand = (e: EventLogEntry): boolean => e.tag === 'LICENSES' && /^I\/O License Demand viewed:/.test(e.description)
  const isProplusLicensing = (e: EventLogEntry): boolean => e.tag === 'PROPLUS' && /^Licensing Properties viewed:/.test(e.description)
  const isDemandEvent = (e: EventLogEntry): boolean => isLicensesDemand(e) || isProplusLicensing(e)

  const beforeEvents = events.filter((e, idx) => isDemandEvent(e) && (createdAt < 0 || idx < createdAt))
  const preferredBefore = [...beforeEvents].reverse().find(isLicensesDemand) ?? beforeEvents[beforeEvents.length - 1]
  const beforeIdx = preferredBefore ? events.indexOf(preferredBefore) : -1
  const beforeCounts = preferredBefore ? parseDemandCounts(preferredBefore) : null

  out.push(check('7009-7a-1', beforeIdx >= 0, beforeIdx >= 0 ? 'DeltaV Explorer launched prior to FIC-102' : 'Open DeltaV Explorer before creating FIC-102'))
  out.push(check('7009-7a-2', beforeIdx >= 0, beforeIdx >= 0 ? 'Setup > Licenses > I/O License Demand… opened prior to FIC-102' : 'Right-click Setup > Licenses > I/O License Demand… before creating FIC-102'))
  out.push(
    check(
      '7009-7a-3',
      beforeCounts !== null,
      beforeCounts
        ? `Prior DSTs recorded: DI ${beforeCounts.DI}, DO ${beforeCounts.DO}, AI ${beforeCounts.AI}, AO ${beforeCounts.AO}`
        : 'View I/O License Demand… prior to configuring FIC-102'
    )
  )

  // ---- Steps 4-11: Create, configure, assign, save & download FIC-102 --------------------------------------------
  const anyPidCreated =
    createdAt >= 0 || Object.values(useDv09Cm.getState().cms).some(c => c.template === 'PID_LOOP' && c.area === 'PLANT_AREA_A')
  out.push(check('7009-7a-4', anyPidCreated, anyPidCreated ? 'PID_LOOP template copied to PLANT_AREA_A' : 'Drag Library > ModuleTemplates > Analog Control > PID_LOOP onto PLANT_AREA_A'))
  out.push(check('7009-7a-5', !!cm && cm.template === 'PID_LOOP' && cm.area === 'PLANT_AREA_A', cm ? 'Module renamed FIC-102' : 'Rename the PID_LOOP module to FIC-102'))

  const studioAt = find(events, 'FIC-102', /^Control Studio opened/)
  out.push(check('7009-7a-6', !!cm && studioAt >= 0, studioAt >= 0 ? 'FIC-102 opened in Control Studio' : 'Open FIC-102 in Control Studio'))

  const ioOk = matchesDst(binding?.input, 'FT-2') && matchesDst(binding?.output, 'FY-2')
  out.push(
    check(
      '7009-7a-6a',
      ioOk,
      ioOk
        ? `IO_IN = ${binding?.input} and IO_OUT = ${binding?.output}`
        : `Set IO_IN = FT-2 (or FT-2C) and IO_OUT = FY-2 (or FY-2C) (currently IO_IN=${binding?.input || 'unset'}, IO_OUT=${binding?.output || 'unset'})`
    )
  )

  const uploadedAt = find(events, 'FIC-102', /^Upload complete: .* written to the configuration database/)
  const uploaded = uploadedAt >= 0
  const gainOk = Number(cm?.loop?.cfgGain ?? NaN) === 0.5 || (uploaded && find(events, 'FIC-102', /^PID1\/GAIN set to 0\.5$/) >= 0)
  const resetOk = Number(cm?.loop?.cfgReset ?? NaN) === 3 || (uploaded && find(events, 'FIC-102', /^PID1\/RESET set to 3$/) >= 0)
  out.push(
    check(
      '7009-7a-6b',
      !!cm && gainOk && resetOk,
      gainOk && resetOk
        ? `GAIN = ${cm?.loop?.cfgGain ?? 0.5}, RESET = ${cm?.loop?.cfgReset ?? 3} sec/repeat`
        : `Set GAIN = 0.5 and RESET = 3 (currently GAIN=${cm?.loop?.cfgGain ?? '?'}, RESET=${cm?.loop?.cfgReset ?? '?'})`
    )
  )

  const scaleOk = !!pid && pid.pvMin === 0 && pid.pvMax === 100 && (pid.unit ?? '').trim().toUpperCase() === 'GPM'
  out.push(
    check(
      '7009-7a-6c',
      scaleOk,
      scaleOk ? `PV_SCALE = 0 - 100 ${pid?.unit}` : `Set PV_SCALE to 0 - 100 GPM (currently ${pid ? `${pid.pvMin} - ${pid.pvMax} ${pid.unit}` : 'no module'})`
    )
  )

  const optsOk = !!pid && pidIoOpts(pid) === 'Increase to Open' && pidControlOpts(pid) === 'Reverse Acting'
  out.push(
    check(
      '7009-7a-6d',
      optsOk,
      optsOk
        ? 'IO_OPTS = Increase to Open, CONTROL_OPTS = Reverse Acting'
        : `Set IO_OPTS = Increase to Open and CONTROL_OPTS = Reverse Acting (currently ${pid ? `${pidIoOpts(pid)} / ${pidControlOpts(pid)}` : 'no module'})`
    )
  )

  const hi = pid?.alarms.find(a => a.type === 'HI')
  const lo = pid?.alarms.find(a => a.type === 'LO')
  const hiOk = !!hi && hi.enabled && hi.limit === 90
  const loOk = !!lo && lo.enabled && lo.limit === 10
  out.push(check('7009-7a-7', hiOk, hiOk ? 'HI_ALM enabled with limit 90' : `Enable HI_ALM and set limit to 90 (currently ${hi?.enabled ? `enabled at ${hi.limit}` : 'disabled'})`))
  out.push(check('7009-7a-8', loOk, loOk ? 'LO_ALM enabled with limit 10' : `Enable LO_ALM and set limit to 10 (currently ${lo?.enabled ? `enabled at ${lo.limit}` : 'disabled'})`))

  const assignedCtl = library.assignments['FIC-102']
  const assignOk = !!ctl && assignedCtl === ctl
  out.push(check('7009-7a-9', assignOk, assignOk ? `FIC-102 assigned to ${assignedCtl}` : `Assign FIC-102 to ${ctl || 'your commissioned controller'}`))

  const dispOk = !!pid && sameName(pid.primaryDisplay, 'Tank101')
  out.push(check('7009-7a-10', dispOk, dispOk ? `Primary control display = ${pid?.primaryDisplay}` : 'Set Primary control display to Tank101 in FIC-102 Properties > Displays'))

  const savedObj = parseSaved(cm?.saved)
  const dlAt = last(events, 'FIC-102', /^Module downloaded to /)
  const dlOk =
    !!cm &&
    !!cm.saved &&
    !!cm.deployed &&
    pid?.downloaded === true &&
    dlAt >= 0 &&
    ioOk &&
    gainOk &&
    resetOk &&
    scaleOk &&
    optsOk &&
    hiOk &&
    loOk &&
    savedObj.controller === ctl &&
    sameName(savedObj.primary, 'Tank101')
  out.push(check('7009-7a-11', dlOk, dlOk ? `FIC-102 saved and downloaded to ${ctl}` : 'Save and Download FIC-102 after completing Steps 6–10'))

  // ---- Steps 12-14: DST usage after configuring FIC-102 -----------------------------------------------------------
  const afterEvents = dlAt >= 0 ? events.slice(dlAt + 1).filter(isDemandEvent) : []
  const preferredAfter = [...afterEvents].reverse().find(isLicensesDemand) ?? afterEvents[afterEvents.length - 1]
  const afterIdx = preferredAfter ? events.lastIndexOf(preferredAfter) : -1
  const afterCounts = preferredAfter ? parseDemandCounts(preferredAfter) : null
  const pairGrew = (b: EventLogEntry, a: EventLogEntry): boolean => {
    if (b.tag !== a.tag) return false
    const bc = parseDemandCounts(b)
    const ac = parseDemandCounts(a)
    return !!bc && !!ac && ac.AI === bc.AI + 1 && ac.AO === bc.AO + 1 && ac.DI === bc.DI && ac.DO === bc.DO
  }
  const demandGrewOk = beforeEvents.some(b => afterEvents.some(a => pairGrew(b, a)))

  out.push(check('7009-7a-12', afterIdx >= 0, afterIdx >= 0 ? 'Returned to DeltaV Explorer after downloading FIC-102' : 'Open DeltaV Explorer after downloading FIC-102'))
  out.push(check('7009-7a-13', afterIdx >= 0, afterIdx >= 0 ? 'Setup > Licenses > I/O License Demand… opened after FIC-102' : 'Right-click Setup > Licenses > I/O License Demand… after downloading FIC-102'))
  out.push(
    check(
      '7009-7a-14',
      demandGrewOk,
      demandGrewOk && afterCounts
        ? `Post-FIC-102 DSTs verified: DI ${afterCounts.DI}, DO ${afterCounts.DO}, AI ${afterCounts.AI} (+1), AO ${afterCounts.AO} (+1)`
        : 'View I/O License Demand… after downloading FIC-102 so AI (+1) and AO (+1) are recorded'
    )
  )

  // ---- Steps 15-24: DeltaV Operate (Configure) on Tank101 ---------------------------------------------------------
  const tank = pictures.TANK101
  const savedTank = savedPicture(tank)
  const cfgAt = dlAt >= 0 ? find(events, 'TANK101', /^Picture opened in Configure/, dlAt) : -1
  const hasFic102Objects =
    !!tank?.elements.some(e => e.type === 'dynamo' && e.dynamoSet === 'VALVE14') ||
    !!datalinkOf(tank, 'FIC-102', 'ALARMS[1].A_LAALM')
  out.push(check('7009-7a-15', cfgAt >= 0 || (dlOk && hasFic102Objects), cfgAt >= 0 || (dlOk && hasFic102Objects) ? 'Tank101 opened in DeltaV Operate (Configure)' : 'Open Tank101 in DeltaV Operate (Configure) after downloading FIC-102'))

  const almDl = datalinkOf(tank, 'FIC-102', 'ALARMS[1].A_LAALM')
  const almOk = !!almDl && !!almDl.alarmVisibility
  out.push(check('7009-7a-16', almOk, almOk ? 'FIC-102/ALARMS[1].A_LAALM datalink with Visibility Expert on Tank101' : 'Add datalink FIC-102/ALARMS[1].A_LAALM and apply Visibility Expert (> 0)'))

  const valve14 = tank?.elements.find(e => e.type === 'dynamo' && e.dynamoSet === 'VALVE14')
  out.push(check('7009-7a-17', !!valve14, valve14 ? 'Valve14 dynamo (Valves2) placed on Tank101' : 'Drag Valve14 from Dynamo Sets > Valves2 onto Tank101'))

  const colorAnimLog = find(events, 'TANK101', /^Valve14 color animated by /) >= 0
  const valveColorOk =
    !!valve14 &&
    valve14.tag === 'FIC-102' &&
    ((!!valve14.dynamoColors &&
      valve14.dynamoColors.inactive.toLowerCase() === '#e2e5ea' &&
      valve14.dynamoColors.active.toLowerCase() === '#4caf50' &&
      colorAnimLog) ||
      !!valve14.flowAnimation)
  out.push(
    check(
      '7009-7a-18',
      valveColorOk,
      valveColorOk
        ? 'Valve14 color animated for FIC-102 OPEN (0 = Blank1, 1 = UDF112)'
        : 'Right-click Valve14 > Animations > Color: DVSYS.FIC-102/PID1/OUT.F_CV >= 1 (0 = Blank1, 1 = UDF112)'
    )
  )

  const fpOk = !!valve14 && valve14.tag === 'FIC-102' && (valve14.faceplateModule ?? '').toUpperCase() === 'DVSYS.FIC-102'
  out.push(check('7009-7a-21', fpOk, fpOk ? 'Faceplate Expert bound Valve14 to DVSYS.FIC-102' : 'Select Valve14, click Faceplate Expert, and set MODULE to DVSYS.FIC-102'))

  const lineCount =
    (tank?.elements.filter(e => e.type === 'pipe' || (e.type === 'dynamo' && e.dynamoSet === 'PIPES_ANIM')).length ?? 0)
  const linesOk = lineCount >= 2
  out.push(check('7009-7a-23', linesOk, linesOk ? `${lineCount} connecting lines/pipes placed on Tank101` : 'Use the Line tool (╱) in DeltaV_ToolBox to connect the tank, pump, and valves (at least 2 lines)'))

  const savedValve14 = savedTank?.elements.find(e => e.type === 'dynamo' && e.dynamoSet === 'VALVE14' && e.tag === 'FIC-102')
  const savedLines =
    (savedTank?.elements.filter(e => e.type === 'pipe' || (e.type === 'dynamo' && e.dynamoSet === 'PIPES_ANIM')).length ?? 0)
  const savedOk =
    !!datalinkOf(savedTank, 'FIC-102', 'ALARMS[1].A_LAALM')?.alarmVisibility &&
    !!savedValve14 &&
    (savedValve14.faceplateModule ?? '').toUpperCase() === 'DVSYS.FIC-102' &&
    (!!savedValve14.dynamoColors || !!savedValve14.flowAnimation) &&
    savedLines >= 2
  out.push(check('7009-7a-24', savedOk, savedOk ? 'Tank101 saved with FIC-102 alarm datalink, animated Valve14, Faceplate Expert, and connecting lines' : 'Save Tank101 after completing Steps 16–23'))

  // ---- Steps 25-27 + Note: DeltaV Operate (Run) verification ------------------------------------------------------
  const saveAt = last(events, 'TANK101', /^Picture saved/)
  const runAt = dlAt >= 0 ? find(events, null, /^(Operate switched to Run|Picture opened in Run)/, dlAt) : -1
  out.push(check('7009-7a-25', savedOk && runAt >= 0 && (saveAt < 0 || runAt > dlAt), savedOk && runAt >= 0 ? 'DeltaV Operate switched to Run' : 'Switch DeltaV Operate to Run after saving Tank101'))

  const autoAt = dlAt >= 0 ? find(events, 'FIC-102', /^Mode set to AUTO/, dlAt) : -1
  const spAt = dlAt >= 0 ? find(events, 'FIC-102', /^SP set to (?!0(?:\.0+)?$)/, dlAt) : -1
  const settledAt = autoAt >= 0 && spAt >= 0 ? find(events, 'FIC-102', /\/PID1\/PV reached the setpoint/, Math.min(autoAt, spAt)) : -1
  const currentTracking =
    !!pid && pid.downloaded === true && pid.actualMode === 'AUTO' && pid.sp > 0 && Math.abs(pid.pv - pid.sp) <= 1.5
  const loopRunOk = autoAt >= 0 && spAt >= 0 && (settledAt >= 0 || currentTracking)
  out.push(
    check(
      '7009-7a-26',
      loopRunOk,
      loopRunOk
        ? `FIC-102 verified in AUTO (SP=${pid?.sp ?? '?'} GPM, PV=${pid?.pv.toFixed(1) ?? '?'} GPM)`
        : 'In Run, open FIC-102 faceplate, set MODE to AUTO, and enter a non-zero SP so PV tracks SP'
    )
  )

  const detailAt = dlAt >= 0 ? find(events, 'FIC-102', /^Detail picture opened/, dlAt) : -1
  const tunedAt = detailAt >= 0 ? find(events, 'FIC-102', /^Tuning changed: /, detailAt) : -1
  out.push(check('7009-7a-27', detailAt >= 0 && tunedAt >= 0, detailAt >= 0 && tunedAt >= 0 ? 'FIC-102 Detail picture opened and tuning parameters adjusted' : 'Click Detail on FIC-102 faceplate and adjust GAIN or RESET'))

  const trendAt = dlAt >= 0 ? find(events, 'FIC-102', /^Real-time trend opened/, dlAt) : -1
  out.push(check('7009-7a-27n', trendAt >= 0, trendAt >= 0 ? 'Real-time trend opened from FIC-102 faceplate' : 'Click the Real-Time Trend button on FIC-102 faceplate or Detail picture'))

  // ---- Optional Workshop 1: Tune FIC-102 (pp. 288-289) ------------------------------------------------------------
  const inFilter = binding?.input ? channelInputFilterOf7009(main.hardware, binding.input) : null
  const filterOk = !!inFilter && Math.abs(inFilter.deployed - 2.6) < 0.01
  out.push(
    check(
      '7009-7b-1',
      filterOk,
      filterOk
        ? `2.6 s input FILTER deployed on ${binding?.input}`
        : `Set FILTER = 2.6 s on ${binding?.input || 'FT-2'} and download the card/controller (currently deployed=${inFilter?.deployed ?? 0}s)`
    )
  )

  const testStartedAt = find(events, 'FIC-102', /^Simulator Tune Test started/)
  const testReviewedAt = testStartedAt >= 0 ? find(events, 'FIC-102', /^Simulator Tune Test reviewed:/, testStartedAt) : -1
  const tuneUpdatedAt = testReviewedAt >= 0 ? find(events, 'FIC-102', /^Tuning changed: /, testReviewedAt) : -1
  out.push(
    check(
      '7009-7b-2',
      tuneUpdatedAt >= 0,
      tuneUpdatedAt >= 0
        ? 'DeltaV Tune process test recorded, reviewed, and applied online'
        : 'In FIC-102 Detail > Tune Process, run Test Process (in MAN, step output >= 10 s), Review Test, and Update Tuning'
    )
  )

  const uploadAfterTune = tuneUpdatedAt >= 0 ? find(events, 'FIC-102', /^Upload complete: .* written to the configuration database/, tuneUpdatedAt) : uploadedAt
  out.push(
    check(
      '7009-7b-3',
      uploadAfterTune >= 0,
      uploadAfterTune >= 0
        ? 'New FIC-102 tuning parameters uploaded to configuration database'
        : 'In DeltaV Explorer right-click FIC-102 > Upload, tick the changed tuning parameters, and click OK'
    )
  )

  // ---- Optional Workshop 2: Global Color Tables (pp. 290-291) -----------------------------------------------------
  const flowTbl = useFlowColors.getState().tables.flow_color
  out.push(check('7009-7c-1', !!flowTbl, flowTbl ? `Global threshold table flow_color exists (flow=${flowTbl.flowColor}, noFlow=${flowTbl.noFlowColor})` : 'Create threshold table flow_color under System Tree > Globals > User'))

  const linkedPipe = savedTank?.elements.some(e => (e.type === 'pipe' || e.dynamoSet === 'PIPES_ANIM') && e.flowAnimation?.table === 'flow_color')
  const linkedPump = savedTank?.elements.some(e => e.dynamoSet === 'PUMPS_ANIM' && e.flowAnimation?.table === 'flow_color')
  const linkedValve = savedTank?.elements.some(e => (e.dynamoSet === 'VALVE14' || e.dynamoSet === 'VALVE12') && e.flowAnimation?.table === 'flow_color')
  const allLinkedOk = !!flowTbl && !!linkedPipe && !!linkedPump && !!linkedValve
  out.push(
    check(
      '7009-7c-2',
      allLinkedOk,
      allLinkedOk
        ? 'Line/pipe, PumpAnimC1, and Valve animated via flow_color and saved on Tank101'
        : 'Link Line(s), PumpAnimC1, and Valve14 to flow_color via right-click > Animations and Save Tank101'
    )
  )

  const updatedColorOk = allLinkedOk && find(events, 'flow_color', /^Global threshold table flow_color updated:/) >= 0
  out.push(
    check(
      '7009-7c-3',
      updatedColorOk,
      updatedColorOk
        ? `flow_color updated to new Product Flow color (${flowTbl?.flowColor})`
        : 'Double-click Globals > User > flow_color and select a new Product Flow color'
    )
  )

  // ---- Optional Workshop 3: Mode not Normal (pp. 292-293) ---------------------------------------------------------
  const modeDl = datalinkOf(tank, 'FIC-102', 'MODE.A_ACTUAL')
  out.push(check('7009-7d-1', !!modeDl, modeDl ? 'Datalink FIC-102/PID1/MODE.A_ACTUAL placed on Tank101' : 'Add datalink DVSYS.FIC-102/PID1/MODE.A_ACTUAL to Tank101'))

  const savedModeDl = datalinkOf(savedTank, 'FIC-102', 'MODE.A_ACTUAL')
  const isanOk = !!savedModeDl && savedModeDl.flashWhenNotNormal === true
  out.push(
    check(
      '7009-7d-2',
      isanOk,
      isanOk
        ? 'FIC-102/PID1/MODE.A_ACTUAL animated with ISAN (flashes red when not AUTO, invisible when AUTO) and saved'
        : 'Right-click FIC-102/PID1/MODE.A_ACTUAL > Animations, apply DVSYS.FIC-102/PID1/MODE.F_ISAN = 0, and Save Tank101'
    )
  )

  return out
}
