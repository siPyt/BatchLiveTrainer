import { useEffect, useState } from 'react'
import { SimulatorDialog } from './SimulatorDialog'
import { BrowseDeviceTagDialog, DvRobot, W10ErrorBox, W10HelpDialog, W10MessageBox, W10PickDialog, fmtModified } from './W10Dialogs'
import { useStore } from '../engine/store'
import { useSecurity } from '../engine/security'
import { commissionPropertiesErrors, defaultCommissionProperties, type CommissionProperties } from '../engine/commissioning'
import {
  COLD_RESTART_MODE_LABEL, MAX_DAYS, MAX_HOURS, MAX_MINUTES_PART, coldRestartFromSelectors, coldRestartMode, splitColdRestart,
  type ColdRestartMode, type ColdRestartParts
} from '../engine/coldRestart'
import { CHANNEL_TYPE_LABEL, autoSense7009Controller, configureChannel7009, controllerMacAddress, downloadControlNetwork, downloadLogLines, setControllerGeneral, verifyControlNetwork } from '../engine/course7009M2'
import { downloadControllerTotal, verifyControllerConfig } from '../engine/controllerConfig'
import { downloadChangedSetupData7009 } from '../engine/course7009M5'
import { setChannelInputFilter7009 } from '../engine/course7009M7'

// Course 7009 Module 2 controller screens as DeltaV Explorer draws them: Identify (slide 71), commissioning Properties (slide 73),
// Auto-sense I/O cards (slide 76) and the channel Properties of the Traditional DST workshop (slide 88).

const NODE_TABS = ['General', 'Controller', 'Advanced', 'Alarms and Displays'] as const
type NodeTab = (typeof NODE_TABS)[number]

function Tabs<T extends string>({ tabs, tab, onTab }: { tabs: readonly T[]; tab: T; onTab: (t: T) => void }): JSX.Element {
  return <div className="w10-tabs" role="tablist">
    {tabs.map(t => <button key={t} type="button" role="tab" aria-selected={t === tab} className={t === tab ? 'on' : ''} onClick={() => onTab(t)}>{t}</button>)}
  </div>
}

const CONTROLLER_HELP: [string, string][] = [
  ['Name', 'A user-defined name of at most 16 characters with at least one letter; it may also contain $, - or _.'],
  ['Description', 'Optional text of up to 255 characters. It appears only in DeltaV Explorer and is not used by the controller.'],
  ['Associate Alarms & Events with Area', 'The plant area for the alarms and events of the controller node and its subordinate field devices.'],
  ['Enable System Hardware Alarms', 'Controller hardware errors appear as alarms.'],
  ['Enable network redundancy for this node', 'The node also uses the secondary control network.'],
  ['Show integrity error when not in time sync', 'Raises an integrity error when the controller time is not synchronized with the master time server.'],
  ['Node is redundant', 'The controller is redundant. The box is grayed out for a simplex controller.'],
  ['Identify', 'Flash lights makes the controller LEDs flash so you can find it; Stop flashing ends it.'],
  ['Cold Restart', 'What the controller does when power returns after a power failure: Always Disabled, Always Enabled, or Enabled Within A Time Limit.']
]

/** General tab of a controller node (commissioning and Properties, slide 73). */
function NodeGeneral({ objectType, props, update, nameDisabled, onBrowseArea, simplex }: {
  objectType: string; props: CommissionProperties; update: (p: Partial<CommissionProperties>) => void; nameDisabled: boolean; onBrowseArea: () => void; simplex: boolean
}): JSX.Element {
  return <>
    <div className="w10-info w10-info-node">
      <span>Object type:</span><span>{objectType}</span>
      <span>Modified:</span><span />
      <span>Modified by:</span><span />
    </div>
    <label className="w10-tb"><span><u>N</u>ame:</span>
      <input className="w10-name" aria-label="Name" maxLength={16} disabled={nameDisabled} value={props.name} onChange={e => update({ name: e.target.value })} /></label>
    <label className="w10-tb"><span><u>D</u>escription:</span>
      <input aria-label="Description" maxLength={255} value={props.description} onChange={e => update({ description: e.target.value })} /></label>
    <div className="w10-tb">
      <label htmlFor="node-area">Associate Alarms &amp; Events with <u>A</u>rea:</label>
      <div className="w10-row w10-area">
        <input id="node-area" aria-label="Associate Alarms & Events with Area" readOnly value={props.area ?? ''} />
        <button type="button" className="w10-btn" onClick={onBrowseArea}>Browse...</button>
      </div>
    </div>
    <div className="w10-checks">
      <label className="w10-check w10-check-tight"><input type="checkbox" aria-label="Enable System Hardware Alarms" checked={props.hardwareAlarms}
        onChange={e => update({ hardwareAlarms: e.target.checked })} /><span>Enable System Hardware <u>A</u>larms</span></label>
      <label className="w10-check w10-check-tight"><input type="checkbox" aria-label="Enable network redundancy for this node" checked={props.networkRedundant} disabled />
        <span><u>E</u>nable network redundancy for this node</span></label>
      <label className="w10-check w10-check-tight"><input type="checkbox" aria-label="Show integrity error when not in time sync" checked={props.timeSyncIntegrity}
        onChange={e => update({ timeSyncIntegrity: e.target.checked })} /><span>Show <u>i</u>ntegrity error when not in time sync</span></label>
    </div>
    <label className="w10-check w10-check-tight w10-node-redundant"><input type="checkbox" aria-label="Node is redundant" disabled={simplex} checked={props.redundant && !simplex}
      onChange={e => update({ redundant: e.target.checked })} /><span><u>N</u>ode is redundant</span></label>
    <fieldset className="w10-group w10-revision"><legend>Model/Software Revision</legend>
      <label className="w10-tb w10-model"><span><u>M</u>odel:</span><select aria-label="Model" disabled><option>SX</option></select></label>
      <label className="w10-tb w10-rev"><span>Major <u>r</u>evision:</span><select aria-label="Major revision" disabled><option>14</option></select></label>
      <label className="w10-tb w10-rev"><span>Mi<u>n</u>or revision:</span><select aria-label="Minor revision" disabled><option>3</option></select></label>
    </fieldset>
  </>
}

/**
 * Drag a decommissioned controller onto Control Network (or Commission...): "CTLR-02F896 Properties" (slide 73). With a placeholder
 * the controller takes the placeholder's name and configuration (Step 6 of Workshop – Commissioning the Controller).
 */
export function Course7009CommissionSheet({ tag, placeholder, onClose, onCommissioned }: {
  tag: string; placeholder?: string; onClose: () => void; onCommissioned?: (name: string) => void
}): JSX.Element | null {
  const hardware = useStore(s => s.hardware)
  const areas = useStore(s => s.areas)
  const commission = useStore(s => s.commissionControllerWithProperties)
  const c = hardware.controllers[tag]
  const ph = placeholder ? hardware.placeholders?.[placeholder] : undefined
  const [tab, setTab] = useState<NodeTab>('General')
  const [props, setProps] = useState<CommissionProperties | null>(() => c ? {
    ...defaultCommissionProperties(c, hardware.controllerAreas?.[placeholder ?? tag] ?? (areas.includes('AREA_A') ? 'AREA_A' : null)),
    name: placeholder ?? c.tag, description: ph?.description ?? c.description, hardwareAlarms: true, networkRedundant: true
  } : null)
  const [child, setChild] = useState<'area' | 'help' | null>(null)
  const [error, setError] = useState<string | null>(null)
  if (!c || !props || c.commissioned) return null
  const update = (patch: Partial<CommissionProperties>): void => { setProps(p => (p ? { ...p, ...patch } : p)); setError(null) }
  const submit = (): void => {
    const errors = commissionPropertiesErrors(props, { otherControllers: Object.keys(hardware.controllers).filter(t => t !== tag), areas, simplexOnly: !!c.simplexOnly })
    if (errors.length && !placeholder) { setError(errors[0]); return }
    // A placeholder is already a node of that name in the database: commissioning onto it is done by dropping the controller on it.
    const taken = placeholder ? undefined : Object.keys(hardware.placeholders ?? {}).find(n => n.toLowerCase() === props.name.trim().toLowerCase())
    if (taken) { setError(`The name ${taken} is already used by the controller placeholder ${taken}. To commission this controller as ${taken}, drag ${tag} onto the ${taken} placeholder in Control Network.`); return }
    const result = commission(tag, placeholder ? { ...props, name: placeholder } : props, placeholder ?? null)
    if (result) { setError(result); return }
    if (onCommissioned) onCommissioned(placeholder ?? props.name.trim())
    else onClose()
  }
  return (
    <SimulatorDialog className="module-download-dialog w10-sheet node-props" label={`${tag} Properties`} onClose={onClose}>
      <Tabs tabs={NODE_TABS} tab={tab} onTab={setTab} />
      <div className="w10-page" role="tabpanel" aria-label={tab}>
        {tab === 'General' ? <NodeGeneral objectType="" props={props} update={update} nameDisabled={!!placeholder}
          onBrowseArea={() => setChild('area')} simplex={!!c.simplexOnly} />
          : tab === 'Controller' ? <ControllerTab tag={tag} commissioned={false} mode="DISABLED" parts={{ days: 0, hours: 0, minutes: 0 }} />
            : <p className="w10-note">The {tab} settings are not used in the Course 7009 workshops.</p>}
        {error && <W10ErrorBox error={error} onClose={() => setError(null)} />}
      </div>
      <div className="w10-buttons">
        <button type="button" className="w10-btn" onClick={submit}>OK</button>
        <button type="button" className="w10-btn" onClick={onClose}>Cancel</button>
        <button type="button" className="w10-btn" onClick={() => setChild('help')}>Help</button>
      </div>
      {child === 'area' && <W10PickDialog title="Browse" prompt="Select the Plant Area for alarms and events of this node:" label="Plant Area"
        options={areas} value={props.area ?? ''} onPick={area => update({ area })} onClose={() => setChild(null)} />}
      {child === 'help' && <W10HelpDialog title="Controller Properties" intro="Commissions and configures a DeltaV controller node." items={CONTROLLER_HELP} onClose={() => setChild(null)} />}
    </SimulatorDialog>
  )
}

/** The Controller tab: Identify (Flash lights / Stop flashing), MAC address and Cold Restart (slide 71; Module 5). */
function ControllerTab({ tag, commissioned, mode, parts, onMode, onParts }: {
  tag: string; commissioned: boolean; mode: ColdRestartMode; parts: ColdRestartParts
  onMode?: (m: ColdRestartMode) => void; onParts?: (p: ColdRestartParts) => void
}): JSX.Element {
  const c = useStore(s => s.hardware.controllers[tag])
  const identify = useStore(s => s.identifyController)
  const [error, setError] = useState<string | null>(null)
  const flash = (on: boolean): void => {
    if (!identify(tag, on) && !!c?.identified !== on) setError(useSecurity.getState().lastDenied ?? 'Identify could not be changed: check the controller and your Diagnostic key.')
    else setError(null)
  }
  const editable = commissioned && !!onMode
  const num = (key: keyof ColdRestartParts, label: JSX.Element, aria: string, max: number): JSX.Element => (
    <label className="w10-tb w10-spin"><span>{label}</span>
      <input type="number" aria-label={aria} min={0} max={max} disabled={!editable || mode !== 'WITHIN_LIMIT'}
        value={Number.isNaN(parts[key]) ? '' : parts[key]} onChange={e => onParts?.({ ...parts, [key]: e.target.value === '' ? Number.NaN : Number(e.target.value) })} /></label>
  )
  return <>
    <fieldset className="w10-group w10-identify"><legend>Identify</legend>
      <div className="w10-ident-row">
        <div className="w10-ident-radios">
          <label className="w10-radio"><input type="radio" name={`identify-${tag}`} aria-label="Flash lights" checked={!!c?.identified} onChange={() => flash(true)} />
            <span><u>F</u>lash lights</span></label>
          <label className="w10-radio"><input type="radio" name={`identify-${tag}`} aria-label="Stop flashing" checked={!c?.identified} onChange={() => flash(false)} />
            <span><u>S</u>top flashing</span></label>
        </div>
        <label className="w10-tb w10-mac"><span>MAC address:</span><input aria-label="MAC address" readOnly value={controllerMacAddress(tag)} /></label>
      </div>
    </fieldset>
    {error && <W10ErrorBox error={error} onClose={() => setError(null)} />}
    <p className="w10-cold-text">Cold Restart: Determines the behavior of the automatic controller restart after a power failure has occurred.</p>
    <label className="w10-lr w10-cold"><span>Cold Restart:</span>
      <select aria-label="Cold Restart" disabled={!editable} value={mode} onChange={e => onMode?.(e.target.value as ColdRestartMode)}>
        {(['DISABLED', 'ALWAYS_ENABLED', 'WITHIN_LIMIT'] as ColdRestartMode[]).map(m => <option key={m} value={m}>{COLD_RESTART_MODE_LABEL[m]}</option>)}
      </select></label>
    <fieldset className="w10-group w10-timelimit"><legend>Time Limit</legend>
      {num('days', <><u>D</u>ays:</>, 'Days', MAX_DAYS)}
      {num('hours', <><u>H</u>ours:</>, 'Hours', MAX_HOURS)}
      {num('minutes', <><u>M</u>inutes:</>, 'Minutes', MAX_MINUTES_PART)}
    </fieldset>
  </>
}

/** Right-click controller > Properties: "Controller Node: CTLR-02F896" when decommissioned (slide 71), "CTLR Properties" when commissioned. */
export function Course7009ControllerProps({ tag, onClose }: { tag: string; onClose: () => void }): JSX.Element | null {
  const c = useStore(s => s.hardware.controllers[tag])
  const area = useStore(s => s.hardware.controllerAreas?.[tag] ?? null)
  const areas = useStore(s => s.areas)
  const configure = useStore(s => s.setControllerConfiguration)
  const commissioned = !!c?.commissioned
  const tabs = commissioned ? NODE_TABS : (['Controller'] as const)
  const [tab, setTab] = useState<NodeTab>(commissioned ? 'General' : 'Controller')
  const [props, setProps] = useState<CommissionProperties | null>(() => c ? { ...defaultCommissionProperties(c, area), networkRedundant: c.networkRedundant } : null)
  const [mode, setMode] = useState<ColdRestartMode>(coldRestartMode(c?.coldRestartMinutes ?? 0))
  const [parts, setParts] = useState<ColdRestartParts>(splitColdRestart(c?.coldRestartMinutes ?? 0))
  const [child, setChild] = useState<'area' | 'help' | null>(null)
  const [error, setError] = useState<string | null>(null)
  if (!c || !props) return null
  const update = (patch: Partial<CommissionProperties>): void => { setProps(p => (p ? { ...p, ...patch } : p)); setError(null) }
  const submit = (): void => {
    if (!commissioned) { onClose(); return }
    const cold = coldRestartFromSelectors(mode, parts)
    if ('error' in cold) { setTab('Controller'); setError(cold.error); return }
    const general = setControllerGeneral(tag, { description: props.description, area: props.area })
    if (general) { setError(general); return }
    const patch = {
      ...(props.hardwareAlarms !== !!c.hardwareAlarms ? { hardwareAlarms: props.hardwareAlarms } : {}),
      ...(props.timeSyncIntegrity !== !!c.timeSyncIntegrity ? { timeSyncIntegrity: props.timeSyncIntegrity } : {}),
      ...(!c.simplexOnly && props.redundant !== c.redundant ? { redundant: props.redundant } : {}),
      ...(cold.minutes !== c.coldRestartMinutes ? { coldRestartMinutes: cold.minutes } : {})
    }
    if (Object.keys(patch).length && !configure(tag, patch)) { setError('The controller was not changed. Check the controller state and your Can Configure key.'); return }
    onClose()
  }
  return (
    <SimulatorDialog className="module-download-dialog w10-sheet node-props" label={commissioned ? `${tag} Properties` : `Controller Node: ${tag}`} onClose={onClose}>
      <Tabs tabs={tabs} tab={tab} onTab={t => { setTab(t); setError(null) }} />
      <div className="w10-page" role="tabpanel" aria-label={tab}>
        {tab === 'General' ? <NodeGeneral objectType="Controller" props={props} update={update} nameDisabled onBrowseArea={() => setChild('area')} simplex={!!c.simplexOnly} />
          : tab === 'Controller' ? <ControllerTab tag={tag} commissioned={commissioned} mode={mode} parts={parts}
            onMode={m => { setMode(m); setError(null) }} onParts={p => { setParts(p); setError(null) }} />
            : <p className="w10-note">The {tab} settings are not used in the Course 7009 workshops.</p>}
        {error && <W10ErrorBox error={error} onClose={() => setError(null)} />}
      </div>
      <div className="w10-buttons">
        <button type="button" className="w10-btn" onClick={submit}>OK</button>
        <button type="button" className="w10-btn" onClick={onClose}>Cancel</button>
        <button type="button" className="w10-btn" onClick={() => setChild('help')}>Help</button>
      </div>
      {child === 'area' && <W10PickDialog title="Browse" prompt="Select the Plant Area for alarms and events of this node:" label="Plant Area"
        options={areas} value={props.area ?? ''} onPick={a => update({ area: a })} onClose={() => setChild(null)} />}
      {child === 'help' && <W10HelpDialog title="Controller Properties" intro="Configures a DeltaV controller node." items={CONTROLLER_HELP} onClose={() => setChild(null)} />}
    </SimulatorDialog>
  )
}

const SENSE_MS = 1600

/** "Auto-sense DeltaV I/O cards for CTLR?" then the Auto-Sense Cards window while the I/O subsystem is scanned (slide 76). */
export function Course7009SenseDialog({ tag, onClose }: { tag: string; onClose: () => void }): JSX.Element {
  const [phase, setPhase] = useState<'ask' | 'sensing'>('ask')
  const [elapsed, setElapsed] = useState(0)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (phase !== 'sensing') return
    const tick = window.setInterval(() => setElapsed(s => s + 1), 1000)
    const finish = window.setTimeout(() => {
      if (autoSense7009Controller(tag)) onClose()
      else { setPhase('ask'); setError(useSecurity.getState().lastDenied ?? 'Auto-sense could not run. Check the controller and your Diagnostic key.') }
    }, SENSE_MS)
    return () => { window.clearInterval(tick); window.clearTimeout(finish) }
  }, [phase, tag, onClose])
  if (phase === 'ask') {
    return <W10MessageBox icon="question" error={error} onClose={onClose}
      buttons={[{ label: <><u>Y</u>es</>, onClick: () => { setError(null); setElapsed(0); setPhase('sensing') }, isDefault: true }, { label: <><u>N</u>o</>, onClick: onClose }]}>
      Auto-sense DeltaV I/O cards for {tag}?
    </W10MessageBox>
  }
  return (
    <SimulatorDialog className="module-download-dialog w10-sheet w10-sensing" label="Auto-Sense Cards" onClose={onClose}>
      <div className="sns-top"><DvRobot /><button type="button" className="w10-btn w10-default" onClick={onClose}>Cancel</button></div>
      <p role="status">Auto-sensing cards for controller {tag}</p>
      <p>Elapsed time {String(Math.floor(elapsed / 60)).padStart(2, '0')}:{String(elapsed % 60).padStart(2, '0')}</p>
    </SimulatorDialog>
  )
}

const CHANNEL_HELP: [string, string][] = [
  ['Enabled', 'The channel is active once the controller is downloaded. A disabled channel is ignored by the controller.'],
  ['Description', 'Optional text that describes the channel.'],
  ['Channel type', 'How the channel is used, for example Analog Input Channel on an AI card.'],
  ['Device Tag', 'The Device Signal Tag (DST) that control modules reference in IO_IN or IO_OUT. Name it like the instrument; it must be unique in the system. Browse... picks an existing tag.']
]

/** CTLR > I/O > C01 > CH01 > Properties (Course 7009 slide 88). */
export function Course7009ChannelProps({ cardId, channel, onClose }: { cardId: string; channel: number; onClose: () => void }): JSX.Element | null {
  const card = useStore(s => s.hardware.traditionalCards?.[cardId])
  const ch = card?.channels.find(c => c.channel === channel)
  const [enabled, setEnabled] = useState(ch?.enabled ?? false)
  const [description, setDescription] = useState(ch?.description ?? (card ? CHANNEL_TYPE_LABEL[card.type] : ''))
  const [dst, setDst] = useState(ch?.dst ?? '')
  const [filterSec, setFilterSec] = useState(String(ch?.configuredFilterSeconds ?? ch?.filterSeconds ?? 0))
  const [child, setChild] = useState<'browse' | 'help' | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  if (!card || !ch) return null
  const type = CHANNEL_TYPE_LABEL[card.type]
  const name = `CH${String(channel).padStart(2, '0')}`
  const submit = (): void => {
    const fVal = card.type === 'AI' ? Number(filterSec) : 0
    if (card.type === 'AI' && (!filterSec.trim() || !Number.isFinite(fVal) || fVal < 0 || fVal > 60)) {
      setProblem('Input FILTER time constant must be a number from 0 to 60 seconds.')
      return
    }
    const err = configureChannel7009(cardId, channel, { dst, enabled, description })
    if (err) { setProblem(err); return }
    if (card.type === 'AI' && dst.trim()) {
      const prevF = ch.configuredFilterSeconds ?? ch.filterSeconds ?? 0
      if (fVal !== prevF) {
        const fe = setChannelInputFilter7009(dst.trim(), fVal)
        if (fe) { setProblem(fe); return }
      }
    }
    onClose()
  }
  return (
    <SimulatorDialog className="module-download-dialog w10-sheet channel-props" label={`${name} Properties`} onClose={onClose}>
      <div className="chp-body">
        <div className="chp-fields">
          <div className="w10-info chp-info">
            <span>Object type:</span><span>Channel</span>
            <span>Modified:</span><span>{fmtModified(ch.modified)}</span>
            <span>Modified by:</span><span>{ch.modifiedBy ?? ''}</span>
          </div>
          <label className="w10-check w10-check-tight"><input type="checkbox" aria-label="Enabled" checked={enabled} onChange={e => setEnabled(e.target.checked)} /><span><u>E</u>nabled</span></label>
          <label className="w10-tb"><span><u>D</u>escription:</span>
            <input aria-label="Description" maxLength={255} value={description} onChange={e => setDescription(e.target.value)} /></label>
          <label className="w10-tb"><span>Channel <u>t</u>ype:</span>
            <select aria-label="Channel type" value={type} onChange={() => undefined}><option>{type}</option></select></label>
          <label className="w10-tb"><span>De<u>v</u>ice Tag:</span>
            <input aria-label="Device Tag" maxLength={16} value={dst} onChange={e => setDst(e.target.value)} /></label>
          {card.type === 'AI' && (
            <label className="w10-tb"><span><u>F</u>ILTER (sec):</span>
              <input aria-label="Input Filter (sec)" value={filterSec} onChange={e => setFilterSec(e.target.value)} /></label>
          )}
        </div>
        <div className="chp-buttons">
          <button type="button" className="w10-btn w10-default" onClick={submit}>OK</button>
          <button type="button" className="w10-btn" onClick={onClose}>Cancel</button>
          <button type="button" className="w10-btn" onClick={() => setChild('help')}>Help</button>
          <button type="button" className="w10-btn chp-browse" onClick={() => setChild('browse')}>Browse...</button>
        </div>
      </div>
      {child === 'browse' && <BrowseDeviceTagDialog onPick={t => setDst(t)} onClose={() => setChild(null)} />}
      {child === 'help' && <W10HelpDialog title="Channel Properties" intro="Configures one channel of an I/O card: CTLR ▸ I/O ▸ card ▸ channel ▸ Properties." items={CHANNEL_HELP} onClose={() => setChild(null)} />}
      {problem && <W10MessageBox icon="warning" onClose={() => setProblem(null)} buttons={[{ label: 'OK', onClick: () => setProblem(null), isDefault: true }]}>{problem}</W10MessageBox>}
    </SimulatorDialog>
  )
}

const DOWNLOAD_STEPS = ['Creating Log File', 'Performing Upload Checks', 'Performing Pre-download Checks', 'Performing Dependency Checks',
  'Verifying Configuration', 'Generating', 'Downloading', 'Updating Download Status'] as const
const STEP_MS = 280

/** Download > Control Network (slide 104) or a controller's Download > Controller: Confirm Total Download (slide 100), then
 *  Downloading Selected Objects (slide 101). Without a controller the whole Control Network is downloaded.
 *  setupOnly (Module 5 Step 2): the controller's Download > Changed Setup Data. */
export function Course7009DownloadDialog({ controller, setupOnly, onClose }: { controller?: string; setupOnly?: boolean; onClose: () => void }): JSX.Element {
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
    if (controller && setupOnly) {
      const r = downloadChangedSetupData7009(controller)
      if (!r.ok) { setError(r.error); return }
      setRun({ verified: false, log: r.log })
    } else if (controller) {
      const problems = verify ? verifyControllerConfig(controller).problems : []
      const r = downloadControllerTotal(controller)
      if (!r.ok) { setError(r.error); return }
      setRun({ verified: verify, log: [...problems.map(p => `Verify: ${controller}: ${p}`), ...downloadLogLines([controller])] })
    } else {
      const check = verify ? verifyControlNetwork() : { problems: [] as string[] }
      const r = downloadControlNetwork(verify)
      if (!r.ok) { setError(r.error); return }
      setRun({ verified: verify, log: [...check.problems.map(p => `Verify: ${p}`), ...downloadLogLines(r.controllers)] })
    }
    setStep(0)
  }

  if (!run) {
    return (
      <SimulatorDialog className="module-download-dialog w10-sheet w10-confirm-dl" label={setupOnly ? 'Confirm Download' : 'Confirm Total Download'} onClose={onClose}>
        <div className="cdl-warn">
          <svg width="32" height="30" viewBox="0 0 32 30" aria-hidden="true"><path d="M16 1.5 L31 28.5 H1 Z" fill="#f7b500" stroke="#c98a00" strokeLinejoin="round" />
            <rect x="14.5" y="10" width="3" height="10" rx="1" fill="#000" /><circle cx="16" cy="24" r="1.8" fill="#000" /></svg>
          <p role="alert">{setupOnly ? 'This sends the changed setup data (cold restart, redundancy, hardware alarms, time sync) to the controller.' : 'WARNING: Performing a Total download may affect the control of your process.'}</p>
        </div>
        {!setupOnly && <p>You should ensure that all safety precautions have been followed before downloading and that the desired options are checked below.
          Note that downloading will distribute some set-up data to all workstations.</p>}
        <div className="cdl-target">{setupOnly ? <>This will download the changed setup data of <b>&apos;{controller}&apos;</b>. I/O and control modules are not downloaded.</> : <>This will download <b>&apos;{controller ?? 'Control Network'}&apos;</b> and any subordinate objects.</>}</div>
        {!setupOnly && <fieldset className="w10-group cdl-options"><legend>Download Options</legend>
          <label className="w10-check w10-check-tight"><input type="checkbox" aria-label="Verify the configuration" checked={verify} onChange={e => setVerify(e.target.checked)} />
            <span>Verify the configuration</span></label>
        </fieldset>}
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
