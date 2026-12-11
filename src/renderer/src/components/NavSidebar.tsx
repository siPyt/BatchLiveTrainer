import { useStore } from '../engine/store'
import { isOperateCourse } from '../ui/courses'
import { useUi, type DisplayId } from '../ui/uiStore'

interface NavNode {
  id: DisplayId
  label: string
  ico: string
}

const DISPLAYS: NavNode[] = [
  { id: 'process', label: 'Process (ED_CENTER_BATCH)', ico: '▣' },
  { id: 'batchhelp', label: 'BatchHelp', ico: '◈' }
]

const TOOLS: NavNode[] = [
  { id: 'trend', label: 'Trends', ico: '📈' },
  { id: 'alarms', label: 'Alarm List', ico: '🔔' },
  { id: 'journal', label: 'Event Journal', ico: '📜' }
]

const ENGINEERING: NavNode[] = [
  { id: 'explorer', label: 'DeltaV Explorer', ico: '▦' },
  { id: 'hardware', label: 'Physical Network', ico: '🖧' },
  { id: 'studio', label: 'Control Studio', ico: '⬓' },
  { id: 'sfc', label: 'SFC Charts', ico: '⇵' },
  { id: 'builder', label: 'Display Builder', ico: '▤' }
]

const UTILITIES: NavNode[] = [{ id: 'system', label: 'System Preferences', ico: '⚙' }, { id: 'users', label: 'User Manager', ico: '🔑' }]

export function NavSidebar(): JSX.Element {
  const display = useUi((s) => s.display)
  const course = useUi((s) => s.course)
  const navigate = useUi((s) => s.navigate)
  const openFaceplate = useUi((s) => s.openFaceplate)
  const modules = useStore((s) => s.modules)

  const favorites = ['LI-104', 'LI-204', 'LI-304', 'XV-101'].filter(tag => modules[tag])
  const displays: NavNode[] = isOperateCourse(course)
    ? [{ id: 'dv09process', label: course === '7009' ? 'Simulated Process (7009)' : 'Process Diagram (DV-09)', ico: '▣' }]
    : DISPLAYS

  return (
    <div className="nav-sidebar">
      <div className="nav-section">Training</div>
      <div
        className={'nav-item' + (display === 'workshops' ? ' active' : '')}
        onClick={() => navigate('workshops')}
      >
        <span className="ico">🎓</span>
        {`Course ${course} Workshops`}
      </div>

      <div className="nav-section">Displays</div>
      {displays.map((n) => (
        <div
          key={n.id}
          className={'nav-item' + (display === n.id ? ' active' : '')}
          onClick={() => navigate(n.id)}
        >
          <span className="ico">{n.ico}</span>
          {n.label}
        </div>
      ))}

      <div className="nav-section">Tools</div>
      {TOOLS.map((n) => (
        <div
          key={n.id}
          className={'nav-item' + (display === n.id ? ' active' : '')}
          onClick={() => navigate(n.id)}
        >
          <span className="ico">{n.ico}</span>
          {n.label}
        </div>
      ))}

      <div className="nav-section">Engineering</div>
      {(course === '7009' ? [...ENGINEERING.slice(0, 2), { id: 'diagnostics' as const, label: 'Diagnostics', ico: '📊' }, ...ENGINEERING.slice(2)] : ENGINEERING).map((n) => (
        <div
          key={n.id}
          className={'nav-item' + (display === n.id ? ' active' : '')}
          onClick={() => navigate(n.id)}
        >
          <span className="ico">{n.ico}</span>
          {n.label}
        </div>
      ))}

      <div className="nav-section">Utilities</div>
      {UTILITIES.map((n) => (
        <div
          key={n.id}
          className={'nav-item' + (display === n.id ? ' active' : '')}
          onClick={() => navigate(n.id)}
        >
          <span className="ico">{n.ico}</span>
          {n.label}
        </div>
      ))}

      <div className="shelf">
        <div className="nav-section" style={{ paddingLeft: 0 }}>
          Shelf · Favorites
        </div>
        {favorites.map((tag) => {
          const m = modules[tag]
          return (
            <div key={tag} className="shelf-item" onClick={() => openFaceplate(tag)}>
              <span className="ico">★</span>
              <b>{tag}</b>
              <span style={{ color: 'var(--dv-text-mute)', fontSize: 11 }}>
                {m?.description}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}
