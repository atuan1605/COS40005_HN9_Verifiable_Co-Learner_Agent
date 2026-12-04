import type { ActivityEvent, ActivityRecorder } from '../activity-recorder'
import { callWithin } from '../bounded-call'

const storageTimeoutMs = 1_000

// Use what the student wrote in this message, excluding the editor and quote.
export function chatWork(text: string): boolean {
  const pythonLine = /^[ \t]*(?:def\s+[A-Za-z_]\w*\s*\(|(?:for\s+\w+\s+in|while|if)\s+[^\n]+:[ \t]*$|(?:print|input)\s*\(|[A-Za-z_]\w*\s*=(?!=)\s*\S|(?:from\s+\w+(?:\.\w+)*\s+)?import\s+\w+|return[ \t]+(?:\S+|[^\n]+[+*/-][^\n]+)[ \t]*$)/m
  const inlineAnswer = /^(?:here is my code:\s*)?\x60([^\x60\r\n]+)\x60[.]?$/i.exec(text.trim())
  return /\x60{3}(?:python|py)[ \t]*\r?\n\s*[^\x60\s]/i.test(text)
    || pythonLine.test(text)
    || (inlineAnswer !== null && pythonLine.test(inlineAnswer[1] ?? ''))
    || /(?:^|[^\p{L}\p{N}_])(?:(?:my|the) (?:answer|solution) (?:is|would be)|(?:my )?answer\s*:|đáp án (?:của mình là|của em là|là))\s*\S/iu.test(text)
    || /^(?:i think )?it (?:prints|returns|evaluates to)\s+[^?]+$/i.test(text)
    || /\b(?:i (?:choose|chose|pick)|(?:em|mình|tôi) chọn)\s+(?:option\s+|đáp án\s+)?[A-D](?:[.!?,]|$)/iu.test(text)
}

export async function recordDiagnosticActivity(activity: ActivityRecorder | undefined, event: ActivityEvent) {
  if (!activity) return
  const write = await callWithin(storageTimeoutMs, signal => activity.record(event, signal))
  if (write.status === 'ok') return write.value
  console.error('Could not store the activity for Co-learner analysis.')
  return null
}
