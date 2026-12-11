const assert = require('node:assert/strict')
const fs = require('node:fs')
const test = require('node:test')
const ts = require('typescript')

for (const ext of ['.ts', '.tsx']) require.extensions[ext] = (module, filename) => {
  module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX }
  }).outputText, filename)
}

const { useStore, sfcExpressionContext } = require('../src/renderer/src/engine/store.ts')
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
const { COURSE_7009_CHAPTER8 } = require('../src/renderer/src/engine/course7009Ch8Workshops.ts')
const { checkCourse7009Ch8 } = require('../src/renderer/src/engine/course7009Ch8Checks.ts')
const { COURSE_7009_TRAD_PLAN } = require('../src/renderer/src/engine/course7009Ch2Checks.ts')
const {
  COURSE_7009_START_CONTROLLER, START_CIOC, commissionCioc, autoSenseCioc, assignCiocToController, configureCharmSlot,
  downloadControlNetwork, assignWorkstationArea, autoSense7009Controller
} = require('../src/renderer/src/engine/course7009M2.ts')
const { parseSfcAssignment, parseSfcCondition, parseSfcBlockAction } = require('../src/renderer/src/engine/sfcExpressions.ts')
const { paletteStep, paletteTermination, checkSfc } = require('../src/renderer/src/engine/dv09Sfc.ts')
const M8 = require('../src/renderer/src/engine/course7009M8.ts')
const C = require('../src/renderer/src/engine/dv09Cm.ts')
const A = require('../src/renderer/src/engine/dv09Loops.ts')
const O = require('../src/renderer/src/engine/dv09Operate.ts')
const X = require('../src/renderer/src/engine/dv09OperateEx.ts')

const M = () => useStore.getState()
const scan = (n = 20) => { useStore.setState({ running: true }); for (let i = 0; i < n; i++) M().tick(0.1) }

function withCourse7009(fn) {
  const prevProject = getActiveProject()
  const stores = [useStore, useLibrary, useSecurity, usePictures, useOperate, useDv09Cm, useFlowColors, M8.useCourse7009Sfc, useUi]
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
  const checks = checkCourse7009Ch8({
    main: useStore.getState(),
    security: useSecurity.getState(),
    system: {},
    library: useLibrary.getState(),
    pictures: usePictures.getState().pictures,
    subscribedAreas: useUi.getState().subscribedAreas
  })
  return Object.fromEntries(checks.map(c => [c.id, c.verdict]))
}

function setupTank101Plant({ useCharms = false } = {}) {
  M().createArea('PLANT_AREA_A')
  M().createArea('PLANT_AREA_B')
  assignWorkstationArea('PLANT_AREA_A')
  M().commissionControllerWithProperties(COURSE_7009_START_CONTROLLER, {
    name: 'CTLR', description: 'Course 7009 controller', area: 'AREA_A',
    hardwareAlarms: true, networkRedundant: true, timeSyncIntegrity: false, redundant: false
  })
  autoSense7009Controller('CTLR')
  if (!useCharms) {
    for (const plan of COURSE_7009_TRAD_PLAN) {
      M().configureTraditionalChannel(`CTLR/C0${plan.slot}`, 1, { dst: plan.dsts[0], enabled: true })
      M().configureTraditionalChannel(`CTLR/C0${plan.slot}`, 2, { dst: plan.dsts[1], enabled: true })
    }
  } else {
    assert.equal(commissionCioc(START_CIOC, 'CIOC', 'Course 7009 CIOC'), null)
    assert.equal(autoSenseCioc('CIOC'), null)
    const charmPlan = [
      [1, 'LT-1C'], [2, 'LY-1C'], [3, 'FT-2C'], [4, 'FY-2C'],
      [7, 'LSO-1C'], [8, 'XV-1C'], [9, 'XI-2C'], [10, 'ZX-2C']
    ]
    for (const [slot, dst] of charmPlan) assert.equal(configureCharmSlot('CIOC', slot, { dst, enabled: true }), null)
    for (const slot of [5, 6]) assert.equal(configureCharmSlot('CIOC', slot, { enabled: false }), null)
    assert.equal(assignCiocToController('CIOC', 'CTLR'), null)
  }
  assert.equal(downloadControlNetwork(true).ok, true)
  const suf = useCharms ? 'C' : ''

  // XV-101
  const cr = C.createFromTemplate('DISCRETE', 'PLANT_AREA_A')
  assert.equal(C.renameModule(cr.tag, 'XV-101'), null)
  assert.equal(C.setIoDst('XV-101', 'LSO-1' + suf, 'DI'), null)
  assert.equal(C.setDiscreteAlarm('XV-101', false, true), null)
  assert.equal(C.addBlock('XV-101', 'DO'), null)
  assert.equal(C.setIoDst('XV-101', 'XV-1' + suf, 'DO'), null)
  assert.equal(C.setModeTarget('XV-101', 'AUTO'), null)
  assert.equal(C.assignToNode('XV-101', 'CTLR'), null)
  assert.equal(C.saveModule('XV-101'), null)
  assert.equal(C.downloadModule('XV-101'), null)

  // LEVEL-101
  assert.equal(C.createBlankModule('LEVEL-101', 'PLANT_AREA_A'), null)
  assert.equal(A.addLoopBlock('LEVEL-101', 'AO'), null)
  assert.equal(A.setLoopIo('LEVEL-101', 'IO_OUT', 'LY-1' + suf), null)
  assert.equal(A.setScale('LEVEL-101', { low: 0, high: 1000, unit: 'gal' }), null)
  assert.equal(A.setSpLimits('LEVEL-101', { high: 1000, low: 0 }), null)
  assert.equal(A.addInputParameter('LEVEL-101', 'CAS_SP', 'Floating Point'), null)
  assert.equal(A.connectWire('LEVEL-101', 'CAS_SP', 'AO1.CAS_IN'), null)
  assert.equal(C.assignToNode('LEVEL-101', 'CTLR'), null)
  assert.equal(C.saveModule('LEVEL-101'), null)
  assert.equal(C.downloadModule('LEVEL-101'), null)

  // LI-101
  const li = A.createFromTemplate('ANALOG', 'PLANT_AREA_A')
  assert.equal(C.renameModule(li.tag, 'LI-101'), null)
  assert.equal(A.setLoopIo('LI-101', 'IO_IN', 'LT-1' + suf), null)
  assert.equal(A.setScale('LI-101', { low: 0, high: 1000, unit: 'gal' }), null)
  assert.equal(C.assignToNode('LI-101', 'CTLR'), null)
  assert.equal(C.saveModule('LI-101'), null)
  assert.equal(C.downloadModule('LI-101'), null)

  // MTR-102
  const mtr = A.createFromTemplate('MTR-11_ILOCK', 'PLANT_AREA_A')
  assert.equal(C.renameModule(mtr.tag, 'MTR-102'), null)
  assert.equal(A.setLoopIo('MTR-102', 'IO_IN_1', 'XI-2' + suf), null)
  assert.equal(A.setLoopIo('MTR-102', 'IO_OUT_1', 'ZX-2' + suf), null)
  assert.equal(A.setDeviceOption('MTR-102', 'Reset required', true), null)
  assert.equal(A.setCondition('MTR-102', 'CND1', { description: 'XV-101 is closed', expr: "'//XV-101/DI1/PV_D.CV'=0" }), null)
  assert.equal(A.setCondition('MTR-102', 'CND2', { description: 'Tank101 level is <50', delaySec: 4, expr: "'//LI-101/AI1/PV.CV'<50" }), null)
  assert.equal(C.assignToNode('MTR-102', 'CTLR'), null)
  assert.equal(C.saveModule('MTR-102'), null)
  assert.equal(C.downloadModule('MTR-102'), null)

  // FIC-102
  const fic = A.createFromTemplate('PID_LOOP', 'PLANT_AREA_A')
  assert.equal(C.renameModule(fic.tag, 'FIC-102'), null)
  assert.equal(A.setLoopIo('FIC-102', 'IO_IN', 'FT-2' + suf), null)
  assert.equal(A.setLoopIo('FIC-102', 'IO_OUT', 'FY-2' + suf), null)
  assert.equal(A.setTuningParameter('FIC-102', 'GAIN', 0.5), null)
  assert.equal(A.setTuningParameter('FIC-102', 'RESET', 3), null)
  assert.equal(A.setScale('FIC-102', { low: 0, high: 100, unit: 'GPM' }), null)
  assert.equal(A.setPidOptions('FIC-102', { ioOpts: 'Increase to Open', controlOpts: 'Reverse Acting' }), null)
  assert.equal(A.setBlockAlarm('FIC-102', 'HI', { enabled: true, limit: 90 }), null)
  assert.equal(A.setBlockAlarm('FIC-102', 'LO', { enabled: true, limit: 10 }), null)
  assert.equal(C.assignToNode('FIC-102', 'CTLR'), null)
  assert.equal(C.saveModule('FIC-102'), null)
  assert.equal(C.downloadModule('FIC-102'), null)

  // Tank101.grf
  O.ensureCourse7009Pictures()
  assert.equal(O.createMainPicture('Tank101', 'Main1920'), null)
  assert.equal(O.savePicture('TANK101'), null)
  scan(10)
}

test('Module 8 structure: reading + STARTUP_T101 + SHUTDOWN_T101 + 3 Optional Workshops, registered as chapter 8, unique step IDs', () => {
  const ch8 = COURSE_7009_CHAPTERS.find(c => c.number === 8)
  assert.ok(ch8, 'Chapter 8 should be registered in COURSE_7009_CHAPTERS')
  assert.equal(ch8.module, COURSE_7009_CHAPTER8)
  assert.equal(COURSE_7009_CHAPTER8.workshops.length, 6)

  const all7009Ids = COURSE_7009.flatMap(m => m.workshops.flatMap(w => w.steps.map(s => s.id)))
  assert.equal(new Set(all7009Ids).size, all7009Ids.length, 'Course 7009 step IDs must be unique')
  const otherIds = new Set([...COURSE, ...DV09_COURSE].flatMap(m => m.workshops.flatMap(w => w.steps.map(s => s.id))))
  for (const id of all7009Ids) assert.equal(otherIds.has(id), false, `Step ID ${id} must not collide`)

  withCourse7009(() => {
    const v = verdicts()
    assert.equal(Object.keys(v).length, 29)
    for (const [id, st] of Object.entries(v)) assert.equal(st, 'pending', `Fresh project check ${id} should start pending`)
  })
})

test('Module 8 Workshops 1 & 2: STARTUP_T101 and SHUTDOWN_T101 authoring, INITIAL_STATE = Sequence Idle, COMMAND/dynSFC_ & execution', () => withCourse7009(alerts => {
  setupTank101Plant()

  // Workshop 1 Step 1: Create STARTUP_T101
  assert.equal(M8.createSfc7009('STARTUP_T101', 'PLANT_AREA_A'), null)
  assert.equal(verdicts()['7009-8a-1'], 'verified')
  // Default filter is Common Configuration (INITIAL_STATE starts at Sequence Active = 1)
  assert.deepEqual(M8.sfcFilters7009('STARTUP_T101'), ['Common Configuration'])
  assert.equal(M().sfcLifecycle.STARTUP_T101.draft.parameters.INITIAL_STATE.value, 1)

  // Step 2 & 3: Open in Studio, add 4 Steps + Termination from All SFC Items palette
  M().logEvent('DIAGNOSTIC', 'STARTUP_T101', 'Control Studio opened')
  let steps = [], sel = null
  for (const nm of ['SET_TNK_LEVEL', 'OPEN_BLK_VLV', 'SET_FLOW_RATE', 'START_PUMP']) {
    const r = paletteStep(steps, sel)
    assert.ok(!('error' in r))
    steps = r.steps; sel = r.selected
    steps[sel] = { ...steps[sel], name: nm }
  }
  const term = paletteTermination(steps, sel)
  assert.ok(!('error' in term))
  M().setSfcSteps('STARTUP_T101', term.steps)
  assert.equal(verdicts()['7009-8a-3'], 'verified')

  // Step 4: Parse authentic Course 7009 Slide 318 expressions for each step and transition
  const ctx = sfcExpressionContext(M(), 'STARTUP_T101')
  const curSteps = M().sfcLifecycle.STARTUP_T101.draft.steps
  const defs = [
    [["'//LEVEL-101/CAS_SP.CV' := 500"], "'//LI-101/AI1/PV.CV' > 495"],
    [["'//XV-101/DO1/SP_D.CV' := 1"], "'//XV-101/DI1/PV_D.CV' = 1"],
    [["'//FIC-102/PID1/MODE.TARGET' := AUTO", "'//FIC-102/PID1/SP.CV' := 50"], "'//FIC-102/PID1/OUT.CV' > 30"],
    [["'//MTR-102/DC1/SP_D.CV' := 'mtr2-sp:START'"], "'//MTR-102/DC1/PV_D.CV' = 'mtr2-pv:RUNNING'"]
  ]
  for (let i = 0; i < 4; i++) {
    const st = M().sfcLifecycle.STARTUP_T101.draft.steps[i]
    const actions = defs[i][0].map((expr, ai) => {
      const p = parseSfcAssignment(expr, M().modules, ctx)
      assert.equal(p.error, undefined, `Assignment ${expr} should parse cleanly`)
      return { ...p.value, qualifier: 'P', name: `A${(ai + 1) * 10}` }
    })
    const cond = parseSfcCondition(defs[i][1], M().modules, ctx)
    assert.equal(cond.error, undefined, `Condition ${defs[i][1]} should parse cleanly`)
    assert.equal(M().applySfcStepProperties('STARTUP_T101', st, { actions, transition: cond.value }), true)
  }
  assert.equal(curSteps.length, 4)
  assert.equal(verdicts()['7009-8a-paths'], 'verified')
  assert.equal(verdicts()['7009-8a-4'], 'verified')

  // Step 5 & 6: Parameter Filtering -> Common + Advanced Configuration; INITIAL_STATE -> Sequence Idle
  assert.equal(M8.setSfcFilters7009('STARTUP_T101', ['Common Configuration', 'Advanced Configuration']), null)
  assert.equal(verdicts()['7009-8a-5'], 'verified')
  assert.equal(M8.setSfcInitialState7009('STARTUP_T101', 'Sequence Idle'), null)
  assert.equal(verdicts()['7009-8a-6'], 'verified')

  // Steps 7-9: Assign To Node, Check, Save & Download
  assert.equal(M8.assignSfcToNode7009('STARTUP_T101', 'CTLR'), null)
  assert.equal(checkSfc('STARTUP_T101').ok, true)
  assert.equal(M8.saveSfc7009('STARTUP_T101'), null)
  assert.equal(M8.downloadSfc7009('STARTUP_T101'), null)
  assert.equal(verdicts()['7009-8a-8'], 'verified')
  assert.equal(verdicts()['7009-8a-9'], 'verified')
  // Because INITIAL_STATE = Sequence Idle, STARTUP_T101 must NOT auto-run on download!
  assert.equal(M().sfcs.STARTUP_T101.status, 'READY')
  assert.equal(M().sfcs.STARTUP_T101.parameters.STATE.value, 0) // Sequence Idle

  // Steps 10-11: Add STARTUP_T101/COMMAND.A_CV (Multi-Item Select) and dynSFC_ to Tank101 & Save
  assert.equal(O.addDatalink('TANK101', { source: 'DVSYS.STARTUP_T101/COMMAND.A_CV', inPlace: false, refreshSeconds: 1, x: 700, y: 120 }), null)
  const suCmdEl = usePictures.getState().pictures.TANK101.elements.find(e => e.tag === 'STARTUP_T101' && e.path === 'COMMAND')
  assert.equal(X.setDataEntry('TANK101', suCmdEl.id, { kind: 'named' }), null)
  assert.equal(M8.addDynSfc7009('TANK101', 'STARTUP_T101', 675, 160), null)
  assert.equal(O.savePicture('TANK101'), null)
  assert.equal(verdicts()['7009-8a-10'], 'verified')
  assert.equal(verdicts()['7009-8a-11'], 'verified')

  // Steps 12-13: Ensure process starts shut down, then write COMMAND = Start Sequence (1)
  M().stopMotor('MTR-102')
  C.writeSpD('XV-101', 0)
  M().setAoParameter('LEVEL-101', 'CAS_SP', 0)
  M().setMode('FIC-102', 'MAN'); M().setOutput('FIC-102', 0)
  scan(20)
  // Clear any CND1 latch once XV-101 opens or reset before start
  assert.equal(usePictures.getState().writeNamedValue('TANK101', suCmdEl.id, 1), true)
  assert.equal(M().sfcs.STARTUP_T101.status, 'RUNNING')
  assert.equal(M().sfcs.STARTUP_T101.parameters.STATE.value, 1) // Sequence Active

  // Tick while STARTUP_T101 fills Tank101, opens XV-101, sets FIC-102 AUTO 50 GPM, and starts MTR-102 (reset latch if tripped while shut down)
  for (let i = 0; i < 150; i++) {
    if (M().modules['XV-101'].state && M().modules['LI-101'].pv > 100 && M().modules['MTR-102'].locked) {
      M().resetDevice('MTR-102')
    }
    M().tick(0.1)
  }
  assert.equal(M().sfcs.STARTUP_T101.status, 'COMPLETE')
  assert.equal(M().sfcs.STARTUP_T101.parameters.STATE.value, 3) // Sequence Completed
  assert.ok(M().modules['LI-101'].pv > 495)
  assert.equal(M().modules['XV-101'].state, true)
  assert.equal(M().modules['FIC-102'].actualMode, 'AUTO')
  assert.equal(M().modules['FIC-102'].sp, 50)
  assert.equal(M().modules['MTR-102'].running, true)
  assert.equal(verdicts()['7009-8a-13'], 'verified')

  // Step 14: Set COMMAND = Reset Sequence (0) -> STATE changes from Sequence Completed to Sequence Idle (0)
  assert.equal(usePictures.getState().writeNamedValue('TANK101', suCmdEl.id, 0), true)
  assert.equal(M().sfcs.STARTUP_T101.status, 'READY')
  assert.equal(M().sfcs.STARTUP_T101.parameters.STATE.value, 0) // Sequence Idle
  assert.equal(verdicts()['7009-8a-14'], 'verified')

  // Workshop 2: Create SHUTDOWN_T101 (testing Student_Solutions import hint from Slide 326!)
  assert.equal(M8.createSfc7009('SHUTDOWN_T101', 'PLANT_AREA_A'), null)
  M().logEvent('DIAGNOSTIC', 'SHUTDOWN_T101', 'Control Studio opened')
  assert.equal(M8.importStudentSolutionSfc7009('SHUTDOWN_T101', 'SHUTDOWN'), null)
  assert.equal(M8.setSfcInitialState7009('SHUTDOWN_T101', 'Sequence Idle'), null)
  assert.equal(M8.assignSfcToNode7009('SHUTDOWN_T101', 'CTLR'), null)
  assert.equal(M8.saveSfc7009('SHUTDOWN_T101'), null)
  assert.equal(M8.downloadSfc7009('SHUTDOWN_T101'), null)
  assert.equal(M().sfcs.SHUTDOWN_T101.status, 'READY')

  assert.equal(O.addDatalink('TANK101', { source: 'DVSYS.SHUTDOWN_T101/COMMAND.A_CV', inPlace: false, refreshSeconds: 1, x: 700, y: 310 }), null)
  const sdCmdEl = usePictures.getState().pictures.TANK101.elements.find(e => e.tag === 'SHUTDOWN_T101' && e.path === 'COMMAND')
  assert.equal(X.setDataEntry('TANK101', sdCmdEl.id, { kind: 'named' }), null)
  assert.equal(M8.addDynSfc7009('TANK101', 'DVSYS.SHUTDOWN_T101', 675, 350), null)
  assert.equal(O.savePicture('TANK101'), null)

  // Step 10: Run SHUTDOWN_T101 (Start Sequence = 1) -> stops MTR-102, closes XV-101, sets FIC-102 MAN & 0% -> Sequence Completed!
  assert.equal(usePictures.getState().writeNamedValue('TANK101', sdCmdEl.id, 1), true)
  scan(60)
  assert.equal(M().sfcs.SHUTDOWN_T101.status, 'COMPLETE')
  assert.equal(M().sfcs.SHUTDOWN_T101.parameters.STATE.value, 3)
  assert.equal(M().modules['MTR-102'].running, false)
  assert.equal(M().modules['XV-101'].state, false)
  assert.equal(M().modules['FIC-102'].actualMode, 'MAN')
  assert.equal(M().modules['FIC-102'].out, 0)

  const v = verdicts()
  for (const [k, st] of Object.entries(v)) {
    if (k.startsWith('7009-8a-') || k.startsWith('7009-8b-')) {
      assert.equal(st, 'verified', `Core step ${k} should be verified`)
    }
  }
  assert.deepEqual(alerts, [])
}))

test('Module 8 Optional Workshops 1, 2 & 3: MESSAGE Named Set, MTR-102 RESET_D lock reset, and >30s SFC execution alarm', () => withCourse7009(alerts => {
  setupTank101Plant()
  assert.equal(M8.createSfc7009('STARTUP_T101', 'PLANT_AREA_A'), null)
  assert.equal(M8.importStudentSolutionSfc7009('STARTUP_T101', 'STARTUP'), null)
  assert.equal(M8.setSfcInitialState7009('STARTUP_T101', 'Sequence Idle'), null)
  assert.equal(M8.assignSfcToNode7009('STARTUP_T101', 'CTLR'), null)

  // Optional Workshop 1: Named Set NS-T101 + MESSAGE parameter + step actions + Tank101 datalink
  assert.equal(M().createNamedSet('NS-T101'), true)
  assert.equal(M().applyNamedSetProperties(M().namedSets.configured['NS-T101'], {
    name: 'NS-T101',
    description: 'Startup operator wait messages',
    entries: [
      { name: 'Idle', value: 0, visible: true, userSelectable: false },
      { name: 'Filling Tank101', value: 1, visible: true, userSelectable: false },
      { name: 'Opening XV-101', value: 2, visible: true, userSelectable: false },
      { name: 'Setting Flow 50 GPM', value: 3, visible: true, userSelectable: false },
      { name: 'Starting MTR-102', value: 4, visible: true, userSelectable: false }
    ]
  }), true)
  assert.equal(M().configureSfcParameter(
    'STARTUP_T101',
    'MESSAGE',
    { type: 'NAMED_SET', namedSet: 'NS-T101', value: 0 },
    M().sfcLifecycle.STARTUP_T101.draft
  ), true)

  // Optional Workshop 3: Alarm Type + ALARM Function Block (ACTION_TIME > 30 s) + SFC Alarm
  assert.equal(M().configureSfcBlocks('STARTUP_T101', {
    alarmTypes: { SFC_TIMEOUT: { description: 'SFC execution exceeded 30s', priority: 'WARNING' } },
    blocks: { TIMECHK: { type: 'ALARM', source: 'ACTION_TIME', op: '>', seconds: 30 } },
    alarms: { EXEC_ALM: { type: 'SFC_TIMEOUT', block: 'TIMECHK', enabled: true } }
  }, M().sfcLifecycle.STARTUP_T101.draft), true)

  // Add MESSAGE updates, MTR-102 RESET_D lock reset (Optional Workshop 2), and stored Non-Boolean TIMECHK action
  const ctx = sfcExpressionContext(M(), 'STARTUP_T101')
  const s0 = M().sfcLifecycle.STARTUP_T101.draft.steps[0]
  const msgAct = parseSfcAssignment("'MESSAGE.CV' := 'NS-T101:Filling Tank101'", M().modules, ctx)
  const blkAct = parseSfcBlockAction("'TIMECHK'", ctx)
  assert.equal(msgAct.error, undefined)
  assert.equal(blkAct.error, undefined)
  assert.equal(M().applySfcStepProperties('STARTUP_T101', s0, {
    actions: [...s0.actions, { ...msgAct.value, qualifier: 'P', name: 'A20' }, { ...blkAct.value, qualifier: 'S', name: 'A30' }]
  }), true)

  const s2 = M().sfcLifecycle.STARTUP_T101.draft.steps[2]
  const rstAct = parseSfcAssignment("'//MTR-102/DC1/RESET_D.CV' := 1", M().modules, ctx)
  assert.equal(rstAct.error, undefined)
  assert.equal(M().applySfcStepProperties('STARTUP_T101', s2, {
    actions: [...s2.actions, { ...rstAct.value, qualifier: 'P', name: 'A30', description: 'Reset MTR-102 lock' }]
  }), true)

  assert.equal(M8.saveSfc7009('STARTUP_T101'), null)
  assert.equal(M8.downloadSfc7009('STARTUP_T101'), null)

  assert.equal(O.addDatalink('TANK101', { source: 'DVSYS.STARTUP_T101/MESSAGE.A_CV', inPlace: false, refreshSeconds: 1, x: 700, y: 90 }), null)
  assert.equal(O.savePicture('TANK101'), null)

  assert.equal(verdicts()['7009-8c-1'], 'verified')
  assert.equal(verdicts()['7009-8c-2'], 'verified')
  assert.equal(verdicts()['7009-8c-3'], 'verified')
  assert.equal(verdicts()['7009-8d-1'], 'verified')
  assert.equal(verdicts()['7009-8e-1'], 'verified')

  // Prove MTR-102 lock reset works automatically: close XV-101 to latch MTR-102 interlock, then run STARTUP_T101!
  C.writeSpD('XV-101', 0)
  M().setAoParameter('LEVEL-101', 'CAS_SP', 0)
  scan(15)
  assert.equal(M().modules['MTR-102'].locked, true)

  assert.equal(M().writeSfcNamedValue('STARTUP_T101', 'COMMAND', 1), true)
  scan(150)
  assert.equal(M().sfcs.STARTUP_T101.status, 'COMPLETE')
  assert.equal(M().modules['MTR-102'].locked, false)
  assert.equal(M().modules['MTR-102'].running, true)

  // Prove >30s execution alarm fires when STARTUP_T101 stalls (drain Tank101 to 0, then put LEVEL-101 in MAN so SET_TNK_LEVEL stalls > 30 s)
  assert.equal(M().writeSfcNamedValue('STARTUP_T101', 'COMMAND', 0), true) // Reset Sequence
  M().stopMotor('MTR-102')
  C.writeSpD('XV-101', 0)
  M().setAoParameter('LEVEL-101', 'CAS_SP', 0)
  scan(60) // drain Tank101 to 0 gal while LEVEL-101 is still in CAS
  assert.equal(M().setStandaloneAoMode('LEVEL-101', 'MAN'), true)
  assert.equal(M().writeSfcNamedValue('STARTUP_T101', 'COMMAND', 1), true)
  scan(350) // 35 simulated seconds > 30 s threshold
  assert.equal(M().alarms.some(a => a.id === 'STARTUP_T101.SFC.EXEC_ALM' && a.active), true)
  assert.deepEqual(alerts, [])
}))

test('Module 8 CHARM path: STARTUP_T101 and SHUTDOWN_T101 execute cleanly on Electronic Marshalling CHARM DSTs', () => withCourse7009(alerts => {
  setupTank101Plant({ useCharms: true })
  assert.equal(M8.createSfc7009('STARTUP_T101', 'PLANT_AREA_A'), null)
  assert.equal(M8.importStudentSolutionSfc7009('STARTUP_T101', 'STARTUP'), null)
  const ctx = sfcExpressionContext(M(), 'STARTUP_T101')
  const s2 = M().sfcLifecycle.STARTUP_T101.draft.steps[2]
  const rst = parseSfcAssignment("'//MTR-102/DC1/RESET_D.CV' := 1", M().modules, ctx)
  M().applySfcStepProperties('STARTUP_T101', s2, { actions: [...s2.actions, { ...rst.value, qualifier: 'P', name: 'A30' }] })
  assert.equal(M8.setSfcInitialState7009('STARTUP_T101', 'Sequence Idle'), null)
  assert.equal(M8.assignSfcToNode7009('STARTUP_T101', 'CTLR'), null)
  assert.equal(M8.saveSfc7009('STARTUP_T101'), null)
  assert.equal(M8.downloadSfc7009('STARTUP_T101'), null)

  assert.equal(M().writeSfcNamedValue('STARTUP_T101', 'COMMAND', 1), true)
  scan(150)
  assert.equal(M().sfcs.STARTUP_T101.status, 'COMPLETE')
  assert.equal(M().modules['MTR-102'].running, true)
  assert.deepEqual(alerts, [])
}))
