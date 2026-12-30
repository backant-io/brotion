---
name: new-board
description: Make a company operations board in an empty Brotion or AFFiNE workspace, with the pages Home, Tasks, Decisions, Dates, Launch checklist and Numbers. Use only when the user asks for a new board.
disable-model-invocation: true
---

# New board

1. Look at the workspace with `list_docs`. When a page Tasks or Decisions exists, stop and tell the user.
2. Ask three things in one question: names of the people, names of the businesses or projects, and the goal of the year with its number.
3. Make the folder **Operations** with `create_folder`, and one page for each name below with `create_doc_from_markdown`.
4. Make each database with `compose_database_from_intent`, `intent: "table"`, `seedRows: []`:

| Page | Columns |
|---|---|
| Tasks | Status select: Ready, In progress, Waiting, Later, Done. Due date. Owner multi-select: the people and "Open". Business select. Area select: Management, Legal, Finance, Marketing, Sales, Product. Note rich-text |
| Decisions | Status select: Open, Decided. By date. Business select. Advice, Answer, Options and Context rich-text |
| Dates | Date date. Who multi-select. Business select |
| Launch checklist | Done checkbox. Gate select. Due date. Owner multi-select. Note rich-text |
| Numbers | First a table with the goal for each month. Then the database "Weekly numbers": Date date, one number column for each number, Note rich-text |

5. Add kanban views with `add_database_view`: Tasks by Status, Business and Owner, Decisions by Status.
6. Make the page **Project template** and then **Home** with the skill `dashboard`: templates `project.yaml` and `home.yaml`, with the real names of the people and businesses. Make one page for each business from `area.yaml`.
7. Read each page back and give the user the link to Home. Tell the user the rules: a task is in one place only, a decision counts when it has an answer, no customer data and no passwords on the board.
