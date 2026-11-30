import { useState } from 'react'
import { create } from 'zustand'
import { useSecurity } from '../engine/security'
import { useStore } from '../engine/store'
import { useUi } from '../ui/uiStore'
import { openOperate } from '../ui/dv09Operate'

interface FlexLockUiState {
  barOpen: boolean
  menuOpen: boolean
  openBar: () => void
  closeBar: () => void
  setMenuOpen: (v: boolean) => void
}

export const useFlexLockUi = create<FlexLockUiState>((set) => ({
  barOpen: false,
  menuOpen: false,
  openBar: () => set({ barOpen: true }),
  closeBar: () => set({ barOpen: false, menuOpen: false }),
  setMenuOpen: (menuOpen) => set({ menuOpen })
}))

// FlexLock: shown when the workstation is locked (and in Course 7009 also stays open as the FlexLock bar
// after DeltaV Logon so the student can inspect the upper-left FlexLock menu and click Windows Desktop).
export function FlexLockOverlay(): JSX.Element | null {
  const course = useUi((s) => s.course)
  const locked = useSecurity((s) => s.locked)
  const currentUser = useSecurity((s) => s.currentUser)
  const login = useSecurity((s) => s.login)
  const loginStatus = useSecurity((s) => s.loginStatus)
  const lockWorkstation = useSecurity((s) => s.lockWorkstation)
  const changePassword = useSecurity((s) => s.changePassword)
  const logEvent = useStore((s) => s.logEvent)
  const barOpen = useFlexLockUi((s) => s.barOpen)
  const menuOpen = useFlexLockUi((s) => s.menuOpen)
  const openBar = useFlexLockUi((s) => s.openBar)
  const closeBar = useFlexLockUi((s) => s.closeBar)
  const setMenuOpen = useFlexLockUi((s) => s.setMenuOpen)
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [mustChange, setMustChange] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [barNote, setBarNote] = useState<string | null>(null)

  if (course !== '7009' && !locked) return null
  if (course === '7009' && !locked && !barOpen) return null

  function finish(): void {
    logEvent('SECURITY', name.trim(), 'User logged on')
    setName('')
    setPassword('')
    setNewPassword('')
    setMustChange(false)
    setError(null)
    setBarNote(null)
    if (course === '7009') openBar()
  }

  function submit(): void {
    if (mustChange) {
      const failure = changePassword(name.trim(), password, newPassword)
      if (failure) {
        setError(failure)
        return
      }
      if (login(name, newPassword)) finish()
      return
    }
    const status = loginStatus(name, password)
    if (status === 'ok' && login(name, password)) {
      finish()
    } else if (status === 'disabled') {
      setError('This account is disabled.')
    } else if (status === 'expired') {
      setError('This account has expired. Contact an administrator.')
    } else if (status === 'not-downloaded') {
      setError('This user has not been downloaded to this workstation yet.')
    } else if (status === 'must-change') {
      setMustChange(true)
      setError('Your password has expired. Enter a new password.')
    } else {
      setError('Name or password is incorrect.')
    }
  }

  if (course === '7009') {
    const toggleCornerMenu = (): void => {
      const next = !menuOpen
      setMenuOpen(next)
      if (next) logEvent('SECURITY', 'FlexLock', 'FlexLock options menu opened')
    }
    const pickWindowsDesktop = (): void => {
      if (locked) {
        setBarNote('Do not select Windows Desktop until completing the DeltaV log-on (Step 3 note).')
        return
      }
      logEvent('SECURITY', 'FlexLock', 'FlexLock Windows Desktop selected')
      setBarNote(null)
      closeBar()
    }
    const pickDeltavDesktop = (): void => {
      if (locked) { setBarNote('Complete the DeltaV log-on first.'); return }
      logEvent('SECURITY', 'FlexLock', 'FlexLock DeltaV Desktop selected')
      setBarNote(null)
      closeBar()
    }
    const pickOperate = (): void => {
      if (locked) { setBarNote('Complete the DeltaV log-on first.'); return }
      logEvent('SECURITY', 'FlexLock', 'FlexLock DeltaV Operate selected')
      setBarNote(null)
      closeBar()
      openOperate('run')
    }
    return (
      <div className={locked ? 'flexlock-overlay flexlock-7009' : 'flexlock-floating-host'}>
        <div className="flexlock-win" role="dialog" aria-label="FlexLock">
          <div className="flexlock-win-titlebar">
            <button
              type="button"
              className="flexlock-corner-btn"
              aria-label="FlexLock system menu"
              aria-expanded={menuOpen}
              title="Left-click to view FlexLock options"
              onClick={toggleCornerMenu}
            >
              🔒
            </button>
            <span className="flexlock-win-title">FlexLock</span>
            <span className="flexlock-win-spacer" />
            <button type="button" className="flexlock-win-ctl" aria-label="Minimize FlexLock" disabled={locked} onClick={closeBar}>–</button>
            <button type="button" className="flexlock-win-ctl" aria-label="Close FlexLock" disabled={locked} onClick={closeBar}>×</button>
          </div>
          {menuOpen && (
            <div className="flexlock-sysmenu" role="menu" aria-label="FlexLock options">
              <div className="flexlock-sysmenu-head">FlexLock Environment Options</div>
              <button type="button" role="menuitem" className="flexlock-sysmenu-item" onClick={pickDeltavDesktop}>DeltaV Desktop — Secure operator environment</button>
              <button type="button" role="menuitem" className="flexlock-sysmenu-item" onClick={pickWindowsDesktop}>Windows Desktop — Engineering environment</button>
              <button type="button" role="menuitem" className="flexlock-sysmenu-item" onClick={pickOperate}>DeltaV Operate — Operator graphics (Run)</button>
              <button type="button" role="menuitem" className="flexlock-sysmenu-item" onClick={() => setBarNote('Course 7009 uses DeltaV Operate rather than DeltaV Live.')}>DeltaV Live — HTML5 operator environment</button>
              <button type="button" role="menuitem" className="flexlock-sysmenu-item" onClick={() => { setMenuOpen(false); if (!locked) { logEvent('SECURITY', currentUser, 'Workstation locked (FlexLock)'); lockWorkstation() } }}>DeltaV Logon — Switch user</button>
              <div className="flexlock-sysmenu-sep" />
              <button type="button" role="menuitem" className="flexlock-sysmenu-item" onClick={() => setMenuOpen(false)}>Close Menu</button>
            </div>
          )}
          <div className="flexlock-win-buttons">
            <button type="button" className="flexlock-env-btn" onClick={pickDeltavDesktop}>DeltaV Desktop</button>
            <button type="button" className="flexlock-env-btn primary" onClick={pickWindowsDesktop}>Windows Desktop</button>
            <button type="button" className="flexlock-env-btn" onClick={pickOperate}>DeltaV Operate</button>
            <button type="button" className="flexlock-env-btn" onClick={() => setBarNote(locked ? 'Complete the DeltaV log-on first.' : 'Course 7009 uses DeltaV Operate rather than DeltaV Live.')}>DeltaV Live</button>
            <button type="button" className="flexlock-env-btn" onClick={() => { if (!locked) { logEvent('SECURITY', currentUser, 'Workstation locked (FlexLock)'); lockWorkstation() } }}>DeltaV Logon</button>
          </div>
          {barNote && <div className="flexlock-bar-note" role="status">{barNote}</div>}
        </div>

        {locked && (
          <div className="flexlock-box deltav-logon-win" role="dialog" aria-label="DeltaV Logon">
            <div className="flexlock-title">DeltaV Logon</div>
            <div className="flexlock-sub">Current user: PPN\{currentUser.toUpperCase()} · Computer/Domain: PPN</div>
            <label className="flexlock-field">
              User name
              <input aria-label="User name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
            </label>
            <label className="flexlock-field">
              Password
              <input
                aria-label="Password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && submit()}
              />
            </label>
            {mustChange && (
              <label className="flexlock-field">
                New password
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && submit()}
                />
              </label>
            )}
            {error && <div className="flexlock-error">{error}</div>}
            <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
              <button className="tbtn" style={{ flex: 1 }} onClick={submit}>
                {mustChange ? 'Change Password and OK' : 'OK'}
              </button>
            </div>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="flexlock-overlay">
      <div className="flexlock-box">
        <div className="flexlock-title">FlexLock</div>
        <div className="flexlock-sub">Workstation locked. Log on to return to the DeltaV Desktop.</div>
        <label className="flexlock-field">
          Name
          <input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </label>
        <label className="flexlock-field">
          Password
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && submit()}
          />
        </label>
        {mustChange && (
          <label className="flexlock-field">
            New password
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && submit()}
            />
          </label>
        )}
        {error && <div className="flexlock-error">{error}</div>}
        <button className="tbtn" style={{ marginTop: 10, width: '100%' }} onClick={submit}>
          {mustChange ? 'Change Password and Log On' : 'Log On'}
        </button>
      </div>
    </div>
  )
}
