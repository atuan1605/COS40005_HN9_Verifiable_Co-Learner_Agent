# The history of Python

Python is one of the most widely used programming languages in the world. It started as one person's holiday project and grew into a language shaped by a large international community. This document tells that story.

## The beginning: Christmas 1989

Python was created by **Guido van Rossum**, a Dutch programmer working at CWI (Centrum Wiskunde & Informatica), a research institute for mathematics and computer science in Amsterdam. During the Christmas holiday of 1989 he began writing an interpreter for a new scripting language as a hobby project to keep himself busy while the office was closed.

Van Rossum had earlier worked on **ABC**, a language designed to teach programming to beginners. ABC was easy to read, but it was hard to extend and could not talk to the operating system well. Python kept ABC's readability and its use of indentation to group statements, and added what ABC lacked: modules, exceptions, and the ability to extend the language with code written in C. Ideas for exceptions and modules also came from **Modula-3**.

## Why is it called Python?

The language is not named after the snake. Van Rossum was reading the published scripts of **Monty Python's Flying Circus**, a British comedy series, and wanted a name that was short, unique and slightly mysterious. The snake logo came later.

## First releases

In **February 1991** van Rossum published Python 0.9.0 on the alt.sources newsgroup. This early version already had classes with inheritance, exception handling, functions, and the core data types list, dict and str.

**Python 1.0** was released in January 1994. It added functional programming tools: `lambda`, `map`, `filter` and `reduce`.

## Python 2

**Python 2.0** was released on 16 October 2000. Its main additions were:

- **list comprehensions**, a compact way to build a list, borrowed from languages such as Haskell
- a garbage collector that can free objects which refer to each other in a cycle
- support for Unicode text

At about the same time, development became more open. New ideas were proposed in documents called **PEPs** (Python Enhancement Proposals), which anyone could read and discuss. In 2001 the **Python Software Foundation** was created to look after the language and its legal rights.

Later 2.x releases added many features that Python programmers still use. Python 2.2 introduced generators and unified types and classes, and Python 2.5 added the `with` statement. The last version of this line, **Python 2.7**, was released in 2010 and reached its end of life on **1 January 2020**.

## Python 3: a deliberate break

By the mid-2000s some early design decisions were causing confusion that could not be fixed without breaking old programs. **Python 3.0**, released on 3 December 2008, made those changes. Code written for Python 2 often did not run on Python 3.

| Topic | Python 2 | Python 3 |
|---|---|---|
| Printing | `print "hi"` is a statement | `print("hi")` is a function |
| Dividing integers | `7 / 2` gives `3` | `7 / 2` gives `3.5` |
| Text | two types, `str` and `unicode` | `str` is always Unicode |
| Reading input | `raw_input()` | `input()` |

The move was slow. Many large libraries needed years to support Python 3, and for a long time programmers had to choose between the two. Today Python 3 is simply "Python".

## Modern Python 3

Since 2008, new versions have steadily added features. Since version 3.9 there has been a new release every October.

| Version | Year | Highlight |
|---|---|---|
| 3.4 | 2014 | `asyncio` for asynchronous programs, and pip included by default |
| 3.5 | 2015 | `async` and `await` keywords |
| 3.6 | 2016 | f-strings, such as `f"Total: {total}"` |
| 3.7 | 2018 | data classes |
| 3.8 | 2019 | the assignment expression `:=` |
| 3.10 | 2021 | structural pattern matching with `match` and `case` |
| 3.11 | 2022 | much faster execution and clearer error messages |
| 3.12 | 2023 | more flexible f-strings |
| 3.13 | 2024 | experimental free-threaded build and just-in-time compiler |
| 3.14 | 2025 | template strings, and official support for the free-threaded build |

## Who decides what Python becomes?

For almost thirty years van Rossum had the final word on the language. The community gave him the title **Benevolent Dictator For Life**. In July 2018, after a long and heated debate about the assignment expression `:=` (PEP 572), he announced that he was stepping down from that role.

The community voted on a new way to govern itself. Since 2019 a **Steering Council** of five people, elected by the core developers, makes the final decisions.

## The philosophy of Python

Python's values are summed up in **The Zen of Python**, a short list written by Tim Peters. You can read it by running this line in the interpreter:

```
import this
```

Some of its best-known lines are:

- Beautiful is better than ugly.
- Explicit is better than implicit.
- Simple is better than complex.
- Readability counts.

Another document, **PEP 8**, is the style guide most Python programmers follow: four spaces for each level of indentation, `snake_case` for variables and functions, and `CapWords` for class names.

## Why Python became so popular

- **It is easy to read.** Programs look close to plain English, which suits beginners and teams.
- **It comes with "batteries included".** The standard library handles files, dates, mathematics, the web and much more.
- **It has a huge package collection.** The Python Package Index (PyPI), started in 2003, holds hundreds of thousands of packages.
- **It dominates data science and artificial intelligence.** Libraries such as NumPy, pandas, Jupyter, scikit-learn and PyTorch made Python the usual choice for researchers.
- **It runs almost everywhere**, from tiny microcontrollers to the servers of large companies.

## Where Python is used today

Python is used to build websites, analyse data, train machine learning models, automate repetitive tasks, test software and teach programming. Large organisations such as Google, Instagram, Spotify and NASA use it in their work.

A language that began as a holiday project is now often the first one a student learns. That is no accident: from the start, Python was designed to be read by people as much as to be run by computers.
