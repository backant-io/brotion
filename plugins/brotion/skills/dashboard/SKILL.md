---
name: dashboard
description: Make or change a dashboard, overview page, area page, project page or project template on the board (Brotion). Use when the user wants an overview, a calendar, a chart, a kanban or timeline view, a cover with important papers, links to areas, a new project, or says that a page of the board looks bad.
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
| view | A database: `views: [list, board, month, week, agenda, timeline, gallery, table]`, the first is the start | from*, views, where, group, sort (`-Due` for down), date, fields, color (a column), limit, people (`all` or `false`), `late: false` when the date is not a deadline |
| calendar | One calendar from more databases: `from: [{db: Dates}, {db: Tasks, where: {Owner: me}}, google]` | from*, views: [month, week, agenda], color |
| decide | Open decisions with the advice and one click to decide. Columns: Status (Open, Decided), By, Advice, Answer | from*, where, limit |
| numbers | Large numbers with a goal: `{label, unit, now: Database.Column, goal: Database.Column}`. The last value until today, against the next goal | items* |
| chart | Lines over time: `{label, as: goal, value: Database.Column}`. `as` is real, goal or likely. To compare more things of the same kind, use `color` and no `as` | lines*, unit, until |
| doors | Large links to areas: `{title, to, color, symbol, text, tasks: {from, where}, dates: {from, where}, links: [Page title]}` | items*, style: small |
| papers | Important pages as covers: `{to, label, color, text}` | items* |
| recent | Pages that changed last | limit |
| team | People and AI co-workers with their open tasks: `{name, text, color, symbol, tasks: Database, to}` | items* |
| text | A short text with `**bold**` and lists | text*, color |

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
