# Learning to program: common novice mistakes

Everyone who learns to program makes mistakes, and most beginners make the same ones. This document describes them with short Python examples, so that you can recognise each one quickly. Making a mistake is not a sign that you are bad at programming. Finding and fixing it is a large part of the skill.

## Reading error messages

When Python cannot run your program, it prints an error message called a **traceback**. Beginners often see the red text and start changing code at random. Read it instead, starting from the **last line**, which names the kind of error. The lines above show where it happened.

| Error | What it usually means |
|---|---|
| `SyntaxError` | the code is not valid Python, such as a missing colon or bracket |
| `IndentationError` | the spaces at the start of a line are wrong |
| `NameError` | you used a name that does not exist yet, often a typing mistake |
| `TypeError` | a value has the wrong type for what you asked |
| `ValueError` | the type is right but the value cannot be used |
| `IndexError` | the position is outside the list or string |
| `KeyError` | the dictionary has no such key |

For a syntax error, the real cause is sometimes on the line **above** the one Python points to, for example a bracket that was never closed.

## Mixing up = and ==

A single equals sign **assigns** a value to a name. A double equals sign **compares** two values.

```
score = 10
if score == 10:
    print("Full marks")
```

Writing `if score = 10:` is a syntax error. Read `=` as "gets" and `==` as "is equal to".

## Forgetting that input gives text

The function `input` always returns a string, even when the user types digits. In the next example, the variable stands for what a user typed:

```
age = "20"
print(age + "1")
```

This prints `201`, because `+` joins two strings. Writing `age + 1` raises a `TypeError`. Convert the text to a number first:

```
age = int("20")
print(age + 1)
```

This prints `21`. With real input you would write `age = int(input("Age: "))`. If the user types something that is not a whole number, `int` raises a `ValueError`.

## Indentation problems

Python uses indentation to decide which lines belong together. Compare this program:

```
temperature = 15
if temperature > 30:
    print("Hot")
    print("Drink water")
print("Done")
```

It prints only `Done`, because both indented lines belong to the `if`. Use four spaces for each level, and do not mix tabs and spaces.

## Off-by-one errors

Positions in a list or string start at **zero**. A list with three items has positions 0, 1 and 2.

```
names = ["An", "Binh", "Chi"]
print(names[0])
print(names[len(names) - 1])
```

This prints `An` and `Chi`. Writing `names[3]` raises an `IndexError`. You can also write `names[-1]` for the last item.

The same idea applies to `range`: `range(3)` gives 0, 1 and 2, and never 3. When a result is wrong by exactly one item, check the ends of your range first.

## Printing instead of returning

A function that **prints** a value shows it on the screen. A function that **returns** a value gives it back to the code that called it, so the program can use it.

```
def double(number):
    print(number * 2)

result = double(4)
print(result)
```

This prints `8` and then `None`. The function has no `return`, so Python returns `None`. The corrected version is:

```
def double(number):
    return number * 2

result = double(4)
print(result)
```

Now it prints `8`.

## Forgetting to call a function

Writing the name of a function without brackets does not run it.

```
def greet():
    return "Hello"

print(greet())
```

This prints `Hello`. Writing `print(greet)` prints something like `<function greet at 0x...>` instead.

## Lists that share the same data

Assigning a list to a second name does not copy it. Both names refer to the same list.

```
first = [1, 2]
second = first
second.append(3)
print(first)
```

This prints `[1, 2, 3]`. To make a separate copy, write `second = first.copy()`.

A related surprise: `append` and `sort` change the list and return `None`. So `numbers = numbers.sort()` loses your list. Write `numbers.sort()` on its own line, or use `sorted(numbers)` to get a new list.

## Comparing with or

This condition looks like English but does not do what it says:

```
answer = "no"
if answer == "yes" or "y":
    print("Confirmed")
```

It prints `Confirmed` even though the answer is `no`. Python reads it as two separate tests, and the string `"y"` on its own counts as true. Write each comparison in full, or use `in`:

```
answer = "no"
if answer in ("yes", "y"):
    print("Confirmed")
```

This prints nothing.

## Expecting exact decimals

Computers store most decimal numbers approximately. `0.1 + 0.2` gives `0.30000000000000004`, so `0.1 + 0.2 == 0.3` is `False`. Round the number for display with `round(total, 2)`, and do not compare decimals with `==`.

## Habits that prevent mistakes

- **Write a little, then run it.** If you write fifty lines before the first run, any of them could be the problem.
- **Use clear names.** `total_price` tells you more than `x`.
- **Do not reuse built-in names.** A variable called `list` or `str` hides the built-in one.
- **Predict before you run.** Say what you expect, then compare it with the real output.
- **Print the values you are unsure of.** `print(repr(value))` shows whether you have text or a number.
- **Change one thing at a time.** Then you know which change fixed the problem.
- **Test the edges.** Try an empty list, zero and a very large number.

## When you are stuck

First, say the problem out loud in plain words: what you expected, what happened, and on which line. Explaining it often shows you the mistake. Next, make the program smaller until only the part that fails remains. Then look up the exact error message in the official documentation at docs.python.org.

If you ask someone for help, show the code, the full error message and what you have already tried. Try to understand the fix before you use it, because the same mistake is likely to come back.
