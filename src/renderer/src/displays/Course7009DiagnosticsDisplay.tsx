import { useEffect, useState, type ReactNode } from 'react'
import { useStore } from '../engine/store'
import { useUi } from '../ui/uiStore'
import { useLibrary } from '../engine/libraryStore'
import { DvIcon, TreeRow } from '../components/LibraryExplorer'
import { charmFunctionalityLabel, ciocCharmsOn, ciocOnController, controllerIsDown, type CiocNode, type Controller } from '../engine/hardware'
import { CARD_TYPE_LABEL, CHANNEL_TYPE_LABEL, charmSlotName, controllerMacAddress } from '../engine/course7009M2'
import { downloadedColdRestartMinutes } from '../engine/course7009M5'

// Course 7009 Module 2, Workshop – Download Control Network, Steps 3-4 (slide 105): the DeltaV Diagnostics application.

type Integrity = 'GOOD' | 'BAD' | 'N/A'
const CONTROLLER_PARTS = ['Communications', 'I/O', 'Assigned I/O', 'Assigned Wireless I/O', 'Assigned Modules', 'Restart'] as const
type ControllerPart = (typeof CONTROLLER_PARTS)[number]
type Sel =
  | { k: 'system' } | { k: 'decom' } | { k: 'ctlnet' } | { k: 'ws' } | { k: 'ionet' }
  | { k: 'ctlr'; tag: string } | { k: 'part'; tag: string; part: ControllerPart } | { k: 'card'; id: string }
  | { k: 'cioc'; tag: string } | { k: 'other'; name: string }

const pad = (n: number): string => String(n).padStart(2, '0')
/** Diagnostics shows times like 7/19/2018 1:52:38 PM. */
export const fmtDiagTime = (t: number): string => {
  const d = new Date(t)
  return `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()} ${d.getHours() % 12 || 12}:${pad(d.getMinutes())}:${pad(d.getSeconds())} ${d.getHours() < 12 ? 'AM' : 'PM'}`
}

/** Overall integrity of a controller: BAD while it is not communicating or has no configuration (never downloaded). */
export function controllerIntegrity(c: Controller): { integrity: Integrity; reason: string } {
  if (controllerIsDown(c)) return { integrity: 'BAD', reason: 'Not communicating' }
  if (c.downloadedConfig === undefined) return { integrity: 'BAD', reason: 'No configuration: a total download is required' }
  return { integrity: 'GOOD', reason: '' }
}

const ciocIntegrity = (ci: CiocNode): Integrity => (ci.downloadedConfig === undefined ? 'BAD' : 'GOOD')

function Grid({ columns, rows, empty }: { columns: string[]; rows: { key: string; cells: ReactNode[]; onOpen?: () => void }[]; empty?: string }): JSX.Element {
  return <table className="dvx-details" role="grid">
    <thead><tr>{columns.map(c => <th key={c} scope="col">{c}</th>)}</tr></thead>
    <tbody>
      {rows.length === 0 && <tr><td className="dvx-empty" colSpan={columns.length}>{empty ?? 'No items.'}</td></tr>}
      {rows.map(r => <tr key={r.key} onDoubleClick={r.onOpen}>{r.cells.map((c, i) => <td key={i} className={c === 'BAD' ? 'dvdiag-bad' : undefined}>{c}</td>)}</tr>)}
    </tbody>
  </table>
}

const named = (icon: ReactNode, name: string): ReactNode => <span className="dvx-name">{icon}<span>{name}</span></span>

export function Course7009DiagnosticsDisplay(): JSX.Element {
  const hw = useStore(s => s.hardware)
  const modMap = useStore(s => s.modules)
  const events = useStore(s => s.eventLog)
  const assignments = useLibrary(s => s.assignments)
  const [launchedAt] = useState(() => useStore.getState().time)
  const [sel, setSel] = useState<Sel>({ k: 'ctlnet' })
  const [open, setOpen] = useState<Record<string, boolean>>({ system: true, ctlnet: true, ionet: true })
  useEffect(() => { useStore.getState().logEvent('DIAGNOSTIC', 'DeltaV Diagnostics', 'DeltaV Diagnostics launched') }, [])

  const controllers = Object.values(hw.controllers).filter(c => c.commissioned).sort((a, b) => a.tag.localeCompare(b.tag))
  const decommissioned = Object.values(hw.controllers).filter(c => !c.commissioned)
  const ciocs = Object.values(hw.ciocs ?? {}).filter(ci => ci.commissioned)
  const decomCiocs = Object.values(hw.ciocs ?? {}).filter(ci => !ci.commissioned)
  const wsDownloadAt = [...events].reverse().find(e => e.tag === 'Control Network' && /^Control Network download complete/.test(e.description))?.time
  const cardsOf = (tag: string) => Object.values(hw.traditionalCards ?? {}).filter(card => card.controllerTag === tag && !card.charm && !card.serial && !card.fieldbus).sort((a, b) => a.slot - b.slot)
  const toggle = (k: string): void => setOpen(o => ({ ...o, [k]: !o[k] }))
  const is = (s: Sel): boolean => JSON.stringify(s) === JSON.stringify(sel)

  const nodeRow = (c: Controller): { key: string; cells: ReactNode[]; onOpen: () => void } => {
    const { integrity } = controllerIntegrity(c)
    const down = controllerIsDown(c)
    const sec = (ok: boolean): Integrity => (down ? 'BAD' : ok ? 'GOOD' : 'N/A')
    return {
      key: c.tag,
      cells: [named(<DvIcon kind="controller" />, c.tag), 'DeltaV SX Controller', c.downloadedAt !== undefined ? fmtDiagTime(c.downloadedAt) : '',
        integrity, down ? 'BAD' : 'GOOD', down ? 'BAD' : 'GOOD', sec(c.networkRedundant), down ? 'BAD' : 'GOOD', sec(c.redundant && c.secondary !== 'FAILED')],
      onOpen: () => { setSel({ k: 'ctlr', tag: c.tag }); setOpen(o => ({ ...o, [`ctlr:${c.tag}`]: true })) }
    }
  }

  const contents = (): { title: string; body: JSX.Element } => {
    switch (sel.k) {
      case 'system':
        return { title: 'DeltaV System', body: <Grid columns={['Name', 'Type']} rows={[
          { key: 'decom', cells: [named(<DvIcon kind="decom" />, 'Decommissioned Nodes'), 'Decommissioned Nodes'], onOpen: () => setSel({ k: 'decom' }) },
          { key: 'ctlnet', cells: [named(<DvIcon kind="ctlnet" />, 'Control Network'), 'Control Network'], onOpen: () => setSel({ k: 'ctlnet' }) },
          { key: 'ionet', cells: [named(<DvIcon kind="ionet" />, 'I/O Network'), 'I/O Network'], onOpen: () => setSel({ k: 'ionet' }) }
        ]} /> }
      case 'decom':
        return { title: 'Decommissioned Nodes', body: <Grid columns={['Node Name', 'Type', 'MAC Address']} empty="No decommissioned nodes." rows={[
          ...decommissioned.map(c => ({ key: c.tag, cells: [named(<DvIcon kind="controller" />, c.tag), 'Controller', controllerMacAddress(c.tag)] })),
          ...decomCiocs.map(ci => ({ key: ci.tag, cells: [named(<DvIcon kind="cioc" />, ci.tag), 'CHARMs I/O Card', ''] }))
        ]} /> }
      case 'ctlnet':
        return { title: 'Control Network', body: <Grid columns={['Node Name', 'Model', 'DnId', 'OInteg', 'SInteg', 'PRI-OLInteg', 'SEC-OLInteg', 'PRI-OCInteg', 'SEC-OCInteg']} rows={[
          { key: 'PROPLUS', cells: [named(<DvIcon kind="workstation" />, 'PROPLUS'), 'DeltaV Workstation', wsDownloadAt !== undefined ? fmtDiagTime(wsDownloadAt) : '', 'GOOD', 'GOOD', 'GOOD', 'GOOD', 'GOOD', 'GOOD'], onOpen: () => setSel({ k: 'ws' }) },
          ...controllers.map(nodeRow)
        ]} /> }
      case 'ws':
        return { title: 'PROPLUS', body: <Grid columns={['Parameter', 'Value', 'Description']} rows={[
          { key: 'o', cells: ['OInteg', 'GOOD', 'Overall integrity of the node'] },
          { key: 'm', cells: ['Model', 'DeltaV Workstation', 'ProfessionalPLUS workstation'] },
          { key: 'd', cells: ['DnId', wsDownloadAt !== undefined ? fmtDiagTime(wsDownloadAt) : '', 'Time of the last download'] },
          { key: 'v', cells: ['SwRev', '14.3', 'DeltaV software revision'] }
        ]} /> }
      case 'ctlr': {
        const c = hw.controllers[sel.tag]
        if (!c) return { title: sel.tag, body: <Grid columns={['Parameter', 'Value']} rows={[]} empty="The controller no longer exists." /> }
        const { integrity, reason } = controllerIntegrity(c)
        const coldMin = downloadedColdRestartMinutes(c.tag)
        return { title: c.tag, body: <Grid columns={['Parameter', 'Value', 'Description']} rows={[
          { key: 'o', cells: ['OInteg', integrity, reason || 'Overall integrity of the node'] },
          { key: 's', cells: ['SInteg', controllerIsDown(c) ? 'BAD' : 'GOOD', 'SIS integrity (no SIS logic solvers on this controller)'] },
          { key: 'm', cells: ['Model', 'DeltaV SX Controller', 'Controller hardware'] },
          { key: 'v', cells: ['SwRev', '14.3', 'DeltaV software revision'] },
          { key: 'd', cells: ['DnId', c.downloadedAt !== undefined ? fmtDiagTime(c.downloadedAt) : 'None', 'Time of the last total download'] },
          { key: 'f', cells: ['FreTim', controllerIsDown(c) ? '' : `${Math.max(0, 100 - c.cpuLoadPct).toFixed(0)} %`, 'Free processor time'] },
          { key: 'r', cells: ['Redundant', c.redundant ? `Yes (secondary ${c.secondary})` : 'No', 'Redundant controller pair'] },
          { key: 'n', cells: ['NetRedundant', c.networkRedundant ? 'Yes' : 'No', 'Secondary control network in use'] },
          { key: 'c', cells: ['ColdRestart', coldMin > 0 ? `Enabled (${coldMin} min)` : 'Disabled', 'Cold restart after a power loss'] }
        ]} /> }
      }
      case 'part': {
        const c = hw.controllers[sel.tag]
        if (sel.part === 'I/O') {
          return { title: 'I/O', body: <Grid columns={['Card', 'Type', 'Integrity', 'Enabled channels']} empty="No I/O cards." rows={cardsOf(sel.tag).map(card => ({
            key: card.id,
            cells: [named(<DvIcon kind="iocard" />, `C${pad(card.slot)}`), CARD_TYPE_LABEL[card.type], c && !controllerIsDown(c) ? 'GOOD' : 'BAD', String(card.channels.filter(ch => ch.enabled).length)],
            onOpen: () => setSel({ k: 'card', id: card.id })
          }))} /> }
        }
        if (sel.part === 'Assigned I/O') {
          return { title: 'Assigned I/O', body: <Grid columns={['Node Name', 'Model', 'Integrity', 'Enabled CHARMs']} empty="No CIOCs are assigned to this controller." rows={ciocs.filter(ci => ciocOnController(ci, sel.tag)).map(ci => ({
            key: ci.tag, cells: [named(<DvIcon kind="cioc" />, ci.tag), 'CHARMs I/O Card', ciocIntegrity(ci), String(ciocCharmsOn(ci, sel.tag).filter(ch => ch.enabled).length)],
            onOpen: () => setSel({ k: 'cioc', tag: ci.tag })
          }))} /> }
        }
        if (sel.part === 'Assigned Modules') {
          const modules = Object.entries(assignments).filter(([, ctl]) => ctl === sel.tag).map(([m]) => m).sort()
          const modOk = (m: string): boolean => !!c && !controllerIsDown(c) && (modMap[m] as { downloaded?: boolean } | undefined)?.downloaded !== false
          return { title: 'Assigned Modules', body: <Grid columns={['Module', 'Status']} empty="No modules are assigned to this controller yet." rows={modules.map(m => ({ key: m, cells: [m, modOk(m) ? 'GOOD' : 'BAD'] }))} /> }
        }
        return { title: sel.part, body: <Grid columns={['Parameter', 'Value']} rows={[]} empty="Not used in the Course 7009 workshops." /> }
      }
      case 'card': {
        const card = hw.traditionalCards?.[sel.id]
        if (!card) return { title: 'Card', body: <Grid columns={['Channel']} rows={[]} empty="The card no longer exists." /> }
        const ctl = hw.controllers[card.controllerTag]
        const cardGood = !!ctl && !controllerIsDown(ctl)
        return { title: `C${pad(card.slot)}`, body: <Grid columns={['Channel', 'Device Tag', 'Type', 'Status']} rows={card.channels.map(ch => ({
          key: String(ch.channel), cells: [named(<DvIcon kind="iochannel" />, `CH${pad(ch.channel)}`), ch.dst, CHANNEL_TYPE_LABEL[card.type], !ch.enabled ? 'Disabled' : cardGood ? 'GOOD' : 'BAD']
        }))} /> }
      }
      case 'ionet':
        return { title: 'I/O Network', body: <Grid columns={['Node Name', 'Model', 'OInteg', 'Assigned to']} empty="No commissioned CIOCs." rows={ciocs.map(ci => ({
          key: ci.tag, cells: [named(<DvIcon kind="cioc" />, ci.tag), 'CHARMs I/O Card', ciocIntegrity(ci), ci.assignedController ?? '<unassigned>'],
          onOpen: () => setSel({ k: 'cioc', tag: ci.tag })
        }))} /> }
      case 'cioc': {
        const ci = hw.ciocs?.[sel.tag]
        if (!ci) return { title: sel.tag, body: <Grid columns={['CHARM']} rows={[]} empty="The CIOC no longer exists." /> }
        return { title: ci.tag, body: <Grid columns={['CHARM', 'Device Tag', 'CHARM functionality', 'Status']} empty="Auto-sense the CHARMs first." rows={ci.charms.map(ch => ({
          key: String(ch.slot),
          cells: [named(<DvIcon kind="charm" />, charmSlotName(ch.slot)), ch.dst, charmFunctionalityLabel(ch.functionality),
            !ch.enabled ? 'Disabled' : ciocIntegrity(ci) === 'GOOD' ? 'GOOD' : 'BAD']
        }))} /> }
      }
      case 'other':
        return { title: sel.name, body: <Grid columns={['Node Name']} rows={[]} empty="No nodes." /> }
    }
  }

  const history = [
    ...(wsDownloadAt !== undefined ? [{ t: wsDownloadAt, line: 'PROPLUS  GOOD' }] : []),
    ...controllers.map(c => {
      const { integrity } = controllerIntegrity(c)
      return { t: integrity === 'GOOD' ? c.downloadedAt ?? launchedAt : launchedAt, line: `${c.tag}  ${integrity}` }
    })
  ].sort((a, b) => a.t - b.t)

  const { title, body } = contents()
  return (
    <div className="display dvdiag" role="group" aria-label="Diagnostics - DeltaV">
      <div className="dvdiag-title">
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><rect x="0.5" y="2.5" width="15" height="11" fill="#1d1d1d" stroke="#555" />
          <path d="M2,10 L5,6 L7,9 L10,4 L14,8" fill="none" stroke="#f2d13a" strokeWidth="1.4" /></svg>
        <span>Diagnostics - DeltaV</span>
        <button type="button" className="dvdiag-close" aria-label="Close Diagnostics" title="Close" onClick={() => useUi.getState().navigate('explorer')}>✕</button>
      </div>
      <div className="dvx-menubar" role="menubar" aria-label="Diagnostics menu">
        {['File', 'Options', 'View', 'Tools', 'Help'].map(m => <span key={m} role="menuitem" aria-disabled="true" className="dvx-menu-btn" title="Not used in the Course 7009 workshops">{m}</span>)}
      </div>
      <div className="dvx-toolbar">
        <div className="dvx-address" aria-label="Current container"><DvIcon kind="ctlnet" /><span>{title}</span><span className="dvx-address-arrow">▾</span></div>
      </div>
      <div className="dvdiag-panes">
        <div className="dvx-tree" role="tree" aria-label="Diagnostics">
          <TreeRow depth={0} open={open.system} onToggle={() => toggle('system')} selected={is({ k: 'system' })} icon={<DvIcon kind="database" />} label={<span>DeltaV System</span>} onClick={() => setSel({ k: 'system' })}>
            <TreeRow depth={1} selected={is({ k: 'decom' })} icon={<DvIcon kind="decom" />} label={<span>Decommissioned Nodes</span>} onClick={() => setSel({ k: 'decom' })} />
            <TreeRow depth={1} open={open.ctlnet} onToggle={() => toggle('ctlnet')} selected={is({ k: 'ctlnet' })} icon={<DvIcon kind="ctlnet" />} label={<span>Control Network</span>}
              onClick={() => setSel({ k: 'ctlnet' })} dataAttr={{ 'data-diag-ctlnet': '' }}>
              <TreeRow depth={2} selected={is({ k: 'ws' })} icon={<DvIcon kind="workstation" />} label={<span>PROPLUS</span>} onClick={() => setSel({ k: 'ws' })} />
              {controllers.map(c => <TreeRow key={c.tag} depth={2} open={!!open[`ctlr:${c.tag}`]} onToggle={() => toggle(`ctlr:${c.tag}`)} selected={is({ k: 'ctlr', tag: c.tag })}
                icon={<DvIcon kind="controller" />} label={<span>{c.tag}</span>} sub={controllerIntegrity(c).reason || 'GOOD'} onClick={() => setSel({ k: 'ctlr', tag: c.tag })}
                dataAttr={{ 'data-diag-controller': c.tag }}>
                {CONTROLLER_PARTS.map(part => <TreeRow key={part} depth={3} open={part === 'I/O' ? !!open[`io:${c.tag}`] : undefined}
                  onToggle={part === 'I/O' ? () => toggle(`io:${c.tag}`) : undefined} selected={is({ k: 'part', tag: c.tag, part })}
                  icon={<DvIcon kind={part === 'I/O' || part === 'Assigned I/O' || part === 'Assigned Wireless I/O' ? 'io' : part === 'Assigned Modules' ? 'assignedmods' : 'item'} />}
                  label={<span>{part}</span>} onClick={() => setSel({ k: 'part', tag: c.tag, part })}>
                  {part === 'I/O' && cardsOf(c.tag).map(card => <TreeRow key={card.id} depth={4} selected={is({ k: 'card', id: card.id })} icon={<DvIcon kind="iocard" />}
                    label={<span>{`C${pad(card.slot)}`}</span>} onClick={() => setSel({ k: 'card', id: card.id })} />)}
                </TreeRow>)}
              </TreeRow>)}
            </TreeRow>
            <TreeRow depth={1} open={open.ionet} onToggle={() => toggle('ionet')} selected={is({ k: 'ionet' })} icon={<DvIcon kind="ionet" />} label={<span>I/O Network</span>} onClick={() => setSel({ k: 'ionet' })}>
              {ciocs.map(ci => <TreeRow key={ci.tag} depth={2} selected={is({ k: 'cioc', tag: ci.tag })} icon={<DvIcon kind="cioc" />} label={<span>{ci.tag}</span>} onClick={() => setSel({ k: 'cioc', tag: ci.tag })} />)}
            </TreeRow>
            {['Wireless I/O Network', 'SIS Network', 'CHARMs SIS Network'].map(name => <TreeRow key={name} depth={1} selected={is({ k: 'other', name })} icon={<DvIcon kind="network" />}
              label={<span>{name}</span>} onClick={() => setSel({ k: 'other', name })} />)}
          </TreeRow>
        </div>
        <div className="dvdiag-right">
          <div className="dvdiag-contents">
            <div className="dvx-pane-head">Contents of &apos;{title}&apos;</div>
            <div className="dvx-detail-body" data-diag-contents={title}>{body}</div>
          </div>
          <div className="dvdiag-history">
            <div className="dvx-pane-head">Integrity History</div>
            <div className="dvdiag-history-body" role="log" aria-label="Integrity History">
              {history.map((h, i) => <div key={i}>{fmtDiagTime(h.t)}  {h.line}</div>)}
            </div>
          </div>
        </div>
      </div>
      <div className="dvx-status"><span>For Help, press F1</span><span>NUM</span></div>
    </div>
  )
}
