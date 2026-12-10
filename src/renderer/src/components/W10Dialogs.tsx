import { useState, type ReactNode } from 'react'
import { SimulatorDialog } from './SimulatorDialog'
import { useStore } from '../engine/store'
import { browseDeviceTags } from '../engine/course7009M2'

// Windows 10 dialog pieces of DeltaV Explorer as pictured in Course 7009 Module 2 (slides 71-105).

/** Explorer's Modified format (slide 93): "Aug 27 2018 8:49:35 AM". */
export const fmtModified = (t: number | undefined): string => t === undefined ? '' :
  new Date(t).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' })
    .replace(/,/g, '').replace(/\u202f/g, ' ')

export interface W10Button { label: ReactNode; onClick: () => void; isDefault?: boolean; disabled?: boolean }

/** A Windows message box: "Exploring DeltaV" title, icon, text, and a grey button band (slides 76, 81, 92). */
export function W10MessageBox({ title = 'Exploring DeltaV', icon, children, buttons, error, onClose }: {
  title?: string; icon: 'question' | 'warning'; children: ReactNode; buttons: W10Button[]; error?: string | null; onClose: () => void
}): JSX.Element {
  return (
    <SimulatorDialog className="module-download-dialog w10-sheet w10-msgbox" label={title} onClose={onClose}>
      <div className="w10-msg">
        {icon === 'question'
          ? <span className="w10-msg-icon" aria-hidden="true">?</span>
          : <svg className="w10-msg-warn" width="32" height="30" viewBox="0 0 32 30" aria-hidden="true">
            <path d="M16 1.5 L31 28.5 H1 Z" fill="#fcd116" stroke="#d6a800" strokeLinejoin="round" />
            <rect x="14.5" y="10" width="3" height="10" rx="1" fill="#000" /><circle cx="16" cy="24" r="1.8" fill="#000" /></svg>}
        <div className="w10-msg-text">{children}</div>
      </div>
      {error && <p role="alert" className="w10-error w10-msg-error">{error}</p>}
      <div className="w10-msg-buttons">
        {buttons.map((b, i) => (
          <button key={i} type="button" className={'w10-btn' + (b.isDefault ? ' w10-default' : '')} autoFocus={b.isDefault} disabled={b.disabled} onClick={b.onClick}>{b.label}</button>
        ))}
      </div>
    </SimulatorDialog>
  )
}

/** Explorer's way of refusing an entry: a warning message box with OK. */
export function W10ErrorBox({ error, onClose }: { error: string; onClose: () => void }): JSX.Element {
  return <W10MessageBox icon="warning" onClose={onClose} buttons={[{ label: 'OK', onClick: onClose, isDefault: true }]}>
    <p role="alert">{error}</p>
  </W10MessageBox>
}

/** A small Windows list picker (Browse... for an area, Assign Now... for a controller). */
export function W10PickDialog({ title, prompt, label, options, value, empty, onPick, onClose }: {
  title: string; prompt: string; label: string; options: string[]; value: string; empty?: string; onPick: (v: string) => string | null | void; onClose: () => void
}): JSX.Element {
  const [picked, setPicked] = useState(options.includes(value) ? value : options[0] ?? '')
  const [error, setError] = useState<string | null>(null)
  const ok = (): void => {
    if (!picked) return
    const err = onPick(picked)
    if (err) { setError(err); return }
    onClose()
  }
  return (
    <SimulatorDialog className="module-download-dialog w10-sheet w10-child" label={title} onClose={onClose}>
      <div className="w10-tb">
        <label htmlFor="w10-pick">{prompt}</label>
        <select id="w10-pick" aria-label={label} size={6} value={picked} onChange={e => { setPicked(e.target.value); setError(null) }} onDoubleClick={ok}>
          {options.map(o => <option key={o} value={o}>{o}</option>)}
        </select>
      </div>
      {!options.length && empty && <p className="w10-error">{empty}</p>}
      {error && <p role="alert" className="w10-error">{error}</p>}
      <div className="w10-buttons">
        <button type="button" className="w10-btn" disabled={!picked} onClick={ok}>OK</button>
        <button type="button" className="w10-btn" onClick={onClose}>Cancel</button>
      </div>
    </SimulatorDialog>
  )
}

/** DeltaV Explorer Help: a topic title, a short introduction and one entry per field. */
export function W10HelpDialog({ title, intro, items, onClose }: { title: string; intro: string; items: [string, string][]; onClose: () => void }): JSX.Element {
  return (
    <SimulatorDialog className="module-download-dialog w10-sheet w10-child w10-help" label="DeltaV Explorer Help" onClose={onClose}>
      <h3 className="w10-help-title">{title}</h3>
      <p>{intro}</p>
      <dl className="w10-help-list">
        {items.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
      </dl>
      <div className="w10-buttons"><button type="button" className="w10-btn" onClick={onClose}>Close</button></div>
    </SimulatorDialog>
  )
}

/** Device Tag > Browse...: Look in Unassigned I/O References (I/O parameters no channel carries yet) or All Device Tags. */
export function BrowseDeviceTagDialog({ onPick, onClose }: { onPick: (tag: string) => void; onClose: () => void }): JSX.Element {
  const hw = useStore(s => s.hardware)
  const [lookIn, setLookIn] = useState<'unassigned' | 'all'>('unassigned')
  const [picked, setPicked] = useState<string | null>(null)
  const rows = browseDeviceTags(hw, lookIn)
  const choose = (tag: string | null): void => { if (tag) { onPick(tag); onClose() } }
  return (
    <SimulatorDialog className="module-download-dialog w10-sheet w10-child w10-browse" label="Browse" onClose={onClose}>
      <label className="w10-lr w10-lookin"><span>Look in:</span>
        <select aria-label="Look in" value={lookIn} onChange={e => { setLookIn(e.target.value as 'unassigned' | 'all'); setPicked(null) }}>
          <option value="unassigned">Unassigned I/O References</option>
          <option value="all">All Device Tags</option>
        </select></label>
      <div className="w10-listbox">
        <table className="w10-list" aria-label="Device Tags">
          <thead><tr><th>Name</th><th>Channel</th></tr></thead>
          <tbody>
            {rows.map(r => (
              <tr key={`${r.name}|${r.channel}`} className={picked === r.name ? 'sel' : ''}
                onClick={() => setPicked(r.name)} onDoubleClick={() => choose(r.name)}>
                <td>{r.name}</td><td>{r.channel}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="w10-buttons">
        <button type="button" className="w10-btn" disabled={!picked} onClick={() => choose(picked)}>OK</button>
        <button type="button" className="w10-btn" onClick={onClose}>Cancel</button>
      </div>
    </SimulatorDialog>
  )
}

/** The DeltaV robot of the Auto-Sense Cards and Download windows (slides 76 and 101), optionally saying "Complete". */
export function DvRobot({ bubble }: { bubble?: string }): JSX.Element {
  return (
    <svg className="dv-robot" width={bubble ? 236 : 128} height="104" viewBox={`0 0 ${bubble ? 236 : 128} 104`} aria-hidden="true">
      <defs>
        <linearGradient id="dvr-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#4a4f55" /><stop offset="1" stopColor="#1f2226" /></linearGradient>
        <linearGradient id="dvr-metal" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#8b9096" /><stop offset=".45" stopColor="#e6e8ea" /><stop offset="1" stopColor="#7c8187" /></linearGradient>
      </defs>
      <rect width={bubble ? 236 : 128} height="104" fill="url(#dvr-bg)" />
      <ellipse cx="64" cy="20" rx="24" ry="9" fill="#c0262c" />
      <circle cx="50" cy="15" r="5" fill="#e0353b" /><circle cx="64" cy="12" r="5" fill="#e0353b" /><circle cx="78" cy="15" r="5" fill="#e0353b" />
      <rect x="40" y="22" width="48" height="40" rx="10" fill="url(#dvr-metal)" />
      <circle cx="54" cy="40" r="9" fill="#fff" stroke="#555" /><circle cx="74" cy="40" r="9" fill="#fff" stroke="#555" />
      <circle cx="55" cy="41" r="3.6" fill="#111" /><circle cx="73" cy="41" r="3.6" fill="#111" />
      <rect x="54" y="53" width="20" height="4" rx="2" fill="#3a6b3a" />
      <rect x="57" y="62" width="14" height="8" fill="#6d7278" />
      <path d="M22 104 V84 Q22 72 38 72 H90 Q106 72 106 84 V104 Z" fill="url(#dvr-metal)" />
      {bubble && <>
        <path d="M128 40 Q128 26 146 26 H214 Q230 26 230 40 Q230 54 214 54 H146 L134 62 L138 52 Q128 50 128 40 Z" fill="#fff" stroke="#999" />
        <text x="180" y="44" textAnchor="middle" fontSize="13" fontFamily="Segoe UI, sans-serif" fill="#000">{bubble}</text>
      </>}
    </svg>
  )
}
