# Course content licence: Introduction to Programming with Python

`intro-python.json` is the importable course spec of the refreshed Python course. A lecturer imports
it on `/lecturer` as a draft, previews it and publishes it. This file is its licensing note and is
not imported. The licence below covers the course content only; the application code in this
repository is licensed separately and is not affected by it.

## Adapted source

- Course: Programming MOOC 2026, University of Helsinki, https://programming-26.mooc.fi/
- Credits page: https://programming-26.mooc.fi/credits/
- Source code of the material: https://github.com/rage/programming-26
- Edition used: the 2026 edition, parts 1 to 7

### Creators

- Course by the Agile Education Research group, University of Helsinki.
- Course material and exercises by Erkki Kaila, Antti Laaksonen and Matti Luukkainen.
- Some exercises by Arto Hellas.

### Licence

The source material is licensed under Creative Commons Attribution-NonCommercial-ShareAlike 4.0
International (CC BY-NC-SA 4.0), https://creativecommons.org/licenses/by-nc-sa/4.0/.

The terms that apply to this adaptation:

- **Attribution.** The names of the original authors are kept, with a link to the source and the
  licence, and the adaptation is marked as changed. The About page lists the same credits.
- **NonCommercial.** The adapted content is not used commercially without separate permission.
- **ShareAlike.** The adapted content in `intro-python.json` is shared under CC BY-NC-SA 4.0, the
  same licence as the source.

### What was adapted

The modules follow the topic order of parts 1 to 7: getting started, variables, arithmetic,
conditionals, loops, strings and functions (parts 1 to 3), then lists and tuples, dictionaries, file
handling, error handling, and modules and the standard library (parts 4 to 7). The materials, quiz
questions, exercises, tests, hint ladders and feedback were written for this course on that basis.
No source text is reproduced word for word. The modules already in the repository's earlier course
(getting started, variables, conditionals, loops, strings) were carried over with their exercise ids
and extended.

Scope decisions:

- The module on dictionaries is `dictionaries`, replacing the earlier listed `dictionaries_and_sets`:
  parts 4 to 7 do not teach sets. The earlier module had no content, so no student evidence refers
  to it.
- Nested lists (section 5.1) appear only as plain lists, and data processing (section 7.4) is left
  out.
- The exercise checks run in the browser sandbox, which has no files on disk. File content arrives
  as strings: the materials teach opening and writing files, and the exercises check the processing
  that follows.
- Random results and an own module file cannot be checked by a fixed test in the sandbox. They are
  taught and quizzed, and the exercises check the math and date functions that share the importing
  skill.

## Corpus sources for future work

These are recorded as reading material for the agents (retrieval) in future work. Nothing from them
is in `intro-python.json` today.

- **Think Python, 3rd edition**, by Allen B. Downey, O'Reilly Media, 2024.
  https://allendowney.github.io/ThinkPython/. The online edition is licensed under CC BY-NC-SA 4.0.
- **MIT 6.100L Introduction to CS and Programming using Python** (Fall 2022), by Dr. Ana Bell, MIT
  OpenCourseWare. https://ocw.mit.edu/courses/6-100l-introduction-to-cs-and-programming-using-python-fall-2022/.
  Terms of use: https://ocw.mit.edu/pages/privacy-and-terms-of-use/. OCW material is generally
  licensed under CC BY-NC-SA 4.0, but some items are marked with other terms or excluded (for
  example third-party images).

## Before redistributing adapted material

- Check the terms of each item used, not only the course or book as a whole. An MIT OCW item marked
  as excluded, or a figure credited to a third party in any source, is not covered by CC BY-NC-SA.
- Check the capstone's publication requirements (COS40005) before the course content is published
  outside the project, for example in a public release or a report appendix.
- Carry the attribution in this file with any copy or further adaptation of the content.
