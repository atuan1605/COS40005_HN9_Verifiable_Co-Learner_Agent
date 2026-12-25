import { sessionStudentId } from '../../shared/student-id'
import { apiRoute } from '../api-route'
import { handleStudentInterview, productionInterview } from '../interview'

export default apiRoute(async (event, context) => {
  const { interviews, ask, analysis } = productionInterview(event, context)
  return handleStudentInterview({
    sessionStudentId: await sessionStudentId(event),
    body: await readBody(event),
    interviews,
    ask,
    analysis,
  })
})
