import { useStore } from '../engine/store'
import type { ValveModule } from '../engine/types'
import { dcStateInfo, fmt } from '../utils/format'
import { deviceDescriptorCommandError, deviceDescriptorLabel } from '../engine/deviceDescriptors'
import { DeviceStateRows, ModeBoxRow, ModelockOverrideRow, OwnedByRow } from './FaceplateChrome'
import { useBatch } from '../engine/batchStore'
import { useEm } from '../engine/emStore'
import { useLibrary } from '../engine/libraryStore'
import { useUi } from '../ui/uiStore'
import { useDv09Cm } from '../engine/dv09Cm'
import { commandDc7009, dcStateLabels7009 } from '../engine/course7009M6'

export function ValveFaceplate({ tag }: { tag: string }): JSX.Element | null {
  const m = useStore((s) => s.modules[tag]) as ValveModule | undefined
  // Course devices driven by a phase or equipment module carry their DeltaV mode in the batch store (default AUTO).
  const remoteMode = useBatch(s => s.dc[tag]?.mode)
  // DV_School devices can be driven by phases and equipment modules, so their faceplate exposes MODE.TARGET.
  const courseDevice = useLibrary(s => !!s.process)
  const casOwned = remoteMode === 'CAS'
  const owningEm = useEm(s => { const c = s.cmInstances[tag]; return c?.owner.kind === 'em' ? c.owner.name : undefined })
  const openValve = useStore((s) => s.openValve)
  const closeValve = useStore((s) => s.closeValve)
  const toggleInterlock = useStore((s) => s.toggleInterlock)
  const injectFault = useStore((s) => s.injectFault)
  const resetDevice = useStore((s) => s.resetDevice)
  const setPermissive = useStore((s) => s.setPermissive)
  const setDeviceOptions = useStore((s) => s.setDeviceOptions)
  const binding = useStore((s) => s.hardware.deviceBindings?.[tag])
  const managed = useStore(s => !!s.deviceLifecycle[tag])
  const namedSets = useStore(s => s.namedSets)
  const course7009Dc = useUi(s => s.course) === '7009' && useDv09Cm(s => !!s.cms[tag]?.blocks.some(b => b.type === 'DC'))
  if (!m) return null

  const { label: stateLabel, color: stateColor } = dcStateInfo(m.dcState)
  const transiting = m.dcState === 'GOING_ACTIVE' || m.dcState === 'GOING_PASSIVE'
  const descriptorError = deviceDescriptorCommandError(m, namedSets)
  const dcLabels = course7009Dc ? dcStateLabels7009(tag) : null
  const activeLabel = dcLabels ? dcLabels.sp[1] : deviceDescriptorLabel(m, namedSets, 'command', true).label
  const passiveLabel = dcLabels ? dcLabels.sp[0] : deviceDescriptorLabel(m, namedSets, 'command', false).label
  const feedbackLabel = dcLabels ? dcLabels.pv[m.open ? 1 : 0] : deviceDescriptorLabel(m, namedSets, 'feedback', m.open).label
  const openDisabled = casOwned || !!descriptorError || m.downloaded === false || m.interlock || m.locked || (m.permissiveRequired && !m.permissiveOk && !m.open)
  // DeltaV DCC modules show MODE as CAS when an interlock/FB tag drives the
  // command automatically (commandSource set), MAN for direct operator control.
  const dvMode = remoteMode ?? (m.commandSource ? 'CAS' : 'AUTO')

  return (
    <div className="fp-body">
      <div className="fp-state-word" style={{ color: m.open ? 'var(--dv-run)' : 'var(--dv-text)' }}>
        {m.twoStage ? (transiting ? 'TRAVEL' : m.open ? (m.bulk ? 'BULK' : 'DRIBBLE') : 'CLOSED') : dcLabels ? feedbackLabel : m.stateNames ? feedbackLabel : m.open ? 'OPEN' : 'CLOSED'}
      </div>

      {m.twoStage ? <div className="fp-row" data-two-stage={tag}>
        {(['CLOSE', 'DRIBBLE', 'BULK'] as const).map(p => {
          const active = p === 'CLOSE' ? !m.commandedOpen : m.commandedOpen && (p === 'BULK') === !!m.bulk
          return <button key={p} className={'fp-btn ' + (p === 'CLOSE' ? 'stop' : 'run') + (active ? ' active' : '')} disabled={casOwned || (p !== 'CLOSE' && openDisabled)} title={casOwned ? 'In CAS the phase or equipment module owns the setpoint; set Req. Mode to AUTO to operate it here' : undefined}
            onClick={() => { const r = useBatch.getState().setTwoStage(tag, p); if (!r.ok) window.alert(r.error) }}>{p === 'CLOSE' ? 'Close' : p === 'DRIBBLE' ? 'Dribble' : 'Bulk'}</button>
        })}
      </div> : <div className="fp-row">
        <button className={'fp-btn run' + (m.commandedOpen ? ' active' : '')} disabled={openDisabled} title={casOwned ? 'In CAS the phase or equipment module owns the setpoint; set Req. Mode to AUTO to operate it here' : undefined} onClick={() => course7009Dc ? void commandDc7009(tag, true) : openValve(tag)}>
          {activeLabel}
        </button>
        <button className={'fp-btn stop' + (!m.commandedOpen ? ' active' : '')} disabled={casOwned} title={casOwned ? 'In CAS the phase or equipment module owns the setpoint; set Req. Mode to AUTO to operate it here' : undefined} onClick={() => course7009Dc ? void commandDc7009(tag, false) : closeValve(tag)}>
          {passiveLabel}
        </button>
      </div>}

      <ModeBoxRow reqMode={dvMode} actualMode={dvMode} modes={courseDevice ? ['AUTO', 'MAN', 'CAS'] : undefined}
        onChange={mode => { const r = useBatch.getState().setDeviceMode(tag, mode as 'AUTO' | 'MAN' | 'CAS'); if (!r.ok) window.alert(r.error) }} />
      <ModelockOverrideRow />
      <DeviceStateRows
        dcState={m.dcState}
        interlock={m.interlock}
        permissiveRequired={m.permissiveRequired}
        permissiveOk={m.permissiveOk}
        fault={m.fault}
        activeWord="Open"
        passiveWord="Closed"
      />
      <OwnedByRow equipmentModule={m.equipmentModule ?? owningEm} />

      <div className="fp-row" style={{ marginTop: 8, borderTop: '1px solid var(--dv-border)', paddingTop: 6 }}>
        <span className="fp-label">Engineering Detail</span>
      </div>
      <div className="fp-row">
        <span className="fp-label">DC_STATE</span>
        <span className="fp-status-pill" style={{ background: stateColor, color: '#fff' }}>
          {stateLabel}
        </span>
      </div>
      {transiting && (
        <div className="fp-row">
          <span className="fp-label">Travel timer</span>
          <span style={{ color: 'var(--dv-text-dim)' }}>
            {fmt(m.travelTimer, 1)} / {fmt(m.confirmTimeSec, 1)} s
          </span>
        </div>
      )}

      <div className="fp-row">
        <span className="fp-label">Command (SP_D)</span>
        <span style={{ color: 'var(--dv-text-dim)' }}>{m.descriptors || m.stateNames ? m.commandedOpen ? activeLabel : passiveLabel : m.commandedOpen ? 'ACTIVE' : 'PASSIVE'}</span>
      </div>
      {descriptorError && <div className="fp-row" style={{ color: 'var(--dv-critical)', overflowWrap: 'anywhere' }}>Descriptor setup Bad: {descriptorError}</div>}
      {binding && <>
        <div className="fp-row"><span className="fp-label">Resolved / applied output</span>
          <span>{Number(!!m.outputCommand)} / {Number(!!m.appliedCommand)} / {m.ioOutputBad ? 'Bad (held)' : 'Good'}</span></div>
        <div className="fp-row"><span className="fp-label">Feedback / quality</span>
          <span>{feedbackLabel} / {m.ioInputBad ? 'Bad (held)' : 'Good'}</span></div>
      </>}
      <div className="fp-row">
        <span className="fp-label">Interlock</span>
        <span style={{ color: m.interlock ? 'var(--dv-critical)' : 'var(--dv-text-dim)', fontWeight: 700 }}>
          {m.interlock ? 'TRIPPED' : 'CLEAR'}
        </span>
      </div>
      <div className="fp-row">
        <span className="fp-label">Permissive</span>
        <span style={{ color: m.permissiveOk ? 'var(--dv-text-dim)' : 'var(--dv-critical)', fontWeight: 700 }}>
          {m.permissiveRequired ? (m.permissiveOk ? 'OK' : 'NOT MET') : 'n/a'}
        </span>
      </div>

      <div className="fp-row" style={{ marginTop: 4 }}>
        <button className="fp-btn" onClick={() => toggleInterlock(tag)}>
          {m.interlock ? 'Clear Interlock' : 'Force Interlock'}
        </button>
        <button className="fp-btn" onClick={() => injectFault(tag)}>
          {m.fault ? 'Clear Fault' : 'Inject Fault'}
        </button>
      </div>
      {m.locked && (
        <div className="fp-row">
          <button
            className="fp-btn"
            style={{ borderColor: 'var(--dv-critical)', color: 'var(--dv-critical)' }}
            onClick={() => resetDevice(tag)}
          >
            RESET (RESET_D)
          </button>
        </div>
      )}

      <div className="fp-row" style={{ marginTop: 8, borderTop: '1px solid var(--dv-border)', paddingTop: 6 }}>
        <span className="fp-label">Device Options</span>
      </div>
      <div className="fp-row">
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--dv-text-dim)' }}>
          <input
            type="checkbox"
            disabled={managed}
            checked={m.permissiveRequired}
            onChange={(e) => setDeviceOptions(tag, { permissiveRequired: e.target.checked })}
          />
          Permissive
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--dv-text-dim)' }}>
          <input
            type="checkbox"
            disabled={managed}
            checked={m.resetRequired}
            onChange={(e) => setDeviceOptions(tag, { resetRequired: e.target.checked })}
          />
          Reset Required
        </label>
      </div>
      {managed && <div className="fp-row">Deployed options; edit the offline draft in Control Studio and Save/Download.</div>}
      {m.permissiveRequired && (
        <div className="fp-row">
          <button className="fp-btn" onClick={() => setPermissive(tag, !m.permissiveOk)}>
            {m.permissiveOk ? 'Clear Permissive (PERMISSIVE_D)' : 'Set Permissive (PERMISSIVE_D)'}
          </button>
        </div>
      )}
    </div>
  )
}
