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
const { followPictureLink } = require('../src/renderer/src/ui/dv09Operate.ts')
const { getActiveProject, setActiveProject } = require('../src/renderer/src/engine/courseSave.ts')
const { COURSE } = require('../src/renderer/src/engine/workshops.ts')
const { DV09_COURSE } = require('../src/renderer/src/engine/dv09Course.ts')
const { COURSE_7009 } = require('../src/renderer/src/engine/course7009.ts')
const { COURSE_7009_TRAD_PLAN, COURSE_7009_CHARM_PLAN } = require('../src/renderer/src/engine/course7009Ch2Checks.ts')
const { checkCourse7009Ch3 } = require('../src/renderer/src/engine/course7009Ch3Checks.ts')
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
const O = require('../src/renderer/src/engine/dv09Operate.ts')
const { pictureSourcePaths, pictureDiscreteSignal } = require('../src/renderer/src/engine/pictureObjects.ts')

const M = () => useStore.getState()

function withCourse7009(fn) {
  const prevProject = getActiveProject()
  const stores = [useStore, useLibrary, useSecurity, usePictures, useOperate, useDv09Cm, useUi]
  const before = stores.map(s => s.getState())
  const mem = new Map()
  const win = global.window, storage = global.localStorage
  global.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) }
  global.window = { localStorage: global.localStorage, alert: () => {}, confirm: () => true }
  try {
    setActiveProject('7016')
    useSecurity.setState({ currentUser: 'admin', locked: false, lockAssignments: {}, workstation: null })
    assert.equal(openCourse('7009'), true)
    fn()
  } finally {
    setActiveProject(prevProject)
    stores.forEach((s, i) => s.setState(before[i], true))
    if (win === undefined) delete global.window; else global.window = win
    if (storage === undefined) delete global.localStorage; else global.localStorage = storage
  }
}

function setupModule2Traditional() {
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
}

const scan = (n = 6) => {
  useStore.setState({ running: true })
  for (let i = 0; i < n; i++) M().tick(0.1)
}

const verdicts = () => Object.fromEntries(
  checkCourse7009Ch3({
    main: M(),
    security: useSecurity.getState(),
    system: {},
    library: useLibrary.getState(),
    pictures: usePictures.getState().pictures,
    subscribedAreas: useUi.getState().subscribedAreas
  }).map(c => [c.id, c.verdict])
)

test('Module 3 slide 113 – template copy defaults and the 8 Parameter Filtering groups of Class 7009', () => withCourse7009(() => {
  setupModule2Traditional()
  const { tag } = C.createFromTemplate('DISCRETE', 'PLANT_AREA_A')
  // A second copy also opens with only Common configuration ticked, whatever an earlier module used.
  assert.equal(C.setFilters(tag, ['Quick Configuration', 'Common Configuration', 'On-line']), null)
  const second = C.createFromTemplate('DISCRETE', 'PLANT_AREA_A')
  assert.equal(second.tag, 'DISCRETE1')
  assert.deepEqual(useDv09Cm.getState().cms.DISCRETE1.filters, ['Common Configuration'])
  // Every real group is kept (in dialog order); unknown names are dropped.
  assert.equal(C.setFilters(tag, ['On-line', 'Connectors', 'I/O References', 'Advanced Configuration', 'Common Configuration',
    'User-defined 2', 'User-defined 1', 'Quick Configuration', 'Bogus']), null)
  assert.deepEqual(useDv09Cm.getState().cms[tag].filters, [...C.COURSE7009_FILTER_GROUPS])
  // Only Quick config without Common configuration does not satisfy Steps 5-6.
  C.renameModule(tag, 'XV-101')
  C.setFilters('XV-101', ['Quick Configuration'])
  assert.equal(verdicts()['7009-3a-5'], 'pending')
  C.setFilters('XV-101', ['Quick Configuration', 'Common Configuration'])
  assert.equal(verdicts()['7009-3a-5'], 'verified')
  // Step 8 needs both: enabled alone (limit still 1) or limit 0 alone (still disabled) stays pending.
  C.setDiscreteAlarm('XV-101', true, true)
  assert.equal(verdicts()['7009-3a-8'], 'pending')
  C.setDiscreteAlarm('XV-101', false, false)
  assert.equal(verdicts()['7009-3a-8'], 'pending')
  C.setDiscreteAlarm('XV-101', false, true)
  assert.equal(verdicts()['7009-3a-8'], 'verified')
}))

test('Module 3 Workshop 1 – Composite XV-101 (DI1 + DO1): DISCRETE template, filters, LSO-1, alarm on 0, DO1 XV-1, Auto, save/download and on-line closed-loop test', () => withCourse7009(() => {
  setupModule2Traditional()

  // Initially all Module 3 XV-101 checks are pending
  assert.equal(verdicts()['7009-3a-2'], 'pending')

  // Step 2: Drag DISCRETE template to PLANT_AREA_A (slide 113: only Common configuration ticked, DISC_ALM disabled at limit 1)
  const created = C.createFromTemplate('DISCRETE', 'PLANT_AREA_A')
  assert.equal(created.tag, 'DISCRETE')
  assert.deepEqual(useDv09Cm.getState().cms.DISCRETE.filters, ['Common Configuration'])
  assert.equal(M().modules.DISCRETE.alarmOnValue, true)
  assert.equal(M().modules.DISCRETE.alarms.find(a => a.type === 'HI').enabled, false)
  assert.equal(verdicts()['7009-3a-2'], 'verified')
  assert.equal(verdicts()['7009-3a-5'], 'pending')
  assert.equal(verdicts()['7009-3a-8'], 'pending')
  assert.equal(verdicts()['7009-3a-3'], 'pending')

  // Step 3: Rename to XV-101
  assert.equal(C.renameModule('DISCRETE', 'XV-101'), null)
  assert.equal(verdicts()['7009-3a-3'], 'verified')
  assert.equal(verdicts()['7009-3a-4'], 'pending')

  // Step 4: Open in Control Studio
  C.studioOpened('XV-101')
  assert.equal(verdicts()['7009-3a-4'], 'verified')
  assert.equal(verdicts()['7009-3a-5'], 'pending')

  // Steps 5-6: Check Quick Configuration & Common Configuration
  assert.equal(C.setFilters('XV-101', ['Quick Configuration', 'Common Configuration']), null)
  assert.equal(verdicts()['7009-3a-5'], 'verified')

  // Step 7: DI1 IO_IN = LSO-1
  assert.equal(C.setIoDst('XV-101', 'LSO-1', 'DI'), null)
  assert.equal(verdicts()['7009-3a-7'], 'verified')

  // Step 8: Enable DISC_ALM on value 0
  assert.equal(C.setDiscreteAlarm('XV-101', false, true), null)
  assert.equal(verdicts()['7009-3a-8'], 'verified')

  // Step 9: Drag Discrete Output (DO1) onto XV-101 alongside DI1
  assert.equal(C.addBlock('XV-101', 'DO'), null)
  assert.deepEqual(useDv09Cm.getState().cms['XV-101'].blocks.map(b => b.name), ['DI1', 'DO1'])
  assert.equal(verdicts()['7009-3a-9'], 'verified')

  // Step 10: DO1 IO_OUT = XV-1 (rejects DI channel LSO-1)
  assert.match(C.setIoDst('XV-101', 'LSO-1', 'DO'), /Select a named DO channel/)
  assert.equal(C.setIoDst('XV-101', 'XV-1', 'DO'), null)
  assert.equal(verdicts()['7009-3a-10'], 'verified')
  assert.equal(verdicts()['7009-3a-11'], 'pending', 'DO1 starts in Cascade')

  // Step 12 & 13 before Step 11 to prove Cascade refuses SP_D even if downloaded
  assert.equal(C.assignToNode('XV-101', 'CTLR'), null)
  assert.equal(C.setPrimaryDisplay('XV-101', 'Tank101'), null)
  assert.equal(C.saveModule('XV-101'), null)
  assert.equal(verdicts()['7009-3a-14'], 'pending', 'Save requires DO1 modeTarget Auto')
  assert.equal(C.downloadModule('XV-101'), null)
  assert.match(C.writeSpD('XV-101', 1), /MODE target is CAS/)

  // Step 11, 14, 15: Set DO1 MODE target to Auto, Save, Download
  assert.equal(C.setModeTarget('XV-101', 'AUTO'), null)
  assert.equal(verdicts()['7009-3a-11'], 'verified')
  assert.equal(C.saveModule('XV-101'), null)
  assert.equal(verdicts()['7009-3a-14'], 'verified')
  assert.equal(verdicts()['7009-3a-15'], 'pending', 'Changed after earlier download')
  assert.equal(C.downloadModule('XV-101'), null)
  assert.equal(verdicts()['7009-3a-15'], 'verified')

  // Before opening valve: PV_D is 0 -> XV-101 alarm on value 0 is active!
  scan(4)
  assert.equal(M().modules['XV-101'].state, false)
  assert.ok(M().alarms.some(a => a.moduleTag === 'XV-101' && a.active), 'XV-101 alarms when DI1/PV_D is 0')

  // Steps 16-18: On-Line -> DO1/SP_D = 1 -> XV-1 drives LSO-1 -> DI1/PV_D = 1 and alarm clears!
  C.studioOnline('XV-101')
  assert.equal(verdicts()['7009-3a-16'], 'verified')
  assert.equal(verdicts()['7009-3a-17'], 'pending')
  C.studioBlockSelected('XV-101', 'DO1')
  assert.equal(C.writeSpD('XV-101', 1), null)
  scan(6)
  assert.equal(M().modules['XV-101'].doState, true)
  assert.equal(M().modules['XV-101'].state, true)
  assert.equal(M().alarms.some(a => a.moduleTag === 'XV-101' && a.active), false)
  assert.equal(verdicts()['7009-3a-17'], 'verified')
}))

test('Module 3 CHARM path – Composite XV-101 works with CHARM DSTs LSO-1C and XV-1C', () => withCourse7009(() => {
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
  assignCiocToController('CIOC', 'CTLR')
  downloadControlNetwork(true)

  C.createFromTemplate('DISCRETE', 'PLANT_AREA_A')
  C.renameModule('DISCRETE', 'XV-101')
  C.studioOpened('XV-101')
  C.setFilters('XV-101', ['Quick Configuration', 'Common Configuration'])
  assert.equal(C.setIoDst('XV-101', 'LSO-1C', 'DI'), null)
  assert.equal(C.setDiscreteAlarm('XV-101', false, true), null)
  assert.equal(C.addBlock('XV-101', 'DO'), null)
  assert.equal(C.setIoDst('XV-101', 'XV-1C', 'DO'), null)
  assert.equal(C.setModeTarget('XV-101', 'AUTO'), null)
  assert.equal(C.assignToNode('XV-101', 'CTLR'), null)
  assert.equal(C.setPrimaryDisplay('XV-101', 'Tank101'), null)
  assert.equal(C.saveModule('XV-101'), null)
  assert.equal(C.downloadModule('XV-101'), null)
  scan(4)
  C.studioOnline('XV-101')
  assert.equal(C.writeSpD('XV-101', 1), null)
  scan(6)
  assert.equal(M().modules['XV-101'].state, true, 'LSO-1C follows XV-1C through simulated process wiring')
  assert.equal(verdicts()['7009-3a-17'], 'verified')
}))

test('Module 3 Workshops 2–5 – Tank101 (Main1920 + theme color), XV-101 SP_D & PV_D datalinks, Text tools, Valve12 dynamo, Ovw_ref and Run verification', () => withCourse7009(() => {
  setupModule2Traditional()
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
  scan(4)
  C.studioOnline('XV-101')
  C.writeSpD('XV-101', 1)
  scan(6)

  // Verify composite XV-101 exposes both DI1/PV_D and DO1/SP_D to the Operate parameter browser
  const paths = pictureSourcePaths(M().modules['XV-101']).map(p => p.path)
  assert.ok(paths.includes('DI1/PV_D') && paths.includes('DO1/SP_D'))

  // Workshop 2: Creating a New Picture (pp 129-132)
  O.ensureCourse7009Pictures()
  O.logOperate('DeltaV Operate launched')
  O.logOperate('Operate switched to Configure')
  assert.equal(O.createMainPicture('Tank101', 'Main1920'), null)
  assert.equal(O.setBackgroundColor('TANK101', '#d6d9df'), null)
  const tplEl = usePictures.getState().pictures.TANK101.elements.find(e => e.content === O.MAIN_TEMPLATE_TEXT)
  O.deleteElement('TANK101', tplEl.id)
  assert.equal(O.setPictureNavigation('TANK101', 'Ovw_ref.grf', 'alarmList.grf'), null)
  assert.equal(O.savePicture('TANK101'), null)
  for (let i = 1; i <= 7; i++) assert.equal(verdicts()[`7009-3b-${i}`], 'verified')

  // Workshop 3: Adding a Datalink (pp 140-143)
  O.logOperate('Datalink Stamper selected')
  O.logOperate('Expression Builder opened')
  O.logOperate('Browse DeltaV Control Parameters started')
  assert.equal(O.addDatalink('TANK101', { source: 'DVSYS.XV-101/DO1/SP_D.F_CV', inPlace: true, refreshSeconds: 1, x: 260, y: 180 }), null)
  assert.equal(O.addDatalink('TANK101', { source: 'DVSYS.XV-101/DI1/PV_D.F_CV', inPlace: false, refreshSeconds: 1, x: 260, y: 230 }), null)
  const [spLink, pvLink] = usePictures.getState().pictures.TANK101.elements.filter(e => e.type === 'datalink')
  assert.equal(O.setObjectColor('TANK101', spLink.id, '#005596'), true)
  assert.equal(O.setObjectColor('TANK101', pvLink.id, '#1b365d'), true)
  for (let i = 1; i <= 6; i++) assert.equal(verdicts()[`7009-3c-${i}`], 'verified')

  // Workshop 4: Creating Text (pp 147-152)
  assert.equal(O.addText('TANK101', 120, 180, 'XV-101 SP'), null)
  assert.equal(O.addText('TANK101', 120, 230, 'XV-101 PV'), null)
  const texts = usePictures.getState().pictures.TANK101.elements.filter(e => e.type === 'text')
  assert.equal(O.setObjectColor('TANK101', texts[0].id, '#222831'), true)
  assert.equal(O.setTextCaption('TANK101', texts[0].id, 'XV-101 SP_D:', 'Property Window'), true)
  O.logOperate('Text Caption Editor opened')
  assert.equal(O.setTextCaption('TANK101', texts[1].id, 'XV-101 PV_D:', 'Text Caption Editor'), true)
  assert.equal(O.setTextFont('TANK101', texts[0].id, { fontFamily: 'Arial', bold: true, fontSize: 16 }, 'Font dialog'), true)
  assert.equal(O.setTextFont('TANK101', texts[1].id, { fontFamily: 'Arial', bold: true, fontSize: 16 }, 'Toolbox Font'), true)
  for (let i = 1; i <= 6; i++) assert.equal(verdicts()[`7009-3d-${i}`], 'verified')

  // Workshop 5: Adding a Dynamo & Operating/Verifying in Run (pp 156-159)
  O.logOperate('Dynamo set Valves2 opened')
  assert.equal(O.addDynamo('TANK101', 'VALVE12', 420, 200), null)
  assert.equal(O.savePicture('TANK101'), null)
  M().logEvent('DIAGNOSTIC', 'TANK101', 'Picture closed (File > Close)')
  assert.equal(O.setPictureNavigation('OVW_REF', '', 'Tank101'), null)
  assert.equal(O.savePicture('OVW_REF'), null)
  O.logOperate('Window > Close All')
  O.logOperate('Operate switched to Run')
  M().logEvent('DIAGNOSTIC', 'TANK101', 'Picture opened in Run (Open Main Display)')

  // Toggle SP_D to 0 in Run -> DI1/PV_D becomes 0 & XV-101 raises alarm!
  assert.equal(usePictures.getState().writeDiscreteValue('TANK101', spLink.id, false), true)
  scan(6)
  assert.equal(pictureDiscreteSignal(pvLink, M().modules).on, false)
  assert.ok(M().alarms.some(a => a.moduleTag === 'XV-101' && a.active))

  // Toggle SP_D back to 1 in Run -> DI1/PV_D becomes 1!
  assert.equal(usePictures.getState().writeDiscreteValue('TANK101', spLink.id, true), true)
  scan(6)
  assert.equal(pictureDiscreteSignal(pvLink, M().modules).on, true)

  // Previous & Next picture navigation
  followPictureLink('TANK101', 'Previous', 'Ovw_ref.grf')
  followPictureLink('TANK101', 'Next', 'alarmList.grf')

  const v = verdicts()
  for (let i = 1; i <= 9; i++) assert.equal(v[`7009-3e-${i}`], 'verified', `Expected 7009-3e-${i} verified`)
}))

test('Course 7009 Modules 1–3 step IDs are unique and do not collide with 7016 or DV-09', () => {
  const ids7009 = COURSE_7009.flatMap(m => m.workshops).flatMap(w => w.steps).map(s => s.id)
  assert.equal(new Set(ids7009).size, ids7009.length)
  const other = new Set([
    ...COURSE.flatMap(m => m.workshops).flatMap(w => w.steps).map(s => s.id),
    ...DV09_COURSE.flatMap(m => m.workshops).flatMap(w => w.steps).map(s => s.id)
  ])
  assert.deepEqual(ids7009.filter(id => other.has(id)), [])
})
