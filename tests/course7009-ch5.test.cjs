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
const { COURSE_7009_CHAPTER5 } = require('../src/renderer/src/engine/course7009Ch5Workshops.ts')
const { checkCourse7009Ch5 } = require('../src/renderer/src/engine/course7009Ch5Checks.ts')
const { COURSE_7009_TRAD_PLAN } = require('../src/renderer/src/engine/course7009Ch2Checks.ts')
const { COURSE_7009_START_CONTROLLER, downloadControlNetwork } = require('../src/renderer/src/engine/course7009M2.ts')
const { controllerHardwarePending } = require('../src/renderer/src/engine/controllerConfig.ts')
const M5 = require('../src/renderer/src/engine/course7009M5.ts')
const C = require('../src/renderer/src/engine/dv09Cm.ts')
const A = require('../src/renderer/src/engine/dv09Loops.ts')

const M = () => useStore.getState()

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

/** Module 2 hardware + Module 4 LEVEL-101 (CAS_SP wired to AO1, downloaded to CTLR). */
function setupThroughLevel101() {
  M().createArea('PLANT_AREA_A')
  M().commissionControllerWithProperties(COURSE_7009_START_CONTROLLER, {
    name: 'CTLR', description: 'Course 7009 controller', area: null, hardwareAlarms: false, networkRedundant: true, timeSyncIntegrity: false, redundant: false
  })
  M().autoSenseController('CTLR')
  for (const plan of COURSE_7009_TRAD_PLAN) {
    plan.dsts.forEach((dst, idx) => M().configureTraditionalChannel(`CTLR/C0${plan.slot}`, idx + 1, { dst, enabled: true, description: dst }))
  }
  assert.equal(downloadControlNetwork(true).ok, true)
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
  useStore.setState({ running: true })
}

const verdicts = () => Object.fromEntries(checkCourse7009Ch5({
  main: M(), security: useSecurity.getState(), system: {}, library: useLibrary.getState(),
  pictures: usePictures.getState().pictures, subscribedAreas: useUi.getState().subscribedAreas
}).map(c => [c.id, c.verdict]))
const casSp = () => M().modules['LEVEL-101'].parameters.CAS_SP.value

test('Module 5 structure: reading + Controller Cold Restart workshop, registered as chapter 5, unique step IDs', () => {
  assert.deepEqual(COURSE_7009_CHAPTER5.workshops.map(w => w.id), ['7009-ch5-reading', '7009-ch5-coldrestart'])
  const ws = COURSE_7009_CHAPTER5.workshops[1]
  assert.deepEqual(ws.steps.map(s => s.id), ['7009-5a-1', '7009-5a-2', '7009-5a-3', '7009-5a-4', '7009-5a-5', '7009-5a-6', '7009-5a-7', '7009-5a-8'])
  assert.ok(COURSE_7009_CHAPTERS.some(c => c.number === 5 && c.prefix === '7009-ch5-'))
  const ids = [...COURSE, ...DV09_COURSE, ...COURSE_7009].flatMap(m => m.workshops.flatMap(w => w.steps.map(s => s.id)))
  assert.equal(new Set(ids).size, ids.length, 'step IDs must be unique across 7016, DV-09 and 7009')
  for (const id of ws.steps.map(s => s.id)) assert.ok(ids.includes(id), `${id} is part of COURSE_7009`)
})

test('Module 5 Workshop – Controller Cold Restart step by step: CAS_SP returns to its configured value, then is restored from NVM', () => withCourse7009(alerts => {
  setupThroughLevel101()
  assert.equal(M().setAoParameter('LEVEL-101', 'CAS_SP', 420), true)
  assert.ok(Object.values(verdicts()).every(v => v === 'pending'))

  // Step 1: Cold Restart 5 minutes (CTLR > Properties > Controller tab). The controller now needs a download (blue triangle).
  assert.equal(M().setControllerConfiguration('CTLR', { coldRestartMinutes: 5 }), true)
  assert.equal(verdicts()['7009-5a-1'], 'verified')
  assert.equal(controllerHardwarePending(M().hardware.controllers.CTLR, M().hardware), true)
  assert.equal(M5.setupDataPending('CTLR'), true)
  assert.equal(M5.downloadedColdRestartMinutes('CTLR'), 0, 'the controller still has the old cold restart time in memory')

  // Without the Changed Setup Data download the controller does not cold restart: its memory still says Always Disabled.
  // (Checked on a copy of the state so the workshop continues from a clean controller.)
  // Step 2: Download > Changed Setup Data.
  const r = M5.downloadChangedSetupData7009('CTLR')
  assert.equal(r.ok, true)
  assert.equal(M5.downloadedColdRestartMinutes('CTLR'), 5)
  assert.equal(controllerHardwarePending(M().hardware.controllers.CTLR, M().hardware), false, 'the blue triangle is cleared')
  assert.equal(verdicts()['7009-5a-2'], 'verified')

  // Step 3: power off 45 s, back on: commissioned and configured again; CAS_SP (no Restore) comes back with its configured value 0.
  assert.equal(M5.removeControllerPower7009('CTLR'), null)
  assert.notEqual(M().hardware.controllers.CTLR.powerDownAt, null)
  assert.equal(M5.restoreControllerPower7009('CTLR', { outageMinutes: 0.75 }), null)
  const ctl = M().hardware.controllers.CTLR
  assert.equal(ctl.commissioned, true)
  assert.equal(ctl.powerDownAt, null)
  assert.equal(ctl.lastRestoration.coldRestart, true)
  assert.equal(M().modules['LEVEL-101'].downloaded, true)
  assert.equal(casSp(), 0, 'CAS_SP returns to its configured value when Restore is not enabled')
  assert.equal(verdicts()['7009-5a-3'], 'verified')

  // Steps 4-5: module and parameter Restore options.
  assert.equal(A.setModuleGeneral('LEVEL-101', { restoreAfterRestart: true }), null)
  assert.equal(verdicts()['7009-5a-4'], 'verified')
  assert.equal(M5.setInputParameterProps('LEVEL-101', 'CAS_SP', { restore: true, value: 0 }), null)
  assert.equal(verdicts()['7009-5a-5'], 'verified')
  assert.equal(verdicts()['7009-5a-6'], 'pending', 'not yet downloaded')

  // Step 6: Save + Download.
  assert.notEqual(C.downloadModule('LEVEL-101'), null, 'download requires a save first')
  alerts.length = 0 // that engine-level refusal is the only expected message (Control Studio's DownloadFlow checks first)
  assert.equal(C.saveModule('LEVEL-101'), null)
  assert.equal(C.downloadModule('LEVEL-101'), null)
  assert.equal(verdicts()['7009-5a-6'], 'verified')

  // Step 7: on-line CAS_SP = 550.
  assert.equal(M().setAoParameter('LEVEL-101', 'CAS_SP', 550), true)
  assert.equal(verdicts()['7009-5a-7'], 'verified')

  // Step 8: power off 30 s, back on: CAS_SP is restored to 550 from NVM.
  assert.equal(M5.removeControllerPower7009('CTLR'), null)
  assert.equal(M5.restoreControllerPower7009('CTLR', { outageMinutes: 0.5 }), null)
  assert.equal(casSp(), 550)
  assert.ok(M().eventLog.some(e => e.tag === 'LEVEL-101' && /CAS_SP restored to 550 from NVM/.test(e.description)))
  assert.ok(Object.values(verdicts()).every(v => v === 'verified'), JSON.stringify(verdicts()))
  assert.deepEqual(alerts, [], 'no browser alerts')
}))

test('Module 5: power returning after the cold restart time leaves the controller decommissioned with no configuration', () => withCourse7009(() => {
  setupThroughLevel101()
  M().setControllerConfiguration('CTLR', { coldRestartMinutes: 5 })
  assert.equal(M5.downloadChangedSetupData7009('CTLR').ok, true)
  assert.equal(M5.removeControllerPower7009('CTLR'), null)
  assert.equal(M5.restoreControllerPower7009('CTLR', { outageMinutes: 6 }), null)
  const ctl = M().hardware.controllers.CTLR
  assert.equal(ctl.commissioned, false)
  assert.equal(ctl.lastRestoration.coldRestart, false)
  assert.equal(ctl.downloadedConfig, undefined)
  assert.equal(M().modules['LEVEL-101'].downloaded, false)
}))

test('Module 5: the controller acts on the downloaded cold restart time, not on an undownloaded change', () => withCourse7009(() => {
  setupThroughLevel101()
  M().setControllerConfiguration('CTLR', { coldRestartMinutes: 5 })
  // Step 2 skipped: the controller memory still holds Always Disabled.
  assert.equal(M5.removeControllerPower7009('CTLR'), null)
  assert.equal(M5.restoreControllerPower7009('CTLR', { outageMinutes: 0.75 }), null)
  assert.equal(M().hardware.controllers.CTLR.commissioned, false)
  assert.match(M().hardware.controllers.CTLR.lastRestoration.reason, /Always Disabled/)
}))

test('Module 5: Changed Setup Data refuses when the I/O configuration also changed', () => withCourse7009(() => {
  setupThroughLevel101()
  M().setControllerConfiguration('CTLR', { coldRestartMinutes: 5 })
  M().configureTraditionalChannel('CTLR/C01', 5, { dst: 'TT-1', enabled: true, description: 'TT-1' })
  const r = M5.downloadChangedSetupData7009('CTLR')
  assert.equal(r.ok, false)
  assert.match(r.error, /Download > Controller/)
}))


test('Module 5: both Restore switches are required; one alone resets CAS_SP to its configured Value, and AO outputs sync even while paused', () => withCourse7009(() => {
  setupThroughLevel101()
  useStore.setState({ running: false })
  M().setControllerConfiguration('CTLR', { coldRestartMinutes: 5 })
  assert.equal(M5.downloadChangedSetupData7009('CTLR').ok, true)

  // Configured Value = 500 (slide 231), module Restore ON, parameter Restore OFF -> download sets online CAS_SP = 500
  assert.equal(A.setModuleGeneral('LEVEL-101', { restoreAfterRestart: true }), null)
  assert.equal(M5.setInputParameterProps('LEVEL-101', 'CAS_SP', { restore: false, value: 500 }), null)
  assert.equal(C.saveModule('LEVEL-101'), null)
  assert.equal(C.downloadModule('LEVEL-101'), null)
  assert.equal(casSp(), 500, 'default Preserve critical block values writes configured CAS_SP Value on download')
  assert.equal(M().modules['LEVEL-101'].out, 50)

  // Write online 725, then cold restart with only module Restore ON -> resets to configured 500 & syncs AO1 immediately
  assert.equal(M().setAoParameter('LEVEL-101', 'CAS_SP', 725), true)
  assert.equal(M5.removeControllerPower7009('CTLR'), null)
  assert.equal(M().modules['LEVEL-101'].bad, true, 'marked bad immediately on power loss even while paused')
  assert.equal(M5.restoreControllerPower7009('CTLR', { outageMinutes: 0.5 }), null)
  assert.equal(casSp(), 500)
  assert.equal(M().modules['LEVEL-101'].bad, false)
  assert.equal(M().modules['LEVEL-101'].sp, 500)
  assert.equal(M().modules['LEVEL-101'].out, 50)

  // Flip: module Restore OFF, parameter Restore ON, Preserve user-defined and critical block values -> download preserves online 725
  assert.equal(M().setAoParameter('LEVEL-101', 'CAS_SP', 725), true)
  assert.equal(A.setModuleGeneral('LEVEL-101', { restoreAfterRestart: false, downloadBehavior: 'Preserve user-defined and critical block values' }), null)
  assert.equal(M5.setInputParameterProps('LEVEL-101', 'CAS_SP', { restore: true, value: 500 }), null)
  assert.equal(C.saveModule('LEVEL-101'), null)
  assert.equal(C.downloadModule('LEVEL-101'), null)
  assert.equal(casSp(), 725, 'Preserve user-defined and critical block values keeps online 725 across module download')

  // Cold restart with module Restore OFF still resets to configured 500
  assert.equal(M5.removeControllerPower7009('CTLR'), null)
  assert.equal(M5.restoreControllerPower7009('CTLR', { outageMinutes: 0.5 }), null)
  assert.equal(casSp(), 500)
}))

test('Module 5: CHARM I/O path works with Changed Setup Data and refuses if a CHARM slot also changed', () => withCourse7009(() => {
  const m2 = require('../src/renderer/src/engine/course7009M2.ts')
  setupThroughLevel101()
  assert.equal(m2.commissionCioc(m2.START_CIOC, 'CIOC', 'Course 7009 CIOC'), null)
  assert.equal(m2.autoSenseCioc('CIOC'), null)
  assert.equal(m2.assignCiocToController('CIOC', 'CTLR'), null)
  assert.equal(downloadControlNetwork(true).ok, true)

  M().setControllerConfiguration('CTLR', { coldRestartMinutes: 5 })
  assert.equal(M5.downloadChangedSetupData7009('CTLR').ok, true)

  // Modify a CHARM slot AND cold restart -> Changed Setup Data refuses until total download
  assert.equal(m2.configureCharmSlot('CIOC', 1, { functionality: 'Analog Input 4-20mA', dst: 'LT-1C', enabled: true, description: 'LT-1C' }), null)
  M().setControllerConfiguration('CTLR', { coldRestartMinutes: 10 })
  const r = M5.downloadChangedSetupData7009('CTLR')
  assert.equal(r.ok, false)
  assert.match(r.error, /Download > Controller/)
}))
