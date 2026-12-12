import { useEffect, useState } from 'react'
import { create } from 'zustand'
import { useStore } from '../engine/store'
import { usePictures } from '../engine/pictureStore'
import { addAnimDynamo } from '../engine/dv09OperateEx'
import { addDynSfc7009 } from '../engine/course7009M8'
import { HIGH_PERF_ITEMS, addHighPerfDynamo7009, type HighPerfItem } from '../engine/course7009M9'
import { SimulatorDialog } from '../components/SimulatorDialog'

// Course DV-09 chapter 9 (frsModules), Course 7009 Module 8 (frsSFCandPhases > dynSFC_) &
// Course 7009 Module 9 (frsModules_HighPerf > HP_MA1_VLV_, HP_MD1_PMP_, HP_MA3_CV_ML_):
// Dropping one on a picture asks for the Dynamo Properties module substitution.

export const FRS_ITEMS = ['DL_PMP_HLR_', 'PID_LOOP_1_', 'dynSFC_', ...HIGH_PERF_ITEMS]

interface Pending { pic: string; item: string; x: number; y: number }
export const useFrsUi = create<{ pending: Pending | null }>(() => ({ pending: null }))

export const askFrsProperties = (p: Pending): void => useFrsUi.setState({ pending: p })

export function FrsDynamoDialog({ onMessage, onPlaced }: { onMessage: (m: string) => void; onPlaced: (pic: string) => void }): JSX.Element | null {
  const pending = useFrsUi(s => s.pending)
  const [text, setText] = useState('DVSYS.')
  const [friendly, setFriendly] = useState('')
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (pending) {
      const isHp = (HIGH_PERF_ITEMS as readonly string[]).includes(pending.item)
      setText(pending.item === 'dynSFC_' || isHp ? 'MODULE' : 'DVSYS.')
      setFriendly('')
      setError(null)
    }
  }, [pending])
  if (!pending) return null
  const close = (): void => { useFrsUi.setState({ pending: null }); setText('DVSYS.'); setFriendly(''); setError(null) }
  const isSfc = pending.item === 'dynSFC_'
  const isHp = (HIGH_PERF_ITEMS as readonly string[]).includes(pending.item)
  const pump = pending.item === 'DL_PMP_HLR_'
  const ok = (): void => {
    if (isHp) {
      const e = addHighPerfDynamo7009(pending.pic, pending.item as HighPerfItem, text, friendly, pending.x, pending.y)
      if (e) { setError(e); return }
      const cleaned = text.trim().replace(/^DVSYS\./i, '').toUpperCase()
      onMessage(`${pending.item} added (${cleaned})`)
      onPlaced(pending.pic)
      close()
      return
    }
    if (isSfc) {
      const e = addDynSfc7009(pending.pic, text, pending.x, pending.y)
      if (e) { setError(e); return }
      const cleaned = text.trim().replace(/^DVSYS\./i, '').toUpperCase()
      onMessage(`dynSFC_ added (${cleaned})`)
      onPlaced(pending.pic)
      close()
      return
    }
    const m = /^DVSYS\.([^/\s]+)$/i.exec(text.trim())
    if (!m) { setError('Enter the module as DVSYS.<module name>'); return }
    const mod = useStore.getState().modules[m[1].toUpperCase()]
    if (!mod) { setError(`Module ${m[1]} does not exist in the database`); return }
    if (pump ? mod.type !== 'MOTOR' : mod.type !== 'PID') { setError(`${pending.item} needs a ${pump ? 'motor' : 'PID loop'} module`); return }
    let e: string | null
    if (pump) e = addAnimDynamo(pending.pic, 'PUMPS_ANIM', pending.x, pending.y, mod.tag)
    else {
      const id = usePictures.getState().addElement(pending.pic, { type: 'dynamo', x: pending.x, y: pending.y, tag: mod.tag })
      e = id ? null : 'The dynamo was not added (see the Event Journal)'
      if (!e) useStore.getState().logEvent('CONFIGURE', pending.pic, `Dynamo ${pending.item} added (DVSYS.${mod.tag})`)
    }
    if (e) { setError(e); return }
    useStore.getState().logEvent('CONFIGURE', pending.pic, `Dynamo ${pending.item} from the frsModules set: Dynamo Properties DVSYS.${mod.tag}`)
    onMessage(`${pending.item} added (DVSYS.${mod.tag})`)
    onPlaced(pending.pic)
    close()
  }
  return <SimulatorDialog className="module-download-dialog dvd" label="Dynamo Properties" onClose={close}>
    <div className="lib-dlg-fields dvd-panel">
      <p>Dynamo {pending.item} ({isHp ? 'frsModules_HighPerf' : isSfc ? 'frsSFCandPhases' : 'frsModules'})</p>
      <label>{isHp ? 'MODULE (replace MODULE with control module tag):' : isSfc ? 'MODULE (replace MODULE with SFC name):' : 'Substitution (module):'}
        <input aria-label="Substitution" value={text} autoFocus onChange={e => { setText(e.target.value); setError(null) }} placeholder={isHp ? 'FIC-20X' : isSfc ? 'STARTUP_T101' : 'DVSYS.MODULE'} />
      </label>
      {isHp && (
        <label>Friendly Name (optional, max 16 characters):
          <input aria-label="Friendly Name" value={friendly} maxLength={16} onChange={e => { setFriendly(e.target.value); setError(null) }} placeholder="Optional" />
        </label>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
    <div className="dvd-buttons"><button className="tbtn sm" onClick={ok}>OK</button><button className="tbtn sm" onClick={close}>Cancel</button></div>
  </SimulatorDialog>
}
