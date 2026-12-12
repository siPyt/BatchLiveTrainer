const assert = require('node:assert/strict')
const fs = require('node:fs')
const test = require('node:test')
const ts = require('typescript')

for (const ext of ['.ts', '.tsx']) require.extensions[ext] = (module, filename) => {
  module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX }
  }).outputText, filename)
}

const { useStore } = require('../src/renderer/src/engine/store.ts')
const { useLibrary } = require('../src/renderer/src/engine/libraryStore.ts')
const { useSecurity } = require('../src/renderer/src/engine/security.ts')
const { usePictures } = require('../src/renderer/src/engine/pictureStore.ts')
const { useOperate } = require('../src/renderer/src/engine/dv09Operate.ts')
const { useDv09Cm } = require('../src/renderer/src/engine/dv09Cm.ts')
const { useFlowColors } = require('../src/renderer/src/engine/flowColorStore.ts')
const { useUi } = require('../src/renderer/src/ui/uiStore.ts')
const { openCourse } = require('../src/renderer/src/ui/courseSwitch.ts')
const { getActiveProject, setActiveProject } = require('../src/renderer/src/engine/courseSave.ts')
const { COURSE } = require('../src/renderer/src/engine/workshops.ts')
const { DV09_COURSE } = require('../src/renderer/src/engine/dv09Course.ts')
const { COURSE_7009 } = require('../src/renderer/src/engine/course7009.ts')
const { COURSE_7009_CHAPTERS } = require('../src/renderer/src/engine/course7009Registry.ts')
const { COURSE_7009_CHAPTER9 } = require('../src/renderer/src/engine/course7009Ch9Workshops.ts')
const { checkCourse7009Ch9 } = require('../src/renderer/src/engine/course7009Ch9Checks.ts')
const { COURSE_7009_TRAD_PLAN } = require('../src/renderer/src/engine/course7009Ch2Checks.ts')
const {
  COURSE_7009_START_CONTROLLER, START_CIOC, commissionCioc, autoSenseCioc, assignCiocToController,
  configureCharmSlot, configureChannel7009, downloadControlNetwork, assignWorkstationArea,
  autoSense7009Controller, unassignedIoReferences
} = require('../src/renderer/src/engine/course7009M2.ts')
const M7 = require('../src/renderer/src/engine/course7009M7.ts')
const M9 = require('../src/renderer/src/engine/course7009M9.ts')
const C = require('../src/renderer/src/engine/dv09Cm.ts')
const A = require('../src/renderer/src/engine/dv09Loops.ts')
const O = require('../src/renderer/src/engine/dv09Operate.ts')
const X = require('../src/renderer/src/engine/dv09OperateEx.ts')

const M = () => useStore.getState()
const scan = (n = 20, dt = 0.2) => { useStore.setState({ running: true }); for (let i = 0; i < n; i++) M().tick(dt) }

function withCourse7009(fn) {
  const prevProject = getActiveProject()
  const stores = [useStore, useLibrary, useSecurity, usePictures, useOperate, useDv09Cm, useFlowColors, M9.useCourse7009M9, useUi]
  const before = stores.map(s => s.getState())
  const mem = new Map()
  const win = global.window, storage = global.localStorage
  const alerts = []
  global.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) }
  global.window = { ...(win ?? {}), localStorage: global.localStorage, alert: msg => alerts.push(String(msg)) }
  try {
    useSecurity.setState({ currentUser: 'admin', locked: false, lockAssignments: {}, workstation: null })
    setActiveProject('7016')
    assert.equal(openCourse('7009'), true)
    useSecurity.setState({ currentUser: 'admin', locked: false, lockAssignments: {}, workstation: null })
    return fn(alerts)
  } finally {
    setActiveProject(prevProject)
    stores.forEach((s, i) => s.setState(before[i], true))
    global.window = win
    global.localStorage = storage
  }
}

function verdicts() {
  const checks = checkCourse7009Ch9({
    main: useStore.getState(),
    security: useSecurity.getState(),
    system: {},
    library: useLibrary.getState(),
    pictures: usePictures.getState().pictures,
    subscribedAreas: useUi.getState().subscribedAreas
  })
  return Object.fromEntries(checks.map(c => [c.id, c.verdict]))
}

function setupBasePlant({ useCharms = false } = {}) {
  M().createArea('PLANT_AREA_A')
  M().createArea('PLANT_AREA_B')
  assert.equal(assignWorkstationArea('PLANT_AREA_A'), null)
  assert.equal(assignWorkstationArea('PLANT_AREA_B'), null)
  M().commissionControllerWithProperties(COURSE_7009_START_CONTROLLER, {
    name: 'CTLR', description: 'Course 7009 controller', area: 'AREA_A',
    hardwareAlarms: true, networkRedundant: true, timeSyncIntegrity: false, redundant: false
  })
  autoSense7009Controller('CTLR')

  if (useCharms) {
    assert.equal(commissionCioc(START_CIOC, 'CIOC', 'Course 7009 CIOC'), null)
    assert.equal(autoSenseCioc('CIOC'), null)
    const charmPlan = [
      [1, 'LT-1C'], [2, 'LY-1C'], [3, 'FT-2C'], [4, 'FY-2C'],
      [7, 'LSO-1C'], [8, 'XV-1C'], [9, 'XI-2C'], [10, 'ZX-2C']
    ]
    for (const [slot, dst] of charmPlan) assert.equal(configureCharmSlot('CIOC', slot, { dst, enabled: true }), null)
    assert.equal(assignCiocToController('CIOC', 'CTLR'), null)
  } else {
    for (const plan of COURSE_7009_TRAD_PLAN) {
      M().configureTraditionalChannel(`CTLR/C0${plan.slot}`, 1, { dst: plan.dsts[0], enabled: true })
      M().configureTraditionalChannel(`CTLR/C0${plan.slot}`, 2, { dst: plan.dsts[1], enabled: true })
    }
  }
  assert.equal(downloadControlNetwork(true).ok, true)
  const suf = useCharms ? 'C' : ''

  // Create FIC-102 in PLANT_AREA_A (tank 201 inlet flow source)
  const fic102 = A.createFromTemplate('PID_LOOP', 'PLANT_AREA_A')
  assert.equal(C.renameModule(fic102.tag, 'FIC-102'), null)
  assert.equal(A.setLoopIo('FIC-102', 'IO_IN', 'FT-2' + suf), null)
  assert.equal(A.setLoopIo('FIC-102', 'IO_OUT', 'FY-2' + suf), null)
  assert.equal(A.setScale('FIC-102', { low: 0, high: 100, unit: 'GPM' }), null)
  assert.equal(A.setTuningParameter('FIC-102', 'GAIN', 0.3), null)
  assert.equal(A.setTuningParameter('FIC-102', 'RESET', 3), null)
  assert.equal(A.setPidOptions('FIC-102', { ioOpts: 'Increase to Open', controlOpts: 'Reverse Acting' }), null)
  assert.equal(C.assignToNode('FIC-102', 'CTLR'), null)
  assert.equal(C.saveModule('FIC-102'), null)
  assert.equal(C.downloadModule('FIC-102'), null)

  O.ensureCourse7009Pictures()
  if (!usePictures.getState().pictures.TANK101) {
    assert.equal(O.createMainPicture('Tank101', 'main'), null)
    assert.equal(O.savePicture('TANK101'), null)
  }
}

test('Course 7009 Module 9: registered in chapter registry with unique step IDs and 36 live checks', () => {
  const ch9 = COURSE_7009_CHAPTERS.find(c => c.number === 9)
  assert.ok(ch9, 'Chapter 9 must be registered in COURSE_7009_CHAPTERS')
  assert.equal(ch9.prefix, '7009-ch9-')
  assert.equal(ch9.module.module, COURSE_7009_CHAPTER9.module)

  const seen = new Set()
  for (const mod of [...COURSE, ...DV09_COURSE, ...COURSE_7009]) {
    for (const ws of mod.workshops) {
      for (const st of ws.steps) {
        const key = `${mod.module}::${st.id}`
        assert.ok(!seen.has(key), `Duplicate step ID: ${key}`)
        seen.add(key)
      }
    }
  }

  withCourse7009(() => {
    const v = verdicts()
    const ids = Object.keys(v)
    assert.equal(ids.length, 36)
    for (const id of ids) assert.equal(v[id], 'pending', `Expected ${id} to start pending`)
  })
})

test('Course 7009 Module 9: all 7 core workshops and all 5 optional workshops verify 36/36 with zero alerts', () => {
  withCourse7009((alerts) => {
    setupBasePlant({ useCharms: false })

    // ---- Workshop 1: Creating MTR-203 (top-down Unassigned I/O XI-3 & ZX-3) ----
    const mtrRes = A.createFromTemplate('MTR-11', 'PLANT_AREA_B')
    assert.ok(!('error' in mtrRes))
    assert.equal(C.renameModule(mtrRes.tag, 'MTR-203'), null)
    C.studioOpened('MTR-203')
    assert.equal(verdicts()['7009-9a-1'], 'verified')

    assert.equal(M9.setTopDownDeviceIo7009('MTR-203', 'IO_IN_1', 'XI-3'), null)
    assert.equal(M9.setTopDownDeviceIo7009('MTR-203', 'IO_OUT_1', 'ZX-3'), null)
    assert.deepEqual(unassignedIoReferences(M().hardware), ['XI-3', 'ZX-3'])
    assert.equal(C.setPrimaryDisplay('MTR-203', 'Tank201'), null)
    assert.equal(C.assignToNode('MTR-203', 'CTLR'), null)
    assert.equal(C.saveModule('MTR-203'), null)
    assert.equal(verdicts()['7009-9a-2'], 'verified')

    // Assign XI-3 -> C03/CH03 and ZX-3 -> C04/CH03 (preserving disabled until enabled in Properties)
    assert.equal(M9.assignUnassignedDstToChannel7009('XI-3', { kind: 'traditional', cardId: 'CTLR/C03', channel: 3 }), null)
    assert.equal(M9.assignUnassignedDstToChannel7009('ZX-3', { kind: 'traditional', cardId: 'CTLR/C04', channel: 3 }), null)
    assert.deepEqual(unassignedIoReferences(M().hardware), [])
    assert.equal(configureChannel7009('CTLR/C03', 3, { dst: 'XI-3', enabled: true, description: 'MTR-203 feedback' }), null)
    assert.equal(configureChannel7009('CTLR/C04', 3, { dst: 'ZX-3', enabled: true, description: 'MTR-203 command' }), null)
    assert.equal(verdicts()['7009-9a-3'], 'verified')

    assert.equal(M7.downloadChannelCard7009('CTLR/C03'), null)
    assert.equal(M7.downloadChannelCard7009('CTLR/C04'), null)
    assert.equal(C.downloadModule('MTR-203'), null)
    assert.equal(verdicts()['7009-9a-4'], 'verified')

    C.studioOnline('MTR-203')
    M().startMotor('MTR-203')
    scan(15)
    assert.equal(M().modules['MTR-203'].running, true)
    assert.equal(verdicts()['7009-9a-5'], 'verified')

    // ---- Workshop 2: Creating FIC-20X (CASCADE_MASTER + FLOWSIM Embedded Composite) ----
    const casRes = A.createFromTemplate('CASCADE_MASTER', 'PLANT_AREA_B')
    assert.ok(!('error' in casRes))
    assert.equal(casRes.tag, 'CASCADE_MAS_1')
    const slaveOrig = M9.useCourse7009M9.getState().cascadeMasters['CASCADE_MAS_1'].slaveTag
    assert.equal(C.renameModule(slaveOrig, 'FIC-20X'), null)
    C.studioOpened('FIC-20X')
    assert.equal(verdicts()['7009-9b-1'], 'verified')

    assert.equal(A.setScale('FIC-20X', { low: 0, high: 100, unit: 'GPM' }), null)
    assert.equal(A.setTuningParameter('FIC-20X', 'GAIN', 0.5), null)
    assert.equal(A.setTuningParameter('FIC-20X', 'RESET', 3), null)
    assert.equal(A.setTuningParameter('FIC-20X', 'RATE', 0), null)
    assert.equal(A.setPidOptions('FIC-20X', { controlOpts: 'Reverse Acting', ioOpts: 'Increase to Open' }), null)
    assert.equal(verdicts()['7009-9b-2'], 'verified')

    assert.equal(M9.addFlowSimComposite7009('FIC-20X', 'FLOWSIM', 'Embedded Composite'), null)
    assert.equal(verdicts()['7009-9b-3'], 'verified')

    assert.equal(M9.addFlowSimCalc7009('FIC-20X'), null)
    assert.equal(M9.setFlowSimCalcExtensible7009('FIC-20X', 1, 1), null)
    assert.equal(
      M9.setFlowSimCalcExpression7009(
        'FIC-20X',
        "IF '//MTR-203/DC1/PV_D.CV' = 'mtr2-pv:RUNNING' THEN 'OUT1.CV' := 'IN1.CV'; ELSE 'OUT1.CV' := 0; ENDIF;"
      ),
      null
    )
    assert.equal(verdicts()['7009-9b-4'], 'verified')

    assert.equal(M9.addFlowSimFilter7009('FIC-20X'), null)
    assert.equal(M9.setFlowSimFilterTimeConst7009('FIC-20X', 2), null)
    assert.equal(M9.renameFlowSimParam7009('FIC-20X', 'in', 'VO'), null)
    assert.equal(M9.renameFlowSimParam7009('FIC-20X', 'out', 'PV'), null)
    assert.equal(M9.wireFlowSimInner7009('FIC-20X'), null)
    assert.equal(verdicts()['7009-9b-5'], 'verified')

    assert.equal(M9.wireFlowSimOuter7009('FIC-20X'), null)
    assert.equal(C.setPrimaryDisplay('FIC-20X', 'Tank201'), null)
    assert.equal(C.assignToNode('FIC-20X', 'CTLR'), null)
    assert.equal(C.saveModule('FIC-20X'), null)
    assert.equal(C.downloadModule('FIC-20X'), null)
    assert.equal(verdicts()['7009-9b-6'], 'verified')

    // ---- Workshop 3: Creating Tank201 ----
    assert.equal(O.createMainPicture('Tank201', 'main'), null)
    assert.equal(verdicts()['7009-9c-1'], 'verified')

    assert.equal(M9.addHighPerfDynamo7009('TANK201', 'HP_MA1_VLV_', 'FIC-20X', '', 620, 340), null)
    assert.equal(M9.addHighPerfDynamo7009('TANK201', 'HP_MD1_PMP_', 'MTR-203', '', 440, 360), null)
    assert.equal(verdicts()['7009-9c-2'], 'verified')

    assert.equal(O.setPictureNavigation('TANK201', 'Tank101.grf', 'Ovw_ref.grf'), null)
    assert.equal(O.savePicture('TANK201'), null)
    assert.equal(verdicts()['7009-9c-3'], 'verified')

    O.logOperate('Operate switched to Run')
    M().setMode('FIC-20X', 'AUTO')
    M().setSetpoint('FIC-20X', 40)
    scan(60)
    assert.ok(M().modules['FIC-20X'].pv > 30, `Expected FIC-20X PV > 30 GPM, got ${M().modules['FIC-20X'].pv}`)
    assert.equal(verdicts()['7009-9c-4'], 'verified')

    // ---- Workshop 4: Creating LEV2-SIM ----
    assert.equal(C.createBlankModule('LEV2-SIM', 'PLANT_AREA_B', 'Tank 201 level simulation'), null)
    C.studioOpened('LEV2-SIM')
    assert.equal(M9.addIntegratorBlock7009('LEV2-SIM'), null)
    assert.equal(C.setFilters('LEV2-SIM', C.COURSE7009_FILTER_GROUPS), null)
    assert.equal(verdicts()['7009-9d-1'], 'verified')

    assert.equal(M9.configureIntegrator7009('LEV2-SIM', {
      enableIn2: true,
      integType: '0 to ? - demand reset',
      revFlow2: true,
      timeUnit1: 'Minutes',
      timeUnit2: 'Minutes'
    }), null)
    assert.equal(verdicts()['7009-9d-2'], 'verified')

    assert.equal(M9.addLevSimInputParam7009('LEV2-SIM', 'TANK_INLET', 'External Reference', 'FIC-102/PID1/PV'), null)
    assert.equal(M9.addLevSimInputParam7009('LEV2-SIM', 'TANK_OUTLET', 'External Reference', 'FIC-20X/PID1/PV'), null)
    assert.equal(M9.addLevSimOutputParam7009('LEV2-SIM', '201_LEV'), null)
    assert.equal(M9.wireLevSim7009('LEV2-SIM', 'TANK_INLET', 'INTEGRATOR.IN_1'), null)
    assert.equal(M9.wireLevSim7009('LEV2-SIM', 'TANK_OUTLET', 'INTEGRATOR.IN_2'), null)
    assert.equal(M9.wireLevSim7009('LEV2-SIM', 'INTEGRATOR.OUT', '201_LEV'), null)
    assert.equal(verdicts()['7009-9d-3'], 'verified')

    assert.equal(C.assignToNode('LEV2-SIM', 'CTLR'), null)
    assert.equal(C.saveModule('LEV2-SIM'), null)
    assert.equal(C.downloadModule('LEV2-SIM'), null)
    C.studioOnline('LEV2-SIM')
    M().setMode('FIC-102', 'AUTO')
    M().setSetpoint('FIC-102', 80)
    M().setSetpoint('FIC-20X', 20)
    scan(40)
    assert.ok(M9.useCourse7009M9.getState().levSimRuntime['LEV2-SIM'].level > 0.2)
    assert.equal(M9.resetIntegratorOnline7009('LEV2-SIM', 1), null)
    assert.equal(M9.useCourse7009M9.getState().levSimRuntime['LEV2-SIM'].level, 0)
    assert.equal(verdicts()['7009-9d-4'], 'verified')

    // ---- Workshop 5: Creating LIC-20X ----
    assert.equal(C.renameModule('CASCADE_MAS_1', 'LIC-20X'), null)
    C.studioOpened('LIC-20X')
    assert.equal(verdicts()['7009-9e-1'], 'verified')

    assert.equal(A.setScale('LIC-20X', { low: 0, high: 1000, unit: 'gal' }), null)
    assert.equal(M9.setCascadeMasterOutScale7009('LIC-20X', { low: 0, high: 100, unit: 'GPM' }), null)
    assert.equal(A.setTuningParameter('LIC-20X', 'GAIN', 8), null)
    assert.equal(A.setTuningParameter('LIC-20X', 'RESET', 30), null)
    assert.equal(A.setTuningParameter('LIC-20X', 'RATE', 0), null)
    assert.equal(A.setPidOptions('LIC-20X', { controlOpts: 'Direct Acting', ioOpts: 'Increase to Open' }), null)
    assert.equal(M9.setPidSpLimits7009('LIC-20X', { low: 0, high: 1000 }), null)
    assert.equal(A.setBlockAlarm('LIC-20X', 'HI', { enabled: true, limit: 950, priority: 'WARNING' }), null)
    assert.equal(A.setBlockAlarm('LIC-20X', 'LO', { enabled: true, limit: 100, priority: 'WARNING' }), null)
    assert.equal(verdicts()['7009-9e-2'], 'verified')

    assert.equal(M9.configureCascadeMasterExtInput7009('LIC-20X', '201_LEV', 'LEV2-SIM/201_LEV', true), null)
    assert.equal(C.setPrimaryDisplay('LIC-20X', 'Tank201'), null)
    assert.equal(verdicts()['7009-9e-3'], 'verified')

    assert.equal(C.assignToNode('LIC-20X', 'CTLR'), null)
    assert.equal(C.saveModule('LIC-20X'), null)
    assert.equal(C.downloadModule('LIC-20X'), null)
    assert.equal(C.saveModule('FIC-20X'), null)
    assert.equal(C.downloadModule('FIC-20X'), null)
    assert.equal(verdicts()['7009-9e-4'], 'verified')

    // ---- Workshop 6: Add LIC-20X to Tank201 Display ----
    assert.equal(M9.addHighPerfDynamo7009('TANK201', 'HP_MA3_CV_ML_', 'LIC-20X', '', 220, 180), null)
    assert.equal(X.addTank('TANK201', 210, 340), null)
    assert.equal(M7.addLine7009('TANK201', 350, 410, 440, 410), null)
    assert.equal(O.savePicture('TANK201'), null)
    O.logOperate('Window > Close All')
    assert.equal(verdicts()['7009-9f-1'], 'verified')

    M().setMode('FIC-20X', 'CAS')
    M().setMode('LIC-20X', 'AUTO')
    M().setSetpoint('LIC-20X', 500)
    M().setSetpoint('FIC-102', 55)
    scan(50)
    assert.equal(M().modules['FIC-20X'].actualMode, 'CAS')
    assert.equal(M().modules['LIC-20X'].actualMode, 'AUTO')
    assert.equal(verdicts()['7009-9f-2'], 'verified')

    // Switch FIC-20X to AUTO -> verify LIC-20X enters IMAN and tracks FIC-20X SP!
    M().setMode('FIC-20X', 'AUTO')
    M().setSetpoint('FIC-20X', 35)
    scan(10)
    assert.equal(M().modules['LIC-20X'].actualMode, 'IMAN')
    assert.ok(Math.abs(M().modules['LIC-20X'].out - 35) < 0.5)
    M().setMode('FIC-20X', 'CAS')
    scan(10)
    assert.equal(verdicts()['7009-9f-3'], 'verified')

    // Trip and acknowledge LOW (<=100 gal) and HIGH (>950 gal) alarms on LIC-20X
    M9.useCourse7009M9.setState(st => ({ levSimRuntime: { ...st.levSimRuntime, 'LEV2-SIM': { ...st.levSimRuntime['LEV2-SIM'], level: 50 } } }))
    scan(10)
    for (const a of M().alarms.filter(x => x.moduleTag === 'LIC-20X' && !x.acknowledged)) M().ackAlarm(a.id)
    M9.useCourse7009M9.setState(st => ({ levSimRuntime: { ...st.levSimRuntime, 'LEV2-SIM': { ...st.levSimRuntime['LEV2-SIM'], level: 975 } } }))
    scan(10)
    for (const a of M().alarms.filter(x => x.moduleTag === 'LIC-20X' && !x.acknowledged)) M().ackAlarm(a.id)
    M9.useCourse7009M9.setState(st => ({ levSimRuntime: { ...st.levSimRuntime, 'LEV2-SIM': { ...st.levSimRuntime['LEV2-SIM'], level: 500 } } }))
    scan(10)
    assert.equal(verdicts()['7009-9f-4'], 'verified')

    // ---- Workshop 7: Continuous Historian ----
    assert.equal(M9.saveHistoryCollectionEntry7009('LIC-20X', { path: 'PID1/OUT.CV', enabled: true, periodSec: 2, representation: 'Automatic' }), null)
    assert.equal(C.saveModule('LIC-20X'), null)
    assert.equal(C.downloadModule('LIC-20X'), null)
    assert.equal(verdicts()['7009-9g-1'], 'verified')

    assert.equal(M9.setContinuousHistorianEnabled7009(true), null)
    assert.equal(M9.assignAreaToContinuousHistorian7009('PLANT_AREA_B'), null)
    assert.equal(M9.downloadContinuousHistorian7009(), null)
    assert.equal(verdicts()['7009-9g-2'], 'verified')

    M().setSetpoint('LIC-20X', 520)
    scan(25, 0.2)
    M().logEvent('DIAGNOSTIC', 'Process History View', 'Process History View launched')
    assert.equal(verdicts()['7009-9g-3'], 'verified')

    const chartRes = M9.savePhvChart7009({
      title: 'Tank 201 Cascade',
      subtitle: 'LIC-20X & FIC-20X',
      pens: [
        { path: 'LIC-20X/PID1/PV.CV', color: '#38bdf8', showStats: true, showMin: true, showMax: true, showAvg: true },
        { path: 'LIC-20X/PID1/SP.CV', color: '#facc15', showStats: false, showMin: false, showMax: false, showAvg: false },
        { path: 'LIC-20X/PID1/OUT.CV', color: '#4ade80', showStats: false, showMin: false, showMax: false, showAvg: false },
        { path: 'FIC-20X/PID1/PV.CV', color: '#f472b6', showStats: false, showMin: false, showMax: false, showAvg: false },
        { path: 'FIC-20X/PID1/SP.CV', color: '#fb923c', showStats: false, showMin: false, showMax: false, showAvg: false },
        { path: 'FIC-20X/PID1/OUT.CV', color: '#c084fc', showStats: false, showMin: false, showMax: false, showAvg: false }
      ]
    })
    assert.ok(!('error' in chartRes))
    assert.equal(verdicts()['7009-9g-4'], 'verified')

    // ---- Optional Workshop 1: Add Embedded Trend ----
    assert.equal(M9.addEmbeddedTrend7009('TANK201', 640, 60, ['LIC-20X/PID1/PV.CV', 'LIC-20X/PID1/SP.CV', 'LIC-20X/PID1/OUT.CV'], 'Tank-201'), null)
    assert.equal(O.savePicture('TANK201'), null)
    assert.equal(verdicts()['7009-9h-1'], 'verified')

    // ---- Optional Workshop 2: Change Color Theme ----
    assert.equal(M9.duplicateColorTables7009('DarkBlue', ['BorderEdgeColor_DarkBlue', 'Theme_Colors_DarkBlue', 'Named_Colors_DarkBlue']), null)
    assert.equal(M9.renameUserColorTable7009('BorderEdgeColor_DarkBlue', 'BorderEdgeColor'), null)
    assert.equal(M9.renameUserColorTable7009('Theme_Colors_DarkBlue', 'Theme_Colors'), null)
    assert.equal(M9.renameUserColorTable7009('Named_Colors_DarkBlue', 'Named_Colors'), null)
    assert.equal(O.setBackgroundColor('TANK201', '#27384c'), null)
    assert.equal(O.savePicture('TANK201'), null)
    assert.equal(verdicts()['7009-9i-1'], 'verified')

    // ---- Optional Workshop 3: Modify FIC-20X Scaling ----
    assert.equal(A.setScale('FIC-20X', { low: 0, high: 150, unit: 'GPM' }), null)
    assert.equal(C.saveModule('FIC-20X'), null)
    assert.equal(C.downloadModule('FIC-20X'), null)
    assert.equal(M9.setCascadeMasterOutScale7009('LIC-20X', { low: 0, high: 150, unit: 'GPM' }), null)
    assert.equal(C.saveModule('LIC-20X'), null)
    assert.equal(C.downloadModule('LIC-20X'), null)
    assert.equal(verdicts()['7009-9j-1'], 'verified')
    // Ensure core scaling checks stay verified!
    assert.equal(verdicts()['7009-9b-2'], 'verified')
    assert.equal(verdicts()['7009-9e-2'], 'verified')

    // ---- Optional Workshop 4: Modify Navigation ----
    assert.equal(O.setPictureNavigation('TANK101', 'Ovw_ref.grf', 'Tank201.grf'), null)
    assert.equal(O.savePicture('TANK101'), null)
    usePictures.getState().addElement('OVW_REF', { type: 'button', x: 760, y: 120, content: 'Tank 201', target: 'Tank201.grf' })
    assert.equal(O.savePicture('OVW_REF'), null)
    assert.equal(verdicts()['7009-9k-1'], 'verified')

    // ---- Optional Workshop 5: Reset Integrator ----
    assert.equal(O.addDatalink('TANK201', { source: 'DVSYS.LEV2-SIM/INTEGRATOR/OP_CMD_INT.F_CV', inPlace: false, refreshSeconds: 1, x: 220, y: 560 }), null)
    const resetElId = X.lastElement('TANK201')
    assert.equal(X.setDataEntry('TANK201', resetElId, { kind: 'numeric', fetchLimits: true, low: 0, high: 1 }), null)
    assert.equal(O.savePicture('TANK201'), null)
    assert.equal(usePictures.getState().writeNumericValue('TANK201', resetElId, 1), true)
    scan(2)
    assert.equal(verdicts()['7009-9l-1'], 'verified')

    const finalVerdicts = verdicts()
    const pending = Object.entries(finalVerdicts).filter(([, st]) => st !== 'verified')
    assert.deepEqual(pending, [])
    assert.deepEqual(alerts, [])
  })
})

test('Course 7009 Module 9: MTR-203 Unassigned I/O works with Electronic Marshalling CHARMs (CHM1-11 & CHM1-12) and rejects invalid mappings cleanly', () => {
  withCourse7009((alerts) => {
    setupBasePlant({ useCharms: true })

    const mtrRes = A.createFromTemplate('MTR-11', 'PLANT_AREA_B')
    assert.equal(C.renameModule(mtrRes.tag, 'MTR-203'), null)
    C.studioOpened('MTR-203')
    assert.equal(M9.setTopDownDeviceIo7009('MTR-203', 'IO_IN_1', 'XI-3'), null)
    assert.equal(M9.setTopDownDeviceIo7009('MTR-203', 'IO_OUT_1', 'ZX-3'), null)
    assert.equal(C.setPrimaryDisplay('MTR-203', 'Tank201'), null)
    assert.equal(C.assignToNode('MTR-203', 'CTLR'), null)
    assert.equal(C.saveModule('MTR-203'), null)

    // Wrong CHARM type rejected without window.alert
    const badErr = M9.assignUnassignedDstToChannel7009('XI-3', { kind: 'charm', ciocTag: 'CIOC', slot: 12 })
    assert.ok(badErr && /DI reference/i.test(badErr))

    assert.equal(M9.assignUnassignedDstToChannel7009('XI-3', { kind: 'charm', ciocTag: 'CIOC', slot: 11 }), null)
    assert.equal(M9.assignUnassignedDstToChannel7009('ZX-3', { kind: 'charm', ciocTag: 'CIOC', slot: 12 }), null)
    assert.equal(configureCharmSlot('CIOC', 11, { functionality: 'Discrete Input', dst: 'XI-3', enabled: true }), null)
    assert.equal(configureCharmSlot('CIOC', 12, { functionality: 'Discrete Output', dst: 'ZX-3', enabled: true }), null)
    assert.equal(downloadControlNetwork(true).ok, true)
    assert.equal(C.downloadModule('MTR-203'), null)

    C.studioOnline('MTR-203')
    M().startMotor('MTR-203')
    scan(15)
    assert.equal(M().modules['MTR-203'].running, true)

    const v = verdicts()
    for (const id of ['7009-9a-1', '7009-9a-2', '7009-9a-3', '7009-9a-4', '7009-9a-5']) {
      assert.equal(v[id], 'verified', `Expected ${id} verified on CHARMs`)
    }
    assert.deepEqual(alerts, [])
  })
})
