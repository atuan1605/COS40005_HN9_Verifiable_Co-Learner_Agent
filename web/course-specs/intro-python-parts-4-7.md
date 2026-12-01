# Source record: Introduction to Programming with Python, parts 4 to 7

`intro-python-parts-4-7.json` is the importable course spec. It is imported on `/lecturer` as a draft and
previewed there. This file is the attribution record and is not imported.

## Source

- Course: Programming MOOC 2026, University of Helsinki, https://programming-26.mooc.fi/
- Credits page: https://programming-26.mooc.fi/credits/
- Source code of the material: https://github.com/rage/programming-26
- Edition used: the 2026 edition, parts 4 to 7

## Creators

- Course by the Agile Education Research group, University of Helsinki.
- Course material and exercises by Erkki Kaila, Antti Laaksonen and Matti Luukkainen.
- Some exercises by Arto Hellas.

## Licence

The source material is licensed under Creative Commons Attribution-NonCommercial-ShareAlike 4.0
International (CC BY-NC-SA 4.0), https://creativecommons.org/licenses/by-nc-sa/4.0/.

The licence requires that the names of the original authors are not removed, that adaptations are
shared under the same licence, and that the material is not used commercially without separate
permission.

## How this adaptation is used

The topic order of this draft follows the source parts: lists and tuples from parts 4 and 5, then
dictionaries from part 5, files and errors from part 6, and modules and libraries from part 7. Inside
the first module, tuples are introduced alongside lists, before dictionaries, so that the dictionary
module can lean on list and sequence basics. The modules were written for this draft, and the
attribution above travels with it, with the same licence applying to the adapted content.

## Scope decisions

- The dictionaries module is named `dictionaries`, although the stored course in
  `web/server/course/python-course.ts` lists `dictionaries_and_sets`. Parts 4 to 7 do not teach sets,
  so the old id would misdescribe the content. The rename is settled when the refreshed course is
  published, not here.
- There is no functions module in this draft. The function basics ship with the parts 1 to 3 draft,
  and part 4 more functions plus part 6 scope of variables are deliberately left out of this scope.
- Two source sections are deliberately left out. The nested lists section (5.1) is represented only
  by plain lists, since a second level of indexing is not needed for the exercises here. The data
  processing section of part 7 (7.4) is left out; this draft stops at modules and dates, and reading
  and writing structured data files belongs with the file handling module in a later pass.
- The exercise checks run in the browser sandbox, which has no files on disk to open. File content
  therefore arrives as strings: the materials teach opening and writing files, and the exercises
  verify the processing steps that follow, counting lines, splitting fields and formatting output.
- Random results differ on every run and an own module is a separate file, so neither can be checked
  by a fixed test in this sandbox. Random numbers and own modules are taught and quizzed, and the
  exercises verify the math and date functions that share the importing skill.
