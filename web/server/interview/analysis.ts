import type { InterviewAnalysis } from '../../shared/interview'
import type { InterviewStore, StoredInterview } from '../storage/interview-store'

// Produces the analysis of an ended Interview. Null, or a throw, records a failure that the owning
// lecturer may retry.
export type AnalysisWriter = (interview: StoredInterview) => Promise<InterviewAnalysis | null>

export interface InterviewAnalysisWork {
  write: AnalysisWriter
  // Runs work once the reply is sent.
  defer: (work: () => Promise<void>) => void
}

// Claims the Interview's analysis and writes it after the reply. Nothing happens when somebody else
// is working on it or there is nothing to write.
export async function startAnalysis(store: InterviewStore, interview: StoredInterview, { write, defer }: InterviewAnalysisWork): Promise<void> {
  if (!await store.claimAnalysis(interview.id)) return
  defer(async () => {
    let analysis: InterviewAnalysis | null = null
    try {
      analysis = await write(interview)
    }
    catch (error) {
      console.error('The Interview analysis was not written', interview.id, error)
    }
    await store.saveAnalysis(interview.id, analysis)
  })
}

// Every analysis still wanted among these. A failed one waits for the lecturer to ask.
export async function startPendingAnalyses(store: InterviewStore, interviews: readonly StoredInterview[], work: InterviewAnalysisWork | undefined): Promise<void> {
  if (!work) return
  for (const interview of interviews) {
    if (interview.analysisStatus === 'pending') await startAnalysis(store, interview, work)
  }
}
