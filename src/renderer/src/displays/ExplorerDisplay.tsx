import { useEffect, useState } from 'react'
import { useStore } from '../engine/store'
import { useUi } from '../ui/uiStore'
import { isOperateCourse } from '../ui/courses'
import { moduleAlarm, fmt, priorityRank } from '../utils/format'
import { alarmFieldPath } from '../engine/alarmFields'
import { isBuiltinTag, type NewModuleSpec } from '../engine/plant'
import type { AnyModule, AlarmPriority, AlarmType, ModuleType, FbBlockType } from '../engine/types'
import { alarmNameForType, useAlarmHelpUi } from '../components/Course7009AlarmHelpUi'
import { ModuleIcon } from '../components/EngineeringIcons'
import { PaneResizer, usePersistentSize } from '../components/PaneResizer'
import { ModuleDisplayControls } from '../components/ModuleDisplayControls'
import { ModuleScanControls } from '../components/ModuleScanControls'
import { RemoteHostPanel } from '../components/RemoteHostPanel'
import { nextAreaName } from '../engine/areas'
import { moduleNameError } from '../engine/naming'
import { NamedSetControls } from '../components/NamedSetControls'
import { CustomAlarmTypeControls } from '../components/CustomAlarmTypeControls'
import { ConditionDelayAlarmControls } from '../components/ConditionDelayAlarmControls'
import { SfcLifecycleControls } from '../components/SfcLifecycleControls'
import { sfcConfiguredMetadata } from '../engine/sfcLifecycle'
import type { SfcDef } from '../engine/sfc'
import { LicensingProperties } from '../components/LicensingProperties'
import { HierarchyPanel } from '../components/HierarchyPanel'
import { AlarmPrioritiesPanel } from '../components/AlarmPrioritiesPanel'
import type { EquipmentModule } from '../engine/equipment'
import { SecurityPropertiesPanel } from '../components/SecurityPropertiesPanel'
import { SignatureSetupPanel } from '../components/SignatureSetupPanel'
import { ExportImportPanel } from '../components/ExportImportPanel'
import { useSecUi } from '../components/SecurityExplorerUi'
import { openDiagnostics, useWindows } from '../ui/windowStore'
import { useDatabaseClient } from '../components/useDatabaseClient'
import { useSystem } from '../engine/systemPreferences'
import { DownloadStatusIndicator } from '../components/DownloadStatusIndicator'
import { SimulatorDialog } from '../components/SimulatorDialog'
import { useLibrary, downloadState } from '../engine/libraryStore'
import {
  LibraryTree, PhysicalNetworkTree, LibraryDetail, InstanceContents, ContextMenu, ControllerDownloadDialog,
  instanceMenuItems, alertResult, TreeRow, DvIcon, ContentsList, DRAG_AREA, DRAG_CLASS, DRAG_TEMPLATE, DRAG_UNASSIGNED_DST, type LibrarySelection, type ContentsRow
} from '../components/LibraryExplorer'
import { unassignedIoReferences } from '../engine/course7009M2'
import { useCourse7009M9 } from '../engine/course7009M9'
import { Course7009M9ExplorerHost, useM9ExplorerUi } from '../components/Course7009M9ExplorerUi'
import { useDv09Cm, renameModule as renameDv09Module, assignToNode, type Dv09Cm } from '../engine/dv09Cm'
import { createFromTemplate } from '../engine/dv09Loops'
import { Dv09NewModuleDialog, Dv09OperateButtons } from '../components/Dv09ModuleUi'
import { DownloadDialog as Dv09DownloadDialog } from './Dv09ControlStudio'
import { DownloadFlow as Course7009DownloadFlow } from './Course7009ControlStudio'
import { Course7009IoLicenseDemandDialog, Course7009UploadDialog } from './Course7009PidStudio'
import { Course7009SfcDownloadFlow } from './Course7009SfcStudio'
import { assignSfcToNode7009 } from '../engine/course7009M8'
import { Dv09UploadDialog } from './Dv09UploadDialog'
import { uploadDifferences } from '../engine/dv09Loops'
import { SYSTEM_ID_KEY_NUMBER } from '../engine/licensing'
import { openOperate } from '../ui/dv09Operate'
import { RecipesTree, openExecutiveApp } from '../components/ExecutiveUi'
import { ProcessCellRows, BatchIcon, DRAG_MODULE, DRAG_PCELL_CLASS, batchLabel, useBatchEnabled } from '../components/BatchExplorer'
import { useBatch } from '../engine/batchStore'
import { useEm } from '../engine/emStore'
import { useBatchUi } from '../ui/batchUi'
import { vcMenuItems } from '../components/VersionControlUi'
import { useDownloadPending } from '../components/useDownloadPending'
import { askConfirm } from '../components/AppNotices'
import { W10ErrorBox, W10MessageBox } from '../components/W10Dialogs'

/** Delete a control or equipment module; assigned modules must have their controller assignment deleted first (course p5-29). */
function deleteCourse(tag: string): void {
  const r = useBatch.getState().deleteCourseModule(tag)
  if (!r.ok) window.alert(r.error)
}

// DeltaV Explorer-style system hierarchy:
// Process Cell > Area > Unit (Equipment Module) > Control Module.

const AREA_LABEL: Record<string, string> = {
  FEED: 'FEED',
  REACTOR: 'REACTOR',
  PRODUCT: 'PRODUCT',
  WFI: 'WFI',
  AUTOCLAVE: 'AUTOCLAVE',
  LYO: 'LYOPHILIZATION'
}

const TYPE_BADGE: Record<AnyModule['type'], string> = {
  AO: 'AO',
  PID: 'PID',
  AI: 'AI',
  MOTOR: 'MTR',
  VALVE: 'XV',
  DI: 'DI',
  DO: 'DO',
  FB: 'FB'
}

function statusText(m: AnyModule): { text: string; color: string } {
  switch (m.type) {
    case 'PID':
      return { text: `${fmt(m.pv, m.decimals)} ${m.unit} · ${m.mode}`, color: 'var(--dv-pv)' }
    case 'AI':
      return { text: `${fmt(m.pv, m.decimals)} ${m.unit}`, color: 'var(--dv-pv)' }
    case 'AO':
      return { text: `${fmt(m.out, 1)} % - ${m.actualMode} - ${m.bad ? 'Bad' : 'Good'}`,
        color: m.bad ? 'var(--dv-critical)' : 'var(--dv-pv)' }
    case 'MOTOR':
      return m.fault
        ? { text: 'FAULT', color: '#c0202a' }
        : { text: m.running ? 'RUNNING' : 'STOPPED', color: m.running ? '#1f8a4c' : 'var(--dv-text-mute)' }
    case 'VALVE':
      return m.fault
        ? { text: 'FAULT', color: '#c0202a' }
        : { text: m.open ? 'OPEN' : 'CLOSED', color: m.open ? '#1f8a4c' : 'var(--dv-text-mute)' }
    case 'FB':
      return { text: `${m.fbType} = ${fmt(m.out, 2)}`, color: 'var(--dv-pv)' }
    default:
      return {
        text: m.state ? m.activeDescriptor : m.inactiveDescriptor,
        color: m.state ? '#1f8a4c' : 'var(--dv-text-mute)'
      }
  }
}

export function ExplorerDisplay(): JSX.Element {
  useDatabaseClient('DeltaV Explorer')
  useEffect(() => { useStore.getState().logEvent('DIAGNOSTIC', 'DeltaV Explorer', 'DeltaV Explorer launched') }, [])
  const signaturesEnabled = useSystem((s) => s.features.signaturePolicies)
  const modules = useStore((s) => s.modules)
  const sfcs = useStore(s => s.sfcs)
  const sfcLifecycles = useStore(s => s.sfcLifecycle)
  const alarms = useStore((s) => s.alarms)
  const equipment = useStore((s) => s.equipment)
  const processCells = useStore((s) => s.processCells)
  const units = useStore((s) => s.units)
  const areas = useStore((s) => s.areas)
  const namedSets = useStore(s => s.namedSets.configured)
  const customAlarmTypes = useStore(s => s.customAlarmTypes.configured)
  const conditionDelayAlarms = useStore(s => s.conditionDelayAlarms)
  const addArea = useStore((s) => s.createArea)
  const renameArea = useStore((s) => s.renameArea)
  const deleteEquipmentModule = useStore((s) => s.deleteEquipmentModule)
  const selectedTag = useUi((s) => s.selectedTag)
  const select = useUi((s) => s.select)
  const openStudio = useUi((s) => s.openStudio)
  const openSfc = useUi(s => s.openSfc)
  const openFaceplate = useUi((s) => s.openFaceplate)
  const [open, setOpen] = useState<Record<string, boolean>>({
    CELL: true,
    ED_CENTER_BATCH: true,
    SETUP: false
  })
  const [treeWidth, setTreeWidth] = usePersistentSize('explorer.treeWidth', 560)
  const [createArea, setCreateArea] = useState<string | null>(null)
  const [createEmArea, setCreateEmArea] = useState<string | null>(null)
  const [assignAreaName, setAssignAreaName] = useState<string | null>(null)
  const dp = useDownloadPending()
  const tri = <span className="tv-pending" title="Download required">▲</span>
  const [newModuleEm, setNewModuleEm] = useState<string | undefined>(undefined)
  const [editingArea, setEditingArea] = useState<{ original: string; value: string } | null>(null)
  const [setupView, setSetupView] = useState<'modules' | 'namedSets' | 'alarmTypes' | 'conditionAlarms' | 'licensing' | 'securityParameter' | 'securityField' | 'securityFunction' | 'signatures' | 'export' | 'hierarchy' | 'alarmPriorities'>('modules')
  const [selectedNamedSet, setSelectedNamedSet] = useState<string | null>(null)
  const [namedSetCreateRequest, setNamedSetCreateRequest] = useState(0)
  const [namedSetPropertiesRequest, setNamedSetPropertiesRequest] =
    useState<{ name: string; serial: number } | null>(null)
  const [selectedAlarmType, setSelectedAlarmType] = useState<string | null>(null)
  const [alarmTypeCreateRequest, setAlarmTypeCreateRequest] = useState(0)
  const [selectedConditionAlarm, setSelectedConditionAlarm] = useState<string | null>(null)
  const [conditionAlarmCreateRequest, setConditionAlarmCreateRequest] = useState(0)
  const [menu, setMenu] = useState<
    { x: number; y: number; kind: 'strategies' | 'area' | 'module' | 'sfc' | 'em' | 'namedSets' | 'namedSet' | 'setupProps' | 'licenses7009'; target: string } | null
  >(null)
  const [libSel, setLibSel] = useState<LibrarySelection | null>(null)
  /** Selected container in the DeltaV tree (root, System Configuration, Setup, Control Strategies, AREA:x, CELL:x, UNIT:x, EM:x...). */
  const [node, setNode] = useState<string | null>(null)
  const [renamingModule, setRenamingModule] = useState<{ tag: string; value: string } | null>(null)
  const [instMenu, setInstMenu] = useState<{ x: number; y: number; tag: string } | null>(null)
  const [moduleDownload, setModuleDownload] = useState<{ tag: string; controller: string } | null>(null)
  const libraryInstances = useLibrary(s => s.instances)
  const libraryAssignments = useLibrary(s => s.assignments)
  const libraryDeployed = useLibrary(s => s.deployed)
  const libraryClasses = useLibrary(s => s.classes)
  const sims = useLibrary(s => s.sims)
  const hardware = useStore(s => s.hardware)
  const hardwareControllers = hardware.controllers
  const cascadeMasters7009 = useCourse7009M9(s => s.cascadeMasters)
  const unassignedDsts7009 = unassignedIoReferences(hardware)
  const [unassignedMenu, setUnassignedMenu] = useState<{ x: number; y: number; dst: string } | null>(null)
  const course = useUi(s => s.course)
  const [menuError, setMenuError] = useState<string | null>(null)
  const dv09 = isOperateCourse(course)
  const course7009 = course === '7009'
  const dv09Cms = useDv09Cm(s => s.cms)
  const [dv09Download, setDv09Download] = useState<string | null>(null)
  const [dv09UploadBeforeDl, setDv09UploadBeforeDl] = useState<string | null>(null)
  const [dv09Upload, setDv09Upload] = useState<string | null>(null)
  const [licenseDemand7009, setLicenseDemand7009] = useState(false)
  const [systemId7009, setSystemId7009] = useState(false)
  const [sfcDownload7009, setSfcDownload7009] = useState<string | null>(null)
  const batchContained = useBatch(s => s.contained)
  const batchCellMembers = useBatch(s => s.cellMembers)
  const emCms = useEm(s => s.cmInstances)
  const batchCells = useBatch(s => s.processCells)
  const { batch: batchOn, aum } = useBatchEnabled()

  useEffect(() => {
    if (!instMenu) return
    const close = (): void => setInstMenu(null)
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [instMenu])

  const finishModuleRename = (): void => {
    if (!renamingModule) return
    if (useDv09Cm.getState().cms[renamingModule.tag]) {
      if (renameDv09Module(renamingModule.tag, renamingModule.value)) return
      select(renamingModule.value.trim().toUpperCase())
      setRenamingModule(null)
      return
    }
    const r = useLibrary.getState().renameInstance(renamingModule.tag, renamingModule.value)
    if (!alertResult(r)) return
    setRenamingModule(null)
    select(r.value)
  }

  useEffect(() => {
    if (!menu) return
    const close = (): void => setMenu(null)
    window.addEventListener('mousedown', close)
    window.addEventListener('scroll', close, true)
    return () => {
      window.removeEventListener('mousedown', close)
      window.removeEventListener('scroll', close, true)
    }
  }, [menu])

  const toggle = (k: string): void => setOpen((o) => ({ ...o, [k]: !o[k] }))
  const list = Object.values(modules)
  const selected = selectedTag ? modules[selectedTag] : undefined
  const selectedSfc = selectedTag ? sfcs[selectedTag] : undefined
  const newArea = (): void => {
    const name = nextAreaName(areas)
    if (addArea(name)) {
      setOpen(o => ({ ...o, CELL: true, [name]: true }))
      setEditingArea({ original: name, value: name })
    }
    setMenu(null)
  }

  const finishAreaRename = (): void => {
    if (!editingArea) return
    if (renameArea(editingArea.original, editingArea.value)) {
      const name = editingArea.value.trim().toUpperCase()
      setOpen(o => ({ ...o, [name]: o[editingArea.original] ?? true }))
      setEditingArea(null)
    }
  }

  const containerSelected = (key: string): boolean => node === key && !libSel
  const pickNode = (key: string): void => { setNode(key); setLibSel(null); setSetupView('modules'); select(null) }
  const pickSetup = (view: typeof setupView, after?: () => void): void => { setNode(null); setLibSel(null); setSetupView(view); after?.() }
  const moduleSelected = (tag: string): boolean => !node && !libSel && setupView === 'modules' && selectedTag === tag

  const renderModuleRow = (m: AnyModule, depth: number): JSX.Element => {
    const classInstance = m.type === 'AI' && libraryInstances[m.tag] ? m.classInstance : undefined
    const st = classInstance && m.type === 'AI' && m.pvBad ? { text: m.statusText ?? 'Bad' } : statusText(m)
    const dlState = classInstance ? downloadState({ instances: libraryInstances, classes: libraryClasses, assignments: libraryAssignments, deployed: libraryDeployed }, m.tag) : null
    const masterCfg = course7009 ? cascadeMasters7009[m.tag] : undefined
    const cmKey = `CM:${m.tag}`
    return <TreeRow key={m.tag} depth={depth} selected={moduleSelected(m.tag)}
      open={masterCfg ? !!open[cmKey] : undefined}
      onToggle={masterCfg ? () => toggle(cmKey) : undefined}
      icon={<ModuleIcon kind="control" size={16} />}
      pending={classInstance ? (dlState !== 'current' ? <span className="tv-pending" title={dlState === 'pending' ? 'Configuration changed — download required' : 'Not downloaded'}>▲</span> : undefined) :
        dv09Cms[m.tag] ? (dp.tag(m.tag) ? tri : undefined) : <DownloadStatusIndicator tag={m.tag} compact />}
      label={renamingModule?.tag === m.tag ? <input aria-label="Module name" className="exp-area-editor" autoFocus value={renamingModule.value}
        onFocus={e => e.target.select()} onClick={e => e.stopPropagation()}
        onChange={e => setRenamingModule({ tag: m.tag, value: e.target.value })}
        onBlur={finishModuleRename}
        onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); finishModuleRename() } else if (e.key === 'Escape') setRenamingModule(null) }} /> :
        <span>{m.tag}</span>}
      sub={`${classInstance ? `${classInstance} · ` : ''}${m.description} — ${st.text}`}
      dataAttr={{ 'data-module': m.tag }}
      drag={{ type: DRAG_MODULE, value: m.tag }}
      onClick={() => { setNode(null); setLibSel(null); setSetupView('modules'); select(m.tag) }}
      onDoubleClick={() => openStudio(m.tag)}
      onKeyDown={classInstance || dv09Cms[m.tag] ? e => { if (e.key === 'F2') setRenamingModule({ tag: m.tag, value: m.tag }) } : undefined}
      onContextMenu={(e) => {
        setNode(null); setLibSel(null); setSetupView('modules'); select(m.tag)
        if (classInstance) setInstMenu({ x: e.clientX, y: e.clientY, tag: m.tag })
        else setMenu({ x: e.clientX, y: e.clientY, kind: 'module', target: m.tag })
      }}>
      {masterCfg && (
        <>
          <TreeRow
            key={`${m.tag}:slave:${masterCfg.slaveTag}`}
            depth={depth + 1}
            selected={moduleSelected(masterCfg.slaveTag)}
            icon={<ModuleIcon kind="control" size={14} />}
            label={
              renamingModule?.tag === masterCfg.slaveTag ? (
                <input
                  aria-label="Module Block name"
                  className="exp-area-editor"
                  autoFocus
                  value={renamingModule.value}
                  onFocus={e => e.target.select()}
                  onClick={e => e.stopPropagation()}
                  onChange={e => setRenamingModule({ tag: masterCfg.slaveTag, value: e.target.value })}
                  onBlur={finishModuleRename}
                  onKeyDown={e => {
                    e.stopPropagation()
                    if (e.key === 'Enter') { e.preventDefault(); finishModuleRename() }
                    else if (e.key === 'Escape') setRenamingModule(null)
                  }}
                />
              ) : (
                <span>{masterCfg.slaveTag}</span>
              )
            }
            sub="Module Block (Cascade Slave)"
            dataAttr={{ 'data-module-block': masterCfg.slaveTag }}
            onClick={() => { setNode(null); setLibSel(null); setSetupView('modules'); select(masterCfg.slaveTag) }}
            onDoubleClick={() => openStudio(masterCfg.slaveTag)}
            onContextMenu={e => {
              setNode(null); setLibSel(null); setSetupView('modules'); select(masterCfg.slaveTag)
              setMenu({ x: e.clientX, y: e.clientY, kind: 'module', target: masterCfg.slaveTag })
            }}
          />
          <TreeRow
            key={`${m.tag}:pid1`}
            depth={depth + 1}
            icon={<DvIcon kind="item" />}
            label={<span>PID1</span>}
            sub="PID Function Block"
            onDoubleClick={() => openStudio(m.tag)}
          />
        </>
      )}
    </TreeRow>
  }

  /** A control module that has no function block yet (right-click an area > New > Control Module, course DV-09). */
  const renderBlankRow = (cm: Dv09Cm, depth: number): JSX.Element => <TreeRow key={cm.tag} depth={depth} selected={moduleSelected(cm.tag)}
    icon={<ModuleIcon kind="control" size={16} />} pending={dp.tag(cm.tag) ? tri : undefined}
    label={renamingModule?.tag === cm.tag ? <input aria-label="Module name" className="exp-area-editor" autoFocus value={renamingModule.value}
      onFocus={e => e.target.select()} onClick={e => e.stopPropagation()}
      onChange={e => setRenamingModule({ tag: cm.tag, value: e.target.value })} onBlur={finishModuleRename}
      onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); finishModuleRename() } else if (e.key === 'Escape') setRenamingModule(null) }} /> :
      <span>{cm.tag}</span>}
    sub={`${cm.description || cm.tag} — no function block`} dataAttr={{ 'data-module': cm.tag }}
    onClick={() => { setNode(null); setLibSel(null); setSetupView('modules'); select(cm.tag) }}
    onDoubleClick={() => openStudio(cm.tag)}
    onKeyDown={e => { if (e.key === 'F2') setRenamingModule({ tag: cm.tag, value: cm.tag }) }}
    onContextMenu={e => { setNode(null); setLibSel(null); setSetupView('modules'); select(cm.tag); setMenu({ x: e.clientX, y: e.clientY, kind: 'module', target: cm.tag }) }} />
  const blankCms = (area: string): Dv09Cm[] => Object.values(dv09Cms).filter(cm => cm.area === area && !modules[cm.tag])

  const renderSfcRow = (sfc: SfcDef, depth: number): JSX.Element => <TreeRow key={sfc.name} depth={depth} selected={moduleSelected(sfc.name)}
    icon={<ModuleIcon kind="control" size={16} />} pending={<DownloadStatusIndicator tag={sfc.name} compact />}
    label={<span>{sfc.name}</span>} sub={`Sequential Function Chart · ${sfc.description} — ${sfc.status}`}
    dataAttr={{ 'data-sfc-module': sfc.name, 'data-equipment-module': sfc.equipmentModule }}
    onClick={() => { setNode(null); setLibSel(null); setSetupView('modules'); select(sfc.name) }}
    onDoubleClick={() => openSfc(sfc.name)}
    onContextMenu={event => {
      setNode(null); setLibSel(null); setSetupView('modules'); select(sfc.name)
      setMenu({ x: event.clientX, y: event.clientY, kind: 'sfc', target: sfc.name })
    }} />

  const databaseName = Object.keys(sims).length || course === '7009' ? 'DV_School' : 'DeltaV_System'
  const areaContents = (area: string): { mods: AnyModule[]; ems: EquipmentModule[]; areaSfcs: SfcDef[]; unassigned: AnyModule[]; unassignedSfcs: SfcDef[] } => {
    const mods = list.filter((m) => m.area === area)
    const ems = Object.values(equipment).filter((em) => em.area === area)
    const areaSfcs = Object.values(sfcs).map(sfc => ({ ...sfc, ...sfcConfiguredMetadata(sfc, sfcLifecycles[sfc.name]) })).filter(sfc => sfc.area === area)
    return { mods, ems, areaSfcs,
      unassigned: mods.filter((m) => (!m.equipmentModule || !equipment[m.equipmentModule]) && !batchContained[m.tag] && !batchCellMembers[m.tag] && emCms[m.tag]?.owner.kind !== 'em'),
      unassignedSfcs: areaSfcs.filter(sfc => !sfc.equipmentModule || !equipment[sfc.equipmentModule] || equipment[sfc.equipmentModule].area !== area) }
  }

  const NODE_LABEL: Record<string, string> = {
    root: databaseName, sysconfig: 'System Configuration', recipes: 'Recipes', setup: 'Setup', strategies: 'Control Strategies', unassignedio: 'Unassigned I/O References',
    unallocated: 'Unallocated Devices'
  }
  const SETUP_LABEL: Partial<Record<typeof setupView, string>> = {
    namedSets: selectedNamedSet ?? 'Named Sets', alarmTypes: selectedAlarmType ?? 'Alarm Types', conditionAlarms: selectedConditionAlarm ?? 'Condition Alarms',
    licensing: 'PROPLUS', securityParameter: 'Parameter Security', securityField: 'Field Security', securityFunction: 'Function Security',
    signatures: 'Electronic Signatures', export: 'Export / Import', hierarchy: 'Equipment Hierarchy', alarmPriorities: 'Alarm Priorities'
  }
  const libLabel = (s: LibrarySelection): string => s.kind === 'batch' ? batchLabel(s.sel) : s.kind === 'library' ? 'Library' : s.kind === 'folder' ? s.path[s.path.length - 1] :
    s.kind === 'template' || s.kind === 'category' || s.kind === 'class' ? s.name : s.kind === 'advanced' ? 'Advanced Definitions' :
      s.kind === 'emClasses' ? 'Equipment Module Classes' : s.kind === 'cmClasses' ? 'Control Module Classes' : s.kind === 'network' ? 'Physical Network' :
        s.kind === 'decom' ? 'Decommissioned Nodes' : s.kind === 'ctlnet' ? 'Control Network' : s.kind === 'alarmsEvents' ? 'Alarms And Events' : s.kind === 'continuousHistorian' ? 'Continuous Historian' :
          s.kind === 'ionet' ? 'I/O Network' : s.kind === 'ioFolder' ? 'I/O' : s.kind === 'ioCard' ? s.label : s.kind === 'assignedIo' ? 'Assigned I/O' : s.kind === 'fieldbus' ? s.label : s.tag
  const contentsName = libSel ? libLabel(libSel) : node ? (NODE_LABEL[node] ?? node.replace(/^[A-Z]+:/, '')) :
    setupView !== 'modules' ? SETUP_LABEL[setupView] ?? '' : selectedTag ?? databaseName

  const containerRows = (key: string): ContentsRow[] => {
    const row = (k: string, icon: JSX.Element, name: string, type: string, onOpen: () => void, extra: Partial<ContentsRow> = {}): ContentsRow => ({ key: k, icon, name, type, onOpen, ...extra })
    const moduleRow = (m: AnyModule): ContentsRow => row(m.tag, <ModuleIcon kind="control" size={16} />, m.tag,
      m.type === 'AI' && m.classInstance ? `Control Module (${m.classInstance})` : 'Control Module',
      () => { setNode(null); setSetupView('modules'); select(m.tag) }, { data: { 'data-contents-module': m.tag } })
    if (key === 'root') return [
      row('lib', <DvIcon kind="library" />, 'Library', 'Database', () => setLibSel({ kind: 'library' })),
      row('sys', <DvIcon kind="sysconfig" />, 'System Configuration', 'System Configuration', () => pickNode('sysconfig'))]
    if (key === 'sysconfig') return [
      ...(batchOn ? [row('rec', <DvIcon kind="recipes" />, 'Recipes', 'Recipes', () => pickNode('recipes'))] : []),
      row('setup', <DvIcon kind="setup" />, 'Setup', 'Setup', () => pickNode('setup')),
      row('cs', <DvIcon kind="strategies" />, 'Control Strategies', 'Control Strategies', () => pickNode('strategies')),
      row('pn', <DvIcon kind="network" />, 'Physical Network', 'Physical Network', () => setLibSel({ kind: 'network' }))]
    if (key === 'setup') return [['namedSets', 'Named Sets'], ['alarmTypes', 'Alarm Types'], ['conditionAlarms', 'Condition Alarms'], ['securityParameter', 'Parameter Security'],
      ['securityField', 'Field Security'], ['securityFunction', 'Function Security'], ['alarmPriorities', 'Alarm Priorities'], ['hierarchy', 'Equipment Hierarchy'], ['export', 'Export / Import']]
      .map(([view, label]) => row(view, <DvIcon kind="item" />, label, 'Setup', () => pickSetup(view as typeof setupView)))
    if (key === 'unassignedio') {
      return unassignedDsts7009.map(dst => row(
        `uio:${dst}`,
        <DvIcon kind="unassignedio" />,
        dst,
        'Unassigned I/O Reference',
        () => useM9ExplorerUi.getState().open({ t: 'assignUnassignedDst', dst }),
        {
          drag: { type: DRAG_UNASSIGNED_DST, value: dst },
          data: { 'data-unassigned-dst': dst },
          onContextMenu: e => { e.preventDefault(); setUnassignedMenu({ x: e.clientX, y: e.clientY, dst }) }
        }
      ))
    }
    if (key === 'strategies') return [
      ...(aum ? [row('ext', <BatchIcon kind="external" />, 'External Phases', 'External Phases', () => setLibSel({ kind: 'batch', sel: { t: 'external' } }))] : []),
      row('uio', <DvIcon kind="unassignedio" />, 'Unassigned I/O References', 'Unassigned I/O References', () => pickNode('unassignedio')),
      ...(course7009 ? [row('unalloc', <DvIcon kind="item" />, 'Unallocated Devices', 'Unallocated Devices', () => pickNode('unallocated'))] : []),
      ...areas.map(a => row(a, <DvIcon kind="area" />, a, 'Plant Area', () => { setOpen(o => ({ ...o, [a]: true })); pickNode(`AREA:${a}`) }, { data: { 'data-contents-area': a } }))]
    if (key.startsWith('AREA:')) {
      const area = key.slice(5)
      const c = areaContents(area)
      return [
        ...Object.values(processCells).filter(cell => cell.area === area).map(cell => row(cell.name, <ModuleIcon kind="cell" size={16} />, cell.name, 'Process Cell', () => pickNode(`CELL:${cell.name}`))),
        ...Object.values(batchCells).filter(cell => cell.area === area).map(cell => row(`pc:${cell.name}`, <BatchIcon kind="pcell" />, cell.name, `Process Cell (${cell.className})`,
          () => setLibSel({ kind: 'batch', sel: { t: 'cell', name: cell.name } }), { data: { 'data-contents-pcell': cell.name } })),
        ...c.ems.filter(em => !em.unit || !units[em.unit]).map(em => row(em.tag, <ModuleIcon kind="equipment" size={16} />, em.tag, 'Equipment Module', () => pickNode(`EM:${em.tag}`))),
        ...c.unassigned.map(moduleRow),
        ...blankCms(area).map(cm => row(cm.tag, <ModuleIcon kind="control" size={16} />, cm.tag, 'Control Module', () => { setNode(null); setSetupView('modules'); select(cm.tag) }, { data: { 'data-contents-module': cm.tag } })),
        ...c.unassignedSfcs.map(sfc => row(sfc.name, <ModuleIcon kind="control" size={16} />, sfc.name, 'Control Module (SFC)', () => { setNode(null); select(sfc.name) })),
        ...Object.values(sims).filter(x => x.area === area && !batchCellMembers[x.tag]).map(x => row(x.tag, <ModuleIcon kind="control" size={16} />, x.tag, 'Control Module (simulation)', () => setLibSel({ kind: 'sim', tag: x.tag })))
      ]
    }
    if (key.startsWith('CELL:')) return Object.values(units).filter(u => u.cell === key.slice(5))
      .map(u => row(u.name, <ModuleIcon kind="equipment" size={16} />, u.name, 'Unit', () => pickNode(`UNIT:${u.name}`)))
    if (key.startsWith('UNIT:')) return Object.values(equipment).filter(em => em.unit === key.slice(5))
      .map(em => row(em.tag, <ModuleIcon kind="equipment" size={16} />, em.tag, 'Equipment Module', () => pickNode(`EM:${em.tag}`)))
    if (key.startsWith('EM:')) return list.filter(m => m.equipmentModule === key.slice(3)).map(moduleRow)
    return []
  }

  const areaRow = (area: string, depth: number): JSX.Element => {
    const { ems, unassigned, unassignedSfcs, mods } = areaContents(area)
    const areaKey = `AREA:${area}`
    const renderEm = (em: EquipmentModule, d: number): JSX.Element => {
      const emKey = `EM:${em.tag}`
      const emMods = mods.filter((m) => m.equipmentModule === em.tag)
      const emSfcs = Object.values(sfcs).filter(sfc => sfc.equipmentModule === em.tag && sfc.area === area)
      return <TreeRow key={em.tag} depth={d} open={!!open[emKey]} onToggle={() => toggle(emKey)} selected={containerSelected(emKey)}
        icon={<ModuleIcon kind="equipment" size={16} />} label={<span>{em.tag}</span>} sub={`${em.description} · ${emMods.length + emSfcs.length} modules`}
        dataAttr={{ 'data-equipment': em.tag }}
        onClick={() => pickNode(emKey)}
        onContextMenu={(e) => setMenu({ x: e.clientX, y: e.clientY, kind: 'em', target: em.tag })}>
        {emMods.map((m) => renderModuleRow(m, d + 1))}
        {emSfcs.map(sfc => renderSfcRow(sfc, d + 1))}
      </TreeRow>
    }
    return <TreeRow key={area} depth={depth} open={!!open[area]} onToggle={() => toggle(area)} selected={containerSelected(areaKey)}
      icon={<DvIcon kind="area" />} pending={dp.area(area) ? tri : undefined}
      label={editingArea?.original === area ? <input aria-label="Area name" className="exp-area-editor" autoFocus value={editingArea.value}
        onFocus={e => e.target.select()} onClick={e => e.stopPropagation()}
        onChange={e => setEditingArea({ original: area, value: e.target.value })}
        onBlur={finishAreaRename}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); finishAreaRename() } else if (e.key === 'Escape') setEditingArea(null) }} /> :
        <span title={area}>{AREA_LABEL[area] ?? area}</span>}
      sub={`Plant Area · ${mods.length} modules`}
      dataAttr={{ 'data-area': area }}
      drag={{ type: DRAG_AREA, value: area }}
      drop={{ accepts: dv09 ? [DRAG_CLASS, DRAG_PCELL_CLASS, DRAG_TEMPLATE] : [DRAG_CLASS, DRAG_PCELL_CLASS], onDrop: (type, cls) => {
        if (type === DRAG_TEMPLATE) {
          const r = createFromTemplate(cls, area)
          if ('error' in r) { if (course === '7009') setMenuError(r.error); else window.alert(r.error); return }
          setOpen(o => ({ ...o, [area]: true })); setNode(null); setLibSel(null); setSetupView('modules'); select(r.tag)
          return
        }
        if (type === DRAG_PCELL_CLASS) {
          const r = useBatch.getState().createProcessCell(cls, area)
          if (alertResult(r)) {
            setOpen(o => ({ ...o, [area]: true })); setNode(null); select(null)
            setLibSel({ kind: 'batch', sel: { t: 'cell', name: r.value } })
            useBatchUi.getState().setRenaming({ kind: 'cell', name: r.value })
          }
          return
        }
        const r = useLibrary.getState().createInstance(cls, area)
        if (alertResult(r)) { setOpen(o => ({ ...o, [area]: true })); setNode(null); setLibSel(null); setSetupView('modules'); select(r.value) }
      } }}
      onClick={() => pickNode(areaKey)}
      onContextMenu={(e) => { pickNode(areaKey); setMenu({ x: e.clientX, y: e.clientY, kind: 'area', target: area }) }}>
      {Object.values(processCells).filter((cell) => cell.area === area).map((cell) => {
        const cellKey = `CELL:${cell.name}`
        return <TreeRow key={cell.name} depth={depth + 1} open={open[cellKey] !== false} onToggle={() => setOpen(o => ({ ...o, [cellKey]: o[cellKey] === false }))}
          selected={containerSelected(cellKey)} icon={<ModuleIcon kind="cell" size={16} />} label={<span>{cell.name}</span>} sub={`Process Cell · ${cell.description}`}
          onClick={() => pickNode(cellKey)}>
          {Object.values(units).filter((unit) => unit.cell === cell.name).map((unit) => {
            const unitKey = `UNIT:${unit.name}`
            return <TreeRow key={unit.name} depth={depth + 2} open={open[unitKey] !== false} onToggle={() => setOpen(o => ({ ...o, [unitKey]: o[unitKey] === false }))}
              selected={containerSelected(unitKey)} icon={<ModuleIcon kind="equipment" size={16} />} label={<span>{unit.name}</span>} sub={`Unit · ${unit.description}`}
              onClick={() => pickNode(unitKey)}>
              {ems.filter((em) => em.unit === unit.name).map((em) => renderEm(em, depth + 3))}
            </TreeRow>
          })}
        </TreeRow>
      })}
      {ems.filter((em) => !em.unit || !units[em.unit]).map((em) => renderEm(em, depth + 1))}
      <ProcessCellRows area={area} depth={depth + 1} sel={libSel?.kind === 'batch' ? libSel.sel : null}
        onSelect={s => { setNode(null); select(null); setLibSel({ kind: 'batch', sel: s }) }}
        onModuleSelect={tag => { setNode(null); setLibSel(null); setSetupView('modules'); select(tag) }}
        moduleSelected={moduleSelected}
        renderModule={(tag, d) => modules[tag] ? renderModuleRow(modules[tag], d) : null} />
      {[
        ...unassigned.map(m => ({ key: m.tag, el: renderModuleRow(m, depth + 1) })),
        ...blankCms(area).map(cm => ({ key: cm.tag, el: renderBlankRow(cm, depth + 1) })),
        ...unassignedSfcs.map(sfc => ({ key: sfc.name, el: renderSfcRow(sfc, depth + 1) })),
        ...Object.values(sims).filter(x => x.area === area && !batchCellMembers[x.tag]).map(sim => ({ key: sim.tag, el: <TreeRow key={sim.tag} depth={depth + 1}
          selected={libSel?.kind === 'sim' && libSel.tag === sim.tag} icon={<ModuleIcon kind="control" size={16} />} label={<span>{sim.tag}</span>}
          dataAttr={{ 'data-sim-module': sim.tag }} sub={sim.description} drag={{ type: DRAG_MODULE, value: sim.tag }}
          onClick={() => { setNode(null); select(null); setLibSel({ kind: 'sim', tag: sim.tag }) }} /> }))
      ].sort((a, b) => a.key.localeCompare(b.key)).map(x => x.el)}
    </TreeRow>
  }

  const setupItem = (view: typeof setupView, label: string, depth: number, extra: Partial<Parameters<typeof TreeRow>[0]> = {}): JSX.Element =>
    <TreeRow key={view + label} depth={depth} icon={<DvIcon kind="item" />} label={<span>{label}</span>}
      selected={!node && !libSel && setupView === view} onClick={() => pickSetup(view)}
      onContextMenu={view.startsWith('security') || view === 'signatures' ? e => { pickSetup(view); setMenu({ x: e.clientX, y: e.clientY, kind: 'setupProps', target: view }) } : undefined} {...extra} />

  const selectedArea = node?.startsWith('AREA:') ? node.slice(5) : selected?.area ?? areas[0]
  const deleteSelected = (): void => {
    if (selected && libraryInstances[selected.tag]) { void askConfirm(`Delete ${selected.tag}?`).then(ok => { if (ok) { alertResult(useLibrary.getState().deleteInstance(selected.tag)) } })}
    else if (selected && !node && !libSel) { void askConfirm(`Delete ${selected.tag}?`).then(ok => { if (ok) { deleteCourse(selected.tag) } })}
    else window.alert('Select a control module to delete.')
  }

  return (
    <div className="display explorer dvx">
      <div className="dvx-title"><DvIcon kind="database" /><span>Exploring DeltaV</span></div>
      <DvMenuBar menus={[
        { label: 'File', items: [
          { label: 'New Area', onClick: newArea },
          { label: 'New Control Module...', onClick: () => { setNewModuleEm(undefined); setCreateArea(selectedArea) } },
          { label: 'New Equipment Module...', onClick: () => setCreateEmArea(selectedArea) },
          { label: 'Close', onClick: () => useUi.getState().navigate('process') }] },
        { label: 'Edit', items: [
          { label: 'Cut', disabled: 'Not modeled' }, { label: 'Copy', disabled: 'Not modeled' }, { label: 'Paste', disabled: 'Not modeled' },
          { label: 'Delete', onClick: deleteSelected },
          { label: 'Rename', onClick: () => selected && libraryInstances[selected.tag] ? setRenamingModule({ tag: selected.tag, value: selected.tag }) :
            node?.startsWith('AREA:') ? setEditingArea({ original: node.slice(5), value: node.slice(5) }) : window.alert('Right-click the item to rename it (classes, categories, areas and class-based modules).') }] },
        { label: 'View', items: [{ label: 'Large Icons', disabled: 'Details view only' }, { label: 'Small Icons', disabled: 'Details view only' },
          { label: 'List', disabled: 'Details view only' }, { label: '✓ Details' }] },
        { label: 'Object', items: [
          { label: 'Open with Control Studio', onClick: () => selected ? openStudio(selected.tag) : window.alert('Select a control module first.') },
          { label: 'Properties', disabled: 'Right-click an item and choose Properties' }] },
        { label: 'Applications', items: [
          { label: 'Control Studio', onClick: () => useUi.getState().navigate('studio') },
          { label: 'DeltaV Operate', onClick: () => (dv09 ? openOperate('run') : useUi.getState().navigate('process')) },
          { label: 'Recipe Studio', onClick: () => openExecutiveApp('recipestudio') },
          { label: 'Batch Application Manager', onClick: () => openExecutiveApp('batchmgr') },
          { label: 'Batch Operator Interface', onClick: () => openExecutiveApp('boi') },
          { label: 'Diagnostics', onClick: () => (course7009 ? openDiagnostics() : useUi.getState().navigate('hardware')) },
          { label: 'Process History View', onClick: () => useUi.getState().navigate('trend') }] },
        { label: 'Tools', items: [{ label: 'User Manager', onClick: () => useUi.getState().navigate('users') },
          { label: 'System Preferences', onClick: () => useUi.getState().navigate('system') }] },
        { label: 'Help', items: [{ label: 'Workshops', onClick: () => useUi.getState().navigate('workshops') }] }
      ]} />
      <div className="dvx-toolbar">
        <div className="dvx-address" title="Current container">
          {libSel ? <DvIcon kind="library" /> : selected && !node ? <ModuleIcon kind="control" size={16} /> : <DvIcon kind="database" />}
          <span>{contentsName}</span><span className="dvx-address-arrow">▾</span>
        </div>
        <DvToolButton label="New Area" icon="newArea" onClick={newArea} />
        <DvToolButton label="New Control Module" icon="newModule" onClick={() => { setNewModuleEm(undefined); setCreateArea(v => (v ? null : selectedArea)) }} />
        <DvToolButton label="New Equipment Module" icon="newEm" onClick={() => setCreateEmArea(v => (v ? null : selectedArea))} />
        <span className="dvx-tsep" />
        <DvToolButton label="Cut" icon="cut" disabled />
        <DvToolButton label="Copy" icon="copy" disabled />
        <DvToolButton label="Paste" icon="paste" disabled />
        <span className="dvx-tsep" />
        <DvToolButton label="Delete" icon="delete" onClick={deleteSelected} />
        <Dv09OperateButtons />
        <span className="dvx-tsep" />
        <DvToolButton label="Large Icons" icon="large" disabled />
        <DvToolButton label="Small Icons" icon="small" disabled />
        <DvToolButton label="List" icon="list" disabled />
        <DvToolButton label="Details" icon="details" pressed />
        <span className="dvx-tsep" />
        <DvToolButton label="Lock Key (User Manager)" icon="lockKey" onClick={() => { useWindows.getState().minimize('explorer'); useUi.getState().navigate('users') }} />
      </div>
      {createArea && dv09 && !newModuleEm && (
        <Dv09NewModuleDialog area={createArea} onClose={() => setCreateArea(null)}
          onCreated={tag => { setOpen(o => ({ ...o, [createArea]: true })); setNode(null); setLibSel(null); setSetupView('modules'); select(tag) }} />
      )}
      {createArea && !(dv09 && !newModuleEm) && (
        <NewModuleForm
          initialArea={createArea}
          initialEquipment={newModuleEm}
          onDone={() => {
            setCreateArea(null)
            setNewModuleEm(undefined)
          }}
        />
      )}
      {createEmArea && (
        <NewEquipmentModuleForm initialArea={createEmArea} onDone={() => setCreateEmArea(null)} />
      )}
      {assignAreaName && <AssignAreaDialog area={assignAreaName} onClose={() => setAssignAreaName(null)} />}
      <div className="dvx-panes">
      <div className="explorer-tree" style={{ width: treeWidth, minWidth: treeWidth, flex: `0 0 ${treeWidth}px` }}
        onMouseDownCapture={e => { if (!(e.target as HTMLElement).closest?.('[data-library]')) setLibSel(null) }}>
        <div className="dvx-pane-head">All Containers</div>
        <div className="dvx-tree" role="tree" aria-label="All Containers">
        <TreeRow depth={0} open={open.ROOT !== false} onToggle={() => setOpen(o => ({ ...o, ROOT: o.ROOT === false }))} selected={containerSelected('root')}
          icon={<DvIcon kind="database" />} label={<span>{databaseName}</span>} dataAttr={{ 'data-database-root': databaseName }} onClick={() => pickNode('root')}>
          <LibraryTree depth={1} selection={libSel} onSelect={s => { setNode(null); setLibSel(s) }} />
          <TreeRow depth={1} open={open.SYSCONFIG !== false} onToggle={() => setOpen(o => ({ ...o, SYSCONFIG: o.SYSCONFIG === false }))} selected={containerSelected('sysconfig')}
            icon={<DvIcon kind="sysconfig" />} pending={dp.anyArea || dp.anyController ? tri : undefined} label={<span>System Configuration</span>} onClick={() => pickNode('sysconfig')}>
            {batchOn && <RecipesTree depth={2} selection={libSel} onSelect={s => { setNode(null); setLibSel(s) }} />}
            <TreeRow depth={2} open={open.SETUP !== false} onToggle={() => toggle('SETUP')} selected={containerSelected('setup')}
              icon={<DvIcon kind="setup" />} label={<span>Setup</span>} onClick={() => pickNode('setup')}>
              {setupItem('namedSets', 'Named Sets', 3, {
                open: open.NAMEDSETS !== false, onToggle: Object.keys(namedSets).length ? () => setOpen(o => ({ ...o, NAMEDSETS: o.NAMEDSETS === false })) : undefined,
                selected: !node && !libSel && setupView === 'namedSets' && !selectedNamedSet,
                onClick: () => pickSetup('namedSets', () => setSelectedNamedSet(null)),
                onContextMenu: e => { pickSetup('namedSets', () => setSelectedNamedSet(null)); setMenu({ x: e.clientX, y: e.clientY, kind: 'namedSets', target: 'Named Sets' }) },
                children: Object.keys(namedSets).map(name => <TreeRow key={name} depth={4} icon={<DvIcon kind="item" />} label={<span>{name}</span>}
                  selected={!node && !libSel && setupView === 'namedSets' && selectedNamedSet === name}
                  onClick={() => pickSetup('namedSets', () => setSelectedNamedSet(name))}
                  onDoubleClick={() => setNamedSetPropertiesRequest(previous => ({ name, serial: (previous?.serial ?? 0) + 1 }))}
                  onContextMenu={e => { pickSetup('namedSets', () => setSelectedNamedSet(name)); setMenu({ x: e.clientX, y: e.clientY, kind: 'namedSet', target: name }) }} />)
              })}
              {setupItem('alarmTypes', 'Alarm Types', 3, {
                open: open.ALARMTYPES !== false, onToggle: Object.keys(customAlarmTypes).length ? () => setOpen(o => ({ ...o, ALARMTYPES: o.ALARMTYPES === false })) : undefined,
                selected: !node && !libSel && setupView === 'alarmTypes' && !selectedAlarmType,
                onClick: () => pickSetup('alarmTypes', () => setSelectedAlarmType(null)),
                children: Object.keys(customAlarmTypes).map(name => <TreeRow key={name} depth={4} icon={<DvIcon kind="item" />} label={<span>{name}</span>}
                  selected={!node && !libSel && setupView === 'alarmTypes' && selectedAlarmType === name}
                  onClick={() => pickSetup('alarmTypes', () => setSelectedAlarmType(name))} />)
              })}
              {setupItem('conditionAlarms', 'Condition Alarms', 3, {
                open: open.CONDALARMS !== false, onToggle: Object.keys(conditionDelayAlarms).length ? () => setOpen(o => ({ ...o, CONDALARMS: o.CONDALARMS === false })) : undefined,
                selected: !node && !libSel && setupView === 'conditionAlarms' && !selectedConditionAlarm,
                onClick: () => pickSetup('conditionAlarms', () => setSelectedConditionAlarm(null)),
                children: Object.keys(conditionDelayAlarms).map(name => <TreeRow key={name} depth={4} icon={<DvIcon kind="item" />} label={<span>{name}</span>}
                  selected={!node && !libSel && setupView === 'conditionAlarms' && selectedConditionAlarm === name}
                  onClick={() => pickSetup('conditionAlarms', () => setSelectedConditionAlarm(name))} />)
              })}
              <TreeRow depth={3} open={open.SECURITY !== false} onToggle={() => setOpen(o => ({ ...o, SECURITY: o.SECURITY === false }))}
                icon={<DvIcon kind="item" />} label={<span>Security</span>}>
                {([['securityParameter', 'Parameter Security'], ['securityField', 'Field Security'], ['securityFunction', 'Function Security']] as const)
                  .map(([view, label]) => setupItem(view, label, 4))}
              </TreeRow>
              {signaturesEnabled && setupItem('signatures', 'Electronic Signatures', 3)}
              {course7009 && setupItem('licensing', 'Licenses', 3, {
                selected: !node && !libSel && setupView === 'licensing',
                onClick: () => pickSetup('licensing'),
                onContextMenu: e => { pickSetup('licensing'); setMenu({ x: e.clientX, y: e.clientY, kind: 'licenses7009', target: 'Licenses' }) }
              })}
              {setupItem('alarmPriorities', 'Alarm Priorities', 3)}
              {setupItem('hierarchy', 'Equipment Hierarchy', 3)}
              {setupItem('export', 'Export / Import', 3)}
            </TreeRow>
            <TreeRow depth={2} open={open.STRATEGIES !== false} onToggle={() => setOpen(o => ({ ...o, STRATEGIES: o.STRATEGIES === false }))}
              selected={containerSelected('strategies')} icon={<DvIcon kind="strategies" />} pending={dp.anyArea ? tri : undefined} label={<span>Control Strategies</span>}
              dataAttr={{ 'data-control-strategies': '' }}
              onClick={() => pickNode('strategies')}
              onContextMenu={e => { pickNode('strategies'); setMenu({ x: e.clientX, y: e.clientY, kind: 'strategies', target: 'Control Strategies' }) }}>
              {aum && <div data-library="batch-external"><TreeRow depth={3} selected={libSel?.kind === 'batch' && libSel.sel.t === 'external'} icon={<BatchIcon kind="external" />}
                label={<span>External Phases</span>} dataAttr={{ 'data-external-phases': '' }}
                onClick={() => { setNode(null); select(null); setLibSel({ kind: 'batch', sel: { t: 'external' } }) }} /></div>}
              <TreeRow depth={3} selected={containerSelected('unassignedio')} icon={<DvIcon kind="unassignedio" />} label={<span>Unassigned I/O References</span>}
                open={course7009 && unassignedDsts7009.length > 0 ? open.UNASSIGNED_IO !== false : undefined}
                onToggle={course7009 && unassignedDsts7009.length > 0 ? () => setOpen(o => ({ ...o, UNASSIGNED_IO: o.UNASSIGNED_IO === false })) : undefined}
                dataAttr={{ 'data-unassigned-io-folder': '' }}
                onClick={() => pickNode('unassignedio')}>
                {course7009 && unassignedDsts7009.map(dst => (
                  <TreeRow
                    key={`tree-uio:${dst}`}
                    depth={4}
                    icon={<DvIcon kind="unassignedio" />}
                    label={<span>{dst}</span>}
                    sub="Unassigned Device Signal Tag — drag onto an I/O channel or CHARM"
                    dataAttr={{ 'data-tree-unassigned-dst': dst }}
                    drag={{ type: DRAG_UNASSIGNED_DST, value: dst }}
                    onClick={() => pickNode('unassignedio')}
                    onDoubleClick={() => useM9ExplorerUi.getState().open({ t: 'assignUnassignedDst', dst })}
                    onContextMenu={e => setUnassignedMenu({ x: e.clientX, y: e.clientY, dst })}
                  />
                ))}
              </TreeRow>
              {course7009 && <TreeRow depth={3} selected={containerSelected('unallocated')} icon={<DvIcon kind="item" />} label={<span>Unallocated Devices</span>}
                onClick={() => pickNode('unallocated')} />}
              {areas.map(area => areaRow(area, 3))}
            </TreeRow>
            <PhysicalNetworkTree depth={2} selection={libSel} onSelect={s => { setNode(null); setLibSel(s) }}
              workstationSelected={!node && !libSel && setupView === 'licensing'} onWorkstation={() => pickSetup('licensing')} />
          </TreeRow>
        </TreeRow>
        </div>
      </div>

      <PaneResizer axis="x" sign={1} value={treeWidth} min={260} max={960}
        onChange={setTreeWidth} label="Resize explorer tree" />
      <div className="explorer-detail">
        <div className="dvx-pane-head">Contents of '{contentsName}'</div>
        <div className="dvx-detail-body">
        {libSel ? <LibraryDetail selection={libSel} onSelect={setLibSel} /> :
          node ? <div className="dvx-contents"><ContentsList rows={containerRows(node)}
            empty={node === 'recipes' ? 'No recipes. Recipe Studio is not used in Course 7016 Chapters 1 and 4.' : node === 'unassignedio' ? 'No unassigned I/O references.'
              : node === 'unallocated' ? 'No unallocated devices.' : 'Empty.'} /></div> :
          setupView === 'modules' && selected?.type === 'AI' && libraryInstances[selected.tag] ? <InstanceContents tag={selected.tag} /> :
        setupView === 'alarmPriorities' ? <AlarmPrioritiesPanel /> : setupView === 'hierarchy' ? <HierarchyPanel /> : setupView === 'licensing' ? <LicensingProperties /> : setupView === 'export' ? (
          <ExportImportPanel initialNamedSet={selectedNamedSet} />
        ) : setupView === 'signatures' ? (
          <SignatureSetupPanel />
        ) : setupView === 'securityParameter' ? (
          <SecurityPropertiesPanel kind="parameter" />
        ) : setupView === 'securityField' ? (
          <SecurityPropertiesPanel kind="field" />
        ) : setupView === 'securityFunction' ? (
          <SecurityPropertiesPanel kind="function" />
        ) : setupView === 'namedSets' ? (
          <NamedSetControls selected={selectedNamedSet} onSelect={setSelectedNamedSet}
            createRequest={namedSetCreateRequest} propertiesRequest={namedSetPropertiesRequest}
            onRequestsHandled={() => { setNamedSetCreateRequest(0); setNamedSetPropertiesRequest(null) }} />
        ) : setupView === 'alarmTypes' ? (
          <CustomAlarmTypeControls selected={selectedAlarmType} onSelect={setSelectedAlarmType}
            createRequest={alarmTypeCreateRequest} onRequestsHandled={() => setAlarmTypeCreateRequest(0)} />
        ) : setupView === 'conditionAlarms' ? (
          <ConditionDelayAlarmControls selected={selectedConditionAlarm} onSelect={setSelectedConditionAlarm}
            createRequest={conditionAlarmCreateRequest} onRequestsHandled={() => setConditionAlarmCreateRequest(0)} />
        ) : selectedSfc ? (
          <div className="exp-props">
            <div className="exp-props-head">
              <b>{selectedSfc.name}</b><span>Sequential Function Chart · {selectedSfc.area}</span>
              <div className="exp-props-actions">
                <button className="tbtn sm" onClick={() => openSfc(selectedSfc.name)}>Open SFC</button>
                <DownloadStatusIndicator tag={selectedSfc.name} controls />
              </div>
            </div>
            <SfcLifecycleControls name={selectedSfc.name} />
          </div>
        ) : !selected ? (
          <div className="dvx-contents"><ContentsList rows={containerRows('root')} /></div>
        ) : (
          <div className="dvx-contents">
            <div className="dvx-actions"><DownloadStatusIndicator tag={selected.tag} controls /></div>
            <ModuleProperties module={selected} onStudio={() => openStudio(selected.tag)} onFaceplate={() => openFaceplate(selected.tag)} />
          </div>
        )}
        </div>
      </div>
      </div>
      <div className="dvx-status"><span>For Help, press F1</span><span>{databaseName}</span></div>

      {instMenu && libraryInstances[instMenu.tag] && <ContextMenu onClose={() => setInstMenu(null)} menu={{ x: instMenu.x, y: instMenu.y, label: instMenu.tag,
        items: instanceMenuItems(instMenu.tag, {
          rename: () => setRenamingModule({ tag: instMenu.tag, value: instMenu.tag }),
          select: s => setLibSel(s),
          download: () => setModuleDownload({ tag: instMenu.tag, controller: libraryAssignments[instMenu.tag] })
        }) }} />}
      {moduleDownload && <ControllerDownloadDialog controller={moduleDownload.controller} tag={moduleDownload.tag} onClose={() => setModuleDownload(null)} />}
      {dv09UploadBeforeDl && (
        <Course7009UploadDialog
          tag={dv09UploadBeforeDl}
          onClose={() => setDv09UploadBeforeDl(null)}
          onCompleted={() => { const t = dv09UploadBeforeDl; setDv09UploadBeforeDl(null); setDv09Download(t) }}
        />
      )}
      {dv09Download && (course === '7009' && !!dv09Cms[dv09Download]
        ? <Course7009DownloadFlow tag={dv09Download} onClose={() => setDv09Download(null)} />
        : <Dv09DownloadDialog tag={dv09Download} onClose={() => setDv09Download(null)} />)}
      {dv09Upload && (course === '7009'
        ? <Course7009UploadDialog tag={dv09Upload} onClose={() => setDv09Upload(null)} />
        : <Dv09UploadDialog tag={dv09Upload} onClose={() => setDv09Upload(null)} />)}
      {licenseDemand7009 && <Course7009IoLicenseDemandDialog onClose={() => setLicenseDemand7009(false)} />}
      {sfcDownload7009 && <Course7009SfcDownloadFlow name={sfcDownload7009} onClose={() => setSfcDownload7009(null)} />}
      {systemId7009 && (
        <W10MessageBox
          title="DeltaV System ID"
          icon="question"
          onClose={() => setSystemId7009(false)}
          buttons={[{ label: 'OK', onClick: () => setSystemId7009(false), isDefault: true }]}
        >
          System ID Key Number: <b>{SYSTEM_ID_KEY_NUMBER}</b> (installed).
        </W10MessageBox>
      )}
      {menu && course === '7009' && menu.kind === 'licenses7009' && (
        <ContextMenu
          onClose={() => setMenu(null)}
          menu={{
            x: menu.x,
            y: menu.y,
            label: 'Licenses',
            items: [
              { label: 'Explore', onClick: () => pickSetup('licensing') },
              { label: '', separator: true },
              { label: 'Load License File...', onClick: () => pickSetup('licensing') },
              { label: 'Create License File...', disabled: 'Not used in this workshop' },
              { label: 'Show System ID', onClick: () => setSystemId7009(true) },
              { label: 'I/O License Demand...', onClick: () => setLicenseDemand7009(true) },
              { label: 'Floating License Manager...', disabled: 'Not used in this workshop' }
            ]
          }}
        />
      )}

      {/* Course 7009 (slide 112, Step 4): a module's right-click menu cascades like the Module 2 menus: Open ▸ Open with Control Studio.
          Other classes still use the inline menu below; porting notes for 7016: COURSE-7009-PROGRESS.txt section 11 D. */}
      {menu && course === '7009' && menu.kind === 'module' && dv09Cms[menu.target] && <ContextMenu onClose={() => setMenu(null)} menu={{
        x: menu.x, y: menu.y, label: menu.target, items: [
          { label: 'Open', submenu: [{ label: 'Open with Control Studio', onClick: () => openStudio(menu.target) }] },
          { label: 'Rename', onClick: () => setRenamingModule({ tag: menu.target, value: menu.target }) },
          { label: 'Assign to', submenu: Object.values(hardwareControllers).filter(c => c.commissioned).map(c => ({ label: c.tag, onClick: () => { const e = assignToNode(menu.target, c.tag); if (e) setMenuError(e) } })),
            disabled: Object.values(hardwareControllers).some(c => c.commissioned) ? undefined : 'Commission a controller first' },
          { label: 'Download', submenu: [{ label: 'Control Module...', onClick: () => {
            if (uploadDifferences(menu.target).length > 0) setDv09UploadBeforeDl(menu.target)
            else setDv09Download(menu.target)
          },
            disabled: libraryAssignments[menu.target] ? undefined : 'Assign the module to a controller first' }] },
          { label: 'History Collection...', onClick: () => useM9ExplorerUi.getState().open({ t: 'historyCollection', tag: menu.target }) },
          ...(modules[menu.target]?.type === 'PID' ? [{ label: 'Upload', onClick: () => setDv09Upload(menu.target) }] : [])
        ] }} />}
      {unassignedMenu && (
        <ContextMenu
          onClose={() => setUnassignedMenu(null)}
          menu={{
            x: unassignedMenu.x,
            y: unassignedMenu.y,
            label: unassignedMenu.dst,
            items: [
              { label: 'Assign to Channel / CHARM...', onClick: () => useM9ExplorerUi.getState().open({ t: 'assignUnassignedDst', dst: unassignedMenu.dst }) }
            ]
          }}
        />
      )}
      <Course7009M9ExplorerHost />
      {menu && course === '7009' && menu.kind === 'sfc' && sfcs[menu.target] && (
        <ContextMenu
          onClose={() => setMenu(null)}
          menu={{
            x: menu.x,
            y: menu.y,
            label: menu.target,
            items: [
              { label: 'Open', submenu: [{ label: 'Open with Control Studio', onClick: () => openSfc(menu.target) }] },
              {
                label: 'Assign to',
                submenu: Object.values(hardwareControllers).filter(c => c.commissioned).map(c => ({
                  label: c.tag,
                  onClick: () => { const e = assignSfcToNode7009(menu.target, c.tag); if (e) setMenuError(e) }
                })),
                disabled: Object.values(hardwareControllers).some(c => c.commissioned) ? undefined : 'Commission a controller first'
              },
              {
                label: 'Download',
                submenu: [{
                  label: 'Control Module...',
                  onClick: () => setSfcDownload7009(menu.target),
                  disabled: (sfcLifecycles[menu.target]?.draft.controllerTag || libraryAssignments[menu.target]) ? undefined : 'Assign the SFC to a controller first'
                }]
              }
            ]
          }}
        />
      )}
      {menuError && <W10ErrorBox error={menuError} onClose={() => setMenuError(null)} />}
      {menu && !(course === '7009' && ((menu.kind === 'module' && dv09Cms[menu.target]) || (menu.kind === 'sfc' && sfcs[menu.target]) || menu.kind === 'licenses7009')) && (
        <div className="ctx-menu" style={{ left: menu.x, top: menu.y }} onMouseDown={(e) => e.stopPropagation()}>
          {menu.kind === 'namedSets' ? (
            <>
              <div className="ctx-label">Named Sets</div>
              {dv09 && <><div className="ctx-parent">New ▸</div>
                <button className="ctx-item ctx-sub" onClick={() => { setNamedSetCreateRequest(value => value + 1); setMenu(null) }}>Named Set</button>
                <button className="ctx-item ctx-sub" disabled title="Named Set folders are not modeled">Named Set Folder</button></>}
              {!dv09 && <button className="ctx-item" onClick={() => {
                setNamedSetCreateRequest(value => value + 1); setMenu(null)
              }}>New Named Set...</button>}
            </>
          ) : menu.kind === 'namedSet' ? (
            <>
              <div className="ctx-label">{menu.target}</div>
              <button className="ctx-item" onClick={() => {
                setNamedSetPropertiesRequest(previous => ({ name: menu.target, serial: (previous?.serial ?? 0) + 1 }))
                setMenu(null)
              }}>Properties...</button>
              <button className="ctx-item" onClick={() => { if (isOperateCourse(useUi.getState().course)) useSecUi.getState().open({ t: 'export', kind: 'named-sets', names: [menu.target] }); else setSetupView('export'); setMenu(null) }}>{isOperateCourse(useUi.getState().course) ? 'Export' : 'Export...'}</button>
            </>
          ) : menu.kind === 'strategies' ? (
            <>
              <div className="ctx-label">Control Strategies</div>
              {useUi.getState().course === '7009' && <button className="ctx-item" onClick={() => { pickNode('strategies'); setMenu(null) }}>Explore</button>}
              <button className="ctx-item" onClick={newArea}>New Area</button>
              <button className="ctx-item" onClick={() => { if (isOperateCourse(useUi.getState().course)) useSecUi.getState().open({ t: 'export', kind: 'control-strategies', names: [] }); else setSetupView('export'); setMenu(null) }}>{isOperateCourse(useUi.getState().course) ? 'Export' : 'Export...'}</button>
            </>
          ) : menu.kind === 'setupProps' ? (
            <>
              <div className="ctx-label">{SETUP_LABEL[menu.target as typeof setupView] ?? menu.target}</div>
              <button className="ctx-item" onClick={() => { pickSetup(menu.target as typeof setupView); setMenu(null) }}>Properties</button>
            </>
          ) : menu.kind === 'area' ? (
            <>
              <div className="ctx-label">{menu.target}</div>
              <button className="ctx-item" onClick={() => {
                setEditingArea({ original: menu.target, value: menu.target })
                setMenu(null)
              }}>Rename</button>
              <div className="ctx-parent">New ▸</div>
              <button
                className="ctx-item ctx-sub"
                onClick={() => {
                  setNewModuleEm(undefined)
                  setCreateArea(menu.target)
                  setMenu(null)
                }}
              >
                Control Module…
              </button>
              <button
                className="ctx-item ctx-sub"
                onClick={() => {
                  setCreateEmArea(menu.target)
                  setMenu(null)
                }}
              >
                Equipment Module…
              </button>
              {dv09 && <button className="ctx-item" onClick={() => { useStore.getState().setSignatureArea(menu.target, !useStore.getState().signature.areas.includes(menu.target)); setMenu(null) }}>{useStore.getState().signature.areas.includes(menu.target) ? 'Disable Electronic Signature' : 'Enable Electronic Signature'}</button>}
              <div className="ctx-parent">Assign... ▸</div>
              <button className="ctx-item ctx-sub" onClick={() => { setAssignAreaName(menu.target); setMenu(null) }}>
                Unit And All Contained Modules to Node
              </button>
            </>
          ) : menu.kind === 'sfc' ? (
            <>
              <div className="ctx-label">{menu.target}</div>
              {dv09 ? <><div className="ctx-parent">Open ▸</div>
                <button className="ctx-item ctx-sub" onClick={() => { openSfc(menu.target); setMenu(null) }}>Open with Control Studio</button></> :
                <button className="ctx-item" onClick={() => { openSfc(menu.target); setMenu(null) }}>Open SFC</button>}
              {dv09 && <button className="ctx-item" onClick={() => { useSecUi.getState().open({ t: 'esig', tag: menu.target }); setMenu(null) }}>Electronic Signature</button>}
            </>
          ) : menu.kind === 'em' ? (
            <>
              <div className="ctx-label">{menu.target}</div>
              <button
                className="ctx-item"
                onClick={() => {
                  const em = equipment[menu.target]
                  setNewModuleEm(menu.target)
                  setCreateArea(em?.area ?? areas[0] ?? null)
                  setMenu(null)
                }}
              >
                New ▸ Control Module…
              </button>
              <button
                className="ctx-item danger"
                onClick={() => {
                  deleteEquipmentModule(menu.target)
                  setMenu(null)
                }}
              >
                Delete Equipment Module
              </button>
            </>
          ) : dv09 && dv09Cms[menu.target] ? (
            <>
              <div className="ctx-label">{menu.target}</div>
              <div className="ctx-parent">Open ▸</div>
              <button className="ctx-item ctx-sub" onClick={() => { openStudio(menu.target); setMenu(null) }}>Open with Control Studio</button>
              <button className="ctx-item" onClick={() => { setRenamingModule({ tag: menu.target, value: menu.target }); setMenu(null) }}>Rename</button>
              <div className="ctx-parent">Assign to ▸</div>
              {Object.values(hardwareControllers).filter(c => c.commissioned).map(c => (
                <button key={c.tag} className="ctx-item ctx-sub" onClick={() => { const e = assignToNode(menu.target, c.tag); if (e) window.alert(e); setMenu(null) }}>{c.tag}</button>
              ))}
              <div className="ctx-parent">Download ▸</div>
              <button className="ctx-item ctx-sub" disabled={!libraryAssignments[menu.target]} title={libraryAssignments[menu.target] ? undefined : 'Assign the module to a controller first'}
                onClick={() => { setDv09Download(menu.target); setMenu(null) }}>Control Module...</button>
              {modules[menu.target]?.type === 'PID' && <button className="ctx-item" onClick={() => { setDv09Upload(menu.target); setMenu(null) }}>Upload...</button>}
            </>
          ) : (
            <>
              <div className="ctx-label">{menu.target}</div>
              <button
                className="ctx-item"
                onClick={() => {
                  openStudio(menu.target)
                  setMenu(null)
                }}
              >
                Open with Control Studio
              </button>
              <button
                className="ctx-item"
                onClick={() => {
                  openFaceplate(menu.target)
                  setMenu(null)
                }}
              >
                Open Faceplate
              </button>
              <button
                className="ctx-item"
                onClick={() => {
                  useBatchUi.getState().openDialog({ t: 'moduleDesc', tag: menu.target })
                  setMenu(null)
                }}
              >
                Properties...
              </button>
              {vcMenuItems(`Module:${menu.target}`).filter(i => !i.separator).map(i => (
                <button key={i.label} className="ctx-item" disabled={!!i.disabled} title={i.disabled} onClick={() => { i.onClick?.(); setMenu(null) }}>{i.label}</button>
              ))}
              {Object.keys(hardwareControllers).map(c => (
                <button key={c} className="ctx-item" onClick={() => { alertResult(useLibrary.getState().assignModule(menu.target, c)); setMenu(null) }}>
                  Assign ▸ {c}
                </button>
              ))}
              <button
                className="ctx-item"
                disabled={!libraryAssignments[menu.target]}
                title={libraryAssignments[menu.target] ? undefined : 'Assign the module to a controller first'}
                onClick={() => { setModuleDownload({ tag: menu.target, controller: libraryAssignments[menu.target] }); setMenu(null) }}
              >
                Download ▸ Control Module...
              </button>
              {!isBuiltinTag(menu.target, Object.keys(sims).length > 0) && (
                <button
                  className="ctx-item danger"
                  onClick={() => {
                    deleteCourse(menu.target)
                    select(null)
                    setMenu(null)
                  }}
                >
                  Delete
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}

function ModuleProperties({
  module: m,
  onStudio,
  onFaceplate
}: {
  module: AnyModule
  onStudio: () => void
  onFaceplate: () => void
}): JSX.Element {
  const setAlarmLimit = useStore((s) => s.setAlarmLimit)
  const writeAlarmField = useStore((s) => s.writeAlarmField)
  const activeAlarms = useStore((s) => s.alarms)
  const equipment = useStore((s) => s.equipment)
  const setModuleEquipment = useStore((s) => s.setModuleEquipment)
  const select = useUi((s) => s.select)
  const [alarmMenu, setAlarmMenu] = useState<{ x: number; y: number; type: AlarmType; alarmName: string } | null>(null)
  useEffect(() => {
    if (!alarmMenu) return
    const close = (): void => setAlarmMenu(null)
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [alarmMenu])
  const courseDatabase = useLibrary((s) => Object.keys(s.sims).length > 0)
  const builtin = isBuiltinTag(m.tag, courseDatabase)
  const emsInArea = Object.values(equipment).filter((em) => em.area === m.area)
  const rows: [string, string][] = [
    ['Tag', m.tag],
    ['Description', m.description],
    ['Type', m.type],
    ['Area', m.area]
  ]
  if (m.type === 'PID') {
    rows.push(
      ['Mode', m.mode],
      ['PV', `${fmt(m.pv, m.decimals)} ${m.unit}`],
      ['SP', `${fmt(m.sp, m.decimals)} ${m.unit}`],
      ['OUT', `${fmt(m.out, 1)} %`],
      ['Range', `${fmt(m.pvMin, 0)} – ${fmt(m.pvMax, 0)} ${m.unit}`],
      ['Gain / Reset / Rate', `${m.gain} / ${m.reset}s / ${m.rate}s`],
      ['Acting', m.direct ? 'Direct' : 'Reverse']
    )
    if (m.casSource) rows.push(['Cascade Source', m.casSource])
  } else if (m.type === 'AI') {
    rows.push(['PV', `${fmt(m.pv, m.decimals)} ${m.unit}`], ['Range', `${fmt(m.pvMin, 0)} – ${fmt(m.pvMax, 0)} ${m.unit}`])
  } else if (m.type === 'AO') {
    rows.push(['Mode Target / Actual', `${m.mode} / ${m.actualMode}`],
      ['SP', `${fmt(m.sp, m.decimals)} ${m.unit}`], ['Applied output', `${fmt(m.out, 1)} %`],
      ['PV_SCALE', `${m.pvMin} - ${m.pvMax} ${m.unit}`], ['Quality', m.bad ? 'Bad' : 'Good'])
  } else if (m.type === 'MOTOR') {
    rows.push(
      ['State', m.fault ? 'FAULT' : m.running ? 'RUNNING' : 'STOPPED'],
      ['Commanded', m.commanded ? 'START' : 'STOP'],
      ['Interlock', m.interlock ? 'ACTIVE' : 'clear'],
      ['Runtime', `${fmt(m.runtimeHrs, 1)} h`]
    )
  } else if (m.type === 'VALVE') {
    rows.push(
      ['State', m.fault ? 'FAULT' : m.open ? 'OPEN' : 'CLOSED'],
      ['Commanded', m.commandedOpen ? 'OPEN' : 'CLOSE'],
      ['Interlock', m.interlock ? 'ACTIVE' : 'clear']
    )
  } else if (m.type === 'FB') {
    rows.push(
      ['Block', m.fbType],
      ['IN1', m.in1.kind === 'const' ? `${m.in1.value}` : m.in1.tag ?? ''],
      ['IN2', m.in2.kind === 'const' ? `${m.in2.value}` : m.in2.tag ?? ''],
      ['OUT', `${fmt(m.out, 3)}`]
    )
  } else {
    rows.push(['State', m.state ? m.activeDescriptor : m.inactiveDescriptor])
  }

  return (
    <div className="exp-props">
      <div className="exp-props-head">
        <b>{m.tag}</b>
        <span>{m.description}</span>
        <div className="exp-props-actions">
          <button className="tbtn sm" onClick={onStudio}>
            Control Studio
          </button>
          <button className="tbtn sm" onClick={onFaceplate}>
            Faceplate
          </button>
          {!builtin && (
            <button
              className="tbtn sm danger"
              onClick={() => {
                deleteCourse(m.tag)
                select(null)
              }}
            >
              Delete
            </button>
          )}
        </div>
      </div>
      <div className="fp-row" style={{ padding: '4px 12px' }}>
        <span className="fp-label">Equipment Module</span>
        <select
          className="exp-alm-select"
          value={m.equipmentModule ?? ''}
          onChange={(e) => setModuleEquipment(m.tag, e.target.value || null)}
        >
          <option value="">(Unassigned)</option>
          {emsInArea.map((em) => (
            <option key={em.tag} value={em.tag}>
              {em.tag}
            </option>
          ))}
        </select>
      </div>
      <table className="exp-props-table">
        <tbody>
          {rows.map(([k, v]) => (
            <tr key={k}>
              <td className="k">{k}</td>
              <td className="v">{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <ModuleDisplayControls tag={m.tag} />
      <ModuleScanControls tag={m.tag} />
      {m.type === 'PID' && <RemoteHostPanel tag={m.tag} />}
      <div className="exp-props-alarms">
        <div className="exp-props-subhead">Configured Alarms</div>
        {m.alarms.length === 0 ? (
          <div className="exp-empty sm">No alarms configured</div>
        ) : (
          <table className="exp-alm-cfg">
            <thead>
              <tr>
                <th>En</th>
                <th>Condition</th>
                <th>Limit</th>
                <th>Priority</th>
                <th>Rank</th>
                <th>Ack</th>
              </tr>
            </thead>
            <tbody>
              {m.alarms.map((a) => {
                const alarmName = alarmNameForType(a.type, a.label)
                const unacked = activeAlarms.some(
                  (al) => al.moduleTag === m.tag && al.type === a.type && al.active && !al.acknowledged
                )
                const openProps = (): void => useAlarmHelpUi.getState().open({ t: 'props', tag: m.tag, alarmType: a.type, alarmName })
                return (
                <tr key={a.type} data-module-alarm={alarmName} onDoubleClick={openProps}
                  onContextMenu={(e) => { e.preventDefault(); setAlarmMenu({ x: e.clientX, y: e.clientY, type: a.type, alarmName }) }}>
                  <td>
                    <input
                      type="checkbox"
                      checked={a.enabled}
                      onChange={(e) => setAlarmLimit(m.tag, a.type, { enabled: e.target.checked })}
                    />
                  </td>
                  <td>
                    <span className={'prio-chip ' + a.priority.toLowerCase()} />
                    <span title={`${a.label} (${alarmName})`}>{alarmName}</span>
                  </td>
                  <td>
                    {a.limit !== undefined ? (
                      <input
                        className="exp-alm-input"
                        type="number"
                        value={a.limit}
                        onChange={(e) => setAlarmLimit(m.tag, a.type, { limit: Number(e.target.value) })}
                      />
                    ) : (
                      <span style={{ color: 'var(--dv-text-mute)' }}>—</span>
                    )}
                  </td>
                  <td>
                    <select
                      className="exp-alm-select"
                      value={a.priority}
                      onChange={(e) =>
                        setAlarmLimit(m.tag, a.type, { priority: e.target.value as AlarmPriority })
                      }
                    >
                      <option value="CRITICAL">CRITICAL</option>
                      <option value="WARNING">WARNING</option>
                      <option value="ADVISORY">ADVISORY</option>
                    </select>
                  </td>
                  <td>
                    <input
                      className="exp-alm-input"
                      aria-label={`${m.tag} ${a.type} priority rank`}
                      type="number"
                      min={3}
                      max={15}
                      step={1}
                      placeholder={String(priorityRank(a.priority))}
                      value={a.rank ?? ''}
                      onChange={(e) =>
                        setAlarmLimit(m.tag, a.type, { rank: e.target.value.trim() ? Number(e.target.value) : null })
                      }
                    />
                  </td>
                  <td>
                    <button
                      className="tbtn sm"
                      disabled={!unacked}
                      title={`DV09-043 MACK: write ${alarmFieldPath(m.tag, a.type, 'MACK')} = true`}
                      onClick={() => writeAlarmField(alarmFieldPath(m.tag, a.type, 'MACK'), true)}
                    >
                      MACK
                    </button>
                  </td>
                </tr>
                )
              })}
            </tbody>
          </table>
        )}
        {alarmMenu && (
          <div className="ctx-menu" style={{ position: 'fixed', left: alarmMenu.x, top: alarmMenu.y }} onMouseDown={e => e.stopPropagation()}>
            <div className="ctx-label">{alarmMenu.alarmName}</div>
            <button className="ctx-item" onClick={() => {
              useAlarmHelpUi.getState().open({ t: 'props', tag: m.tag, alarmType: alarmMenu.type, alarmName: alarmMenu.alarmName })
              setAlarmMenu(null)
            }}>Properties</button>
          </div>
        )}
      </div>
    </div>
  )
}

export function NewControlModuleDialog({ initialArea, onClose }: {
  initialArea: string; onClose: () => void
}): JSX.Element {
  return <SimulatorDialog className="module-download-dialog" label="New Control Module" onClose={onClose}>
    <NewModuleForm initialArea={initialArea} onDone={onClose} openCreated />
  </SimulatorDialog>
}

function NewModuleForm({
  onDone,
  initialArea,
  initialEquipment,
  openCreated = false
}: {
  onDone: () => void
  initialArea: string
  initialEquipment?: string
  openCreated?: boolean
}): JSX.Element {
  const createModule = useStore((s) => s.createModule)
  const areas = useStore((s) => s.areas)
  const modules = useStore((s) => s.modules)
  const sfcs = useStore(s => s.sfcs)
  const equipment = useStore((s) => s.equipment)
  const select = useUi((s) => s.select)
  const [tag, setTag] = useState('')
  const [type, setType] = useState<ModuleType>('PID')
  const [algorithm, setAlgorithm] = useState<'FBD' | 'SFC'>('FBD')
  const [fbType, setFbType] = useState<FbBlockType>('ADD')
  const [description, setDescription] = useState('')
  const [area, setArea] = useState(initialArea)
  const [em, setEm] = useState(initialEquipment ?? '')
  const [unit, setUnit] = useState('%')
  const [pvMin, setPvMin] = useState(0)
  const [pvMax, setPvMax] = useState(100)
  const [pidTemplate, setPidTemplate] = useState<'CUSTOM' | 'PID_LOOP'>('CUSTOM')
  const [motorTemplate, setMotorTemplate] = useState(false)

  const analog = algorithm === 'FBD' && (type === 'PID' || type === 'AI' || type === 'AO')
  const normTag = tag.trim().toUpperCase()
  const nameError = moduleNameError(normTag)
  const exists = normTag.length > 0 && !!(modules[normTag] || sfcs[normTag])
  const areaExists = areas.includes(area)
  const valid = !nameError && !exists && areaExists
  const emsInArea = Object.values(equipment).filter((e) => e.area === area)

  const submit = (): void => {
    if (!valid) return
    if (algorithm === 'SFC') {
      if (!useStore.getState().createSfc(normTag, area, {
        managed: true, description: description.trim() || normTag, equipmentModule: em || undefined
      })) return
      onDone()
      useUi.getState().openSfc(normTag)
      return
    }
    const spec: NewModuleSpec = {
      tag: normTag,
      type,
      fbType: type === 'FB' ? fbType : undefined,
      description: description.trim() || normTag,
      area,
      equipmentModule: em || undefined,
      unit: analog ? unit : undefined,
      pvMin: analog ? pvMin : undefined,
      pvMax: analog ? pvMax : undefined,
      templateId: type === 'PID' && pidTemplate === 'PID_LOOP' ? 'PID_LOOP' : undefined
    }
    if (type === 'MOTOR' && motorTemplate) {
      if (!useStore.getState().createMotorTemplate(normTag, area, spec.description)) return
      if (em) useStore.getState().setModuleEquipment(normTag, em)
      select(normTag)
      onDone()
      useUi.getState().openStudio(normTag)
      return
    }
    if (!createModule(spec)) return
    select(normTag)
    onDone()
    if (openCreated) useUi.getState().openStudio(normTag)
  }

  return (
    <div className="exp-newmod">
      <div className="exp-newmod-title">Create Control Module</div>
      <label>
        Tag
        <input value={tag} onChange={(e) => setTag(e.target.value)} placeholder="e.g. FIC-102" />
      </label>
      <label>
        Algorithm Type
        <select aria-label="New module algorithm type" value={algorithm} onChange={e => setAlgorithm(e.target.value === 'SFC' ? 'SFC' : 'FBD')}>
          <option value="FBD">Function Block Diagram</option>
          <option value="SFC">Sequential Function Chart</option>
        </select>
      </label>
      {algorithm === 'FBD' && <label>
        Type
        <select value={type} onChange={(e) => setType(e.target.value as ModuleType)}>
          <option value="PID">PID — Control Loop</option>
          <option value="AI">AI — Indicator</option>
          <option value="AO">AO — Analog Output</option>
          <option value="MOTOR">MOTOR</option>
          <option value="VALVE">VALVE (on/off)</option>
          <option value="DI">DI — Discrete Input</option>
          <option value="DO">DO — Discrete Output</option>
          <option value="FB">FB — Math/Logic/Timer Block</option>
        </select>
      </label>}
      {algorithm === 'FBD' && type === 'MOTOR' && <label>Module template
        <select aria-label="Motor module template" value={motorTemplate ? 'MTR-11_ILOCK' : 'LIVE'} onChange={e => setMotorTemplate(e.target.value === 'MTR-11_ILOCK')}>
          <option value="LIVE">Live standalone motor (existing behavior)</option>
          <option value="MTR-11_ILOCK">Library / Motors-2State / MTR-11_ILOCK - owned two-condition strategy</option>
        </select>
      </label>}
      {algorithm === 'FBD' && type === 'PID' && <label>Module template
        <select aria-label="PID module template" value={pidTemplate} onChange={e => setPidTemplate(e.target.value === 'PID_LOOP' ? 'PID_LOOP' : 'CUSTOM')}>
          <option value="CUSTOM">Standard PID</option>
          <option value="PID_LOOP">Library / Regulatory Control / PID_LOOP (DV-09)</option>
        </select>
      </label>}
      {algorithm === 'FBD' && type === 'FB' && (
        <label>
          Block
          <select value={fbType} onChange={(e) => setFbType(e.target.value as FbBlockType)}>
            <optgroup label="I/O Blocks">
              <option value="ALARM">ALARM — Alarm Detection</option>
              <option value="MAI">MAI — Multiplexed Analog Input</option>
              <option value="FFMDI">FFMDI — Multiple Discrete Input</option>
              <option value="FFMDO">FFMDO — Multiple Discrete Output</option>
              <option value="PIN">PIN — Pulse Input</option>
            </optgroup>
            <optgroup label="Math Blocks">
              <option value="ABS">ABS — Absolute Value</option>
              <option value="ADD">ADD — Add</option>
              <option value="ARITH">ARITH — Arithmetic</option>
              <option value="CMP">CMP — Comparator</option>
              <option value="DIV">DIV — Divide</option>
              <option value="INT">INT — Integrator</option>
              <option value="MLTY">MLTY — Multiply</option>
              <option value="SUB">SUB — Subtract</option>
            </optgroup>
            <optgroup label="Timer/Counter Blocks">
              <option value="CTR">CTR — Counter</option>
              <option value="DTE">DTE — Date Time Event</option>
              <option value="OND">OND — On-Delay Timer</option>
              <option value="OFFD">OFFD — Off-Delay Timer</option>
              <option value="RET">RET — Retentive Timer</option>
              <option value="TP">TP — Timed Pulse</option>
            </optgroup>
            <optgroup label="Logical Blocks">
              <option value="ACT">ACT — Action</option>
              <option value="AND">AND</option>
              <option value="BDE">BDE — Bi-directional Edge Trigger</option>
              <option value="BFI">BFI — Boolean Fan Input</option>
              <option value="BFO">BFO — Boolean Fan Output</option>
              <option value="CND">CND — Condition</option>
              <option value="MLTX">MLTX — Multiplexer</option>
              <option value="NDE">NDE — Negative Edge Trigger</option>
              <option value="NOT">NOT</option>
              <option value="OR">OR</option>
              <option value="PDE">PDE — Positive Edge Trigger</option>
              <option value="RS">RS — Reset/Set Flip-flop</option>
              <option value="SR">SR — Set/Reset Flip-flop</option>
            </optgroup>
            <optgroup label="Analog Control Blocks">
              <option value="BG">BG — Bias/Gain</option>
              <option value="CALC">CALC — Calculation/Logic</option>
              <option value="CTLSL">CTLSL — Control Selector</option>
              <option value="DT">DT — Deadtime</option>
              <option value="FLTR">FLTR — Filter</option>
              <option value="INSEL">INSEL — Input Selector</option>
              <option value="ISELX">ISELX — Input Selector Extended</option>
              <option value="LE">LE — Lab Entry</option>
              <option value="LL">LL — Lead/Lag</option>
              <option value="LIM">LIM — Limit</option>
              <option value="MANLD">MANLD — Manual Loader</option>
              <option value="RAMP">RAMP — Ramp</option>
              <option value="RTLM">RTLM — Rate Limit</option>
              <option value="RTO">RTO — Ratio</option>
              <option value="SCLR">SCLR — Scaler</option>
              <option value="SGCR">SGCR — Signal Characterizer</option>
              <option value="SGGN">SGGN — Signal Generator</option>
              <option value="SGSL">SGSL — Signal Selector</option>
              <option value="SPLTR">SPLTR — Splitter</option>
            </optgroup>
          </select>
        </label>
      )}
      <label>
        Description
        <input aria-label="New module description" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Description" />
      </label>
      <label>
        Area
        <select
          value={area}
          onChange={(e) => {
            setArea(e.target.value)
            setEm('')
          }}
        >
          {!areaExists && <option value={area}>{area} (no longer exists)</option>}
          {areas.map(name => <option key={name}>{name}</option>)}
        </select>
      </label>
      <label>
        Equipment Module
        <select aria-label="New module Equipment Module" value={em} onChange={(e) => setEm(e.target.value)}>
          <option value="">(Unassigned)</option>
          {emsInArea.map((e) => (
            <option key={e.tag} value={e.tag}>
              {e.tag}
            </option>
          ))}
        </select>
      </label>
      {algorithm === 'SFC' && <p className="traditional-note">Creates an empty Offline SFC in the selected area; Save and Download are required before execution.
        Description and Equipment Module membership are saved configuration; edits do not execute actions.
        Native templates, palette and restart workflows are not yet implemented.</p>}
      {analog && (
        <div className="exp-newmod-range">
          <label>
            Unit
            <input value={pidTemplate === 'PID_LOOP' ? 'GPM' : unit} disabled={pidTemplate === 'PID_LOOP'} onChange={(e) => setUnit(e.target.value)} />
          </label>
          <label>
            Min
            <input type="number" value={pidTemplate === 'PID_LOOP' ? 0 : pvMin} disabled={pidTemplate === 'PID_LOOP'} onChange={(e) => setPvMin(Number(e.target.value))} />
          </label>
          <label>
            Max
            <input type="number" value={pidTemplate === 'PID_LOOP' ? 100 : pvMax} disabled={pidTemplate === 'PID_LOOP'} onChange={(e) => setPvMax(Number(e.target.value))} />
          </label>
        </div>
      )}
      {exists && <div className="exp-newmod-err">Tag already exists</div>}
      {tag.length > 0 && nameError && <div className="exp-newmod-err">{nameError}</div>}
      {!areaExists && <div className="exp-newmod-err">Select an existing plant area.</div>}
      <div className="exp-newmod-actions">
        <button className="tbtn sm" disabled={!valid} onClick={submit}>
          Create
        </button>
        <button className="tbtn sm" onClick={onDone}>
          Cancel
        </button>
      </div>
    </div>
  )
}

/** Assign ▸ Unit And All Contained Modules to Node for a plant area (p4-31). */
function AssignAreaDialog({ area, onClose }: { area: string; onClose: () => void }): JSX.Element {
  const controllers = Object.keys(useStore(s => s.hardware.controllers))
  const [controller, setController] = useState(controllers[0] ?? '')
  const [error, setError] = useState<string | null>(null)
  const submit = (): void => {
    const r = useLibrary.getState().assignArea(area, controller)
    if (r.ok) onClose()
    else setError(r.error)
  }
  return <SimulatorDialog className="module-download-dialog dvd" label={`Assign ${area} to Node`} onClose={onClose}>
    <div className="lib-dlg-fields">
      <label>Node:<select aria-label="Node" value={controller} onChange={e => setController(e.target.value)}>{controllers.map(c => <option key={c}>{c}</option>)}</select></label>
    </div>
    <div className="dvd-buttons">
      <button className="tbtn sm" onClick={submit} disabled={!controller}>OK</button>
      <button className="tbtn sm" onClick={onClose}>Cancel</button>
    </div>
    {error && <p role="alert" className="lib-dlg-error">{error}</p>}
  </SimulatorDialog>
}

function NewEquipmentModuleForm({
  onDone,
  initialArea
}: {
  onDone: () => void
  initialArea: string
}): JSX.Element {
  const createEquipmentModule = useStore((s) => s.createEquipmentModule)
  const areas = useStore((s) => s.areas)
  const equipment = useStore((s) => s.equipment)
  const [tag, setTag] = useState('')
  const [description, setDescription] = useState('')
  const [area, setArea] = useState(initialArea)

  const normTag = tag.trim().toUpperCase()
  const exists = normTag.length > 0 && !!equipment[normTag]
  const areaExists = areas.includes(area)
  const valid = normTag.length > 0 && !exists && areaExists

  return (
    <div className="exp-newmod">
      <div className="exp-newmod-title">Create Equipment Module</div>
      <label>
        Tag
        <input value={tag} onChange={(e) => setTag(e.target.value)} placeholder="e.g. EM-FEED-DOSING" />
      </label>
      <label>
        Description
        <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Description" />
      </label>
      <label>
        Area
        <select value={area} onChange={(e) => setArea(e.target.value)}>
          {!areaExists && <option value={area}>{area} (no longer exists)</option>}
          {areas.map(name => <option key={name}>{name}</option>)}
        </select>
      </label>
      {exists && <div className="exp-newmod-err">Tag already exists</div>}
      {!areaExists && <div className="exp-newmod-err">Select an existing plant area.</div>}
      <div className="exp-newmod-actions">
        <button
          className="tbtn sm"
          disabled={!valid}
          onClick={() => {
            createEquipmentModule(normTag, description.trim() || normTag, area)
            if (!useStore.getState().equipment[normTag]) return
            onDone()
          }}
        >
          Create
        </button>
        <button className="tbtn sm" onClick={onDone}>
          Cancel
        </button>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// "Exploring DeltaV" window chrome: menu bar and toolbar buttons.

type DvMenuItem = { label: string; onClick?: () => void; disabled?: string }

function DvMenuBar({ menus }: { menus: { label: string; items: DvMenuItem[] }[] }): JSX.Element {
  const [openMenu, setOpenMenu] = useState<string | null>(null)
  useEffect(() => {
    if (!openMenu) return
    const close = (): void => setOpenMenu(null)
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [openMenu])
  return <div className="dvx-menubar" role="menubar" onMouseDown={e => e.stopPropagation()}>
    {menus.map(m => <div key={m.label} className="dvx-menu">
      <button role="menuitem" className={'dvx-menu-btn' + (openMenu === m.label ? ' open' : '')}
        onClick={() => setOpenMenu(v => (v === m.label ? null : m.label))}
        onMouseEnter={() => setOpenMenu(v => (v ? m.label : v))}>
        <u>{m.label[0]}</u>{m.label.slice(1)}
      </button>
      {openMenu === m.label && <div className="ctx-menu dvx-dropdown" role="menu" aria-label={`${m.label} menu`}>
        {m.items.map(item => <button key={item.label} role="menuitem" className="ctx-item" disabled={!!item.disabled} title={item.disabled}
          onClick={() => { setOpenMenu(null); item.onClick?.() }}>{item.label}</button>)}
      </div>}
    </div>)}
  </div>
}

type ToolIcon = 'newArea' | 'newModule' | 'newEm' | 'cut' | 'copy' | 'paste' | 'delete' | 'large' | 'small' | 'list' | 'details' | 'lockKey'

function DvToolButton({ label, icon, onClick, disabled, pressed }: { label: string; icon: ToolIcon; onClick?: () => void; disabled?: boolean; pressed?: boolean }): JSX.Element {
  const balls = (star: string): JSX.Element => <>
    <circle cx={8} cy={5} r={3} fill="#c0452f" /><circle cx={4.5} cy={11} r={3} fill="#5d9b39" /><circle cx={11.5} cy={11} r={3} fill="#34338c" />
    <path d="M13,1 L14,3 L16,3.4 L14.5,4.8 L15,7 L13,6 L11,7 L11.5,4.8 L10,3.4 L12,3 Z" fill={star} stroke="#7a6a12" strokeWidth={0.5} />
  </>
  return <button className={'dvx-tool' + (pressed ? ' pressed' : '')} title={label} aria-label={label} aria-pressed={pressed} disabled={disabled} onClick={onClick}>
    <svg width={16} height={16} viewBox="0 0 16 16" aria-hidden>
      {icon === 'newArea' && <><path d="M1,15 V9 L4,10.5 V9 L7,10.5 V6 H9 V15 Z" fill="#8a9099" stroke="#3f444b" strokeWidth={0.6} /><path d="M13,1 L14,3 L16,3.4 L14.5,4.8 L15,7 L13,6 L11,7 L11.5,4.8 L10,3.4 L12,3 Z" fill="#f2d33a" stroke="#7a6a12" strokeWidth={0.5} /></>}
      {icon === 'newModule' && balls('#f2d33a')}
      {icon === 'newEm' && <><rect x={0.5} y={1.5} width={13} height={13} fill="none" stroke="#5a5f68" />{balls('#f2d33a')}</>}
      {icon === 'cut' && <path d="M4,2 L10,12 M12,2 L6,12 M5,13 a2,2 0 1 0 0.1,0 M11,13 a2,2 0 1 0 0.1,0" stroke="#3f444b" fill="none" strokeWidth={1.2} />}
      {icon === 'copy' && <><rect x={2} y={2} width={8} height={10} fill="#fff" stroke="#3f444b" /><rect x={6} y={5} width={8} height={10} fill="#fff" stroke="#3f444b" /></>}
      {icon === 'paste' && <><rect x={3} y={3} width={10} height={12} fill="#c9a76a" stroke="#6c4a1f" /><rect x={6} y={1} width={4} height={3} fill="#9aa1ab" /><rect x={7} y={7} width={7} height={8} fill="#fff" stroke="#3f444b" /></>}
      {icon === 'delete' && <path d="M3,3 L13,13 M13,3 L3,13" stroke="#1b1f24" strokeWidth={2.2} />}
      {icon === 'large' && <><rect x={1} y={1} width={6} height={6} fill="#4f6fa8" /><rect x={9} y={1} width={6} height={6} fill="#4f6fa8" /><rect x={1} y={9} width={6} height={6} fill="#4f6fa8" /><rect x={9} y={9} width={6} height={6} fill="#4f6fa8" /></>}
      {icon === 'small' && <>{[1, 6, 11].map(y => <g key={y}><rect x={1} y={y} width={4} height={4} fill="#4f6fa8" /><rect x={9} y={y} width={4} height={4} fill="#4f6fa8" /></g>)}</>}
      {icon === 'list' && <>{[2, 7, 12].map(y => <g key={y}><rect x={1} y={y} width={3} height={3} fill="#4f6fa8" /><path d={`M6,${y + 1.5} H15`} stroke="#3f444b" /></g>)}</>}
      {icon === 'details' && <><rect x={1} y={1} width={14} height={14} fill="#fff" stroke="#3f444b" /><path d="M1,5 H15 M1,9 H15 M1,13 H15 M6,1 V15" stroke="#3f444b" strokeWidth={0.8} /></>}
      {icon === 'lockKey' && <><rect x={2} y={7} width={8} height={7} fill="#c9a43a" stroke="#6e5a0b" /><path d="M4,7 V5 a2,2 0 0 1 4,0 V7" fill="none" stroke="#3f444b" strokeWidth={1.2} /><circle cx={12} cy={4} r={2.2} fill="#d9d9d9" stroke="#3f444b" /><path d="M12,6 V12 M12,9 H14 M12,11 H14" stroke="#3f444b" /></>}
    </svg>
  </button>
}
