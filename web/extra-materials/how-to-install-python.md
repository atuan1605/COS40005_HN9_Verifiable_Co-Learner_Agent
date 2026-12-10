# How to install Python on Windows, macOS and Linux

This guide takes you from a computer with no Python to your first program running. You only need to follow the section for your own operating system, then continue with **Check that it works**.

## Before you start

Python is free and open source. You need the **Python 3** series. Python 2 reached its end of life on 1 January 2020 and should not be used for new work.

You need three things:

- a computer running Windows, macOS or Linux
- an internet connection to download the installer
- permission to install software (on a university or work computer you may need to ask the administrator)

Download Python only from the official website, python.org, or from your operating system's own package manager. Installers from other websites can contain unwanted software.

## Windows

### Option 1: Python install manager (recommended)

The Python install manager is the current official way to install Python on Windows. It installs Python for you and lets you keep several versions side by side.

- Open python.org/downloads in your browser, or open the Microsoft Store.
- Download and install **Python install manager**.
- Open **PowerShell** or **Command Prompt**.
- Install the latest Python 3 with the command below.

```
py install 3
```

When it finishes, close the terminal, open a new one, and type `python` to start the interpreter.

### Option 2: classic installer

Some older instructions use the classic installer, a file named like `python-3.x.x-amd64.exe`. If you use it, tick **Add python.exe to PATH** on the first screen before you choose **Install Now**. Without that box, Windows cannot find the `python` command in a terminal.

### Option 3: winget

If you are comfortable with the command line, Windows 10 and 11 include a package manager called winget.

```
winget search Python
winget install Python.PythonInstallManager
```

## macOS

macOS may already include a `python3` command that belongs to Apple's developer tools. Do not rely on it for your studies, because you cannot easily choose its version. Install your own copy with one of the options below.

### Option 1: official installer

- Open python.org/downloads/macos in your browser.
- Download the **macOS 64-bit universal2 installer** for the latest Python 3.
- Open the downloaded `.pkg` file and follow the steps.
- Open the **Python 3.x** folder in Applications and double-click **Install Certificates.command**. This lets Python make secure internet connections.

The universal2 installer works on both Apple silicon (M-series) and Intel Macs.

### Option 2: Homebrew

If you already use Homebrew, one command is enough.

```
brew install python
```

On macOS the command is usually `python3`, not `python`.

## Linux

Most Linux distributions already include Python 3. Check first:

```
python3 --version
```

If Python is missing, or you also need the tools for virtual environments and packages, use your distribution's package manager.

### Ubuntu and Debian

```
sudo apt update
sudo apt install python3 python3-venv python3-pip
```

### Fedora

```
sudo dnf install python3 python3-pip
```

### Arch Linux

```
sudo pacman -S python python-pip
```

Do not remove or replace the system Python on Linux. Many parts of the operating system depend on it.

## Check that it works

Open a terminal and ask Python for its version. Use `python` on Windows and `python3` on macOS and Linux.

```
python --version
python3 --version
```

You should see something like `Python 3.x.x`. Then start the interactive interpreter by typing `python` or `python3` on its own. You will see the prompt `>>>`. Type this line and press Enter:

```
print("Hello, Python!")
```

To leave the interpreter, type `exit()` and press Enter.

## Run your first file

Create a file called `hello.py` with this content:

```
name = input("What is your name? ")
print("Hello,", name)
```

In a terminal, move to the folder that holds the file, then run it:

```
python hello.py
```

On macOS and Linux, use `python3 hello.py`.

## Choose an editor

| Editor | Good for | Notes |
|---|---|---|
| IDLE | your very first programs | comes with the python.org installers |
| Visual Studio Code | most students | install the Python extension from Microsoft |
| PyCharm | larger projects | has a free edition |
| Thonny | beginners | shows variables step by step |

## Virtual environments and packages

A **virtual environment** is a private folder of packages for one project, so that two projects cannot disturb each other. Create one inside your project folder:

```
python -m venv .venv
```

Activate it. On Windows PowerShell:

```
.venv\Scripts\Activate.ps1
```

On macOS and Linux:

```
source .venv/bin/activate
```

Then install packages with **pip**, Python's package installer:

```
python -m pip install requests
```

Type `deactivate` to leave the environment.

## Common problems

### 'python' is not recognized, or command not found

The terminal cannot find Python. Close the terminal and open a new one. On Windows, try `py` instead of `python`, or run the installer again and tick **Add python.exe to PATH**. On macOS and Linux, try `python3`.

### Typing python opens the Microsoft Store

Windows has a shortcut that points to the Store. Open **Settings**, search for **App execution aliases**, and turn off the aliases for `python.exe` and `python3.exe` that point to the App Installer.

### PowerShell says running scripts is disabled

This appears when you activate a virtual environment. Allow local scripts for your own account only:

```
Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
```

### pip says the environment is externally managed

Newer Linux and Homebrew installations protect the system Python. Do not force the install. Create a virtual environment as shown above and install the package inside it.
