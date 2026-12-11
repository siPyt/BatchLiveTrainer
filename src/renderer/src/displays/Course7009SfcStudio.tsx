import { useEffect, useState, type MouseEvent as ReactMouseEvent } from 'react'
import { useStore } from '../engine/store'
import { useUi } from '../ui/uiStore'
import { useLibrary } from '../engine/libraryStore'
import { sfcDraftDirty, sfcEditorDefinition } from '../engine/sfcLifecycle'
import { assignmentExpression } from '../engine/sfcExpressions'
import { deleteStepHealing } from '../engine/sfcGraph'
import { checkSfc, dv09ExpressionText, goEdit, goOnline, isUntitled, paletteStep, paletteTermination, paletteTransition } from '../engine/dv09Sfc'
import type { SfcStep } from '../engine/sfc'
import { SfcChart } from './SfcDisplay'
import { SfcPropertiesDialog, type SfcPropertiesTarget } from '../components/SfcPropertiesDialog'
import { SfcModuleProperties } from '../components/SfcLifecycleControls'
import { SfcBlockAlarmControls } from '../components/SfcBlockAlarmControls'
import { Dv09ParamDialog, Dv09RenameDialog, Dv09SaveAsDialog, Dv09StudioNewDialog } from '../components/Dv09SfcUi'
import { SimulatorDialog } from '../components/SimulatorDialog'
import { DvRobot, W10MessageBox, W10PickDialog } from '../components/W10Dialogs'
import { RibbonGlyph } from '../components/StudioRibbonIcons'
import { PaneResizer, usePersistentSize } from '../components/PaneResizer'
import { Cs7ParameterView, ErrorBox, FilterDialog, NOT_IN_WORKSHOP, ParamSheet, type Cs7ParamRow } from './Course7009ControlStudio'
import {
  assignSfcToNode7009, BUILTIN_SFC_PARAM_GROUPS, downloadSfc7009, ensureSfcSystemNamedSets7009,
  importStudentSolutionSfc7009, saveSfc7009, setSfcFilters7009, setSfcInitialState7009, sfcFilters7009, useCourse7009Sfc
} from '../engine/course7009M8'

// Course 7009 Module 8 (Sequential Function Charts, PDF pp. 295–331):
// Authentic DeltaV v15 Control Studio SFC editor for Class 7009 (STARTUP_T101, SHUTDOWN_T101).

const DND_SFC_ITEM = 'application/x-cs7-sfc-item'

const SFC_PALETTE: {
  id: 'inputParameter' | 'readParameter' | 'writeParameter' | 'outputParameter' | 'sequence' | 'step' | 'termination' | 'transition'
  label: string
  enabled: boolean
  note: string
}[] = [
  { id: 'inputParameter', label: 'Input Parameter', enabled: false, note: 'Add module parameters in the Parameter View (right-click > Add... or Module Parameter)' },
  { id: 'readParameter', label: 'Internal Read Parameter', enabled: false, note: NOT_IN_WORKSHOP },
  { id: 'writeParameter', label: 'Internal Write Parameter', enabled: false, note: NOT_IN_WORKSHOP },
  { id: 'outputParameter', label: 'Output Parameter', enabled: false, note: NOT_IN_WORKSHOP },
  { id: 'sequence', label: 'Sequence', enabled: false, note: NOT_IN_WORKSHOP },
  { id: 'step', label: 'Step', enabled: true, note: 'Drag or double-click to add a Step (with Transition)' },
  { id: 'termination', label: 'Termination', enabled: true, note: 'Drag or double-click to add a Termination after the selected step' },
  { id: 'transition', label: 'Transition', enabled: true, note: 'Drag or double-click to add a divergent Transition branch after the selected step' }
]

type Tab = 'File' | 'Home' | 'Diagram' | 'View' | 'Settings' | 'On-Line'

type Dialog =
  | { t: 'new' }
  | { t: 'saveAs' }
  | { t: 'filter' }
  | { t: 'assign' }
  | { t: 'props' }
  | { t: 'download' }
  | { t: 'alarm' }
  | { t: 'initialState' }
  | { t: 'onlineCommand' }
  | { t: 'importSolution' }
  | { t: 'check'; ok: boolean; text: string }
  | { t: 'msg'; text: string }

interface Menu {
  x: number
  y: number
  kind: 'step' | 'transition' | 'action' | 'actionBlank' | 'param' | 'paramBlank'
  index?: number
  param?: string
  alternate?: number
}

export function Course7009SfcStudio({ name }: { name: string }): JSX.Element {
  const runtime = useStore(s => s.sfcs[name])
  const lifecycle = useStore(s => s.sfcLifecycle[name])
  const modules = useStore(s => s.modules)
  const sets = useStore(s => s.namedSets.configured)
  const libCtl = useLibrary(s => s.assignments[name])
  useCourse7009Sfc(s => s.filtersBySfc[name])
  useStore(s => s.rev)

  const [tab, setTab] = useState<Tab>('Home')
  const [selected, setSelected] = useState<number | null>(null)
  const [selectedAction, setSelectedAction] = useState<number | null>(null)
  const [selectedParam, setSelectedParam] = useState<string | null>(null)
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [properties, setProperties] = useState<SfcPropertiesTarget | null>(null)
  const [rename, setRename] = useState<{ kind: 'step' | 'action'; index: number } | null>(null)
  const [paramEdit, setParamEdit] = useState<string | null | undefined>(undefined)
  const [menu, setMenu] = useState<Menu | null>(null)
  const [dropping, setDropping] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [panes, setPanes] = useState({ hierarchy: true, parameter: true, action: true, palette: true })
  const [actionHeight, setActionHeight] = usePersistentSize('cs7sfc.actionHeight', 148)

  useEffect(() => {
    ensureSfcSystemNamedSets7009()
    useStore.getState().logEvent('DIAGNOSTIC', name, 'Control Studio opened')
  }, [name])

  useEffect(() => {
    const close = (ev: MouseEvent): void => {
      if (!(ev.target instanceof Element) || !ev.target.closest('.ctx-menu')) setMenu(null)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])

  const sfc = runtime ? sfcEditorDefinition(runtime, lifecycle) : undefined
  const online = !!lifecycle?.online
  const editable = !!lifecycle && !online && (runtime?.status === 'READY' || runtime?.status === 'COMPLETE')
  const draftSteps = sfc?.steps ?? []
  const step = selected !== null && selected < draftSteps.length ? draftSteps[selected] : undefined

  useEffect(() => {
    if (selected !== null && selected >= draftSteps.length) setSelected(null)
  }, [selected, draftSteps.length])

  if (!runtime || !sfc || !lifecycle) {
    return (
      <div className="display studio cs7">
        <div className="exp-empty">{name} is not a Class 7009 control module SFC.</div>
      </div>
    )
  }

  const show = (text: string): void => setDialog({ t: 'msg', text })
  const filters = sfcFilters7009(name)
  const assignedCtl = lifecycle.draft.controllerTag || libCtl || ''

  const save = (): void => {
    if (online) { show('Switch to Edit mode (Diagram Mode > Edit) before saving changes.'); return }
    if (isUntitled(name)) { setDialog({ t: 'saveAs' }); return }
    const e = saveSfc7009(name)
    if (e) show(e)
  }

  const setOnlineMode = (wantOnline: boolean): void => {
    if (wantOnline) {
      if (!lifecycle.deployed) { show(`Download ${name} to a controller before entering On-Line mode.`); return }
      const e = goOnline(name)
      if (e) { show(e); return }
      setSelected(null)
      setTab('On-Line')
    } else {
      goEdit(name)
      setTab('Home')
    }
  }

  const applyPalette = (itemId: string): void => {
    if (!editable) { show('Switch to Edit mode (Diagram Mode > Edit) before modifying the SFC diagram.'); return }
    const res =
      itemId === 'step' ? paletteStep(draftSteps, selected) :
      itemId === 'transition' ? paletteTransition(draftSteps, selected) :
      itemId === 'termination' ? paletteTermination(draftSteps, selected) :
      { error: 'This palette item is not used in this workshop.' }
    if ('error' in res) { show(res.error); return }
    useStore.getState().setSfcSteps(name, res.steps)
    setSelected(res.selected)
  }

  const deleteStepAt = (idx: number): void => {
    if (!editable) { show('Switch to Edit mode before deleting a step.'); return }
    const target = draftSteps[idx]
    if (!target) return
    const res = deleteStepHealing(draftSteps, target.id)
    if ('error' in res) { show(res.error); return }
    useStore.getState().setSfcSteps(name, res.steps)
    setSelected(null)
  }

  const deleteActionAt = (idx: number): void => {
    if (!editable || !step) { show('Select a step in Edit mode first.'); return }
    if (!useStore.getState().applySfcStepProperties(name, step, { actions: step.actions.filter((_, i) => i !== idx) })) {
      show('The action could not be deleted.')
    }
    setSelectedAction(null)
  }

  const doCheck = (): void => {
    const res = checkSfc(name)
    setDialog({ t: 'check', ok: res.ok, text: res.text })
  }

  // Build Parameter View rows for SFC module parameters (and active step parameters when a step is selected, keeping filtered module parameters accessible)
  const draftParams = lifecycle.draft.parameters ?? {}
  const liveParams = runtime.parameters ?? draftParams
  const paramLabel = (p: NonNullable<typeof draftParams>[string] | undefined): string => {
    if (!p) return ''
    if (p.type === 'BOOLEAN') return p.value ? 'True' : 'False'
    return sets[p.namedSet]?.entries.find(e => e.value === p.value)?.name ?? String(p.value)
  }

  const moduleParamNames = Object.keys({ ...draftParams, ...liveParams }).sort()
  const moduleRows: Cs7ParamRow[] = moduleParamNames.map(pName => ({
    name: pName,
    groups: BUILTIN_SFC_PARAM_GROUPS[pName] ?? ['Quick Configuration', 'Common Configuration', 'On-line'],
    edit: paramLabel(draftParams[pName]),
    live: paramLabel(liveParams[pName]),
    status: 'GoodNonCascade:NonSpecific:NotLimited'
  }))

  const stepRows: Cs7ParamRow[] = step
    ? [
        { name: 'ACTIVE', groups: ['Common Configuration', 'On-line'], edit: 'False', live: online && runtime.status === 'RUNNING' && runtime.active === selected ? 'True' : 'False' },
        { name: 'CONFIRM_FAIL', groups: ['Common Configuration', 'On-line'], edit: 'False', live: 'False' },
        { name: 'DISABLED', groups: ['Advanced Configuration'], edit: 'False', live: 'False' },
        { name: 'ERROR', groups: ['Common Configuration', 'On-line'], edit: 'False', live: 'False' },
        { name: 'FAILED_CONFIRMS', groups: ['Advanced Configuration', 'On-line'], edit: '0', live: '0' },
        { name: 'PENDING_CONFIRMS', groups: ['Advanced Configuration', 'On-line'], edit: '0', live: '0' },
        { name: 'RERROR', groups: ['Common Configuration', 'On-line'], edit: 'False', live: 'False' },
        { name: 'TIME', groups: ['Common Configuration', 'On-line'], edit: '0', live: online && runtime.status === 'RUNNING' && runtime.active === selected ? runtime.elapsed.toFixed(1) : '0' }
      ]
    : []

  const paramRows: Cs7ParamRow[] = selected === null ? moduleRows : stepRows

  const openParam = (pName: string): void => {
    if (selected !== null && !Object.hasOwn(draftParams, pName)) {
      show(`${step?.name ?? 'Step'}/${pName} is a read-only step execution parameter. Select ${name} at the top of Hierarchy View to edit module parameters such as INITIAL_STATE.`)
      return
    }
    if (online) {
      if (pName === 'COMMAND') setDialog({ t: 'onlineCommand' })
      else show(`${pName} cannot be modified in On-Line mode (COMMAND may be changed online; switch to Edit mode for configuration parameters).`)
      return
    }
    if (pName === 'INITIAL_STATE') setDialog({ t: 'initialState' })
    else if (pName === 'COMMAND') show('Note (Slide 313): COMMAND may only be changed online (in On-Line mode or from a DeltaV Operate datalink).')
    else if (pName === 'STATE') show('STATE ($sfc_states) is a read-only operating parameter reflecting the current state of the SFC.')
    else setParamEdit(pName)
  }

  const actionTextOf = (idx: number): string => {
    const a = step?.actions[idx]
    return a ? dv09ExpressionText(assignmentExpression(a, modules[a.tag]), modules, sets) : ''
  }

  const actionTypeLabel = (kind: string): string =>
    kind === 'boolean' ? 'Boolean' : kind === 'block' ? 'Non-Boolean' : 'Assignment'

  const QUAL_LABELS: Record<string, string> = {
    N: 'N Non-Stored', R: 'R Reset', L: 'L Time Limited', D: 'D Delayed', P: 'P Pulse',
    S: 'S Set (Stored)', SD: 'SD Stored and Delayed', DS: 'DS Delayed and Stored', SL: 'SL Stored and Time Limited'
  }

  const stateName = paramLabel(liveParams.STATE) || (runtime.status === 'RUNNING' ? 'Sequence Active' : runtime.status === 'COMPLETE' ? 'Sequence Completed' : 'Sequence Idle')
  const title = online
    ? `[${sfc.area}/${name} [On-Line Mode] ${stateName}] - Control Studio`
    : `[${sfc.area}/${name}] - Control Studio`

  const ctx = (ev: ReactMouseEvent, next: Omit<Menu, 'x' | 'y'>): void => {
    ev.preventDefault()
    ev.stopPropagation()
    setMenu({ x: Math.min(ev.clientX, window.innerWidth - 220), y: Math.min(ev.clientY, window.innerHeight - 220), ...next })
  }

  const tabs: Tab[] = online ? ['File', 'On-Line', 'Home', 'Diagram', 'View', 'Settings'] : ['File', 'Home', 'Diagram', 'View', 'Settings']

  return (
    <div className="display studio cs7" data-course7009-sfc-studio={name} onClick={() => setMenu(null)}>
      <div className="cs7-titlebar">
        <div className="cs7-qat" role="toolbar" aria-label="Quick Access Toolbar">
          <span className="cs7-appicon" aria-hidden="true"><i /><i /><i /></span>
          <button type="button" className="cs7-qat-btn" aria-label="Save" title="Save" disabled={online} onClick={save}>
            <RibbonGlyph name="save" size={14} />
          </button>
        </div>
        <div className="cs7-title">{title}</div>
        <div className="cs7-winbtns" aria-hidden="true"><span>─</span><span>□</span><span>✕</span></div>
      </div>

      <div className="cs7-tabs" role="tablist">
        {tabs.map(t => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            className={'cs7-tab' + (t === 'File' ? ' file' : '') + (tab === t ? ' on' : '')}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </div>

      <div className="cs7-ribbon" role="toolbar" aria-label={`${tab} ribbon`}>
        {tab === 'File' && (
          <>
            <SfcRGroup label="Create">
              <SfcRBtn glyph="new" label="New..." onClick={() => setDialog({ t: 'new' })} />
              <SfcRBtn
                glyph="generic"
                label="Import Solution"
                onClick={() => (editable ? setDialog({ t: 'importSolution' }) : show('Switch to Edit mode before importing a Student_Solutions SFC.'))}
              />
            </SfcRGroup>
            <SfcRGroup label="Save">
              <SfcRBtn glyph="save" label="Save" off={online ? 'Switch to Edit mode first' : undefined} onClick={save} />
            </SfcRGroup>
            <SfcRGroup label="Module">
              <SfcRBtn glyph="download" label="Download" onClick={() => setDialog({ t: 'download' })} />
            </SfcRGroup>
          </>
        )}

        {tab === 'Home' && (
          <>
            <SfcRGroup label="Module">
              <SfcRBtn glyph="download" label="Download" onClick={() => setDialog({ t: 'download' })} />
              <SfcRBtn glyph="assign" label="Assign To Node" off={online ? 'Switch to Edit mode first' : undefined} onClick={() => setDialog({ t: 'assign' })} />
              <SfcRBtn glyph="properties" label="Properties" off={online ? 'Switch to Edit mode first' : undefined} onClick={() => setDialog({ t: 'props' })} />
            </SfcRGroup>
            <SfcRGroup label="Insert">
              <SfcRBtn
                glyph="moduleParameter"
                label="Module Parameter"
                off={online ? 'Switch to Edit mode first' : undefined}
                onClick={() => { setSelected(null); setParamEdit(null) }}
              />
              <SfcRBtn
                glyph="stateItem"
                label="Step Action"
                off={online ? 'Switch to Edit mode first' : !step ? 'Select a step on the SFC diagram first' : undefined}
                onClick={() => step && setProperties({ kind: 'action', step, index: null })}
              />
            </SfcRGroup>
            <SfcRGroup label="Alarms">
              <SfcRBtn glyph="alarm" label="Alarm" off={online ? 'Switch to Edit mode first' : undefined} onClick={() => setDialog({ t: 'alarm' })} />
            </SfcRGroup>
            <SfcRGroup label="Diagram Mode">
              <SfcRBtn glyph="onlineDebug" label="On-Line" active={online} onClick={() => setOnlineMode(true)} />
              <SfcRBtn glyph="edit" label="Edit" active={!online} onClick={() => setOnlineMode(false)} />
            </SfcRGroup>
          </>
        )}

        {tab === 'On-Line' && (
          <SfcRGroup label="Control">
            <SfcRBtn glyph="configure" label="Set COMMAND" onClick={() => setDialog({ t: 'onlineCommand' })} />
            <SfcRBtn glyph="backOut" label="Close On-Line View" onClick={() => setOnlineMode(false)} />
          </SfcRGroup>
        )}

        {tab === 'Diagram' && (
          <SfcRGroup label="SFC Palette">
            <SfcRBtn glyph="stateItem" label="Add Step" off={!editable ? 'Switch to Edit mode first' : undefined} onClick={() => applyPalette('step')} />
            <SfcRBtn glyph="logic" label="Add Transition" off={!editable ? 'Switch to Edit mode first' : undefined} onClick={() => applyPalette('transition')} />
            <SfcRBtn glyph="properties" label="Add Termination" off={!editable ? 'Switch to Edit mode first' : undefined} onClick={() => applyPalette('termination')} />
          </SfcRGroup>
        )}

        {tab === 'View' && (
          <>
            <SfcRGroup label="SFC">
              <SfcRBtn glyph="functionBlock" label="Show as FBD" off="An SFC has no function block diagram" />
              <SfcRBtn glyph="logic" label="Show as SFC" active />
              <SfcRBtn glyph="properties" label="Check" onClick={doCheck} />
            </SfcRGroup>
            <SfcRGroup label="Windows">
              <div style={{ display: 'grid', gridTemplateColumns: 'auto auto', gap: '3px 12px', fontSize: 11, padding: '4px 6px' }}>
                {([['hierarchy', 'Hierarchy View'], ['action', 'Action View'], ['parameter', 'Parameter View'], ['palette', 'Palette View']] as const).map(([k, lbl]) => (
                  <label key={k} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <input type="checkbox" checked={panes[k]} onChange={e => setPanes(p => ({ ...p, [k]: e.target.checked }))} />
                    {lbl}
                  </label>
                ))}
              </div>
            </SfcRGroup>
          </>
        )}

        {tab === 'Settings' && (
          <SfcRGroup label="Edit">
            <SfcRBtn
              glyph="edit"
              label="Rename"
              off={!editable || selected === null ? 'Select a step in Edit mode first' : undefined}
              onClick={() => selected !== null && setRename({ kind: 'step', index: selected })}
            />
            <SfcRBtn
              glyph="cut"
              label="Delete"
              off={!editable || selected === null ? 'Select a step in Edit mode first' : undefined}
              onClick={() => selected !== null && deleteStepAt(selected)}
            />
            <SfcRBtn glyph="properties" label="Properties" off={!editable ? 'Switch to Edit mode first' : undefined} onClick={() => setDialog({ t: 'props' })} />
          </SfcRGroup>
        )}
      </div>

      <div className="cs7-main">
        {(panes.hierarchy || panes.parameter) && (
          <div className="cs7-left">
            {panes.hierarchy && (
              <div className="cs7-hier" aria-label="Hierarchy View">
                <div className="cs7-hier-tree">
                  <button
                    type="button"
                    className={'cs7-node' + (selected === null ? ' on' : '')}
                    data-hier-root={name}
                    onClick={() => { setSelected(null); setSelectedAction(null) }}
                  >
                    <span className="cs7-appicon small" aria-hidden="true"><i /><i /><i /></span>{name}
                  </button>
                </div>
                <div className="cs7-hier-list">
                  {draftSteps.map((s, i) => (
                    <button
                      key={s.id}
                      type="button"
                      className={'cs7-node' + (selected === i ? ' on' : '')}
                      data-hier-step={s.name}
                      onClick={() => { setSelected(i); setSelectedAction(null) }}
                    >
                      <span className="cs7-param-ico" aria-hidden="true">▣</span>{s.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {panes.parameter && (
              <div
                style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}
                onContextMenu={e => ctx(e, { kind: 'paramBlank' })}
              >
                <Cs7ParameterView
                  label={selected === null ? `${name} parameters` : `${step?.name ?? name} parameters`}
                  rows={paramRows}
                  filters={filters}
                  online={online}
                  row={selectedParam}
                  setRow={setSelectedParam}
                  onFilter={() => { setSelected(null); setDialog({ t: 'filter' }) }}
                  onOpen={openParam}
                />
              </div>
            )}
          </div>
        )}

        <div className="cs7-right">
          <div className="cs7-upper" style={{ flex: 1, minHeight: 0 }}>
            <div
              className={'cs7-diagram' + (dropping ? ' over' : '')}
              role="document"
              aria-label={`${name} diagram`}
              data-sfc-diagram
              style={{ overflow: 'auto', padding: 12 }}
              onClick={() => { setSelected(null); setSelectedAction(null) }}
              onDragOver={e => { if (editable && e.dataTransfer.types.includes(DND_SFC_ITEM)) { e.preventDefault(); setDropping(true) } }}
              onDragLeave={() => setDropping(false)}
              onDrop={e => {
                const id = e.dataTransfer.getData(DND_SFC_ITEM)
                setDropping(false)
                if (id) { e.preventDefault(); applyPalette(id) }
              }}
            >
              <div style={{ transform: `scale(${zoom})`, transformOrigin: 'top left' }} onClick={e => e.stopPropagation()}>
                {draftSteps.length === 0 ? (
                  <div className="exp-empty" data-diagram-empty style={{ marginTop: 40 }}>
                    Diagram View — drag <b>Step</b> from the <b>All SFC Items</b> palette here (or double-click <b>Step</b>), or use <b>File ▸ Import Solution</b>.
                  </div>
                ) : (
                  <SfcChart
                    sfc={sfc}
                    selected={selected}
                    endTransition
                    onSelect={i => { setSelected(i); setSelectedAction(null) }}
                    onContext={(target, x, y) => {
                      const idx = draftSteps.findIndex(s => s.id === target.step.id)
                      setSelected(idx)
                      setMenu({
                        x: Math.min(x, window.innerWidth - 220),
                        y: Math.min(y, window.innerHeight - 220),
                        kind: target.kind === 'transition' ? 'transition' : 'step',
                        index: idx,
                        alternate: target.kind === 'transition' ? target.alternate : undefined
                      })
                    }}
                    onProperties={target => {
                      if (target.kind === 'transition') {
                        if (editable) setProperties(target)
                        else show('Switch to Edit mode before modifying Transition Properties.')
                      }
                    }}
                  />
                )}
              </div>
            </div>

            {panes.palette && (
              <div className="cs7-palette" aria-label="All SFC Items">
                <div className="cs7-pal-head open"><span>▾</span>All SFC Items</div>
                <div className="cs7-pal-grid">
                  {SFC_PALETTE.map(p => (
                    <div
                      key={p.id}
                      className="cs7-pal-item"
                      data-palette={p.label}
                      aria-disabled={!p.enabled}
                      title={p.note}
                      style={{ opacity: p.enabled ? 1 : 0.55, cursor: p.enabled && editable ? 'grab' : 'default' }}
                      draggable={p.enabled && editable}
                      onDragStart={e => {
                        if (p.enabled) {
                          e.dataTransfer.setData(DND_SFC_ITEM, p.id)
                          e.dataTransfer.setData('text/plain', p.label)
                          e.dataTransfer.effectAllowed = 'copy'
                        }
                      }}
                      onDoubleClick={() => (p.enabled ? applyPalette(p.id) : show(p.note))}
                    >
                      <SfcPaletteGlyph kind={p.id} />
                      <span>{p.label}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {panes.action && (
            <>
              <PaneResizer axis="y" sign={-1} value={actionHeight} min={90} max={320} onChange={setActionHeight} label="Resize Action View" />
              <div
                className="cs7-alarms"
                style={{ height: actionHeight, flex: `0 0 ${actionHeight}px` }}
                aria-label="Action View"
                onContextMenu={e => ctx(e, { kind: 'actionBlank' })}
              >
                <table aria-label={`${name} actions`}>
                  <thead>
                    <tr>
                      <th>Action</th>
                      <th>Text</th>
                      <th>Description</th>
                      <th>Type</th>
                      <th>Qualifier</th>
                      <th>Time</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(step?.actions ?? []).map((a, i) => (
                      <tr
                        key={i}
                        data-action-row={i}
                        className={selectedAction === i ? 'sel' : ''}
                        onClick={() => setSelectedAction(i)}
                        onDoubleClick={() => (editable && step ? setProperties({ kind: 'action', step, index: i }) : show('Switch to Edit mode before editing Action Properties.'))}
                        onContextMenu={e => { setSelectedAction(i); ctx(e, { kind: 'action', index: i }) }}
                      >
                        <td>{a.name || `A${(i + 1) * 10}`}</td>
                        <td>{actionTextOf(i)}</td>
                        <td>{a.description ?? ''}</td>
                        <td>{actionTypeLabel(a.kind)}</td>
                        <td>{QUAL_LABELS[a.qualifier ?? 'N'] ?? (a.qualifier ?? 'N')}</td>
                        <td>{(a.seconds ?? 0).toFixed(3)}</td>
                      </tr>
                    ))}
                    {!step && (
                      <tr>
                        <td colSpan={6} style={{ color: '#666', padding: '6px 8px' }}>
                          Action View — select a Step on the diagram (then right-click here ▸ Add… or click Step Action on the ribbon).
                        </td>
                      </tr>
                    )}
                    <tr className="pad"><td colSpan={6} /></tr>
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>

      <div className="cs7-status">
        <span>Press F1 for Help.</span>
        <span className="cs7-status-mid">Assigned to: {assignedCtl || '<unassigned>'}</span>
        <span className="cs7-zoom">
          <span>{Math.round(zoom * 100)}%</span>
          <button type="button" aria-label="Zoom out" onClick={() => setZoom(z => Math.max(0.75, +(z - 0.1).toFixed(2)))}>−</button>
          <span className="cs7-zoom-track"><i style={{ left: `${((zoom - 0.75) / 0.75) * 100}%` }} /></span>
          <button type="button" aria-label="Zoom in" onClick={() => setZoom(z => Math.min(1.5, +(z + 0.1).toFixed(2)))}>+</button>
        </span>
      </div>

      {menu && (
        <div className="ctx-menu" role="menu" style={{ left: menu.x, top: menu.y }}>
          {(menu.kind === 'action' || menu.kind === 'actionBlank' || menu.kind === 'step') && (
            <>
              <button
                role="menuitem"
                className="ctx-item"
                disabled={!step || !editable}
                onClick={() => { setMenu(null); if (step) setProperties({ kind: 'action', step, index: null }) }}
              >
                Add...
              </button>
              <button
                role="menuitem"
                className="ctx-item"
                disabled={!(menu.kind === 'action' && menu.index !== undefined && step && editable)}
                onClick={() => { setMenu(null); if (step && menu.index !== undefined) setProperties({ kind: 'action', step, index: menu.index }) }}
              >
                Properties...
              </button>
              <button
                role="menuitem"
                className="ctx-item"
                disabled={!editable || (menu.kind !== 'action' && menu.kind !== 'step') || menu.index === undefined}
                onClick={() => {
                  const k = menu.kind === 'step' ? 'step' : 'action'
                  const idx = menu.index!
                  setMenu(null)
                  setRename({ kind: k, index: idx })
                }}
              >
                Rename...
              </button>
              <button
                role="menuitem"
                className="ctx-item"
                disabled={!editable || (menu.kind !== 'action' && menu.kind !== 'step') || menu.index === undefined}
                onClick={() => {
                  const k = menu.kind
                  const idx = menu.index!
                  setMenu(null)
                  if (k === 'step') deleteStepAt(idx)
                  else deleteActionAt(idx)
                }}
              >
                Delete
              </button>
            </>
          )}
          {menu.kind === 'transition' && (
            <button
              role="menuitem"
              className="ctx-item"
              disabled={!editable || !step}
              onClick={() => {
                setMenu(null)
                if (step) setProperties({ kind: 'transition', step, ...(menu.alternate !== undefined ? { alternate: menu.alternate } : {}) })
              }}
            >
              Properties...
            </button>
          )}
          {(menu.kind === 'param' || menu.kind === 'paramBlank') && (
            <>
              <button
                role="menuitem"
                className="ctx-item"
                disabled={!editable}
                onClick={() => { setMenu(null); setSelected(null); setParamEdit(null) }}
              >
                Add...
              </button>
              <button
                role="menuitem"
                className="ctx-item"
                disabled={!selectedParam}
                onClick={() => { const p = selectedParam; setMenu(null); if (p) openParam(p) }}
              >
                Properties...
              </button>
              <button
                role="menuitem"
                className="ctx-item"
                onClick={() => { setMenu(null); setSelected(null); setDialog({ t: 'filter' }) }}
              >
                Filter Parameter List...
              </button>
            </>
          )}
        </div>
      )}

      {dialog?.t === 'new' && <Dv09StudioNewDialog onClose={() => setDialog(null)} />}
      {dialog?.t === 'saveAs' && (
        <Dv09SaveAsDialog
          name={name}
          onClose={() => setDialog(null)}
          onSaved={saved => { setDialog(null); useUi.getState().openStudio(saved) }}
        />
      )}
      {dialog?.t === 'filter' && (
        <FilterDialog
          current={filters}
          onClose={() => setDialog(null)}
          onOk={picked => {
            const e = setSfcFilters7009(name, picked)
            if (e) show(e)
          }}
        />
      )}
      {dialog?.t === 'assign' && (
        <W10PickDialog
          title="Assign to Node"
          prompt="Select the controller node to assign this SFC module to:"
          label="Node"
          options={Object.values(useStore.getState().hardware.controllers).filter(c => c.commissioned).map(c => c.tag)}
          value={assignedCtl}
          empty="No controller is commissioned: commission one in DeltaV Explorer first."
          onPick={node => {
            const e = assignSfcToNode7009(name, node)
            if (e) show(e)
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.t === 'props' && <SfcModuleProperties configuration={lifecycle.draft} onClose={() => setDialog(null)} />}
      {dialog?.t === 'download' && <Course7009SfcDownloadFlow name={name} onClose={() => setDialog(null)} />}
      {dialog?.t === 'alarm' && (
        <SimulatorDialog className="dvd dvd-wide" label="SFC Alarms & Function Blocks" onClose={() => setDialog(null)}>
          <div style={{ minWidth: 640 }}>
            <SfcBlockAlarmControls name={name} />
            <div className="dvd-buttons"><button className="tbtn sm" onClick={() => setDialog(null)}>Close</button></div>
          </div>
        </SimulatorDialog>
      )}
      {dialog?.t === 'initialState' && (
        <InitialStateDialog
          name={name}
          current={draftParams.INITIAL_STATE?.type === 'NAMED_SET' && draftParams.INITIAL_STATE.value === 0 ? 'Sequence Idle' : 'Sequence Active'}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.t === 'onlineCommand' && (
        <OnlineCommandDialog
          name={name}
          current={liveParams.COMMAND?.type === 'NAMED_SET' ? liveParams.COMMAND.value : 0}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.t === 'importSolution' && (
        <ImportSolutionDialog name={name} onClose={() => setDialog(null)} />
      )}
      {dialog?.t === 'check' && (
        <W10MessageBox
          title="DeltaV Control Studio — Check"
          icon={dialog.ok ? 'question' : 'warning'}
          onClose={() => setDialog(null)}
          buttons={[{ label: 'OK', onClick: () => setDialog(null), isDefault: true }]}
        >
          {dialog.ok ? `${dialog.text}.` : `Check failed: ${dialog.text}`}
        </W10MessageBox>
      )}
      {dialog?.t === 'msg' && <ErrorBox text={dialog.text} onClose={() => setDialog(null)} />}

      {paramEdit !== undefined && (
        <Dv09ParamDialog
          name={name}
          configuration={lifecycle.draft}
          parameter={paramEdit ?? undefined}
          defaultName={`PARAM${Object.keys(lifecycle.draft.parameters ?? {}).length + 1}`}
          onClose={() => setParamEdit(undefined)}
        />
      )}
      {properties && <SfcPropertiesDialog name={name} target={properties} onClose={() => setProperties(null)} />}
      {rename && (
        <Dv09RenameDialog
          title="Rename"
          value={rename.kind === 'step' ? draftSteps[rename.index]?.name ?? '' : step?.actions[rename.index]?.name ?? `A${(rename.index + 1) * 10}`}
          onClose={() => setRename(null)}
          onOk={next => {
            if (!next) return 'Enter a name'
            const target = rename.kind === 'step' ? draftSteps[rename.index] : step
            if (!target) return 'Nothing to rename'
            const patch = rename.kind === 'step' ? { name: next } : { actions: target.actions.map((a, i) => (i === rename.index ? { ...a, name: next } : a)) }
            return useStore.getState().applySfcStepProperties(name, target, patch) ? null : 'The name could not be applied.'
          }}
        />
      )}
    </div>
  )
}

function SfcRGroup({ label, children }: { label: string; children: React.ReactNode }): JSX.Element {
  return (
    <div className="cs7-rgroup">
      <div className="cs7-rbody">{children}</div>
      <div className="cs7-rlabel">{label}</div>
    </div>
  )
}

function SfcRBtn({ glyph, label, active, off, onClick }: {
  glyph: Parameters<typeof RibbonGlyph>[0]['name']; label: string; active?: boolean; off?: string; onClick?: () => void
}): JSX.Element {
  const disabled = !!off || !onClick
  return (
    <button
      type="button"
      className={'cs7-rbtn large' + (active ? ' active' : '')}
      disabled={disabled}
      title={off ?? label}
      onClick={onClick}
    >
      <RibbonGlyph name={glyph} size={22} />
      <span>{label}</span>
    </button>
  )
}

function SfcPaletteGlyph({ kind }: { kind: typeof SFC_PALETTE[number]['id'] }): JSX.Element {
  const bg = kind === 'step' || kind === 'transition' || kind === 'termination' || kind === 'sequence' ? '#1f7a3f' : '#2f2d8a'
  return (
    <svg width={32} height={32} viewBox="0 0 32 32" aria-hidden>
      <rect x={2} y={2} width={28} height={28} rx={3} fill={bg} stroke="#102030" />
      {kind === 'step' && <rect x={7} y={9} width={18} height={14} fill="none" stroke="#f7d84b" strokeWidth={2} />}
      {kind === 'transition' && <><line x1={16} y1={6} x2={16} y2={26} stroke="#fff" strokeWidth={2} /><line x1={9} y1={16} x2={23} y2={16} stroke="#f7d84b" strokeWidth={3} /></>}
      {kind === 'termination' && <><line x1={16} y1={6} x2={16} y2={20} stroke="#fff" strokeWidth={2} /><line x1={8} y1={20} x2={24} y2={20} stroke="#f7d84b" strokeWidth={3} /><line x1={11} y1={25} x2={21} y2={25} stroke="#f7d84b" strokeWidth={2} /></>}
      {kind !== 'step' && kind !== 'transition' && kind !== 'termination' && <circle cx={16} cy={16} r={7} fill="none" stroke="#f7d84b" strokeWidth={2} />}
    </svg>
  )
}

/** Slide 312: INITIAL_STATE Properties ($sfc_initial_states: Sequence Idle | Sequence Active). */
function InitialStateDialog({ name, current, onClose }: {
  name: string; current: 'Sequence Idle' | 'Sequence Active'; onClose: () => void
}): JSX.Element {
  const [state, setState] = useState<'Sequence Idle' | 'Sequence Active'>(current)
  const [error, setError] = useState<string | null>(null)
  const ok = (): void => {
    const e = setSfcInitialState7009(name, state)
    if (e) setError(e)
    else onClose()
  }
  return (
    <ParamSheet name="INITIAL_STATE" type="Named Set" category="Tuning" onOk={ok} onClose={onClose}>
      <label className="cs7-ps-path">Named set:
        <span className="w10-row">
          <input aria-label="Named set" value="$sfc_initial_states" disabled readOnly />
          <button type="button" className="w10-btn" disabled>Browse...</button>
        </span>
      </label>
      <label className="cs7-ps-path">Named state:
        <select aria-label="Named state" value={state} onChange={e => setState(e.target.value as 'Sequence Idle' | 'Sequence Active')}>
          <option value="Sequence Idle">Sequence Idle</option>
          <option value="Sequence Active">Sequence Active</option>
        </select>
      </label>
      {error && <ErrorBox text={error} onClose={() => setError(null)} />}
    </ParamSheet>
  )
}

/** Slide 313: COMMAND Properties ($sfc_commands: Start Sequence | Stop Sequence | Reset Sequence) when On-Line. */
function OnlineCommandDialog({ name, current, onClose }: { name: string; current: number; onClose: () => void }): JSX.Element {
  const [val, setVal] = useState(String(current))
  const [error, setError] = useState<string | null>(null)
  const ok = (): void => {
    const okWrite = useStore.getState().writeSfcNamedValue(name, 'COMMAND', Number(val))
    if (!okWrite) setError('Could not write COMMAND online.')
    else onClose()
  }
  return (
    <ParamSheet name="COMMAND" type="Named Set" category="Operating" onOk={ok} onClose={onClose}>
      <label className="cs7-ps-path">Named set:
        <input aria-label="Named set" value="$sfc_commands" disabled readOnly />
      </label>
      <label className="cs7-ps-path">Named state:
        <select aria-label="Named state" value={val} onChange={e => setVal(e.target.value)}>
          <option value="1">Start Sequence</option>
          <option value="2">Stop Sequence</option>
          <option value="0">Reset Sequence</option>
        </select>
      </label>
      {error && <ErrorBox text={error} onClose={() => setError(null)} />}
    </ParamSheet>
  )
}

/** Slide 326 Hint: Import SFC from 7009_Start\Student_Solutions folder. */
function ImportSolutionDialog({ name, onClose }: { name: string; onClose: () => void }): JSX.Element {
  const [kind, setKind] = useState<'STARTUP' | 'SHUTDOWN'>(/SHUTDOWN/i.test(name) ? 'SHUTDOWN' : 'STARTUP')
  const [error, setError] = useState<string | null>(null)
  const ok = (): void => {
    const e = importStudentSolutionSfc7009(name, kind)
    if (e) setError(e)
    else onClose()
  }
  return (
    <SimulatorDialog className="w10-sheet" label="Import from 7009_Start\Student_Solutions" onClose={onClose}>
      <div style={{ padding: '10px 14px', width: 420, fontSize: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div>Select a pre-built SFC algorithm from <code>7009_Start\Student_Solutions</code> to load into <b>{name}</b>:</div>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          Student Solution file:
          <select aria-label="Student Solution file" value={kind} onChange={e => setKind(e.target.value as 'STARTUP' | 'SHUTDOWN')}>
            <option value="STARTUP">STARTUP_T101.fhx (Tank 101 Startup Sequence)</option>
            <option value="SHUTDOWN">SHUTDOWN_T101.fhx (Tank 101 Shutdown Sequence)</option>
          </select>
        </label>
        {error && <div role="alert" style={{ color: '#b00020' }}>{error}</div>}
        <div className="w10-buttons">
          <button type="button" className="w10-btn w10-default" onClick={ok}>Import</button>
          <button type="button" className="w10-btn" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </SimulatorDialog>
  )
}

/** Authentic Class 7009 Download Flow for SFC control modules (Confirm Download -> Downloading Selected Objects). */
export function Course7009SfcDownloadFlow({ name, onClose }: { name: string; onClose: () => void }): JSX.Element {
  const life = useStore(s => s.sfcLifecycle[name])
  const dirty = !life?.saved || sfcDraftDirty(life)
  const [stage, setStage] = useState<'save' | 'confirm' | 'done' | 'err'>(dirty ? 'save' : 'confirm')
  const [err, setErr] = useState('')
  const ctl = life?.draft.controllerTag || useLibrary.getState().assignments[name] || ''

  const runDownload = (): void => {
    const e = downloadSfc7009(name)
    if (e) { setErr(e); setStage('err'); return }
    setStage('done')
  }

  if (stage === 'save') {
    return (
      <W10MessageBox
        title="DeltaV Control Studio"
        icon="question"
        onClose={onClose}
        buttons={[
          {
            label: 'Yes',
            isDefault: true,
            onClick: () => {
              const e = saveSfc7009(name)
              if (e) { setErr(e); setStage('err') }
              else setStage('confirm')
            }
          },
          { label: 'No', onClick: onClose }
        ]}
      >
        The SFC module <b>{name}</b> has unsaved changes. Save changes to the configuration database before downloading?
      </W10MessageBox>
    )
  }

  if (stage === 'confirm') {
    return (
      <W10MessageBox
        title="Confirm Download"
        icon="warning"
        onClose={onClose}
        buttons={[
          { label: 'Yes', isDefault: true, onClick: runDownload },
          { label: 'No', onClick: onClose }
        ]}
      >
        Are you sure you want to download <b>{name}</b> to <b>{ctl || '(unassigned)'}</b>? Ensure the process is in a safe state.
      </W10MessageBox>
    )
  }

  if (stage === 'err') {
    return <ErrorBox text={err} onClose={onClose} />
  }

  return (
    <SimulatorDialog className="w10-sheet dls-sheet" label="Downloading Selected Objects" onClose={onClose}>
      <div style={{ display: 'flex', gap: 14, padding: '12px 14px', width: 470, boxSizing: 'border-box' }}>
        <div style={{ flex: '0 0 60px', textAlign: 'center' }}><DvRobot /></div>
        <div style={{ flex: 1 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
            <div>
              <div style={{ fontSize: 12 }}>Downloading: <b>{name}</b></div>
              <div style={{ fontSize: 12, fontWeight: 600 }} data-module-download-done>Download complete</div>
            </div>
            <button type="button" className="w10-btn w10-default" autoFocus onClick={onClose}>Close</button>
          </div>
          <textarea
            readOnly
            value={`Downloading ${name} to ${ctl}...\nTransferring SFC steps, transitions, and parameters...\nDownload complete (0 errors, 0 warnings).`}
            style={{ width: '100%', height: 96, fontFamily: 'Consolas, monospace', fontSize: 11, resize: 'none', padding: 6, boxSizing: 'border-box' }}
          />
          <div style={{ marginTop: 8, height: 18, background: '#1e88e5', color: '#fff', textAlign: 'center', fontSize: 11, lineHeight: '18px', fontWeight: 700 }}>
            100%
          </div>
        </div>
      </div>
    </SimulatorDialog>
  )
}
