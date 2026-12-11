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
const { useChronicle, emptyArchive } = require('../src/renderer/src/engine/eventChronicle.ts')
const {
  useAlarmHelp,
  alarmHelpKey,
  configureAlarmHelp,
  downloadWorkstationAlarmHelp,
  saveOperateAlarmHelp,
  downloadOperateAlarmHelp,
  recordAlarmHelpViewed
} = require('../src/renderer/src/engine/course7009AlarmHelp.ts')
const { useUi } = require('../src/renderer/src/ui/uiStore.ts')
const { openCourse } = require('../src/renderer/src/ui/courseSwitch.ts')
const { getActiveProject, setActiveProject } = require('../src/renderer/src/engine/courseSave.ts')
const { COURSE } = require('../src/renderer/src/engine/workshops.ts')
const { DV09_COURSE } = require('../src/renderer/src/engine/dv09Course.ts')
const { COURSE_7009 } = require('../src/renderer/src/engine/course7009.ts')
const { COURSE_7009_CHAPTER4 } = require('../src/renderer/src/engine/course7009Ch4Workshops.ts')
const { COURSE_7009_TRAD_PLAN, COURSE_7009_CHARM_PLAN } = require('../src/renderer/src/engine/course7009Ch2Checks.ts')
const { checkCourse7009Ch4 } = require('../src/renderer/src/engine/course7009Ch4Checks.ts')
const {
  START_CIOC,
  COURSE_7009_START_CONTROLLER,
  commissionCioc,
  autoSenseCioc,
  configureCharmSlot,
  assignCiocToController,
  downloadControlNetwork
} = require('../src/renderer/src/engine/course7009M2.ts')
const C = require('../src/renderer/src/engine/dv09Cm.ts')
const A = require('../src/renderer/src/engine/dv09Loops.ts')
const O = require('../src/renderer/src/engine/dv09Operate.ts')
const X = require('../src/renderer/src/engine/dv09OperateEx.ts')
const { pictureFill, highestRankedAlarmState } = require('../src/renderer/src/engine/pictureDynamics.ts')

const M = () => useStore.getState()

function withCourse7009(fn) {
  const prevProject = getActiveProject()
  const stores = [useStore, useLibrary, useSecurity, usePictures, useOperate, useDv09Cm, useChronicle, useAlarmHelp, useUi]
  const before = stores.map(s => s.getState())
  const mem = new Map()
  const win = global.window, storage = global.localStorage
  global.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) }
  global.window = { localStorage: global.localStorage, alert: () => {}, confirm: () => true }
  try {
    setActiveProject('7016')
    useSecurity.setState({ currentUser: 'admin', locked: false, lockAssignments: {}, workstation: null })
    useChronicle.setState({
      configured: { enabled: false, name: 'PROPLUS', subscriptions: ['ALARM', 'RTN', 'ACK', 'OPERATOR', 'SECURITY'], soe: true },
      deployed: null,
      archive: emptyArchive(),
      lastEventId: null
    })
    assert.equal(openCourse('7009'), true)
    fn()
  } finally {
    setActiveProject(prevProject)
    stores.forEach((s, i) => s.setState(before[i], true))
    if (win === undefined) delete global.window; else global.window = win
    if (storage === undefined) delete global.localStorage; else global.localStorage = storage
  }
}

function setupThroughModule3() {
  M().createArea('PLANT_AREA_A')
  M().createArea('PLANT_AREA_B')
  M().commissionControllerWithProperties(COURSE_7009_START_CONTROLLER, {
    name: 'CTLR', description: 'Course 7009 controller', area: null, hardwareAlarms: false, networkRedundant: true, timeSyncIntegrity: false, redundant: false
  })
  M().autoSenseController('CTLR')
  for (const plan of COURSE_7009_TRAD_PLAN) {
    plan.dsts.forEach((dst, idx) => {
      M().configureTraditionalChannel(`CTLR/C0${plan.slot}`, idx + 1, { dst, enabled: true, description: dst })
    })
  }
  downloadControlNetwork(true)

  // Module 3 composite XV-101 + Tank101
  C.createFromTemplate('DISCRETE', 'PLANT_AREA_A')
  C.renameModule('DISCRETE', 'XV-101')
  C.studioOpened('XV-101')
  C.setFilters('XV-101', ['Quick Configuration', 'Common Configuration'])
  C.setIoDst('XV-101', 'LSO-1', 'DI')
  C.setDiscreteAlarm('XV-101', false, true)
  C.addBlock('XV-101', 'DO')
  C.setIoDst('XV-101', 'XV-1', 'DO')
  C.setModeTarget('XV-101', 'AUTO')
  C.assignToNode('XV-101', 'CTLR')
  C.setPrimaryDisplay('XV-101', 'Tank101')
  C.saveModule('XV-101')
  C.downloadModule('XV-101')
  C.studioOnline('XV-101')
  C.writeSpD('XV-101', 1)

  O.ensureCourse7009Pictures()
  O.createMainPicture('Tank101', 'Main1920')
  O.setBackgroundColor('TANK101', '#d6d9df')
  const tplEl = usePictures.getState().pictures.TANK101.elements.find(e => e.content === O.MAIN_TEMPLATE_TEXT)
  if (tplEl) O.deleteElement('TANK101', tplEl.id)
  O.setPictureNavigation('TANK101', 'Ovw_ref.grf', 'alarmList.grf')
  O.addDatalink('TANK101', { source: 'DVSYS.XV-101/DO1/SP_D.F_CV', inPlace: true, refreshSeconds: 1, x: 260, y: 120 })
  O.addDatalink('TANK101', { source: 'DVSYS.XV-101/DI1/PV_D.F_CV', inPlace: false, refreshSeconds: 1, x: 260, y: 155 })
  O.addDynamo('TANK101', 'VALVE12', 420, 140)
  O.savePicture('TANK101')
}

const scan = (n = 12) => {
  useStore.setState({ running: true })
  for (let i = 0; i < n; i++) M().tick(0.1)
}

const verdicts = () => Object.fromEntries(
  checkCourse7009Ch4({
    main: M(),
    security: useSecurity.getState(),
    system: {},
    library: useLibrary.getState(),
    pictures: usePictures.getState().pictures,
    subscribedAreas: useUi.getState().subscribedAreas
  }).map(c => [c.id, c.verdict])
)

test('Module 4 structure: reading + 5 core workshops + 3 optional workshops, 100% live-check coverage', () => withCourse7009(() => {
  const ws = COURSE_7009_CHAPTER4.workshops
  assert.deepEqual(ws.map(w => w.id), [
    '7009-ch4-reading',
    '7009-ch4-level101',
    '7009-ch4-li101',
    '7009-ch4-tank101',
    '7009-ch4-alarmlinks',
    '7009-ch4-alarms1',
    '7009-ch4-opt-help',
    '7009-ch4-opt-unsafe',
    '7009-ch4-opt-ti101'
  ])
  const checked = new Set(Object.keys(verdicts()))
  const handsOnSteps = ws.slice(1).flatMap(w => w.steps.map(s => s.id))
  assert.equal(handsOnSteps.length, 63)
  assert.deepEqual(handsOnSteps.filter(id => !checked.has(id)), [], 'Every hands-on and optional step in Module 4 has a live check')
}))

test('Module 4 Workshops 1 & 2 – Creating LEVEL-101 and LI-101 step by step with closed-loop LY-1 -> LT-1 verification', () => withCourse7009(() => {
  setupThroughModule3()
  scan(6)

  // Every Module 4 check starts pending after Module 3
  assert.ok(Object.values(verdicts()).every(v => v === 'pending'))

  // ---- Workshop 1: Creating LEVEL-101 (pp 165-168) ----
  assert.equal(C.createBlankModule('LEVEL-101', 'PLANT_AREA_A'), null)
  assert.equal(verdicts()['7009-4a-1'], 'pending', 'AO1 block not dropped yet')
  assert.equal(A.addLoopBlock('LEVEL-101', 'AO'), null)
  assert.equal(verdicts()['7009-4a-1'], 'verified')

  // Guardrail: cannot bind LT-1 (AI) to IO_OUT
  assert.ok(A.setLoopIo('LEVEL-101', 'IO_OUT', 'LT-1'))
  assert.equal(A.setLoopIo('LEVEL-101', 'IO_OUT', 'LY-1'), null)
  assert.equal(verdicts()['7009-4a-2a'], 'verified')

  assert.equal(A.setScale('LEVEL-101', { low: 0, high: 1000, unit: 'gal' }), null)
  assert.equal(verdicts()['7009-4a-2b'], 'verified')
  assert.equal(verdicts()['7009-4a-2c'], 'pending')

  assert.equal(A.setSpLimits('LEVEL-101', { high: 1000, low: 0 }), null)
  assert.equal(verdicts()['7009-4a-2c'], 'verified')
  assert.equal(verdicts()['7009-4a-2d'], 'verified')

  assert.equal(A.addInputParameter('LEVEL-101', 'CAS_SP', 'Floating Point'), null)
  assert.equal(verdicts()['7009-4a-3'], 'verified')
  assert.equal(verdicts()['7009-4a-4'], 'pending')

  assert.equal(A.connectWire('LEVEL-101', 'CAS_SP', 'AO1.CAS_IN'), null)
  assert.equal(verdicts()['7009-4a-4'], 'verified')

  assert.equal(C.assignToNode('LEVEL-101', 'CTLR'), null)
  assert.equal(verdicts()['7009-4a-5'], 'verified')
  assert.equal(verdicts()['7009-4a-6'], 'pending')

  A.propertiesOpened('LEVEL-101')
  assert.equal(C.saveModule('LEVEL-101'), null)
  assert.equal(verdicts()['7009-4a-6'], 'verified')
  assert.equal(verdicts()['7009-4a-7'], 'pending')

  assert.equal(C.downloadModule('LEVEL-101'), null)
  assert.equal(verdicts()['7009-4a-7'], 'verified')

  // ---- Workshop 2: Creating LI-101 (pp 173-175) ----
  const created = A.createFromTemplate('ANALOG', 'PLANT_AREA_A')
  assert.equal(created.tag, 'ANALOG')
  assert.equal(verdicts()['7009-4b-1'], 'verified')
  assert.equal(verdicts()['7009-4b-2'], 'pending')

  assert.equal(C.renameModule('ANALOG', 'LI-101'), null)
  assert.equal(verdicts()['7009-4b-2'], 'verified')
  assert.equal(verdicts()['7009-4b-3'], 'pending')

  C.studioOpened('LI-101')
  assert.equal(verdicts()['7009-4b-3'], 'verified')

  assert.equal(A.setLoopIo('LI-101', 'IO_IN', 'LT-1'), null)
  assert.equal(verdicts()['7009-4b-3a'], 'verified')

  assert.equal(A.setScale('LI-101', { low: 0, high: 1000, unit: 'gal' }), null)
  assert.equal(verdicts()['7009-4b-3b'], 'verified')

  assert.equal(A.setBlockAlarm('LI-101', 'HI', { enabled: true, limit: 950 }), null)
  assert.equal(verdicts()['7009-4b-3c'], 'verified')

  assert.equal(A.setBlockAlarm('LI-101', 'LO', { enabled: true, limit: 100 }), null)
  assert.equal(verdicts()['7009-4b-3d'], 'verified')

  assert.equal(C.assignToNode('LI-101', 'CTLR'), null)
  assert.equal(C.setPrimaryDisplay('LI-101', 'TANK101'), null)
  assert.equal(verdicts()['7009-4b-3e'], 'verified')
  assert.equal(verdicts()['7009-4b-3f'], 'pending')

  assert.equal(C.saveModule('LI-101'), null)
  assert.equal(verdicts()['7009-4b-3f'], 'verified')
  assert.equal(verdicts()['7009-4b-3g'], 'pending')

  assert.equal(C.downloadModule('LI-101'), null)
  assert.equal(verdicts()['7009-4b-3g'], 'verified')

  // Closed-loop simulation check: LEVEL-101 CAS_SP -> LY-1 -> LT-1 -> LI-101 PV
  assert.equal(M().setAoParameter('LEVEL-101', 'CAS_SP', 500), true)
  scan(15)
  assert.ok(Math.abs(M().modules['LI-101'].pv - 500) < 0.5)
}))

test('Module 4 CHARM path – LEVEL-101 (LY-1C), LI-101 (LT-1C), and TI-101 (TT-1 on CHM1-05) work on commissioned CIOC', () => withCourse7009(() => {
  M().createArea('PLANT_AREA_A')
  M().commissionControllerWithProperties(COURSE_7009_START_CONTROLLER, {
    name: 'CTLR', description: 'CHARM controller', area: null, hardwareAlarms: false, networkRedundant: true, timeSyncIntegrity: false, redundant: false
  })
  commissionCioc(START_CIOC, 'CIOC', '')
  autoSenseCioc('CIOC')
  for (const plan of COURSE_7009_CHARM_PLAN) {
    configureCharmSlot('CIOC', plan.slot, {
      functionality: plan.functionality,
      dst: plan.baseDst ? `${plan.baseDst}C` : `CHM1-0${plan.slot}`,
      enabled: plan.enabled
    })
  }
  // Optional Workshop 3 on CHARM: enable CHM1-05 as TT-1
  configureCharmSlot('CIOC', 5, { functionality: 'Analog Input 4-20mA', dst: 'TT-1', enabled: true })
  assignCiocToController('CIOC', 'CTLR')
  downloadControlNetwork(true)

  C.createBlankModule('LEVEL-101', 'PLANT_AREA_A')
  A.addLoopBlock('LEVEL-101', 'AO')
  assert.equal(A.setLoopIo('LEVEL-101', 'IO_OUT', 'LY-1C'), null)
  A.setScale('LEVEL-101', { low: 0, high: 1000, unit: 'gal' })
  A.setSpLimits('LEVEL-101', { high: 1000, low: 0 })
  A.addInputParameter('LEVEL-101', 'CAS_SP', 'Floating Point')
  A.connectWire('LEVEL-101', 'CAS_SP', 'AO1.CAS_IN')
  C.assignToNode('LEVEL-101', 'CTLR')
  A.propertiesOpened('LEVEL-101')
  C.saveModule('LEVEL-101')
  assert.equal(C.downloadModule('LEVEL-101'), null)

  A.createFromTemplate('ANALOG', 'PLANT_AREA_A')
  C.renameModule('ANALOG', 'LI-101')
  C.studioOpened('LI-101')
  assert.equal(A.setLoopIo('LI-101', 'IO_IN', 'LT-1C'), null)
  A.setScale('LI-101', { low: 0, high: 1000, unit: 'gal' })
  A.setBlockAlarm('LI-101', 'HI', { enabled: true, limit: 950 })
  A.setBlockAlarm('LI-101', 'LO', { enabled: true, limit: 100 })
  C.assignToNode('LI-101', 'CTLR')
  C.setPrimaryDisplay('LI-101', 'TANK101')
  C.saveModule('LI-101')
  assert.equal(C.downloadModule('LI-101'), null)

  M().setAoParameter('LEVEL-101', 'CAS_SP', 650)
  scan(15)
  assert.ok(Math.abs(M().modules['LI-101'].pv - 650) < 0.5, 'LT-1C tracks LY-1C via simulated wiring')
  assert.equal(verdicts()['7009-4a-7'], 'verified')
  assert.equal(verdicts()['7009-4b-3g'], 'verified')
  assert.equal(verdicts()['7009-4h-1'], 'verified')
}))

test('Module 4 Workshops 3–5 & Optional Workshops 1–3: full end-to-end verification of all 63 checks', () => withCourse7009(() => {
  setupThroughModule3()
  scan(6)

  // ---- Workshops 1 & 2: LEVEL-101 + LI-101 ----
  C.createBlankModule('LEVEL-101', 'PLANT_AREA_A')
  A.addLoopBlock('LEVEL-101', 'AO')
  A.setLoopIo('LEVEL-101', 'IO_OUT', 'LY-1')
  A.setScale('LEVEL-101', { low: 0, high: 1000, unit: 'gal' })
  A.setSpLimits('LEVEL-101', { high: 1000, low: 0 })
  A.addInputParameter('LEVEL-101', 'CAS_SP', 'Floating Point')
  A.connectWire('LEVEL-101', 'CAS_SP', 'AO1.CAS_IN')
  C.assignToNode('LEVEL-101', 'CTLR')
  A.propertiesOpened('LEVEL-101')
  C.saveModule('LEVEL-101')
  C.downloadModule('LEVEL-101')

  A.createFromTemplate('ANALOG', 'PLANT_AREA_A')
  C.renameModule('ANALOG', 'LI-101')
  C.studioOpened('LI-101')
  A.setLoopIo('LI-101', 'IO_IN', 'LT-1')
  A.setScale('LI-101', { low: 0, high: 1000, unit: 'gal' })
  A.setBlockAlarm('LI-101', 'HI', { enabled: true, limit: 950 })
  A.setBlockAlarm('LI-101', 'LO', { enabled: true, limit: 100 })
  C.assignToNode('LI-101', 'CTLR')
  C.setPrimaryDisplay('LI-101', 'TANK101')
  C.saveModule('LI-101')
  C.downloadModule('LI-101')

  // ---- Workshop 3: Adding LI-101 & LEVEL-101 to Tank101 (pp 176-181) ----
  M().logEvent('DIAGNOSTIC', 'TANK101', 'Picture opened in Configure (File > Open)')
  assert.equal(O.addDatalink('TANK101', { source: 'DVSYS.LI-101/AI1/PV.F_CV', inPlace: false, refreshSeconds: 1, x: 260, y: 240 }), null)
  assert.equal(O.addDatalink('TANK101', { source: 'DVSYS.LEVEL-101/CAS_SP.F_CV', inPlace: false, refreshSeconds: 1, x: 260, y: 280 }), null)

  const spDl = usePictures.getState().pictures.TANK101.elements.find(e => e.type === 'datalink' && e.tag === 'LEVEL-101' && e.path === 'CAS_SP')
  X.expertOpened('TANK101', 'Data Entry Expert')
  assert.equal(X.setDataEntry('TANK101', spDl.id, { kind: 'numeric', low: 0, high: 1000, fetchLimits: false }), null)
  assert.equal(O.setObjectColor('TANK101', spDl.id, '#005596'), true)

  assert.equal(X.addTank('TANK101', 460, 220), null)
  assert.equal(X.addRectangle('TANK101', 490, 250, 64, 160), null)
  const rect = usePictures.getState().pictures.TANK101.elements.find(e => e.type === 'rectangle')
  assert.equal(X.setShapeColor('TANK101', rect.id, { foreground: '#1d4ed8', background: '#93c5fd' }), null)
  X.expertOpened('TANK101', 'Fill Expert')
  assert.equal(X.setFill('TANK101', rect.id, { source: 'DVSYS.LI-101/AI1/PV.F_CV', vertical: true, fetchLimits: true }), null)
  assert.equal(O.savePicture('TANK101'), null)
  O.logOperate('Window > Close All')
  O.logOperate('Operate switched to Run')
  M().logEvent('DIAGNOSTIC', 'TANK101', 'Picture opened in Run (Open Main Display)')

  // Write CAS_SP = 500 in Run and verify LI-101 + Fill Expert percentage
  assert.equal(usePictures.getState().writeNumericValue('TANK101', spDl.id, 500), true)
  scan(15)
  assert.ok(Math.abs(M().modules['LI-101'].pv - 500) < 0.5)
  const updatedRect = usePictures.getState().pictures.TANK101.elements.find(e => e.id === rect.id)
  assert.ok(Math.abs(pictureFill(updatedRect, M().modules).percent - 50) < 0.2)

  for (const id of ['7009-4c-1', '7009-4c-2', '7009-4c-3', '7009-4c-5', '7009-4c-6', '7009-4c-7', '7009-4c-8', '7009-4c-9', '7009-4c-10', '7009-4c-11', '7009-4c-12', '7009-4c-13', '7009-4c-14', '7009-4c-15', '7009-4c-16']) {
    assert.equal(verdicts()[id], 'verified', `Expected ${id} verified`)
  }

  // ---- Workshop 4: Adding Alarm Datalinks (pp 196-198) ----
  M().logEvent('DIAGNOSTIC', 'TANK101', 'Picture opened in Configure (Switch to Configure)')
  assert.equal(O.addDatalink('TANK101', { source: 'DVSYS.LI-101/HI_ALM.A_CV', inPlace: false, refreshSeconds: 1, x: 260, y: 330 }), null)
  assert.equal(O.addDatalink('TANK101', { source: 'DVSYS.LI-101/LO_ALM.A_CV', inPlace: false, refreshSeconds: 1, x: 260, y: 365 }), null)
  assert.equal(O.savePicture('TANK101'), null)
  M().logEvent('DIAGNOSTIC', 'TANK101', 'Picture closed (File > Close)')
  O.logOperate('Operate switched to Run')

  // Trip HI (>950) and acknowledge, then trip LO (<=100) and acknowledge
  assert.equal(usePictures.getState().writeNumericValue('TANK101', spDl.id, 960), true)
  scan(15)
  assert.ok(M().alarms.some(a => a.id === 'LI-101.HI' && a.active))
  M().ackAlarm('LI-101.HI')

  assert.equal(usePictures.getState().writeNumericValue('TANK101', spDl.id, 80), true)
  scan(15)
  assert.ok(M().alarms.some(a => a.id === 'LI-101.LO' && a.active))
  M().ackAlarm('LI-101.LO')

  // Return level to normal 500 gal
  assert.equal(usePictures.getState().writeNumericValue('TANK101', spDl.id, 500), true)
  scan(15)

  for (const id of ['7009-4d-1', '7009-4d-2a', '7009-4d-2b', '7009-4d-3', '7009-4d-4', '7009-4d-5']) {
    assert.equal(verdicts()[id], 'verified', `Expected ${id} verified`)
  }

  // ---- Workshop 5: ALARMS[1] Parameter & Event Chronicle (pp 206-208) ----
  assert.equal(useChronicle.getState().configure({
    enabled: true,
    name: 'PROPLUS',
    subscriptions: ['ALARM', 'RTN', 'ACK', 'OPERATOR', 'SECURITY'],
    soe: true
  }), null)
  assert.equal(useChronicle.getState().download(), null)

  M().logEvent('DIAGNOSTIC', 'TANK101', 'Picture opened in Configure (Switch to Configure)')
  const hiEl = usePictures.getState().pictures.TANK101.elements.find(e => e.type === 'datalink' && e.tag === 'LI-101' && e.path === 'HI_ALM')
  const loEl = usePictures.getState().pictures.TANK101.elements.find(e => e.type === 'datalink' && e.tag === 'LI-101' && e.path === 'LO_ALM')
  O.deleteElement('TANK101', hiEl.id)
  O.deleteElement('TANK101', loEl.id)

  assert.equal(O.addDatalink('TANK101', { source: 'DVSYS.LI-101/ALARMS[1].A_LAALM', inPlace: false, refreshSeconds: 1, x: 260, y: 330 }), null)
  const alEl = usePictures.getState().pictures.TANK101.elements.find(e => e.type === 'datalink' && e.tag === 'LI-101' && e.path === 'ALARMS[1].A_LAALM')
  X.expertOpened('TANK101', 'Visibility Expert')
  assert.equal(X.setVisibility('TANK101', alEl.id, 'LI-101/ALARMS[1].F_LAALM', true), null)
  assert.equal(O.savePicture('TANK101'), null)
  O.logOperate('Operate switched to Run')

  // Verify normal state hides datalink (NORMAL), active state shows datalink (ACTIVE_UNACK) and logs to Event Chronicle
  assert.equal(highestRankedAlarmState('LI-101', M().alarms), 'NORMAL')
  assert.equal(usePictures.getState().writeNumericValue('TANK101', spDl.id, 975), true)
  scan(15)
  assert.equal(highestRankedAlarmState('LI-101', M().alarms), 'ACTIVE_UNACK')
  M().logEvent('DIAGNOSTIC', 'PROPLUS', 'Process History View (Event Chronicle) opened')

  for (const id of ['7009-4e-1', '7009-4e-2', '7009-4e-3', '7009-4e-4', '7009-4e-5', '7009-4e-6', '7009-4e-8', '7009-4e-9', '7009-4e-10', '7009-4e-11']) {
    assert.equal(verdicts()[id], 'verified', `Expected ${id} verified`)
  }

  // ---- Optional Workshop 1: Creating & Viewing Alarm Help (pp 215-218) ----
  // Guardrail: > 500 chars rejected
  assert.match(configureAlarmHelp('LI-101', 'HI_ALM', { recommendedAction: 'x'.repeat(501) }), /exceeds 500/)
  assert.equal(configureAlarmHelp('LI-101', 'HI_ALM', {
    classification: 'Environmental Protection',
    enabled: true,
    recommendedAction: 'Set LEVEL-101/SP < HI_ALM limit',
    timeToRespond: 'Less than 10 minutes',
    consequence: 'Serious'
  }), null)
  assert.equal(verdicts()['7009-4f-1'], 'verified')
  assert.equal(verdicts()['7009-4f-2'], 'pending', 'Module not re-downloaded yet')

  assert.equal(C.downloadModule('LI-101'), null)
  assert.equal(verdicts()['7009-4f-2'], 'verified')
  assert.equal(verdicts()['7009-4f-3'], 'pending', 'Workstation Alarm Help not downloaded yet')

  assert.equal(downloadWorkstationAlarmHelp('PROPLUS'), null)
  assert.equal(verdicts()['7009-4f-3'], 'verified')

  recordAlarmHelpViewed('LI-101', 'HI_ALM')
  assert.equal(verdicts()['7009-4f-4'], 'verified')
  assert.equal(verdicts()['7009-4f-5'], 'pending')

  assert.equal(saveOperateAlarmHelp('LI-101', 'HI_ALM', {
    recommendedAction: 'Set LEVEL-101/SP < HI_ALM limit',
    probableCause: 'Inlet flow exceeded outlet drain capacity',
    designInfo: 'Tank101 nominal capacity is 1000 gal; overflow nozzle at 980 gal'
  }), null)
  assert.equal(downloadOperateAlarmHelp('LI-101', 'HI_ALM'), null)
  const wsHelp = useAlarmHelp.getState().workstationDownloaded[alarmHelpKey('LI-101', 'HI_ALM')]
  assert.match(wsHelp.probableCause, /Inlet flow/)
  assert.match(wsHelp.designInfo, /1000 gal/)
  assert.equal(verdicts()['7009-4f-5'], 'verified')

  // ---- Optional Workshop 2: Unsafe Practice Alarm (pp 219-220) ----
  assert.equal(M().defineCustomAlarmType('UNSAFE_PRACTICE', {
    priority: 'ADVISORY',
    messageTemplate: 'Unsafe Practice: LI-101 > 900 gal while XV-101 closed',
    p1Path: 'AI1/PV',
    p2Path: ''
  }), true)
  assert.equal(verdicts()['7009-4g-1'], 'pending', 'Not downloaded yet')
  assert.equal(M().downloadCustomAlarmTypeSetup(), true)
  assert.equal(verdicts()['7009-4g-1'], 'verified')

  assert.equal(M().defineConditionDelayAlarm('UNSAFE_ALM', {
    hostTag: 'LI-101',
    customType: 'UNSAFE_PRACTICE',
    conditionA: "'//LI-101/AI1/PV' > 900",
    conditionB: "'//XV-101/DI1/PV_D' = 0",
    delaySeconds: 20
  }), true)
  assert.equal(verdicts()['7009-4g-2'], 'verified')
  assert.equal(verdicts()['7009-4g-3'], 'pending')

  // Close XV-101 (= 0) while LI-101 is at 975 (> 900): verify strict 20s delay
  assert.equal(C.writeSpD('XV-101', 0), null)
  scan(6) // 0.6s for valve to close; now both conditions hold
  scan(190) // 19.0s -> under 20s threshold, must NOT trip yet
  assert.equal(verdicts()['7009-4g-3'], 'pending')
  scan(20) // +2.0s -> > 20s elapsed, Unsafe Practice advisory alarm trips!
  assert.equal(verdicts()['7009-4g-3'], 'verified')
  assert.ok(M().alarms.some(a => a.id === 'CONDALM.UNSAFE_ALM' && a.active && a.priority === 'ADVISORY'))

  // ---- Optional Workshop 3: Creating TI-101 (pp 221-222) ----
  M().configureTraditionalChannel('CTLR/C01', 5, { dst: 'TT-1', enabled: true, description: 'Tank101 Temperature' })
  assert.equal(verdicts()['7009-4h-1'], 'verified')
  assert.equal(verdicts()['7009-4h-2'], 'pending')

  A.createFromTemplate('ANALOG', 'PLANT_AREA_A')
  C.renameModule('ANALOG', 'TI-101')
  C.studioOpened('TI-101')
  A.setLoopIo('TI-101', 'IO_IN', 'TT-1')
  A.setScale('TI-101', { low: 0, high: 100, unit: '°F' })
  A.setBlockAlarm('TI-101', 'HI', { enabled: true, limit: 80 })
  C.assignToNode('TI-101', 'CTLR')
  C.saveModule('TI-101')
  assert.equal(C.downloadModule('TI-101'), null)
  assert.equal(verdicts()['7009-4h-2'], 'verified')

  M().logEvent('DIAGNOSTIC', 'TANK101', 'Picture opened in Configure (Switch to Configure)')
  assert.equal(O.addDatalink('TANK101', { source: 'DVSYS.TI-101/AI1/PV.F_CV', inPlace: false, refreshSeconds: 1, x: 260, y: 400 }), null)
  assert.equal(O.addDatalink('TANK101', { source: 'DVSYS.TI-101/HI_ALM.A_CV', inPlace: false, refreshSeconds: 1, x: 260, y: 435 }), null)
  assert.equal(O.savePicture('TANK101'), null)
  assert.equal(verdicts()['7009-4h-3'], 'verified')
  assert.equal(verdicts()['7009-4h-4'], 'pending')

  assert.equal(M().setTraditionalInput('TT-1', 85), true)
  scan(6)
  assert.ok(Math.abs(M().modules['TI-101'].pv - 85) < 0.5)
  assert.ok(M().alarms.some(a => a.id === 'TI-101.HI' && a.active))
  assert.equal(verdicts()['7009-4h-4'], 'verified')

  // All 63 Module 4 checks are now verified!
  const finalVerdicts = verdicts()
  assert.equal(Object.keys(finalVerdicts).length, 63)
  assert.deepEqual(Object.entries(finalVerdicts).filter(([, v]) => v !== 'verified'), [])
}))

test('LEVEL-101 Module Properties General settings (restoreAfterRestart & downloadBehavior) persist and mark module dirty until saved', () => withCourse7009(() => {
  setupThroughModule3()
  assert.equal(C.createBlankModule('LEVEL-101', 'PLANT_AREA_A'), null)
  assert.equal(A.addLoopBlock('LEVEL-101', 'AO'), null)
  assert.equal(A.setLoopIo('LEVEL-101', 'IO_OUT', 'LY-1'), null)
  assert.equal(C.assignToNode('LEVEL-101', 'CTLR'), null)
  assert.equal(C.saveModule('LEVEL-101'), null)
  assert.equal(C.downloadModule('LEVEL-101'), null)

  A.propertiesOpened('LEVEL-101')
  assert.equal(A.setModuleGeneral('LEVEL-101', { restoreAfterRestart: true, downloadBehavior: 'Preserve user-defined and critical block values' }), null)
  const cm = useDv09Cm.getState().cms['LEVEL-101']
  assert.equal(cm.restoreAfterRestart, true)
  assert.equal(cm.downloadBehavior, 'Preserve user-defined and critical block values')
  assert.equal(C.cmDirty(cm), true, 'Changing General properties marks LEVEL-101 dirty')
  assert.ok(A.setModuleGeneral('LEVEL-101', { downloadBehavior: 'Invalid Option' }))
  assert.equal(C.saveModule('LEVEL-101'), null)
  assert.equal(C.cmDirty(useDv09Cm.getState().cms['LEVEL-101']), false)
  assert.equal(C.downloadModule('LEVEL-101'), null)
}))

test('Course 7009 Modules 1–4 step IDs are unique and do not collide with 7016 or DV-09', () => {
  const ids7009 = COURSE_7009.flatMap(m => m.workshops).flatMap(w => w.steps).map(s => s.id)
  assert.equal(new Set(ids7009).size, ids7009.length)
  const other = new Set([
    ...COURSE.flatMap(m => m.workshops).flatMap(w => w.steps).map(s => s.id),
    ...DV09_COURSE.flatMap(m => m.workshops).flatMap(w => w.steps).map(s => s.id)
  ])
  assert.deepEqual(ids7009.filter(id => other.has(id)), [])
})
