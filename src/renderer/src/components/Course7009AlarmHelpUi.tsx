import { useEffect, useState } from 'react'
import { create } from 'zustand'
import { SimulatorDialog } from './SimulatorDialog'
import { useStore } from '../engine/store'
import { ALARM_NAMES } from '../engine/dv09Loops'
import type { AlarmPriority, AlarmType } from '../engine/types'
import {
  ALARM_HELP_CLASSIFICATIONS,
  ALARM_HELP_COI,
  ALARM_HELP_TTR,
  MAX_ALARM_HELP_TEXT,
  alarmHelpKey,
  configureAlarmHelp,
  defaultAlarmHelpEntry,
  downloadOperateAlarmHelp,
  downloadWorkstationAlarmHelp,
  recordAlarmHelpViewed,
  saveOperateAlarmHelp,
  useAlarmHelp,
  type AlarmHelpClassification,
  type AlarmHelpConsequence,
  type AlarmHelpTtr
} from '../engine/course7009AlarmHelp'

export type AlarmHelpDialog =
  | { t: 'props'; tag: string; alarmType: AlarmType; alarmName: string }
  | { t: 'faceplate'; tag: string; alarmName: string }
  | { t: 'downloadWs'; workstation: string }
  | null

export const useAlarmHelpUi = create<{
  dlg: AlarmHelpDialog
  open: (d: NonNullable<AlarmHelpDialog>) => void
  close: () => void
}>(set => ({
  dlg: null,
  open: dlg => set({ dlg }),
  close: () => set({ dlg: null })
}))

export function alarmNameForType(type: AlarmType, label?: string): string {
  if (ALARM_NAMES[type]?.name) return ALARM_NAMES[type]!.name
  if (label?.toUpperCase() === 'DISC') return 'DISC_ALM'
  return `${(label || type).toUpperCase().replace(/\s+/g, '_')}_ALM`
}

function AlarmPropertiesDialog({
  tag,
  alarmType,
  alarmName,
  onClose
}: {
  tag: string
  alarmType: AlarmType
  alarmName: string
  onClose: () => void
}): JSX.Element | null {
  const m = useStore(s => s.modules[tag])
  const setAlarmLimit = useStore(s => s.setAlarmLimit)
  const key = alarmHelpKey(tag, alarmName)
  const saved = useAlarmHelp(s => s.configured[key]) ?? defaultAlarmHelpEntry(tag, alarmName)
  const alarm = m?.alarms.find(a => a.type === alarmType)

  const [tab, setTab] = useState<'General' | 'Alarm Help'>('General')
  const [enabledAlarm, setEnabledAlarm] = useState(alarm?.enabled ?? true)
  const [priority, setPriority] = useState<AlarmPriority>(alarm?.priority ?? 'WARNING')
  const [limit, setLimit] = useState(alarm?.limit !== undefined ? String(alarm.limit) : '')
  const [classification, setClassification] = useState<AlarmHelpClassification>(saved.classification)
  const [enableHelp, setEnableHelp] = useState(saved.enabled)
  const [recommendedAction, setRecommendedAction] = useState(saved.recommendedAction)
  const [probableCause, setProbableCause] = useState(saved.probableCause)
  const [designInfo, setDesignInfo] = useState(saved.designInfo)
  const [timeToRespond, setTimeToRespond] = useState<AlarmHelpTtr>(saved.timeToRespond)
  const [consequence, setConsequence] = useState<AlarmHelpConsequence>(saved.consequence)
  const [error, setError] = useState<string | null>(null)

  if (!m) return null

  const submit = (): void => {
    if (alarm) {
      const parsedLimit = limit.trim() !== '' ? Number(limit) : undefined
      if (parsedLimit !== undefined && !Number.isFinite(parsedLimit)) {
        setError('Limit must be a finite number')
        return
      }
      setAlarmLimit(tag, alarmType, {
        enabled: enabledAlarm,
        priority,
        ...(parsedLimit !== undefined ? { limit: parsedLimit } : {})
      })
    }
    const err = configureAlarmHelp(tag, alarmName, {
      classification,
      enabled: enableHelp,
      recommendedAction,
      probableCause,
      designInfo,
      timeToRespond,
      consequence
    })
    if (err) {
      setError(err)
      return
    }
    onClose()
  }

  return (
    <SimulatorDialog className="module-download-dialog dvd dvd-wide" label={`${alarmName} Properties`} onClose={onClose}>
      <div className="dvd-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'General'} className={tab === 'General' ? 'on' : ''} onClick={() => setTab('General')}>
          General
        </button>
        {enableHelp && (
          <button type="button" role="tab" aria-selected={tab === 'Alarm Help'} className={tab === 'Alarm Help' ? 'on' : ''} onClick={() => setTab('Alarm Help')}>
            Alarm Help
          </button>
        )}
      </div>
      <div className="lib-dlg-fields dvd-panel">
        {tab === 'General' ? (
          <>
            <label>Module / Alarm:<input aria-label="Alarm path" readOnly value={`${tag}/${alarmName}`} /></label>
            <label className="lib-dlg-check">
              <input type="checkbox" aria-label="Alarm enabled" checked={enabledAlarm} onChange={e => setEnabledAlarm(e.target.checked)} /> Enabled
            </label>
            {alarm?.limit !== undefined && (
              <label>Limit:<input aria-label="Alarm limit" value={limit} onChange={e => setLimit(e.target.value)} /></label>
            )}
            <label>Priority:
              <select aria-label="Alarm priority" value={priority} onChange={e => setPriority(e.target.value as AlarmPriority)}>
                <option value="CRITICAL">CRITICAL</option>
                <option value="WARNING">WARNING</option>
                <option value="ADVISORY">ADVISORY</option>
              </select>
            </label>
            <label>Functional Classification:
              <select aria-label="Functional Classification" value={classification} onChange={e => setClassification(e.target.value as AlarmHelpClassification)}>
                {ALARM_HELP_CLASSIFICATIONS.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
            <label className="lib-dlg-check">
              <input
                type="checkbox"
                aria-label="Enable alarm help"
                checked={enableHelp}
                onChange={e => {
                  setEnableHelp(e.target.checked)
                  if (!e.target.checked && tab !== 'General') setTab('General')
                }}
              />{' '}
              Enable alarm help
            </label>
          </>
        ) : (
          <>
            <label>Recommended Action:
              <textarea
                aria-label="Recommended Action"
                rows={2}
                maxLength={MAX_ALARM_HELP_TEXT}
                value={recommendedAction}
                onChange={e => setRecommendedAction(e.target.value)}
              />
            </label>
            <label>Probable Cause:
              <textarea
                aria-label="Probable Cause"
                rows={2}
                maxLength={MAX_ALARM_HELP_TEXT}
                value={probableCause}
                onChange={e => setProbableCause(e.target.value)}
              />
            </label>
            <label>Design Information:
              <textarea
                aria-label="Design Information"
                rows={2}
                maxLength={MAX_ALARM_HELP_TEXT}
                value={designInfo}
                onChange={e => setDesignInfo(e.target.value)}
              />
            </label>
            <div className="dvd-inline">
              <label style={{ flex: 1 }}>Time to respond:
                <select aria-label="Time to respond" value={timeToRespond} onChange={e => setTimeToRespond(e.target.value as AlarmHelpTtr)}>
                  {ALARM_HELP_TTR.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </label>
              <label style={{ flex: 1 }}>Consequence:
                <select aria-label="Consequence" value={consequence} onChange={e => setConsequence(e.target.value as AlarmHelpConsequence)}>
                  {ALARM_HELP_COI.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
            </div>
          </>
        )}
        {error && <p role="alert" className="lib-dlg-error">{error}</p>}
      </div>
      <div className="dvd-buttons">
        <button className="tbtn sm" onClick={submit}>OK</button>
        <button className="tbtn sm" onClick={onClose}>Cancel</button>
      </div>
    </SimulatorDialog>
  )
}

function AlarmHelpFaceplateDialog({
  tag,
  alarmName,
  onClose
}: {
  tag: string
  alarmName: string
  onClose: () => void
}): JSX.Element {
  const key = alarmHelpKey(tag, alarmName)
  const wsEntry = useAlarmHelp(s => s.workstationDownloaded[key])
  const modEntry = useAlarmHelp(s => s.moduleDownloaded[key])
  const cfgEntry = useAlarmHelp(s => s.configured[key])
  const displayed = wsEntry ?? modEntry ?? defaultAlarmHelpEntry(tag, alarmName)

  const [editing, setEditing] = useState(false)
  const [recommendedAction, setRecommendedAction] = useState(displayed.recommendedAction)
  const [probableCause, setProbableCause] = useState(displayed.probableCause)
  const [designInfo, setDesignInfo] = useState(displayed.designInfo)
  const [savedOnce, setSavedOnce] = useState(false)
  const [status, setStatus] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    recordAlarmHelpViewed(tag, alarmName)
  }, [tag, alarmName])

  useEffect(() => {
    if (!editing) {
      setRecommendedAction(displayed.recommendedAction)
      setProbableCause(displayed.probableCause)
      setDesignInfo(displayed.designInfo)
    }
  }, [displayed.recommendedAction, displayed.probableCause, displayed.designInfo, editing])

  const startModify = (): void => {
    const src = cfgEntry ?? displayed
    setRecommendedAction(src.recommendedAction)
    setProbableCause(src.probableCause)
    setDesignInfo(src.designInfo)
    setEditing(true)
    setError(null)
    setStatus('Editing Alarm Help — click Save to write to the configuration database, then Download.')
    useStore.getState().logEvent('DIAGNOSTIC', tag, `Modify Alarm Help clicked (${alarmName})`)
  }

  const handleSave = (): void => {
    const err = saveOperateAlarmHelp(tag, alarmName, { recommendedAction, probableCause, designInfo })
    if (err) {
      setError(err)
      return
    }
    setError(null)
    setSavedOnce(true)
    setStatus('Saved to configuration database. Click Download to activate on this workstation.')
  }

  const handleDownload = (): void => {
    const err = downloadOperateAlarmHelp(tag, alarmName)
    if (err) {
      setError(err)
      return
    }
    setError(null)
    setEditing(false)
    setSavedOnce(false)
    setStatus('Alarm Help downloaded and active.')
  }

  return (
    <SimulatorDialog className="module-download-dialog dvd dvd-wide" label={`Alarm Help — ${tag}/${alarmName}`} onClose={onClose}>
      <div className="lib-dlg-fields dvd-panel" data-alarm-help-faceplate={`${tag}/${alarmName}`}>
        <div className="dvd-inline" style={{ justifyContent: 'space-between' }}>
          <span><b>{tag}/{alarmName}</b> · Classification: <b>{displayed.classification}</b></span>
          <button type="button" className={'tbtn sm' + (editing ? ' active' : '')} aria-label="Modify Alarm Help" onClick={startModify}>
            ✎ Modify Alarm Help
          </button>
        </div>
        <div className="dvd-inline">
          <span>Time to respond: <b>{displayed.timeToRespond}</b></span>
          <span>Consequence: <b>{displayed.consequence}</b></span>
        </div>
        {!wsEntry && (
          <p className="exp-hint">
            Note: Workstation Alarm Help has not been downloaded yet (Explorer: PROPLUS &gt; Download ▸ Alarm Help...).
          </p>
        )}
        {editing ? (
          <>
            <label>Recommended Action:
              <textarea aria-label="Edit Recommended Action" rows={2} maxLength={MAX_ALARM_HELP_TEXT} value={recommendedAction} onChange={e => setRecommendedAction(e.target.value)} />
            </label>
            <label>Probable Cause:
              <textarea aria-label="Edit Probable Cause" rows={2} maxLength={MAX_ALARM_HELP_TEXT} value={probableCause} onChange={e => setProbableCause(e.target.value)} />
            </label>
            <label>Design Information:
              <textarea aria-label="Edit Design Information" rows={2} maxLength={MAX_ALARM_HELP_TEXT} value={designInfo} onChange={e => setDesignInfo(e.target.value)} />
            </label>
          </>
        ) : (
          <table className="exp-props-table" data-alarm-help-view>
            <tbody>
              <tr><td className="k">Recommended Action</td><td className="v" data-help-recommended>{displayed.recommendedAction || '—'}</td></tr>
              <tr><td className="k">Probable Cause</td><td className="v" data-help-cause>{displayed.probableCause || '—'}</td></tr>
              <tr><td className="k">Design Information</td><td className="v" data-help-design>{displayed.designInfo || '—'}</td></tr>
            </tbody>
          </table>
        )}
        {status && <p role="status" className="exp-hint">{status}</p>}
        {error && <p role="alert" className="lib-dlg-error">{error}</p>}
      </div>
      <div className="dvd-buttons">
        {editing && (
          <>
            <button type="button" className="tbtn sm" aria-label="Save Alarm Help" onClick={handleSave}>Save</button>
            <button type="button" className="tbtn sm" aria-label="Download Alarm Help" disabled={!savedOnce && !cfgEntry} onClick={handleDownload}>Download</button>
          </>
        )}
        <button type="button" className="tbtn sm" onClick={onClose}>Close</button>
      </div>
    </SimulatorDialog>
  )
}

function DownloadWorkstationAlarmHelpDialog({ workstation, onClose }: { workstation: string; onClose: () => void }): JSX.Element {
  const configured = useAlarmHelp(s => s.configured)
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const entries = Object.values(configured).filter(e => e.enabled)

  const run = (): void => {
    const err = downloadWorkstationAlarmHelp(workstation)
    if (err) {
      setError(err)
      return
    }
    setDone(true)
  }

  return (
    <SimulatorDialog className="module-download-dialog dvd" label={`Download Alarm Help — ${workstation}`} onClose={onClose}>
      <div className="lib-dlg-fields dvd-panel">
        {!done ? (
          <>
            <p>Download Alarm Help text and classifications to workstation <b>{workstation}</b>?</p>
            <p className="exp-hint">{entries.length} enabled Alarm Help definition(s) ready for operator display.</p>
          </>
        ) : (
          <p role="status" data-alarm-help-ws-downloaded>
            Download of Alarm Help to <b>{workstation}</b> completed, 0 Error(s).
          </p>
        )}
        {error && <p role="alert" className="lib-dlg-error">{error}</p>}
      </div>
      <div className="dvd-buttons">
        {!done ? (
          <>
            <button className="tbtn sm" onClick={run}>Yes</button>
            <button className="tbtn sm" onClick={onClose}>Cancel</button>
          </>
        ) : (
          <button className="tbtn sm" onClick={onClose}>Close</button>
        )}
      </div>
    </SimulatorDialog>
  )
}

export function Course7009AlarmHelpHost(): JSX.Element | null {
  const dlg = useAlarmHelpUi(s => s.dlg)
  const close = useAlarmHelpUi(s => s.close)
  if (!dlg) return null
  if (dlg.t === 'props') return <AlarmPropertiesDialog tag={dlg.tag} alarmType={dlg.alarmType} alarmName={dlg.alarmName} onClose={close} />
  if (dlg.t === 'faceplate') return <AlarmHelpFaceplateDialog tag={dlg.tag} alarmName={dlg.alarmName} onClose={close} />
  if (dlg.t === 'downloadWs') return <DownloadWorkstationAlarmHelpDialog workstation={dlg.workstation} onClose={close} />
  return null
}
