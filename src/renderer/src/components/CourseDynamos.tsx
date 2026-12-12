import { useState } from 'react'
import { DYNAMO_SETS, dynamoState } from '../engine/pictureObjects'
import { highestRankedAlarmState } from '../engine/pictureDynamics'
import { pidNormalMode } from '../engine/pidModes'
import { useStore } from '../engine/store'
import { THEME_PRESETS_7009, readLivePenValue7009, useCourse7009M9 } from '../engine/course7009M9'
import type { PicElement } from '../engine/pictureStore'
import type { ActiveAlarm, AnyModule, MotorModule, PidModule } from '../engine/types'

/**
 * Isolated course dynamo library (DV09-031/051/062): Valve17, PumpsAnim, PipesAnim and ValveHorizontalControlD1.
 * These are opt-in objects for custom pictures; they never replace the approved plant mechanical symbols.
 * Default animation follows the course example: white when stopped/closed, yellow when running/open/flowing.
 */
export function CourseDynamo({ element, modules, alarms, onMouseDown, onClick, selected, flowColor, actuatorColor }: {
  element: PicElement
  modules: Record<string, AnyModule>
  alarms: ActiveAlarm[]
  onMouseDown?: (event: React.MouseEvent) => void
  onClick?: (event: React.MouseEvent) => void
  selected?: boolean
  /** Shared-table True / False color of a color animation (valve body and actuator, chapter 6). */
  flowColor?: string
  actuatorColor?: string
}): JSX.Element | null {
  const sfcRuntime = useStore(s => (element.dynamoSet === 'DYN_SFC' && element.tag ? s.sfcs[element.tag] : undefined))
  const sfcLife = useStore(s => (element.dynamoSet === 'DYN_SFC' && element.tag ? s.sfcLifecycle[element.tag] : undefined))
  const sfcSets = useStore(s => (element.dynamoSet === 'DYN_SFC' ? s.namedSets.configured : undefined))
  const userColorTables = useCourse7009M9(s => s.userColorTables)
  const histSamples = useCourse7009M9(s => (element.dynamoSet === 'EMBEDDED_TREND' ? s.historianSamples : undefined))
  const trendBuf = useStore(s => (element.dynamoSet === 'EMBEDDED_TREND' ? s.trend : undefined))
  const [hovered, setHovered] = useState(false)

  if (!element.dynamoSet) return null

  const activeThemeKey =
    userColorTables['Theme_Colors']?.theme ??
    Object.values(userColorTables)[0]?.theme ??
    'Silver'
  const theme = THEME_PRESETS_7009[activeThemeKey] ?? THEME_PRESETS_7009.Silver

  if (element.dynamoSet === 'EMBEDDED_TREND') {
    let parsed: { title: string; subtitle: string; pens: string[] } = {
      title: 'Tank-201',
      subtitle: 'Primary Loop',
      pens: ['LIC-20X/PID1/PV.CV', 'LIC-20X/PID1/SP.CV', 'LIC-20X/PID1/OUT.CV']
    }
    try {
      if (element.content) {
        const j = JSON.parse(element.content) as Partial<typeof parsed>
        if (Array.isArray(j.pens) && j.pens.length) {
          parsed = { title: j.title ?? 'Tank-201', subtitle: j.subtitle ?? '', pens: j.pens }
        }
      }
    } catch { /* keep defaults */ }
    const penColors = ['#1f4e8c', '#c26e00', '#23784b', '#8e24aa']
    const st = useStore.getState()
    const samples = (histSamples && histSamples.length > 1)
      ? histSamples.slice(-60)
      : (trendBuf ?? []).slice(-60).map(pt => {
          const vals: Record<string, number> = {}
          for (const p of parsed.pens) {
            const tag = p.split('/')[0]
            if (/SP/i.test(p)) vals[p] = pt.values[`${tag}.SP`] ?? readLivePenValue7009(st, p).value
            else if (/OUT/i.test(p)) vals[p] = pt.values[`${tag}.OUT`] ?? readLivePenValue7009(st, p).value
            else vals[p] = pt.values[`${tag}.PV`] ?? readLivePenValue7009(st, p).value
          }
          return { t: pt.t, values: vals }
        })
    const tw = element.width ?? 300
    const th = element.height ?? 170
    const plotW = tw - 36
    const plotH = th - 58
    return (
      <div
        className={'bld-el course-dynamo hp-embedded-trend' + (selected ? ' sel' : '')}
        style={{
          left: element.x,
          top: element.y,
          width: tw,
          height: th,
          background: '#f5f7fa',
          border: `1px solid ${theme.border}`,
          padding: '4px 6px',
          fontSize: 10,
          fontFamily: 'Segoe UI, Tahoma, sans-serif',
          color: '#182230',
          boxSizing: 'border-box',
          userSelect: 'none'
        }}
        onMouseDown={onMouseDown}
        onClick={onClick}
        aria-label={`Embedded Trend ${parsed.title}`}
        data-dynamo-set="EMBEDDED_TREND"
        data-trend-pens={parsed.pens.join(',')}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: 11, marginBottom: 2 }}>
          <span>{parsed.title}</span>
          <span style={{ fontWeight: 500, color: '#4f5d6b' }}>{parsed.subtitle}</span>
        </div>
        <svg width={tw - 14} height={plotH} style={{ background: '#ffffff', border: '1px solid #b8c2ce', display: 'block' }}>
          {[0.25, 0.5, 0.75].map(f => (
            <line key={f} x1={22} x2={22 + plotW} y1={f * plotH} y2={f * plotH} stroke="#e6ebf0" strokeWidth={1} />
          ))}
          <text x={20} y={10} fontSize={8} fill="#607080" textAnchor="end">100%</text>
          <text x={20} y={plotH - 3} fontSize={8} fill="#607080" textAnchor="end">0%</text>
          {parsed.pens.map((pen, idx) => {
            const info = readLivePenValue7009(st, pen)
            const span = info.max - info.min || 1
            const pts = samples.length > 1
              ? samples.map((smp, i) => {
                  const x = 22 + (i / (samples.length - 1)) * plotW
                  const raw = smp.values[pen] ?? info.value
                  const frac = Math.max(0, Math.min(1, (raw - info.min) / span))
                  const y = (1 - frac) * (plotH - 8) + 4
                  return `${x.toFixed(1)},${y.toFixed(1)}`
                }).join(' ')
              : `22,${((1 - Math.max(0, Math.min(1, (info.value - info.min) / span))) * (plotH - 8) + 4).toFixed(1)} ${22 + plotW},${((1 - Math.max(0, Math.min(1, (info.value - info.min) / span))) * (plotH - 8) + 4).toFixed(1)}`
            return <polyline key={pen} points={pts} fill="none" stroke={penColors[idx % penColors.length]} strokeWidth={1.6} />
          })}
        </svg>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 3, fontSize: 9 }}>
          {parsed.pens.map((pen, idx) => {
            const info = readLivePenValue7009(st, pen)
            return (
              <span key={pen} style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                <i style={{ width: 8, height: 8, background: penColors[idx % penColors.length], display: 'inline-block' }} />
                <b>{pen.replace(/^DVSYS\./, '')}:</b> {info.value.toFixed(1)} {info.unit}
              </span>
            )
          })}
        </div>
      </div>
    )
  }

  if (element.dynamoSet === 'HP_MA1_VLV_' || element.dynamoSet === 'HP_MD1_PMP_' || element.dynamoSet === 'HP_MA3_CV_ML_') {
    const tag = element.tag ?? 'MODULE'
    const mod = modules[tag]
    const friendly = element.content?.trim()
    const tagAlerts = alarms.filter(a => a.moduleTag === tag && a.active)
    const topAlarm = tagAlerts[0]
    const almColor = topAlarm?.priority === 'CRITICAL' ? '#d32f2f' : topAlarm?.priority === 'WARNING' ? '#f59e0b' : '#2563eb'
    const isDark = activeThemeKey === 'DarkBlue' || activeThemeKey === 'DarkGray'
    const cardBg = isDark ? '#2f3d4c' : '#eef1f5'
    const textFg = isDark ? '#f1f5f9' : '#1b2634'
    const subFg = isDark ? '#cbd5e1' : '#4a5a6a'

    if (element.dynamoSet === 'HP_MD1_PMP_') {
      const mtr = mod?.type === 'MOTOR' ? (mod as MotorModule) : undefined
      const running = !!mtr?.running
      const bad = !mtr || mtr.downloaded === false || !!(mtr.ioInputBad || mtr.ioOutputBad)
      return (
        <div
          className={'bld-el course-dynamo hp-dynamo hp-md1-pmp' + (selected ? ' sel' : '')}
          style={{
            left: element.x,
            top: element.y,
            width: 124,
            height: 88,
            background: cardBg,
            border: `1.5px solid ${topAlarm ? almColor : theme.border}`,
            borderRadius: 3,
            padding: '4px 6px',
            fontFamily: 'Segoe UI, Tahoma, sans-serif',
            fontSize: 11,
            color: textFg,
            boxSizing: 'border-box',
            userSelect: 'none'
          }}
          onMouseDown={onMouseDown}
          onClick={onClick}
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
          aria-label={`HP_MD1_PMP_ ${tag}`}
          data-dynamo-set="HP_MD1_PMP_"
          data-hp-tag={tag}
          data-hp-running={running}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontWeight: 700, fontSize: 11 }}>
            <span>{friendly || tag}</span>
            {bad && <span style={{ background: '#c62828', color: '#fff', padding: '0 3px', fontSize: 9, borderRadius: 2 }}>BAD</span>}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
            <svg width={44} height={42} viewBox="0 0 44 42" aria-hidden>
              <polygon points="8,38 22,22 36,38" fill="#8b96a5" stroke="#475569" strokeWidth={1.2} />
              <rect x={22} y={8} width={18} height={8} fill={running ? '#ffffff' : '#9aa5b4'} stroke="#334155" strokeWidth={1.3} />
              <circle cx={22} cy={21} r={13} fill={running ? '#ffffff' : '#9aa5b4'} stroke="#334155" strokeWidth={1.6} />
              <circle cx={22} cy={21} r={5} fill={running ? theme.pvColor : '#64748b'} />
            </svg>
            <div>
              <div style={{ fontWeight: 700, fontSize: 11 }}>{running ? 'RUNNING' : 'STOPPED'}</div>
              <div style={{ fontSize: 9, color: subFg }}>CAS / AUTO</div>
            </div>
          </div>
          {hovered && (
            <div className="hp-hover-card" data-hp-hover={tag} style={{
              position: 'absolute', left: 0, top: 90, zIndex: 40, width: 176, background: '#1e293b', color: '#f8fafc',
              padding: '6px 8px', borderRadius: 3, fontSize: 10, boxShadow: '0 3px 10px rgba(0,0,0,0.35)', pointerEvents: 'none'
            }}>
              <div style={{ fontWeight: 700, borderBottom: '1px solid #475569', marginBottom: 3 }}>{tag} {friendly ? `(${friendly})` : ''}</div>
              <div>PV_D: <b>{running ? 'RUNNING' : 'STOPPED'}</b></div>
              <div>SP_D: <b>{mtr?.commanded ? 'START' : 'STOP'}</b></div>
              <div>Quality: <b>{bad ? 'Bad' : 'Good'}</b></div>
            </div>
          )}
        </div>
      )
    }

    const pid = mod?.type === 'PID' ? (mod as PidModule) : undefined
    const pv = pid ? pid.pv : mod?.type === 'AI' ? mod.pv : 0
    const sp = pid ? pid.sp : pv
    const out = pid ? pid.out : 0
    const unit = mod && 'unit' in mod ? mod.unit : ''
    const pvMin = mod && 'pvMin' in mod ? mod.pvMin : 0
    const pvMax = mod && 'pvMax' in mod ? mod.pvMax : 100
    const span = pvMax - pvMin || 1
    const pvPct = Math.max(0, Math.min(100, ((pv - pvMin) / span) * 100))
    const spPct = Math.max(0, Math.min(100, ((sp - pvMin) / span) * 100))
    const abnormalMode = pid ? pid.actualMode !== pidNormalMode(pid) : false
    const hiLim = pid?.alarms.find(a => a.type === 'HI' && a.enabled)?.limit
    const loLim = pid?.alarms.find(a => a.type === 'LO' && a.enabled)?.limit

    if (element.dynamoSet === 'HP_MA1_VLV_') {
      return (
        <div
          className={'bld-el course-dynamo hp-dynamo hp-ma1-vlv' + (selected ? ' sel' : '')}
          style={{
            left: element.x,
            top: element.y,
            width: 152,
            height: 88,
            background: cardBg,
            border: `1.5px solid ${topAlarm ? almColor : theme.border}`,
            borderRadius: 3,
            padding: '4px 6px',
            fontFamily: 'Segoe UI, Tahoma, sans-serif',
            fontSize: 11,
            color: textFg,
            boxSizing: 'border-box',
            userSelect: 'none'
          }}
          onMouseDown={onMouseDown}
          onClick={onClick}
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
          aria-label={`HP_MA1_VLV_ ${tag}`}
          data-dynamo-set="HP_MA1_VLV_"
          data-hp-tag={tag}
          data-hp-mode={pid?.actualMode ?? 'AUTO'}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontWeight: 700 }}>
            <span>{friendly || tag}</span>
            <span style={{ display: 'inline-flex', gap: 3 }}>
              {abnormalMode && pid && (
                <span data-hp-mode-badge style={{ background: '#facc15', color: '#111', fontWeight: 800, padding: '0 4px', fontSize: 9, borderRadius: 2 }}>
                  {pid.actualMode}
                </span>
              )}
              {topAlarm && (
                <span data-hp-alarm-badge style={{ background: almColor, color: '#fff', fontWeight: 800, padding: '0 4px', fontSize: 9, borderRadius: 2 }}>
                  ! {topAlarm.type}
                </span>
              )}
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 3 }}>
            <svg width={48} height={38} viewBox="0 0 48 38" aria-hidden>
              <path d="M12,14 A12,10 0 0,1 36,14 Z" fill={out > 1 ? '#ffffff' : '#9aa5b4'} stroke="#334155" strokeWidth={1.3} />
              <line x1={24} y1={14} x2={24} y2={23} stroke="#334155" strokeWidth={1.6} />
              <polygon points="6,17 24,25 6,33" fill={out > 1 ? '#ffffff' : '#9aa5b4'} stroke="#334155" strokeWidth={1.3} />
              <polygon points="42,17 24,25 42,33" fill={out > 1 ? '#ffffff' : '#9aa5b4'} stroke="#334155" strokeWidth={1.3} />
            </svg>
            <div style={{ textAlign: 'right', lineHeight: '14px' }}>
              <div style={{ fontWeight: 700, color: theme.pvColor }}>{pv.toFixed(1)} <span style={{ fontSize: 9, color: subFg }}>{unit}</span></div>
              <div style={{ fontSize: 10, color: subFg }}>SP: {sp.toFixed(1)}</div>
              <div style={{ fontSize: 10, color: subFg }}>OUT: {out.toFixed(1)}%</div>
            </div>
          </div>
          <div style={{ height: 6, background: '#cbd5e1', borderRadius: 2, marginTop: 3, position: 'relative', overflow: 'hidden' }}>
            <div style={{ width: `${pvPct}%`, height: '100%', background: theme.pvColor }} />
          </div>
          {hovered && (
            <div className="hp-hover-card" data-hp-hover={tag} style={{
              position: 'absolute', left: 0, top: 90, zIndex: 40, width: 192, background: '#1e293b', color: '#f8fafc',
              padding: '6px 8px', borderRadius: 3, fontSize: 10, boxShadow: '0 3px 10px rgba(0,0,0,0.35)', pointerEvents: 'none'
            }}>
              <div style={{ fontWeight: 700, borderBottom: '1px solid #475569', marginBottom: 3 }}>{tag} — {mod?.description ?? ''}</div>
              <div>PV: <b>{pv.toFixed(2)} {unit}</b> | SP: <b>{sp.toFixed(2)} {unit}</b></div>
              <div>OUT: <b>{out.toFixed(1)} %</b> | Mode: <b>{pid?.actualMode ?? 'AUTO'}</b> (Norm: {pid ? pidNormalMode(pid) : 'AUTO'})</div>
              <div>Scale: {pvMin} – {pvMax} {unit}</div>
            </div>
          )}
        </div>
      )
    }

    // HP_MA3_CV_ML_ — High Performance Analog Control + Vertical Level Bar Graph & Setpoint Diamond (Slide 381 / 382)
    return (
      <div
        className={'bld-el course-dynamo hp-dynamo hp-ma3-cv-ml' + (selected ? ' sel' : '')}
        style={{
          left: element.x,
          top: element.y,
          width: 162,
          height: 156,
          background: cardBg,
          border: `1.5px solid ${topAlarm ? almColor : theme.border}`,
          borderRadius: 3,
          padding: '5px 7px',
          fontFamily: 'Segoe UI, Tahoma, sans-serif',
          fontSize: 11,
          color: textFg,
          boxSizing: 'border-box',
          userSelect: 'none'
        }}
        onMouseDown={onMouseDown}
        onClick={onClick}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        aria-label={`HP_MA3_CV_ML_ ${tag}`}
        data-dynamo-set="HP_MA3_CV_ML_"
        data-hp-tag={tag}
        data-hp-mode={pid?.actualMode ?? 'AUTO'}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontWeight: 700 }}>
          <span>{friendly || tag}</span>
          <span style={{ display: 'inline-flex', gap: 3 }}>
            {abnormalMode && pid && (
              <span data-hp-mode-badge style={{ background: '#facc15', color: '#111', fontWeight: 800, padding: '0 4px', fontSize: 9, borderRadius: 2 }}>
                {pid.actualMode}
              </span>
            )}
            {topAlarm && (
              <span data-hp-alarm-badge style={{ background: almColor, color: '#fff', fontWeight: 800, padding: '0 4px', fontSize: 9, borderRadius: 2 }}>
                ! {topAlarm.type}
              </span>
            )}
          </span>
        </div>
        <div style={{ display: 'flex', gap: 10, marginTop: 6, height: 118 }}>
          <div style={{ width: 28, height: 114, background: '#cbd5e1', border: '1px solid #64748b', position: 'relative' }}>
            {hiLim !== undefined && (
              <div title={`HI_LIM ${hiLim}`} style={{ position: 'absolute', left: 0, right: 0, bottom: `${Math.max(0, Math.min(100, ((hiLim - pvMin) / span) * 100))}%`, borderTop: '2px solid #f59e0b', zIndex: 2 }} />
            )}
            {loLim !== undefined && (
              <div title={`LO_LIM ${loLim}`} style={{ position: 'absolute', left: 0, right: 0, bottom: `${Math.max(0, Math.min(100, ((loLim - pvMin) / span) * 100))}%`, borderTop: '2px solid #f59e0b', zIndex: 2 }} />
            )}
            <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: `${pvPct}%`, background: topAlarm ? almColor : theme.pvColor, transition: 'height 120ms linear' }} />
            <div
              title={`SP ${sp.toFixed(1)} ${unit}`}
              style={{
                position: 'absolute',
                right: -6,
                bottom: `calc(${spPct}% - 5px)`,
                width: 9,
                height: 9,
                background: '#ffffff',
                border: '1.5px solid #1e293b',
                transform: 'rotate(45deg)',
                zIndex: 3
              }}
            />
          </div>
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
            <div>
              <div style={{ fontSize: 10, color: subFg }}>PV</div>
              <div style={{ fontWeight: 700, fontSize: 13, color: theme.pvColor }}>{pv.toFixed(1)} <span style={{ fontSize: 9 }}>{unit}</span></div>
            </div>
            <div>
              <div style={{ fontSize: 10, color: subFg }}>SP</div>
              <div style={{ fontWeight: 600, fontSize: 11 }}>{sp.toFixed(1)} {unit}</div>
            </div>
            <div>
              <div style={{ fontSize: 10, color: subFg }}>OUT / Mode</div>
              <div style={{ fontSize: 10, fontWeight: 600 }}>{out.toFixed(1)}% · {pid?.actualMode ?? 'AUTO'}</div>
            </div>
          </div>
        </div>
        {hovered && (
          <div className="hp-hover-card" data-hp-hover={tag} style={{
            position: 'absolute', left: 0, top: 158, zIndex: 40, width: 204, background: '#1e293b', color: '#f8fafc',
            padding: '6px 8px', borderRadius: 3, fontSize: 10, boxShadow: '0 3px 10px rgba(0,0,0,0.35)', pointerEvents: 'none'
          }}>
            <div style={{ fontWeight: 700, borderBottom: '1px solid #475569', marginBottom: 3 }}>{tag} — {mod?.description ?? ''}</div>
            <div>PV: <b>{pv.toFixed(1)} {unit}</b> | SP: <b>{sp.toFixed(1)} {unit}</b></div>
            <div>OUT: <b>{out.toFixed(1)} %</b> | Mode: <b>{pid?.actualMode ?? 'AUTO'}</b></div>
            <div>HI: {hiLim ?? '—'} | LO: {loLim ?? '—'} ({pvMin}–{pvMax} {unit})</div>
          </div>
        )}
      </div>
    )
  }
  if (element.dynamoSet === 'DYN_SFC') {
    const tag = element.tag ?? 'MODULE'
    const stateParam = sfcRuntime?.parameters?.STATE ?? sfcLife?.draft.parameters?.STATE
    const stateSet = stateParam?.type === 'NAMED_SET' ? sfcSets?.[stateParam.namedSet] : undefined
    const stateLabel = stateParam?.type === 'NAMED_SET'
      ? (stateSet?.entries.find(e => e.value === stateParam.value)?.name ??
         (sfcRuntime?.status === 'RUNNING' ? 'Sequence Active' : sfcRuntime?.status === 'HELD' ? 'Sequence Stopped' : sfcRuntime?.status === 'COMPLETE' ? 'Sequence Completed' : 'Sequence Idle'))
      : (sfcRuntime?.status === 'RUNNING' ? 'Sequence Active' : sfcRuntime?.status === 'HELD' ? 'Sequence Stopped' : sfcRuntime?.status === 'COMPLETE' ? 'Sequence Completed' : 'Sequence Idle')
    const activeIdx = sfcRuntime?.status === 'RUNNING' ? sfcRuntime.active : -1
    const activeStep = activeIdx >= 0 ? sfcRuntime?.steps[activeIdx] : undefined
    return (
      <div
        className={'bld-el course-dynamo dyn-sfc' + (selected ? ' sel' : '')}
        style={{
          left: element.x,
          top: element.y,
          width: 196,
          background: '#dfe3ea',
          border: '1px solid #9aa2ae',
          padding: '4px 6px 6px',
          fontSize: 11,
          fontFamily: 'Segoe UI, Tahoma, sans-serif',
          color: '#111',
          boxSizing: 'border-box',
          userSelect: 'none'
        }}
        onMouseDown={onMouseDown}
        onClick={onClick}
        aria-label={`dynSFC_ ${tag} (${stateLabel})`}
        data-dynamo-set="DYN_SFC"
        data-sfc-tag={tag}
        data-sfc-state={stateLabel}
      >
        <div style={{ textAlign: 'center', fontWeight: 700, lineHeight: '14px' }}>{tag}</div>
        <div style={{ textAlign: 'center', fontWeight: 600, lineHeight: '15px', marginBottom: 3 }} data-sfc-state-text>{stateLabel}</div>
        <div style={{ background: '#fff', border: '1px solid #8a929e', height: 68, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '88px 44px 1fr', background: '#eceff4', borderBottom: '1px solid #aeb5c0', fontSize: 10, padding: '1px 3px', fontWeight: 600 }}>
            <span>Active Steps</span>
            <span>Time</span>
            <span>Active T...</span>
          </div>
          {activeStep && (
            <div style={{ display: 'grid', gridTemplateColumns: '88px 44px 1fr', fontSize: 10, padding: '2px 3px' }} data-sfc-active-step={activeStep.name}>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{activeStep.name}</span>
              <span>{(sfcRuntime?.elapsed ?? 0).toFixed(1)}</span>
              <span>{`T${activeIdx + 1}`}</span>
            </div>
          )}
        </div>
      </div>
    )
  }
  const info = DYNAMO_SETS[element.dynamoSet]
  const state = dynamoState(element, modules)
  const live = 'error' in state ? null : state
  const error = 'error' in state ? state.error : undefined
  const alarmState = element.showActiveAlarm ? highestRankedAlarmState(element.tag ?? '', alarms) : 'NORMAL'
  const alarming = alarmState !== 'NORMAL'
  const color = flowColor ?? (live ? live.color : '#d8d8d8')
  const active = !!live && live.active && !live.bad
  const outline = alarming ? '#cc0000' : '#4a4a4a'
  const w = info.width
  const h = info.height
  const label = `${info.label} ${element.tag ?? ''}${error ? `: ${error}` : live?.bad ? ': Bad feedback' : ''}${alarming ? ` — alarm ${alarmState}` : ''}`
  let body: JSX.Element
  switch (element.dynamoSet) {
    case 'PUMPS_ANIM':
      body = <g>
        <circle cx={w / 2} cy={h / 2} r={h / 2 - 4} fill={color} stroke={outline} strokeWidth={alarming ? 3 : 1.5} />
        <g className={active ? 'cd-spin' : undefined} style={{ transformOrigin: `${w / 2}px ${h / 2}px` }}>
          {[0, 120, 240].map(angle => <path key={angle} d={`M ${w / 2} ${h / 2} L ${w / 2} ${h / 2 - h / 2 + 10}`} stroke="#333" strokeWidth={4} strokeLinecap="round"
            transform={`rotate(${angle} ${w / 2} ${h / 2})`} />)}
          <circle cx={w / 2} cy={h / 2} r={4} fill="#333" />
        </g>
      </g>
      break
    case 'VALVE12':
    case 'VALVE17':
      body = <g>
        <rect x={w / 2 - 10} y={2} width={20} height={14} fill="#e8e8e8" stroke={outline} strokeWidth={alarming ? 3 : 1.5} />
        <line x1={w / 2} y1={16} x2={w / 2} y2={26} stroke={outline} strokeWidth={2} />
        <path d={`M 4 ${h - 4} L 4 26 L ${w / 2} ${(26 + h - 4) / 2} L ${w - 4} 26 L ${w - 4} ${h - 4} L ${w / 2} ${(26 + h - 4) / 2} Z`}
          fill={color} stroke={outline} strokeWidth={alarming ? 3 : 1.5} />
      </g>
      break
    case 'VALVE14':
      body = <g>
        <path d={`M 16 20 A 22 16 0 0 1 ${w - 16} 20 Z`} fill="#cfd5dd" stroke={outline} strokeWidth={alarming ? 3 : 1.5} />
        <line x1={w / 2} y1={20} x2={w / 2} y2={30} stroke={outline} strokeWidth={2} />
        <path d={`M 6 ${h - 6} L 6 30 L ${w / 2} ${(30 + h - 6) / 2} L ${w - 6} 30 L ${w - 6} ${h - 6} L ${w / 2} ${(30 + h - 6) / 2} Z`}
          fill={color} stroke={outline} strokeWidth={alarming ? 3 : 1.5} />
      </g>
      break
    case 'PIPES_ANIM':
      body = <g>
        <rect x={0} y={2} width={w} height={h - 4} fill={color} stroke={outline} strokeWidth={alarming ? 3 : 1.5} />
        {active && <line className="cd-flow" x1={0} y1={h / 2} x2={w} y2={h / 2} stroke="#333" strokeWidth={3} strokeDasharray="8 8" />}
      </g>
      break
    default: {
      const position = live?.position !== undefined ? Math.max(0, Math.min(100, live.position)) : 0
      body = <g>
        <path d={`M 14 28 A 20 20 0 0 1 ${w - 14} 28 Z`} fill={actuatorColor ?? "#e8e8e8"} stroke={outline} strokeWidth={alarming ? 3 : 1.5} />
        <line x1={w / 2} y1={28} x2={w / 2} y2={36} stroke={outline} strokeWidth={2} />
        <path d={`M 4 ${h - 8} L 4 36 L ${w / 2} ${(36 + h - 8) / 2} L ${w - 4} 36 L ${w - 4} ${h - 8} L ${w / 2} ${(36 + h - 8) / 2} Z`}
          fill={color} stroke={outline} strokeWidth={alarming ? 3 : 1.5} />
        <rect x={4} y={h - 6} width={w - 8} height={5} fill="#ffffff" stroke="#777" strokeWidth={1} />
        <rect x={4} y={h - 6} width={((w - 8) * position) / 100} height={5} fill={actuatorColor ?? "#3a6ea5"} />
      </g>
    }
  }
  return <svg className={'bld-el course-dynamo' + (selected ? ' sel' : '')} width={w} height={h + 12} style={{ left: element.x, top: element.y, overflow: 'visible' }}
    onMouseDown={onMouseDown} onClick={onClick}
    aria-label={label} data-dynamo-set={element.dynamoSet} data-dynamo-color={color}
    data-dynamo-active={active} data-dynamo-alarm={alarming ? alarmState : undefined}>
    <title>{label}</title>
    {body}
    {alarming && <text x={w / 2} y={h + 10} textAnchor="middle" fontSize={9} fontWeight={700} fill="#cc0000">ALARM</text>}
  </svg>
}
