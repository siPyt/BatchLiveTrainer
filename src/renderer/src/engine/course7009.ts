import type { WModule } from './workshops'
import { COURSE_7009_CHAPTERS } from './course7009Registry'

/** Course 7009 (DeltaV Implementation I using DeltaV Operate) workshops, in chapter order. Shown on the Workshops page while class 7009 is selected. */
export const COURSE_7009: WModule[] = COURSE_7009_CHAPTERS.map(c => c.module)
