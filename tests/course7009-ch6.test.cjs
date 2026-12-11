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
const { useUi } = require('../src/renderer/src/ui/uiStore.ts')
const { openCourse } = require('../src/renderer/src/ui/courseSwitch.ts')
const { getActiveProject, setActiveProject } = require('../src/renderer/src/engine/courseSave.ts')
const { COURSE } = require('../src/renderer/src/engine/workshops.ts')
const { DV09_COURSE } = require('../src/renderer/src/engine/dv09Course.ts')
const { COURSE_7009 } = require('../src/renderer/src/engine/course7009.ts')
const { COURSE_7009_CHAPTERS } = require('../src/renderer/src/engine/course7009Registry.ts')
const { COURSE_7009_CHAPTER6 } = require('../src/renderer/src/engine/course7009Ch6Workshops.ts')
const { checkCourse7009Ch6 } = require('../src/renderer/src/engine/course7009Ch6Checks.ts')
const { COURSE_7009_TRAD_PLAN } = require('../src/renderer/src/engine/course7009Ch2Checks.ts')
const { COURSE_7009_START_CONTROLLER, START_CIOC, commissionCioc, autoSenseCioc, assignCiocToController, configureCharmSlot, downloadControlNetwork } = require('../src/renderer/src/engine/course7009M2.ts')
const M6 = require('../src/renderer/src/engine/course7009M6.ts')
const C = require('../src/renderer/src/engine/dv09Cm.ts')
const A = require('../src/renderer/src/engine/dv09Loops.ts')
const O = require('../src/renderer/src/engine/dv09Operate.ts')
const X = require('../src/renderer/src/engine/dv09OperateEx.ts')

const M = () => useStore.getState()
const scan = (n = 15) => { useStore.setState({ running: true }); for (let i = 0; i < n; i++) M().tick(0.1) }

function withCourse7009(fn) {
  const prevProject = getActiveProject()
  const stores = [useStore, useLibrary, useSecurity, usePictures, useOperate, useDv09Cm, useUi]
  const before = stores.map(s => s.getState())
  const mem = new Map()
  const win = global.window, storage = global.localStorage
  const alerts = []
  global.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) }
  global.window = { localStorage: global.localStorage, alert: m => alerts.push(String(m)), confirm: () => true }
  try {
    setActiveProject('7016')
    useSecurity.setState({ currentUser: 'admin', locked: false, lockAssignments: {}, workstation: null })
    assert.equal(openCourse('7009'), true)
    fn(alerts)
  } finally {
    setActiveProject(prevProject)
    stores.forEach((s, i) => s.setState(before[i], true))
    if (win === undefined) delete global.window; else global.window = win
    if (storage === undefined) delete global.localStorage; else global.localStorage = storage
  }
}

const verdicts = () => Object.fromEntries(checkCourse7009Ch6({
  main: M(),
  security: useSecurity.getState(),
  system: {},
  library: useLibrary.getState(),
  pictures: usePictures.getState().pictures,
  subscribedAreas: useUi.getState().subscribedAreas
}).map(c => [c.id, c.verdict]))

/** Set up Modules 2–4 prerequisites: PLANT_AREA_A, CTLR, Traditional I/O, XV-101, LEVEL-101, LI-101, and Tank101. */
function setupPrerequisites() {
  M().createArea('PLANT_AREA_A')
  M().commissionControllerWithProperties(COURSE_7009_START_CONTROLLER, {
    name: 'CTLR', description: 'Course 7009 controller', area: null, hardwareAlarms: false, networkRedundant: true, timeSyncIntegrity: false, redundant: false
  })
  M().autoSenseController('CTLR')
  for (const plan of COURSE_7009_TRAD_PLAN) {
    plan.dsts.forEach((dst, idx) => M().configureTraditionalChannel(`CTLR/C0${plan.slot}`, idx + 1, { dst, enabled: true, description: dst }))
  }
  assert.equal(downloadControlNetwork(true).ok, true)

  // XV-101 (DISCRETE template: DI1 + DO1)
  const xv = A.createFromTemplate('DISCRETE', 'PLANT_AREA_A')
  assert.equal(C.renameModule(xv.tag, 'XV-101'), null)
  assert.equal(C.setIoDst('XV-101', 'LSO-1', 'DI'), null)
  assert.equal(C.addBlock('XV-101', 'DO'), null)
  assert.equal(C.setIoDst('XV-101', 'XV-1', 'DO'), null)
  assert.equal(C.setModeTarget('XV-101', 'AUTO'), null)
  assert.equal(C.assignToNode('XV-101', 'CTLR'), null)
  assert.equal(C.saveModule('XV-101'), null)
  assert.equal(C.downloadModule('XV-101'), null)

  // LEVEL-101 (AO1 + CAS_SP)
  assert.equal(C.createBlankModule('LEVEL-101', 'PLANT_AREA_A'), null)
  assert.equal(A.addLoopBlock('LEVEL-101', 'AO'), null)
  assert.equal(A.setLoopIo('LEVEL-101', 'IO_OUT', 'LY-1'), null)
  assert.equal(A.setScale('LEVEL-101', { low: 0, high: 1000, unit: 'gal' }), null)
  assert.equal(A.setSpLimits('LEVEL-101', { high: 1000, low: 0 }), null)
  assert.equal(A.addInputParameter('LEVEL-101', 'CAS_SP', 'Floating Point'), null)
  assert.equal(A.connectWire('LEVEL-101', 'CAS_SP', 'AO1.CAS_IN'), null)
  assert.equal(C.assignToNode('LEVEL-101', 'CTLR'), null)
  assert.equal(C.saveModule('LEVEL-101'), null)
  assert.equal(C.downloadModule('LEVEL-101'), null)

  // LI-101 (ANALOG template)
  const li = A.createFromTemplate('ANALOG', 'PLANT_AREA_A')
  assert.equal(C.renameModule(li.tag, 'LI-101'), null)
  assert.equal(A.setLoopIo('LI-101', 'IO_IN', 'LT-1'), null)
  assert.equal(A.setScale('LI-101', { low: 0, high: 1000, unit: 'gal' }), null)
  assert.equal(C.assignToNode('LI-101', 'CTLR'), null)
  assert.equal(C.saveModule('LI-101'), null)
  assert.equal(C.downloadModule('LI-101'), null)

  // Tank101 display
  O.ensureCourse7009Pictures()
  assert.equal(O.createMainPicture('Tank101'), null)
  assert.equal(O.savePicture('TANK101'), null)
  useStore.setState({ running: true })
  scan(10)
}

test('Module 6 structure: reading + Creating MTR-102 + Optional XV-OPTION, registered as chapter 6, unique step IDs', () => {
  assert.deepEqual(COURSE_7009_CHAPTER6.workshops.map(w => w.id), [
    '7009-ch6-reading',
    '7009-ch6-mtr102',
    '7009-ch6-opt-xvoption'
  ])
  assert.ok(COURSE_7009_CHAPTERS.some(c => c.number === 6 && c.prefix === '7009-ch6-'))
  const ids = [...COURSE, ...DV09_COURSE, ...COURSE_7009].flatMap(m => m.workshops.flatMap(w => w.steps.map(s => s.id)))
  assert.equal(new Set(ids).size, ids.length, 'step IDs must be unique across all courses')

  withCourse7009(() => {
    const checked = new Set(Object.keys(verdicts()))
    const nonReading = COURSE_7009_CHAPTER6.workshops.slice(1).flatMap(w => w.steps.map(s => s.id))
    assert.deepEqual(nonReading.filter(id => !checked.has(id)), [], 'every workshop step has a live check')
  })
})

test('Module 6 Workshop – Creating MTR-102 (Steps 1–21): full configuration, Operate graphics, Faceplate Expert, and CND1/CND2 interlocks', () => withCourse7009(alerts => {
  setupPrerequisites()
  const coreIds = COURSE_7009_CHAPTER6.workshops[1].steps.map(s => s.id)
  assert.ok(coreIds.every(id => verdicts()[id] === 'pending'))

  // Steps 1–3: Copy MTR-11_ILOCK -> MTR-102 -> Open Control Studio
  const made = A.createFromTemplate('MTR-11_ILOCK', 'PLANT_AREA_A')
  assert.equal(made.tag, 'MTR-11_ILOCK')
  assert.equal(verdicts()['7009-6a-1'], 'verified')
  assert.equal(C.renameModule('MTR-11_ILOCK', 'MTR-102'), null)
  assert.equal(verdicts()['7009-6a-2'], 'verified')
  C.studioOpened('MTR-102')
  assert.equal(verdicts()['7009-6a-3'], 'verified')

  // Step 3a: IO_IN_1 = XI-2, IO_OUT_1 = ZX-2
  assert.equal(A.setLoopIo('MTR-102', 'IO_IN_1', 'XI-2'), null)
  assert.equal(A.setLoopIo('MTR-102', 'IO_OUT_1', 'ZX-2'), null)
  assert.equal(verdicts()['7009-6a-3a'], 'verified')

  // Step 3b: DEVICE_OPTS (check Reset required, keeping Passive on Active Timeout, Permissive, SP Track, Interlock checked)
  assert.equal(verdicts()['7009-6a-3b'], 'pending')
  assert.equal(A.setDeviceOption('MTR-102', 'Reset required', true), null)
  assert.equal(verdicts()['7009-6a-3b'], 'verified')

  // Step 4a & 4b: CND1 and CND2 (including curly quotes normalization check!)
  assert.equal(A.setCondition('MTR-102', 'CND1', { description: 'XV-101 is closed', expr: '‘//XV-101/DI1/PV_D.CV’=0' }), null)
  assert.equal(verdicts()['7009-6a-4a'], 'verified')
  assert.equal(A.setCondition('MTR-102', 'CND2', { description: 'Tank101 level is <50', delaySec: 4, expr: "'//LI-101/AI1/PV.CV'<50" }), null)
  assert.equal(verdicts()['7009-6a-4b'], 'verified')

  // Steps 5–7: Assign To Node, Properties (Tank101 + ILOCK2_DETAIL), Save, Download
  assert.equal(C.assignToNode('MTR-102', 'CTLR'), null)
  assert.equal(verdicts()['7009-6a-5'], 'verified')
  assert.equal(C.setPrimaryDisplay('MTR-102', 'Tank101', 'ILOCK2_DETAIL'), null)
  assert.equal(verdicts()['7009-6a-6'], 'verified')
  assert.equal(verdicts()['7009-6a-7'], 'pending')
  assert.equal(C.saveModule('MTR-102'), null)
  assert.equal(C.downloadModule('MTR-102'), null)
  assert.equal(verdicts()['7009-6a-7'], 'verified')

  // Steps 8–15: DeltaV Operate (Configure) on Tank101
  M().logEvent('DIAGNOSTIC', 'TANK101', 'Picture opened in Configure (File > Open)')
  assert.equal(verdicts()['7009-6a-8'], 'verified')

  assert.equal(O.addDatalink('TANK101', { source: 'DVSYS.MTR-102/ALARMS[1].A_LAALM', inPlace: false, refreshSeconds: 1, x: 240, y: 120 }), null)
  const almEl = usePictures.getState().pictures.TANK101.elements.at(-1)
  X.expertOpened('TANK101', 'Visibility Expert')
  assert.equal(X.setVisibility('TANK101', almEl.id, 'MTR-102/ALARMS[1].F_LAALM', true), null)
  assert.equal(verdicts()['7009-6a-9'], 'verified')

  assert.equal(X.addAnimDynamo('TANK101', 'PUMPS_ANIM', 320, 320), null)
  const pumpEl = usePictures.getState().pictures.TANK101.elements.at(-1)
  assert.equal(verdicts()['7009-6a-10'], 'verified')

  assert.equal(X.setPumpColorBy('TANK101', pumpEl.id, {
    source: 'MTR-102/DC1/PV_D.F_CV',
    threshold: 'Exact Match',
    entries: [
      { value: 0, color: '#e2e5ea', label: 'Shades of Silver Theme – Blank1' },
      { value: 1, color: '#4caf50', label: 'Shades of Silver Theme – UDF112' }
    ]
  }), null)
  assert.equal(verdicts()['7009-6a-11'], 'verified')
  assert.equal(verdicts()['7009-6a-12'], 'verified')

  X.expertOpened('TANK101', 'Faceplate Expert')
  assert.equal(X.setFaceplateExpert('TANK101', pumpEl.id, 'DVSYS.MTR-102'), null)
  assert.equal(verdicts()['7009-6a-13'], 'verified')

  assert.equal(O.savePicture('TANK101'), null)
  assert.equal(verdicts()['7009-6a-15'], 'verified')

  // Steps 16–21: Operating verification in Run
  O.logOperate('Operate switched to Run')
  assert.equal(verdicts()['7009-6a-16'], 'verified')

  assert.equal(C.writeSpD('XV-101', 1), null)
  scan(10)
  assert.equal(verdicts()['7009-6a-17'], 'verified')

  assert.equal(M().setAoParameter('LEVEL-101', 'CAS_SP', 500), true)
  scan(10)
  assert.equal(verdicts()['7009-6a-18'], 'verified')

  // Reset initial lock from before XV-101 opened / Tank101 filled, then manipulate SP_D
  M().resetDevice('MTR-102')
  scan(5)
  assert.equal(M6.commandDc7009('MTR-102', true), null)
  scan(15)
  assert.equal(M().modules['MTR-102'].running, true)
  assert.equal(verdicts()['7009-6a-19'], 'verified')

  // Step 20: Close XV-101 -> CND1 interlock trips immediately and locks MTR-102
  assert.equal(C.writeSpD('XV-101', 0), null)
  scan(10)
  assert.equal(M().modules['MTR-102'].interlock, true)
  assert.equal(M().modules['MTR-102'].running, false)
  assert.equal(M().modules['MTR-102'].locked, true)
  assert.equal(verdicts()['7009-6a-20'], 'verified')

  // Step 21: Reopen XV-101, Reset & Start MTR-102, lower level to 10 gal -> trips after 4 s (CND2)
  assert.equal(C.writeSpD('XV-101', 1), null)
  scan(10)
  M().resetDevice('MTR-102')
  scan(5)
  assert.equal(M6.commandDc7009('MTR-102', true), null)
  scan(15)
  assert.equal(M().modules['MTR-102'].running, true)

  assert.equal(M().setAoParameter('LEVEL-101', 'CAS_SP', 10), true)
  scan(25) // 2.5 seconds -> not tripped yet!
  assert.equal(M().modules['MTR-102'].interlock, false)
  scan(20) // > 4.0 seconds -> CND2 trips!
  assert.equal(M().modules['MTR-102'].interlock, true)
  assert.equal(M().modules['MTR-102'].running, false)
  assert.equal(verdicts()['7009-6a-21'], 'verified')

  assert.ok(coreIds.every(id => verdicts()[id] === 'verified'), JSON.stringify(verdicts()))
  assert.deepEqual(alerts, [], 'zero browser alerts')
}))

test('Module 6: MTR-102 works with Electronic Marshalling CHARM DSTs (XI-2C / ZX-2C on CHM1-09 / CHM1-10)', () => withCourse7009(alerts => {
  setupPrerequisites()
  assert.equal(commissionCioc(START_CIOC, 'CIOC', 'Course 7009 CIOC'), null)
  assert.equal(autoSenseCioc('CIOC'), null)
  assert.equal(assignCiocToController('CIOC', 'CTLR'), null)
  assert.equal(configureCharmSlot('CIOC', 9, { functionality: 'Discrete Input', dst: 'XI-2C', enabled: true, description: 'XI-2C' }), null)
  assert.equal(configureCharmSlot('CIOC', 10, { functionality: 'Discrete Output', dst: 'ZX-2C', enabled: true, description: 'ZX-2C' }), null)
  assert.equal(downloadControlNetwork(true).ok, true)

  const made = A.createFromTemplate('MTR-11_ILOCK', 'PLANT_AREA_A')
  assert.equal(C.renameModule(made.tag, 'MTR-102'), null)
  assert.equal(A.setLoopIo('MTR-102', 'IO_IN_1', 'XI-2C'), null)
  assert.equal(A.setLoopIo('MTR-102', 'IO_OUT_1', 'ZX-2C'), null)
  assert.equal(A.setDeviceOption('MTR-102', 'Reset required', true), null)
  assert.equal(A.setCondition('MTR-102', 'CND1', { description: 'XV-101 is closed', expr: "'//XV-101/DI1/PV_D.CV'=0" }), null)
  assert.equal(A.setCondition('MTR-102', 'CND2', { description: 'Tank101 level is < 50', delaySec: 4, expr: "'//LI-101/AI1/PV.CV'<50" }), null)
  assert.equal(C.assignToNode('MTR-102', 'CTLR'), null)
  assert.equal(C.setPrimaryDisplay('MTR-102', 'Tank101', 'ILOCK2_DETAIL'), null)
  assert.equal(C.saveModule('MTR-102'), null)
  assert.equal(C.downloadModule('MTR-102'), null)
  assert.equal(verdicts()['7009-6a-3a'], 'verified')
  assert.equal(verdicts()['7009-6a-7'], 'verified')

  assert.equal(C.writeSpD('XV-101', 1), null)
  assert.equal(M().setAoParameter('LEVEL-101', 'CAS_SP', 500), true)
  scan(10)
  M().resetDevice('MTR-102')
  scan(5)
  assert.equal(M6.commandDc7009('MTR-102', true), null)
  scan(15)
  assert.equal(M().modules['MTR-102'].running, true, 'ZX-2C drives XI-2C through simulated CHARM wiring')
  assert.deepEqual(alerts, [])
}))

test('Module 6 Optional Workshop – XV-OPTION: VLVNC-11, 4-state Hold/Flush & Holding/Flushing Named Sets, and C03CH04/C04CH04 tieback', () => withCourse7009(alerts => {
  setupPrerequisites()

  // Hint 1: Copy VLVNC-11 to PLANT_AREA_A and rename XV-OPTION
  const made = A.createFromTemplate('VLVNC-11', 'PLANT_AREA_A')
  assert.equal(made.tag, 'VLVNC-11')
  assert.equal(C.renameModule('VLVNC-11', 'XV-OPTION'), null)
  assert.equal(verdicts()['7009-6b-1'], 'verified')

  // Hint 2: Copy/paste existing 4-state Named Sets and rename states 0 and 1
  assert.equal(M6.copyNamedSet7009('vlvnc', 'xv_opt_sp'), null)
  assert.equal(M6.copyNamedSet7009('vlvnc-pv', 'xv_opt_pv'), null)
  const spExpected = M().namedSets.configured.xv_opt_sp
  const pvExpected = M().namedSets.configured.xv_opt_pv
  assert.equal(spExpected.entries.length, 4)
  assert.equal(M().applyNamedSetProperties(spExpected, {
    ...spExpected,
    entries: spExpected.entries.map(e => e.value === 0 ? { ...e, name: 'Hold' } : e.value === 1 ? { ...e, name: 'Flush' } : e)
  }), true)
  assert.equal(M().applyNamedSetProperties(pvExpected, {
    ...pvExpected,
    entries: pvExpected.entries.map(e => e.value === 0 ? { ...e, name: 'Holding' } : e.value === 1 ? { ...e, name: 'Flushing' } : e)
  }), true)
  assert.equal(verdicts()['7009-6b-2'], 'verified')

  // Hint 3: Enable C03/CH04 (DI) & C04/CH04 (DO), download network, bind Named Sets & I/O on XV-OPTION, Save & Download
  assert.equal(M().configureTraditionalChannel('CTLR/C03', 4, { dst: 'LSO-OPT', enabled: true, description: 'XV-OPTION DI' }), true)
  assert.equal(M().configureTraditionalChannel('CTLR/C04', 4, { dst: 'XV-OPT', enabled: true, description: 'XV-OPTION DO' }), true)
  assert.equal(downloadControlNetwork(true).ok, true)

  assert.equal(M6.setDcNamedSet7009('XV-OPTION', 'SP_D', 'xv_opt_sp'), null)
  assert.equal(M6.setDcNamedSet7009('XV-OPTION', 'PV_D', 'xv_opt_pv'), null)
  assert.equal(A.setLoopIo('XV-OPTION', 'IO_IN_1', 'LSO-OPT'), null)
  assert.equal(A.setLoopIo('XV-OPTION', 'IO_OUT_1', 'XV-OPT'), null)
  assert.equal(C.assignToNode('XV-OPTION', 'CTLR'), null)
  assert.equal(C.saveModule('XV-OPTION'), null)
  assert.equal(C.downloadModule('XV-OPTION'), null)
  assert.equal(verdicts()['7009-6b-3'], 'verified')

  // Operate verification: command Flush(1) -> Flushing and Hold(0) -> Holding
  scan(10)
  assert.equal(M6.commandDc7009('XV-OPTION', true), null)
  scan(15)
  assert.equal(M().modules['XV-OPTION'].open, true)
  assert.deepEqual(M6.dcStateLabels7009('XV-OPTION').sp, ['Hold', 'Flush'])
  assert.deepEqual(M6.dcStateLabels7009('XV-OPTION').pv, ['Holding', 'Flushing'])

  assert.equal(M6.commandDc7009('XV-OPTION', false), null)
  scan(15)
  assert.equal(M().modules['XV-OPTION'].open, false)
  assert.equal(verdicts()['7009-6b-4'], 'verified')
  assert.deepEqual(alerts, [])
}))

test('Module 6 Optional Workshop – XV-OPTION also works via SIMULATE_D (CHARMs path) and validates bad inputs without alerts', () => withCourse7009(alerts => {
  setupPrerequisites()

  // Validation checks
  assert.match(M6.copyNamedSet7009('vlvnc', 'mtr2-sp'), /read-only system Named Set/)
  assert.match(M6.copyNamedSet7009('nonexistent', 'NEW_SET'), /does not exist/)
  assert.equal(M().createNamedSet('TWO_ONLY'), true)
  const twoOnly = M().namedSets.configured.TWO_ONLY
  M().applyNamedSetProperties(twoOnly, {
    ...twoOnly,
    entries: [
      { name: 'Hold', value: 0, visible: true, userSelectable: true },
      { name: 'Flush', value: 1, visible: true, userSelectable: true }
    ]
  })

  const made = A.createFromTemplate('VLVNC-11', 'PLANT_AREA_A')
  assert.equal(C.renameModule(made.tag, 'XV-OPTION'), null)
  assert.match(M6.setDcNamedSet7009('XV-OPTION', 'SP_D', 'TWO_ONLY'), /must have 4 names/)

  assert.equal(M6.copyNamedSet7009('mtr2-sp', 'XV_SP4'), null)
  assert.equal(M6.copyNamedSet7009('mtr2-pv', 'XV_PV4'), null)
  const sp4 = M().namedSets.configured.XV_SP4
  const pv4 = M().namedSets.configured.XV_PV4
  M().applyNamedSetProperties(sp4, { ...sp4, entries: sp4.entries.map(e => e.value === 0 ? { ...e, name: 'Hold' } : e.value === 1 ? { ...e, name: 'Flush' } : e) })
  M().applyNamedSetProperties(pv4, { ...pv4, entries: pv4.entries.map(e => e.value === 0 ? { ...e, name: 'Holding' } : e.value === 1 ? { ...e, name: 'Flushing' } : e) })

  assert.equal(M6.setDcNamedSet7009('XV-OPTION', 'SP_D', 'XV_SP4'), null)
  assert.equal(M6.setDcNamedSet7009('XV-OPTION', 'PV_D', 'XV_PV4'), null)
  assert.equal(M6.setDcSimulate7009('XV-OPTION', true), null)
  assert.equal(C.assignToNode('XV-OPTION', 'CTLR'), null)
  assert.equal(C.saveModule('XV-OPTION'), null)
  assert.equal(C.downloadModule('XV-OPTION'), null)
  assert.equal(verdicts()['7009-6b-3'], 'verified')

  // Travel timer self-confirms when SIMULATE_D is enabled (confirmTimeSec = 5 s -> 55 ticks = 5.5 s)
  scan(10)
  assert.equal(M6.commandDc7009('XV-OPTION', true), null)
  scan(55)
  assert.equal(M().modules['XV-OPTION'].open, true)
  assert.equal(M6.commandDc7009('XV-OPTION', false), null)
  scan(55)
  assert.equal(M().modules['XV-OPTION'].open, false)
  assert.equal(verdicts()['7009-6b-4'], 'verified')

  // Faceplate Expert validation
  assert.equal(X.addAnimDynamo('TANK101', 'VALVE12', 100, 100, 'XV-OPTION'), null)
  const vEl = usePictures.getState().pictures.TANK101.elements.at(-1)
  assert.match(X.setFaceplateExpert('TANK101', vEl.id, 'DVSYS.NO_SUCH_MOD'), /does not exist/)
  assert.equal(X.setFaceplateExpert('TANK101', vEl.id, 'DVSYS.XV-OPTION'), null)
  assert.deepEqual(alerts, [], 'zero browser alerts across all validation and simulation paths')
}))
