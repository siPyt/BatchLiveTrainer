/** The classes the trainer is meant to cover. 7016, 7009 and DV-09 (chapter by chapter) have content; 7017 is a placeholder. */
export type CourseId = '7009' | '7016' | '7017' | 'DV-09'

export interface CourseInfo {
  id: CourseId
  built: boolean
}

export const COURSES: CourseInfo[] = [
  { id: '7016', built: true },
  { id: '7009', built: true },
  { id: '7017', built: false },
  { id: 'DV-09', built: true }
]

export const DEFAULT_COURSE: CourseId = '7016'

export const isCourseId = (v: unknown): v is CourseId => COURSES.some(c => c.id === v)

/** Implementation I courses that use DeltaV Operate (Run / Configure) rather than the Course 7016 Batch plant. */
export const isOperateCourse = (v: unknown): v is '7009' | 'DV-09' => v === '7009' || v === 'DV-09'
