import { create } from 'zustand'
import { useStore } from './store'
import { useSecurity } from './security'
import { libraryHooks } from './libraryStore'

// Course 7009 Module 4 (PDF pp 209-218): ISA-18.2 In-Context Operator Alarm Help.
// Configured per module alarm (e.g. LI-101/HI_ALM) in DeltaV Explorer or modified in DeltaV Operate
// (with Edit + Download privileges), downloaded with the module and under the Workstation (PROPLUS).

export const ALARM_HELP_CLASSIFICATIONS = [
  'Undetermined',
  'Process Safety',
  'Environmental Protection',
  'Asset Protection',
  'Product Quality'
] as const
export type AlarmHelpClassification = typeof ALARM_HELP_CLASSIFICATIONS[number]

/** Default named set dv_alm_ttr (p 214): 10 Less than 10 minutes, 30 Less than 30 minutes, 255 No limit on time to respond. */
export const ALARM_HELP_TTR = [
  'Less than 10 minutes',
  'Less than 30 minutes',
  'No limit on time to respond'
] as const
export type AlarmHelpTtr = typeof ALARM_HELP_TTR[number]

/** Default named set dv_alm_coi (p 214): 0 Undetermined, 1 Minor, 2 Serious, 3 Severe. */
export const ALARM_HELP_COI = [
  'Undetermined',
  'Minor',
  'Serious',
  'Severe'
] as const
export type AlarmHelpConsequence = typeof ALARM_HELP_COI[number]

export const MAX_ALARM_HELP_TEXT = 500

export interface AlarmHelpEntry {
  tag: string
  alarmName: string
  classification: AlarmHelpClassification
  enabled: boolean
  /** Text 1 (dv_alm_help_text = 1: Recommended action). */
  recommendedAction: string
  /** Text 2 (dv_alm_help_text = 2: Probable cause). */
  probableCause: string
  /** Text 3 (dv_alm_help_text = 3: Design information). */
  designInfo: string
  timeToRespond: AlarmHelpTtr
  consequence: AlarmHelpConsequence
}

export const alarmHelpKey = (tag: string, alarmName: string): string =>
  `${tag.trim().toUpperCase()}/${alarmName.trim().toUpperCase()}`

export function defaultAlarmHelpEntry(tag: string, alarmName: string): AlarmHelpEntry {
  return {
    tag: tag.trim().toUpperCase(),
    alarmName: alarmName.trim().toUpperCase(),
    classification: 'Undetermined',
    enabled: false,
    recommendedAction: '',
    probableCause: '',
    designInfo: '',
    timeToRespond: 'No limit on time to respond',
    consequence: 'Undetermined'
  }
}

export function alarmHelpError(entry: Pick<AlarmHelpEntry, 'recommendedAction' | 'probableCause' | 'designInfo'>): string | null {
  if (entry.recommendedAction.length > MAX_ALARM_HELP_TEXT) return `Recommended Action exceeds ${MAX_ALARM_HELP_TEXT} characters`
  if (entry.probableCause.length > MAX_ALARM_HELP_TEXT) return `Probable Cause exceeds ${MAX_ALARM_HELP_TEXT} characters`
  if (entry.designInfo.length > MAX_ALARM_HELP_TEXT) return `Design Information exceeds ${MAX_ALARM_HELP_TEXT} characters`
  return null
}

interface AlarmHelpState {
  configured: Record<string, AlarmHelpEntry>
  moduleDownloaded: Record<string, AlarmHelpEntry>
  workstationDownloaded: Record<string, AlarmHelpEntry>
  workstationDownloadedAt: number | null
}

const initialState = (): AlarmHelpState => ({
  configured: {},
  moduleDownloaded: {},
  workstationDownloaded: {},
  workstationDownloadedAt: null
})

export const useAlarmHelp = create<AlarmHelpState>(() => initialState())

libraryHooks.reset.push(() => useAlarmHelp.setState(initialState()))

function requireKey(lock: 'CAN_CONFIGURE' | 'CAN_DOWNLOAD', action: string): string | null {
  const sec = useSecurity.getState()
  if (sec.locked) return 'Workstation is locked (FlexLock)'
  return sec.requireLock(lock, action) ? null : `Requires the ${lock === 'CAN_CONFIGURE' ? 'Can Configure' : 'Can Download'} key`
}

/** DeltaV Explorer > Module > Alarm (e.g. HI_ALM) > Properties (pp 212-216). */
export function configureAlarmHelp(
  tag: string,
  alarmName: string,
  patch: Partial<Omit<AlarmHelpEntry, 'tag' | 'alarmName'>>
): string | null {
  const key = alarmHelpKey(tag, alarmName)
  const err = requireKey('CAN_CONFIGURE', `Configure Alarm Help ${key}`)
  if (err) return err
  const current = useAlarmHelp.getState().configured[key] ?? defaultAlarmHelpEntry(tag, alarmName)
  const next: AlarmHelpEntry = { ...current, ...patch, tag: current.tag, alarmName: current.alarmName }
  const textErr = alarmHelpError(next)
  if (textErr) return textErr
  useAlarmHelp.setState(s => ({ configured: { ...s.configured, [key]: next } }))
  useStore.getState().logEvent('CONFIGURE', next.tag, `${next.alarmName} Alarm Help configured (${next.classification}, enabled=${next.enabled})`)
  return null
}

/** Called when a module is downloaded so its configured Alarm Help transfers with the module (Step 5, p 217). */
export function syncModuleAlarmHelpDownload(tag: string): void {
  const upper = tag.trim().toUpperCase()
  const prefix = `${upper}/`
  const { configured, moduleDownloaded } = useAlarmHelp.getState()
  const matching = Object.entries(configured).filter(([k]) => k.startsWith(prefix))
  if (!matching.length) return
  const next = { ...moduleDownloaded }
  for (const [k, v] of matching) next[k] = { ...v }
  useAlarmHelp.setState({ moduleDownloaded: next })
  useStore.getState().logEvent('CONFIGURE', upper, 'Module Alarm Help downloaded')
}

/** DeltaV Explorer > Workstation (PROPLUS) > Download > Alarm Help (Step 6, p 217). */
export function downloadWorkstationAlarmHelp(workstation = 'PROPLUS'): string | null {
  const err = requireKey('CAN_DOWNLOAD', `Download Alarm Help to ${workstation}`)
  if (err) return err
  const { configured, moduleDownloaded } = useAlarmHelp.getState()
  // Transfer module-downloaded (and any configured) Alarm Help entries to the workstation operator database.
  const merged: Record<string, AlarmHelpEntry> = {}
  for (const [k, v] of Object.entries(configured)) merged[k] = { ...v }
  for (const [k, v] of Object.entries(moduleDownloaded)) merged[k] = { ...v }
  useAlarmHelp.setState({ workstationDownloaded: merged, workstationDownloadedAt: Date.now() })
  useStore.getState().logEvent('CONFIGURE', workstation, 'Workstation Alarm Help downloaded')
  return null
}

/** DeltaV Operate > Alarm Help faceplate > Modify Alarm Help > Save (pp 211, 218 Steps 11-13). */
export function saveOperateAlarmHelp(
  tag: string,
  alarmName: string,
  patch: Pick<AlarmHelpEntry, 'recommendedAction' | 'probableCause' | 'designInfo'>
): string | null {
  const key = alarmHelpKey(tag, alarmName)
  const err = requireKey('CAN_CONFIGURE', `Modify Alarm Help ${key}`) ?? requireKey('CAN_DOWNLOAD', `Modify Alarm Help ${key}`)
  if (err) return 'Modifying Alarm Help in DeltaV Operate requires Edit (Can Configure) and Download privileges'
  const textErr = alarmHelpError(patch)
  if (textErr) return textErr
  const current = useAlarmHelp.getState().configured[key] ?? useAlarmHelp.getState().workstationDownloaded[key] ?? defaultAlarmHelpEntry(tag, alarmName)
  const next: AlarmHelpEntry = { ...current, ...patch, enabled: true }
  useAlarmHelp.setState(s => ({ configured: { ...s.configured, [key]: next } }))
  useStore.getState().logEvent('CONFIGURE', next.tag, `${next.alarmName} Alarm Help saved in DeltaV Operate`)
  return null
}

/** DeltaV Operate > Alarm Help faceplate > Download (p 218 Step 14). */
export function downloadOperateAlarmHelp(tag: string, alarmName: string): string | null {
  const key = alarmHelpKey(tag, alarmName)
  const err = requireKey('CAN_DOWNLOAD', `Download Alarm Help ${key}`)
  if (err) return err
  const entry = useAlarmHelp.getState().configured[key]
  if (!entry) return `No configured Alarm Help found for ${key}; click Save first`
  useAlarmHelp.setState(s => ({
    moduleDownloaded: { ...s.moduleDownloaded, [key]: { ...entry } },
    workstationDownloaded: { ...s.workstationDownloaded, [key]: { ...entry } },
    workstationDownloadedAt: Date.now()
  }))
  useStore.getState().logEvent('CONFIGURE', entry.tag, `${entry.alarmName} Alarm Help downloaded in DeltaV Operate`)
  return null
}

export function recordAlarmHelpViewed(tag: string, alarmName: string): void {
  useStore.getState().logEvent('DIAGNOSTIC', tag.trim().toUpperCase(), `Alarm Help opened (${alarmName.trim().toUpperCase()})`)
}
