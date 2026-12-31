---
name: depot
description: Take UI parts, styles, code or text parts from Depot, the own part store of the company, or send a changed part back. Use when the user says "take the button from Depot", "send this back", "is there a part for", before you write a new UI component in a project that has a depot.json, and when `depot` says "decision for you" or "conflict".
---

# Depot

The parts of a project are in the folder that `depot.json` names, for example `src/depot/button`. `README.md` in that folder lists them. They are normal files: change them there.

| The user wants | Do |
|---|---|
| A part | `depot find button`, then `depot add button`. Look in the README of the folder first: it can be there already |
| Give a change back | `depot send button --note "red border"`. The note says what is different, for people. It goes to all projects at their next build, so send only what the user asked for |
| A new part | `depot new date-field --kind ui --about "One sentence"`, put the files beside `part.json`, then `depot send date-field --note "first version"` |
| Know what is different | `depot status` |
| The old version | In this project: `depot hold button 12`. For all: "Take back" on the page |

New versions come in by themselves: `depot install` runs before each build. Do not run it without a reason.

**A conflict:** `depot install button --merge` writes the usual marks. Solve them so that both changes stay, run the `check` of `depot.json`, then tell the user what you kept.

**Refused:** `depot status` says why. Often a package is missing: run the command that it names, then `depot install button`.

**A part cannot have** test files, config files, `package.json`, `CLAUDE.md` or files that start with a dot. Tests stay outside of the folder of the part.

**A view** (generative UI) uses only the field `view` in `part.json`: `use`, `properties` with plain data, `children`. Give each property that is not necessary a default value and a `?`. Only add properties, never remove one.

No command `depot`: `curl -fsSL https://brotion.backant.io/depot/get | sh`. Exit code 3: the user makes a key on https://brotion.backant.io/depot/keys and runs `depot login` alone. Never ask for the key in the chat.
