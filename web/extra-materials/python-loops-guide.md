# Python loops guide

A loop runs the same lines of code more than once. Instead of writing `print` ten times, you write it once and tell Python how often to repeat it. This guide covers the two loops in Python, `for` and `while`, and the two statements that change how they run, `break` and `continue`.

## The for loop

A `for` loop takes the items of a collection one at a time. The collection can be a list, a string or any other group of values.

```
fruits = ["apple", "banana", "cherry"]
for fruit in fruits:
    print(fruit)
```

This prints `apple`, `banana` and `cherry`, each on its own line. The name `fruit` is the **loop variable**. Before each pass Python gives it the next item. A pass through the loop is called an **iteration**.

Two details matter. The line that starts the loop ends with a colon, and the lines that belong to the loop, called the **body**, are indented by four spaces. The first line that is not indented runs after the loop has finished.

A string is a collection of characters, so you can loop over it too:

```
for letter in "code":
    print(letter)
```

This prints `c`, `o`, `d` and `e` on four lines.

## Counting with range

Often you want to repeat something a fixed number of times. The function `range` produces a sequence of whole numbers for this.

```
for number in range(5):
    print(number)
```

This prints `0`, `1`, `2`, `3` and `4`. The count starts at zero and stops **before** the number you give. So `range(5)` has five numbers, but 5 is not one of them.

You can also give a start and a step:

| Call | Numbers produced |
|---|---|
| `range(4)` | 0, 1, 2, 3 |
| `range(2, 6)` | 2, 3, 4, 5 |
| `range(1, 10, 3)` | 1, 4, 7 |
| `range(5, 0, -1)` | 5, 4, 3, 2, 1 |

To see all the numbers at once, turn the range into a list with `list(range(2, 6))`.

A common pattern is to keep a running total. Create the variable before the loop and update it inside:

```
total = 0
for number in range(1, 6):
    total = total + number
print(total)
```

This prints `15`, the sum of 1 to 5.

If you need both the position and the item, use `enumerate` instead of counting by hand:

```
colours = ["red", "green"]
for position, colour in enumerate(colours, start=1):
    print(position, colour)
```

The output is `1 red` and then `2 green`.

## The while loop

A `while` loop repeats as long as a condition is true. Python checks the condition before every iteration, including the first one.

```
count = 3
while count > 0:
    print(count)
    count = count - 1
print("Go!")
```

This prints `3`, `2`, `1` and then `Go!`. If the condition is false at the start, the body does not run at all.

Something inside the body must move the condition towards false. Here it is the line that subtracts one from `count`. Without it the loop would never end.

Use `for` when you know what you are looping over, such as a list or a number of repeats. Use `while` when you do not know in advance how many times you need, for example when you keep halving a number until it is small enough:

```
value = 100
steps = 0
while value > 1:
    value = value // 2
    steps = steps + 1
print(steps)
```

This prints `6`.

## Leaving early with break

The statement `break` ends the loop at once. Python continues with the first line after the loop.

```
numbers = [7, 12, 5, 20]
for number in numbers:
    if number > 10:
        print("Found", number)
        break
```

This prints `Found 12` only. The loop stops there and never looks at 5 or 20.

`break` is also useful when you ask a user for input until they give a special word:

```
while True:
    word = input("Type a word, or stop: ")
    if word == "stop":
        break
    print("You typed", word)
```

The condition `True` never becomes false, so `break` is the only way out. Always check that such a loop has a `break` that can be reached.

## Skipping ahead with continue

The statement `continue` skips the rest of the current iteration and moves to the next one. The loop itself carries on.

```
for number in range(1, 8):
    if number % 2 == 0:
        continue
    print(number)
```

This prints `1`, `3`, `5` and `7`. When `number` is even, `continue` jumps over the `print`.

Be careful with `continue` in a `while` loop. If it skips the line that updates your counter, the same iteration repeats for ever. Update the counter before the `continue`.

## Loop else

A loop may have an `else` block. It runs when the loop finishes normally, and is skipped when the loop ends with `break`.

```
for number in [3, 5, 9]:
    if number % 2 == 0:
        print("There is an even number")
        break
else:
    print("All numbers are odd")
```

This prints `All numbers are odd`. You will not need this often, but it helps to recognise it.

## Nested loops

A loop inside another loop is a **nested loop**. For each iteration of the outer loop, the inner loop runs from start to finish.

```
for row in range(1, 4):
    line = ""
    for column in range(1, 4):
        line = line + str(row * column) + " "
    print(line)
```

The output is a small multiplication table: the lines `1 2 3`, `2 4 6` and `3 6 9`. The inner body runs 3 times 3, which is 9 times.

A `break` in a nested loop leaves only the loop that directly contains it. The outer loop keeps going. To stop both, put the loops in a function and use `return`.

## Common loop mistakes

### Stopping one number too early

`range(1, 10)` ends at 9, not 10. To include 10, write `range(1, 11)`.

### A while loop that never ends

If the condition never changes, the program keeps running. Press Ctrl+C in the terminal to stop it, then check which line should change the variable in the condition.

### Resetting the total inside the loop

If `total = 0` is inside the body, the total starts again on every iteration and ends up holding only the last value. Set it once, before the loop.

### Changing a list while looping over it

Removing items from a list during a `for` loop over that same list makes Python skip items. Build a new list instead:

```
numbers = [1, 2, 2, 3]
odd = []
for number in numbers:
    if number % 2 != 0:
        odd.append(number)
print(odd)
```

This prints `[1, 3]`.

### Wrong indentation

A line indented one level too far runs on every iteration. A line indented one level too little runs only once, after the loop. When the output repeats too much or too little, check the indentation first.
