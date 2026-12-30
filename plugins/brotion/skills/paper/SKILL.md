---
name: paper
description: Write, change or design a paper on the company board (Brotion). Use when the user says "change X in the plan", "put this into the strategy", "write a page, report, memo, proposal or notes about", "make a design or an overview of", and each time that you would make an artifact, a doc or a local file for people to read.
---

# Papers

The board is the only place for the papers of the company. A change is visible for all members in less than a second. Do not make a claude.ai artifact, a Claude Doc or a local copy. Make a file (Word, PDF) only when the user asks for a file.

Do it at once. The user says what must change, and you change the page. No preview, no plan, no question, when it is clear which text is meant.

## Change a paper: two calls

1. Find the place. You know the page: `find_blocks` with `docId` and `query` (some words of the text). You do not know the page: `search_workspace` with `query`, and `search_docs` with a word of the title, both in one message.
2. `edit_block_text` with `docId`, `blockId` and `edits: [{old_str, new_str}]`. The old text must be there exactly one time, so this call is safe without a preview and without a revision. `updated: true` is the proof. Do not read the page again.

Then answer in one line: what is different now, and the link `SERVER/workspace/WORKSPACE_ID/DOC_ID`.

- More places: send all calls in one message.
- New text after a block: `append_block` with `placement: {afterBlockId}`. A new part at the end: `append_markdown`. A table cell: `update_table_cell`. A task, date or decision: skill `board`.
- **A fact is in more than one paper.** When a number, a date, a name or a price changes, search the board for the old value and change each place that means the same fact. Name the pages in your answer. Old notes and logs stay as they are.
- Large change of more than ten blocks: `create_doc_snapshot` first.
- `replace_doc_with_markdown` deletes comments, databases and files of the page. Do not use it on a page that people work on.

## Write a new paper: one call

`create_doc_from_markdown` with `title`, `folderId` and `markdown`. `list_organize_nodes` gives the folders. Look first if the paper is there already: then change it.

| The reader | Form |
|---|---|
| works on the text: plan, notes, contract draft, list | Text page: normal Markdown. People change it by hand |
| looks at it: report, proposal, overview, explanation, one-page, comparison, design | Designed page: HTML, see below |
| wants to see tasks, dates and numbers live | Skill `dashboard` |

Text page: the answer first, short parts with clear headings, tables for facts that people compare. What the reader must decide stands at the top.

## Designed page

A code block with the language `html` and the first line `<!-- page -->` is drawn as a page in the design of the company, light and dark. In `create_doc_from_markdown` the text is:

````markdown
```html
<!-- page -->
<div class="band sales"><h1>Title that says the result</h1><p class="lead">One or two sentences.</p></div>
<section><h2>First part</h2><p>Text</p></section>
```
````

Write simple HTML without a style: `h1` to `h4`, `p`, `ul`, `ol`, `table`, `blockquote`, `figure`, `details` and `a` look right without a class. `section` gives the space between the parts. Put a design of your own into `<style>` or inline SVG only where the content needs a picture.

| Class | For |
|---|---|
| `band` | One large head in a color. One time on a page |
| `lead` | First sentence, larger |
| `grid` | Equal parts side by side. `two`: two columns. `side`: text and a narrow column |
| `card` | A part with a color. Only for things of the same kind, not around each text |
| `num` | A large number |
| `note` | A remark. `tag`: a short label. `soft`: quiet text |
| `scroll` | Around a wide table. `n` on `td` and `th`: numbers to the right |

- Colors, as a class on `band`, `card` or `tag`: sales, marketing, support, finance, people, dev, ops, legal. Each gives `--pale`, `--mid`, `--strong`, `--deep`. For the page: `--paper`, `--raised`, `--sunk`, `--ink`, `--soft`, `--hair`, `--link`, `--late`, `--serif`, `--sans`. Use only these names in your own styles, then the dark mode is right too.
- Links: `<a href="page:Title of a page">` or `page:DOC_ID` opens a page of the board. `#id` jumps on the page.
- Scripts are possible for tabs, filters and calculators. The page has no network and keeps nothing: no fetch, no pictures or libraries from the web. Pictures: inline SVG or `data:`. Data that must stay go into a database, and a dashboard shows them.
- The height comes from the content. Do not use `vh`.
- Three backticks in the HTML end the block. Do not write them.

Change a designed page like a text: `find_blocks` gives the code block, `edit_block_text` changes the words. People see the new page without a new load.

## Send it to someone outside

The board stays the main version. For Word or PDF: `export_doc_markdown`, make the file in the upload folder, and attach it to the page with the date in its name. Do not publish a page on the internet.
