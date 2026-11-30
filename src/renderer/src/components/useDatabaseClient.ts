import { useEffect } from 'react'
import { useSystem } from '../engine/systemPreferences'
import { useUi } from '../ui/uiStore'

/** DV09-108/109: a database application is open while its window is; in class 7016 it stays open until closed in System Preferences. */
export function useDatabaseClient(name: string): void {
  const register = useSystem((s) => s.registerClient)
  const close = useSystem((s) => s.closeClient)
  useEffect(() => {
    register(name)
    // Classes DV-09 and 7009: closing the application's window disconnects it from the database, as in DeltaV.
    return () => { const c = useUi.getState().course; if (c === 'DV-09' || c === '7009') close(name) }
  }, [name, register, close])
}
