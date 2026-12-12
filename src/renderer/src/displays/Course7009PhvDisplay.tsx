import { useEffect, useMemo, useState } from 'react'
import { useStore } from '../engine/store'
import { useUi } from '../ui/uiStore'
import { SimulatorDialog } from '../components/SimulatorDialog'
import { ErrorBox } from './Course7009ControlStudio'
import {
  browseHistorianPenPaths7009, readLivePenValue7009, savePhvChart7009,
  useCourse7009M9, type PhvChartConfig, type PhvPenConfig
} from '../engine/course7009M9'

// Course 7009 Module 9 (Continuous Historian & Process History View, PDF pp. 390–395):
// Authentic DeltaV v15 Process History View:
// - File > New > Chart (and New Chart toolbar button) -> Configure Chart (Slide 393)
// - Double-click a pen in Configure Chart -> Configure Trend with Show Statistics (Min, Max, Time Average) (Slide 394)
// - Multi-pen chart + live statistics legend table (Slide 395)

const PEN_PALETTE = ['#38bdf8', '#facc15', '#4ade80', '#f472b6', '#fb923c', '#c084fc', '#2dd4bf', '#f87171']

export function Course7009PhvDisplay(): JSX.Element {
  const state = useStore()
  const m9 = useCourse7009M9()
  const trendFocusTag = useUi(s => s.trendFocusTag)
  const clearTrendFocus = useUi(s => s.clearTrendFocus)

  const [menu, setMenu] = useState<string | null>(null)
  const [windowSec, setWindowSec] = useState(120)
  const [cfgModal, setCfgModal] = useState<{ mode: 'new' | 'edit'; chart?: PhvChartConfig } | null>(null)

  useEffect(() => {
    useStore.getState().logEvent('DIAGNOSTIC', 'Process History View', 'Process History View launched')
  }, [])

  // Support launching Real-Time Trend directly from a module faceplate (Module 7 & Slide 391 Note 2)
  useEffect(() => {
    if (!trendFocusTag) return
    const mod = useStore.getState().modules[trendFocusTag]
    if (mod?.type === 'PID') {
      savePhvChart7009({
        title: `${trendFocusTag} Real-Time Trend`,
        subtitle: mod.description,
        pens: [
          { path: `${trendFocusTag}/PID1/PV.CV`, color: PEN_PALETTE[0], showStats: true, showMin: true, showMax: true, showAvg: true },
          { path: `${trendFocusTag}/PID1/SP.CV`, color: PEN_PALETTE[1], showStats: false, showMin: false, showMax: false, showAvg: false },
          { path: `${trendFocusTag}/PID1/OUT.CV`, color: PEN_PALETTE[2], showStats: false, showMin: false, showMax: false, showAvg: false }
        ]
      })
    }
    clearTrendFocus()
  }, [trendFocusTag, clearTrendFocus])

  useEffect(() => {
    if (!menu) return
    const close = (): void => setMenu(null)
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [menu])

  const activeChart = m9.phvCharts.find(c => c.id === m9.activePhvChartId) ?? m9.phvCharts[0] ?? null

  const mergedSamples = useMemo(() => {
    if (m9.historianSamples.length > 0) return m9.historianSamples
    // Fallback to runtime trend buffer if Continuous Historian has not been downloaded yet
    return state.trend.map(pt => {
      const vals: Record<string, number> = {}
      for (const [k, v] of Object.entries(pt.values)) {
        const dot = k.lastIndexOf('.')
        if (dot > 0) {
          const tag = k.slice(0, dot)
          const fld = k.slice(dot + 1)
          const mod = state.modules[tag]
          if (mod?.type === 'PID') vals[`${tag}/PID1/${fld}.CV`] = v
          else if (mod?.type === 'AI') vals[`${tag}/AI1/${fld}.CV`] = v
        }
      }
      return { t: pt.t, values: vals }
    })
  }, [m9.historianSamples, state.trend, state.modules])

  const nowT = mergedSamples.length ? mergedSamples[mergedSamples.length - 1].t : state.time
  const fromT = nowT - windowSec * 1000
  const visible = mergedSamples.filter(smp => smp.t >= fromT)

  const W = 960
  const H = 310
  const PAD_L = 48
  const PAD_R = 18
  const PAD_T = 16
  const PAD_B = 26
  const plotW = W - PAD_L - PAD_R
  const plotH = H - PAD_T - PAD_B

  return (
    <div className="display phv-7009" data-phv-7009 style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#e5e9f0', color: '#111827', fontFamily: 'Segoe UI, Tahoma, sans-serif' }}>
      {/* Title Bar */}
      <div style={{ background: '#1e3a5f', color: '#ffffff', padding: '4px 10px', fontSize: 12, fontWeight: 700, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span>Process History View - [{activeChart ? `${activeChart.id}${activeChart.title ? ` (${activeChart.title})` : ''}` : 'No Chart Open'}]</span>
        <span style={{ fontSize: 11, fontWeight: 400, opacity: 0.9 }}>
          Continuous Historian: {m9.historianDownloaded && m9.historianEnabled ? `Active (${m9.historianAreas.join(', ') || 'No areas'})` : 'Not Downloaded'}
        </span>
      </div>

      {/* Menu Bar */}
      <div className="dvx-menubar" role="menubar" style={{ background: '#f3f4f6', borderBottom: '1px solid #cbd5e1' }} onMouseDown={e => e.stopPropagation()}>
        <div className="dvx-menu">
          <button role="menuitem" className={'dvx-menu-btn' + (menu === 'File' ? ' open' : '')} onClick={() => setMenu(m => (m === 'File' ? null : 'File'))}>
            <u>F</u>ile
          </button>
          {menu === 'File' && (
            <div className="ctx-menu dvx-dropdown" role="menu" aria-label="File menu">
              <button role="menuitem" className="ctx-item" onClick={() => { setMenu(null); setCfgModal({ mode: 'new' }) }}>
                New ▸ Chart...
              </button>
              <button role="menuitem" className="ctx-item" disabled={!activeChart} onClick={() => { setMenu(null); if (activeChart) setCfgModal({ mode: 'edit', chart: activeChart }) }}>
                Configure Chart...
              </button>
            </div>
          )}
        </div>
        <div className="dvx-menu">
          <button role="menuitem" className={'dvx-menu-btn' + (menu === 'Chart' ? ' open' : '')} onClick={() => setMenu(m => (m === 'Chart' ? null : 'Chart'))}>
            <u>C</u>hart
          </button>
          {menu === 'Chart' && (
            <div className="ctx-menu dvx-dropdown" role="menu" aria-label="Chart menu">
              <button role="menuitem" className="ctx-item" disabled={!activeChart} onClick={() => { setMenu(null); if (activeChart) setCfgModal({ mode: 'edit', chart: activeChart }) }}>
                Configure Chart...
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Toolbar */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 10px', background: '#eef2f6', borderBottom: '1px solid #cbd5e1', fontSize: 12 }}>
        <button type="button" className="tbtn sm" aria-label="New Chart" onClick={() => setCfgModal({ mode: 'new' })}>
          + New Chart
        </button>
        <button type="button" className="tbtn sm" aria-label="Configure Chart" disabled={!activeChart} onClick={() => activeChart && setCfgModal({ mode: 'edit', chart: activeChart })}>
          Configure Chart...
        </button>
        <span style={{ borderLeft: '1px solid #cbd5e1', height: 18 }} />
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          Time Span:
          <select aria-label="PHV Time Span" value={windowSec} onChange={e => setWindowSec(Number(e.target.value))}>
            <option value={60}>1 minute</option>
            <option value={120}>2 minutes</option>
            <option value={300}>5 minutes</option>
            <option value={900}>15 minutes</option>
          </select>
        </label>
        {m9.phvCharts.length > 1 && (
          <div style={{ display: 'flex', gap: 4, marginLeft: 8 }}>
            {m9.phvCharts.map(c => (
              <button
                key={c.id}
                type="button"
                className={'tbtn sm' + (activeChart?.id === c.id ? ' active' : '')}
                onClick={() => useCourse7009M9.setState({ activePhvChartId: c.id })}
              >
                {c.id}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Main Chart & Statistics Table */}
      {!activeChart ? (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: '#475569', gap: 10 }}>
          <div style={{ fontSize: 14, fontWeight: 600 }}>No chart is currently open in Process History View.</div>
          <div style={{ fontSize: 12 }}>Choose <b>File &gt; New &gt; Chart...</b> or click <b>+ New Chart</b> to configure a historical trend chart.</div>
          <button type="button" className="tbtn" onClick={() => setCfgModal({ mode: 'new' })}>Create New Chart...</button>
        </div>
      ) : (
        <div style={{ flex: 1, overflow: 'auto', padding: '8px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
          {activeChart.title && (
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontWeight: 700, fontSize: 14, color: '#0f172a' }}>{activeChart.title}</div>
              {activeChart.subtitle && <div style={{ fontSize: 11, color: '#475569' }}>{activeChart.subtitle}</div>}
            </div>
          )}

          <svg width={W} height={H} style={{ background: '#0f172a', border: '1px solid #334155', borderRadius: 3, alignSelf: 'center', flexShrink: 0 }}>
            {[0, 25, 50, 75, 100].map(pct => {
              const y = PAD_T + (1 - pct / 100) * plotH
              return (
                <g key={pct}>
                  <line x1={PAD_L} x2={W - PAD_R} y1={y} y2={y} stroke="#1e293b" strokeWidth={1} />
                  <text x={PAD_L - 6} y={y + 3} fill="#94a3b8" fontSize={9} textAnchor="end">{pct}%</text>
                </g>
              )
            })}
            {[0, 0.25, 0.5, 0.75, 1].map(f => {
              const x = PAD_L + f * plotW
              const secsAgo = Math.round(windowSec * (1 - f))
              return (
                <g key={f}>
                  <line x1={x} x2={x} y1={PAD_T} y2={H - PAD_B} stroke="#1e293b" strokeWidth={1} />
                  <text x={x} y={H - PAD_B + 15} fill="#94a3b8" fontSize={9} textAnchor="middle">
                    {secsAgo === 0 ? 'Now' : `-${secsAgo}s`}
                  </text>
                </g>
              )
            })}

            {activeChart.pens.map((pen, idx) => {
              const live = readLivePenValue7009(state, pen.path)
              const span = live.max - live.min || 1
              const pts = visible.length > 1
                ? visible.map(smp => {
                    const x = PAD_L + Math.max(0, Math.min(1, (smp.t - fromT) / (windowSec * 1000))) * plotW
                    const val = smp.values[pen.path] ?? live.value
                    const frac = Math.max(0, Math.min(1, (val - live.min) / span))
                    const y = PAD_T + (1 - frac) * plotH
                    return `${x.toFixed(1)},${y.toFixed(1)}`
                  }).join(' ')
                : `${PAD_L},${(PAD_T + (1 - Math.max(0, Math.min(1, (live.value - live.min) / span))) * plotH).toFixed(1)} ${W - PAD_R},${(PAD_T + (1 - Math.max(0, Math.min(1, (live.value - live.min) / span))) * plotH).toFixed(1)}`
              return (
                <polyline
                  key={pen.path}
                  data-phv-pen={pen.path}
                  points={pts}
                  fill="none"
                  stroke={pen.color || PEN_PALETTE[idx % PEN_PALETTE.length]}
                  strokeWidth={1.8}
                />
              )
            })}
          </svg>

          {/* Bottom Legend & Statistics Table (Slide 395) */}
          <div style={{ background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: 3, overflow: 'auto' }}>
            <table className="exp-table" aria-label="PHV Trend Legend" style={{ width: '100%', fontSize: 11 }}>
              <thead>
                <tr style={{ background: '#f1f5f9' }}>
                  <th style={{ width: 28 }}>Pen</th>
                  <th>Parameter Reference</th>
                  <th>Descriptor</th>
                  <th>Value</th>
                  <th>Units</th>
                  <th>Maximum</th>
                  <th>Minimum</th>
                  <th>Time Average</th>
                </tr>
              </thead>
              <tbody>
                {activeChart.pens.map((pen, idx) => {
                  const live = readLivePenValue7009(state, pen.path)
                  const series = visible.map(s => s.values[pen.path]).filter((v): v is number => Number.isFinite(v))
                  const vals = series.length ? series : [live.value]
                  const minVal = Math.min(...vals)
                  const maxVal = Math.max(...vals)
                  const avgVal = vals.reduce((a, b) => a + b, 0) / vals.length
                  return (
                    <tr key={pen.path} data-phv-legend-row={pen.path}>
                      <td>
                        <span style={{ display: 'inline-block', width: 14, height: 10, background: pen.color || PEN_PALETTE[idx % PEN_PALETTE.length], border: '1px solid #334155' }} />
                      </td>
                      <td style={{ fontWeight: 600 }}>{pen.path}</td>
                      <td>{live.desc}</td>
                      <td style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>{live.value.toFixed(2)}</td>
                      <td>{live.unit}</td>
                      <td data-phv-max={pen.path}>{pen.showStats && pen.showMax ? maxVal.toFixed(2) : '—'}</td>
                      <td data-phv-min={pen.path}>{pen.showStats && pen.showMin ? minVal.toFixed(2) : '—'}</td>
                      <td data-phv-avg={pen.path}>{pen.showStats && pen.showAvg ? avgVal.toFixed(2) : '—'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {cfgModal && (
        <ConfigureChartDialog
          initial={cfgModal.chart}
          onClose={() => setCfgModal(null)}
        />
      )}
    </div>
  )
}

function ConfigureChartDialog({ initial, onClose }: { initial?: PhvChartConfig; onClose: () => void }): JSX.Element {
  const [title, setTitle] = useState(initial?.title ?? 'Tank 201 Cascade')
  const [subtitle, setSubtitle] = useState(initial?.subtitle ?? 'LIC-20X & FIC-20X')
  const [pens, setPens] = useState<PhvPenConfig[]>(initial?.pens ?? [])
  const [candidate, setCandidate] = useState('')
  const [selectedIdx, setSelectedIdx] = useState<number>(-1)
  const [editingIdx, setEditingIdx] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  const available = browseHistorianPenPaths7009()

  const addPen = (path: string): void => {
    const clean = path.trim().toUpperCase()
    if (!clean || pens.some(p => p.path === clean)) return
    setPens(cur => [
      ...cur,
      {
        path: clean,
        color: PEN_PALETTE[cur.length % PEN_PALETTE.length],
        showStats: false,
        showMin: true,
        showMax: true,
        showAvg: true
      }
    ])
    setError(null)
  }

  return (
    <SimulatorDialog className="module-download-dialog w10-sheet" label="Configure Chart" onClose={onClose}>
      <div className="w10-page" style={{ minWidth: 480 }}>
        <div className="w10-row" style={{ gap: 8 }}>
          <label className="w10-tb" style={{ flex: 1 }}>Chart Title:
            <input aria-label="Chart Title" value={title} onChange={e => setTitle(e.target.value)} />
          </label>
          <label className="w10-tb" style={{ flex: 1 }}>Subtitle:
            <input aria-label="Chart Subtitle" value={subtitle} onChange={e => setSubtitle(e.target.value)} />
          </label>
        </div>

        <fieldset className="w10-group" style={{ marginTop: 8 }}>
          <legend>Trends (double-click a Parameter Reference to Configure Trend / Statistics)</legend>
          <div className="w10-row" style={{ gap: 6, marginBottom: 6 }}>
            <select aria-label="Parameter Reference Browser" value={candidate} onChange={e => setCandidate(e.target.value)} style={{ flex: 1 }}>
              <option value="">-- Select Parameter Reference --</option>
              {available.map(p => <option key={p} value={p}>{p}</option>)}
            </select>
            <button type="button" className="w10-btn" aria-label="Add Trend Pen" onClick={() => { if (candidate) addPen(candidate) }}>
              Add
            </button>
          </div>

          <div style={{ border: '1px solid #94a3b8', background: '#fff', height: 150, overflow: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
              <thead>
                <tr style={{ background: '#e2e8f0', textAlign: 'left' }}>
                  <th style={{ padding: '3px 6px' }}>Color</th>
                  <th style={{ padding: '3px 6px' }}>Parameter Reference</th>
                  <th style={{ padding: '3px 6px' }}>Statistics</th>
                </tr>
              </thead>
              <tbody>
                {pens.map((p, idx) => (
                  <tr
                    key={p.path}
                    data-cfg-pen={p.path}
                    style={{ background: selectedIdx === idx ? '#dbeafe' : undefined, cursor: 'pointer' }}
                    onClick={() => setSelectedIdx(idx)}
                    onDoubleClick={() => setEditingIdx(idx)}
                  >
                    <td style={{ padding: '3px 6px' }}>
                      <span style={{ display: 'inline-block', width: 12, height: 10, background: p.color, border: '1px solid #334155' }} />
                    </td>
                    <td style={{ padding: '3px 6px', fontWeight: 600 }}>{p.path}</td>
                    <td style={{ padding: '3px 6px' }}>
                      {p.showStats ? [p.showMin && 'Min', p.showMax && 'Max', p.showAvg && 'Time Average'].filter(Boolean).join(', ') : 'Off'}
                    </td>
                  </tr>
                ))}
                {!pens.length && (
                  <tr><td colSpan={3} style={{ padding: 8, color: '#64748b' }}>No parameters added yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>

          <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
            <button type="button" className="w10-btn" disabled={selectedIdx < 0} onClick={() => selectedIdx >= 0 && setEditingIdx(selectedIdx)}>
              Configure Trend...
            </button>
            <button type="button" className="w10-btn" disabled={selectedIdx < 0} onClick={() => {
              if (selectedIdx >= 0) {
                setPens(cur => cur.filter((_, i) => i !== selectedIdx))
                setSelectedIdx(-1)
              }
            }}>
              Delete
            </button>
          </div>
        </fieldset>
      </div>

      <div className="w10-buttons">
        <button type="button" className="w10-btn w10-default" onClick={() => {
          const r = savePhvChart7009({ id: initial?.id, title, subtitle, pens })
          if ('error' in r) setError(r.error)
          else onClose()
        }}>OK</button>
        <button type="button" className="w10-btn" onClick={onClose}>Cancel</button>
      </div>

      {editingIdx !== null && pens[editingIdx] && (
        <ConfigureTrendDialog
          pen={pens[editingIdx]}
          onSave={updated => {
            setPens(cur => cur.map((item, i) => (i === editingIdx ? updated : item)))
            setEditingIdx(null)
          }}
          onClose={() => setEditingIdx(null)}
        />
      )}
      {error && <ErrorBox text={error} onClose={() => setError(null)} />}
    </SimulatorDialog>
  )
}

function ConfigureTrendDialog({ pen, onSave, onClose }: { pen: PhvPenConfig; onSave: (p: PhvPenConfig) => void; onClose: () => void }): JSX.Element {
  const [color, setColor] = useState(pen.color)
  const [showStats, setShowStats] = useState(pen.showStats)
  const [showMin, setShowMin] = useState(pen.showMin)
  const [showMax, setShowMax] = useState(pen.showMax)
  const [showAvg, setShowAvg] = useState(pen.showAvg)

  return (
    <SimulatorDialog className="module-download-dialog w10-sheet w10-child" label={`Configure Trend - ${pen.path}`} onClose={onClose}>
      <div className="w10-page" style={{ minWidth: 340 }}>
        <label className="w10-tb">Parameter Reference:
          <input aria-label="Trend Parameter Reference" disabled value={pen.path} />
        </label>
        <div style={{ marginTop: 8 }}>
          <div style={{ fontSize: 11, marginBottom: 4 }}>Line Color:</div>
          <div style={{ display: 'flex', gap: 6 }}>
            {PEN_PALETTE.map(c => (
              <button
                key={c}
                type="button"
                aria-label={`Pen color ${c}`}
                onClick={() => setColor(c)}
                style={{ width: 20, height: 18, background: c, border: color === c ? '2px solid #0f172a' : '1px solid #94a3b8', cursor: 'pointer' }}
              />
            ))}
          </div>
        </div>
        <fieldset className="w10-group" style={{ marginTop: 10 }}>
          <legend>Statistics</legend>
          <label className="w10-check">
            <input type="checkbox" aria-label="Show Statistics" checked={showStats} onChange={e => setShowStats(e.target.checked)} />
            <span>Show Statistics</span>
          </label>
          <div style={{ paddingLeft: 18, marginTop: 4, display: 'flex', flexDirection: 'column', gap: 4 }}>
            <label className="w10-check w10-check-tight">
              <input type="checkbox" aria-label="Show Min" disabled={!showStats} checked={showMin} onChange={e => setShowMin(e.target.checked)} />
              <span>Min</span>
            </label>
            <label className="w10-check w10-check-tight">
              <input type="checkbox" aria-label="Show Max" disabled={!showStats} checked={showMax} onChange={e => setShowMax(e.target.checked)} />
              <span>Max</span>
            </label>
            <label className="w10-check w10-check-tight">
              <input type="checkbox" aria-label="Show Time Average" disabled={!showStats} checked={showAvg} onChange={e => setShowAvg(e.target.checked)} />
              <span>Time Average</span>
            </label>
          </div>
        </fieldset>
      </div>
      <div className="w10-buttons">
        <button type="button" className="w10-btn w10-default" onClick={() => onSave({ ...pen, color, showStats, showMin, showMax, showAvg })}>
          OK
        </button>
        <button type="button" className="w10-btn" onClick={onClose}>Cancel</button>
      </div>
    </SimulatorDialog>
  )
}
