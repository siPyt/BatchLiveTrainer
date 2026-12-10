import { useEffect, useState } from 'react'
import { create } from 'zustand'
import { SimulatorDialog } from './SimulatorDialog'
import { BrowseDeviceTagDialog, DvRobot, W10ErrorBox, W10HelpDialog, W10MessageBox, W10PickDialog, fmtModified } from './W10Dialogs'
import { Course7009CommissionSheet } from './Course7009ControllerUi'
import { useStore } from '../engine/store'
import {
  CHARM_CLASSES,
  CHARM_HARDWARE_TYPES,
  CIOC_SCAN_RATES_MS,
  DEFAULT_CIOC_SETTINGS,
  charmController,
  charmFunctionalities,
  charmFunctionalityLabel,
  charmHardware,
  charmHardwareOfClass,
  charmHardwareType,
  installedCharmHardware,
  type CharmClass,
  type CharmFunctionality,
  type CiocSettings
} from '../engine/hardware'
import { useChronicle } from '../engine/eventChronicle'
import {
  assignCharmToController,
  assignCiocToController,
  assignWorkstationArea,
  autoSenseCioc,
  charmSlotName,
  commissionCioc,
  configureCharmSlot,
  decommissionToPlaceholder,
  downloadControlNetwork,
  downloadLogLines,
  recordControllerStatusHelp,
  setCiocProperties,
  verifyControlNetwork
} from '../engine/course7009M2'

export type M2Dialog =
  | { t: 'assignArea' }
  | { t: 'statusHelp'; tag: string }
  | { t: 'decommission'; tag: string }
  | { t: 'recommission'; rawTag: string; placeholder: string }
  | { t: 'commissionCioc'; tag: string }
  | { t: 'ciocProps'; tag: string }
  | { t: 'senseCioc'; tag: string }
  | { t: 'charm'; cioc: string; slot: number }
  | { t: 'charmProps'; cioc: string; slot: number }
  | { t: 'assignCioc'; cioc: string }
  | { t: 'downloadNetwork' }
  | { t: 'chronicleProps' }
  | null

export const useM2Ui = create<{ dlg: M2Dialog; open: (d: NonNullable<M2Dialog>) => void; close: () => void }>(set => ({
  dlg: null,
  open: dlg => set({ dlg }),
  close: () => set({ dlg: null })
}))

function Err({ error }: { error: string | null }): JSX.Element | null {
  return error ? <p role="alert" className="lib-dlg-error">{error}</p> : null
}

const DEFAULT_WS_AREAS = ['AREA_A']

/** PROPLUS > Alarms And Events > Assign Area... (dragging the area onto Alarms And Events does the same). */
function AssignAreaDialog({ onClose }: { onClose: () => void }): JSX.Element {
  const areas = useStore(s => s.areas)
  const workstationAreas = useStore(s => s.hardware.workstationAreas)
  const assigned = workstationAreas ?? DEFAULT_WS_AREAS
  const unassigned = areas.filter(a => !assigned.includes(a))
  return <W10PickDialog title="Assign Area" prompt="Select the Plant Area to assign to Alarms And Events:" label="Plant Area"
    options={unassigned} value={unassigned[0] ?? ''} empty="All Plant Areas are already assigned to this workstation."
    onPick={area => assignWorkstationArea(area)} onClose={onClose} />
}

const NODE_INDICATORS: [JSX.Element, string, string][] = [
  [<span key="i" className="hlp-ico hlp-yellow">!</span>, 'Incomplete information',
    'The workstation that downloads this node does not have all of the information for it. Right-click the node and choose Download Setup Data to clear the indicator. Placeholders and nodes without a network connection can show it too.'],
  [<span key="i" className="hlp-ico hlp-yellow">?</span>, 'Integrity',
    'The node communicates but reports an integrity problem. For a controller this can be an I/O configuration that does not match the installed cards, network redundancy configured without both connections, or modules that cannot run at their configured scan rate.'],
  [<span key="i" className="hlp-ico hlp-lock">🔒</span>, 'Locked',
    'The node is locked (its LOCKED parameter is TRUE). It cannot be downloaded, decommissioned or upgraded.'],
  [<span key="i" className="hlp-ico hlp-yellow">S</span>, 'SIL Integrity',
    'A logic solver or SISNet repeater of this controller reports an integrity problem.'],
  [<span key="i" className="hlp-ico hlp-tri">!</span>, 'No configuration',
    'The node has no configuration: it has never been downloaded, or it lost power without cold restart enabled. A total download is required.'],
  [<span key="i" className="hlp-ico hlp-x">✕</span>, 'Not communicating',
    'The node does not communicate. Check that it is connected, that the wiring is sound and that it has power. A decommissioned controller also shows this indicator.']
]

const DOWNLOAD_INDICATORS: [JSX.Element, string, string][] = [
  [<span key="i" className="hlp-ico hlp-blue">▲</span>, 'Needs downloading',
    'Some parameters in the database do not match the parameters in the node. Download the node; right-click > Download Status > Show Details lists the pending changes.'],
  [<span key="i" className="hlp-ico hlp-blue">▲?</span>, 'Unknown',
    'Some parameters in the database might not match the node. Right-click > Download Status > Update to find out: a blue triangle means a download is required.']
]

/** Right-click controller > Help: the DeltaV Explorer Help window, Controller topic with its Status indicators link (slides 77-79). */
function StatusHelpDialog({ tag, onClose }: { tag: string; onClose: () => void }): JSX.Element {
  const [page, setPage] = useState<'controller' | 'status'>('controller')
  const [visited, setVisited] = useState(false)
  const openIndicators = (): void => {
    recordControllerStatusHelp(tag)
    setVisited(true)
    setPage('status')
  }
  const tool = (label: string, glyph: string, onClick?: () => void): JSX.Element => (
    <button type="button" className="hlp-tool" disabled={!onClick} onClick={onClick} aria-label={label}><span aria-hidden="true">{glyph}</span>{label}</button>
  )
  return (
    <SimulatorDialog className="module-download-dialog w10-sheet w10-helpwin" label="DeltaV Explorer Help" onClose={onClose}>
      <div className="hlp-toolbar">
        {tool('Show', '⎘')}
        {tool('Back', '⇦', page === 'status' ? () => setPage('controller') : undefined)}
        {tool('Forward', '⇨', page === 'controller' && visited ? () => setPage('status') : undefined)}
        {tool('Home', '⌂', () => setPage('controller'))}
        {tool('Print', '⎙')}
      </div>
      <div className="hlp-page">
        {page === 'controller' ? <>
          <h3>Controller</h3>
          <p>A DeltaV controller or DeltaV SIS controller (<b>{tag}</b>). It can be a physical controller, a placeholder or a decommissioned controller.
            Visual indicators on its icon, such as a blue triangle or a yellow exclamation mark, show its download or communication status.</p>
          <h4>Related information</h4>
          <button type="button" className="hlp-link" aria-label="Status indicators" onClick={openIndicators}>Status indicators</button>
        </> : <>
          <h3>Status indicators</h3>
          <p>Objects may have a visual status indicator on or over the normal object icon:</p>
          <h4>Node status indicators</h4>
          {NODE_INDICATORS.map(([ico, title, text]) => <div key={title} className="hlp-entry"><div className="hlp-entry-head">{ico}<b>{title}</b></div><p>{text}</p></div>)}
          <h4>Download status indicators</h4>
          <p className="hlp-note">The system does not update the download status indicators continuously; update the download status to find out whether a download is required.</p>
          {DOWNLOAD_INDICATORS.map(([ico, title, text]) => <div key={title} className="hlp-entry"><div className="hlp-entry-head">{ico}<b>{title}</b></div><p>{text}</p></div>)}
          <p>Explorer can launch Diagnostics for the selected object: right-click a node that shows an integrity indicator and choose Diagnose.</p>
        </>}
      </div>
    </SimulatorDialog>
  )
}

/** Right-click controller > Decommission: the production-system warning (slide 81). */
function DecommissionDialog({ tag, onClose }: { tag: string; onClose: () => void }): JSX.Element {
  const [error, setError] = useState<string | null>(null)
  const submit = (): void => {
    const err = decommissionToPlaceholder(tag)
    if (err) { setError(err); return }
    onClose()
  }
  return (
    <W10MessageBox icon="warning" error={error} onClose={onClose}
      buttons={[{ label: <><u>Y</u>es</>, onClick: submit, isDefault: true }, { label: <><u>N</u>o</>, onClick: onClose }]}>
      <p>The action you are about to take could have a harmful impact on the running production system.</p>
      <p>Do you want to proceed with the changes?</p>
    </W10MessageBox>
  )
}

/** Placeholder > Commission Controller... (or dropping the decommissioned controller on it): the commissioning Properties. */
function RecommissionDialog({ rawTag, placeholder, onClose }: { rawTag: string; placeholder: string; onClose: () => void }): JSX.Element {
  return <Course7009CommissionSheet tag={rawTag} placeholder={placeholder} onClose={onClose} />
}

const CIOC_TABS = ['General', 'CHARMs IO', 'Advanced', 'Alarms and Displays'] as const

/**
 * CIOC Properties (Course 7009 slide 92). Dragging the decommissioned CIOC onto I/O Network opens it to commission the
 * CIOC; on a commissioned CIOC (right-click > Properties) it edits the same General tab, and a new Name renames the CIOC.
 */
function CiocPropsDialog({ tag, onClose }: { tag: string; onClose: () => void }): JSX.Element | null {
  const node = useStore(s => s.hardware.ciocs?.[tag])
  const areas = useStore(s => s.areas)
  const open = useM2Ui(s => s.open)
  const [tab, setTab] = useState<(typeof CIOC_TABS)[number]>('General')
  const [name, setName] = useState(node?.tag ?? tag)
  const [description, setDescription] = useState(node?.description ?? '')
  const [settings, setSettings] = useState<CiocSettings>({ ...DEFAULT_CIOC_SETTINGS, ...(node?.settings ?? {}) })
  const [child, setChild] = useState<'area' | 'help' | null>(null)
  const [error, setError] = useState<string | null>(null)
  if (!node) return null
  const commissioning = !node.commissioned
  const set = (patch: Partial<CiocSettings>): void => { setSettings(s => ({ ...s, ...patch })); setError(null) }
  const submit = (): void => {
    if (commissioning) {
      const err = commissionCioc(tag, name, description, settings)
      if (err) { setError(err); return }
      open({ t: 'senseCioc', tag: name.trim() })
      return
    }
    const err = setCiocProperties(tag, { name, description, settings })
    if (err) { setError(err); return }
    onClose()
  }
  const check = (key: 'hardwareAlarms' | 'networkRedundant' | 'primaryCascade' | 'secondaryCascade' | 'timeSyncIntegrity' | 'redundant' | 'simulateCharms',
    aria: string, label: JSX.Element): JSX.Element => (
    <label className="w10-check w10-check-tight">
      <input type="checkbox" aria-label={aria} checked={settings[key]} onChange={e => set({ [key]: e.target.checked })} />
      <span>{label}</span>
    </label>
  )
  return (
    <SimulatorDialog className="module-download-dialog w10-sheet cioc-props" label={`${tag} Properties`} onClose={onClose}>
      <div className="w10-tabs" role="tablist">
        {CIOC_TABS.map(t => <button key={t} type="button" role="tab" aria-selected={t === tab} className={t === tab ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>)}
      </div>
      <div className="w10-page" role="tabpanel" aria-label={tab}>
        {tab === 'General' ? <>
          <div className="w10-info w10-info-node">
            <span>Object type:</span><span>CHARMs I/O Card</span>
            <span>Modified:</span><span>{fmtModified(node.modified)}</span>
            <span>Modified by:</span><span>{node.modifiedBy ?? ''}</span>
          </div>
          <label className="w10-tb"><span><u>N</u>ame:</span>
            <input className="w10-name" aria-label="Name" maxLength={16} value={name} onChange={e => { setName(e.target.value); setError(null) }} /></label>
          <label className="w10-tb"><span><u>D</u>escription:</span>
            <input aria-label="Description" maxLength={255} value={description} onChange={e => setDescription(e.target.value)} /></label>
          <div className="w10-tb">
            <label htmlFor="cioc-area">Associate Alarms &amp; Events with <u>A</u>rea:</label>
            <div className="w10-row w10-area">
              <input id="cioc-area" aria-label="Associate Alarms & Events with Area" readOnly value={settings.area} />
              <button type="button" className="w10-btn" onClick={() => setChild('area')}>Browse...</button>
            </div>
          </div>
          <div className="w10-checks">
            {check('hardwareAlarms', 'Enable System Hardware Alarms', <>Enable System Hardware <u>A</u>larms</>)}
            {check('networkRedundant', 'Enable network redundancy for this node', <><u>E</u>nable network redundancy for this node</>)}
            {check('primaryCascade', 'Enable Primary Cascade port', <>Enable <u>P</u>rimary Cascade port</>)}
            {check('secondaryCascade', 'Enable Secondary Cascade port', <>Enable Se<u>c</u>ondary Cascade port</>)}
            {check('timeSyncIntegrity', 'Show integrity error when not in time sync', <>Show <u>i</u>ntegrity error when not in time sync</>)}
          </div>
          <div className="w10-cioc-split">
            <div className="w10-checks">
              {check('redundant', 'Node is redundant', <><u>N</u>ode is redundant</>)}
              {check('simulateCharms', 'Simulate CHARMs', <><u>S</u>imulate CHARMs</>)}
            </div>
            <label className="w10-tb w10-scan"><span>Scan Ra<u>t</u>e:</span>
              <select aria-label="Scan Rate" value={settings.scanRateMs} onChange={e => set({ scanRateMs: Number(e.target.value) })}>
                {CIOC_SCAN_RATES_MS.map(ms => <option key={ms} value={ms}>{ms} ms</option>)}
              </select></label>
          </div>
          <fieldset className="w10-group w10-revision"><legend>Model/Software Revision</legend>
            <label className="w10-tb w10-model"><span><u>M</u>odel:</span><select aria-label="Model" disabled><option>Virtual CHARM I/O Card</option></select></label>
            <label className="w10-tb w10-rev"><span>Major <u>r</u>evision:</span><select aria-label="Major revision" disabled><option>14</option></select></label>
            <label className="w10-tb w10-rev"><span>Mi<u>n</u>or revision:</span><select aria-label="Minor revision" disabled><option>3</option></select></label>
          </fieldset>
        </> : <p className="w10-note">The {tab} settings are not used in the Course 7009 workshops.</p>}
        {error && <W10ErrorBox error={error} onClose={() => setError(null)} />}
      </div>
      <div className="w10-buttons">
        <button type="button" className="w10-btn" onClick={submit}>OK</button>
        <button type="button" className="w10-btn" onClick={onClose}>Cancel</button>
        <button type="button" className="w10-btn" onClick={() => setChild('help')}>Help</button>
      </div>
      {child === 'area' && <W10PickDialog title="Browse" prompt="Select the Plant Area for alarms and events of this node:" label="Plant Area"
        options={areas} value={settings.area} onPick={area => set({ area })} onClose={() => setChild(null)} />}
      {child === 'help' && <W10HelpDialog title="CHARMs I/O Card Properties" intro="Commissions and configures a CHARMs I/O Card (CIOC) on the I/O Network." items={CIOC_HELP} onClose={() => setChild(null)} />}
    </SimulatorDialog>
  )
}

const CIOC_HELP: [string, string][] = [
  ['Name', 'The node name: 1 to 16 characters with at least one letter; letters, digits, $, - and _ only. Commissioning replaces the default name (for example CIOC-33343A).'],
  ['Description', 'Optional text that describes the CIOC.'],
  ['Associate Alarms & Events with Area', 'The Plant Area that receives the hardware alarms and events of this node.'],
  ['Enable System Hardware Alarms', 'Reports hardware failures of the CIOC and its CHARMs as alarms.'],
  ['Enable network redundancy for this node', 'The CIOC communicates over the primary and the secondary I/O network.'],
  ['Node is redundant', 'A redundant pair of CIOCs is installed on the carrier.'],
  ['Simulate CHARMs', 'Runs the CHARMs in simulation instead of reading the field.'],
  ['Scan Rate', 'How often the CIOC scans its CHARMs.'],
  ['Auto-sense', 'After commissioning, answer Yes to read the installed CHARMs into CHARMs (CHM1-01 ...).']
]

/** Windows message box "Exploring DeltaV — Auto-sense CHARMs for CIOC?" (slide 92). */
function SenseCiocDialog({ tag, onClose }: { tag: string; onClose: () => void }): JSX.Element {
  const [error, setError] = useState<string | null>(null)
  const yes = (): void => { const err = autoSenseCioc(tag); if (err) setError(err); else onClose() }
  return (
    <W10MessageBox icon="question" error={error} onClose={onClose}
      buttons={[{ label: <><u>Y</u>es</>, onClick: yes, isDefault: true }, { label: <><u>N</u>o</>, onClick: onClose }]}>
      Auto-sense CHARMs for {tag}?
    </W10MessageBox>
  )
}

/** I/O Network > CIOC > CHARMs > CHM1-xx > Properties (Course 7009 slide 93). */
function CharmPropsDialog({ cioc, slot, onClose }: { cioc: string; slot: number; onClose: () => void }): JSX.Element | null {
  const node = useStore(s => s.hardware.ciocs?.[cioc])
  const ch = node?.charms.find(x => x.slot === slot)
  const [tab, setTab] = useState<'General' | 'CHARM'>('General')
  const [enabled, setEnabled] = useState(ch?.enabled ?? false)
  const [description, setDescription] = useState(ch?.description ?? '')
  const [cablingId, setCablingId] = useState(ch?.cablingId ?? '')
  const [wiringDiagram, setWiringDiagram] = useState(ch?.wiringDiagram ?? '')
  const [hardwareType, setHardwareType] = useState(node && ch ? charmHardwareType(node, ch) : CHARM_HARDWARE_TYPES[0].type)
  const [functionality, setFunctionality] = useState<CharmFunctionality>(ch?.functionality ?? 'Not Used')
  const [dst, setDst] = useState(ch?.dst ?? '')
  const [child, setChild] = useState<'assign' | 'browse' | 'help' | null>(null)
  const [error, setError] = useState<string | null>(null)
  if (!node || !ch) return null

  const name = charmSlotName(slot)
  const spec = charmHardware(hardwareType) ?? CHARM_HARDWARE_TYPES[0]
  const installed = installedCharmHardware(node, slot)
  const assignedTo = charmController(node, ch)
  const notUsed = functionality === 'Not Used'

  const chooseType = (type: string): void => {
    setHardwareType(type)
    if (!notUsed) setFunctionality(charmHardware(type)?.functionality ?? 'Not Used')
    setError(null)
  }
  const chooseClass = (c: CharmClass): void => {
    if (c === spec.charmClass) return
    const inst = installed ? charmHardware(installed) : undefined
    chooseType(inst?.charmClass === c ? inst.type : charmHardwareOfClass(c)[0].type)
  }
  const submit = (): void => {
    const err = configureCharmSlot(cioc, slot, {
      enabled: notUsed ? false : enabled, description, cablingId, wiringDiagram, hardwareType, functionality, dst
    })
    if (err) { setError(err); return }
    onClose()
  }

  return (
    <SimulatorDialog className="module-download-dialog w10-sheet charm-props" label={`${name} Properties`} onClose={onClose}>
      <div className="w10-tabs" role="tablist">
        {(['General', 'CHARM'] as const).map(t => (
          <button key={t} type="button" role="tab" aria-selected={t === tab} className={t === tab ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>
        ))}
      </div>
      <div className="w10-page" role="tabpanel" aria-label={tab}>
        {tab === 'General' ? <>
          <div className="w10-info">
            <span>Object type:</span><span data-charm-object-type>{charmHardwareType(node, ch)}</span>
            <span>Modified:</span><span>{fmtModified(ch.modified)}</span>
            <span>Modified by:</span><span>{ch.modifiedBy ?? ''}</span>
          </div>
          <label className="w10-check">
            <input type="checkbox" aria-label="Enabled" disabled={notUsed} checked={notUsed ? false : enabled} onChange={e => setEnabled(e.target.checked)} />
            <span><u>E</u>nabled</span>
          </label>
          <label className="w10-lr"><span><u>D</u>escription:</span>
            <input aria-label="Description" maxLength={255} value={description} onChange={e => setDescription(e.target.value)} /></label>
          <label className="w10-lr"><span>Cabling <u>I</u>D:</span>
            <input aria-label="Cabling ID" maxLength={255} value={cablingId} onChange={e => setCablingId(e.target.value)} /></label>
          <label className="w10-lr"><span>Typical Wiring<br />Diagram:</span>
            <input aria-label="Typical Wiring Diagram" maxLength={255} value={wiringDiagram} onChange={e => setWiringDiagram(e.target.value)} /></label>
          <label className="w10-tb"><span>CHARM c<u>l</u>ass:</span>
            <select aria-label="CHARM class" value={spec.charmClass} onChange={e => chooseClass(e.target.value as CharmClass)}>
              {CHARM_CLASSES.map(c => <option key={c} value={c}>{c}</option>)}
            </select></label>
          <label className="w10-tb"><span>CHARM hardware <u>t</u>ype:</span>
            <select aria-label="CHARM hardware type" value={spec.type} onChange={e => chooseType(e.target.value)}>
              {charmHardwareOfClass(spec.charmClass).map(h => <option key={h.type} value={h.type}>{h.type}</option>)}
            </select></label>
          <label className="w10-tb"><span>CHARM <u>f</u>unctionality:</span>
            <select aria-label="CHARM functionality" value={functionality} onChange={e => {
              const f = e.target.value as CharmFunctionality
              setFunctionality(f)
              if (f === 'Not Used') setEnabled(false)
              setError(null)
            }}>
              {charmFunctionalities(spec.type).map(f => <option key={f} value={f}>{charmFunctionalityLabel(f)}</option>)}
            </select></label>
          {installed && spec.type !== installed && <p className="w10-warn" role="status">The CHARM installed in {name} is an {installed}.</p>}
          <div className="w10-tb">
            <label htmlFor="charm-device-tag">De<u>v</u>ice Tag:</label>
            <div className="w10-row">
              <input id="charm-device-tag" aria-label="Device Tag" maxLength={16} value={dst} onChange={e => { setDst(e.target.value); setError(null) }} />
              <button type="button" className="w10-btn" onClick={() => setChild('browse')}>Browse...</button>
            </div>
          </div>
          <div className="w10-assign">
            <div>CHARM is currently assigned to:<br /><span data-charm-assigned={name}>{assignedTo ?? '<unassigned>'}</span></div>
            <button type="button" className="w10-btn" onClick={() => setChild('assign')}>Assign Now...</button>
          </div>
          <fieldset className="w10-group"><legend>Features</legend>
            {spec.features.map(f => <div key={f}>{f}</div>)}
          </fieldset>
        </> : <div className="w10-info w10-info-wide">
          <span>CHARMs I/O Card:</span><span>{node.tag}</span>
          <span>Baseplate:</span><span>{Math.ceil(slot / 12)}</span>
          <span>CHARM position:</span><span>{String(((slot - 1) % 12) + 1).padStart(2, '0')}</span>
          <span>Installed CHARM:</span><span>{installed ?? '(none sensed)'}</span>
        </div>}
        {error && <W10ErrorBox error={error} onClose={() => setError(null)} />}
      </div>
      <div className="w10-buttons">
        <button type="button" className="w10-btn" onClick={submit}>OK</button>
        <button type="button" className="w10-btn" onClick={onClose}>Cancel</button>
        <button type="button" className="w10-btn" onClick={() => setChild('help')}>Help</button>
      </div>
      {child === 'assign' && <AssignCharmDialog cioc={cioc} slot={slot} onClose={() => setChild(null)} />}
      {child === 'browse' && <BrowseDeviceTagDialog onPick={t => { setDst(t); setError(null) }} onClose={() => setChild(null)} />}
      {child === 'help' && <W10HelpDialog title="CHARM Properties" items={CHARM_HELP} onClose={() => setChild(null)}
        intro="Configures one CHARM (Characterization Module) of a CHARMs I/O Card. Open it from I/O Network ▸ CIOC ▸ CHARMs ▸ CHARM ▸ Properties." />}
    </SimulatorDialog>
  )
}

/** CHARM Properties > Assign Now...: assigns only this CHARM (the CIOC's Assign to Controller assigns all of them). */
function AssignCharmDialog({ cioc, slot, onClose }: { cioc: string; slot: number; onClose: () => void }): JSX.Element {
  const controllersMap = useStore(s => s.hardware.controllers)
  const node = useStore(s => s.hardware.ciocs?.[cioc])
  const ch = node?.charms.find(x => x.slot === slot)
  const controllers = Object.values(controllersMap).filter(c => c.commissioned).map(c => c.tag)
  return <W10PickDialog title="Assign to Controller" prompt={`Assign ${charmSlotName(slot)} to controller:`} label="Controller"
    options={controllers} value={node && ch ? charmController(node, ch) ?? '' : ''} empty="No controller is commissioned on the Control Network."
    onPick={target => assignCharmToController(cioc, slot, target)} onClose={onClose} />
}

const CHARM_HELP: [string, string][] = [
  ['Enabled', 'The CHARM is active in its controller after the next download. Clear it for a spare CHARM.'],
  ['Description', 'Optional text that describes the signal.'],
  ['Cabling ID', 'Optional identifier of the field cable landed on this CHARM.'],
  ['Typical Wiring Diagram', 'Optional reference to the wiring drawing for this CHARM.'],
  ['CHARM class', 'The kind of signal: Analog Input, Analog Output, Discrete Input or Discrete Output.'],
  ['CHARM hardware type', 'The CHARM for that class. Auto-sense fills in the CHARM that is installed; a different type does not match the hardware.'],
  ['CHARM functionality', 'How the CHARM is used. Not Used leaves the CHARM unconfigured and disabled.'],
  ['Device Tag', 'The Device Signal Tag (DST) that control modules reference in IO_IN or IO_OUT. It must be unique in the system. Browse... picks an existing tag, for example an Unassigned I/O Reference.'],
  ['Assign Now...', 'Assigns this CHARM to a controller. To assign every CHARM of a CIOC, drag the CIOC onto Assigned I/O under the controller.'],
  ['Features', 'The functions the CHARM hardware supports.']
]

/** Right-click CIOC > Assign to Controller...: assigns all CHARMs of the CIOC (the same as dragging it onto Assigned I/O). */
function AssignCiocDialog({ cioc, onClose }: { cioc: string; onClose: () => void }): JSX.Element {
  const controllersMap = useStore(s => s.hardware.controllers)
  const controllers = Object.values(controllersMap).filter(c => c.commissioned).map(c => c.tag)
  return <W10PickDialog title="Assign to Controller" prompt={`Assign all CHARMs of ${cioc} to controller:`} label="Controller"
    options={controllers} value={controllers[0] ?? ''} empty="No controller is commissioned on the Control Network."
    onPick={target => assignCiocToController(cioc, target)} onClose={onClose} />
}

const DOWNLOAD_STEPS = ['Creating Log File', 'Performing Upload Checks', 'Performing Pre-download Checks', 'Performing Dependency Checks',
  'Verifying Configuration', 'Generating', 'Downloading', 'Updating Download Status'] as const
const STEP_MS = 280

/** Control Network > Download > Control Network: Confirm Total Download (slide 100), then Downloading Selected Objects (slide 101). */
function DownloadControlNetworkDialog({ onClose }: { onClose: () => void }): JSX.Element {
  const [verify, setVerify] = useState(true)
  const [run, setRun] = useState<{ verified: boolean; log: string[] } | null>(null)
  const [step, setStep] = useState(0)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!run || step >= DOWNLOAD_STEPS.length) return
    const t = window.setTimeout(() => setStep(s => s + 1), STEP_MS)
    return () => window.clearTimeout(t)
  }, [run, step])

  const yes = (): void => {
    const check = verify ? verifyControlNetwork() : { problems: [] as string[] }
    const r = downloadControlNetwork(verify)
    if (!r.ok) { setError(r.error); return }
    setRun({ verified: verify, log: [...check.problems.map(p => `Verify: ${p}`), ...downloadLogLines(r.controllers)] })
    setStep(0)
  }

  if (!run) {
    return (
      <SimulatorDialog className="module-download-dialog w10-sheet w10-confirm-dl" label="Confirm Total Download" onClose={onClose}>
        <div className="cdl-warn">
          <svg width="32" height="30" viewBox="0 0 32 30" aria-hidden="true"><path d="M16 1.5 L31 28.5 H1 Z" fill="#f7b500" stroke="#c98a00" strokeLinejoin="round" />
            <rect x="14.5" y="10" width="3" height="10" rx="1" fill="#000" /><circle cx="16" cy="24" r="1.8" fill="#000" /></svg>
          <p role="alert">WARNING: Performing a Total download may affect the control of your process.</p>
        </div>
        <p>You should ensure that all safety precautions have been followed before downloading and that the desired options are checked below.
          Note that downloading will distribute some set-up data to all workstations.</p>
        <div className="cdl-target">This will download <b>&apos;Control Network&apos;</b> and any subordinate objects.</div>
        <fieldset className="w10-group cdl-options"><legend>Download Options</legend>
          <label className="w10-check w10-check-tight"><input type="checkbox" aria-label="Verify the configuration" checked={verify} onChange={e => setVerify(e.target.checked)} />
            <span>Verify the configuration</span></label>
        </fieldset>
        {error && <W10ErrorBox error={error} onClose={() => setError(null)} />}
        <p className="cdl-question">Are you sure you want to download?</p>
        <div className="cdl-buttons">
          <button type="button" className="w10-btn" onClick={yes}>Yes</button>
          <button type="button" className="w10-btn w10-default" autoFocus onClick={onClose}>No</button>
        </div>
      </SimulatorDialog>
    )
  }

  const done = step >= DOWNLOAD_STEPS.length
  const stippled = (name: (typeof DOWNLOAD_STEPS)[number]): boolean =>
    name === 'Performing Dependency Checks' || (name === 'Verifying Configuration' && !run.verified)
  const shownLog = done ? run.log : run.log.slice(0, Math.ceil(run.log.length * step / DOWNLOAD_STEPS.length))
  return (
    <SimulatorDialog className="module-download-dialog w10-sheet w10-downloading" label={done ? 'Download complete' : 'Downloading Selected Objects'} onClose={done ? onClose : () => undefined}>
      <div className="dls-top">
        <p className="dls-info">The items you selected are being downloaded. The download process is fully automatic. You can stop the download process by clicking the Cancel Button.
          When the download completes, the items you selected will be updated to indicate their status.</p>
        <DvRobot bubble={done ? 'Complete' : undefined} />
      </div>
      <div className="dls-mid">
        <ul className="dls-steps" aria-label="Downloading Selected Objects">
          {DOWNLOAD_STEPS.map((name, i) => {
            const skip = stippled(name)
            const state = skip ? 'skip' : i < step ? 'done' : i === step ? 'now' : 'todo'
            return <li key={name} className={`dls-${state}`} data-download-step={name}><span className="dls-check">{state === 'done' ? '✓' : ''}</span>{name}</li>
          })}
        </ul>
        <div className="dls-log" role="log" aria-label="Download log">{shownLog.map((l, i) => <div key={i}>{l}</div>)}</div>
      </div>
      <div className="dls-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(100 * step / DOWNLOAD_STEPS.length)}>
        <div className="dls-fill" style={{ width: `${Math.round(100 * step / DOWNLOAD_STEPS.length)}%` }} />
        <span>{Math.round(100 * step / DOWNLOAD_STEPS.length)}%</span>
      </div>
      {done && <p className="dls-status" role="status" data-control-network-download-done>Download complete</p>}
      <div className="w10-buttons">
        <button type="button" className="w10-btn" disabled>Cancel</button>
        <button type="button" className="w10-btn w10-default" disabled={!done} onClick={onClose}>Close</button>
      </div>
    </SimulatorDialog>
  )
}

function AlarmsEventsPropsDialog({ onClose }: { onClose: () => void }): JSX.Element {
  const configured = useChronicle(s => s.configured)
  const configure = useChronicle(s => s.configure)
  const download = useChronicle(s => s.download)
  const [enabled, setEnabled] = useState(configured.enabled)
  const [soe, setSoe] = useState(configured.soe)
  const [name, setName] = useState(configured.name || 'PROPLUS')
  const [description, setDescription] = useState('Workstation Event Chronicle')
  const [downloadNow, setDownloadNow] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const submit = (): void => {
    const err = configure({ ...configured, enabled, soe, name: name.trim() })
    if (err) { setError(err); return }
    if (downloadNow) {
      const dlErr = download()
      if (dlErr) { setError(dlErr); return }
    }
    useStore.getState().logEvent('CONFIGURE', 'PROPLUS', `Alarms And Events Event Chronicle configured (enabled=${enabled}, SOE=${soe})`)
    onClose()
  }

  return (
    <SimulatorDialog className="module-download-dialog dvd" label="Alarms And Events Properties" onClose={onClose}>
      <div className="lib-dlg-fields dvd-panel">
        <label className="lib-dlg-check">
          <input type="checkbox" aria-label="Enable Event Chronicle" checked={enabled} onChange={e => setEnabled(e.target.checked)} /> Enable Event Chronicle
        </label>
        <label className="lib-dlg-check">
          <input type="checkbox" aria-label="System SOE Collector" checked={soe} onChange={e => setSoe(e.target.checked)} /> System SOE Collector
        </label>
        <label>Name:<input aria-label="Event Chronicle Name" value={name} onChange={e => { setName(e.target.value); setError(null) }} /></label>
        <label>Description:<input aria-label="Event Chronicle Description" value={description} onChange={e => setDescription(e.target.value)} /></label>
        <label className="lib-dlg-check">
          <input type="checkbox" aria-label="Download workstation Event Chronicle now" checked={downloadNow} onChange={e => setDownloadNow(e.target.checked)} /> Download Event Chronicle to workstation
        </label>
        <Err error={error} />
      </div>
      <div className="dvd-buttons">
        <button className="tbtn sm" onClick={submit}>OK</button>
        <button className="tbtn sm" onClick={onClose}>Cancel</button>
      </div>
    </SimulatorDialog>
  )
}

export function Course7009M2DialogHost(): JSX.Element {
  const dlg = useM2Ui(s => s.dlg)
  const close = useM2Ui(s => s.close)
  return (
    <>
      {dlg?.t === 'assignArea' && <AssignAreaDialog onClose={close} />}
      {dlg?.t === 'statusHelp' && <StatusHelpDialog key={dlg.tag} tag={dlg.tag} onClose={close} />}
      {dlg?.t === 'decommission' && <DecommissionDialog key={dlg.tag} tag={dlg.tag} onClose={close} />}
      {dlg?.t === 'recommission' && <RecommissionDialog key={`${dlg.rawTag}-${dlg.placeholder}`} rawTag={dlg.rawTag} placeholder={dlg.placeholder} onClose={close} />}
      {(dlg?.t === 'commissionCioc' || dlg?.t === 'ciocProps') && <CiocPropsDialog key={dlg.tag} tag={dlg.tag} onClose={close} />}
      {dlg?.t === 'senseCioc' && <SenseCiocDialog key={dlg.tag} tag={dlg.tag} onClose={close} />}
      {(dlg?.t === 'charm' || dlg?.t === 'charmProps') && <CharmPropsDialog key={`${dlg.cioc}/${dlg.slot}`} cioc={dlg.cioc} slot={dlg.slot} onClose={close} />}
      {dlg?.t === 'assignCioc' && <AssignCiocDialog key={dlg.cioc} cioc={dlg.cioc} onClose={close} />}
      {dlg?.t === 'downloadNetwork' && <DownloadControlNetworkDialog onClose={close} />}
      {dlg?.t === 'chronicleProps' && <AlarmsEventsPropsDialog onClose={close} />}
    </>
  )
}
