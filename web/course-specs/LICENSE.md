# Course content licence: Introduction to Programming with Python

`intro-python.json` is the importable course spec of the refreshed Python course. A lecturer imports
it on `/lecturer` as a draft, previews it and publishes it. This file is its licensing note and is
not imported. The licence below covers the course content only; the application code in this
repository is licensed separately and is not affected by it.

## Adapted source

- Course: Programming MOOC 2026, University of Helsinki, https://programming-26.mooc.fi/
- Credits page: https://programming-26.mooc.fi/credits/
- Source code of the material: https://github.com/rage/programming-26
- Edition used: the 2026 edition, parts 1 to 5 (sections 1.1 to 5.4, without 4.1 on Visual Studio Code)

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

The course follows parts 1 to 5 of the source in ten modules over five parts:

| Part | Modules | Source sections |
|---|---|---|
| Part 1: First programs | getting started, variables, arithmetic | 1.1 to 1.4 |
| Part 2: Choices and loops | conditionals, loops | 1.5, 2.1 to 2.4, 3.1, 3.3 |
| Part 3: Strings and functions | strings, functions | 3.2, 3.4, 4.2 |
| Part 4: Lists | lists | 4.3 to 4.6 |
| Part 5: More data structures | references and more lists, dictionaries and tuples | 5.1 to 5.4 |

The materials are condensed rewrites of those sections: the explanations, code examples and key
points were written for this course on the source's topics and order, and no section is reproduced
word for word. Section 4.1 (Visual Studio Code) is left out because practice runs in the course's own
sandbox. Parts 6 and 7 (files, errors, modules and the standard library) are no longer part of the
course.

The source's exercises are checked by its own test system and its quizzes live in a separate quiz
service; neither is in the source repository. So every exercise test, reference solution, quiz
question, hint ladder and feedback text was written for this course. Each module keeps three
exercises, checked by expressions the browser sandbox evaluates, so the source's input and output
exercises were adapted into functions (for example "The longest string", "Remove the smallest" and
"The oldest person" from part 5). Exercises already in the repository's earlier course keep their
ids so students' evidence still counts.

### Adapted images

Twelve diagrams from the source are used, converted to WebP and stored in the `course-images`
bucket under `intro_python/helsinki/`. Each is shown with alt text and the caption "Diagram adapted
from the University of Helsinki MOOC, CC BY-NC-SA 4.0".

| File | Source | Module |
|---|---|---|
| `1_4_1.webp` | part 1, section 4: operands and operators | arithmetic |
| `1_5_1.webp` | part 1, section 5: an if block | conditionals |
| `2_2_2.webp` | part 2, section 2: if, elif and else | conditionals |
| `3_1_1.webp` | part 3, section 1: a while loop | loops |
| `3_3_1.webp` | part 3, section 3: break and continue | loops |
| `3_2_1.webp` | part 3, section 2: string indexes | strings |
| `3_2_3.webp` | part 3, section 2: a slice | strings |
| `4_3_1.webp` | part 4, section 3: list indexes | lists |
| `4_3_2.webp` | part 4, section 3: inserting an item | lists |
| `4_4_1.webp` | part 4, section 4: a for loop over a list | lists |
| `5_2_1.webp` | part 5, section 2: a reference | references and more lists |
| `5_2_5.webp` | part 5, section 2: two references to one list | references and more lists |

## Course illustrations

The pictures on the student's **My courses** page are in `web/public/course-illustrations/`. They are
not part of the course spec, and each keeps its own licence. The public home page's Resources carries
the same credits.

| File | Course | Source | Creator | Licence |
|---|---|---|---|---|
| `intro-python.webp` | Introduction to Programming with Python (`intro_python`) | "The mediocre programmer", https://www.peppercarrot.com/en/viewer/misc__2020-05-01_the-mediocre-programmer_by-David-Revoy.html | David Revoy, based on a book by Craig Maloney | CC BY 4.0, https://creativecommons.org/licenses/by/4.0/ |

Changes: cropped from the square original to 3:2, resized to 720 by 480 and converted to WebP.

The creator's page adds the note "AI derivation prohibited"
(https://www.davidrevoy.com/article1178/license-update-ai-derivation-prohibited-on-all-my-art-lore-stories-and-comics):
do not use this picture to generate AI-made images or other derivatives.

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
