import { useState } from 'react'
import { create } from 'zustand'
import { SimulatorDialog } from './SimulatorDialog'
import { useStore } from '../engine/store'
import type { CharmFunctionality } from '../engine/hardware'
import type { DownloadItem } from '../engine/controllerConfig'
import { useChronicle } from '../engine/eventChronicle'
import {
  assignCiocToController,
  assignWorkstationArea,
  autoSenseCioc,
  charmSlotName,
  commissionCioc,
  configureCharmSlot,
  decommissionToPlaceholder,
  downloadControlNetwork,
  recommissionToPlaceholder,
  recordControllerStatusHelp,
  verifyControlNetwork
} from '../engine/course7009M2'

export type M2Dialog =
  | { t: 'assignArea' }
  | { t: 'statusHelp'; tag: string }
  | { t: 'decommission'; tag: string }
  | { t: 'recommission'; rawTag: string; placeholder: string }
  | { t: 'commissionCioc'; tag: string }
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

const CHARM_FUNCS: CharmFunctionality[] = [
  'Analog Input 4-20mA',
  'Analog Output 4-20mA',
  'Discrete Input',
  'Discrete Output',
  'Not Used'
]

function Err({ error }: { error: string | null }): JSX.Element | null {
  return error ? <p role="alert" className="lib-dlg-error">{error}</p> : null
}

const DEFAULT_WS_AREAS = ['AREA_A']

function AssignAreaDialog({ onClose }: { onClose: () => void }): JSX.Element {
  const areas = useStore(s => s.areas)
  const workstationAreas = useStore(s => s.hardware.workstationAreas)
  const assigned = workstationAreas ?? DEFAULT_WS_AREAS
  const unassigned = areas.filter(a => !assigned.includes(a))
  const [picked, setPicked] = useState(unassigned[0] ?? areas[0] ?? '')
  const [error, setError] = useState<string | null>(null)
  const submit = (): void => {
    const err = assignWorkstationArea(picked)
    if (err) { setError(err); return }
    onClose()
  }
  return (
    <SimulatorDialog className="module-download-dialog dvd" label="Assign Area — Alarms And Events" onClose={onClose}>
      <div className="lib-dlg-fields dvd-panel">
        <p className="exp-hint">Assign a Plant Area to this workstation&apos;s Alarms and Events subsystem (PROPLUS).</p>
        <p><b>Currently assigned:</b> {assigned.join(', ') || '(none)'}</p>
        <label>Plant Area:
          <select aria-label="Plant Area" value={picked} onChange={e => { setPicked(e.target.value); setError(null) }}>
            {areas.map(a => <option key={a} value={a}>{a}</option>)}
          </select>
        </label>
        <Err error={error} />
      </div>
      <div className="dvd-buttons">
        <button className="tbtn sm" disabled={!picked} onClick={submit}>OK</button>
        <button className="tbtn sm" onClick={onClose}>Cancel</button>
      </div>
    </SimulatorDialog>
  )
}

function StatusHelpDialog({ tag, onClose }: { tag: string; onClose: () => void }): JSX.Element {
  const [showTable, setShowTable] = useState(false)
  const openIndicators = (): void => {
    recordControllerStatusHelp(tag)
    setShowTable(true)
  }
  return (
    <SimulatorDialog className="module-download-dialog dvd dvd-wide" label="DeltaV Explorer Help" onClose={onClose}>
      <div className="lib-dlg-fields dvd-panel">
        <h3 style={{ margin: '0 0 6px', color: '#004b87' }}>{showTable ? 'Status Indicators' : 'Controller'}</h3>
        {!showTable ? (
          <>
            <p>
              A DeltaV controller or DeltaV SIS controller (<b>{tag}</b>). This may be a physical controller, a placeholder,
              or a decommissioned controller. This icon may have additional visual indicators such as{' '}
              <span style={{ color: '#1d4ed8', fontWeight: 700 }}>▲</span> or{' '}
              <span style={{ background: '#fde047', color: '#111', padding: '0 4px', fontWeight: 700 }}>!</span>{' '}
              to show its download or communication status.
            </p>
            <div style={{ marginTop: 10 }}>
              <b>Related information</b>
              <div style={{ marginTop: 4 }}>
                <button
                  type="button"
                  aria-label="Status indicators"
                  style={{ background: 'none', border: 'none', color: '#1d4ed8', textDecoration: 'underline', cursor: 'pointer', padding: 0, fontSize: 13 }}
                  onClick={openIndicators}
                >
                  Status indicators
                </button>
              </div>
            </div>
          </>
        ) : (
          <>
            <table className="exp-props-table">
              <tbody>
                <tr><td className="k"><span style={{ color: '#1d4ed8', fontWeight: 700 }}>▲?</span></td><td className="v">Download status unknown — configuration database parameters may not match the node. Select Download Status &gt; Update.</td></tr>
                <tr><td className="k"><span style={{ color: '#1d4ed8', fontWeight: 700 }}>▲</span></td><td className="v">Configuration database parameters do not match the parameters in the node itself (download required).</td></tr>
                <tr><td className="k"><span style={{ background: '#fde047', color: '#111', padding: '0 4px', fontWeight: 700 }}>!</span></td><td className="v">No configuration is present in the node — a total download is required.</td></tr>
                <tr><td className="k"><span style={{ color: '#dc2626', fontWeight: 700 }}>✕</span></td><td className="v">Node is not communicating on the Control Network.</td></tr>
              </tbody>
            </table>
            <div style={{ marginTop: 8 }}>
              <button type="button" className="tbtn sm" onClick={() => setShowTable(false)}>← Back to Controller Help</button>
            </div>
          </>
        )}
      </div>
      <div className="dvd-buttons">
        <button className="tbtn sm" onClick={onClose}>Close</button>
      </div>
    </SimulatorDialog>
  )
}

function DecommissionDialog({ tag, onClose }: { tag: string; onClose: () => void }): JSX.Element {
  const [error, setError] = useState<string | null>(null)
  const submit = (): void => {
    const err = decommissionToPlaceholder(tag)
    if (err) { setError(err); return }
    onClose()
  }
  return (
    <SimulatorDialog className="module-download-dialog dvd" label={`Decommission ${tag}`} onClose={onClose}>
      <div className="lib-dlg-fields dvd-panel">
        <p role="alert"><b>Warning:</b> Decommissioning <b>{tag}</b> makes it a non-active member of the Control Network.</p>
        <p className="exp-hint">A controller placeholder named <b>{tag}</b> will remain in the Control Network, and the decommissioned controller will return to Decommissioned Nodes with its default naming convention.</p>
        <Err error={error} />
      </div>
      <div className="dvd-buttons">
        <button className="tbtn sm" onClick={submit}>OK</button>
        <button className="tbtn sm" onClick={onClose}>Cancel</button>
      </div>
    </SimulatorDialog>
  )
}

function RecommissionDialog({ rawTag, placeholder, onClose }: { rawTag: string; placeholder: string; onClose: () => void }): JSX.Element {
  const ph = useStore(s => s.hardware.placeholders?.[placeholder])
  const [error, setError] = useState<string | null>(null)
  const submit = (): void => {
    const err = recommissionToPlaceholder(rawTag, placeholder)
    if (err) { setError(err); return }
    onClose()
  }
  return (
    <SimulatorDialog className="module-download-dialog dvd" label={`Commission onto Placeholder ${placeholder}`} onClose={onClose}>
      <div className="lib-dlg-fields dvd-panel">
        <p>Commission decommissioned controller <b>{rawTag}</b> onto placeholder <b>{placeholder}</b>{ph?.description ? ` (${ph.description})` : ''}?</p>
        <p className="exp-hint">The controller takes the placeholder&apos;s name, network settings and I/O card configuration.</p>
        <Err error={error} />
      </div>
      <div className="dvd-buttons">
        <button className="tbtn sm" onClick={submit}>OK</button>
        <button className="tbtn sm" onClick={onClose}>Cancel</button>
      </div>
    </SimulatorDialog>
  )
}

function CommissionCiocDialog({ tag, onClose }: { tag: string; onClose: () => void }): JSX.Element {
  const open = useM2Ui(s => s.open)
  const [name, setName] = useState('CIOC')
  const [description, setDescription] = useState('CHARMs I/O Card')
  const [error, setError] = useState<string | null>(null)
  const submit = (): void => {
    const err = commissionCioc(tag, name, description)
    if (err) { setError(err); return }
    open({ t: 'senseCioc', tag: name.trim() })
  }
  return (
    <SimulatorDialog className="module-download-dialog dvd" label={`Commission ${tag}`} onClose={onClose}>
      <div className="lib-dlg-fields dvd-panel">
        <label>Name:<input aria-label="CIOC name" maxLength={16} value={name} onChange={e => { setName(e.target.value); setError(null) }} /></label>
        <label>Description:<input aria-label="CIOC description" maxLength={255} value={description} onChange={e => setDescription(e.target.value)} /></label>
        <Err error={error} />
      </div>
      <div className="dvd-buttons">
        <button className="tbtn sm" onClick={submit}>OK</button>
        <button className="tbtn sm" onClick={onClose}>Cancel</button>
      </div>
    </SimulatorDialog>
  )
}

function SenseCiocDialog({ tag, onClose }: { tag: string; onClose: () => void }): JSX.Element {
  const [error, setError] = useState<string | null>(null)
  return (
    <SimulatorDialog className="module-download-dialog dvd" label="Auto-Sense CHARMs" onClose={onClose}>
      <div className="lib-dlg-fields dvd-panel">
        <p><b>{tag}</b> is commissioned on the I/O Network. Auto-sense the installed CHARMs now?</p>
        <p className="exp-hint">Yes scans the CIOC baseplate and populates CHM1-01 through CHM1-10.</p>
        <Err error={error} />
      </div>
      <div className="dvd-buttons">
        <button className="tbtn sm" onClick={() => { const err = autoSenseCioc(tag); if (err) setError(err); else onClose() }}>Yes</button>
        <button className="tbtn sm" onClick={onClose}>No</button>
      </div>
    </SimulatorDialog>
  )
}

function CharmPropsDialog({ cioc, slot, onClose }: { cioc: string; slot: number; onClose: () => void }): JSX.Element | null {
  const node = useStore(s => s.hardware.ciocs?.[cioc])
  const controllersMap = useStore(s => s.hardware.controllers)
  const controllers = Object.values(controllersMap).filter(c => c.commissioned)
  const ch = node?.charms.find(x => x.slot === slot)
  const [description, setDescription] = useState(ch?.description ?? '')
  const [cablingId, setCablingId] = useState(ch?.cablingId ?? '')
  const [functionality, setFunctionality] = useState<CharmFunctionality>(ch?.functionality ?? 'Analog Input 4-20mA')
  const [dst, setDst] = useState(ch?.dst ?? '')
  const [enabled, setEnabled] = useState(ch?.enabled ?? false)
  const [assignCtl, setAssignCtl] = useState(node?.assignedController ?? controllers[0]?.tag ?? '')
  const [error, setError] = useState<string | null>(null)
  if (!node || !ch) return null

  const charmClass = functionality.startsWith('Analog') ? 'Analog' : functionality.startsWith('Discrete') ? 'Discrete' : 'Unconfigured'
  const submit = (): void => {
    const err = configureCharmSlot(cioc, slot, {
      functionality,
      dst,
      enabled: functionality === 'Not Used' ? false : enabled,
      description,
      cablingId
    })
    if (err) { setError(err); return }
    onClose()
  }
  return (
    <SimulatorDialog className="module-download-dialog dvd dvd-wide" label={`${cioc} ${charmSlotName(slot)} Properties`} onClose={onClose}>
      <div className="lib-dlg-fields dvd-panel">
        <label>Description:<input aria-label="CHARM description" value={description} onChange={e => setDescription(e.target.value)} /></label>
        <label>Cabling ID:<input aria-label="Cabling ID" value={cablingId} onChange={e => setCablingId(e.target.value)} /></label>
        <label>CHARM class:<input aria-label="CHARM class" value={charmClass} readOnly /></label>
        <label>CHARM functionality:
          <select aria-label="CHARM functionality" value={functionality} onChange={e => {
            const f = e.target.value as CharmFunctionality
            setFunctionality(f)
            if (f === 'Not Used') setEnabled(false)
            setError(null)
          }}>
            {CHARM_FUNCS.map(f => <option key={f} value={f}>{f}</option>)}
          </select>
        </label>
        <label>Device Tag:<input aria-label="CHARM Device Tag" maxLength={16} value={dst} onChange={e => { setDst(e.target.value); setError(null) }} /></label>
        <label className="lib-dlg-check">
          <input type="checkbox" aria-label="CHARM Enabled" disabled={functionality === 'Not Used'} checked={functionality === 'Not Used' ? false : enabled} onChange={e => setEnabled(e.target.checked)} /> Enabled
        </label>
        {controllers.length > 0 && (
          <div className="dvd-inline" style={{ alignItems: 'center', marginTop: 4 }}>
            <label style={{ flex: 1 }}>Controller:
              <select aria-label="Assign CHARM controller" value={assignCtl} onChange={e => setAssignCtl(e.target.value)}>
                {controllers.map(c => <option key={c.tag} value={c.tag}>{c.tag}</option>)}
              </select>
            </label>
            <button type="button" className="tbtn sm" onClick={() => {
              const err = assignCiocToController(cioc, assignCtl)
              if (err) setError(err)
            }}>Assign Now</button>
          </div>
        )}
        <Err error={error} />
      </div>
      <div className="dvd-buttons">
        <button className="tbtn sm" onClick={submit}>OK</button>
        <button className="tbtn sm" onClick={onClose}>Cancel</button>
      </div>
    </SimulatorDialog>
  )
}

function AssignCiocDialog({ cioc, onClose }: { cioc: string; onClose: () => void }): JSX.Element {
  const controllersMap = useStore(s => s.hardware.controllers)
  const controllers = Object.values(controllersMap).filter(c => c.commissioned)
  const [target, setTarget] = useState(controllers[0]?.tag ?? '')
  const [error, setError] = useState<string | null>(null)
  const submit = (): void => {
    const err = assignCiocToController(cioc, target)
    if (err) { setError(err); return }
    onClose()
  }
  return (
    <SimulatorDialog className="module-download-dialog dvd" label={`Assign ${cioc} to Controller`} onClose={onClose}>
      <div className="lib-dlg-fields dvd-panel">
        <p className="exp-hint">Assign all CHARMs under {cioc} to a commissioned controller (or drag {cioc} onto Assigned I/O under the controller).</p>
        <label>Controller:
          <select aria-label="Target controller" value={target} onChange={e => { setTarget(e.target.value); setError(null) }}>
            {controllers.map(c => <option key={c.tag} value={c.tag}>{c.tag}</option>)}
          </select>
        </label>
        {!controllers.length && <p className="lib-dlg-error">Commission a controller on the Control Network first.</p>}
        <Err error={error} />
      </div>
      <div className="dvd-buttons">
        <button className="tbtn sm" disabled={!target} onClick={submit}>OK</button>
        <button className="tbtn sm" onClick={onClose}>Cancel</button>
      </div>
    </SimulatorDialog>
  )
}

function DownloadControlNetworkDialog({ onClose }: { onClose: () => void }): JSX.Element {
  const controllersMap = useStore(s => s.hardware.controllers)
  const controllers = Object.values(controllersMap).filter(c => c.commissioned)
  const [verify, setVerify] = useState(true)
  const [doneItems, setDoneItems] = useState<DownloadItem[] | null>(null)
  const [problems, setProblems] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)

  const runDownload = (): void => {
    const check = verify ? verifyControlNetwork() : { problems: [] }
    setProblems(check.problems)
    const r = downloadControlNetwork(verify)
    if (!r.ok) { setError(r.error); return }
    setDoneItems(r.items)
  }

  return (
    <SimulatorDialog className="module-download-dialog lib-download-dialog dvd dvd-wide" label={doneItems ? 'Download complete' : 'Confirm Total Download'} onClose={onClose}>
      <div className="lib-dlg-fields dvd-panel">
        {!doneItems ? (
          <>
            <p role="alert"><b>WARNING:</b> Performing a Total download may affect the control of your process.</p>
            <p className="exp-hint">Ensure all safety precautions have been followed and desired options are checked below. Downloading distributes setup data to workstations and controllers.</p>
            <div style={{ border: '1px solid var(--dv-border)', padding: '6px 8px', background: '#fff', color: '#111' }}>
              This will download <b>&apos;Control Network&apos;</b> ({controllers.map(c => c.tag).concat('PROPLUS').join(', ')}) and any subordinate objects.
            </div>
            <fieldset className="lib-dlg-props">
              <legend>Download Options</legend>
              <label className="lib-dlg-check">
                <input type="checkbox" aria-label="Verify the configuration" checked={verify} onChange={e => setVerify(e.target.checked)} /> Verify the configuration
              </label>
            </fieldset>
            <p style={{ margin: '4px 0 0', fontWeight: 600 }}>Are you sure you want to download?</p>
            <Err error={error} />
          </>
        ) : (
          <>
            <p role="status" data-control-network-download-done>Download complete — 100% ({problems.length} verification warning(s)).</p>
            {problems.length > 0 && <ul className="lib-dlg-error">{problems.map(p => <li key={p}>{p}</li>)}</ul>}
            <ul aria-label="Downloading Selected Objects">
              {doneItems.map(item => (
                <li key={item.label} style={item.needed ? undefined : { opacity: 0.45 }}>
                  {item.needed ? '✓ ' : '▒ '}{item.label}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <div className="dvd-buttons">
        {!doneItems ? (
          <>
            <button className="tbtn sm" onClick={runDownload}>Yes</button>
            <button className="tbtn sm" onClick={onClose}>No</button>
          </>
        ) : (
          <button className="tbtn sm" onClick={onClose}>Close</button>
        )}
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
      {dlg?.t === 'commissionCioc' && <CommissionCiocDialog key={dlg.tag} tag={dlg.tag} onClose={close} />}
      {dlg?.t === 'senseCioc' && <SenseCiocDialog key={dlg.tag} tag={dlg.tag} onClose={close} />}
      {(dlg?.t === 'charm' || dlg?.t === 'charmProps') && <CharmPropsDialog key={`${dlg.cioc}/${dlg.slot}`} cioc={dlg.cioc} slot={dlg.slot} onClose={close} />}
      {dlg?.t === 'assignCioc' && <AssignCiocDialog key={dlg.cioc} cioc={dlg.cioc} onClose={close} />}
      {dlg?.t === 'downloadNetwork' && <DownloadControlNetworkDialog onClose={close} />}
      {dlg?.t === 'chronicleProps' && <AlarmsEventsPropsDialog onClose={close} />}
    </>
  )
}
