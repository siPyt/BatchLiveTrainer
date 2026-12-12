import type { useStore } from './store'
import type { useSecurity } from './security'
import type { useSystem } from './systemPreferences'
import type { useLibrary } from './libraryStore'
import type { usePictures } from './pictureStore'
import type { WModule } from './workshops'
import type { StepCheck } from './workshopChecks'
import { COURSE_7009_CHAPTER1 } from './course7009Ch1Workshops'
import { COURSE_7009_CHAPTER2 } from './course7009Ch2Workshops'
import { COURSE_7009_CHAPTER3 } from './course7009Ch3Workshops'
import { COURSE_7009_CHAPTER4 } from './course7009Ch4Workshops'
import { COURSE_7009_CHAPTER5 } from './course7009Ch5Workshops'
import { COURSE_7009_CHAPTER6 } from './course7009Ch6Workshops'
import { COURSE_7009_CHAPTER7 } from './course7009Ch7Workshops'
import { COURSE_7009_CHAPTER8 } from './course7009Ch8Workshops'
import { COURSE_7009_CHAPTER9 } from './course7009Ch9Workshops'
import { checkCourse7009Ch1 } from './course7009Ch1Checks'
import { checkCourse7009Ch2 } from './course7009Ch2Checks'
import { checkCourse7009Ch3 } from './course7009Ch3Checks'
import { checkCourse7009Ch4 } from './course7009Ch4Checks'
import { checkCourse7009Ch5 } from './course7009Ch5Checks'
import { checkCourse7009Ch6 } from './course7009Ch6Checks'
import { checkCourse7009Ch7 } from './course7009Ch7Checks'
import { checkCourse7009Ch8 } from './course7009Ch8Checks'
import { checkCourse7009Ch9 } from './course7009Ch9Checks'

export interface Course7009Ctx {
  main: ReturnType<typeof useStore.getState>
  security: ReturnType<typeof useSecurity.getState>
  system: ReturnType<typeof useSystem.getState>
  library: ReturnType<typeof useLibrary.getState>
  pictures: ReturnType<typeof usePictures.getState>['pictures']
  subscribedAreas: string[] | null
}

export interface Course7009Chapter {
  number: number
  prefix: string
  module: WModule
  check: (ctx: Course7009Ctx) => StepCheck[]
}

export const COURSE_7009_CHAPTERS: Course7009Chapter[] = [
  { number: 1, prefix: '7009-ch1-', module: COURSE_7009_CHAPTER1, check: ctx => checkCourse7009Ch1(ctx.main.eventLog, ctx.pictures) },
  { number: 2, prefix: '7009-ch2-', module: COURSE_7009_CHAPTER2, check: ctx => checkCourse7009Ch2(ctx.main.areas, ctx.main.hardware, ctx.main.eventLog, ctx.subscribedAreas) },
  { number: 3, prefix: '7009-ch3-', module: COURSE_7009_CHAPTER3, check: ctx => checkCourse7009Ch3(ctx) },
  { number: 4, prefix: '7009-ch4-', module: COURSE_7009_CHAPTER4, check: ctx => checkCourse7009Ch4(ctx) },
  { number: 5, prefix: '7009-ch5-', module: COURSE_7009_CHAPTER5, check: ctx => checkCourse7009Ch5(ctx) },
  { number: 6, prefix: '7009-ch6-', module: COURSE_7009_CHAPTER6, check: ctx => checkCourse7009Ch6(ctx) },
  { number: 7, prefix: '7009-ch7-', module: COURSE_7009_CHAPTER7, check: ctx => checkCourse7009Ch7(ctx) },
  { number: 8, prefix: '7009-ch8-', module: COURSE_7009_CHAPTER8, check: ctx => checkCourse7009Ch8(ctx) },
  { number: 9, prefix: '7009-ch9-', module: COURSE_7009_CHAPTER9, check: ctx => checkCourse7009Ch9(ctx) }
]

export const course7009ChapterFor = (workshopId: string): Course7009Chapter | undefined =>
  COURSE_7009_CHAPTERS.find(c => workshopId.startsWith(c.prefix))
