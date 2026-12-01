import { z } from 'zod'

export const mistakeAnalysisSchema = z.strictObject({
  mistakes: z.array(z.strictObject({
    evidenceRef: z.string().min(1).max(128),
    errorKind: z.enum(['syntax', 'runtime', 'logic', 'concept', 'strategy', 'slip']),
    observation: z.string().trim().min(1).max(240),
    confidence: z.enum(['low', 'medium', 'high']),
  })).min(1).max(3),
  pattern: z.enum(['new', 'recurring']).nullable(),
  suggestedFocus: z.enum(['syntax_fix', 'concept', 'strategy', 'none']),
})

export type MistakeAnalysis = z.infer<typeof mistakeAnalysisSchema>

// A chat message may contain a correct answer or too little evidence to diagnose.
export const chatAnalysisSchema = mistakeAnalysisSchema.extend({
  mistakes: z.array(mistakeAnalysisSchema.shape.mistakes.element).max(3),
})
