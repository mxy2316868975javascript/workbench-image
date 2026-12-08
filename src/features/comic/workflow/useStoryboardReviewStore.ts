import { create } from 'zustand'
import type { StoryboardPage } from '@/lib/comic'
import type { StoryboardIssue } from '../storyboardQa'
import type { StoryboardReviewMode } from '../storyboardReview'

export type StoryboardReviewStatus = 'idle' | 'scanning' | 'fixing'

export interface StoryboardReviewReport {
  projectId: string
  storyboardHash: string
  issues: StoryboardIssue[]
  summary: string
  fixedCount: number
  preFixStoryboard: StoryboardPage[] | null
  scannedAt: number
  mode: StoryboardReviewMode
}

interface StoryboardReviewState {
  report: StoryboardReviewReport | null
  status: StoryboardReviewStatus
  error: string | null
  setReport: (report: StoryboardReviewReport) => void
  setStatus: (status: StoryboardReviewStatus) => void
  setError: (error: string | null) => void
  clear: () => void
}

/** 体检报告只活在这个浏览器会话里；刷新后由下一次生成/体检重新产生。 */
export const useStoryboardReviewStore = create<StoryboardReviewState>((set) => ({
  report: null,
  status: 'idle',
  error: null,
  setReport: (report) => set({ report }),
  setStatus: (status) => set({ status }),
  setError: (error) => set({ error }),
  clear: () => set({ report: null, status: 'idle', error: null }),
}))
