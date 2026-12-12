import { useEffect, useState } from 'react'
import { create } from 'zustand'
import { useStore } from '../engine/store'
import { SimulatorDialog } from './SimulatorDialog'
import { DvRobot, W10ErrorBox, W10MessageBox } from './W10Dialogs'
import { charmSlotName } from '../engine/course7009M2'
import {
  assignAreaToContinuousHistorian7009, assignUnassignedDstToChannel7009,
  downloadContinuousHistorian7009, historyCollectionOf7009,
  saveHistoryCollectionEntry7009, setContinuousHistorianEnabled7009,
  useCourse7009M9, type HistoryCollectionEntry
} from '../engine/course7009M9'

// Course 7009 Module 9 — DeltaV Explorer dialogs (PDF pp. 337–340, 387–389):
// - Unassigned I/O Reference assignment & Slide 339 Replace DST confirmation
// - History Collection & Modify History Collection (Slide 387)
// - Continuous Historian Properties, Area Assignment & Download (Slides 388–389)

export type UnassignedTargetSpec =
  | { kind: 'traditional'; cardId: string; channel: number; prevDst: string; label: string }
  | { kind: 'charm'; ciocTag: string; slot: number; prevDst: string; label: string }

export type M9ExplorerModal =
  | { t: 'confirmReplaceDst'; dst: string; target: UnassignedTargetSpec }
  | { t: 'assignUnassignedDst'; dst: string }
  | { t: 'historyCollection'; tag: string }
  | { t: 'historianProps' }
  | { t: 'historianAssignArea' }
  | { t: 'historianDownload' }

export const useM9ExplorerUi = create<{
  modal: M9ExplorerModal | null
  open: (m: M9ExplorerModal) => void
  close: () => void
}>(set => ({
  modal: null,
  open: modal => set({ modal }),
  close: () => set({ modal: null })
}))

export function requestAssignUnassignedDst7009(dst: string, target: UnassignedTargetSpec): void {
  if (target.prevDst && target.prevDst.toUpperCase() !== dst.toUpperCase()) {
    useM9ExplorerUi.getState().open({ t: 'confirmReplaceDst', dst, target })
  } else {
    useM9ExplorerUi.getState().open({ t: 'confirmReplaceDst', dst, target })
  }
}

export function Course7009M9ExplorerHost(): JSX.Element | null {
  const modal = useM9ExplorerUi(s => s.modal)
  const close = useM9ExplorerUi(s => s.close)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => { setError(null) }, [modal])

  if (error) {
    return <W10ErrorBox error={error} onClose={() => { setError(null); close() }} />
  }
  if (!modal) return null

  if (modal.t === 'confirmReplaceDst') {
    const { dst, target } = modal
    const msg = target.prevDst
      ? `Channel ${target.label} already has Device Signal Tag '${target.prevDst}'. Replace '${target.prevDst}' with unassigned reference '${dst}'?`
      : `Assign unassigned I/O reference '${dst}' to ${target.label}?`
    return (
      <W10MessageBox
        title="Exploring DeltaV"
        icon="question"
        onClose={close}
        buttons={[
          {
            label: 'Yes',
            isDefault: true,
            onClick: () => {
              const e = assignUnassignedDstToChannel7009(
                dst,
                target.kind === 'traditional'
                  ? { kind: 'traditional', cardId: target.cardId, channel: target.channel }
                  : { kind: 'charm', ciocTag: target.ciocTag, slot: target.slot }
              )
              if (e) setError(e)
              else close()
            }
          },
          { label: 'No', onClick: close }
        ]}
      >
        <p>{msg}</p>
      </W10MessageBox>
    )
  }

  if (modal.t === 'assignUnassignedDst') {
    return <AssignUnassignedDialog dst={modal.dst} onClose={close} />
  }
  if (modal.t === 'historyCollection') {
    return <HistoryCollectionDialog tag={modal.tag} onClose={close} onError={setError} />
  }
  if (modal.t === 'historianProps') {
    return <ContinuousHistorianPropsDialog onClose={close} onError={setError} />
  }
  if (modal.t === 'historianAssignArea') {
    return <AssignHistorianAreaDialog onClose={close} onError={setError} />
  }
  if (modal.t === 'historianDownload') {
    return <DownloadContinuousHistorianDialog onClose={close} onError={setError} />
  }
  return null
}

function AssignUnassignedDialog({ dst, onClose }: { dst: string; onClose: () => void }): JSX.Element {
  const hw = useStore(s => s.hardware)
  const wantKind = useCourse7009M9(s => s.unassignedKinds[dst.toUpperCase()])
  const choices: { key: string; spec: UnassignedTargetSpec }[] = []

  for (const card of Object.values(hw.traditionalCards ?? {}).filter(c => !c.charm && !c.fieldbus && !c.serial).sort((a, b) => a.slot - b.slot)) {
    if (wantKind && card.type !== wantKind) continue
    for (const ch of card.channels) {
      const label = `${card.controllerTag}/C${String(card.slot).padStart(2, '0')}/CH${String(ch.channel).padStart(2, '0')}`
      choices.push({
        key: `trad:${card.id}:${ch.channel}`,
        spec: { kind: 'traditional', cardId: card.id, channel: ch.channel, prevDst: ch.dst, label }
      })
    }
  }
  for (const ci of Object.values(hw.ciocs ?? {}).filter(c => c.commissioned && c.charmsSensed)) {
    for (const ch of ci.charms) {
      const hwType = ch.hardwareType ?? ''
      if (wantKind === 'DI' && !/^DI /i.test(hwType)) continue
      if (wantKind === 'DO' && !/^DO /i.test(hwType)) continue
      const label = `${ci.tag}/${charmSlotName(ch.slot)}`
      choices.push({
        key: `charm:${ci.tag}:${ch.slot}`,
        spec: { kind: 'charm', ciocTag: ci.tag, slot: ch.slot, prevDst: ch.dst, label }
      })
    }
  }

  const preferred =
    choices.find(c => dst.toUpperCase() === 'XI-3' && (/C03\/CH03$/.test(c.spec.label) || /CHM1-11$/.test(c.spec.label)))?.key ??
    choices.find(c => dst.toUpperCase() === 'ZX-3' && (/C04\/CH03$/.test(c.spec.label) || /CHM1-12$/.test(c.spec.label)))?.key ??
    choices[0]?.key ?? ''

  const [picked, setPicked] = useState(preferred)
  return (
    <SimulatorDialog className="module-download-dialog w10-sheet" label={`Assign Unassigned I/O Reference - ${dst}`} onClose={onClose}>
      <div className="w10-page" style={{ minWidth: 380 }}>
        <p style={{ fontSize: 12, marginBottom: 6 }}>Select the hardware channel or CHARM for <b>{dst}</b>{wantKind ? ` (${wantKind})` : ''}:</p>
        <select aria-label="Target I/O Channel" size={8} style={{ width: '100%' }} value={picked} onChange={e => setPicked(e.target.value)}>
          {choices.map(c => (
            <option key={c.key} value={c.key}>
              {c.spec.label} ({c.spec.prevDst || 'unassigned'})
            </option>
          ))}
        </select>
      </div>
      <div className="w10-buttons">
        <button type="button" className="w10-btn w10-default" disabled={!picked} onClick={() => {
          const hit = choices.find(c => c.key === picked)
          if (hit) requestAssignUnassignedDst7009(dst, hit.spec)
        }}>OK</button>
        <button type="button" className="w10-btn" onClick={onClose}>Cancel</button>
      </div>
    </SimulatorDialog>
  )
}

function HistoryCollectionDialog({ tag, onClose, onError }: { tag: string; onClose: () => void; onError: (e: string) => void }): JSX.Element {
  useStore(s => s.rev)
  const entries = historyCollectionOf7009(tag)
  const [selPath, setSelPath] = useState<string>(entries[0]?.path ?? '')
  const [editing, setEditing] = useState<{ mode: 'add' | 'edit'; entry?: HistoryCollectionEntry } | null>(null)

  return (
    <SimulatorDialog className="module-download-dialog w10-sheet" label={`History Collection - ${tag}`} onClose={onClose}>
      <div className="w10-page" style={{ minWidth: 450 }}>
        <div style={{ border: '1px solid #94a3b8', background: '#fff', height: 150, overflow: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }} aria-label="History Collection Table">
            <thead>
              <tr style={{ background: '#e2e8f0', textAlign: 'left' }}>
                <th style={{ padding: '4px 6px' }}>Parameter</th>
                <th style={{ padding: '4px 6px' }}>Enabled</th>
                <th style={{ padding: '4px 6px' }}>Sample Period</th>
                <th style={{ padding: '4px 6px' }}>Representation</th>
              </tr>
            </thead>
            <tbody>
              {entries.map(e => (
                <tr
                  key={e.path}
                  data-hist-param={e.path}
                  style={{ background: selPath === e.path ? '#dbeafe' : undefined, cursor: 'pointer' }}
                  onClick={() => setSelPath(e.path)}
                  onDoubleClick={() => setEditing({ mode: 'edit', entry: e })}
                >
                  <td style={{ padding: '4px 6px', fontWeight: 600 }}>{e.path}</td>
                  <td style={{ padding: '4px 6px' }}>{e.enabled ? 'Enabled' : 'Disabled'}</td>
                  <td style={{ padding: '4px 6px' }}>{e.periodSec} seconds</td>
                  <td style={{ padding: '4px 6px' }}>{e.representation}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
          <button type="button" className="w10-btn" aria-label="Add History Parameter" onClick={() => setEditing({ mode: 'add' })}>
            Add...
          </button>
          <button type="button" className="w10-btn" disabled={!selPath} onClick={() => {
            const hit = entries.find(x => x.path === selPath)
            if (hit) setEditing({ mode: 'edit', entry: hit })
          }}>
            Modify...
          </button>
        </div>
      </div>
      <div className="w10-buttons">
        <button type="button" className="w10-btn w10-default" onClick={onClose}>OK</button>
        <button type="button" className="w10-btn" onClick={onClose}>Cancel</button>
      </div>
      {editing && (
        <ModifyHistoryCollectionDialog
          tag={tag}
          initial={editing.entry}
          onClose={() => setEditing(null)}
          onError={onError}
        />
      )}
    </SimulatorDialog>
  )
}

function ModifyHistoryCollectionDialog({
  tag, initial, onClose, onError
}: {
  tag: string
  initial?: HistoryCollectionEntry
  onClose: () => void
  onError: (e: string) => void
}): JSX.Element {
  const [path, setPath] = useState(initial?.path ?? 'PID1/OUT.CV')
  const [enabled, setEnabled] = useState(initial?.enabled ?? true)
  const [periodSec, setPeriodSec] = useState(initial?.periodSec ?? 2)
  const [rep, setRep] = useState<'Automatic' | 'Step' | 'Line'>(initial?.representation ?? 'Automatic')
  const [browse, setBrowse] = useState(false)
  const candidates = ['PID1/PV.CV', 'PID1/SP.CV', 'PID1/OUT.CV', 'PID1/MODE.ACTUAL', 'AI1/PV.CV']

  return (
    <SimulatorDialog className="module-download-dialog w10-sheet w10-child" label="Modify History Collection" onClose={onClose}>
      <div className="w10-page" style={{ minWidth: 360 }}>
        <label className="w10-tb">Parameter field path:
          <span className="w10-row">
            <input aria-label="History Parameter Path" value={path} onChange={e => setPath(e.target.value)} />
            <button type="button" className="w10-btn" onClick={() => setBrowse(v => !v)}>Browse...</button>
          </span>
        </label>
        {browse && (
          <select aria-label="History Parameter Browser" size={5} style={{ width: '100%', marginTop: 4 }} value={path}
            onChange={e => { setPath(e.target.value); setBrowse(false) }}>
            {candidates.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        )}
        <label className="w10-check" style={{ marginTop: 8 }}>
          <input type="checkbox" aria-label="History Enabled" checked={enabled} onChange={e => setEnabled(e.target.checked)} />
          <span>Enabled</span>
        </label>
        <label className="w10-tb" style={{ marginTop: 6 }}>Sample Period (seconds):
          <select aria-label="Sample Period" value={periodSec} onChange={e => setPeriodSec(Number(e.target.value))}>
            {[1, 2, 5, 10, 30, 60].map(s => <option key={s} value={s}>{s} seconds</option>)}
          </select>
        </label>
        <label className="w10-tb" style={{ marginTop: 6 }}>Representation:
          <select aria-label="Representation" value={rep} onChange={e => setRep(e.target.value as 'Automatic' | 'Step' | 'Line')}>
            <option value="Automatic">Automatic</option>
            <option value="Step">Step</option>
            <option value="Line">Line</option>
          </select>
        </label>
      </div>
      <div className="w10-buttons">
        <button type="button" className="w10-btn w10-default" onClick={() => {
          const e = saveHistoryCollectionEntry7009(tag, { path, enabled, periodSec, representation: rep })
          if (e) onError(e)
          else onClose()
        }}>OK</button>
        <button type="button" className="w10-btn" onClick={onClose}>Cancel</button>
      </div>
    </SimulatorDialog>
  )
}

function ContinuousHistorianPropsDialog({ onClose, onError }: { onClose: () => void; onError: (e: string) => void }): JSX.Element {
  const cur = useCourse7009M9(s => s.historianEnabled)
  const areas = useCourse7009M9(s => s.historianAreas)
  const [enabled, setEnabled] = useState(cur)
  return (
    <SimulatorDialog className="module-download-dialog w10-sheet" label="Continuous Historian Properties" onClose={onClose}>
      <div className="w10-page" style={{ minWidth: 340 }}>
        <div className="w10-info" style={{ marginBottom: 8 }}>
          <span>Object type:</span><span>Subsystem</span>
          <span>Workstation:</span><span>PROPLUS</span>
          <span>Assigned areas:</span><span>{areas.join(', ') || '(none)'}</span>
        </div>
        <label className="w10-check">
          <input type="checkbox" aria-label="Continuous Historian Enabled" checked={enabled} onChange={e => setEnabled(e.target.checked)} />
          <span>Enabled</span>
        </label>
      </div>
      <div className="w10-buttons">
        <button type="button" className="w10-btn w10-default" onClick={() => {
          const e = setContinuousHistorianEnabled7009(enabled)
          if (e) onError(e)
          else onClose()
        }}>OK</button>
        <button type="button" className="w10-btn" onClick={onClose}>Cancel</button>
      </div>
    </SimulatorDialog>
  )
}

function AssignHistorianAreaDialog({ onClose, onError }: { onClose: () => void; onError: (e: string) => void }): JSX.Element {
  const areas = useStore(s => s.areas)
  const [area, setArea] = useState(areas.includes('PLANT_AREA_B') ? 'PLANT_AREA_B' : areas[0] ?? '')
  return (
    <SimulatorDialog className="module-download-dialog w10-sheet" label="Assign Area to Continuous Historian" onClose={onClose}>
      <div className="w10-page" style={{ minWidth: 320 }}>
        <label className="w10-tb">Plant Area:
          <select aria-label="Historian Plant Area" value={area} onChange={e => setArea(e.target.value)}>
            {areas.map(a => <option key={a} value={a}>{a}</option>)}
          </select>
        </label>
      </div>
      <div className="w10-buttons">
        <button type="button" className="w10-btn w10-default" disabled={!area} onClick={() => {
          const e = assignAreaToContinuousHistorian7009(area)
          if (e) onError(e)
          else onClose()
        }}>OK</button>
        <button type="button" className="w10-btn" onClick={onClose}>Cancel</button>
      </div>
    </SimulatorDialog>
  )
}

function DownloadContinuousHistorianDialog({ onClose, onError }: { onClose: () => void; onError: (e: string) => void }): JSX.Element {
  const [stage, setStage] = useState<'confirm' | 'done'>('confirm')
  const areas = useCourse7009M9(s => s.historianAreas)
  if (stage === 'confirm') {
    return (
      <W10MessageBox
        title="Confirm Download"
        icon="question"
        onClose={onClose}
        buttons={[
          {
            label: 'Yes',
            isDefault: true,
            onClick: () => {
              const e = downloadContinuousHistorian7009()
              if (e) onError(e)
              else setStage('done')
            }
          },
          { label: 'No', onClick: onClose }
        ]}
      >
        <p>This will download Continuous Historian configuration to &apos;PROPLUS&apos;.</p>
        <p>Are you sure you want to download?</p>
      </W10MessageBox>
    )
  }
  return (
    <SimulatorDialog className="module-download-dialog w10-sheet w10-downloading" label="Download complete" onClose={onClose}>
      <div className="dls-top">
        <p className="dls-info">Continuous Historian configuration has been downloaded to PROPLUS.</p>
        <DvRobot bubble="Complete" />
      </div>
      <div className="dls-log" role="log" style={{ margin: '8px 0', padding: 8, background: '#fff', border: '1px solid #cbd5e1', fontSize: 11 }}>
        PROPLUS/Continuous Historian: downloaded ({areas.join(', ') || 'no areas'})
      </div>
      <p className="dls-status" role="status" data-historian-download-done>Download complete</p>
      <div className="w10-buttons">
        <button type="button" className="w10-btn w10-default" onClick={onClose}>Close</button>
      </div>
    </SimulatorDialog>
  )
}
