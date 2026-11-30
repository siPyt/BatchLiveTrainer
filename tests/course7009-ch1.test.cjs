const assert = require('node:assert/strict')
const fs = require('node:fs')
const test = require('node:test')
const ts = require('typescript')
const React = require('react')
const { renderToStaticMarkup } = require('react-dom/server')

for (const ext of ['.ts', '.tsx']) require.extensions[ext] = (module, filename) => {
  module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX }
  }).outputText, filename)
}

const storeMod = require('../src/renderer/src/engine/store.ts')
const uiMod = require('../src/renderer/src/ui/uiStore.ts')
const secMod = require('../src/renderer/src/engine/security.ts')
const { useStore } = storeMod
const { useUi } = uiMod
const { useSecurity } = secMod
const { useLibrary } = require('../src/renderer/src/engine/libraryStore.ts')
const { usePictures } = require('../src/renderer/src/engine/pictureStore.ts')
const { useOperate, DELTAV_PIC } = require('../src/renderer/src/engine/dv09Operate.ts')
const { openCourse } = require('../src/renderer/src/ui/courseSwitch.ts')
const { getActiveProject, setActiveProject } = require('../src/renderer/src/engine/courseSave.ts')
const { COURSES } = require('../src/renderer/src/ui/courses.ts')
const { COURSE } = require('../src/renderer/src/engine/workshops.ts')
const { DV09_COURSE } = require('../src/renderer/src/engine/dv09Course.ts')
const { COURSE_7009 } = require('../src/renderer/src/engine/course7009.ts')
const { checkCourse7009Ch1 } = require('../src/renderer/src/engine/course7009Ch1Checks.ts')
const { FlexLockOverlay, useFlexLockUi } = require('../src/renderer/src/components/FlexLockOverlay.tsx')

function withCourse7009(fn) {
  const prevProject = getActiveProject()
  const stores = [useStore, useLibrary, useSecurity, usePictures, useOperate, useUi, useFlexLockUi]
  const before = stores.map(s => s.getState())
  const mem = new Map()
  const win = global.window, storage = global.localStorage
  global.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) }
  global.window = { localStorage: global.localStorage, alert: () => {}, confirm: () => true }
  try {
    setActiveProject('7016')
    useSecurity.setState({ currentUser: 'admin', locked: false, lockAssignments: {}, workstation: null })
    assert.equal(openCourse('7009'), true)
    fn(mem)
  } finally {
    setActiveProject(prevProject)
    stores.forEach((s, i) => s.setState(before[i], true))
    if (win === undefined) delete global.window; else global.window = win
    if (storage === undefined) delete global.localStorage; else global.localStorage = storage
  }
}

const verdicts = () => Object.fromEntries(checkCourse7009Ch1(useStore.getState().eventLog, usePictures.getState().pictures).map(c => [c.id, c.verdict]))

test('Class 7009 is registered as built and installs DV_School with AREA_A, CTLR-02F896 and default DeltaV.grf', () => withCourse7009(() => {
  assert.deepEqual(COURSES.find(c => c.id === '7009'), { id: '7009', built: true })
  assert.equal(useUi.getState().course, '7009')
  assert.deepEqual(useStore.getState().areas, ['AREA_A'])
  assert.deepEqual(Object.keys(useStore.getState().hardware.controllers), ['CTLR-02F896'])
  assert.equal(useStore.getState().hardware.controllers['CTLR-02F896'].commissioned, false)
  assert.ok(usePictures.getState().pictures[DELTAV_PIC], 'DeltaV.grf ships as the default picture')
  assert.equal(useOperate.getState().active, DELTAV_PIC)
  assert.deepEqual(Object.values(verdicts()).filter(v => v === 'verified'), [], 'fresh project starts with all checks pending')
}))

test('Course 7009 Chapter 1 workshop: admin123 logon, FlexLock options & Windows Desktop, and launching Explorer, Studio, Operate and Diagnostics', () => withCourse7009(() => {
  // Windows Desktop before DeltaV Logon does not satisfy Step 6
  useStore.getState().logEvent('SECURITY', 'FlexLock', 'FlexLock Windows Desktop selected')
  assert.equal(verdicts()['7009-1a-6'], 'pending')

  // Step 4: Log on as admin123 / admin123
  assert.equal(useSecurity.getState().loginStatus('admin123', 'wrong'), 'bad')
  assert.equal(useSecurity.getState().loginStatus('admin123', 'admin123'), 'ok')
  useSecurity.getState().lockWorkstation()
  assert.equal(useSecurity.getState().login('admin123', 'admin123'), true)
  useStore.getState().logEvent('SECURITY', 'admin123', 'User logged on')
  assert.equal(verdicts()['7009-1a-4'], 'verified')
  assert.equal(verdicts()['7009-1a-6'], 'pending', 'Windows Desktop must occur after admin123 logon')

  // Step 5: Left-click upper-left corner of FlexLock
  useStore.getState().logEvent('SECURITY', 'FlexLock', 'FlexLock options menu opened')
  assert.equal(verdicts()['7009-1a-5'], 'verified')

  // Step 6: Click Windows Desktop in FlexLock
  useStore.getState().logEvent('SECURITY', 'FlexLock', 'FlexLock Windows Desktop selected')
  assert.equal(verdicts()['7009-1a-6'], 'verified')

  // Step 7: Launch DeltaV Explorer, Control Studio, DeltaV Operate and DeltaV Diagnostics
  useStore.getState().logEvent('DIAGNOSTIC', 'DeltaV Explorer', 'DeltaV Explorer launched')
  assert.equal(verdicts()['7009-1a-7'], 'verified')
  useStore.getState().logEvent('DIAGNOSTIC', 'DeltaV Control Studio', 'DeltaV Control Studio launched')
  assert.equal(verdicts()['7009-1a-8'], 'verified')
  useStore.getState().logEvent('DIAGNOSTIC', 'DeltaV Operate', 'DeltaV Operate launched')
  assert.equal(verdicts()['7009-1a-9'], 'verified')
  useStore.getState().logEvent('DIAGNOSTIC', 'DeltaV Diagnostics', 'DeltaV Diagnostics launched')
  assert.equal(verdicts()['7009-1a-10'], 'verified')
}))

test('Course 7009 FlexLock renders both the FlexLock environment bar and DeltaV Logon when locked', () => withCourse7009(() => {
  useSecurity.getState().lockWorkstation()
  const hooks = [
    test.mock.method(storeMod, 'useStore', sel => sel(useStore.getState())),
    test.mock.method(uiMod, 'useUi', sel => sel(useUi.getState())),
    test.mock.method(secMod, 'useSecurity', sel => sel(useSecurity.getState()))
  ]
  try {
    const html = renderToStaticMarkup(React.createElement(FlexLockOverlay))
    assert.match(html, /aria-label="FlexLock"/)
    assert.match(html, /aria-label="FlexLock system menu"/)
    assert.match(html, /Windows Desktop/)
    assert.match(html, /DeltaV Desktop/)
    assert.match(html, /DeltaV Operate/)
    assert.match(html, /DeltaV Live/)
    assert.match(html, /aria-label="DeltaV Logon"/)
  } finally {
    hooks.forEach(h => h.mock.restore())
  }
}))

test('Course 7009 step IDs are unique and do not collide with 7016 or DV-09', () => {
  const ids7009 = COURSE_7009.flatMap(m => m.workshops).flatMap(w => w.steps).map(s => s.id)
  assert.equal(new Set(ids7009).size, ids7009.length)
  const other = new Set([
    ...COURSE.flatMap(m => m.workshops).flatMap(w => w.steps).map(s => s.id),
    ...DV09_COURSE.flatMap(m => m.workshops).flatMap(w => w.steps).map(s => s.id)
  ])
  assert.deepEqual(ids7009.filter(id => other.has(id)), [])
  const checkIds = checkCourse7009Ch1([], {}).map(c => c.id)
  assert.deepEqual(checkIds.filter(id => !ids7009.includes(id)), [])
})
