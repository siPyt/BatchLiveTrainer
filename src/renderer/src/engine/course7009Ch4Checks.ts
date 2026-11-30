import type { Course7009Ctx } from './course7009Registry'
import type { StepCheck } from './workshopChecks'
import type { AnalogIndicator, AnalogOutputModule, EventLogEntry } from './types'
import { useDv09Cm, type Dv09Cm } from './dv09Cm'
import { type PicElement, type Picture } from './pictureStore'
import { savedPicture, sameName } from './dv09Operate'
import { useChronicle } from './eventChronicle'
import { traditionalChannels } from './traditionalIo'
import { alarmHelpKey, useAlarmHelp } from './course7009AlarmHelp'

const check = (id: string, ok: boolean, detail: string): StepCheck => ({
  id,
  verdict: ok ? 'verified' : 'pending',
  detail
})

const find = (events: EventLogEntry[], tag: string | null, re: RegExp, after = -1): number =>
  events.findIndex((e, i) => i > after && (tag === null || e.tag === tag) && re.test(e.description))

const findCategory = (events: EventLogEntry[], category: string, tag: string, re: RegExp, after = -1): number =>
  events.findIndex((e, i) => i > after && e.category === category && e.tag === tag && re.test(e.description))

const ext = (text: string | undefined): Record<string, unknown> | null => {
  try {
    return text ? (JSON.parse(text) as { ext?: Record<string, unknown> }).ext ?? null : null
  } catch {
    return null
  }
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b)
const isLy1 = (dst: unknown): boolean => typeof dst === 'string' && /^LY-1[A-Z0-9_-]*$/i.test(dst)
const isLt1 = (dst: unknown): boolean => typeof dst === 'string' && /^LT-1[A-Z0-9_-]*$/i.test(dst)
const isGal = (u: unknown): boolean => typeof u === 'string' && u.trim().toLowerCase() === 'gal'
const isDegF = (u: unknown): boolean => typeof u === 'string' && /^(°f|degf|f)$/i.test(u.trim())

const datalink = (p: Picture | null | undefined, tag: string, path: string): PicElement | undefined =>
  p?.elements.find(e => e.type === 'datalink' && e.tag === tag && e.path === path)

export function checkCourse7009Ch4(ctx: Course7009Ctx): StepCheck[] {
  const { main, library, pictures } = ctx
  const cms = useDv09Cm.getState().cms
  const events = main.eventLog
  const ctl = Object.values(main.hardware.controllers).find(c => c.commissioned)?.tag ?? ''
  const out: StepCheck[] = []
  const now = pictures.TANK101
  const saved = savedPicture(now)

  const savedController = (cm: Dv09Cm): string | undefined => {
    try {
      return (JSON.parse(cm.saved ?? '') as { controller?: string }).controller
    } catch {
      return undefined
    }
  }
  const savedPrimary = (cm: Dv09Cm): string => {
    try {
      return (JSON.parse(cm.saved ?? '') as { primary?: string }).primary ?? ''
    } catch {
      return ''
    }
  }

  // ---- Workshop 1: Creating LEVEL-101 (pp 165-168) ------------------------------------------------------------------------
  const lv = cms['LEVEL-101']
  const ao = main.modules['LEVEL-101']?.type === 'AO' ? (main.modules['LEVEL-101'] as AnalogOutputModule) : undefined
  const aoOut = main.hardware.analogBindings?.['LEVEL-101']?.output ?? ''
  const aoSaved = ext(lv?.saved)
  const aoDeployed = ext(lv?.deployed)
  const aoOk = (e: Record<string, unknown> | null): boolean =>
    !!e &&
    isLy1(e.io) &&
    Array.isArray(e.scale) &&
    e.scale[0] === 0 &&
    e.scale[1] === 1000 &&
    isGal(e.scale[2]) &&
    same(e.limits, [0, 1000]) &&
    e.cas === 'CAS_SP'

  out.push(check(
    '7009-4a-1',
    !!lv && lv.area === 'PLANT_AREA_A' && lv.blocks.some(b => b.type === 'AO') && !!ao,
    lv && ao ? 'LEVEL-101 created in PLANT_AREA_A with AO1' : 'Create LEVEL-101 in PLANT_AREA_A and drop Analog Output (AO1)'
  ))
  out.push(check(
    '7009-4a-2a',
    isLy1(aoOut),
    aoOut ? `IO_OUT = ${aoOut}` : 'Bind AO1 IO_OUT to LY-1 (or LY-1C)'
  ))
  out.push(check(
    '7009-4a-2b',
    !!ao && ao.pvMin === 0 && ao.pvMax === 1000 && isGal(ao.unit),
    ao ? `PV_SCALE = ${ao.pvMin}–${ao.pvMax} ${ao.unit}` : 'Set PV_SCALE to 0–1000 gal'
  ))
  out.push(check(
    '7009-4a-2c',
    !!ao && ao.spHigh === 1000,
    ao ? `SP_HI_LIM = ${ao.spHigh}` : 'Set SP_HI_LIM to 1000'
  ))
  out.push(check(
    '7009-4a-2d',
    !!ao && ao.spLow === 0 && ao.spHigh === 1000 && find(events, 'LEVEL-101', /^AO1 SP limits set to 0 - 1000/) >= 0,
    ao ? `SP_LO_LIM = ${ao.spLow}` : 'Set SP_LO_LIM to 0'
  ))
  out.push(check(
    '7009-4a-3',
    !!lv?.params?.some(p => p.name === 'CAS_SP' && p.type === 'Floating Point') && !!ao?.parameters.CAS_SP,
    ao?.parameters.CAS_SP ? 'CAS_SP (Floating Point) added' : 'Add Floating Point Input Parameter CAS_SP'
  ))
  out.push(check(
    '7009-4a-4',
    !!ao && ao.casParameter === 'CAS_SP' && !!lv?.wires?.some(w => w.from === 'CAS_SP' && w.to === 'AO1.CAS_IN'),
    ao?.casParameter === 'CAS_SP' ? 'CAS_SP wired to AO1/CAS_IN' : 'Wire CAS_SP output pin to Cas_In on AO1'
  ))
  out.push(check(
    '7009-4a-5',
    !!ctl && library.assignments['LEVEL-101'] === ctl,
    library.assignments['LEVEL-101'] ? `Assigned to ${library.assignments['LEVEL-101']}` : 'Assign LEVEL-101 to controller'
  ))
  const lvPropsOpened = find(events, 'LEVEL-101', /^Module Properties opened/) >= 0
  const lvSavedOk = !!lv && aoOk(aoSaved) && savedController(lv) === ctl && ctl !== ''
  out.push(check(
    '7009-4a-6',
    lvPropsOpened && lvSavedOk,
    lvPropsOpened && lvSavedOk ? 'Properties inspected & LEVEL-101 saved' : !lvPropsOpened ? 'Open Properties on LEVEL-101, then Save' : 'Save LEVEL-101'
  ))
  const dlAo = find(events, 'LEVEL-101', /^Module downloaded to /)
  out.push(check(
    '7009-4a-7',
    !!lv && aoOk(aoDeployed) && ao?.downloaded === true && dlAo >= 0,
    ao?.downloaded ? `LEVEL-101 downloaded to ${ctl}` : 'Download LEVEL-101 to controller'
  ))

  // ---- Workshop 2: Creating LI-101 (pp 173-175) ---------------------------------------------------------------------------
  const anyAnalogInArea = Object.values(cms).some(c => c.template === 'ANALOG' && c.area === 'PLANT_AREA_A')
  const li = cms['LI-101']
  const ai = main.modules['LI-101']?.type === 'AI' ? (main.modules['LI-101'] as AnalogIndicator) : undefined
  const aiIn = main.hardware.analogBindings?.['LI-101']?.input ?? ''
  const liAlarm = (t: string) => ai?.alarms.find(a => a.type === t)
  const aiSaved = ext(li?.saved)
  const aiDeployed = ext(li?.deployed)
  const aiOk = (e: Record<string, unknown> | null): boolean => {
    const alarms = (e?.alarms ?? []) as { type: string; limit?: number; enabled: boolean }[]
    return (
      !!e &&
      isLt1(e.io) &&
      Array.isArray(e.scale) &&
      e.scale[0] === 0 &&
      e.scale[1] === 1000 &&
      isGal(e.scale[2]) &&
      alarms.some(a => a.type === 'HI' && a.limit === 950 && a.enabled) &&
      alarms.some(a => a.type === 'LO' && a.limit === 100 && a.enabled)
    )
  }

  out.push(check(
    '7009-4b-1',
    anyAnalogInArea,
    anyAnalogInArea ? 'ANALOG template copied to PLANT_AREA_A' : 'Drag Monitoring > ANALOG template to PLANT_AREA_A'
  ))
  out.push(check(
    '7009-4b-2',
    !!li && li.template === 'ANALOG' && li.area === 'PLANT_AREA_A',
    li ? 'Renamed to LI-101' : 'Rename copied ANALOG module to LI-101'
  ))
  out.push(check(
    '7009-4b-3',
    !!li && find(events, 'LI-101', /^Control Studio opened/) >= 0,
    li ? 'LI-101 opened in Control Studio' : 'Open LI-101 in Control Studio'
  ))
  out.push(check(
    '7009-4b-3a',
    isLt1(aiIn),
    aiIn ? `IO_IN = ${aiIn}` : 'Bind AI1 IO_IN to LT-1 (or LT-1C)'
  ))
  out.push(check(
    '7009-4b-3b',
    !!ai && ai.pvMin === 0 && ai.pvMax === 1000 && isGal(ai.unit),
    ai ? `OUT_SCALE = ${ai.pvMin}–${ai.pvMax} ${ai.unit}` : 'Set OUT_SCALE to 0–1000 gal'
  ))
  out.push(check(
    '7009-4b-3c',
    liAlarm('HI')?.limit === 950 && !!liAlarm('HI')?.enabled,
    liAlarm('HI') ? `HI_ALM = ${liAlarm('HI')!.limit} (${liAlarm('HI')!.enabled ? 'enabled' : 'disabled'})` : 'Enable HI_ALM = 950'
  ))
  out.push(check(
    '7009-4b-3d',
    liAlarm('LO')?.limit === 100 && !!liAlarm('LO')?.enabled,
    liAlarm('LO') ? `LO_ALM = ${liAlarm('LO')!.limit} (${liAlarm('LO')!.enabled ? 'enabled' : 'disabled'})` : 'Enable LO_ALM = 100'
  ))
  out.push(check(
    '7009-4b-3e',
    !!ctl && library.assignments['LI-101'] === ctl && !!ai && sameName(ai.primaryDisplay, 'TANK101'),
    ai?.primaryDisplay ? `Assigned to ${ctl}, Primary = ${ai.primaryDisplay}` : 'Assign LI-101 to controller and set Primary Display = TANK101'
  ))
  out.push(check(
    '7009-4b-3f',
    !!li && aiOk(aiSaved) && sameName(savedPrimary(li), 'TANK101') && savedController(li) === ctl && ctl !== '',
    'LI-101 saved with LT-1, 0–1000 gal, HI=950, LO=100, and TANK101'
  ))
  const dlAi = find(events, 'LI-101', /^Module downloaded to /)
  out.push(check(
    '7009-4b-3g',
    !!li && aiOk(aiDeployed) && ai?.downloaded === true && dlAi >= 0,
    ai?.downloaded ? `LI-101 downloaded to ${ctl}` : 'Download LI-101 to controller'
  ))

  // ---- Workshop 3: Adding LI-101 & LEVEL-101 to Tank101 (pp 176-181) ------------------------------------------------------
  const afterMods = Math.max(dlAo, dlAi)
  const cfg1 = afterMods >= 0 ? find(events, 'TANK101', /^Picture opened in Configure/, afterMods) : -1
  const piDl = datalink(now, 'LI-101', 'AI1/PV')
  const spDl = datalink(now, 'LEVEL-101', 'CAS_SP')
  const rect =
    now?.elements.find(e => e.type === 'rectangle' && e.tag === 'LI-101' && e.path === 'AI1/PV') ??
    now?.elements.find(e => e.type === 'rectangle')
  const tankEl = now?.elements.find(e => e.type === 'tank')

  out.push(check(
    '7009-4c-1',
    cfg1 >= 0,
    cfg1 >= 0 ? 'Tank101 opened in Configure' : 'Open Tank101 in DeltaV Operate (Configure)'
  ))
  out.push(check(
    '7009-4c-2',
    !!piDl,
    piDl ? 'LI-101/AI1/PV.F_CV datalink added' : 'Add datalink DVSYS.LI-101/AI1/PV.F_CV'
  ))
  const addedCasNone = find(events, 'TANK101', /^Datalink DVSYS\.LEVEL-101\/CAS_SP\.F_CV added \(data entry None/) >= 0
  out.push(check(
    '7009-4c-3',
    !!spDl && addedCasNone,
    spDl ? 'LEVEL-101/CAS_SP.F_CV added with Data Entry = None' : 'Add DVSYS.LEVEL-101/CAS_SP.F_CV with Data Entry = None'
  ))
  const dataEntryExpertAt = cfg1 >= 0 ? find(events, 'TANK101', /^Data Entry Expert opened/, cfg1) : -1
  out.push(check(
    '7009-4c-5',
    dataEntryExpertAt >= 0,
    dataEntryExpertAt >= 0 ? 'Data Entry Expert opened' : 'Click Data Entry Expert on DeltaV_Toolbox'
  ))
  const entry = spDl?.entry
  out.push(check(
    '7009-4c-6',
    entry?.method === 'NUMERIC' && entry.fetchLimits === false && entry.low === 0 && entry.high === 1000,
    entry?.method === 'NUMERIC' ? `Numeric Entry (${entry.low}–${entry.high}, fetchLimits=${entry.fetchLimits})` : 'Configure Numeric Entry 0–1000 (Fetch Limits unchecked)'
  ))
  const dlColored =
    !!spDl?.color ||
    !!piDl?.color ||
    (cfg1 >= 0 && find(events, 'TANK101', /^Object color set to .* \(View > Color Selections\)/, cfg1) >= 0)
  out.push(check(
    '7009-4c-7',
    dlColored,
    dlColored ? 'Datalink color modified' : 'Modify datalink color via Toolbox Color or View > Color Selections'
  ))
  out.push(check(
    '7009-4c-8',
    !!tankEl,
    tankEl ? 'Tank dynamo added from Tanks1' : 'Drag Tank1 from Dynamo Sets > Tanks1 onto Tank101'
  ))
  out.push(check(
    '7009-4c-9',
    !!rect,
    rect ? 'Rectangle added on Tank101' : 'Add a rectangle using Rectangle on DeltaV_Toolbox'
  ))
  out.push(check(
    '7009-4c-10',
    !!rect && (rect.color !== undefined || rect.backgroundColor !== undefined),
    rect && (rect.color || rect.backgroundColor) ? 'Rectangle color set' : 'Right-click rectangle > Color... and choose colors'
  ))
  const fillOpened =
    (cfg1 >= 0 && find(events, 'TANK101', /^Fill Expert opened/, cfg1) >= 0) || !!rect?.fill
  out.push(check(
    '7009-4c-11',
    fillOpened,
    fillOpened ? 'Fill Expert opened' : 'Select rectangle and click Fill Expert on DeltaV_Toolbox'
  ))
  out.push(check(
    '7009-4c-12',
    !!rect?.fill && rect.tag === 'LI-101' && rect.path === 'AI1/PV',
    rect?.fill ? `Fill Data Source = ${rect.tag}/${rect.path}` : 'Set Fill Data Source to DVSYS.LI-101/AI1/PV.F_CV'
  ))
  out.push(check(
    '7009-4c-13',
    !!rect?.fill && rect.fill.vertical && rect.fill.fetchLimits,
    rect?.fill?.vertical && rect.fill.fetchLimits ? 'Vertical + Fetch Limits checked' : 'Check Vertical and Fetch Limits from Data Source'
  ))
  const save1 = cfg1 >= 0 ? find(events, 'TANK101', /^Picture saved/, cfg1) : -1
  const sRect = saved?.elements.find(
    e => e.type === 'rectangle' && e.tag === 'LI-101' && e.path === 'AI1/PV' && !!e.fill?.vertical && !!e.fill.fetchLimits
  )
  out.push(check(
    '7009-4c-14',
    save1 >= 0 && !!datalink(saved, 'LI-101', 'AI1/PV') && !!datalink(saved, 'LEVEL-101', 'CAS_SP')?.entry && !!sRect && !!saved?.elements.some(e => e.type === 'tank'),
    'Tank101 saved with datalinks, Tank1 dynamo, and Fill Expert rectangle'
  ))
  const run1 = save1 >= 0 ? find(events, null, /^(Operate switched to Run|Picture opened in Run)/, save1) : -1
  const wrote1 = run1 >= 0 ? find(events, 'LEVEL-101', /^CAS_SP\.CV set to /, run1) : -1
  const tracks = !!ao && !!ai && !ai.pvBad && Math.abs(ai.pv - ao.pv) < 1
  out.push(check(
    '7009-4c-15',
    run1 >= 0,
    run1 >= 0 ? 'Switched to DeltaV Operate (Run)' : 'Switch to DeltaV Operate (Run) and open Tank101'
  ))
  out.push(check(
    '7009-4c-16',
    wrote1 >= 0 && tracks,
    wrote1 >= 0 && tracks && ai ? `LEVEL-101 manipulates LI-101 (${ai.pv.toFixed(1)} ${ai.unit})` : 'Write LEVEL-101/CAS_SP in Run and verify LI-101 follows'
  ))

  // ---- Workshop 4: Adding Alarm Datalinks (pp 196-198) --------------------------------------------------------------------
  const cfg2 = run1 >= 0 ? find(events, 'TANK101', /^Picture opened in Configure/, run1) : -1
  const hiDl = datalink(now, 'LI-101', 'HI_ALM')
  const loDl = datalink(now, 'LI-101', 'LO_ALM')
  const addedHi = cfg2 >= 0 ? find(events, 'TANK101', /^Datalink DVSYS\.LI-101\/HI_ALM(?:\.\w+)? added/, cfg2) : -1
  const addedLo = cfg2 >= 0 ? find(events, 'TANK101', /^Datalink DVSYS\.LI-101\/LO_ALM(?:\.\w+)? added/, cfg2) : -1
  const save2 = addedHi >= 0 && addedLo >= 0 ? find(events, 'TANK101', /^Picture saved/, Math.max(addedHi, addedLo)) : -1
  const close2 = save2 >= 0 ? find(events, null, /^(Picture closed|Window > Close All)/, save2) : -1

  out.push(check('7009-4d-1', cfg2 >= 0, 'Tank101 opened in Configure'))
  out.push(check('7009-4d-2a', addedHi >= 0, 'LI-101/HI_ALM.A_CV datalink added'))
  out.push(check('7009-4d-2b', addedLo >= 0, 'LI-101/LO_ALM.A_CV datalink added'))
  out.push(check('7009-4d-3', save2 >= 0 && close2 >= 0, 'Tank101 saved and closed'))

  const run2 = close2 >= 0 ? find(events, null, /^(Operate switched to Run|Picture opened in Run)/, close2) : -1
  const hiAt = run2 >= 0 ? findCategory(events, 'ALARM', 'LI-101', /^HI alarm/, run2) : -1
  const loAt = run2 >= 0 ? findCategory(events, 'ALARM', 'LI-101', /^LO alarm/, run2) : -1
  const hiAck = hiAt >= 0 ? findCategory(events, 'ACK', 'LI-101', /^HI alarm acknowledged/, hiAt) : -1
  const loAck = loAt >= 0 ? findCategory(events, 'ACK', 'LI-101', /^LO alarm acknowledged/, loAt) : -1

  out.push(check('7009-4d-4', run2 >= 0, 'DeltaV Operate switched to Run'))
  out.push(check(
    '7009-4d-5',
    hiAt >= 0 && loAt >= 0 && hiAck >= 0 && loAck >= 0,
    hiAt >= 0 && loAt >= 0 && hiAck >= 0 && loAck >= 0
      ? 'LI-101 HIGH & LOW alarms tripped and acknowledged'
      : 'Trip and acknowledge both HI (>950) and LO (<=100) alarms on LI-101'
  ))

  // ---- Workshop 5: ALARMS[1] Parameter (pp 206-208) -----------------------------------------------------------------------
  const cfg3 = run2 >= 0 ? find(events, 'TANK101', /^Picture opened in Configure/, run2) : -1
  const delAt = cfg3 >= 0 ? find(events, 'TANK101', /^Object deleted/, cfg3) : -1
  const al = datalink(now, 'LI-101', 'ALARMS[1].A_LAALM')
  const addedAl = cfg3 >= 0 ? find(events, 'TANK101', /^Datalink DVSYS\.LI-101\/ALARMS\[1\]\.A_LAALM(?:\.F_CV)? added/, cfg3) : -1
  const visOpened = addedAl >= 0 ? find(events, 'TANK101', /^Visibility Expert opened/, addedAl) : -1
  const visSet = visOpened >= 0 ? find(events, 'TANK101', /^Visibility Expert: LI-101\/ALARMS\[1\]\.F_LAALM/, visOpened) : -1
  const save3 = visSet >= 0 ? find(events, 'TANK101', /^Picture saved/, visSet) : -1

  out.push(check('7009-4e-1', cfg3 >= 0, 'Tank101 opened in Configure'))
  out.push(check('7009-4e-2', delAt >= 0 && !hiDl && !loDl, 'HI_ALM and LO_ALM datalinks deleted'))
  out.push(check('7009-4e-3', addedAl >= 0 && !!al, 'LI-101/ALARMS[1].A_LAALM datalink added'))
  out.push(check('7009-4e-4', visOpened >= 0, 'Visibility Expert opened'))
  out.push(check('7009-4e-5', visSet >= 0, 'Visibility Data Source = LI-101/ALARMS[1].F_LAALM'))
  out.push(check('7009-4e-6', !!al?.alarmVisibility, 'Visible only when alarm is active (> 0)'))
  out.push(check(
    '7009-4e-8',
    save3 >= 0 && !!datalink(saved, 'LI-101', 'ALARMS[1].A_LAALM')?.alarmVisibility,
    'Tank101 saved with ALARMS[1].A_LAALM & Visibility Expert'
  ))

  const run3 = save3 >= 0 ? find(events, null, /^(Operate switched to Run|Picture opened in Run)/, save3) : -1
  const alarm3 = run3 >= 0 ? findCategory(events, 'ALARM', 'LI-101', /alarm/, run3) : -1
  const historyOpened = run3 >= 0 ? find(events, null, /^Process History View \(Event Chronicle\) opened/, run3) : -1
  const chronicle = useChronicle.getState()
  const recordedLiAlarms = chronicle.archive.records.filter(r => r.tag === 'LI-101' && r.category === 'ALARM').length

  out.push(check('7009-4e-9', run3 >= 0, 'DeltaV Operate switched to Run'))
  out.push(check(
    '7009-4e-10',
    run3 >= 0 && alarm3 >= 0 && !!datalink(saved, 'LI-101', 'ALARMS[1].A_LAALM')?.alarmVisibility,
    'LI-101 alarm verified with ALARMS[1].A_LAALM in Run'
  ))
  out.push(check(
    '7009-4e-11',
    historyOpened >= 0 && !!chronicle.deployed?.enabled && recordedLiAlarms > 0,
    historyOpened >= 0 && chronicle.deployed?.enabled && recordedLiAlarms > 0
      ? `Event Chronicle active (${recordedLiAlarms} LI-101 alarm record(s))`
      : 'Enable & download Event Chronicle, raise an LI-101 alarm, and open Process History View'
  ))

  // ---- Optional Workshop 1: Creating & Viewing Alarm Help (pp 215-218) ----------------------------------------------------
  const helpState = useAlarmHelp.getState()
  const hiKey = alarmHelpKey('LI-101', 'HI_ALM')
  const hiCfg = helpState.configured[hiKey]
  const hiMod = helpState.moduleDownloaded[hiKey]
  const hiWs = helpState.workstationDownloaded[hiKey]
  const helpCfgOk =
    !!hiCfg &&
    hiCfg.enabled &&
    hiCfg.classification === 'Environmental Protection' &&
    /LEVEL-101.*HI_ALM/i.test(hiCfg.recommendedAction) &&
    hiCfg.timeToRespond === 'Less than 10 minutes' &&
    hiCfg.consequence === 'Serious'
  const helpModDlAt = find(events, 'LI-101', /Module Alarm Help downloaded/)
  const helpWsDlAt = find(events, 'PROPLUS', /Workstation Alarm Help downloaded/)
  const helpViewedAt = find(events, 'LI-101', /^Alarm Help opened \(HI_ALM\)/)
  const helpModifiedOk =
    !!hiWs &&
    hiWs.probableCause.trim().length > 0 &&
    hiWs.designInfo.trim().length > 0 &&
    find(events, 'LI-101', /HI_ALM Alarm Help saved in DeltaV Operate/) >= 0 &&
    find(events, 'LI-101', /HI_ALM Alarm Help downloaded in DeltaV Operate/) >= 0

  out.push(check(
    '7009-4f-1',
    helpCfgOk,
    helpCfgOk ? 'HI_ALM Alarm Help configured (Environmental Protection, <10 min, Serious)' : 'Configure LI-101/HI_ALM Properties > General & Alarm Help'
  ))
  out.push(check(
    '7009-4f-2',
    !!hiMod?.enabled && helpModDlAt >= 0,
    hiMod?.enabled ? 'LI-101 downloaded with Alarm Help' : 'Download LI-101 after configuring Alarm Help'
  ))
  out.push(check(
    '7009-4f-3',
    !!hiWs?.enabled && helpWsDlAt >= 0,
    hiWs?.enabled && helpWsDlAt >= 0 ? 'Workstation Alarm Help downloaded to PROPLUS' : 'Download Alarm Help under PROPLUS'
  ))
  out.push(check(
    '7009-4f-4',
    helpViewedAt >= 0 && findCategory(events, 'ALARM', 'LI-101', /^HI alarm/) >= 0,
    helpViewedAt >= 0 ? 'HI_ALM tripped and Alarm Help opened from LI-101 faceplate' : 'Raise LI-101 > 950 and click Alarm Help on LI-101 faceplate'
  ))
  out.push(check(
    '7009-4f-5',
    helpModifiedOk,
    helpModifiedOk ? 'Probable Cause & Design Information saved & downloaded in Operate' : 'Modify Alarm Help in Operate, fill Probable Cause & Design Information, Save, and Download'
  ))

  // ---- Optional Workshop 2: Unsafe Practice Alarm (pp 219-220) ------------------------------------------------------------
  const deployedTypes = main.customAlarmTypes.deployed
  const unsafeTypeEntry = Object.entries(deployedTypes).find(
    ([name, def]) =>
      def.priority === 'ADVISORY' &&
      (/UNSAFE/i.test(name) || /UNSAFE\s*PRACTICE/i.test(def.messageTemplate))
  )
  const condEntry = Object.entries(main.conditionDelayAlarms).find(
    ([, def]) =>
      def.hostTag === 'LI-101' &&
      deployedTypes[def.customType]?.priority === 'ADVISORY' &&
      /LI-101/i.test(def.conditionA + ' ' + def.conditionB) &&
      /900/.test(def.conditionA + ' ' + def.conditionB) &&
      /XV-101/i.test(def.conditionA + ' ' + def.conditionB) &&
      def.delaySeconds === 20
  )
  const unsafeTripped =
    !!condEntry &&
    (main.alarms.some(a => a.id === `CONDALM.${condEntry[0]}` && a.active) ||
      events.some(e => e.category === 'ALARM' && e.tag === 'LI-101' && /UNSAFE/i.test(e.description)))

  out.push(check(
    '7009-4g-1',
    !!unsafeTypeEntry,
    unsafeTypeEntry ? `Deployed ADVISORY alarm type ${unsafeTypeEntry[0]}` : 'Create & download ADVISORY custom alarm type (Unsafe Practice)'
  ))
  out.push(check(
    '7009-4g-2',
    !!condEntry,
    condEntry ? `Condition alarm ${condEntry[0]} configured on LI-101 (20s delay)` : 'Create custom condition alarm on LI-101 (>900 gal & XV-101 = 0 for 20s)'
  ))
  out.push(check(
    '7009-4g-3',
    unsafeTripped,
    unsafeTripped ? 'Unsafe Practice advisory alarm tripped' : 'Hold LI-101 > 900 gal with XV-101 closed (= 0) for > 20s'
  ))

  // ---- Optional Workshop 3: Creating TI-101 (pp 221-222) ------------------------------------------------------------------
  const tt1Chan = traditionalChannels(main.hardware).find(
    c => c.card.type === 'AI' && c.channel.enabled && c.channel.dst.toUpperCase() === 'TT-1' &&
      (c.card.charm || (c.card.slot === 1 && c.channel.channel === 5))
  )
  const tiCm = cms['TI-101']
  const tiMod = main.modules['TI-101']?.type === 'AI' ? (main.modules['TI-101'] as AnalogIndicator) : undefined
  const tiHi = tiMod?.alarms.find(a => a.type === 'HI')
  const tiOk =
    !!tiCm &&
    tiCm.area === 'PLANT_AREA_A' &&
    main.hardware.analogBindings?.['TI-101']?.input?.toUpperCase() === 'TT-1' &&
    !!tiMod &&
    tiMod.pvMin === 0 &&
    tiMod.pvMax === 100 &&
    isDegF(tiMod.unit) &&
    tiHi?.enabled === true &&
    tiHi.limit === 80 &&
    tiMod.downloaded === true &&
    tiCm.saved === tiCm.deployed
  const tiOnPic =
    !!saved?.elements.some(e => e.type === 'datalink' && e.tag === 'TI-101' && e.path === 'AI1/PV') &&
    !!saved?.elements.some(e => e.type === 'datalink' && e.tag === 'TI-101' && (e.path === 'HI_ALM' || e.path === 'ALARMS[1].A_LAALM'))
  const tiTripped = findCategory(events, 'ALARM', 'TI-101', /^HI alarm/) >= 0

  out.push(check(
    '7009-4h-1',
    !!tt1Chan,
    tt1Chan ? 'TT-1 enabled on AI channel (C01/CH05 or CHM1-05)' : 'Enable C01/CH05 or CHM1-05 as TT-1'
  ))
  out.push(check(
    '7009-4h-2',
    tiOk,
    tiOk ? 'TI-101 (0–100 °F, HI_ALM=80) saved & downloaded' : 'Configure, save, and download TI-101 (TT-1, 0–100 °F, HI_ALM=80)'
  ))
  out.push(check(
    '7009-4h-3',
    tiOnPic,
    tiOnPic ? 'TI-101 PV & alarm datalink saved on Tank101' : 'Add TI-101 PV & alarm datalink to Tank101 and Save'
  ))
  out.push(check(
    '7009-4h-4',
    tiTripped,
    tiTripped ? 'TI-101 HI_ALM tripped (> 80 °F)' : 'Drive TT-1 > 80 °F to trip TI-101 HI_ALM'
  ))

  return out
}
