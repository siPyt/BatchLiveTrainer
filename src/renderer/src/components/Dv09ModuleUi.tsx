import { useState } from 'react'
import { SimulatorDialog } from './SimulatorDialog'
import { useStore } from '../engine/store'
import { createBlankModule, nameInUse } from '../engine/dv09Cm'
import { createSfc7009 } from '../engine/course7009M8'
import { moduleNameError } from '../engine/naming'
import { useUi } from '../ui/uiStore'
import { openDiagnostics } from '../ui/windowStore'
import { isOperateCourse } from '../ui/courses'
import { openOperate } from '../ui/dv09Operate'

// Course DV-09 chapter 3 & Course 7009 Modules 4 & 8 (Slide 319) in DeltaV Explorer:
// Right-click a plant area > New > Control Module opens the New dialog (Object name, Algorithm type: Function Block Diagram | Sequential Function Chart).

/** Right-click a plant area > New > Control Module (Slide 319). */
export function Dv09NewModuleDialog({ area, onClose, onCreated }: { area: string; onClose: () => void; onCreated: (tag: string) => void }): JSX.Element {
  const areas = useStore(s => s.areas)
  const sfcs = useStore(s => s.sfcs)
  const course7009 = useUi(s => s.course) === '7009'
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [areaName, setAreaName] = useState(area)
  const [algorithm, setAlgorithm] = useState('Function Block Diagram')
  const [error, setError] = useState<string | null>(null)
  const tag = name.trim().toUpperCase()
  const problem = tag ? moduleNameError(tag) ?? (nameInUse(tag) || sfcs[tag] ? `The name ${tag} is already used` : null) : null
  const submit = (): void => {
    if (!tag || problem) { setError(problem ?? 'Enter the Object name'); return }
    if (course7009 && algorithm !== 'Function Block Diagram') {
      if (algorithm !== 'Sequential Function Chart') {
        setError(`${algorithm} algorithms are not used in this workshop; select Function Block Diagram or Sequential Function Chart.`)
        return
      }
      const e = createSfc7009(tag, areaName, description)
      if (e) { setError(e); return }
      onCreated(tag)
      onClose()
      return
    }
    const e = createBlankModule(tag, areaName, description)
    if (e) { setError(e); return }
    onCreated(tag)
    onClose()
  }
  if (course7009) {
    return (
      <SimulatorDialog className="w10-sheet" label="New" onClose={onClose}>
        <div style={{ display: 'flex', gap: 14, padding: '8px 10px', width: 390, boxSizing: 'border-box', fontSize: 12 }}>
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              Object name:
              <input
                aria-label="Object name"
                maxLength={16}
                autoFocus
                value={name}
                onChange={e => { setName(e.target.value); setError(null) }}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); submit() } }}
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              Object type:
              <select aria-label="Object type" defaultValue="Control Module or Template">
                <option>Control Module or Template</option>
              </select>
            </label>
            <fieldset style={{ border: '1px solid #d0d0d0', padding: '6px 8px', margin: 0 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#777' }}>
                <input type="radio" disabled /> Start From Existing
              </label>
              <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                <input disabled value="" readOnly style={{ flex: 1, background: '#ececec' }} />
                <button type="button" className="w10-btn" disabled>Browse...</button>
              </div>
            </fieldset>
            <fieldset style={{ border: '1px solid #d0d0d0', padding: '6px 8px', margin: 0 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input type="radio" checked readOnly /> Create New
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, margin: '6px 0 6px 14px', color: '#555' }}>
                <input type="checkbox" disabled /> Object is class-based
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 3, marginLeft: 14 }}>
                Algorithm type:
                <select aria-label="Algorithm type" value={algorithm} onChange={e => { setAlgorithm(e.target.value); setError(null) }}>
                  <option>Function Block Diagram</option>
                  <option>Sequential Function Chart</option>
                  <option>Command driven</option>
                  <option>State driven</option>
                </select>
              </label>
            </fieldset>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              Description (optional):
              <input aria-label="Description" value={description} onChange={e => setDescription(e.target.value)} />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              Area:
              <select aria-label="Area" value={areaName} onChange={e => setAreaName(e.target.value)}>
                {areas.map(a => <option key={a}>{a}</option>)}
              </select>
            </label>
            {(error ?? problem) && <p role="alert" style={{ color: '#b00020', margin: 0 }}>{error ?? problem}</p>}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: '0 0 78px', paddingTop: 18 }}>
            <button type="button" className="w10-btn w10-default" onClick={submit}>OK</button>
            <button type="button" className="w10-btn" onClick={onClose}>Cancel</button>
          </div>
        </div>
      </SimulatorDialog>
    )
  }
  return <SimulatorDialog className="module-download-dialog dvd" label="New Control Module" onClose={onClose}>
    <div className="lib-dlg-fields dvd-panel">
      <label>Object name:<input aria-label="Object name" maxLength={16} autoFocus value={name} onChange={e => { setName(e.target.value); setError(null) }}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); submit() } }} /></label>
      <label>Description:<input aria-label="Description" value={description} onChange={e => setDescription(e.target.value)} /></label>
      <label>Area:<select aria-label="Area" value={areaName} onChange={e => setAreaName(e.target.value)}>{areas.map(a => <option key={a}>{a}</option>)}</select></label>
      {(error ?? problem) && <p role="alert" className="lib-dlg-error">{error ?? problem}</p>}
    </div>
    <div className="dvd-buttons"><button className="tbtn sm" onClick={submit}>OK</button><button className="tbtn sm" onClick={onClose}>Cancel</button></div>
  </SimulatorDialog>
}

/** The Explorer toolbar buttons that launch DeltaV Operate (Run) and DeltaV Operate (Configure). */
export function Dv09OperateButtons(): JSX.Element {
  const course = useUi(s => s.course)
  if (!isOperateCourse(course)) return <></>
  return <>
    <span className="dvx-tsep" />
    <button className="dvx-tool" title="DeltaV Operate (Run)" aria-label="DeltaV Operate (Run)" onClick={() => openOperate('run')}>
      <svg width={16} height={16} viewBox="0 0 16 16" aria-hidden><rect x={1} y={2} width={6} height={9} fill="#c0452f" stroke="#3f444b" /><rect x={9} y={2} width={6} height={9} fill="#34338c" stroke="#3f444b" /><path d="M2,14 H14" stroke="#3f444b" strokeWidth={1.5} /></svg>
    </button>
    <button className="dvx-tool" title="DeltaV Operate (Configure)" aria-label="DeltaV Operate (Configure)" onClick={() => openOperate('configure')}>
      <svg width={16} height={16} viewBox="0 0 16 16" aria-hidden><rect x={1} y={1} width={14} height={14} fill="#fff" stroke="#3f444b" /><path d="M1,5 H15 M5,5 V15 M9,9 H15" stroke="#4f6fa8" strokeWidth={1.2} /></svg>
    </button>
    <button className="dvx-tool" title="Diagnostics" aria-label="Diagnostics" onClick={openDiagnostics}>
      <svg width={16} height={16} viewBox="0 0 16 16" aria-hidden><rect x={1} y={2} width={14} height={12} fill="#111" stroke="#3f444b" /><path d="M2,9 H5 L7,4 L9,12 L11,7 H14" stroke="#37d36b" strokeWidth={1.4} fill="none" /></svg>
    </button>
  </>
}
