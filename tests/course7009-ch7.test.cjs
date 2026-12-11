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
const { COURSE_7009_CHAPTER7 } = require('../src/renderer/src/engine/course7009Ch7Workshops.ts')
const { checkCourse7009Ch7 } = require('../src/renderer/src/engine/course7009Ch7Checks.ts')
const { COURSE_7009_TRAD_PLAN } = require('../src/renderer/src/engine/course7009Ch2Checks.ts')
const {
  COURSE_7009_START_CONTROLLER, START_CIOC, commissionCioc, autoSenseCioc, assignCiocToController, configureCharmSlot,
  downloadControlNetwork, assignWorkstationArea, autoSense7009Controller
} = require('../src/renderer/src/engine/course7009M2.ts')
const { pidTuneSample, analyzePidTuneTest, suggestPidTuning } = require('../src/renderer/src/engine/pidTuneTest.ts')
const M7 = require('../src/renderer/src/engine/course7009M7.ts')
const C = require('../src/renderer/src/engine/dv09Cm.ts')
const A = require('../src/renderer/src/engine/dv09Loops.ts')
const O = require('../src/renderer/src/engine/dv09Operate.ts')
const X = require('../src/renderer/src/engine/dv09OperateEx.ts')

const M = () => useStore.getState()
const scan = (n = 20) => { useStore.setState({ running: true }); for (let i = 0; i < n; i++) M().tick(0.1) }

function withCourse7009(fn) {
  const prevProject = getActiveProject()
  const stores = [useStore, useLibrary, useSecurity, usePictures, useOperate, useDv09Cm, useFlowColors, useUi]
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
  const checks = checkCourse7009Ch7({
    main: useStore.getState(),
    security: useSecurity.getState(),
    system: {},
    library: useLibrary.getState(),
    pictures: usePictures.getState().pictures,
    subscribedAreas: useUi.getState().subscribedAreas
  })
  return Object.fromEntries(checks.map(c => [c.id, c.verdict]))
}

function setupPrereqsTraditional() {
  const S = useStore.getState
  S().createArea('PLANT_AREA_A')
  S().createArea('PLANT_AREA_B')
  assignWorkstationArea('PLANT_AREA_A')
  S().commissionControllerWithProperties(COURSE_7009_START_CONTROLLER, {
    name: 'CTLR', description: 'Course 7009 controller', area: 'AREA_A',
    hardwareAlarms: true, networkRedundant: true, timeSyncIntegrity: false, redundant: false
  })
  autoSense7009Controller('CTLR')
  for (const plan of COURSE_7009_TRAD_PLAN) {
    plan.dsts.forEach((dst, idx) => S().configureTraditionalChannel(`CTLR/C0${plan.slot}`, idx + 1, { dst, enabled: true, description: dst }))
  }
  downloadControlNetwork(true)

  // XV-101 (Module 3)
  const xv = C.createFromTemplate('DISCRETE', 'PLANT_AREA_A')
  C.renameModule(xv.tag, 'XV-101')
  C.setIoDst('XV-101', 'LSO-1', 'DI')
  C.addBlock('XV-101', 'DO')
  C.setIoDst('XV-101', 'XV-1', 'DO')
  C.setModeTarget('XV-101', 'AUTO')
  C.assignToNode('XV-101', 'CTLR')
  C.saveModule('XV-101')
  C.downloadModule('XV-101')

  // LEVEL-101 & LI-101 (Module 4)
  C.createBlankModule('LEVEL-101', 'PLANT_AREA_A')
  A.addLoopBlock('LEVEL-101', 'AO')
  A.setLoopIo('LEVEL-101', 'IO_OUT', 'LY-1')
  A.setScale('LEVEL-101', { low: 0, high: 1000, unit: 'gal' })
  A.addInputParameter('LEVEL-101', 'CAS_SP', 'Floating Point')
  A.connectWire('LEVEL-101', 'CAS_SP', 'AO1.CAS_IN')
  C.assignToNode('LEVEL-101', 'CTLR')
  C.saveModule('LEVEL-101')
  C.downloadModule('LEVEL-101')

  const li = A.createFromTemplate('ANALOG', 'PLANT_AREA_A')
  C.renameModule(li.tag, 'LI-101')
  A.setLoopIo('LI-101', 'IO_IN', 'LT-1')
  A.setScale('LI-101', { low: 0, high: 1000, unit: 'gal' })
  C.assignToNode('LI-101', 'CTLR')
  C.saveModule('LI-101')
  C.downloadModule('LI-101')

  // MTR-102 (Module 6)
  const mtr = A.createFromTemplate('MTR-11_ILOCK', 'PLANT_AREA_A')
  C.renameModule(mtr.tag, 'MTR-102')
  A.setLoopIo('MTR-102', 'IO_IN_1', 'XI-2')
  A.setLoopIo('MTR-102', 'IO_OUT_1', 'ZX-2')
  A.setDeviceOption('MTR-102', 'Reset required', true)
  A.setCondition('MTR-102', 'CND1', { description: 'XV-101 is closed', expr: "'//XV-101/DI1/PV_D.CV'=0" })
  A.setCondition('MTR-102', 'CND2', { description: 'Tank101 level is <50', delaySec: 4, expr: "'//LI-101/AI1/PV.CV'<50" })
  C.assignToNode('MTR-102', 'CTLR')
  C.saveModule('MTR-102')
  C.downloadModule('MTR-102')

  // Tank101.grf
  O.ensureCourse7009Pictures()
  O.createMainPicture('Tank101', 'Main1920')
  O.addDynamo('TANK101', 'VALVE12', 520, 445, 'XV-101')
  X.addAnimDynamo('TANK101', 'PUMPS_ANIM', 380, 440)
  const pump = usePictures.getState().pictures.TANK101.elements.find(e => e.dynamoSet === 'PUMPS_ANIM')
  X.setFaceplateExpert('TANK101', pump.id, 'DVSYS.MTR-102')
  O.savePicture('TANK101')
}

test('Module 7 structure: reading + Creating FIC-102 + 3 Optional Workshops, registered as chapter 7, unique step IDs', () => {
  const ch7 = COURSE_7009_CHAPTERS.find(c => c.number === 7)
  assert.ok(ch7, 'Chapter 7 should be registered in COURSE_7009_CHAPTERS')
  assert.equal(ch7.prefix, '7009-ch7-')
  assert.equal(COURSE_7009_CHAPTER7.workshops.length, 5)

  const allIds = [
    ...COURSE.flatMap(m => m.workshops.flatMap(w => w.steps.map(s => s.id))),
    ...DV09_COURSE.flatMap(m => m.workshops.flatMap(w => w.steps.map(s => s.id))),
    ...COURSE_7009.flatMap(m => m.workshops.flatMap(w => w.steps.map(s => s.id)))
  ]
  assert.equal(new Set(allIds).size, allIds.length, 'Every workshop step ID across 7016, DV-09 and 7009 must be unique')
})

test('Module 7 Workshop – Creating FIC-102 (Steps 1–27 + Note): I/O License Demand, PID_LOOP, Valve14, Faceplate Expert, Lines & Run', () => withCourse7009(alerts => {
  setupPrereqsTraditional()

  // Steps 1-3: View Setup > Licenses > I/O License Demand prior to configuring FIC-102 (Slide 263: DI=2, DO=2, AI=1, AO=1)
  const before = M7.viewIoLicenseDemand7009()
  assert.deepEqual(before.configured, { DI: 2, DO: 2, AI: 1, AO: 1 })
  assert.equal(verdicts()['7009-7a-3'], 'verified')

  // Steps 4-11: Create FIC-102 from PID_LOOP, configure FT-2/FY-2, 0.5, 3, 0-100 GPM, Increase to Open, Reverse Acting, HI=90, LO=10, CTLR, Tank101, Save & Download
  const made = A.createFromTemplate('PID_LOOP', 'PLANT_AREA_A')
  assert.ok('tag' in made)
  assert.equal(C.renameModule(made.tag, 'FIC-102'), null)
  C.studioOpened('FIC-102')
  assert.equal(A.setLoopIo('FIC-102', 'IO_IN', 'FT-2'), null)
  assert.equal(A.setLoopIo('FIC-102', 'IO_OUT', 'FY-2'), null)
  assert.equal(A.setTuningParameter('FIC-102', 'GAIN', 0.5), null)
  assert.equal(A.setTuningParameter('FIC-102', 'RESET', 3), null)
  assert.equal(A.setScale('FIC-102', { low: 0, high: 100, unit: 'GPM' }), null)
  assert.equal(A.setPidOptions('FIC-102', { ioOpts: 'Increase to Open', controlOpts: 'Reverse Acting' }), null)
  assert.equal(A.setBlockAlarm('FIC-102', 'HI', { enabled: true, limit: 90 }), null)
  assert.equal(A.setBlockAlarm('FIC-102', 'LO', { enabled: true, limit: 10 }), null)
  assert.equal(C.assignToNode('FIC-102', 'CTLR'), null)
  A.propertiesOpened('FIC-102')
  assert.equal(C.setPrimaryDisplay('FIC-102', 'Tank101'), null)
  assert.equal(C.saveModule('FIC-102'), null)
  assert.equal(C.downloadModule('FIC-102'), null)
  assert.equal(verdicts()['7009-7a-11'], 'verified')

  // Steps 12-14: View I/O License Demand after FIC-102 (DI=2, DO=2, AI=2, AO=2)
  const after = M7.viewIoLicenseDemand7009()
  assert.deepEqual(after.configured, { DI: 2, DO: 2, AI: 2, AO: 2 })
  assert.equal(verdicts()['7009-7a-14'], 'verified')

  // Steps 15-24: DeltaV Operate (Configure)
  M().logEvent('DIAGNOSTIC', 'TANK101', 'Picture opened in Configure (File > Open)')
  assert.equal(O.addDatalink('TANK101', { source: 'DVSYS.FIC-102/ALARMS[1].A_LAALM', inPlace: false, refreshSeconds: 1, x: 640, y: 310 }), null)
  const almEl = usePictures.getState().pictures.TANK101.elements.find(e => e.tag === 'FIC-102' && e.path === 'ALARMS[1].A_LAALM')
  X.expertOpened('TANK101', 'Visibility Expert')
  assert.equal(X.setVisibility('TANK101', almEl.id, 'FIC-102/ALARMS[1].F_LAALM', true), null)

  assert.equal(O.addDynamo('TANK101', 'VALVE14', 650, 445), null)
  const v14 = usePictures.getState().pictures.TANK101.elements.find(e => e.dynamoSet === 'VALVE14')
  assert.equal(v14.tag, 'FIC-102', 'Valve14 should prefer the PID module FIC-102 over AO LEVEL-101')
  assert.equal(M7.setValve14ColorAnimation7009('TANK101', v14.id, {
    dataSource: 'DVSYS.FIC-102/PID1/OUT.F_CV >= 1',
    color0Hex: '#e2e5ea', color0Label: 'Shades of Silver Theme – Blank1',
    color1Hex: '#4caf50', color1Label: 'Shades of Silver Theme – UDF112'
  }), null)
  X.expertOpened('TANK101', 'Faceplate Expert')
  assert.equal(X.setFaceplateExpert('TANK101', v14.id, 'DVSYS.FIC-102'), null)
  assert.equal(M7.addLine7009('TANK101', 310, 470, 380, 470), null)
  assert.equal(M7.addLine7009('TANK101', 450, 470, 650, 470), null)
  assert.equal(O.savePicture('TANK101'), null)
  assert.equal(verdicts()['7009-7a-24'], 'verified')

  // Steps 25-27 + Note: DeltaV Operate (Run)
  O.logOperate('Operate switched to Run')
  assert.equal(M().setMode('FIC-102', 'AUTO'), true)
  assert.equal(M().setSetpoint('FIC-102', 50), true)
  scan(450)
  assert.ok(Math.abs(M().modules['FIC-102'].pv - 50) < 1.0, `Expected PV ~ 50 GPM, got ${M().modules['FIC-102'].pv}`)
  assert.equal(useUi.getState().openModuleDisplay('FIC-102', 'detail'), true)
  assert.equal(M().setTuning('FIC-102', { gain: 0.7, reset: 2.5 }), true)
  useUi.getState().focusTrend('FIC-102')

  const v = verdicts()
  for (const [k, status] of Object.entries(v)) {
    if (k.startsWith('7009-7a-')) assert.equal(status, 'verified', `Expected ${k} to be verified`)
  }
  assert.deepEqual(alerts, [])
}))

test('Module 7 Optional Workshops 1, 2 & 3: 2.6s FILTER + DeltaV Tune + Upload, flow_color Global Table, and ISAN Mode not Normal', () => withCourse7009(alerts => {
  setupPrereqsTraditional()
  M7.viewIoLicenseDemand7009()
  const made = A.createFromTemplate('PID_LOOP', 'PLANT_AREA_A')
  C.renameModule(made.tag, 'FIC-102')
  C.studioOpened('FIC-102')
  A.setLoopIo('FIC-102', 'IO_IN', 'FT-2')
  A.setLoopIo('FIC-102', 'IO_OUT', 'FY-2')
  A.setTuningParameter('FIC-102', 'GAIN', 0.5)
  A.setTuningParameter('FIC-102', 'RESET', 3)
  A.setScale('FIC-102', { low: 0, high: 100, unit: 'GPM' })
  A.setPidOptions('FIC-102', { ioOpts: 'Increase to Open', controlOpts: 'Reverse Acting' })
  A.setBlockAlarm('FIC-102', 'HI', { enabled: true, limit: 90 })
  A.setBlockAlarm('FIC-102', 'LO', { enabled: true, limit: 10 })
  C.assignToNode('FIC-102', 'CTLR')
  A.propertiesOpened('FIC-102')
  C.setPrimaryDisplay('FIC-102', 'Tank101')
  C.saveModule('FIC-102')
  C.downloadModule('FIC-102')
  M7.viewIoLicenseDemand7009()
  O.addDynamo('TANK101', 'VALVE14', 650, 445)
  const v14 = usePictures.getState().pictures.TANK101.elements.find(e => e.dynamoSet === 'VALVE14')
  X.setFaceplateExpert('TANK101', v14.id, 'DVSYS.FIC-102')
  M7.addLine7009('TANK101', 310, 470, 380, 470)
  M7.addLine7009('TANK101', 450, 470, 650, 470)
  O.savePicture('TANK101')

  // Optional Workshop 1: 2.6 s input FILTER + DeltaV Tune + Upload
  assert.ok(M7.setChannelInputFilter7009('FT-2', -1) !== null, 'Negative filter rejected cleanly')
  assert.equal(M7.setChannelInputFilter7009('FT-2', 2.6), null)
  assert.equal(M7.downloadChannelCard7009('CTLR/C01'), null)
  assert.equal(verdicts()['7009-7b-1'], 'verified')

  M().setMode('FIC-102', 'MAN')
  M().setOutput('FIC-102', 20)
  scan(40)
  const samples = [pidTuneSample(M().modules['FIC-102'], M().time)]
  M().logEvent('OPERATOR', 'FIC-102', 'Simulator Tune Test started; no automatic mode/output changes')
  M().setOutput('FIC-102', 65)
  for (let i = 0; i < 110; i++) {
    M().tick(0.1)
    samples.push(pidTuneSample(M().modules['FIC-102'], M().time))
  }
  const analysis = analyzePidTuneTest(samples)
  assert.ok(!('error' in analysis))
  M().logEvent('OPERATOR', 'FIC-102', `Simulator Tune Test reviewed: ${JSON.stringify(analysis)}`)
  const sug = suggestPidTuning(samples, M().modules['FIC-102'])
  assert.ok(!('error' in sug))
  assert.equal(M().setTuning('FIC-102', { gain: sug.gain, reset: sug.reset, rate: sug.rate }), true)
  assert.equal(verdicts()['7009-7b-2'], 'verified')

  const rows = M7.uploadRows7009('FIC-102')
  assert.ok(rows.some(r => r.key === 'GAIN'))
  const upRes = M7.uploadParameters7009('FIC-102', ['GAIN', 'RESET', 'RATE'])
  assert.equal(upRes.ok, true)
  assert.equal(verdicts()['7009-7b-3'], 'verified')

  // Optional Workshop 2: Global Threshold Table flow_color
  assert.ok(M7.saveGlobalFlowTable7009('BAD NAME', '#4caf50', '#e2e5ea') !== null, 'Invalid table name rejected cleanly without alert')
  assert.equal(M7.saveGlobalFlowTable7009('flow_color', '#4caf50', '#e2e5ea'), null)
  assert.equal(verdicts()['7009-7c-1'], 'verified')

  const els = usePictures.getState().pictures.TANK101.elements
  const lineEl = els.find(e => e.type === 'pipe')
  const pumpEl = els.find(e => e.dynamoSet === 'PUMPS_ANIM')
  assert.equal(M7.applyFlowTableToObject7009('TANK101', lineEl.id, 'flow_color'), null)
  assert.equal(M7.applyFlowTableToObject7009('TANK101', pumpEl.id, 'flow_color'), null)
  assert.equal(M7.applyFlowTableToObject7009('TANK101', v14.id, 'flow_color'), null)
  O.savePicture('TANK101')
  assert.equal(verdicts()['7009-7c-2'], 'verified')

  assert.equal(M7.saveGlobalFlowTable7009('flow_color', '#00aaaa', '#e2e5ea'), null)
  assert.equal(verdicts()['7009-7c-3'], 'verified')

  // Optional Workshop 3: Mode not Normal (ISAN)
  assert.equal(O.addDatalink('TANK101', { source: 'DVSYS.FIC-102/PID1/MODE.A_ACTUAL', inPlace: false, refreshSeconds: 1, x: 650, y: 410 }), null)
  const modeEl = usePictures.getState().pictures.TANK101.elements.find(e => e.tag === 'FIC-102' && /MODE\.A_ACTUAL/i.test(e.path ?? ''))
  assert.ok(M7.setModeNotNormalAnimation7009('TANK101', modeEl.id, 'FIC-102/PID1/OUT > 0') !== null, 'Non-ISAN expression rejected cleanly')
  assert.equal(M7.setModeNotNormalAnimation7009('TANK101', modeEl.id, 'DVSYS.FIC-102/PID1/MODE.F_ISAN = 0'), null)
  O.savePicture('TANK101')
  assert.equal(verdicts()['7009-7d-1'], 'verified')
  assert.equal(verdicts()['7009-7d-2'], 'verified')

  assert.deepEqual(alerts, [])
}))

test('Module 7 CHARM path: FIC-102 works with Electronic Marshalling CHARM DSTs FT-2C / FY-2C and 2.6 s CHARM filter', () => withCourse7009(alerts => {
  const S = useStore.getState
  S().createArea('PLANT_AREA_A')
  S().commissionControllerWithProperties(COURSE_7009_START_CONTROLLER, {
    name: 'CTLR', description: 'Course 7009 controller', area: 'AREA_A',
    hardwareAlarms: true, networkRedundant: true, timeSyncIntegrity: false, redundant: false
  })
  assert.equal(commissionCioc(START_CIOC, 'CIOC-1', 'Course 7009 CIOC'), null)
  assert.equal(autoSenseCioc('CIOC-1'), null)
  assert.equal(configureCharmSlot('CIOC-1', 3, { functionality: 'Analog Input 4-20mA', dst: 'FT-2C', enabled: true, description: 'FT-2C' }), null)
  assert.equal(configureCharmSlot('CIOC-1', 4, { functionality: 'Analog Output 4-20mA', dst: 'FY-2C', enabled: true, description: 'FY-2C' }), null)
  assert.equal(assignCiocToController('CIOC-1', 'CTLR'), null)
  assert.equal(downloadControlNetwork(true).ok, true)

  const before = M7.viewIoLicenseDemand7009()
  assert.deepEqual(before.configured, { DI: 0, DO: 0, AI: 0, AO: 0 })

  const made = A.createFromTemplate('PID_LOOP', 'PLANT_AREA_A')
  C.renameModule(made.tag, 'FIC-102')
  C.studioOpened('FIC-102')
  assert.equal(A.setLoopIo('FIC-102', 'IO_IN', 'FT-2C'), null)
  assert.equal(A.setLoopIo('FIC-102', 'IO_OUT', 'FY-2C'), null)
  A.setTuningParameter('FIC-102', 'GAIN', 0.5)
  A.setTuningParameter('FIC-102', 'RESET', 3)
  A.setScale('FIC-102', { low: 0, high: 100, unit: 'GPM' })
  A.setPidOptions('FIC-102', { ioOpts: 'Increase to Open', controlOpts: 'Reverse Acting' })
  A.setBlockAlarm('FIC-102', 'HI', { enabled: true, limit: 90 })
  A.setBlockAlarm('FIC-102', 'LO', { enabled: true, limit: 10 })
  C.assignToNode('FIC-102', 'CTLR')
  A.propertiesOpened('FIC-102')
  C.setPrimaryDisplay('FIC-102', 'Tank101')
  C.saveModule('FIC-102')
  assert.equal(C.downloadModule('FIC-102'), null)

  const after = M7.viewIoLicenseDemand7009()
  assert.deepEqual(after.configured, { DI: 0, DO: 0, AI: 1, AO: 1 })
  assert.equal(verdicts()['7009-7a-11'], 'verified')
  assert.equal(verdicts()['7009-7a-14'], 'verified')

  assert.equal(M7.setChannelInputFilter7009('FT-2C', 2.6), null)
  const fInfo = M7.channelInputFilterOf7009(S().hardware, 'FT-2C')
  assert.equal(M7.downloadChannelCard7009(fInfo.cardId), null)
  assert.equal(verdicts()['7009-7b-1'], 'verified')

  M().setMode('FIC-102', 'AUTO')
  M().setSetpoint('FIC-102', 40)
  scan(350)
  assert.ok(Math.abs(M().modules['FIC-102'].pv - 40) < 1.5, `Expected CHARM PV ~ 40 GPM, got ${M().modules['FIC-102'].pv}`)
  assert.deepEqual(alerts, [])
}))
