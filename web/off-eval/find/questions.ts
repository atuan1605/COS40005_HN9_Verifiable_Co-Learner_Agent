// Questions a student might type after /find, over the four published Extra Materials of the
// demo course. `files` names the file or files that answer the question; none means Find must
// find nothing. They are worded as students ask, not copied from headings, and were written
// before anything was measured: do not reword one to improve the numbers.
export interface FindQuestion {
  question: string
  files: string[]
  // The section that answers it, where one section clearly does.
  section?: string
}

const install = '/extra-materials/how-to-install-python.pdf'
const history = '/extra-materials/history-of-python.pdf'
const loops = '/extra-materials/python-loops-guide.pdf'
const mistakes = '/extra-materials/common-novice-mistakes.pdf'

export const findQuestions: FindQuestion[] = [
  { question: 'how do I get python on my macbook', files: [install] },
  { question: 'windows says python is not recognised when I type it', files: [install], section: '\'python\' is not recognized, or command not found' },
  { question: 'which program should I write my code in as a beginner', files: [install], section: 'Choose an editor' },
  { question: 'how can I keep the packages of two projects separate', files: [install], section: 'Virtual environments and packages' },
  { question: 'who made python and when', files: [history], section: 'The beginning: Christmas 1989' },
  { question: 'is the language named after the snake?', files: [history], section: 'Why is it called Python?' },
  { question: 'why does old code with print "hi" not work any more', files: [history], section: 'Python 3: a deliberate break' },
  { question: 'who gets to decide on new features of the language', files: [history], section: 'Who decides what Python becomes?' },
  { question: 'how do I repeat something ten times', files: [loops], section: 'Counting with range' },
  { question: 'how can I stop a loop early once I found what I want', files: [loops], section: 'Leaving early with break' },
  { question: 'skip the even numbers and keep looping', files: [loops], section: 'Skipping ahead with continue' },
  { question: 'when should I use while instead of for', files: [loops], section: 'The while loop' },
  { question: 'my program keeps running forever, what did I do wrong', files: [loops], section: 'A while loop that never ends' },
  { question: 'how to print a times table with two loops', files: [loops], section: 'Nested loops' },
  { question: 'why does adding 1 to what the user typed give an error', files: [mistakes], section: 'Forgetting that input gives text' },
  { question: 'what is the difference between = and ==', files: [mistakes], section: 'Mixing up = and ==' },
  { question: 'my function shows None, why?', files: [mistakes], section: 'Printing instead of returning' },
  { question: 'I changed one list and the other one changed too', files: [mistakes], section: 'Lists that share the same data' },
  { question: 'why is 0.1 + 0.2 not equal to 0.3', files: [mistakes], section: 'Expecting exact decimals' },
  { question: 'how do I read a traceback', files: [mistakes], section: 'Reading error messages' },

  // Unrelated: no file covers these.
  { question: 'capital of Vietnam', files: [] },
  { question: 'how do I cook pho', files: [] },
  { question: 'what time does the library close', files: [] },
  { question: 'explain slicing', files: [] },
  { question: 'what is a decorator', files: [] },
  { question: 'how do I open and read a text file', files: [] },
  { question: 'how do dictionaries work', files: [] },
  { question: 'what is inheritance in classes', files: [] },
  { question: 'how do I connect to a SQL database', files: [] },
]
