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
const { useUi } = require('../src/renderer/src/ui/uiStore.ts')
const { openCourse } = require('../src/renderer/src/ui/courseSwitch.ts')
const { getActiveProject, setActiveProject } = require('../src/renderer/src/engine/courseSave.ts')
const { computeDownloadPending } = require('../src/renderer/src/engine/downloadPending.ts')
const { COURSE } = require('../src/renderer/src/engine/workshops.ts')
const { DV09_COURSE } = require('../src/renderer/src/engine/dv09Course.ts')
const { COURSE_7009 } = require('../src/renderer/src/engine/course7009.ts')
const {
  START_CIOC,
  COURSE_7009_START_CONTROLLER,
  assignWorkstationArea,
  recordControllerStatusHelp,
  decommissionToPlaceholder,
  recommissionToPlaceholder,
  commissionCioc,
  autoSenseCioc,
  configureCharmSlot,
  assignCiocToController,
  assignCharmToController,
  browseDeviceTags,
  ciocConfigSignature,
  downloadControlNetwork,
  autoSense7009Controller
} = require('../src/renderer/src/engine/course7009M2.ts')
const { charmController, charmHardwareType } = require('../src/renderer/src/engine/hardware.ts')
const { checkCourse7009Ch2, COURSE_7009_TRAD_PLAN, COURSE_7009_CHARM_PLAN } = require('../src/renderer/src/engine/course7009Ch2Checks.ts')

const M = () => useStore.getState()

function withCourse7009(fn) {
  const prevProject = getActiveProject()
  const stores = [useStore, useLibrary, useSecurity, usePictures, useOperate, useUi]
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

const verdicts = () => Object.fromEntries(
  checkCourse7009Ch2(M().areas, M().hardware, M().eventLog, useUi.getState().subscribedAreas).map(c => [c.id, c.verdict])
)

test('Module 2 Workshop 1 – Defining Plant Areas: create PLANT_AREA_A, PLANT_AREA_B, and assign PLANT_AREA_A to PROPLUS Alarms and Events', () => withCourse7009(() => {
  assert.deepEqual(M().areas, ['AREA_A'])
  assert.deepEqual(M().hardware.workstationAreas, ['AREA_A'])
  assert.equal(verdicts()['7009-2a-1'], 'pending')

  assert.equal(M().createArea('PLANT_AREA_A'), true)
  assert.equal(verdicts()['7009-2a-1'], 'verified')
  assert.equal(verdicts()['7009-2a-2'], 'pending')

  assert.equal(M().createArea('PLANT_AREA_B'), true)
  assert.equal(verdicts()['7009-2a-2'], 'verified')
  assert.equal(verdicts()['7009-2a-3'], 'pending')

  assert.equal(assignWorkstationArea('PLANT_AREA_A'), null)
  assert.deepEqual(M().hardware.workstationAreas, ['AREA_A', 'PLANT_AREA_A'])
  assert.equal(verdicts()['7009-2a-3'], 'verified')
}))

test('Module 2 Workshop 2 – Commissioning the Controller: identify, commission + auto-sense, Help status indicators, identify commissioned, decommission to placeholder, recommission', () => withCourse7009(() => {
  // Step 1: Identify decommissioned controller
  assert.equal(M().identifyController(COURSE_7009_START_CONTROLLER, true), true)
  assert.equal(verdicts()['7009-2c-1'], 'pending')
  assert.equal(M().identifyController(COURSE_7009_START_CONTROLLER, false), true)
  assert.equal(verdicts()['7009-2c-1'], 'verified')

  // Step 2: Commission with Name, Description, networkRedundant & Auto-sense I/O
  assert.equal(M().commissionControllerWithProperties(COURSE_7009_START_CONTROLLER, {
    name: 'CTLR',
    description: 'Course 7009 controller',
    area: null,
    hardwareAlarms: true,
    networkRedundant: true,
    timeSyncIntegrity: false,
    redundant: false
  }), null)
  assert.equal(verdicts()['7009-2c-2'], 'pending', 'Auto-sense is required')
  assert.equal(M().autoSenseController('CTLR'), true)
  assert.equal(verdicts()['7009-2c-2'], 'verified')

  // Step 3: View Status indicators Help
  recordControllerStatusHelp('CTLR')
  assert.equal(verdicts()['7009-2c-3'], 'verified')

  // Step 4: Identify commissioned controller
  assert.equal(M().identifyController('CTLR', true), true)
  assert.equal(M().identifyController('CTLR', false), true)
  assert.equal(verdicts()['7009-2c-4'], 'verified')

  // Step 5: Decommission to placeholder
  assert.equal(decommissionToPlaceholder('CTLR'), null)
  assert.equal(M().hardware.controllers.CTLR, undefined)
  assert.ok(M().hardware.placeholders.CTLR, 'placeholder remains in Control Network')
  assert.ok(M().hardware.controllers[COURSE_7009_START_CONTROLLER], 'hardware returns to Decommissioned Nodes')
  assert.equal(verdicts()['7009-2c-5'], 'verified')
  assert.equal(verdicts()['7009-2c-6'], 'pending')

  // Step 6: Re-commission onto placeholder
  assert.equal(recommissionToPlaceholder(COURSE_7009_START_CONTROLLER, 'CTLR'), null)
  assert.equal(M().hardware.controllers.CTLR.commissioned, true)
  assert.equal(M().hardware.placeholders.CTLR, undefined)
  assert.equal(Object.keys(M().hardware.traditionalCards).length, 4, 'cards remain attached to CTLR')
  assert.equal(verdicts()['7009-2c-6'], 'verified')
}))

test('Module 2 Workshops 3A, 3B & 4 – Traditional DSTs, CHARM DSTs (uniqueness enforced), Control Network Download and Diagnostics', () => withCourse7009(() => {
  M().commissionControllerWithProperties(COURSE_7009_START_CONTROLLER, {
    name: 'CTLR', description: 'Course 7009 controller', area: null, hardwareAlarms: false, networkRedundant: true, timeSyncIntegrity: false, redundant: false
  })
  M().autoSenseController('CTLR')

  // Workshop 3A: Configure Traditional DSTs
  for (const plan of COURSE_7009_TRAD_PLAN) {
    plan.dsts.forEach((dst, idx) => {
      assert.equal(M().configureTraditionalChannel(`CTLR/C0${plan.slot}`, idx + 1, { dst, enabled: true, description: dst }), true)
    })
  }
  const vTrad = verdicts()
  assert.deepEqual([vTrad['7009-2t-1'], vTrad['7009-2t-2'], vTrad['7009-2t-3'], vTrad['7009-2t-4']], ['verified', 'verified', 'verified', 'verified'])

  // Workshop 3B: Commission CIOC, auto-sense CHARMs, enforce no duplicate DST with Traditional I/O, configure LT-1C..ZX-2C, assign to CTLR
  assert.equal(commissionCioc(START_CIOC, 'CIOC', 'CHARMs I/O Card'), null)
  assert.equal(autoSenseCioc('CIOC'), null)
  assert.equal(verdicts()['7009-2m-1'], 'verified')

  // Duplicate DST name against Traditional I/O is rejected (PDF pp 90, 95)
  assert.match(configureCharmSlot('CIOC', 1, { functionality: 'Analog Input 4-20mA', dst: 'LT-1', enabled: true }), /already used on Traditional I\/O/)

  for (const plan of COURSE_7009_CHARM_PLAN) {
    assert.equal(configureCharmSlot('CIOC', plan.slot, {
      functionality: plan.functionality,
      dst: plan.baseDst ? `${plan.baseDst}C` : `CHM1-0${plan.slot}`,
      enabled: plan.enabled
    }), null)
  }
  assert.equal(verdicts()['7009-2m-2'], 'verified')
  assert.equal(verdicts()['7009-2m-3'], 'pending')
  assert.equal(assignCiocToController('CIOC', 'CTLR'), null)
  assert.equal(verdicts()['7009-2m-3'], 'verified')

  // Workshop 4: Download Control Network (Verify required) & Launch Diagnostics after download
  assert.equal(computeDownloadPending().anyController, true)
  M().logEvent('DIAGNOSTIC', 'DeltaV Diagnostics', 'DeltaV Diagnostics launched')
  assert.equal(verdicts()['7009-2d-3'], 'pending', 'Diagnostics before download does not count')

  const unverified = downloadControlNetwork(false)
  assert.equal(unverified.ok, true)
  assert.equal(verdicts()['7009-2d-1'], 'verified')
  assert.equal(verdicts()['7009-2d-2'], 'pending', 'Verify the configuration must be checked')

  const verified = downloadControlNetwork(true)
  assert.equal(verified.ok, true)
  assert.equal(computeDownloadPending().anyController, false, 'all blue triangles are cleared')
  assert.equal(verdicts()['7009-2d-2'], 'verified')
  assert.equal(verdicts()['7009-2d-3'], 'pending')

  M().logEvent('DIAGNOSTIC', 'DeltaV Diagnostics', 'DeltaV Diagnostics launched')
  assert.equal(verdicts()['7009-2d-3'], 'verified')
}))

test('Module 2 CHARM-only path: exact LT-1..ZX-2 CHARM DSTs verify Workshop 3B and Workshop 4 without Traditional DSTs', () => withCourse7009(() => {
  M().commissionControllerWithProperties(COURSE_7009_START_CONTROLLER, {
    name: 'CTLR', description: 'CHARM controller', area: null, hardwareAlarms: false, networkRedundant: true, timeSyncIntegrity: false, redundant: false
  })
  assert.equal(commissionCioc(START_CIOC, 'CIOC', ''), null)
  assert.equal(autoSenseCioc('CIOC'), null)
  for (const plan of COURSE_7009_CHARM_PLAN) {
    assert.equal(configureCharmSlot('CIOC', plan.slot, {
      functionality: plan.functionality,
      dst: plan.baseDst || `CHM1-0${plan.slot}`,
      enabled: plan.enabled
    }), null)
  }
  assert.equal(assignCiocToController('CIOC', 'CTLR'), null)
  assert.equal(downloadControlNetwork(true).ok, true)
  M().logEvent('DIAGNOSTIC', 'DeltaV Diagnostics', 'DeltaV Diagnostics launched')
  const v = verdicts()
  assert.deepEqual([v['7009-2m-1'], v['7009-2m-2'], v['7009-2m-3'], v['7009-2d-1'], v['7009-2d-2'], v['7009-2d-3']],
    ['verified', 'verified', 'verified', 'verified', 'verified', 'verified'])
}))

test('Module 2 CHARM Properties (slide 93): Assign Now assigns one CHARM; dragging the CIOC onto Assigned I/O assigns them all', () => withCourse7009(() => {
  M().commissionControllerWithProperties(COURSE_7009_START_CONTROLLER, {
    name: 'CTLR', description: 'CHARM controller', area: null, hardwareAlarms: false, networkRedundant: true, timeSyncIntegrity: false, redundant: false
  })
  assert.equal(commissionCioc(START_CIOC, 'CIOC', ''), null)
  assert.equal(autoSenseCioc('CIOC'), null)
  assert.equal(configureCharmSlot('CIOC', 1, { functionality: 'Analog Input 4-20mA', dst: 'LT-1', enabled: true }), null)
  const cioc = () => M().hardware.ciocs.CIOC
  assert.equal(downloadControlNetwork(true).ok, true)
  assert.equal(computeDownloadPending().controller('CTLR'), false, 'nothing pending after the download')

  assert.equal(assignCharmToController('CIOC', 1, 'CTLR'), null)
  assert.equal(cioc().assignedController, null, 'the CIOC itself stays unassigned')
  assert.deepEqual(cioc().charms.slice(0, 2).map(ch => charmController(cioc(), ch)), ['CTLR', null])
  assert.deepEqual(M().hardware.traditionalCards['CTLR/CHARM_CIOC_AI'].channels.map(ch => ch.dst), ['LT-1'], 'only the assigned CHARM reaches CTLR')
  assert.equal(computeDownloadPending().controller('CTLR'), true, 'the newly assigned CHARM needs a controller download')
  assert.equal(verdicts()['7009-2m-3'], 'pending', 'the other enabled CHARMs are still unassigned')

  for (const ch of cioc().charms.filter(c => c.enabled && c.slot !== 1)) assert.equal(assignCharmToController('CIOC', ch.slot, 'CTLR'), null)
  assert.equal(verdicts()['7009-2m-3'], 'verified', 'Assign Now on every enabled CHARM completes Step 3')

  assert.equal(assignCiocToController('CIOC', 'CTLR'), null)
  assert.equal(cioc().assignedController, 'CTLR')
  assert.ok(cioc().charms.every(ch => ch.assignedController === undefined && charmController(cioc(), ch) === 'CTLR'), 'assigning the CIOC assigns all of its CHARMs')
  assert.equal(verdicts()['7009-2m-3'], 'verified')
}))

test('Module 2 CHARM Properties (slide 93): installed hardware type, functionality per type, Modified by, Browse lists and unchanged download signature', () => withCourse7009(() => {
  M().commissionControllerWithProperties(COURSE_7009_START_CONTROLLER, {
    name: 'CTLR', description: 'CHARM controller', area: null, hardwareAlarms: false, networkRedundant: true, timeSyncIntegrity: false, redundant: false
  })
  assert.equal(commissionCioc(START_CIOC, 'CIOC', ''), null)
  assert.equal(autoSenseCioc('CIOC'), null)
  const cioc = () => M().hardware.ciocs.CIOC
  const charm = n => cioc().charms.find(c => c.slot === n)
  assert.deepEqual([1, 2, 5, 7, 8].map(n => charmHardwareType(cioc(), charm(n))), [
    'AI 4-20 mA HART CHARM', 'AO 4-20 mA HART CHARM', 'AI 4-20 mA HART CHARM', 'DI 24V DC Low-Side Sense (Dry Contact) CHARM', 'DO 24V DC High-Side CHARM'
  ])
  assert.equal(charm(1).modifiedBy, 'ADMIN')

  assert.match(configureCharmSlot('CIOC', 1, { hardwareType: 'DO 24V DC High-Side CHARM', functionality: 'Analog Input 4-20mA' }), /not a CHARM functionality/)
  assert.equal(configureCharmSlot('CIOC', 1, { hardwareType: 'AI 4-20 mA HART CHARM', functionality: 'Analog Input 4-20mA', dst: 'LT-1', enabled: true, wiringDiagram: 'TWD-101' }), null)
  assert.equal(charm(1).hardwareType, undefined, 'the installed CHARM type is not stored as an override')
  assert.equal(charm(1).wiringDiagram, 'TWD-101')

  const legacy = { ...cioc(), charms: cioc().charms.map(({ slot, functionality, dst, enabled, description, cablingId }) => ({ slot, functionality, dst, enabled, description, cablingId })) }
  assert.equal(ciocConfigSignature(legacy), JSON.stringify({ assigned: legacy.assignedController, sensed: legacy.charmsSensed,
    charms: legacy.charms.map(c => [c.slot, c.functionality, c.dst, c.enabled, c.description, c.cablingId]) }), 'saved projects keep their downloaded signature')

  assert.ok(browseDeviceTags(M().hardware, 'all').some(r => r.name === 'LT-1' && r.channel === 'CIOC/CHM1-01'))
  assert.deepEqual(browseDeviceTags(M().hardware, 'unassigned'), [])
  useStore.setState(s => ({ hardware: { ...s.hardware, analogBindings: { ...(s.hardware.analogBindings ?? {}), 'LI-201': { input: 'XI-3' } } } }))
  assert.deepEqual(browseDeviceTags(M().hardware, 'unassigned'), [{ name: 'XI-3', channel: '' }], 'an I/O reference no channel carries is unassigned')
}))

test('Module 2 auto-sense (slide 89): unconfigured channels get the last 16 characters of <controller>Cxx CHyy as Device Tag and the channel type as Description', () => withCourse7009(() => {
  assert.equal(M().commissionControllerWithProperties(COURSE_7009_START_CONTROLLER, {
    name: 'CTLR-DEMO1', description: '', area: null, hardwareAlarms: false, networkRedundant: true, timeSyncIntegrity: false, redundant: false
  }), null)
  assert.equal(autoSense7009Controller('CTLR-DEMO1'), true)
  const c01 = Object.values(M().hardware.traditionalCards).find(c => c.controllerTag === 'CTLR-DEMO1' && c.slot === 1)
  assert.equal(c01.channels[1].dst, 'TLR-DEMO1C01CH02', 'as DeltaV names CTLR-DEMO1 C01 CH02')
  assert.equal(c01.channels[1].description, 'Analog Input Channel')
}))

test('Course 7009 Module 1 + Module 2 step IDs are unique and do not collide with 7016 or DV-09', () => {
  const ids7009 = COURSE_7009.flatMap(m => m.workshops).flatMap(w => w.steps).map(s => s.id)
  assert.equal(new Set(ids7009).size, ids7009.length)
  const other = new Set([
    ...COURSE.flatMap(m => m.workshops).flatMap(w => w.steps).map(s => s.id),
    ...DV09_COURSE.flatMap(m => m.workshops).flatMap(w => w.steps).map(s => s.id)
  ])
  assert.deepEqual(ids7009.filter(id => other.has(id)), [])
  const checkIds = checkCourse7009Ch2([], { controllers: {}, carriers: {}, baseplates: {} }, [], null).map(c => c.id)
  assert.deepEqual(checkIds.filter(id => !ids7009.includes(id)), [])
})
