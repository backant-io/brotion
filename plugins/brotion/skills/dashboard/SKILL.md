---
name: dashboard
description: Make or change a dashboard, the map of the business, overview page, area page, project page or project template on the board (Brotion). Use when the user wants an overview, a calendar, a chart, a kanban or timeline view, a cover with important papers, links to areas, a new project, or says that a page of the board looks bad.
---

# Dashboards

A dashboard is a code block on a page. Its first line is `# dashboard`, and the rest is a short recipe in YAML. Brotion draws it as a live page: people click, move and finish tasks there, and the changes go into the databases. You write only the recipe. The colors, fonts and forms come from the brand, so each page looks the same, and you do not have to see it.

AFFiNE without our change shows the recipe as text and breaks nothing.

## Make a page

1. Take the nearest file from `templates/`: `home.yaml` (company), `area.yaml` (one business or department), `project.yaml` (one project with its own tasks).
2. Read the real names: `list_docs` for pages, `read_database_columns` for columns and options. A name in the recipe must be the same, letter for letter.
3. Save the recipe as a file and run `node check.cjs FILE` in the folder of this skill. Correct each line that it prints.
4. Make the page with `create_doc` and `folderId`, then `append_block` with `type: "code"`, `language: "yaml"`, `text`: the recipe. The dashboard is the first block on the page.
5. Read the page back with `read_doc` and give the user the link.

Change a page: read the code block with `read_doc`, change only the necessary lines, check, then write it with `edit_block_text` (`edits: [{old_str, new_str}]`). Two people can change it at the same time, so send the `revision` of your last read as `expectedRevision`.

## The recipe

```yaml
# dashboard
colors: {Shop: ops, Studio: sales}   # a color for each option of the column Business
widgets:
  - {type: hero, tasks: Tasks, dates: Dates, decisions: Decisions}
  - {type: view, from: Tasks, where: {Status: not Done}, views: [list, board], span: 7}
```

- `from`: the title of the page that has the database. A page with more than one database: `Page title / Database title`. A database on the same page: its own title. The same page comes first.
- `span`: width from 3 to 12. Parts that together have 12 are side by side. `height`: a fixed height in pixels, the rest scrolls. People change order and size with the mouse ("Arrange"), so do not put them back.
- `tables: hidden` beside `colors`: the databases on the same page are not drawn a second time as raw tables. A button shows them.
- `where`: all lines must be true. `me` is the person who looks at the page. `not X`, a list `[A, B]` for "one of", `empty`.
- Colors: sales, marketing, support, finance, people, dev, ops, legal. Symbols: the same names and office, energy, holding, book.

| type | What it shows | Fields (*must be there) |
|---|---|---|
| hero | The head: date of today, or `title: page` for the name of the page. One sentence with the state, the next five dates, buttons | title, text, color, tasks, dates, decisions, buttons: `{label, add: Database}`, `{label, template: Page title}`, `{label, to: Page title}`, `{label, url}` |
| view | A database: `views: [list, board, month, week, agenda, timeline, gallery, table]`, the first is the start | from*, views, where, group, sort (`-Due` for down), date, fields, color (a column), limit, people (`all` or `false`), `late: false` when the date is not a deadline, sum (a number column: on the map the card shows its sum from far away) |
| calendar | One calendar from more databases: `from: [{db: Dates}, {db: Tasks, where: {Owner: me}}, google]` | from*, views: [month, week, agenda], color |
| decide | Open decisions with the advice and one click to decide. Columns: Status (Open, Decided), By, Advice, Answer | from*, where, limit |
| numbers | Large numbers with a goal: `{label, unit, now: Database.Column, goal: Database.Column}`. The last value until today, against the next goal | items* |
| chart | Lines over time: `{label, as: goal, value: Database.Column}`. `as` is real, goal or likely. To compare more things of the same kind, use `color` and no `as` | lines*, unit, until |
| doors | Large links to areas: `{title, to, color, symbol, text, tasks: {from, where}, dates: {from, where}, links: [Page title]}` | items*, style: small |
| papers | Important pages as covers: `{to, label, color, text}` | items* |
| recent | Pages that changed last | limit |
| team | People and AI co-workers with their open tasks: `{name, text, color, symbol, tasks: Database, to}` | items* |
| text | A short text with `**bold**` and lists | text*, color |
| step | One step of the business: a sentence, the real number and the next goal, what we believe, the next task with its result, papers. The tables for `tasks` and `beliefs` have a column Step with the title of this part | title*, text, now, goal (`Database.Column`), unit, rate (`1 of 5`: how many come from the step before), tasks, beliefs, papers: `[{to, label}]`, color |
| talks | Changes that Claude proposes after a recorded talk, with yes and no (`live/talks.mjs`) | from*, into*: the tables that a yes can change, limit |

## The map

`layout: map` draws the same parts on one surface without an end. People pull it, go nearer and farther, with a mouse, a touchpad or their fingers. Far away each part says its name and its number, near it is complete. Use it for the first page of a company: it shows how the business works, and each task stands at the step that it moves.

```yaml
# dashboard
layout: map
rows: [[Goal, Now, Talks], [How we earn], [Team, Papers]]      # the order on a wide screen
columns: [[Goal, Now, Talks, Team, Papers], [How we earn]]     # on a phone: not more than 2 columns
links: [{from: Team, to: Contact, text: look for contacts}]     # arrows between zones or parts, at most 5
zones:
  - {name: Goal, title: The company, text: One sentence, span: 6, parts: [...]}
  - name: How we earn
    text: The whole business in two sentences
    flow: true            # the parts are steps in one line, with the money at the end
    color: ops
    parts:
      - {type: step, title: Contact, now: Numbers / Weekly.Contacts, goal: Numbers / Goals.Contacts, tasks: Tasks, beliefs: Assumptions}
      - {type: step, title: Order, rate: 1 of 5, now: Numbers / Weekly.Orders, goal: Numbers / Goals.Orders, tasks: Tasks, beliefs: Assumptions}
```

- `name` of a zone is short: it is the button at the foot. `span` of a zone is the width in the 12 columns before the parts go to a new line.
- Put a zone under or above the step that it serves. Then the arrow is short.
- People move cards and zones by hand. Their places are `x` and `y` (wide screen) and `px` and `py` (phone) at the zone or part. Leave these numbers as they are when you change the recipe.
- "We are here" stands at the first step whose number is below its goal. You do not set it.
- Not more than 8 steps and 8 zones. A list on the map has `limit: 3` to `5`.
- A task belongs on the map only when you can say its **Result** in one short sentence and its **Step**. All other tasks have the status Later.
- The table for beliefs has the columns Step, Number, State (Guess, Checked, Wrong) and Basis (where the number comes from). A belief is one sentence that a customer, a contract or a test can prove.

## A good page

- It answers three questions from the top down: what is late or next, what waits for me, where do I find the rest.
- Not more than 9 parts. One hero. `papers` has the 3 to 6 papers that people really open, not all papers.
- An area page uses the same Tasks, Dates and Decisions as the company, with `where: {Business: ...}`. Do not make a second task database for an area.
- A project page has its own database on the same page. So a copy of the page is a new project: the button `{label: New project, template: Project template}` makes this copy.
- The page with the title **Home** is the first page that people see, and it has a link at the top of the sidebar.

## Limits

- Numbers come from databases. Never write a number into a text part when a database has it.
- A person sees only what is in this workspace. Papers for fewer people go into a different workspace.
- Comments in the recipe are lost when a person changes the page with "Arrange".
