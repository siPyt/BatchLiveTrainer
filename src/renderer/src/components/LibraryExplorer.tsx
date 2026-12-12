import { useEffect, useLayoutEffect, useRef, useState, type DragEvent, type ReactNode } from 'react'
import { useStore } from '../engine/store'
import { useUi } from '../ui/uiStore'
import { ModuleIcon } from './EngineeringIcons'
import { SimulatorDialog } from './SimulatorDialog'
import { LibraryParamDialog } from './LibraryParamDialog'
import {
  useLibrary, downloadState, instanceContents, type DownloadReport, type DownloadState, type Result
} from '../engine/libraryStore'
import {
  LIBRARY_TEMPLATES, PARAM_TYPE_LABEL, configurableParams, findTemplate, formatParamValue, getParam, templateIoNote, type TemplateNode, type ParamValue
} from '../engine/classLibrary'
import { DeviceClassRows, EmClassTree, EmDetail } from './EmExplorer'
import { CM_DEVICE_CLASSES, useEm } from '../engine/emStore'
import { charmController, charmFunctionalityLabel, ciocCharmsOn, ciocDisplayController, ciocOnController, controllerIsDown, type CiocNode, type Controller } from '../engine/hardware'
import { fmt } from '../utils/format'
import { useBatch, unitDownloadState } from '../engine/batchStore'
import { useDownloadPending } from './useDownloadPending'
import { useBatchUi } from '../ui/batchUi'
import { BatchClassTree, BatchDetail, BatchIcon, DRAG_CM_DEVICE, DRAG_PCELL, DRAG_UNIT, ROOT_LABEL, useBatchEnabled, type BatchSel } from './BatchExplorer'
import { askConfirm } from './AppNotices'
import { ExecutiveRows } from './ExecutiveUi'
import { useExecUi } from '../ui/executiveUi'
import { openDiagnostics, useWindows } from '../ui/windowStore'
import { useHistUi } from './HistorianUi'
import { useCampUi } from './CampaignUi'
import { useCtlUi, channelName } from './ControllerUi'
import { useSerialUi, serialCardsOf, slotName, SERIAL_PORT_IDS } from './SerialExplorerUi'
import { useSecUi } from './SecurityExplorerUi'
import { datasetDstName, PLC_TABLE_LABEL } from '../engine/serialIo'
import type { TraditionalCard } from '../engine/traditionalIo'
import { featureEnabled } from '../engine/systemPreferences'
import { useFbUi, FieldbusTreeRows, FieldbusDetail, DeviceDefinitionRows } from './FieldbusUi'
import { useM2Ui } from './Course7009M2Ui'
import { useAlarmHelpUi } from './Course7009AlarmHelpUi'
import { CARD_TYPE_LABEL, CHANNEL_TYPE_LABEL, assignCiocToController, assignWorkstationArea, charmSlotName, controllerMacAddress, recommissionToPlaceholder } from '../engine/course7009M2'
import { downloadChannelCard7009 } from '../engine/course7009M7'
import { assignAreaToContinuousHistorian7009, useCourse7009M9 } from '../engine/course7009M9'
import { requestAssignUnassignedDst7009, useM9ExplorerUi } from './Course7009M9ExplorerUi'
import { Course7009UploadDialog } from '../displays/Course7009PidStudio'
import { W10ErrorBox } from './W10Dialogs'

const IO_CARD_LABEL: Record<string, string> = { AI: 'Analog Input', AO: 'Analog Output', DI: 'Discrete Input', DO: 'Discrete Output' }

export const DRAG_TEMPLATE = 'application/x-bl-template'
export const DRAG_CLASS = 'application/x-bl-class'
export const DRAG_AREA = 'application/x-bl-area'
export const DRAG_CONTROLLER = 'application/x-bl-controller'
export const DRAG_CIOC = 'application/x-bl-cioc'
export const DRAG_UNASSIGNED_DST = 'application/x-bl-unassigned-dst'

export type LibrarySelection =
  | { kind: 'library' }
  | { kind: 'folder'; path: string[] }
  | { kind: 'template'; name: string; path: string[] }
  | { kind: 'advanced' }
  | { kind: 'emClasses' }
  | { kind: 'cmClasses' }
  | { kind: 'category'; name: string }
  | { kind: 'class'; name: string; view?: 'references' }
  | { kind: 'network' }
  | { kind: 'decom' }
  | { kind: 'ctlnet' }
  | { kind: 'alarmsEvents' }
  | { kind: 'continuousHistorian' }
  | { kind: 'ionet' }
  | { kind: 'cioc'; tag: string }
  | { kind: 'ioFolder'; controller: string }
  | { kind: 'ioCard'; cardId: string; label: string }
  | { kind: 'assignedIo'; controller: string }
  | { kind: 'controller'; tag: string; assigned?: boolean }
  /** Course DV-09 chapters 10-13: H1 cards, ports, devices and Library > Device Definitions (components/FieldbusUi.tsx). */
  | { kind: 'fieldbus'; id: string; label: string }
  | { kind: 'sim'; tag: string }
  | { kind: 'batch'; sel: BatchSel }

type Menu = { x: number; y: number; items: MenuItem[]; label: string }
type MenuItem = { label: string; onClick?: () => void; disabled?: string; separator?: boolean; danger?: boolean; submenu?: MenuItem[] }

const WHATS_THIS: Record<string, string> = {
  library: 'Library — reusable templates and Advanced Definitions (classes) for the database.',
  cmClasses: 'Control Module Classes — common properties (algorithms, conditions, alarms and displays) for a particular type of control module. Right-click to create a New Category.',
  category: 'Control Module Class Categories — organizational groupings of control module classes. Categories do not influence your control strategy in any way.',
  class: 'Control Module Class — a template from which control modules are created. Each instance has the same structure; only parameters with "Allow instance value to be configured" can be changed on an instance.',
  instance: 'Control Module — created from a Control Module Class by dragging the class onto a Plant Area. Its logic comes from the class.',
  template: 'Module Template — drag it onto a Control Module Class Category to create a new Control Module Class.',
  controller: 'Controller — drag a Plant Area here to assign its modules, then Download the controller.'
}

export const alertResult = <T,>(r: Result<T>): r is { ok: true; value: T } => {
  if (!r.ok) window.alert(r.error)
  return r.ok
}

function useMenu(): [Menu | null, (m: Menu | null) => void] {
  const [menu, setMenu] = useState<Menu | null>(null)
  useEffect(() => {
    if (!menu) return
    const close = (): void => setMenu(null)
    window.addEventListener('mousedown', close)
    window.addEventListener('scroll', close, true)
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('scroll', close, true) }
  }, [menu])
  return [menu, setMenu]
}

export function ContextMenu({ menu, onClose }: { menu: Menu; onClose: () => void }): JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ left: menu.x, top: menu.y })
  const [flyout, setFlyout] = useState<{ index: number; left: number; top: number; parentLeft: number } | null>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const { width, height } = el.getBoundingClientRect()
    setPos({ left: Math.max(4, Math.min(menu.x, window.innerWidth - width - 4)), top: Math.max(4, Math.min(menu.y, window.innerHeight - height - 4)) })
  }, [menu.x, menu.y])
  const openFlyout = (index: number, target: HTMLElement): void => {
    const r = target.getBoundingClientRect()
    setFlyout(f => (f?.index === index ? f : { index, left: r.right - 2, top: r.top - 4, parentLeft: r.left }))
  }
  const item = (it: MenuItem, key: number, onEnter?: () => void): JSX.Element =>
    <button key={key} role="menuitem" className={'ctx-item' + (it.danger ? ' danger' : '')} disabled={!!it.disabled} title={it.disabled}
      onMouseEnter={onEnter} onClick={() => { onClose(); it.onClick?.() }}>{it.label}</button>
  return <div ref={ref} className="ctx-menu lib-ctx-menu" role="menu" aria-label={`${menu.label} menu`} style={pos} onMouseDown={e => e.stopPropagation()}>
    <div className="ctx-label">{menu.label}</div>
    {menu.items.map((it, i) => it.separator ? <div key={i} className="ctx-sep" /> :
      it.submenu ? <button key={i} role="menuitem" aria-haspopup="menu" aria-expanded={flyout?.index === i}
        className={'ctx-item ctx-has-sub' + (flyout?.index === i ? ' open' : '')} disabled={!!it.disabled} title={it.disabled}
        onMouseEnter={e => openFlyout(i, e.currentTarget)} onClick={e => openFlyout(i, e.currentTarget)}>
        {it.label}<span className="ctx-arrow" aria-hidden>▸</span></button> :
      item(it, i, () => setFlyout(null)))}
    {flyout && menu.items[flyout.index]?.submenu && <Flyout key={flyout.index} {...flyout} label={menu.items[flyout.index].label}
      items={menu.items[flyout.index].submenu ?? []} render={item} />}
  </div>
}

/** A cascading submenu (Download ▸ ...); fixed so the scrolling parent menu does not clip it, flipped left at the screen edge. */
function Flyout({ left, top, parentLeft, label, items, render }: {
  left: number; top: number; parentLeft: number; label: string; items: MenuItem[]; render: (it: MenuItem, key: number) => JSX.Element
}): JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ left, top })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const { width, height } = el.getBoundingClientRect()
    setPos({ left: left + width > window.innerWidth - 4 ? Math.max(4, parentLeft - width + 2) : left, top: Math.max(4, Math.min(top, window.innerHeight - height - 4)) })
  }, [left, top, parentLeft])
  return <div ref={ref} className="ctx-menu lib-ctx-menu ctx-flyout" role="menu" aria-label={`${label} menu`} style={pos}>
    {items.map((it, j) => it.separator ? <div key={j} className="ctx-sep" /> : render(it, j))}
  </div>
}

type DvIconKind = 'database' | 'library' | 'sysconfig' | 'recipes' | 'setup' | 'strategies' | 'area' | 'unassignedio' | 'network' | 'decom' | 'ctlnet' | 'controller' | 'workstation' | 'folder' | 'item'
  | 'placeholder' | 'assignedmods' | 'hwalarms' | 'io' | 'iocard' | 'iochannel' | 'ionet' | 'cioc' | 'charms' | 'charm'

/** Outside Course 7009 the Physical Network kinds keep the generic look they always had. */
const GENERIC_KIND: Partial<Record<DvIconKind, DvIconKind>> = {
  placeholder: 'controller', assignedmods: 'folder', hwalarms: 'item', io: 'folder', iocard: 'item', iochannel: 'item',
  ionet: 'ctlnet', cioc: 'item', charms: 'folder', charm: 'item'
}

/** Course 7009: the Physical Network icons of DeltaV Explorer (course slides 72, 82, 89, 94). */
const EXPLORER_7009_ICON: Partial<Record<DvIconKind, JSX.Element>> = {
  controller: <><path d="M3,2.5 L5.5,1 V15 L3,13.5 Z" fill="#a9aeb5" stroke="#4a4f56" strokeWidth={0.5} /><rect x={5.5} y={1} width={7} height={14} fill="#2a2d31" stroke="#0e0f11" strokeWidth={0.6} /><rect x={7.5} y={3} width={3} height={1.3} fill="#7ed06b" /></>,
  placeholder: <><path d="M3,2.5 L5.5,1 V15 L3,13.5 Z" fill="#d4d7db" stroke="#8a8f96" strokeWidth={0.5} /><rect x={5.5} y={1} width={7} height={14} fill="#eceef0" stroke="#8a8f96" strokeWidth={0.6} /></>,
  workstation: <><rect x={1.5} y={2} width={13} height={9} fill="#1f5fbf" stroke="#0d2f66" strokeWidth={0.7} /><rect x={3} y={3.5} width={10} height={6} fill="#5b95ea" /><rect x={6.5} y={11} width={3} height={2} fill="#3f444b" /><rect x={4} y={13} width={8} height={1.6} fill="#3f444b" /></>,
  assignedmods: <><rect x={1} y={7.5} width={6} height={6} fill="#d23b2e" stroke="#7a1d14" strokeWidth={0.6} /><rect x={5} y={2} width={6} height={6} fill="#3fae3a" stroke="#1d5f1a" strokeWidth={0.6} /><rect x={9} y={7.5} width={6} height={6} fill="#2f5fd0" stroke="#17307a" strokeWidth={0.6} /></>,
  hwalarms: <><path d="M8,1.5 C5.6,1.5 4.6,3.4 4.6,6 V9 L2.6,11.6 H13.4 L11.4,9 V6 C11.4,3.4 10.4,1.5 8,1.5 Z" fill="#f2c94c" stroke="#8a6d12" strokeWidth={0.7} /><circle cx={8} cy={13.2} r={1.5} fill="#8a6d12" /></>,
  io: <><path d="M1.5,6 L6.5,1 L9.5,4 L4.5,9 Z" fill="#2f6fe0" stroke="#173a7a" strokeWidth={0.5} /><path d="M6.5,10.5 L11.5,5.5 L14.5,8.5 L9.5,13.5 Z" fill="#e0402f" stroke="#7a1d14" strokeWidth={0.5} /></>,
  iocard: <><rect x={4} y={1.5} width={8} height={13} rx={3} fill="#33373d" stroke="#0e0f11" strokeWidth={0.6} /><rect x={6} y={4} width={4} height={1.2} fill="#b9bec6" /><rect x={6} y={6.5} width={4} height={1.2} fill="#b9bec6" /></>,
  iochannel: <><rect x={5} y={2} width={6} height={12} rx={1.5} fill="#d9dce1" stroke="#5a5f68" strokeWidth={0.7} /><circle cx={8} cy={5.5} r={1.5} fill="#5a5f68" /><circle cx={8} cy={10.5} r={1.5} fill="#5a5f68" /></>,
  ionet: <><rect x={3} y={1} width={4} height={8.5} rx={1} fill="#2a2d31" /><rect x={4.2} y={9.5} width={1.6} height={3} fill="#2a2d31" /><rect x={7} y={11} width={8} height={3.5} fill="#c9a227" stroke="#6c560f" strokeWidth={0.5} /></>,
  cioc: <><rect x={2} y={1.5} width={12} height={13} fill="#1f2226" stroke="#000" strokeWidth={0.6} /><rect x={7} y={4} width={6} height={8} rx={1} fill="#e8f5ec" stroke="#7fb48f" strokeWidth={0.5} /><path d="M9,5.6 L11.6,8 L9,10.4 Z" fill="#2e9b4f" /></>,
  charms: <><rect x={2} y={2} width={12} height={12} rx={1} fill="#b9bec6" stroke="#3f444b" strokeWidth={0.6} /><path d="M5,2 V14 M8,2 V14 M11,2 V14" stroke="#3f444b" strokeWidth={1.2} /></>,
  charm: <><path d="M1,9 L6,4 H15 L10,9 Z" fill="#a7b6ae" stroke="#3d4a44" strokeWidth={0.6} /><path d="M1,9 H10 V12 H1 Z" fill="#5f6f68" stroke="#3d4a44" strokeWidth={0.6} /><path d="M10,9 L15,4 V7 L10,12 Z" fill="#46534d" stroke="#3d4a44" strokeWidth={0.6} /></>
}

/** 16px DeltaV Explorer container icons (database, Library, System Configuration, areas, network, nodes). In Course 7009 a node that
 *  was never downloaded carries the yellow "No configuration" indicator over its icon (slides 78 and 98). */
export function DvIcon({ kind: requested, noConfig = false }: { kind: DvIconKind; noConfig?: boolean }): JSX.Element {
  const c7009 = useUi(s => s.course) === '7009'
  const kind = c7009 ? requested : GENERIC_KIND[requested] ?? requested
  const explorer7009 = c7009 ? EXPLORER_7009_ICON[kind] : undefined
  const overlay = c7009 && noConfig
    ? <path d="M7.5,15.4 L11.75,7.4 L16,15.4 Z" fill="#ffff00" stroke="#00007f" strokeWidth={0.9} strokeLinejoin="round" data-no-config="" />
    : null
  if (explorer7009) return <svg width={16} height={16} viewBox="0 0 16 16" className="lib-ico" aria-hidden data-dv-icon={kind}>{explorer7009}{overlay}</svg>
  return <svg width={16} height={16} viewBox="0 0 16 16" className="lib-ico" aria-hidden data-dv-icon={kind}>
    {kind === 'database' && <><path d="M1,6 L8,2 L15,6 V14 H1 Z" fill="#c9cdd4" stroke="#5a5f68" /><rect x={3} y={8} width={3} height={6} fill="#b5413a" /><rect x={7} y={8} width={2} height={6} fill="#4f7cc4" /><rect x={10} y={8} width={3} height={6} fill="#6a9e48" /></>}
    {kind === 'library' && <><rect x={2} y={2} width={12} height={12} fill="#3d4148" /><rect x={4} y={4} width={2} height={8} fill="#c9cdd4" /><rect x={7} y={4} width={2} height={8} fill="#9aa1ab" /><rect x={10} y={4} width={2} height={8} fill="#c9cdd4" /></>}
    {kind === 'sysconfig' && <><rect x={1} y={2} width={9} height={11} fill="#4f6fa8" stroke="#283c63" /><rect x={8} y={5} width={7} height={9} fill="#9fb0c8" stroke="#3a4a66" /><rect x={3} y={4} width={5} height={2} fill="#c9d6ec" /></>}
    {kind === 'recipes' && <path d="M3,3 H12 Q14,3 14,5 V13 H5 Q3,13 3,11 Z" fill="#b8874a" stroke="#6c4a1f" />}
    {kind === 'setup' && <><circle cx={8} cy={8} r={5} fill="#7d838c" stroke="#3f444b" /><circle cx={8} cy={8} r={2} fill="#e3e6ea" /></>}
    {kind === 'strategies' && <><circle cx={5} cy={10} r={3.2} fill="#d7b52a" stroke="#806a12" /><circle cx={11} cy={10} r={3.2} fill="#5d9b39" stroke="#356e24" /><circle cx={8} cy={5} r={3.2} fill="#c0452f" stroke="#783721" /></>}
    {kind === 'area' && <><path d="M1,14 V7 L5,9 V7 L9,9 V4 H12 V14 Z" fill="#8a9099" stroke="#3f444b" /><rect x={10} y={2} width={2} height={3} fill="#5a5f68" /></>}
    {kind === 'unassignedio' && <><rect x={4} y={2} width={8} height={12} fill="#f1e6c2" stroke="#7a6a3a" /><path d="M6,6 H10 M6,9 H10" stroke="#7a6a3a" /></>}
    {kind === 'network' && <><rect x={1} y={2} width={6} height={5} fill="#4f6fa8" /><rect x={9} y={2} width={6} height={5} fill="#5d9b39" /><rect x={5} y={10} width={6} height={5} fill="#4f6fa8" /><path d="M4,7 V9 H12 V7 M8,9 V10" stroke="#3f444b" fill="none" /></>}
    {kind === 'decom' && <><rect x={3} y={2} width={10} height={12} fill="#6d6250" stroke="#3f3626" /><rect x={5} y={4} width={6} height={2} fill="#d8c27a" /></>}
    {kind === 'ctlnet' && <><rect x={2} y={2} width={12} height={12} fill="none" stroke="#2f5ca8" strokeDasharray="2 1" /><rect x={5} y={5} width={6} height={6} fill="#2f5ca8" /></>}
    {kind === 'controller' && <><rect x={2} y={2} width={12} height={12} fill="#e5c22b" stroke="#6e5a0b" /><text x={8} y={12} textAnchor="middle" fontSize={10} fontWeight={800} fill="#3f3626">C</text></>}
    {kind === 'workstation' && <><rect x={2} y={2} width={12} height={9} fill="#3f9b45" stroke="#1f5a23" /><rect x={5} y={12} width={6} height={2} fill="#3f444b" /></>}
    {kind === 'folder' && <path d="M1,4 H6 L7.5,6 H15 V14 H1 Z" fill="#e4c45b" stroke="#7b6a35" strokeWidth={0.7} />}
    {kind === 'item' && <rect x={3} y={3} width={10} height={10} fill="#fff" stroke="#5a5f68" />}
  </svg>
}

const NOT_MODELED = 'Not part of the Chapter 1 workshop; not modeled in BatchLive'
const sep: MenuItem = { label: '', separator: true }

/** A commissioned node that was never (totally) downloaded has no configuration (Course 7009 slide 98). */
const controllerNoConfig = (c: Controller): boolean => c.commissioned && !!c.trackDownload && c.downloadedConfig === undefined
const ciocNoConfig = (ci: CiocNode): boolean => ci.commissioned && ci.downloadedConfig === undefined

const NOT_7009_M2 = 'Not part of the Course 7009 Module 2 workshops'
const STATUS_AUTOMATIC = 'BatchLive keeps the download status (blue triangles) up to date automatically'
const NO_UPLOAD = 'There is no need to perform an upload in this workshop'

/** Course 7009: Download Status ▸, Download ▸ (with the download subsets of slide 99) and Verify without download, as on slides 80 and 104.
 *  A controller passes setupData (Module 5 Step 2: Download ▸ Changed Setup Data). */
function download7009Items(download: MenuItem, setupData?: () => void): MenuItem[] {
  return [
    { label: 'Download Status', submenu: [{ label: 'Update', disabled: STATUS_AUTOMATIC }, { label: 'Show Details', disabled: STATUS_AUTOMATIC }] },
    { label: 'Download', submenu: [download,
      { label: 'Setup Data', disabled: 'BatchLive sends the setup data with the total download' },
      setupData ? { label: 'Changed Setup Data', onClick: setupData }
        : { label: 'Changed Setup Data', disabled: 'Use Setup > Alarm Types or Named Sets > Download Changed Setup Data...' },
      { label: 'Controller Cold Restart Memory', disabled: NOT_7009_M2 },
      { label: 'Re-send Last Known Good Download', disabled: NOT_7009_M2 }] },
    { label: 'Verify without download', disabled: NOT_7009_M2 }
  ]
}

function LibIcon({ kind }: { kind: 'library' | 'folder' | 'category' | 'class' | 'template' | 'fb' | 'advanced' | 'classes' | 'network' | 'controller' | 'sim' | 'param' }): JSX.Element {
  const fill: Record<string, string> = { library: '#4b4f57', folder: '#e4c45b', category: '#e6a24a', advanced: '#7aa2c8', network: '#6b8fb3', controller: '#5f6f7f', param: '#2f5ca8' }
  if (kind === 'class' || kind === 'template' || kind === 'classes') return <span className="lib-ico" aria-hidden>
    <ModuleIcon kind="control" size={16} />{kind !== 'template' && <span className={'lib-ico-badge ' + kind}>{kind === 'class' ? 'C' : '▣'}</span>}
  </span>
  if (kind === 'sim') return <span className="lib-ico" aria-hidden><ModuleIcon kind="control" size={16} /></span>
  return <svg width={16} height={16} viewBox="0 0 16 16" className="lib-ico" aria-hidden>
    {kind === 'folder' || kind === 'category' ? <path d="M1,4 H6 L7.5,6 H15 V14 H1 Z" fill={fill[kind]} stroke="#7b6a35" strokeWidth={0.7} /> :
      kind === 'param' ? <><rect x={1} y={2} width={14} height={12} fill="#fff" stroke={fill.param} /><path d="M3,6 H13 M3,9 H13 M3,12 H9" stroke={fill.param} /></> :
        kind === 'fb' ? <rect x={2} y={2} width={12} height={12} fill="#292e25" stroke="#969a9c" /> :
          <rect x={2} y={2} width={12} height={12} rx={2} fill={fill[kind] ?? '#888'} />}
  </svg>
}

/** Classic "Exploring DeltaV" tree row: ⊞/⊟ box, dotted guides, optional blue download triangle, icon and label. */
export function TreeRow({ depth, open, onToggle, selected, icon, label, sub, pending, onClick, onDoubleClick, onContextMenu, onKeyDown, drag, drop, dataAttr, children }: {
  depth: number; open?: boolean; onToggle?: () => void; selected?: boolean; icon: ReactNode; label: ReactNode; sub?: string
  pending?: ReactNode
  onClick?: () => void; onDoubleClick?: () => void; onContextMenu?: (e: React.MouseEvent) => void; onKeyDown?: (e: React.KeyboardEvent) => void
  drag?: { type: string; value: string }; drop?: { accepts: string[]; onDrop: (type: string, value: string) => void }
  dataAttr?: Record<string, unknown>; children?: ReactNode
}): JSX.Element {
  const [over, setOver] = useState(false)
  const accepts = (e: DragEvent): string | undefined => drop?.accepts.find(t => e.dataTransfer.types.includes(t))
  return <>
    <div className={'tv-row exp-node lib-node' + (depth === 0 ? ' d0' : '') + (onToggle ? '' : ' leaf') + (selected ? ' sel' : '') + (over ? ' drop-over' : '')}
      style={{ '--d': depth } as React.CSSProperties} title={sub}
      {...dataAttr}
      tabIndex={selected ? 0 : -1}
      draggable={!!drag}
      onDragStart={drag ? e => { e.dataTransfer.setData(drag.type, drag.value); e.dataTransfer.setData('text/plain', drag.value); e.dataTransfer.effectAllowed = 'copyMove' } : undefined}
      onDragOver={drop ? e => { if (accepts(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setOver(true) } } : undefined}
      onDragLeave={drop ? () => setOver(false) : undefined}
      onDrop={drop ? e => { const t = accepts(e); setOver(false); if (t) { e.preventDefault(); drop.onDrop(t, e.dataTransfer.getData(t)) } } : undefined}
      onClick={onClick} onDoubleClick={onDoubleClick ?? onToggle} onKeyDown={onKeyDown}
      onContextMenu={onContextMenu ? e => { e.preventDefault(); onContextMenu(e) } : undefined}>
      <span className="tv-box exp-caret" onClick={e => { e.stopPropagation(); onToggle?.() }}>{onToggle ? (open ? '−' : '+') : ''}</span>
      {pending}
      <span className="tv-icon">{icon}</span>
      <span className="tv-label">{label}</span>
    </div>
    {open && children}
  </>
}
const Row = TreeRow

function InlineName({ value, onCommit, onCancel, label }: { value: string; onCommit: (v: string) => void; onCancel: () => void; label: string }): JSX.Element {
  const [text, setText] = useState(value)
  return <input aria-label={label} className="exp-area-editor" autoFocus value={text}
    onFocus={e => e.target.select()} onClick={e => e.stopPropagation()} onChange={e => setText(e.target.value)}
    onBlur={() => onCommit(text)}
    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); onCommit(text) } else if (e.key === 'Escape') { e.preventDefault(); onCancel() } }} />
}

// ---------------------------------------------------------------------------
// Library branch

export function LibraryTree({ selection, onSelect, depth = 0 }: { selection: LibrarySelection | null; onSelect: (s: LibrarySelection) => void; depth?: number }): JSX.Element {
  const categories = useLibrary(s => s.categories)
  const classes = useLibrary(s => s.classes)
  const drafts = useLibrary(s => s.drafts)
  const lib = useLibrary
  const openClassStudio = useUi(s => s.openClassStudio)
  const { aum } = useBatchEnabled()
  const batchSel = selection?.kind === 'batch' ? selection.sel : null
  const pickBatch = (s: BatchSel): void => onSelect({ kind: 'batch', sel: s })
  const [open, setOpen] = useState<Record<string, boolean>>({ Library: true, 'Advanced Definitions': true, cmClasses: true })
  const [renaming, setRenaming] = useState<{ kind: 'category' | 'class'; name: string } | null>(null)
  const [menu, setMenu] = useMenu()
  const toggle = (k: string): void => setOpen(o => ({ ...o, [k]: !o[k] }))
  const expand = (...keys: string[]): void => setOpen(o => ({ ...o, ...Object.fromEntries(keys.map(k => [k, true])) }))
  const is = (s: LibrarySelection): boolean => JSON.stringify(s) === JSON.stringify(selection)

  const newCategory = (parent: string | null): void => {
    const r = lib.getState().newCategory(parent)
    if (!alertResult(r)) return
    expand('cmClasses', ...(parent ? [`cat:${parent}`] : []))
    onSelect({ kind: 'category', name: r.value })
    setRenaming({ kind: 'category', name: r.value })
  }
  const dropOnCategory = (category: string) => (type: string, value: string): void => {
    if (type === DRAG_TEMPLATE) {
      const r = lib.getState().createClassFromTemplate(value, category)
      if (!alertResult(r)) return
      expand(`cat:${category}`)
      onSelect({ kind: 'class', name: r.value })
      setRenaming({ kind: 'class', name: r.value })
    } else if (type === DRAG_CLASS) alertResult(lib.getState().moveClass(value, category))
  }
  const commitRename = (next: string): void => {
    if (!renaming) return
    const r = renaming.kind === 'category' ? lib.getState().renameCategory(renaming.name, next) : lib.getState().renameClass(renaming.name, next)
    if (!alertResult(r)) return
    setRenaming(null)
    onSelect(renaming.kind === 'category' ? { kind: 'category', name: r.value } : { kind: 'class', name: r.value })
    if (renaming.kind === 'category') expand(`cat:${r.value}`)
  }
  const whatsThis = (key: string): void => window.alert(WHATS_THIS[key])

  const classMenu = (name: string, e: React.MouseEvent): void => setMenu({ x: e.clientX, y: e.clientY, label: name, items: [
    { label: 'Explore', onClick: () => onSelect({ kind: 'class', name }) },
    { label: 'Open with Control Studio', onClick: () => openClassStudio(name) },
    { label: 'Add Control Module Class', disabled: NOT_MODELED },
    { label: 'Configure', disabled: NOT_MODELED },
    { label: 'Hide Internal Structure', disabled: NOT_MODELED },
    { label: 'Show Internal Structure', disabled: NOT_MODELED },
    sep,
    { label: 'References...', onClick: () => onSelect({ kind: 'class', name, view: 'references' }) },
    { label: 'History Collection...', disabled: NOT_MODELED },
    sep,
    { label: 'Print', disabled: NOT_MODELED }, { label: 'Export', disabled: NOT_MODELED },
    sep,
    { label: 'Cut', disabled: 'Drag the class onto another category to move it' }, { label: 'Copy', disabled: NOT_MODELED }, { label: 'Paste', disabled: NOT_MODELED },
    sep,
    { label: 'Delete', danger: true, onClick: () => { void askConfirm(`Delete Control Module Class ${name}?`).then(ok => { if (ok) { alertResult(lib.getState().deleteClass(name)) } })} },
    { label: 'Rename', onClick: () => setRenaming({ kind: 'class', name }) },
    sep,
    { label: "What's this?", onClick: () => whatsThis('class') },
    { label: 'Add ShortCut', disabled: NOT_MODELED },
    sep,
    { label: 'Properties', onClick: () => onSelect({ kind: 'class', name }) }
  ] })

  const categoryMenu = (name: string, e: React.MouseEvent): void => setMenu({ x: e.clientX, y: e.clientY, label: name, items: [
    { label: 'Explore', onClick: () => onSelect({ kind: 'category', name }) },
    { label: 'New Control Module Class...', onClick: () => useBatchUi.getState().openDialog({ t: 'newCmClass', category: name }) },
    { label: 'New Category', onClick: () => newCategory(name) },
    sep,
    { label: 'Delete', danger: true, onClick: () => alertResult(lib.getState().deleteCategory(name)) },
    { label: 'Rename', onClick: () => setRenaming({ kind: 'category', name }) },
    sep,
    { label: "What's this?", onClick: () => whatsThis('category') },
    { label: 'Properties', onClick: () => onSelect({ kind: 'category', name }) }
  ] })

  const renderCategory = (cat: string, depth: number): JSX.Element => {
    const key = `cat:${cat}`
    const childCats = Object.values(categories).filter(c => c.parent === cat).map(c => c.name).sort()
    const childClasses = Object.values(classes).filter(c => c.category === cat).map(c => c.name).sort()
    return <Row key={cat} depth={depth} open={!!open[key]} onToggle={() => toggle(key)} selected={is({ kind: 'category', name: cat })}
      icon={<LibIcon kind="category" />} dataAttr={{ 'data-library-category': cat }}
      label={renaming?.kind === 'category' && renaming.name === cat ?
        <InlineName label="Category name" value={cat} onCommit={commitRename} onCancel={() => setRenaming(null)} /> : <span>{cat}</span>}
      onClick={() => onSelect({ kind: 'category', name: cat })}
      onContextMenu={e => { onSelect({ kind: 'category', name: cat }); categoryMenu(cat, e) }}
      drop={{ accepts: [DRAG_TEMPLATE, DRAG_CLASS], onDrop: dropOnCategory(cat) }}>
      {childCats.map(c => renderCategory(c, depth + 1))}
      {childClasses.map(name => <Row key={name} depth={depth + 1} selected={is({ kind: 'class', name })}
        icon={<LibIcon kind="class" />} dataAttr={{ 'data-library-class': name }}
        label={renaming?.kind === 'class' && renaming.name === name ?
          <InlineName label="Class name" value={name} onCommit={commitRename} onCancel={() => setRenaming(null)} /> : <span>{name}{drafts[name] ? ' *' : ''}</span>}
        sub="Control Module Class"
        drag={{ type: DRAG_CLASS, value: name }}
        onClick={() => onSelect({ kind: 'class', name })}
        onDoubleClick={() => openClassStudio(name)}
        onContextMenu={e => { onSelect({ kind: 'class', name }); classMenu(name, e) }} />)}
      <DeviceClassRows category={cat} depth={depth + 1} sel={batchSel} onSelect={pickBatch} />
    </Row>
  }

  const renderTemplates = (nodes: TemplateNode[], depth: number, path: string[]): JSX.Element[] => nodes.map(node => {
    const p = [...path, node.name]
    const key = `tpl:${p.join('/')}`
    if (node.kind === 'folder') return <Row key={key} depth={depth} open={!!open[key]} onToggle={() => toggle(key)}
      selected={is({ kind: 'folder', path: p })} icon={<LibIcon kind={path.length === 0 ? 'classes' : 'folder'} />} label={<span>{node.name}</span>}
      onClick={() => onSelect({ kind: 'folder', path: p })}>
      {renderTemplates(node.children ?? [], depth + 1, p)}
    </Row>
    return <Row key={key} depth={depth} selected={is({ kind: 'template', name: node.name, path: p })}
      icon={<LibIcon kind={node.kind === 'module-template' ? 'template' : 'fb'} />} label={<span>{node.name}</span>}
      sub={node.kind === 'module-template' && !node.modeled ? 'not modeled' : undefined}
      dataAttr={{ 'data-library-template': node.name }}
      drag={{ type: DRAG_TEMPLATE, value: node.name }}
      onClick={() => onSelect({ kind: 'template', name: node.name, path: p })}
      onContextMenu={e => { onSelect({ kind: 'template', name: node.name, path: p }); setMenu({ x: e.clientX, y: e.clientY, label: node.name, items: [
        { label: 'Explore', onClick: () => onSelect({ kind: 'template', name: node.name, path: p }) },
        { label: "What's this?", onClick: () => whatsThis('template') },
        { label: 'Properties', onClick: () => onSelect({ kind: 'template', name: node.name, path: p }) }
      ] }) }} />
  })

  const roots = Object.values(categories).filter(c => c.parent === null).map(c => c.name).sort((a, b) => a.localeCompare(b))
  return <div data-library="tree" onKeyDown={e => {
    if (e.key === 'F2' && selection?.kind === 'class') setRenaming({ kind: 'class', name: selection.name })
    if (e.key === 'F2' && selection?.kind === 'category') setRenaming({ kind: 'category', name: selection.name })
  }} tabIndex={-1}>
    <Row depth={depth} open={!!open.Library} onToggle={() => toggle('Library')} selected={is({ kind: 'library' })}
      icon={<DvIcon kind="library" />} label={<span>Library</span>} onClick={() => onSelect({ kind: 'library' })}
      onContextMenu={e => setMenu({ x: e.clientX, y: e.clientY, label: 'Library', items: [{ label: "What's this?", onClick: () => whatsThis('library') }] })}>
      {renderTemplates(LIBRARY_TEMPLATES, depth + 1, [])}
      <DeviceDefinitionRows depth={depth + 1} selection={selection} onSelect={onSelect} />
      <Row depth={depth + 1} open={!!open['Advanced Definitions']} onToggle={() => toggle('Advanced Definitions')} selected={is({ kind: 'advanced' })}
        icon={<LibIcon kind="advanced" />} label={<span>Advanced Definitions</span>} onClick={() => onSelect({ kind: 'advanced' })}>
        <EmClassTree depth={depth + 2} sel={batchSel} onSelect={pickBatch} />
        <Row depth={depth + 2} open={!!open.cmClasses} onToggle={() => toggle('cmClasses')} selected={is({ kind: 'cmClasses' })}
          icon={<LibIcon kind="classes" />} label={<span>Control Module Classes</span>} dataAttr={{ 'data-library-node': 'Control Module Classes' }}
          onClick={() => onSelect({ kind: 'cmClasses' })}
          onContextMenu={e => { onSelect({ kind: 'cmClasses' }); setMenu({ x: e.clientX, y: e.clientY, label: 'Control Module Classes', items: [
            { label: 'Explore', onClick: () => onSelect({ kind: 'cmClasses' }) },
            { label: 'New Category', onClick: () => newCategory(null) },
            sep,
            { label: 'Print', disabled: NOT_MODELED }, { label: 'Export', disabled: NOT_MODELED },
            sep,
            { label: "What's this?", onClick: () => whatsThis('cmClasses') }
          ] }) }}>
          {roots.map(c => renderCategory(c, depth + 3))}
        </Row>
        {aum && <>
          <BatchClassTree cls="pcell" depth={depth + 2} sel={batchSel} onSelect={pickBatch} />
          <BatchClassTree cls="unit" depth={depth + 2} sel={batchSel} onSelect={pickBatch} />
          <BatchClassTree cls="phase" depth={depth + 2} sel={batchSel} onSelect={pickBatch} />
        </>}
      </Row>
    </Row>
    {menu && <ContextMenu menu={menu} onClose={() => setMenu(null)} />}
  </div>
}

// ---------------------------------------------------------------------------
// Physical Network branch (controllers accept dropped Plant Areas)

export function PhysicalNetworkTree({ selection, onSelect, depth = 0, onWorkstation, workstationSelected = false }: {
  selection: LibrarySelection | null; onSelect: (s: LibrarySelection) => void; depth?: number
  /** ProfessionalPLUS workstation node (Licensing Properties). */
  onWorkstation?: () => void; workstationSelected?: boolean
}): JSX.Element {
  const controllers = useStore(s => s.hardware.controllers)
  const placeholders = useStore(s => s.hardware.placeholders)
  const ciocs = useStore(s => s.hardware.ciocs)
  const workstationAreas = useStore(s => s.hardware.workstationAreas)
  const histEnabled7009 = useCourse7009M9(s => s.historianEnabled)
  const histAreas7009 = useCourse7009M9(s => s.historianAreas)
  const histDownloaded7009 = useCourse7009M9(s => s.historianDownloaded)
  const course = useUi(s => s.course)
  const traditionalCards = useStore(s => s.hardware.traditionalCards)
  const serialCards = useStore(s => s.hardware.serialCards)
  const ioCards = (tag: string): TraditionalCard[] => Object.values(traditionalCards ?? {}).filter(card => card.controllerTag === tag && !card.fieldbus && !card.serial && !card.charm).sort((a, b) => a.slot - b.slot)
  const lib = useLibrary()
  const batch = useBatch()
  const dp = useDownloadPending()
  const { batch: batchOn } = useBatchEnabled()
  const [open, setOpen] = useState<Record<string, boolean>>({ network: true, ctlnet: true })
  const [menu, setMenu] = useMenu()
  const [downloading, setDownloading] = useState<string | null>(null)
  const [upload7009Tag, setUpload7009Tag] = useState<string | null>(null)
  const [cardError7009, setCardError7009] = useState<string | null>(null)
  const toggle = (k: string): void => setOpen(o => ({ ...o, [k]: !o[k] }))
  const assignArea = (controller: string) => (_type: string, area: string): void => {
    const r = useLibrary.getState().assignArea(area, controller)
    if (alertResult(r)) { onSelect({ kind: 'controller', tag: controller }); setOpen(o => ({ ...o, [controller]: true })) }
  }
  const assignBatch = (controller: string) => (type: string, name: string): void => {
    const r = type === DRAG_PCELL ? useBatch.getState().assignCell(name, controller) : null
    if (type === DRAG_UNIT) { useBatchUi.getState().openDialog({ t: 'assignNode', unit: name, contained: true, controller }); return }
    if (r && alertResult(r)) { onSelect({ kind: 'controller', tag: controller }); setOpen(o => ({ ...o, [controller]: true })) }
  }
  const unitsOn = (tag: string): string[] => Object.entries(batch.unitAssignments).filter(([, c]) => c === tag).map(([u]) => u).sort()
  const pendingFor = (tag: string): boolean => dp.controller(tag)
  const tri = <span className="tv-pending" title="Download required">▲</span>
  const all = Object.values(controllers)
  const node = (c: Controller, d: number): JSX.Element => {
    const count = Object.values(lib.assignments).filter(x => x === c.tag).length
    return <Row key={c.tag} depth={d} open={!!open[c.tag]} onToggle={() => toggle(c.tag)}
      selected={selection?.kind === 'controller' && selection.tag === c.tag && !selection.assigned} icon={<DvIcon kind="controller" noConfig={controllerNoConfig(c)} />}
      pending={pendingFor(c.tag) ? <span className="tv-pending" title="Download required">▲</span> : undefined}
      label={<span>{c.tag}</span>} sub={`${c.description} · ${controllerIsDown(c) ? 'not communicating' : 'commissioned'} · ${count} assigned module(s)`}
      dataAttr={{ 'data-controller': c.tag }}
      onClick={() => onSelect({ kind: 'controller', tag: c.tag })}
      drop={{ accepts: [DRAG_AREA, DRAG_PCELL, DRAG_UNIT], onDrop: (type, v) => (type === DRAG_AREA ? assignArea(c.tag)(type, v) : assignBatch(c.tag)(type, v)) }}
      drag={c.commissioned ? undefined : { type: DRAG_CONTROLLER, value: c.tag }}
      onContextMenu={e => { onSelect({ kind: 'controller', tag: c.tag }); setMenu({ x: e.clientX, y: e.clientY, label: c.tag, items: course === '7009' && c.commissioned ? [
        // Course 7009 slide 80 (the commissioned controller's menu), followed by Help and Properties.
        { label: 'Explore', onClick: () => onSelect({ kind: 'controller', tag: c.tag }) },
        sep,
        ...download7009Items({ label: 'Controller', onClick: () => useCtlUi.getState().open({ t: 'download', tag: c.tag }) }, () => useCtlUi.getState().open({ t: 'setupData', tag: c.tag })),
        { label: 'Diagnose', onClick: openDiagnostics },
        { label: 'Upload', disabled: NO_UPLOAD },
        { label: 'History Collection...', disabled: NOT_7009_M2 },
        { label: 'Licensing', disabled: NOT_7009_M2, submenu: [] },
        { label: 'System Alarm Management', disabled: NOT_7009_M2 },
        { label: 'Commission', disabled: `${c.tag} is already commissioned` },
        { label: 'Decommission', onClick: () => useM2Ui.getState().open({ t: 'decommission', tag: c.tag }) },
        sep,
        { label: 'Help', onClick: () => useM2Ui.getState().open({ t: 'statusHelp', tag: c.tag }) },
        { label: 'Properties', onClick: () => { onSelect({ kind: 'controller', tag: c.tag }); useCtlUi.getState().open({ t: 'props', tag: c.tag }) } }
      ] : [
        { label: 'Explore', onClick: () => onSelect({ kind: 'controller', tag: c.tag }) },
        c.commissioned ? { label: 'Download ▸ Controller...', onClick: () => (c.trackDownload ? useCtlUi.getState().open({ t: 'download', tag: c.tag }) : setDownloading(c.tag)) }
          : { label: 'Commission...', onClick: () => useCtlUi.getState().open({ t: 'commission', tag: c.tag }) },
        { label: 'Upload', disabled: 'There is no need to perform an upload in this workshop' },
        ...(c.commissioned ? [
          { label: 'Auto-Sense I/O Cards...', onClick: () => useCtlUi.getState().open({ t: 'sense', tag: c.tag }) },
          { label: course === '7009' ? 'Help' : 'Help ▸ Status Indicators', onClick: () => useM2Ui.getState().open({ t: 'statusHelp', tag: c.tag }) },
          { label: 'Decommission', danger: true, onClick: () => useM2Ui.getState().open({ t: 'decommission', tag: c.tag }) }
        ] : []),
        sep,
        ...(course === '7009' ? [] : [{ label: "What's this?", onClick: () => window.alert(WHATS_THIS.controller) }]),
        { label: 'Properties', onClick: () => { onSelect({ kind: 'controller', tag: c.tag }); useCtlUi.getState().open({ t: 'props', tag: c.tag }) } }
      ] }) }}>
      <Row depth={d + 1} open={course === '7009' ? !!open[`${c.tag}:assigned`] : undefined}
        onToggle={course === '7009' && count > 0 ? () => toggle(`${c.tag}:assigned`) : undefined}
        icon={<DvIcon kind="assignedmods" />} label={<span>Assigned Modules</span>} sub={`${count} module(s)`}
        pending={pendingFor(c.tag) ? tri : undefined}
        selected={selection?.kind === 'controller' && selection.tag === c.tag && !!selection.assigned}
        onClick={() => onSelect({ kind: 'controller', tag: c.tag, assigned: true })}>
        {course === '7009' && Object.entries(lib.assignments).filter(([, ctl]) => ctl === c.tag).map(([modTag]) => (
          <Row
            key={modTag}
            depth={d + 2}
            icon={<ModuleIcon kind="control" size={14} />}
            label={<span>{modTag}</span>}
            dataAttr={{ 'data-assigned-module': modTag }}
            onClick={() => useUi.getState().select(modTag)}
            onDoubleClick={() => useUi.getState().openStudio(modTag)}
            onContextMenu={e => {
              setMenu({
                x: e.clientX,
                y: e.clientY,
                label: modTag,
                items: [
                  { label: 'Open', submenu: [{ label: 'Open with Control Studio', onClick: () => useUi.getState().openStudio(modTag) }] },
                  ...(useStore.getState().modules[modTag]?.type === 'PID' ? [{ label: 'Upload', onClick: () => setUpload7009Tag(modTag) }] : [])
                ]
              })
            }}
          />
        ))}
      </Row>
      {course === '7009' && c.commissioned && <Row depth={d + 1} icon={<DvIcon kind="hwalarms" />} label={<span>Hardware Alarms</span>}
        sub={`Hardware alarms of ${c.tag} (the course keeps the defaults)`} onClick={() => onSelect({ kind: 'controller', tag: c.tag })} />}
      {c.commissioned && c.trackDownload && <Row depth={d + 1} open={!!open[`${c.tag}:io`]} onToggle={() => toggle(`${c.tag}:io`)} icon={<DvIcon kind="io" />}
        selected={selection?.kind === 'ioFolder' && selection.controller === c.tag}
        onClick={() => onSelect({ kind: 'ioFolder', controller: c.tag })}
        label={<span>I/O</span>} sub={`${ioCards(c.tag).length + serialCardsOf(serialCards, c.tag).length} card(s)`} pending={pendingFor(c.tag) ? tri : undefined} dataAttr={{ 'data-io': c.tag }}
        onContextMenu={e => { onSelect({ kind: 'ioFolder', controller: c.tag }); setMenu({ x: e.clientX, y: e.clientY, label: 'I/O', items: [
          { label: 'Explore', onClick: () => { toggle(`${c.tag}:io`); onSelect({ kind: 'ioFolder', controller: c.tag }) } },
          { label: 'New Card...', onClick: () => (featureEnabled('fieldbus') ? useFbUi.getState().open({ t: 'newCard', controller: c.tag }) : useSerialUi.getState().open({ t: 'newCard', controller: c.tag })) },
          { label: 'Auto-Sense I/O Cards...', onClick: () => useCtlUi.getState().open({ t: 'sense', tag: c.tag }) },
          sep,
          { label: "What's this?", onClick: () => window.alert('I/O — the cards of this controller. Auto-sense detects the installed cards; New Card configures a placeholder for a card (for example the Serial card) before it is connected.') },
          { label: 'Properties', disabled: 'Not modeled' }] }) }}>
        {ioCards(c.tag).map(card => {
          const cardLabel = `C${String(card.slot).padStart(2, '0')}`
          return <Row key={card.id} depth={d + 2} open={!!open[card.id]} onToggle={() => toggle(card.id)} icon={<DvIcon kind="iocard" />}
            selected={selection?.kind === 'ioCard' && selection.cardId === card.id}
            onClick={() => onSelect({ kind: 'ioCard', cardId: card.id, label: cardLabel })}
            onContextMenu={course === '7009' ? e => {
              onSelect({ kind: 'ioCard', cardId: card.id, label: cardLabel })
              setMenu({
                x: e.clientX,
                y: e.clientY,
                label: cardLabel,
                items: [
                  { label: 'Explore', onClick: () => toggle(card.id) },
                  {
                    label: 'Download',
                    submenu: [{
                      label: 'Card',
                      onClick: () => {
                        const err = downloadChannelCard7009(card.id)
                        if (err) setCardError7009(err)
                      }
                    }]
                  }
                ]
              })
            } : undefined}
            label={<span>{cardLabel}</span>} sub={course === '7009' ? CARD_TYPE_LABEL[card.type] : `${IO_CARD_LABEL[card.type]} card, 8 channels`} dataAttr={{ 'data-io-card': card.id }}>
            {card.channels.map(ch => <Row key={ch.channel} depth={d + 3} icon={<DvIcon kind="iochannel" />} label={<span>{channelName(ch.channel)}</span>}
              sub={`${ch.dst || '(unnamed)'}${ch.enabled ? ' · enabled' : ''}`} dataAttr={{ 'data-io-channel': `${card.id}/${channelName(ch.channel)}` }}
              drop={course === '7009' ? {
                accepts: [DRAG_UNASSIGNED_DST],
                onDrop: (_t, dst) => requestAssignUnassignedDst7009(dst, {
                  kind: 'traditional',
                  cardId: card.id,
                  channel: ch.channel,
                  prevDst: ch.dst,
                  label: `${c.tag}/${cardLabel}/${channelName(ch.channel)}`
                })
              } : undefined}
              onClick={() => onSelect({ kind: 'ioCard', cardId: card.id, label: cardLabel })}
              onDoubleClick={() => useCtlUi.getState().open({ t: 'channel', cardId: card.id, channel: ch.channel })}
              onContextMenu={e => { setMenu({ x: e.clientX, y: e.clientY, label: `${channelName(ch.channel)}`, items: [
                { label: 'Properties', onClick: () => useCtlUi.getState().open({ t: 'channel', cardId: card.id, channel: ch.channel }) }] }) }} />)}
          </Row>
        })}
        {serialCardsOf(serialCards, c.tag).map(card => <Row key={card.id} depth={d + 2} open={!!open[card.id]} onToggle={() => toggle(card.id)} icon={<DvIcon kind="item" />}
          label={<span>{slotName(card.slot)}</span>} sub={`Serial card${card.placeholder ? ' (placeholder)' : ''}, 2 ports${card.deployed ? '' : ' · not downloaded'}`} dataAttr={{ 'data-io-serial-card': card.id }}
          pending={!card.deployed || JSON.stringify(card.deployed) !== JSON.stringify(card.configured) ? tri : undefined}
          onContextMenu={e => { setMenu({ x: e.clientX, y: e.clientY, label: slotName(card.slot), items: [
            { label: 'Explore', onClick: () => toggle(card.id) },
            { label: 'Download ▸ Card...', onClick: () => useSerialUi.getState().open({ t: 'download', cardId: card.id }) },
            { label: 'Delete', danger: true, onClick: () => { void askConfirm(`Delete serial card ${slotName(card.slot)}?`).then(yes => { if (yes) { const err = useStore.getState().removeSerialCard(card.id); if (err) window.alert(err) } }) } },
            sep,
            { label: 'Properties', disabled: 'The ports are configured with Pn > Properties' }] }) }}>
          {SERIAL_PORT_IDS.map(portId => { const port = card.configured.ports[portId]; const devices = Object.values(port.devices)
            return <Row key={portId} depth={d + 3} open={!!open[`${card.id}/${portId}`]} onToggle={devices.length ? () => toggle(`${card.id}/${portId}`) : undefined} icon={<DvIcon kind="item" />}
              label={<span>{portId}</span>} sub={`Port · ${port.enabled ? 'enabled' : 'disabled'} · ${port.mode === 'MASTER' ? 'master' : 'slave'}`} dataAttr={{ 'data-serial-port': `${card.id}/${portId}` }}
              onDoubleClick={() => useSerialUi.getState().open({ t: 'port', cardId: card.id, port: portId })}
              onContextMenu={e => { setMenu({ x: e.clientX, y: e.clientY, label: portId, items: [
                { label: 'Explore', onClick: () => toggle(`${card.id}/${portId}`) },
                { label: 'New Serial device', onClick: () => { setOpen(o => ({ ...o, [`${card.id}/${portId}`]: true })); useSerialUi.getState().open({ t: 'device', cardId: card.id, port: portId }) } },
                { label: 'Diagnose', disabled: 'Use Diagnostics (Physical Network display)' },
                sep,
                { label: "What's this?", onClick: () => window.alert('Serial port — each port communicates with as many as 16 serial devices over RS232 (one device) or RS422/485.') },
                { label: 'Properties', onClick: () => useSerialUi.getState().open({ t: 'port', cardId: card.id, port: portId }) }] }) }}>
              {devices.map(dev => <Row key={dev.name} depth={d + 4} open={!!open[`${card.id}/${portId}/${dev.name}`]} onToggle={Object.keys(dev.datasets).length ? () => toggle(`${card.id}/${portId}/${dev.name}`) : undefined}
                icon={<DvIcon kind="item" />} label={<span>{dev.name}</span>} sub={`Serial I/O device · address ${dev.address}${dev.description ? ` · ${dev.description}` : ''}`}
                dataAttr={{ 'data-serial-device': `${card.id}/${portId}/${dev.name}` }}
                onDoubleClick={() => useSerialUi.getState().open({ t: 'device', cardId: card.id, port: portId, device: dev.name })}
                onContextMenu={e => { setMenu({ x: e.clientX, y: e.clientY, label: dev.name, items: [
                  { label: 'Explore', onClick: () => toggle(`${card.id}/${portId}/${dev.name}`) },
                  { label: 'New Dataset', onClick: () => { setOpen(o => ({ ...o, [`${card.id}/${portId}/${dev.name}`]: true })); useSerialUi.getState().open({ t: 'dataset', cardId: card.id, port: portId, device: dev.name }) } },
                  { label: 'Delete', danger: true, onClick: () => { const err = useStore.getState().removeSerialDevice(card.id, portId, dev.name); if (err) window.alert(err) } },
                  sep,
                  { label: 'Properties', onClick: () => useSerialUi.getState().open({ t: 'device', cardId: card.id, port: portId, device: dev.name }) }] }) }}>
                {Object.values(dev.datasets).map(ds => <Row key={ds.name} depth={d + 5} icon={<DvIcon kind="item" />} label={<span>{ds.name}</span>}
                  sub={`Dataset ${ds.tag} · ${ds.direction === 'OUTPUT' ? 'output' : 'input'} · ${PLC_TABLE_LABEL[ds.plcTable]} · ${datasetDstName(ds, 0)}`}
                  dataAttr={{ 'data-serial-dataset': `${card.id}/${portId}/${dev.name}/${ds.name}` }}
                  onDoubleClick={() => useSerialUi.getState().open({ t: 'dataset', cardId: card.id, port: portId, device: dev.name, dataset: ds.name })}
                  onContextMenu={e => { setMenu({ x: e.clientX, y: e.clientY, label: ds.name, items: [
                    { label: 'Delete', danger: true, onClick: () => { const err = useStore.getState().removeSerialDataset(card.id, portId, dev.name, ds.name); if (err) window.alert(err) } },
                    sep,
                    { label: 'Properties', onClick: () => useSerialUi.getState().open({ t: 'dataset', cardId: card.id, port: portId, device: dev.name, dataset: ds.name }) }] }) }} />)}
              </Row>)}
            </Row> })}
        </Row>)}
        <FieldbusTreeRows controller={c.tag} depth={d + 2} selection={selection} onSelect={onSelect} />
      </Row>}
      {c.commissioned && Object.keys(ciocs ?? {}).length > 0 && <Row depth={d + 1} open={open[`${c.tag}:assignedio`] !== false}
        onToggle={() => setOpen(o => ({ ...o, [`${c.tag}:assignedio`]: o[`${c.tag}:assignedio`] === false }))}
        selected={selection?.kind === 'assignedIo' && selection.controller === c.tag}
        onClick={() => onSelect({ kind: 'assignedIo', controller: c.tag })}
        icon={<DvIcon kind="io" />} label={<span>Assigned I/O</span>}
        pending={course === '7009' && Object.values(ciocs ?? {}).some(ci => ciocOnController(ci, c.tag) && dp.cioc(ci.tag)) ? tri : undefined}
        sub={`${Object.values(ciocs ?? {}).filter(ci => ciocOnController(ci, c.tag)).length} CIOC(s)`}
        dataAttr={{ 'data-assigned-io': c.tag }}
        drop={{ accepts: [DRAG_CIOC], onDrop: (_t, ciocTag) => { const err = assignCiocToController(ciocTag, c.tag); if (err) window.alert(err) } }}>
        {Object.values(ciocs ?? {}).filter(ci => ciocOnController(ci, c.tag)).map(ci => (
          <Row key={ci.tag} depth={d + 2} icon={<DvIcon kind="cioc" noConfig={ciocNoConfig(ci)} />} label={<span>{ci.tag} ({c.tag})</span>}
            sub={`${ciocCharmsOn(ci, c.tag).filter(x => x.enabled).length} enabled CHARM(s)`}
            dataAttr={{ 'data-assigned-cioc': ci.tag }}
            onClick={() => onSelect({ kind: 'cioc', tag: ci.tag })} />
        ))}
      </Row>}
      {unitsOn(c.tag).map(u => <Row key={u} depth={d + 1} icon={<BatchIcon kind="unit" />} label={<span>{u}</span>} sub="Assigned unit module"
        dataAttr={{ 'data-controller-unit': u }}
        selected={selection?.kind === 'batch' && selection.sel.t === 'unit' && selection.sel.name === u}
        pending={unitDownloadState(batch, u) !== 'current' ? <span className="tv-pending" title="Download required">▲</span> : undefined}
        onClick={() => onSelect({ kind: 'batch', sel: { t: 'unit', name: u } })} />)}
    </Row>
  }
  return <div data-library="network">
    <Row depth={depth} open={!!open.network} onToggle={() => toggle('network')} selected={selection?.kind === 'network'}
      icon={<DvIcon kind="network" />} pending={dp.anyController ? tri : undefined} label={<span>Physical Network</span>} onClick={() => onSelect({ kind: 'network' })}
      onContextMenu={e => { onSelect({ kind: 'network' }); setMenu({ x: e.clientX, y: e.clientY, label: 'Physical Network', items: [
        { label: 'Explore', onClick: () => onSelect({ kind: 'network' }) },
        { label: 'Export', onClick: () => useSecUi.getState().open({ t: 'export', kind: 'physical-network', names: [] }) }] }) }}>
      <Row depth={depth + 1} open={!!open.decom}
        onToggle={all.some(c => !c.commissioned) || Object.values(ciocs ?? {}).some(ci => !ci.commissioned) ? () => toggle('decom') : undefined}
        selected={selection?.kind === 'decom'} icon={<DvIcon kind="decom" />} label={<span>Decommissioned Nodes</span>}
        onClick={() => onSelect({ kind: 'decom' })}>
        {all.filter(c => !c.commissioned).map(c => node(c, depth + 2))}
        {Object.values(ciocs ?? {}).filter(ci => !ci.commissioned).map(ci => (
          <Row key={ci.tag} depth={depth + 2} icon={<DvIcon kind="cioc" />} label={<span>{ci.tag}</span>}
            sub="CHARMs I/O Card · decommissioned"
            dataAttr={{ 'data-decom-cioc': ci.tag }}
            drag={{ type: DRAG_CIOC, value: ci.tag }}
            onClick={() => onSelect({ kind: 'decom' })}
            onContextMenu={e => { setMenu({ x: e.clientX, y: e.clientY, label: ci.tag, items: [
              { label: 'Commission...', onClick: () => useM2Ui.getState().open({ t: 'commissionCioc', tag: ci.tag }) }
            ] }) }} />
        ))}
      </Row>
      <Row depth={depth + 1} open={!!open.ctlnet} onToggle={() => toggle('ctlnet')} selected={selection?.kind === 'ctlnet'}
        icon={<DvIcon kind="ctlnet" />} pending={dp.anyController ? tri : undefined} label={<span>Control Network</span>}
        dataAttr={{ 'data-ctlnet': 'true' }}
        onClick={() => onSelect({ kind: 'ctlnet' })}
        onContextMenu={e => { onSelect({ kind: 'ctlnet' }); const decom = Object.values(controllers).find(x => !x.commissioned); setMenu({ x: e.clientX, y: e.clientY, label: 'Control Network', items: course === '7009' ? [
          // Course 7009 slide 104.
          { label: 'Explore', onClick: () => onSelect({ kind: 'ctlnet' }) },
          { label: 'New', submenu: [{ label: 'Controller', disabled: 'In BatchLive add a controller placeholder from the Physical Network display' }, { label: 'Workstation', disabled: NOT_7009_M2 }] },
          sep,
          ...download7009Items({ label: 'Control Network', onClick: () => useM2Ui.getState().open({ t: 'downloadNetwork' }) }),
          { label: 'Diagnose', onClick: openDiagnostics },
          { label: 'Configure I/O', disabled: NOT_7009_M2 },
          { label: 'Commission Controller', disabled: decom ? undefined : 'There is no decommissioned controller',
            onClick: decom ? () => useCtlUi.getState().open({ t: 'commission', tag: decom.tag }) : undefined },
          { label: 'Upload', disabled: NO_UPLOAD }
        ] : [
          { label: 'Explore', onClick: () => onSelect({ kind: 'ctlnet' }) },
          { label: 'Download ▸ Control Network...', onClick: () => useM2Ui.getState().open({ t: 'downloadNetwork' }) }
        ] }) }}
        drop={{ accepts: [DRAG_CONTROLLER], onDrop: (_type, tag) => useCtlUi.getState().open({ t: 'commission', tag }) }}>
        {onWorkstation && <Row depth={depth + 2} selected={workstationSelected} icon={<DvIcon kind="workstation" />}
          open={batchOn || course === '7009' ? open.proplus !== false : undefined}
          onToggle={batchOn || course === '7009' ? () => setOpen(o => ({ ...o, proplus: o.proplus === false })) : undefined}
          label={<span>PROPLUS</span>} sub="ProfessionalPLUS workstation (simulated) — Licensing Properties" onClick={onWorkstation}
          onContextMenu={e => { setMenu({ x: e.clientX, y: e.clientY, label: 'PROPLUS', items: [
            { label: 'Explore', onClick: onWorkstation },
            ...(useUi.getState().course === 'DV-09' || useUi.getState().course === '7009' ? [{ label: 'Licensing ▸ Licensing Properties', onClick: onWorkstation }] : []),
            ...(useUi.getState().course === 'DV-09' || useUi.getState().course === '7009' ? [{ label: 'Download ▸ Workstation...', onClick: () => useSecUi.getState().open({ t: 'workstation' }) },
              ...(useUi.getState().course === '7009' ? [{ label: 'Download ▸ Alarm Help...', onClick: () => useAlarmHelpUi.getState().open({ t: 'downloadWs', workstation: 'PROPLUS' }) }] : []),
              ...(batchOn ? [{ label: 'Download ▸ Batch Equipment...', onClick: () => useExecUi.getState().openDialog({ t: 'downloadEquipment' }) }] : [])] :
              [{ label: 'Download ▸ Workstation...', onClick: () => useExecUi.getState().openDialog({ t: 'downloadEquipment' }), disabled: batchOn ? undefined : 'Enable Batch in System Preferences first' }]),
            { label: 'Properties', onClick: onWorkstation }] }) }}
          dataAttr={{ 'data-workstation': 'PROPLUS' }}>
          {course === '7009' && <Row depth={depth + 3} icon={<DvIcon kind="item" />} label={<span>Alarms And Events</span>}
            sub={`Subsystem · ${(workstationAreas ?? ['AREA_A']).join(', ')}`}
            selected={selection?.kind === 'alarmsEvents'}
            dataAttr={{ 'data-alarms-events': 'PROPLUS' }}
            drop={{ accepts: [DRAG_AREA], onDrop: (_t, area) => { const err = assignWorkstationArea(area); if (err) window.alert(err) } }}
            onClick={() => onSelect({ kind: 'alarmsEvents' })}
            onContextMenu={e => { onSelect({ kind: 'alarmsEvents' }); setMenu({ x: e.clientX, y: e.clientY, label: 'Alarms And Events', items: [
              { label: 'Explore', onClick: () => onSelect({ kind: 'alarmsEvents' }) },
              { label: 'Assign Area...', onClick: () => useM2Ui.getState().open({ t: 'assignArea' }) },
              { label: 'Properties', onClick: () => useM2Ui.getState().open({ t: 'chronicleProps' }) }
            ] }) }} />}
          {course === '7009' && <Row depth={depth + 3} icon={<DvIcon kind="item" />} label={<span>Continuous Historian</span>}
            pending={histEnabled7009 && !histDownloaded7009 ? tri : undefined}
            sub={`Subsystem · ${histEnabled7009 ? 'Enabled' : 'Disabled'}${histAreas7009.length ? ` · ${histAreas7009.join(', ')}` : ''}`}
            selected={selection?.kind === 'continuousHistorian'}
            dataAttr={{ 'data-continuous-historian': 'PROPLUS' }}
            drop={{
              accepts: [DRAG_AREA],
              onDrop: (_t, area) => {
                const err = assignAreaToContinuousHistorian7009(area)
                if (err) setCardError7009(err)
              }
            }}
            onClick={() => onSelect({ kind: 'continuousHistorian' })}
            onDoubleClick={() => useM9ExplorerUi.getState().open({ t: 'historianProps' })}
            onContextMenu={e => {
              onSelect({ kind: 'continuousHistorian' })
              setMenu({
                x: e.clientX,
                y: e.clientY,
                label: 'Continuous Historian',
                items: [
                  { label: 'Explore', onClick: () => onSelect({ kind: 'continuousHistorian' }) },
                  { label: 'Assign Area...', onClick: () => useM9ExplorerUi.getState().open({ t: 'historianAssignArea' }) },
                  {
                    label: 'Download',
                    submenu: [{ label: 'Continuous Historian', onClick: () => useM9ExplorerUi.getState().open({ t: 'historianDownload' }) }]
                  },
                  sep,
                  { label: 'Properties', onClick: () => useM9ExplorerUi.getState().open({ t: 'historianProps' }) }
                ]
              })
            }} />}
          {batchOn && <ExecutiveRows depth={depth + 3} selection={selection} onSelect={onSelect} />}
          {batchOn && <Row depth={depth + 3} icon={<BatchIcon kind="subsystem" />} label={<span>Batch Historian</span>}
            sub="Subsystem" dataAttr={{ 'data-subsystem': 'Batch Historian' }} selected={selection?.kind === 'batch' && selection.sel.t === 'subsystem' && selection.sel.name === 'Batch Historian'}
            onClick={() => onSelect({ kind: 'batch', sel: { t: 'subsystem', name: 'Batch Historian' } })}
            onContextMenu={e => { onSelect({ kind: 'batch', sel: { t: 'subsystem', name: 'Batch Historian' } }); setMenu({ x: e.clientX, y: e.clientY, label: 'Batch Historian', items: [
              { label: 'Explore', onClick: () => onSelect({ kind: 'batch', sel: { t: 'subsystem', name: 'Batch Historian' } }) },
              { label: 'Historian Administration Tool', onClick: () => { useWindows.getState().minimize('explorer'); useUi.getState().navigate('histadmin') } },
              { label: 'Properties', onClick: () => useHistUi.getState().open() }] }) }} />}
          {batchOn && <Row depth={depth + 3} icon={<BatchIcon kind="subsystem" />} label={<span>Campaign Manager</span>}
            sub="Subsystem" dataAttr={{ 'data-subsystem': 'Campaign Manager' }} selected={selection?.kind === 'batch' && selection.sel.t === 'subsystem' && selection.sel.name === 'Campaign Manager'}
            onClick={() => onSelect({ kind: 'batch', sel: { t: 'subsystem', name: 'Campaign Manager' } })}
            onContextMenu={e => { onSelect({ kind: 'batch', sel: { t: 'subsystem', name: 'Campaign Manager' } }); setMenu({ x: e.clientX, y: e.clientY, label: 'Campaign Manager', items: [
              { label: 'Explore', onClick: () => onSelect({ kind: 'batch', sel: { t: 'subsystem', name: 'Campaign Manager' } }) },
              { label: 'Client Configuration', onClick: () => useCampUi.getState().open('clientConfig') },
              { label: 'Properties', onClick: () => useCampUi.getState().open('props') }] }) }} />}
        </Row>}
        {Object.values(placeholders ?? {}).map(ph => (
          <Row key={`ph:${ph.name}`} depth={depth + 2} icon={<DvIcon kind="placeholder" />} label={<span>{ph.name}</span>}
            sub={`Controller placeholder${ph.description ? ` · ${ph.description}` : ''}`}
            dataAttr={{ 'data-placeholder': ph.name }}
            drop={{ accepts: [DRAG_CONTROLLER], onDrop: (_t, rawTag) => {
              if (course === '7009') { useM2Ui.getState().open({ t: 'recommission', rawTag, placeholder: ph.name }); return }
              const err = recommissionToPlaceholder(rawTag, ph.name); if (err) window.alert(err) } }}
            onContextMenu={e => { setMenu({ x: e.clientX, y: e.clientY, label: `${ph.name} (placeholder)`, items: [
              { label: 'Commission Controller...', onClick: () => useM2Ui.getState().open({ t: 'recommission', rawTag: all.find(c => !c.commissioned)?.tag ?? '', placeholder: ph.name }) },
              { label: 'Delete', danger: true, onClick: () => { const err = useStore.getState().deletePlaceholder(ph.name); if (err) window.alert(err) } }
            ] }) }} />
        ))}
        {all.filter(c => c.commissioned).map(c => node(c, depth + 2))}
        {Object.keys(ciocs ?? {}).length > 0 && <Row depth={depth + 2} open={open.ionet !== false}
          onToggle={() => setOpen(o => ({ ...o, ionet: o.ionet === false }))}
          selected={selection?.kind === 'ionet'} icon={<DvIcon kind="ionet" />} label={<span>I/O Network</span>}
          pending={Object.values(ciocs ?? {}).some(ci => dp.cioc(ci.tag)) ? tri : undefined}
          dataAttr={{ 'data-ionet': 'true' }}
          onClick={() => onSelect({ kind: 'ionet' })}
          drop={{ accepts: [DRAG_CIOC], onDrop: (_t, tag) => useM2Ui.getState().open({ t: 'commissionCioc', tag }) }}
          onContextMenu={e => { onSelect({ kind: 'ionet' }); const uncom = Object.values(ciocs ?? {}).find(ci => !ci.commissioned); setMenu({ x: e.clientX, y: e.clientY, label: 'I/O Network', items: [
            { label: 'Explore', onClick: () => onSelect({ kind: 'ionet' }) },
            { label: 'Commission CIOC...', disabled: uncom ? undefined : 'No decommissioned CIOC', onClick: uncom ? () => useM2Ui.getState().open({ t: 'commissionCioc', tag: uncom.tag }) : undefined }
          ] }) }}>
          {Object.values(ciocs ?? {}).filter(ci => ci.commissioned).map(ci => (
            <Row key={ci.tag} depth={depth + 3} open={open[`cioc:${ci.tag}`] !== false}
              onToggle={() => setOpen(o => ({ ...o, [`cioc:${ci.tag}`]: o[`cioc:${ci.tag}`] === false }))}
              selected={selection?.kind === 'cioc' && selection.tag === ci.tag}
              icon={<DvIcon kind="cioc" noConfig={ciocNoConfig(ci)} />} pending={dp.cioc(ci.tag) ? tri : undefined}
              label={<span>{ciocDisplayController(ci) ? `${ci.tag} (${ciocDisplayController(ci)})` : ci.tag}</span>}
              sub={`CHARMs I/O Card${ciocDisplayController(ci) ? ` · assigned to ${ciocDisplayController(ci)}` : ' · unassigned'}`}
              dataAttr={{ 'data-cioc': ci.tag }}
              drag={{ type: DRAG_CIOC, value: ci.tag }}
              onClick={() => onSelect({ kind: 'cioc', tag: ci.tag })}
              onContextMenu={e => { onSelect({ kind: 'cioc', tag: ci.tag }); setMenu({ x: e.clientX, y: e.clientY, label: ci.tag, items: [
                { label: 'Explore', onClick: () => onSelect({ kind: 'cioc', tag: ci.tag }) },
                { label: 'Auto-Sense CHARMs...', onClick: () => useM2Ui.getState().open({ t: 'senseCioc', tag: ci.tag }) },
                { label: 'Assign to Controller...', onClick: () => useM2Ui.getState().open({ t: 'assignCioc', cioc: ci.tag }) },
                sep,
                { label: 'Properties', onClick: () => useM2Ui.getState().open({ t: 'ciocProps', tag: ci.tag }) }
              ] }) }}>
              {ci.charmsSensed && <Row depth={depth + 4} open={open[`charms:${ci.tag}`] !== false}
                onToggle={() => setOpen(o => ({ ...o, [`charms:${ci.tag}`]: o[`charms:${ci.tag}`] === false }))}
                onClick={() => onSelect({ kind: 'cioc', tag: ci.tag })}
                icon={<DvIcon kind="charms" />} pending={dp.cioc(ci.tag) ? tri : undefined}
                label={<span>CHARMs</span>} sub={`${ci.charms.length} slot(s)`} dataAttr={{ 'data-charms-folder': ci.tag }}>
                {ci.charms.map(ch => (
                  <Row key={ch.slot} depth={depth + 5} icon={<DvIcon kind="charm" />} pending={dp.cioc(ci.tag) ? tri : undefined}
                    label={<span>{charmSlotName(ch.slot)}{charmController(ci, ch) ? ` (${charmController(ci, ch)})` : ''}</span>}
                    sub={`${charmFunctionalityLabel(ch.functionality)} · ${ch.dst || '(unnamed)'}${ch.enabled ? ' · enabled' : ' · disabled'}`}
                    dataAttr={{ 'data-charm-slot': `${ci.tag}/${charmSlotName(ch.slot)}` }}
                    drop={course === '7009' ? {
                      accepts: [DRAG_UNASSIGNED_DST],
                      onDrop: (_t, dst) => requestAssignUnassignedDst7009(dst, {
                        kind: 'charm',
                        ciocTag: ci.tag,
                        slot: ch.slot,
                        prevDst: ch.dst,
                        label: `${ci.tag}/${charmSlotName(ch.slot)}`
                      })
                    } : undefined}
                    onDoubleClick={() => useM2Ui.getState().open({ t: 'charm', cioc: ci.tag, slot: ch.slot })}
                    onContextMenu={e => { setMenu({ x: e.clientX, y: e.clientY, label: charmSlotName(ch.slot), items: [
                      { label: 'Properties', onClick: () => useM2Ui.getState().open({ t: 'charm', cioc: ci.tag, slot: ch.slot }) }
                    ] }) }} />
                ))}
              </Row>}
              {course === '7009' && <Row depth={depth + 4} icon={<DvIcon kind="hwalarms" />} label={<span>Hardware Alarms</span>}
                sub={`Hardware alarms of ${ci.tag} (the course keeps the defaults)`} onClick={() => onSelect({ kind: 'cioc', tag: ci.tag })} />}
            </Row>
          ))}
        </Row>}
      </Row>
    </Row>
    {menu && <ContextMenu menu={menu} onClose={() => setMenu(null)} />}
    {downloading && <ControllerDownloadDialog controller={downloading} onClose={() => setDownloading(null)} />}
    {upload7009Tag && <Course7009UploadDialog tag={upload7009Tag} onClose={() => setUpload7009Tag(null)} />}
    {cardError7009 && <W10ErrorBox error={cardError7009} onClose={() => setCardError7009(null)} />}
  </div>
}
const STATE_LABEL: Record<DownloadState, string> = {
  unassigned: 'Not assigned', 'not-downloaded': 'Not downloaded', pending: 'Download pending', current: 'Downloaded'
}

export function ControllerDownloadDialog({ controller, tag, onClose }: { controller: string; tag?: string; onClose: () => void }): JSX.Element {
  const lib = useLibrary()
  const [report, setReport] = useState<DownloadReport | null>(null)
  const tags = tag ? [tag] : Object.entries(lib.assignments).filter(([, c]) => c === controller).map(([t]) => t).sort()
  const go = (): void => {
    const r = tag ? lib.downloadModule(tag) : lib.downloadController(controller)
    if (alertResult(r)) setReport(r.value)
  }
  return <SimulatorDialog className="module-download-dialog lib-download-dialog" label={tag ? `Download ${tag}` : `Download Controller ${controller}`} onClose={onClose}>
    {!report ? <>
      <p>{tag ? `Download ${tag} to ${controller}?` : `Download the configuration of controller ${controller}? The following modules are assigned to it:`}</p>
      <div className="lib-download-list">
        {tags.length ? tags.map(t => <div key={t}><b>{t}</b> <span className="exp-sub">{lib.instances[t] ? STATE_LABEL[downloadState(lib, t)] : 'Configured'}</span></div>) :
          <i>No modules are assigned. Drag a Plant Area onto {controller} first.</i>}
      </div>
      <div className="traditional-channel-form">
        <button className="tbtn sm" onClick={go}>Download</button>
        <button className="tbtn sm" onClick={onClose}>Cancel</button>
      </div>
    </> : <>
      <p role="status">Download of {report.target} completed: {report.downloaded.length} module(s) downloaded, 0 Error(s) and {report.warnings.length} Warning(s).</p>
      {report.warnings.length > 0 && <ul className="lib-download-warnings">{report.warnings.map(w => <li key={w}>⚠ {w}</li>)}</ul>}
      <p className="exp-hint">The configuration database already holds these values, so no upload is required.</p>
      <div className="traditional-channel-form"><button className="tbtn sm" onClick={onClose}>OK</button></div>
    </>}
  </SimulatorDialog>
}

// ---------------------------------------------------------------------------
// Right-hand "Contents of" pane for library / network selections

export interface ContentsRow {
  key: string; icon: ReactNode; name: string; type: string
  drag?: { type: string; value: string }; onOpen?: () => void; onClick?: () => void; onContextMenu?: (e: React.MouseEvent) => void
  data?: Record<string, string>; selected?: boolean
}

/** Right-hand "Contents of" pane in Details view: Name / Type columns, as in Exploring DeltaV. */
export function ContentsList({ rows, empty, extraColumn }: { rows: ContentsRow[]; empty?: ReactNode; extraColumn?: { title: string; value: (r: ContentsRow) => ReactNode } }): JSX.Element {
  const [picked, setPicked] = useState<string | null>(null)
  return <table className="dvx-details" role="grid">
    <thead><tr><th>Name</th><th>Type</th>{extraColumn && <th>{extraColumn.title}</th>}</tr></thead>
    <tbody>
      {rows.map(r => <tr key={r.key} className={(r.selected ?? picked === r.key) ? 'sel' : undefined} draggable={!!r.drag} {...r.data}
        onDragStart={r.drag ? e => { e.dataTransfer.setData(r.drag!.type, r.drag!.value); e.dataTransfer.setData('text/plain', r.drag!.value) } : undefined}
        onClick={() => { setPicked(r.key); r.onClick?.() }} onDoubleClick={r.onOpen}
        onContextMenu={e => { setPicked(r.key); if (r.onContextMenu) { e.preventDefault(); r.onContextMenu(e) } }}>
        <td><span className="dvx-name">{r.icon}<span>{r.name}</span></span></td><td>{r.type}</td>
        {extraColumn && <td>{extraColumn.value(r)}</td>}
      </tr>)}
      {!rows.length && empty && <tr><td colSpan={extraColumn ? 3 : 2} className="dvx-empty">{empty}</td></tr>}
    </tbody>
  </table>
}

export function LibraryDetail({ selection, onSelect }: { selection: LibrarySelection; onSelect: (s: LibrarySelection) => void }): JSX.Element {
  const lib = useLibrary()
  const main = useStore()
  const batch = useBatch()
  const { aum } = useBatchEnabled()
  const openClassStudio = useUi(s => s.openClassStudio)
  const c7009 = useUi(s => s.course) === '7009'
  const [downloading, setDownloading] = useState<string | null>(null)
  const [menu, setMenu] = useMenu()
  const pane = (body: ReactNode, actions?: ReactNode, notes?: ReactNode): JSX.Element => <div className="dvx-contents">
    {actions && <div className="dvx-actions">{actions}</div>}{body}{notes}</div>
  const tplType = (n: TemplateNode): string => n.kind === 'folder' ? 'Folder' : n.kind === 'module-template' ? 'Module Template' : n.kind === 'composite-template' ? 'Composite Template' : 'Function Block Template'

  switch (selection.kind) {
    case 'batch':
      return <BatchDetail sel={selection.sel} onSelect={s => onSelect({ kind: 'batch', sel: s })} />
    case 'fieldbus':
      return <FieldbusDetail id={selection.id} />
    case 'library':
      return pane(<ContentsList rows={[
        ...LIBRARY_TEMPLATES.map(n => ({ key: n.name, icon: <LibIcon kind="classes" />, name: n.name, type: 'Templates', onOpen: () => onSelect({ kind: 'folder', path: [n.name] }) })),
        { key: 'adv', icon: <LibIcon kind="advanced" />, name: 'Advanced Definitions', type: 'Advanced Definitions', onOpen: () => onSelect({ kind: 'advanced' }) }
      ]} />)
    case 'folder': {
      let nodes: TemplateNode[] = LIBRARY_TEMPLATES
      for (const name of selection.path) nodes = nodes.find(n => n.name === name)?.children ?? []
      return pane(<ContentsList rows={nodes.map(n => ({ key: n.name, icon: <LibIcon kind={n.kind === 'folder' ? 'folder' : n.kind === 'module-template' ? 'template' : 'fb'} />,
        name: n.name, type: tplType(n), data: n.kind === 'folder' ? undefined : { 'data-contents-template': n.name },
        drag: n.kind === 'folder' ? undefined : { type: DRAG_TEMPLATE, value: n.name },
        onOpen: n.kind === 'folder' ? () => onSelect({ kind: 'folder', path: [...selection.path, n.name] }) : () => onSelect({ kind: 'template', name: n.name, path: [...selection.path, n.name] }) }))} />)
    }
    case 'template': {
      const node = findTemplate(selection.name)?.node
      const io = templateIoNote(selection.name)
      return pane(<table className="exp-props-table"><tbody>
        <tr><td className="k">Path</td><td className="v">Library/{selection.path.join('/')}</td></tr>
        <tr><td className="k">Type</td><td className="v">{selection.path[0] === 'ModuleTemplates' ? 'Module Template' : selection.path[0] === 'CompositeTemplates' ? 'Composite Template' : 'Function Block Template'}</td></tr>
        {node?.description && <tr><td className="k">Description</td><td className="v">{node.description}</td></tr>}
        {io && <tr><td className="k">I/O (-XY suffix)</td><td className="v">{io}</td></tr>}
        <tr><td className="k">Use</td><td className="v">{selection.name === 'ANALOG' ? 'Drag onto a Control Module Class Category to create a Control Module Class (one AI1 block, HI/LO alarms).' :
          selection.name === 'DISCRETE' ? 'Drag onto a plant area (Control Strategies) to create a control module with one DI1 block and a Discrete Alarm; rename it, then edit it in Control Studio (course DV-09 XVSTAT-101).' :
          'Reference only in BatchLiveTrainer — Chapter 1 drags ModuleTemplates/Monitoring/ANALOG; the Chapter 5 valve and motor classes (NC_VALVE, 2STAGE_VALVE, AGIT_MTR, OUT_PMP) are provided in Control Module Classes.'}</td></tr>
      </tbody></table>)
    }
    case 'advanced':
      return pane(<ContentsList rows={[
        { key: 'em', icon: <LibIcon kind="classes" />, name: 'Equipment Module Classes', type: 'Equipment Module Classes', onOpen: () => onSelect({ kind: 'emClasses' }) },
        { key: 'cm', icon: <LibIcon kind="classes" />, name: 'Control Module Classes', type: 'Control Module Classes', onOpen: () => onSelect({ kind: 'cmClasses' }) },
        ...(aum ? (['pcell', 'unit', 'phase'] as const).map(cls => ({ key: cls, icon: <BatchIcon kind={cls === 'pcell' ? 'pcellClass' : cls === 'unit' ? 'unitClass' : 'phaseClass'} />,
          name: ROOT_LABEL[cls], type: ROOT_LABEL[cls], onOpen: () => onSelect({ kind: 'batch', sel: { t: 'root', cls } }) })) : [])
      ]} />)
    case 'emClasses':
      return <EmDetail sel={{ t: 'emRoot' }} onSelect={s => onSelect({ kind: 'batch', sel: s })} />
    case 'cmClasses':
      return pane(<ContentsList rows={Object.values(lib.categories).filter(c => c.parent === null).sort((a, b) => a.name.localeCompare(b.name))
        .map(c => ({ key: c.name, icon: <LibIcon kind="category" />, name: c.name, type: 'Control Module Class Category', onOpen: () => onSelect({ kind: 'category', name: c.name }) }))} />)
    case 'category': {
      const cats = Object.values(lib.categories).filter(c => c.parent === selection.name)
      const cls = Object.values(lib.classes).filter(c => c.category === selection.name)
      return pane(<ContentsList rows={[
        ...cats.map(c => ({ key: c.name, icon: <LibIcon kind="category" />, name: c.name, type: 'Control Module Class Category', onOpen: () => onSelect({ kind: 'category', name: c.name }) })),
        ...cls.map(c => ({ key: c.name, icon: <LibIcon kind="class" />, name: c.name, type: 'Control Module Class', data: { 'data-contents-class': c.name },
          drag: { type: DRAG_CLASS, value: c.name }, onClick: () => onSelect({ kind: 'class', name: c.name }), onOpen: () => openClassStudio(c.name) })),
        ...Object.values(CM_DEVICE_CLASSES).filter(c => c.category === selection.name).map(c => ({ key: `d${c.name}`, icon: <LibIcon kind="class" />, name: c.name,
          type: `Control Module Class (${c.template})`, drag: { type: DRAG_CM_DEVICE, value: c.name }, onOpen: () => onSelect({ kind: 'batch', sel: { t: 'cmDevice', name: c.name } }) }))
      ]} empty={`Empty. Drag Library ▸ ModuleTemplates ▸ Monitoring ▸ ANALOG onto ${selection.name} to create a class.`} />)
    }
    case 'class': {
      const cls = lib.classes[selection.name]
      if (!cls) return <div className="exp-empty">Class not found.</div>
      const users = Object.values(lib.instances).filter(i => i.className === cls.name)
      const d = cls.definition
      return pane(<>
        <ContentsList rows={configurableParams(d).map(p => ({ key: p.path, icon: <LibIcon kind="param" />, name: p.name, type: PARAM_TYPE_LABEL[p.def.type] }))}
          extraColumn={{ title: 'Default value', value: r => formatParamValue(getParam(d, r.key)!) }} />
        <div className="exp-props-alarms" data-references={cls.name}>
          <div className="exp-props-subhead">References — modules created from {cls.name} (revision {cls.revision}{lib.drafts[cls.name] ? ', unsaved changes in Control Studio' : ''})</div>
          <ContentsList rows={users.map(i => ({ key: i.tag, icon: <ModuleIcon kind="control" size={16} />, name: i.tag, type: `Control Module (${i.area})` }))}
            empty="No modules use this class yet. Drag it onto a Plant Area." />
        </div>
      </>, <button className="tbtn sm" onClick={() => openClassStudio(cls.name)}>Open with Control Studio</button>)
    }
    case 'network':
      return pane(<ContentsList rows={[
        { key: 'decom', icon: <DvIcon kind="decom" />, name: 'Decommissioned Nodes', type: 'Decommissioned Nodes', onOpen: () => onSelect({ kind: 'decom' }) },
        { key: 'ctl', icon: <DvIcon kind="ctlnet" />, name: 'Control Network', type: 'Control Network', onOpen: () => onSelect({ kind: 'ctlnet' }) }
      ]} />)
    case 'decom':
      return pane(<ContentsList rows={[
        ...Object.values(main.hardware.controllers).filter(c => !c.commissioned)
          .map(c => ({ key: c.tag, icon: <DvIcon kind="controller" />, name: c.tag, type: 'Controller', onOpen: () => useCtlUi.getState().open({ t: 'commission', tag: c.tag }) })),
        ...Object.values(main.hardware.ciocs ?? {}).filter(ci => !ci.commissioned)
          .map(ci => ({ key: ci.tag, icon: <DvIcon kind="cioc" />, name: ci.tag, type: 'CHARMs I/O Card', onOpen: () => useM2Ui.getState().open({ t: 'commissionCioc', tag: ci.tag }) }))
      ]} empty="No decommissioned nodes."
      extraColumn={c7009 ? { title: 'MAC Address', value: r => (main.hardware.controllers[r.key] ? controllerMacAddress(r.key) : '') } : undefined} />)
    case 'ctlnet':
      return pane(<ContentsList rows={[
        ...Object.values(main.hardware.controllers).filter(c => c.commissioned)
          .map(c => ({ key: c.tag, icon: <DvIcon kind="controller" noConfig={controllerNoConfig(c)} />, name: c.tag, type: 'Controller', onOpen: () => onSelect({ kind: 'controller', tag: c.tag }) })),
        ...Object.values(main.hardware.placeholders ?? {})
          .map(ph => ({ key: `ph:${ph.name}`, icon: <DvIcon kind="placeholder" />, name: ph.name, type: 'Controller Placeholder', onOpen: () => useM2Ui.getState().open({ t: 'recommission', rawTag: Object.values(main.hardware.controllers).find(c => !c.commissioned)?.tag ?? '', placeholder: ph.name }) })),
        { key: 'proplus', icon: <DvIcon kind="workstation" />, name: 'PROPLUS', type: 'ProfessionalPLUS Workstation', onOpen: () => onSelect({ kind: 'alarmsEvents' }) },
        ...(Object.keys(main.hardware.ciocs ?? {}).length ? [{ key: 'ionet', icon: <DvIcon kind="ionet" />, name: 'I/O Network', type: 'I/O Network', onOpen: () => onSelect({ kind: 'ionet' }) }] : [])
      ]} empty="No nodes." />,
      <button className="tbtn sm" onClick={() => useM2Ui.getState().open({ t: 'downloadNetwork' })}>Download Control Network...</button>)
    case 'alarmsEvents':
      return pane(<ContentsList rows={(main.hardware.workstationAreas ?? ['AREA_A']).map(a => ({
        key: a, icon: <DvIcon kind="area" />, name: a, type: 'Plant Area'
      }))} empty="No areas assigned." />,
      <><button className="tbtn sm" onClick={() => useM2Ui.getState().open({ t: 'assignArea' })}>Assign Area...</button>
        <button className="tbtn sm" onClick={() => useM2Ui.getState().open({ t: 'chronicleProps' })}>Properties...</button></>)
    case 'continuousHistorian': {
      const m9 = useCourse7009M9.getState()
      return pane(
        <ContentsList
          rows={m9.historianAreas.map(a => ({ key: a, icon: <DvIcon kind="area" />, name: a, type: 'Plant Area' }))}
          empty="No plant areas assigned to Continuous Historian yet. Drag PLANT_AREA_B onto Continuous Historian."
        />,
        <>
          <button className="tbtn sm" onClick={() => useM9ExplorerUi.getState().open({ t: 'historianProps' })}>Properties...</button>
          <button className="tbtn sm" onClick={() => useM9ExplorerUi.getState().open({ t: 'historianAssignArea' })}>Assign Area...</button>
          <button className="tbtn sm" onClick={() => useM9ExplorerUi.getState().open({ t: 'historianDownload' })}>Download Continuous Historian...</button>
        </>
      )
    }
    case 'ionet':
      return pane(<ContentsList rows={Object.values(main.hardware.ciocs ?? {}).filter(ci => ci.commissioned)
        .map(ci => ({ key: ci.tag, icon: <DvIcon kind="cioc" noConfig={ciocNoConfig(ci)} />, name: ci.tag, type: `CHARMs I/O Card${ciocDisplayController(ci) ? ` (${ciocDisplayController(ci)})` : ''}`, onOpen: () => onSelect({ kind: 'cioc', tag: ci.tag }) }))}
        empty="No commissioned CIOCs. Drag CIOC-33343A from Decommissioned Nodes onto I/O Network." />)
    case 'cioc': {
      const ci = main.hardware.ciocs?.[selection.tag]
      if (!ci) return <div className="exp-empty">CIOC not found.</div>
      return pane(<ContentsList rows={ci.charms.map(ch => ({
        key: String(ch.slot),
        icon: <DvIcon kind="charm" />,
        name: charmSlotName(ch.slot),
        type: `${charmFunctionalityLabel(ch.functionality)} · ${ch.enabled ? 'Enabled' : 'Disabled'}`,
        onOpen: () => useM2Ui.getState().open({ t: 'charm', cioc: ci.tag, slot: ch.slot }),
        onContextMenu: (e: React.MouseEvent) => setMenu({ x: e.clientX, y: e.clientY, label: charmSlotName(ch.slot), items: [
          { label: 'Properties', onClick: () => useM2Ui.getState().open({ t: 'charm', cioc: ci.tag, slot: ch.slot }) }
        ] })
      }))} extraColumn={{ title: 'Device Tag', value: r => ci.charms.find(x => String(x.slot) === r.key)?.dst || '—' }}
      empty="Auto-sense CHARMs to list installed slots." />,
      <><button className="tbtn sm" onClick={() => useM2Ui.getState().open({ t: 'senseCioc', tag: ci.tag })}>Auto-Sense CHARMs...</button>
        <button className="tbtn sm" onClick={() => useM2Ui.getState().open({ t: 'assignCioc', cioc: ci.tag })}>Assign to Controller...</button>{menu && <ContextMenu menu={menu} onClose={() => setMenu(null)} />}</>)
    }
    case 'ioFolder': {
      const cards = Object.values(main.hardware.traditionalCards ?? {})
        .filter(card => card.controllerTag === selection.controller && !card.fieldbus && !card.serial && !card.charm)
        .sort((a, b) => a.slot - b.slot)
      return pane(<ContentsList rows={cards.map(card => {
        const label = `C${String(card.slot).padStart(2, '0')}`
        return {
          key: card.id,
          icon: <DvIcon kind="iocard" />,
          name: label,
          type: c7009 ? CARD_TYPE_LABEL[card.type] : `${IO_CARD_LABEL[card.type]} Card (8 channels)`,
          onOpen: () => onSelect({ kind: 'ioCard', cardId: card.id, label })
        }
      })} empty="No I/O cards sensed yet. Right-click I/O > Auto-Sense I/O Cards..." />,
      <button className="tbtn sm" onClick={() => useCtlUi.getState().open({ t: 'sense', tag: selection.controller })}>Auto-Sense I/O Cards...</button>)
    }
    case 'ioCard': {
      const card = main.hardware.traditionalCards?.[selection.cardId]
      if (!card) return <div className="exp-empty">I/O card not found.</div>
      return pane(<>
        <ContentsList rows={card.channels.map(ch => ({
          key: String(ch.channel),
          icon: <DvIcon kind="iochannel" />,
          name: channelName(ch.channel),
          type: c7009 ? CHANNEL_TYPE_LABEL[card.type] : `${IO_CARD_LABEL[card.type]} · ${ch.enabled ? 'Enabled' : 'Disabled'}`,
          data: { 'data-contents-channel': `${card.id}/${channelName(ch.channel)}` },
          onOpen: () => useCtlUi.getState().open({ t: 'channel', cardId: card.id, channel: ch.channel }),
          onContextMenu: (e: React.MouseEvent) => setMenu({ x: e.clientX, y: e.clientY, label: channelName(ch.channel), items: [
            { label: 'Properties', onClick: () => useCtlUi.getState().open({ t: 'channel', cardId: card.id, channel: ch.channel }) }
          ] })
        }))} extraColumn={{ title: 'Device Tag', value: r => card.channels.find(x => String(x.channel) === r.key)?.dst || '—' }} />
        {menu && <ContextMenu menu={menu} onClose={() => setMenu(null)} />}
      </>)
    }
    case 'assignedIo': {
      const assigned = Object.values(main.hardware.ciocs ?? {}).filter(ci => ciocOnController(ci, selection.controller))
      const unassigned = Object.values(main.hardware.ciocs ?? {}).find(ci => ci.commissioned && ci.assignedController !== selection.controller)
      return pane(<ContentsList rows={assigned.map(ci => ({
        key: ci.tag,
        icon: <DvIcon kind="cioc" noConfig={ciocNoConfig(ci)} />,
        name: `${ci.tag} (${selection.controller})`,
        type: `Assigned CIOC · ${ciocCharmsOn(ci, selection.controller).filter(x => x.enabled).length} enabled CHARM(s)`,
        onOpen: () => onSelect({ kind: 'cioc', tag: ci.tag })
      }))} empty={`No CIOCs assigned yet. Drag your commissioned CIOC onto Assigned I/O under ${selection.controller}.`} />,
      unassigned ? <button className="tbtn sm" onClick={() => useM2Ui.getState().open({ t: 'assignCioc', cioc: unassigned.tag })}>Assign {unassigned.tag}...</button> : undefined)
    }
    case 'controller': {
      const c = main.hardware.controllers[selection.tag]
      if (!c) return <div className="exp-empty">Controller not found.</div>
      const tags = Object.entries(lib.assignments).filter(([, x]) => x === c.tag).map(([t]) => t).sort()
      const unitTags = Object.entries(batch.unitAssignments).filter(([, x]) => x === c.tag).map(([u]) => u).sort()
      return pane(<ContentsList rows={[...unitTags.map(u => ({ key: `unit:${u}`, icon: <BatchIcon kind="unit" />, name: u, data: { 'data-assigned-unit': u },
          type: `Unit Module (${batch.units[u]?.unitClass ?? ''})`, onOpen: () => onSelect({ kind: 'batch', sel: { t: 'unit', name: u } }) })),
        ...tags.map(t => { const emi = useEm.getState().instances[t]; const cmi = useEm.getState().cmInstances[t]; return { key: t, icon: <ModuleIcon kind={emi ? 'equipment' : 'control'} size={16} />, name: t, data: { 'data-assigned': t },
        type: emi ? `Equipment Module (${emi.className})` : lib.instances[t] ? `Control Module (${lib.instances[t].className})` : cmi ? `Control Module (${cmi.className})` : lib.sims[t] ? 'Control Module (simulation)' : 'Control Module',
        onContextMenu: (e: React.MouseEvent) => setMenu({ x: e.clientX, y: e.clientY, label: t, items: [
          { label: 'Delete Assignment', danger: true, onClick: () => { void askConfirm(`Delete the assignment of ${t} to ${c.tag}?`).then(ok => { if (ok) { const r = useBatch.getState().unassignModule(t); if (!r.ok) window.alert(r.error) } }) } },
          sep, { label: 'Properties', onClick: () => window.alert(`${t}\nAssigned to ${c.tag}`) }
        ] }) } })]}
        extraColumn={{ title: 'Download', value: r => r.key.startsWith('unit:') ? STATE_LABEL[unitDownloadState(batch, r.key.slice(5))] : lib.instances[r.key] ? STATE_LABEL[downloadState(lib, r.key)] : 'Downloaded' }}
        empty={`No modules assigned. Drag a Plant Area (for example ED_CENTER_BATCH) onto ${c.tag}.`} />,
      <button className="tbtn sm" onClick={() => (c.trackDownload ? useCtlUi.getState().open({ t: 'download', tag: c.tag }) : setDownloading(c.tag))}>Download Controller...</button>,
      <>{lib.lastDownload && <div className="exp-props-alarms">
          <div className="exp-props-subhead">Last download: {lib.lastDownload.target}</div>
          {lib.lastDownload.warnings.length ? lib.lastDownload.warnings.map(w => <div key={w} className="exp-hint">⚠ {w}</div>) : <div className="exp-hint">No warnings.</div>}
        </div>}
        {downloading && <ControllerDownloadDialog controller={c.tag} onClose={() => setDownloading(null)} />}
        {menu && <ContextMenu menu={menu} onClose={() => setMenu(null)} />}</>)
    }
    case 'sim': {
      const sim = lib.sims[selection.tag]
      if (!sim) return <div className="exp-empty">Module not found.</div>
      return pane(<ContentsList rows={Object.entries(sim.params).map(([name]) => ({ key: name, icon: <LibIcon kind="param" />, name, type: 'Floating point with status' }))}
        extraColumn={{ title: 'Value', value: r => lib.process ? `${fmt(lib.process[sim.params[r.key]], 1)} gal` : '—' }} />,
      <button className="tbtn sm" onClick={() => useUi.getState().navigate('process')}>Open Process display</button>,
      <p className="exp-hint">{sim.description}. Reference these values from an External Reference parameter as {sim.tag}/PARAMETER.</p>)
    }
  }
}
// ---------------------------------------------------------------------------
// Class-based module ("Contents of 'LI-104'", pp 1-22 / 1-23)

export function InstanceContents({ tag }: { tag: string }): JSX.Element {
  const lib = useLibrary()
  const module = useStore(s => s.modules[tag])
  const openClassStudio = useUi(s => s.openClassStudio)
  const openFaceplate = useUi(s => s.openFaceplate)
  const openModuleDisplay = useUi(s => s.openModuleDisplay)
  const [selected, setSelected] = useState<string | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [menu, setMenu] = useMenu()
  const [downloading, setDownloading] = useState(false)
  const inst = lib.instances[tag]
  const cls = inst && lib.classes[inst.className]
  if (!inst || !cls) return <div className="exp-empty">{tag} is not a class-based module.</div>
  const rows = instanceContents(tag)
  const state = downloadState(lib, tag)
  const controller = lib.assignments[tag]
  const def = editing ? getParam(cls.definition, editing) : undefined

  const rowMenu = (path: string, name: string) => (e: React.MouseEvent): void => { setSelected(path); setMenu({ x: e.clientX, y: e.clientY, label: name, items: [
    { label: 'Explore', disabled: 'Parameters have no contents' },
    sep, { label: 'Print', disabled: NOT_MODELED }, { label: 'Export', disabled: NOT_MODELED },
    sep, { label: 'Cut', disabled: NOT_MODELED }, { label: 'Copy', disabled: NOT_MODELED }, { label: 'Paste', disabled: NOT_MODELED },
    sep, { label: 'Delete', disabled: 'Class parameters cannot be deleted from an instance' }, { label: 'Rename', disabled: 'Class parameters cannot be renamed on an instance' },
    sep, { label: "What's this?", onClick: () => window.alert('Only parameters whose class property "Allow instance value to be configured" is checked (and external references) appear here. Open Properties and uncheck "Use default value from library object" to give this module its own value.') },
    sep, { label: 'Properties', onClick: () => setEditing(path) }
  ] }) }

  return <div className="dvx-contents" data-instance={tag}>
    <div className="dvx-actions">
      <button className="tbtn sm" onClick={() => openClassStudio(cls.name, tag)}>Open with Control Studio</button>
      <button className="tbtn sm" onClick={() => openFaceplate(tag)}>Faceplate</button>
      <button className="tbtn sm" disabled={!controller} onClick={() => setDownloading(true)}>Download...</button>
      <button className="tbtn sm" disabled={!module?.primaryDisplay} onClick={() => openModuleDisplay(tag, 'primary')}>Primary display</button>
    </div>
    {lib.drafts[cls.name] && <div className="sp-note" role="note" data-unsaved-class={cls.name}>
      Class {cls.name} has unsaved changes in Control Studio. {tag} follows the saved class: open {cls.name} with Control Studio and
      use File → Save (Ctrl+S) to apply them here (for example a parameter marked "Allow instance value to be configured").
      <button className="tbtn sm" style={{ marginLeft: 8 }} onClick={() => openClassStudio(cls.name)}>Open {cls.name}</button>
    </div>}
    <ContentsList rows={rows.map(r => ({ key: r.path, icon: <LibIcon kind="param" />, name: r.name, type: PARAM_TYPE_LABEL[getParam(cls.definition, r.path)!.type],
      data: { 'data-param': r.name, 'aria-selected': String(selected === r.path) }, selected: selected === r.path,
      onClick: () => setSelected(r.path), onOpen: () => setEditing(r.path), onContextMenu: rowMenu(r.path, r.name) }))}
      extraColumn={{ title: 'Value', value: r => { const row = rows.find(x => x.path === r.key)!
        return <span className={row.overridden ? 'dvx-override' : undefined}>{formatParamValue(getParam(cls.definition, row.path)!, row.value as ParamValue)}{row.overridden ? '' : ' (default)'}</span> } }} />
    <table className="exp-props-table lib-instance-summary"><tbody>
      <tr><td className="k">Class</td><td className="v">{cls.name} ({inst.area})</td></tr>
      <tr><td className="k">Controller</td><td className="v">{controller ?? 'Not assigned — drag the area onto a controller'}</td></tr>
      <tr><td className="k">Download state</td><td className="v" data-download-state={state}>{STATE_LABEL[state]}</td></tr>
      <tr><td className="k">PV</td><td className="v">{module?.type === 'AI' ? `${module.pvBad ? 'Bad' : fmt(module.pv, module.decimals)} ${module.unit}` : '—'}</td></tr>
      <tr><td className="k">Status</td><td className="v">{module?.type === 'AI' ? module.statusText : ''}</td></tr>
    </tbody></table>    {menu && <ContextMenu menu={menu} onClose={() => setMenu(null)} />}
    {editing && def && <LibraryParamDialog key={editing} title={editing.replace('/', '$')} name={editing.replace('/', '$')} def={def} mode="instance"
      value={editing in inst.overrides ? inst.overrides[editing] : def.value} classValue={def.value} flag={!(editing in inst.overrides)}
      onOk={r => { const res = useLibrary.getState().setOverride(tag, editing, r.flag ? null : r.value); return res.ok ? null : res.error }}
      onClose={() => setEditing(null)} />}
    {downloading && controller && <ControllerDownloadDialog controller={controller} tag={tag} onClose={() => setDownloading(false)} />}
  </div>
}

/** Explorer rows for the DV_School simulation modules (TANKSIM, LEV500-SIM, LEV600-SIM) in an area. */
export function SimRows({ area, selected, onSelect, depth = 0 }: { area: string; selected: string | null; onSelect: (tag: string) => void; depth?: number }): JSX.Element {
  const sims = useLibrary(s => s.sims)
  const process = useLibrary(s => s.process)
  return <>{Object.values(sims).filter(s => s.area === area).map(sim => <TreeRow key={sim.tag} depth={depth} selected={selected === sim.tag}
    icon={<ModuleIcon kind="control" size={16} />} label={<span>{sim.tag}</span>} dataAttr={{ 'data-sim-module': sim.tag }}
    sub={`${sim.description}${process ? ' — ' + Object.entries(sim.params).map(([n, f]) => `${n} ${fmt(process[f], 0)}`).join(' · ') : ''}`}
    onClick={() => onSelect(sim.tag)} />)}</>
}
/** Drag/drop behaviour for a Plant Area row: accepts dropped classes, can itself be dragged to a controller. */
export function areaDragProps(area: string, onCreated: (tag: string) => void): Record<string, unknown> {
  return {
    draggable: true,
    'data-area': area,
    onDragStart: (e: DragEvent) => { e.dataTransfer.setData(DRAG_AREA, area); e.dataTransfer.setData('text/plain', area); e.dataTransfer.effectAllowed = 'copyMove' },
    onDragOver: (e: DragEvent) => { if (e.dataTransfer.types.includes(DRAG_CLASS)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy' } },
    onDrop: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes(DRAG_CLASS)) return
      e.preventDefault()
      const r = useLibrary.getState().createInstance(e.dataTransfer.getData(DRAG_CLASS), area)
      if (alertResult(r)) onCreated(r.value)
    }
  }
}

export function instanceMenuItems(tag: string, actions: { rename: () => void; select: (s: LibrarySelection) => void; download: () => void }): MenuItem[] {
  const lib = useLibrary.getState()
  const inst = lib.instances[tag]
  const ui = useUi.getState()
  const controllers = Object.keys(useStore.getState().hardware.controllers)
  return [
    { label: 'Open ▸ Control Studio', onClick: () => ui.openClassStudio(inst.className, tag) },
    { label: 'Open ▸ Faceplate', onClick: () => ui.openFaceplate(tag) },
    { label: 'Open ▸ Primary Display', onClick: () => ui.openModuleDisplay(tag, 'primary') },
    { label: 'Configure ▸', disabled: NOT_MODELED },
    { label: 'Convert to classless ▸', disabled: NOT_MODELED },
    sep,
    { label: 'References...', onClick: () => actions.select({ kind: 'class', name: inst.className, view: 'references' }) },
    { label: 'History Collection...', disabled: NOT_MODELED },
    { label: 'System Alarm Management', disabled: NOT_MODELED },
    { label: 'Tune', disabled: NOT_MODELED },
    { label: 'Advanced Control ▸', disabled: NOT_MODELED },
    { label: 'Configure I/O', disabled: NOT_MODELED },
    { label: 'Filtered Parameter List', disabled: NOT_MODELED },
    { label: 'Download ▸ Control Module...', onClick: actions.download, disabled: lib.assignments[tag] ? undefined : 'Assign the module to a controller first' },
    ...controllers.map(c => ({ label: `Assign ▸ ${c}`, onClick: () => alertResult(useLibrary.getState().assignModule(tag, c)) })),
    sep,
    { label: 'Print', disabled: NOT_MODELED }, { label: 'Export', disabled: NOT_MODELED },
    sep,
    { label: 'Cut', disabled: NOT_MODELED }, { label: 'Copy', disabled: NOT_MODELED }, { label: 'Paste', disabled: NOT_MODELED },
    sep,
    { label: 'Delete', danger: true, onClick: () => { void askConfirm(`Delete ${tag}?`).then(ok => { if (ok) { alertResult(useLibrary.getState().deleteInstance(tag)) } })} },
    { label: 'Rename', onClick: actions.rename },
    sep,
    { label: "What's this?", onClick: () => window.alert(WHATS_THIS.instance) },
    { label: 'Add ShortCut', disabled: NOT_MODELED },
    sep,
    { label: 'Properties', onClick: () => ui.select(tag) }
  ]
}
