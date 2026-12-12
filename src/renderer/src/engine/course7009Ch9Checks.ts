import type { Course7009Ctx } from './course7009Registry'
import type { StepCheck } from './workshopChecks'
import type { EventLogEntry, MotorModule, PidModule } from './types'
import { useDv09Cm } from './dv09Cm'
import { pidControlOpts, pidIoOpts } from './dv09Loops'
import { savedPicture, sameName } from './dv09Operate'
import { PICTURE_TEMPLATES } from './pictureObjects'
import { findDst } from './traditionalIo'
import { historyCollectionOf7009, useCourse7009M9 } from './course7009M9'
import type { Picture } from './pictureStore'

// Live checks for Course 7009 Module 9: DeltaV Cascade Control (PDF pp. 332–404).

const check = (id: string, ok: boolean, detail: string): StepCheck => ({
  id,
  verdict: ok ? 'verified' : 'pending',
  detail
})

const find = (events: EventLogEntry[], tag: string | null, re: RegExp, after = -1): number =>
  events.findIndex((e, i) => i > after && (tag === null || e.tag === tag) && re.test(e.description))

const findCat = (events: EventLogEntry[], cat: string, tag: string, re: RegExp, after = -1): number =>
  events.findIndex((e, i) => i > after && e.category === cat && e.tag === tag && re.test(e.description))

const isGpm = (u: string | undefined): boolean => (u ?? '').trim().toUpperCase() === 'GPM'
const isGal = (u: string | undefined): boolean => (u ?? '').trim().toLowerCase() === 'gal'

function picLinksToTank201(p: Picture | null | undefined): boolean {
  if (!p) return false
  if (sameName(p.previousPicture, 'TANK201') || sameName(p.nextPicture, 'TANK201')) return true
  return p.elements.some(e => e.type === 'button' && sameName(e.target, 'TANK201'))
}

export function checkCourse7009Ch9(ctx: Course7009Ctx): StepCheck[] {
  const { main, library, pictures } = ctx
  const cms = useDv09Cm.getState().cms
  const m9 = useCourse7009M9.getState()
  const events = main.eventLog
  const ctl = Object.values(main.hardware.controllers).find(c => c.commissioned)?.tag ?? ''
  const out: StepCheck[] = []

  // ---- Workshop 1: Creating MTR-203 (pp. 336–341) -------------------------------------------------------------------
  const mtrCm = cms['MTR-203']
  const mtr = main.modules['MTR-203']?.type === 'MOTOR' ? (main.modules['MTR-203'] as MotorModule) : undefined
  const mtrBind = main.hardware.deviceBindings?.['MTR-203'] ?? {}
  const mtrStudioOpened = find(events, 'MTR-203', /^Control Studio opened/) >= 0

  out.push(check(
    '7009-9a-1',
    !!mtrCm && mtrCm.area === 'PLANT_AREA_B' && mtrCm.template === 'MTR-11' && !!mtr && mtrStudioOpened,
    mtrCm && mtr ? 'MTR-203 (MTR-11) created in PLANT_AREA_B and opened in Control Studio' : 'Copy MTR-11 to PLANT_AREA_B, rename to MTR-203, and open in Control Studio'
  ))

  const mtrIoBound = mtrBind.input?.toUpperCase() === 'XI-3' && mtrBind.output?.toUpperCase() === 'ZX-3'
  const mtrPrimaryOk = sameName(mtr?.primaryDisplay, 'TANK201')
  const mtrAssignedOk = !!ctl && library.assignments['MTR-203'] === ctl
  const mtrSavedOk = !!mtrCm?.saved

  out.push(check(
    '7009-9a-2',
    mtrIoBound && mtrPrimaryOk && mtrAssignedOk && mtrSavedOk,
    mtrIoBound && mtrPrimaryOk && mtrAssignedOk && mtrSavedOk
      ? 'MTR-203 IO_IN_1=XI-3, IO_OUT_1=ZX-3, Primary=Tank201, Assigned & Saved'
      : 'Set IO_IN_1=XI-3, IO_OUT_1=ZX-3, Primary control=Tank201, Assign to CTLR, and Save MTR-203'
  ))

  const xi3Found = findDst(main.hardware, 'XI-3')
  const zx3Found = findDst(main.hardware, 'ZX-3')
  const xi3CharmSlotOk = Object.values(main.hardware.ciocs ?? {}).some(ci =>
    ci.commissioned && ci.charms.some(c => c.slot === 11 && c.enabled && c.dst.trim().toUpperCase() === 'XI-3')
  )
  const zx3CharmSlotOk = Object.values(main.hardware.ciocs ?? {}).some(ci =>
    ci.commissioned && ci.charms.some(c => c.slot === 12 && c.enabled && c.dst.trim().toUpperCase() === 'ZX-3')
  )
  const xi3ChannelOk =
    !!xi3Found &&
    xi3Found.card.type === 'DI' &&
    xi3Found.channel.enabled &&
    ((!xi3Found.card.charm && xi3Found.card.slot === 3 && xi3Found.channel.channel === 3) ||
      (!!xi3Found.card.charm && xi3CharmSlotOk))
  const zx3ChannelOk =
    !!zx3Found &&
    zx3Found.card.type === 'DO' &&
    zx3Found.channel.enabled &&
    ((!zx3Found.card.charm && zx3Found.card.slot === 4 && zx3Found.channel.channel === 3) ||
      (!!zx3Found.card.charm && zx3CharmSlotOk))

  out.push(check(
    '7009-9a-3',
    xi3ChannelOk && zx3ChannelOk,
    xi3ChannelOk && zx3ChannelOk
      ? 'XI-3 and ZX-3 assigned to hardware channels and enabled'
      : 'Assign XI-3 to C03/CH03 (or CHM1-11) & ZX-3 to C04/CH03 (or CHM1-12) and enable both channels'
  ))

  const mtrAssignIoAt = find(events, 'MTR-203', /DC1\/IO_OUT_1 = ZX-3/)
  const cardsDownloadedOk =
    !!xi3Found &&
    !!zx3Found &&
    ((find(events, null, /Card 3 downloaded/i, mtrAssignIoAt) >= 0 &&
      find(events, null, /Card 4 downloaded/i, mtrAssignIoAt) >= 0) ||
      find(events, null, /Control Network download complete|Controller .* downloaded/i, mtrAssignIoAt) >= 0)
  const mtrDownloadedOk = !!mtr?.downloaded && !!mtrCm?.deployed && mtrCm.saved === mtrCm.deployed

  out.push(check(
    '7009-9a-4',
    cardsDownloadedOk && mtrDownloadedOk,
    cardsDownloadedOk && mtrDownloadedOk
      ? `I/O cards and MTR-203 downloaded to ${ctl}`
      : 'Download Cards 3 & 4 (or CIOC/Controller) and Download MTR-203'
  ))

  const mtrOnlineVerified =
    find(events, 'MTR-203', /^On-Line view selected in Control Studio/) >= 0 &&
    (mtr?.running === true || find(events, 'MTR-203', /MTR-203\/DC1\/PV_D changed to RUNNING/) >= 0)

  out.push(check(
    '7009-9a-5',
    mtrOnlineVerified,
    mtrOnlineVerified ? 'MTR-203 verified RUNNING On-Line in Control Studio' : 'Open MTR-203 On-Line in Control Studio and start MTR-203'
  ))

  // ---- Workshop 2: Creating FIC-20X (pp. 348–355) -------------------------------------------------------------------
  const ficCm = cms['FIC-20X']
  const fic = main.modules['FIC-20X']?.type === 'PID' ? (main.modules['FIC-20X'] as PidModule) : undefined
  const fs = m9.flowSims['FIC-20X']
  const ficStudioOpened = find(events, 'FIC-20X', /^Control Studio opened/) >= 0

  out.push(check(
    '7009-9b-1',
    !!ficCm && ficCm.area === 'PLANT_AREA_B' && ficCm.template === 'CASCADE_SLAVE' && !!fic && ficStudioOpened,
    ficCm && fic ? 'CASCADE_SLAVE1 renamed to FIC-20X in PLANT_AREA_B and opened in Control Studio' : 'Drag CASCADE_MASTER to PLANT_AREA_B, rename CASCADE_SLAVE1 to FIC-20X, and open in Control Studio'
  ))

  const ficGain = Number(ficCm?.loop?.cfgGain ?? fic?.gain)
  const ficReset = Number(ficCm?.loop?.cfgReset ?? fic?.reset)
  const ficRate = Number(ficCm?.loop?.cfgRate ?? fic?.rate)
  const ficPidOk =
    !!fic &&
    fic.pvMin === 0 &&
    fic.pvMax >= 100 &&
    isGpm(fic.unit) &&
    ficGain === 0.5 &&
    ficReset === 3 &&
    ficRate === 0 &&
    pidControlOpts(fic) === 'Reverse Acting' &&
    pidIoOpts(fic) === 'Increase to Open'

  out.push(check(
    '7009-9b-2',
    ficPidOk,
    ficPidOk
      ? `FIC-20X PID1 configured (0–${fic.pvMax} GPM, Gain=0.5, Reset=3, Rate=0, Reverse, Increase to Open)`
      : 'Configure FIC-20X PID1 (0–100 GPM, Gain=0.5, Reset=3, Rate=0, Reverse Acting, Increase to Open)'
  ))

  out.push(check(
    '7009-9b-3',
    !!fs?.added && fs.blockName === 'FLOWSIM',
    fs?.added ? 'Embedded Composite FLOWSIM added to FIC-20X' : 'Add Custom Block -> Embedded Composite FLOWSIM on FIC-20X'
  ))

  const fsCalcOk =
    !!fs?.calcAdded &&
    fs.calcInCount === 1 &&
    fs.calcOutCount === 1 &&
    /MTR-203\/DC1\/PV_D/i.test(fs.calcExpr) &&
    /OUT1\.CV/i.test(fs.calcExpr) &&
    /IN1\.CV/i.test(fs.calcExpr)

  out.push(check(
    '7009-9b-4',
    fsCalcOk,
    fsCalcOk ? 'FLOWSIM/CALC1 configured (IN=1, OUT=1, MTR-203 RUNNING expression)' : 'Configure FLOWSIM/CALC1 (IN=1, OUT=1) and MTR-203 RUNNING expression'
  ))

  const fsFilterOk =
    !!fs?.filterAdded &&
    fs.filterTimeConst === 2 &&
    fs.inParamName === 'VO' &&
    fs.outParamName === 'PV' &&
    fs.innerWired

  out.push(check(
    '7009-9b-5',
    fsFilterOk,
    fsFilterOk ? 'FLOWSIM/FILTER (TIMECONST=2), VO & PV renamed, and inner blocks wired' : 'Add FILTER (TIMECONST=2), rename PARAM1->VO & PARAM2->PV, and wire VO -> CALC1 -> FILTER -> PV'
  ))

  const ficDeployedOk =
    !!fs?.outerWired &&
    sameName(fic?.primaryDisplay, 'TANK201') &&
    !!ctl &&
    library.assignments['FIC-20X'] === ctl &&
    !!fic?.downloaded &&
    !!ficCm?.deployed &&
    ficCm.saved === ficCm.deployed &&
    !!m9.deployedFlowSims['FIC-20X']?.outerWired

  out.push(check(
    '7009-9b-6',
    ficDeployedOk,
    ficDeployedOk ? `FIC-20X wired to FLOWSIM, Primary=Tank201, Saved & Downloaded to ${ctl}` : 'Wire PID1 <-> FLOWSIM, set Primary=Tank201, Assign to CTLR, Save, and Download FIC-20X'
  ))

  // ---- Workshop 3: Creating Tank201 (pp. 369–371) -------------------------------------------------------------------
  const tank201 = pictures.TANK201
  const savedTank201 = savedPicture(tank201)

  out.push(check(
    '7009-9c-1',
    !!tank201 && tank201.template === 'MAIN',
    tank201 ? 'Tank201.grf created from main template' : 'Create picture Tank201 from the main template'
  ))

  const hasHpFic = !!tank201?.elements.some(e => e.type === 'dynamo' && e.dynamoSet === 'HP_MA1_VLV_' && e.tag === 'FIC-20X')
  const hasHpMtr = !!tank201?.elements.some(e => e.type === 'dynamo' && e.dynamoSet === 'HP_MD1_PMP_' && e.tag === 'MTR-203')

  out.push(check(
    '7009-9c-2',
    hasHpFic && hasHpMtr,
    hasHpFic && hasHpMtr ? 'HP_MA1_VLV_ (FIC-20X) & HP_MD1_PMP_ (MTR-203) placed on Tank201' : 'Add HP_MA1_VLV_ (FIC-20X) and HP_MD1_PMP_ (MTR-203) from frsModules_HighPerf to Tank201'
  ))

  const tank201NavSaved =
    !!savedTank201 &&
    sameName(savedTank201.previousPicture, 'TANK101') &&
    sameName(savedTank201.nextPicture, 'OVW_REF') &&
    savedTank201.elements.some(e => e.type === 'dynamo' && e.dynamoSet === 'HP_MA1_VLV_' && e.tag === 'FIC-20X') &&
    savedTank201.elements.some(e => e.type === 'dynamo' && e.dynamoSet === 'HP_MD1_PMP_' && e.tag === 'MTR-203')

  out.push(check(
    '7009-9c-3',
    tank201NavSaved,
    tank201NavSaved ? 'Tank201 Previous=Tank101, Next=Ovw_ref configured and saved' : 'Set Previous=Tank101 and Next=Ovw_ref on Tank201 and Save'
  ))

  const ficOperatedInRun =
    find(events, null, /Operate switched to Run|Picture opened in Run/) >= 0 &&
    (find(events, 'FIC-20X', /reached the setpoint|SP|setpoint/i) >= 0 || (!!fic && fic.pv > 1 && !!mtr?.running))

  out.push(check(
    '7009-9c-4',
    ficOperatedInRun,
    ficOperatedInRun ? 'FIC-20X & MTR-203 tested in DeltaV Operate (Run)' : 'Switch to Run, start MTR-203, set FIC-20X to AUTO, and adjust FIC-20X SP'
  ))

  // ---- Workshop 4: Creating LEV2-SIM (pp. 372–376) ------------------------------------------------------------------
  const levCm = cms['LEV2-SIM']
  const levCfg = m9.levSims['LEV2-SIM']
  const levDep = m9.deployedLevSims['LEV2-SIM']
  const levRt = m9.levSimRuntime['LEV2-SIM']

  out.push(check(
    '7009-9d-1',
    !!levCm && levCm.area === 'PLANT_AREA_B' && !!levCfg?.hasIntegrator && levCm.filters.includes('Advanced Configuration'),
    levCm && levCfg?.hasIntegrator && levCm.filters.includes('Advanced Configuration')
      ? 'LEV2-SIM created in PLANT_AREA_B with INTEGRATOR and Select All filters'
      : 'Create LEV2-SIM in PLANT_AREA_B, drag Math > Integrator, and select All parameter filters'
  ))

  const levParamsOk =
    !!levCfg &&
    levCfg.enableIn2 === true &&
    /0 to \?.*demand reset/i.test(levCfg.integType) &&
    levCfg.revFlow2 === true &&
    levCfg.timeUnit1 === 'Minutes' &&
    levCfg.timeUnit2 === 'Minutes'

  out.push(check(
    '7009-9d-2',
    levParamsOk,
    levParamsOk
      ? 'INTEGRATOR parameters configured (ENABLE_IN_2=1, demand reset, REV_FLOW2=1, Minutes)'
      : 'Set ENABLE_IN_2=1, INTEG_TYPE=0 to ? - demand reset, REV_FLOW2=1, TIME_UNIT1=Minutes, TIME_UNIT2=Minutes'
  ))

  const hasInlet = !!levCfg?.inParams.some(p => p.name === 'TANK_INLET' && p.type === 'External Reference' && /^FIC-102\/PID1\/PV$/i.test(p.path))
  const hasOutlet = !!levCfg?.inParams.some(p => p.name === 'TANK_OUTLET' && p.type === 'External Reference' && /^FIC-20X\/PID1\/PV$/i.test(p.path))
  const hasOut201 = levCfg?.outParam?.name === '201_LEV'
  const levWiredOk =
    !!levCfg &&
    levCfg.wires.some(w => w.from === 'TANK_INLET' && w.to === 'INTEGRATOR.IN_1') &&
    levCfg.wires.some(w => w.from === 'TANK_OUTLET' && w.to === 'INTEGRATOR.IN_2') &&
    levCfg.wires.some(w => w.from === 'INTEGRATOR.OUT' && w.to === '201_LEV')

  out.push(check(
    '7009-9d-3',
    hasInlet && hasOutlet && hasOut201 && levWiredOk,
    hasInlet && hasOutlet && hasOut201 && levWiredOk
      ? 'TANK_INLET, TANK_OUTLET, and 201_LEV configured and wired to INTEGRATOR'
      : 'Add TANK_INLET (FIC-102/PID1/PV), TANK_OUTLET (FIC-20X/PID1/PV), and 201_LEV and wire them to INTEGRATOR'
  ))

  const levDownloadedAndTested =
    !!ctl &&
    library.assignments['LEV2-SIM'] === ctl &&
    !!levDep &&
    !!levCm?.deployed &&
    levCm.saved === levCm.deployed &&
    find(events, 'LEV2-SIM', /^On-Line view selected in Control Studio/) >= 0 &&
    (levRt?.resetCount ?? 0) >= 1

  out.push(check(
    '7009-9d-4',
    levDownloadedAndTested,
    levDownloadedAndTested
      ? `LEV2-SIM downloaded to ${ctl}, verified On-Line, and OP_CMD_INT reset tested`
      : 'Assign LEV2-SIM to CTLR, Save, Download, switch On-Line, and test OP_CMD_INT = 1 reset'
  ))

  // ---- Workshop 5: Creating LIC-20X (pp. 377–380) -------------------------------------------------------------------
  const licCm = cms['LIC-20X']
  const lic = main.modules['LIC-20X']?.type === 'PID' ? (main.modules['LIC-20X'] as PidModule) : undefined
  const licMaster = m9.cascadeMasters['LIC-20X']
  const licStudioOpened = find(events, 'LIC-20X', /^Control Studio opened/) >= 0

  out.push(check(
    '7009-9e-1',
    !!licCm && licCm.area === 'PLANT_AREA_B' && licCm.template === 'CASCADE_MASTER' && !!lic && licStudioOpened,
    licCm && lic ? 'CASCADE_MAS_1 renamed to LIC-20X and opened in Control Studio' : 'Rename CASCADE_MAS_1 to LIC-20X in Explorer and open in Control Studio'
  ))

  const licGain = Number(licCm?.loop?.cfgGain ?? lic?.gain)
  const licReset = Number(licCm?.loop?.cfgReset ?? lic?.reset)
  const licRate = Number(licCm?.loop?.cfgRate ?? lic?.rate)
  const licHi = lic?.alarms.find(a => a.type === 'HI')
  const licLo = lic?.alarms.find(a => a.type === 'LO')
  const licPidOk =
    !!lic &&
    !!licMaster &&
    lic.pvMin === 0 &&
    lic.pvMax === 1000 &&
    isGal(lic.unit) &&
    licMaster.outScale.low === 0 &&
    licMaster.outScale.high >= 100 &&
    isGpm(licMaster.outScale.unit) &&
    licGain === 8 &&
    licReset === 30 &&
    licRate === 0 &&
    pidControlOpts(lic) === 'Direct Acting' &&
    pidIoOpts(lic) === 'Increase to Open' &&
    (lic.spHigh ?? lic.pvMax) === 1000 &&
    (lic.spLow ?? lic.pvMin) === 0 &&
    licHi?.enabled === true &&
    licHi.limit === 950 &&
    licLo?.enabled === true &&
    licLo.limit === 100

  out.push(check(
    '7009-9e-2',
    licPidOk,
    licPidOk
      ? 'LIC-20X PID1 scaling, tuning (Gain=8, Reset=30, Direct), SP limits (0–1000), and HI=950 / LO=100 alarms configured'
      : 'Configure LIC-20X PID1 (0–1000 gal, OUT_SCALE 0–100 GPM, Gain=8, Reset=30, Rate=0, Direct Acting, Increase to Open, SP 0–1000, HI=950, LO=100)'
  ))

  const licExtOk =
    licMaster?.extInParam?.name === '201_LEV' &&
    /^LEV2-SIM\/201_LEV$/i.test(licMaster.extInParam.path) &&
    licMaster.extInParam.wiredToIn &&
    sameName(lic?.primaryDisplay, 'TANK201')

  out.push(check(
    '7009-9e-3',
    licExtOk,
    licExtOk ? 'External Reference 201_LEV (LEV2-SIM/201_LEV) wired to PID1.IN & Primary=Tank201' : 'Add External Reference 201_LEV (LEV2-SIM/201_LEV) wired to PID1.IN and set Primary=Tank201'
  ))

  const licDlAt = find(events, 'LIC-20X', /^Module downloaded to /)
  const ficRedlAt = licDlAt >= 0 ? find(events, 'FIC-20X', /^Module downloaded to /, licDlAt) : -1
  const licDeployedOk =
    !!ctl &&
    library.assignments['LIC-20X'] === ctl &&
    !!lic?.downloaded &&
    !!licCm?.deployed &&
    licCm.saved === licCm.deployed &&
    !!m9.deployedCascadeMasters['LIC-20X'] &&
    fic?.casSource === 'LIC-20X' &&
    ficRedlAt >= 0

  out.push(check(
    '7009-9e-4',
    licDeployedOk,
    licDeployedOk ? `LIC-20X and FIC-20X saved & downloaded to ${ctl}` : 'Assign LIC-20X to CTLR, Save & Download LIC-20X, then Download FIC-20X'
  ))

  // ---- Workshop 6: Add LIC-20X to Tank201 Display (pp. 381–383) -----------------------------------------------------
  const hasHpLicSaved =
    !!savedTank201 &&
    savedTank201.elements.some(e => e.type === 'dynamo' && e.dynamoSet === 'HP_MA3_CV_ML_' && e.tag === 'LIC-20X') &&
    savedTank201.elements.some(e => e.type === 'tank' || e.type === 'pipe' || e.type === 'rectangle')
  const closedAll = find(events, null, /Window > Close All/) >= 0

  out.push(check(
    '7009-9f-1',
    hasHpLicSaved && closedAll,
    hasHpLicSaved && closedAll
      ? 'HP_MA3_CV_ML_ (LIC-20X) & tank/piping saved on Tank201 and Window > Close All executed'
      : 'Add HP_MA3_CV_ML_ (LIC-20X) and tank/piping to Tank201, Save Tank201, and run Window > Close All'
  ))

  const cascadeVerified =
    !!lic &&
    !!fic &&
    ((lic.actualMode === 'AUTO' && fic.actualMode === 'CAS' && lic.sp > 0) ||
      find(events, 'LIC-20X', /reached the setpoint/i) >= 0 ||
      (find(events, 'LIC-20X', /setpoint|SP/i) >= 0 && fic.casSource === 'LIC-20X'))

  out.push(check(
    '7009-9f-2',
    cascadeVerified,
    cascadeVerified ? 'Cascade control verified (LIC-20X AUTO driving FIC-20X CAS)' : 'In Run, place FIC-20X in CAS and LIC-20X in AUTO and adjust LIC-20X SP'
  ))

  const imanVerified =
    lic?.actualMode === 'IMAN' ||
    find(events, 'LIC-20X', /entered IMAN tracking FIC-20X SP/) >= 0

  out.push(check(
    '7009-9f-3',
    imanVerified,
    imanVerified ? 'LIC-20X IMAN mode & output tracking verified when FIC-20X switched to AUTO' : 'Switch FIC-20X to AUTO and verify LIC-20X enters IMAN and tracks FIC-20X SP'
  ))

  const licHiTrip = findCat(events, 'ALARM', 'LIC-20X', /^HI alarm/) >= 0
  const licLoTrip = findCat(events, 'ALARM', 'LIC-20X', /^LO alarm/) >= 0
  const licHiAck = findCat(events, 'ACK', 'LIC-20X', /^HI alarm acknowledged/) >= 0
  const licLoAck = findCat(events, 'ACK', 'LIC-20X', /^LO alarm acknowledged/) >= 0

  out.push(check(
    '7009-9f-4',
    licHiTrip && licLoTrip && licHiAck && licLoAck,
    licHiTrip && licLoTrip && licHiAck && licLoAck
      ? 'LIC-20X HIGH (950) & LOW (100) alarms tripped and acknowledged'
      : 'Trip and acknowledge both HI (> 950 gal) and LO (<= 100 gal) alarms on LIC-20X'
  ))

  // ---- Workshop 7: Continuous Historian (pp. 384–395) ---------------------------------------------------------------
  const licHist = historyCollectionOf7009('LIC-20X')
  const hasPvHist = licHist.some(e => e.path === 'PID1/PV.CV' && e.enabled)
  const hasSpHist = licHist.some(e => e.path === 'PID1/SP.CV' && e.enabled)
  const hasOutHist = licHist.some(e => e.path === 'PID1/OUT.CV' && e.enabled)
  const histOutAt = find(events, 'LIC-20X', /^History Collection: PID1\/OUT\.CV/)
  const licDlAfterHist = histOutAt >= 0 && find(events, 'LIC-20X', /^Module downloaded to /, histOutAt) >= 0

  out.push(check(
    '7009-9g-1',
    hasPvHist && hasSpHist && hasOutHist && licDlAfterHist,
    hasPvHist && hasSpHist && hasOutHist && licDlAfterHist
      ? 'LIC-20X History Collection (PV.CV, SP.CV, OUT.CV) configured and LIC-20X downloaded'
      : 'Add PID1/OUT.CV (Enabled) to LIC-20X History Collection, then Save & Download LIC-20X'
  ))

  const histSubsystemOk =
    m9.historianEnabled &&
    m9.historianAreas.includes('PLANT_AREA_B') &&
    m9.historianDownloaded

  out.push(check(
    '7009-9g-2',
    histSubsystemOk,
    histSubsystemOk
      ? 'PROPLUS Continuous Historian Enabled, PLANT_AREA_B assigned, and Continuous Historian downloaded'
      : 'Enable Continuous Historian under PROPLUS, assign PLANT_AREA_B, and Download Continuous Historian'
  ))

  const phvOpened = find(events, 'Process History View', /^Process History View launched/) >= 0
  const hasHistSamples = m9.historianSamples.length >= 2

  out.push(check(
    '7009-9g-3',
    phvOpened && hasHistSamples,
    phvOpened && hasHistSamples
      ? `Process History View opened (${m9.historianSamples.length} historian sample(s) collected)`
      : 'Adjust LIC-20X SP to collect historian data and launch Process History View'
  ))

  const reqPens = [
    'LIC-20X/PID1/PV.CV', 'LIC-20X/PID1/SP.CV', 'LIC-20X/PID1/OUT.CV',
    'FIC-20X/PID1/PV.CV', 'FIC-20X/PID1/SP.CV', 'FIC-20X/PID1/OUT.CV'
  ]
  const chartOk = m9.phvCharts.some(c => {
    const hasAll6 = reqPens.every(rp => c.pens.some(p => p.path === rp))
    const pvPen = c.pens.find(p => p.path === 'LIC-20X/PID1/PV.CV')
    return hasAll6 && !!pvPen?.showStats && pvPen.showMin && pvPen.showMax && pvPen.showAvg
  })

  out.push(check(
    '7009-9g-4',
    chartOk,
    chartOk
      ? 'PHV chart configured with PV, SP, OUT of LIC-20X & FIC-20X and Show Statistics (Min, Max, Time Average)'
      : 'Create a PHV chart with PV.CV, SP.CV, OUT.CV of LIC-20X & FIC-20X and enable Show Statistics on LIC-20X/PID1/PV.CV'
  ))

  // ---- Optional Workshop 1: Add Embedded Trend (p. 399) -------------------------------------------------------------
  const hasEmbeddedTrend =
    !!savedTank201?.elements.some(e => e.type === 'dynamo' && e.dynamoSet === 'EMBEDDED_TREND' && /LIC-20X/i.test(e.content ?? e.tag ?? ''))

  out.push(check(
    '7009-9h-1',
    hasEmbeddedTrend,
    hasEmbeddedTrend ? 'Embedded Trend monitoring LIC-20X saved on Tank201' : 'Add an Embedded Trend monitoring LIC-20X to Tank201 and Save'
  ))

  // ---- Optional Workshop 2: Change Color Theme (p. 400) -------------------------------------------------------------
  const renamedTablesOk =
    !!m9.userColorTables['Theme_Colors'] &&
    !!m9.userColorTables['BorderEdgeColor'] &&
    !!m9.userColorTables['Named_Colors']
  const bgChangedOk =
    !!savedTank201?.background &&
    savedTank201.background.toLowerCase() !== PICTURE_TEMPLATES.MAIN.background.toLowerCase()

  out.push(check(
    '7009-9i-1',
    renamedTablesOk && bgChangedOk,
    renamedTablesOk && bgChangedOk
      ? `User theme (${m9.userColorTables['Theme_Colors'].theme}) tables renamed & Tank201 background updated`
      : 'Duplicate theme color tables to Globals > User, rename to Theme_Colors / BorderEdgeColor / Named_Colors, change Tank201 background, and Save'
  ))

  // ---- Optional Workshop 3: Modify FIC-20X Scaling (p. 401) ---------------------------------------------------------
  const depLicMaster = m9.deployedCascadeMasters['LIC-20X']
  const rescaledOk =
    !!fic &&
    !!lic &&
    !!depLicMaster &&
    fic.pvMax > 100 &&
    depLicMaster.outScale.high === fic.pvMax &&
    ficCm?.saved === ficCm?.deployed &&
    licCm?.saved === licCm?.deployed

  out.push(check(
    '7009-9j-1',
    rescaledOk,
    rescaledOk
      ? `FIC-20X PV_SCALE and LIC-20X OUT_SCALE matched at 0–${fic.pvMax} GPM and downloaded`
      : 'Increase FIC-20X PV_SCALE > 100 GPM, match LIC-20X OUT_SCALE, and Save & Download both'
  ))

  // ---- Optional Workshop 4: Modify Navigation (p. 402) --------------------------------------------------------------
  const savedTank101 = savedPicture(pictures.TANK101)
  const savedOvw = savedPicture(pictures.OVW_REF)
  const navModifiedOk = picLinksToTank201(savedTank101) && picLinksToTank201(savedOvw)

  out.push(check(
    '7009-9k-1',
    navModifiedOk,
    navModifiedOk ? 'Tank101 and Ovw_ref saved with navigation to Tank201' : 'Link both Tank101 and Ovw_ref to Tank201 and Save both pictures'
  ))

  // ---- Optional Workshop 5: Reset Integrator (p. 403) ---------------------------------------------------------------
  const hasResetDl =
    !!savedTank201?.elements.some(
      e => e.type === 'datalink' && e.tag === 'LEV2-SIM' && /OP_CMD_INT/i.test(e.path ?? '') && e.entry?.method === 'NUMERIC'
    )
  const resetFromOperate =
    findCat(events, 'OPERATOR', 'LEV2-SIM', /OP_CMD_INT set to 1/) >= 0 &&
    (levRt?.resetCount ?? 0) >= 2

  out.push(check(
    '7009-9l-1',
    hasResetDl && resetFromOperate,
    hasResetDl && resetFromOperate
      ? 'LEV2-SIM/INTEGRATOR/OP_CMD_INT numeric datalink saved on Tank201 and reset executed in Run'
      : 'Add LEV2-SIM/INTEGRATOR/OP_CMD_INT numeric-entry datalink on Tank201, Save, and write 1 in Run'
  ))

  return out
}
