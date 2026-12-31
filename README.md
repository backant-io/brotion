# Brotion

A company board on your own server: documents, whiteboards and databases, with your brand, a Mac app and direct access for Claude.

Brotion is a variation of [AFFiNE](https://github.com/toeverything/AFFiNE) Community Edition 0.27.5. This repository has only our part. The scripts take AFFiNE from its own repository, at a fixed version, and change the web app and the desktop app. The server is the official, unchanged AFFiNE image.

| Part | What it does |
|---|---|
| `plugins/brotion` | Claude plugin: reads and changes the board with your own account, with six skills and one rule: papers go to the board |
| `dashboard` | Live overview pages: tasks, calendar, decisions, charts and links on one page |
| `brand` | Name, colours, fonts, word mark and app icon. Change these files for your own brand |
| `patch/apply.py` | Puts the brand into an AFFiNE checkout |
| `build.sh`, `mac-sign.sh` | Build the web files and the Mac app |
| `devview` | Mac app: a window with all your terminals from the terminal app Rex, each in its own tile. They stay on your Mac |
| `live` | Live numbers: a small job writes GitHub, the state of your websites and PostHog into databases of the board. And from a recorded talk to proposals on the board |
| `relay` | Access for AI co-workers: the command `board` without a password on their side |
| `deploy` | Server setup with Docker, Cloudflare Tunnel and a backup each night |

## Dashboards

![A dashboard with sample data](docs/dashboard.png)

A code block with the first line `# dashboard` is drawn as a live page. The rest of the block is a short recipe in YAML:

```yaml
# dashboard
widgets:
  - {type: hero, tasks: Tasks, dates: Dates, decisions: Decisions}
  - {type: view, from: Tasks, where: {Status: not Done}, views: [list, board, month, timeline, table], span: 7}
  - {type: calendar, from: [{db: Dates}, {db: Tasks, where: {Owner: me}}, google], span: 5}
```

People click, move and finish tasks on the page, and the changes go into the normal AFFiNE databases. Claude writes the same recipe and does not have to see the page. All parts and fields: [`plugins/brotion/skills/dashboard/SKILL.md`](plugins/brotion/skills/dashboard/SKILL.md). An AFFiNE without our patch shows the recipe as text.

A code block with HTML and the first line `<!-- page -->` is a **designed page**: Claude writes simple HTML, and the page gets the fonts and colors of the brand, light and dark. It runs in a closed frame without a network, so it cannot read the board or the sign-in ([`dashboard/page.ts`](dashboard/page.ts)).

**The map.** With `layout: map` the parts stand on one surface without an end: the steps of the business in one line with their numbers, what you believe at each step, the next task with its result, and the papers. Far away you see names and numbers, near you see the content. It works with a mouse, a touchpad and with fingers on a phone. Hold a card and pull it to a new place, or use the button "Move cards" at the foot: the new place is there for everybody, and "Undo" and "All back" are at the foot too. Sample: [`dashboard/dev/recipes/map.yaml`](dashboard/dev/recipes/map.yaml).

The page with the title "Home" opens first. `cd dashboard && npm install && npm run dev` shows the parts with sample data, without AFFiNE. `npm test` tests the logic.

**Google Calendar** is a function of the AFFiNE server. Make an OAuth client (type "Web application") in the Google Cloud Console, with the Google Calendar API on and the redirect address `https://board.example.com/api/calendar/oauth/callback`. Put its id and secret into `calendar.google` in `config/config.json`. Then each person connects a calendar in Settings, Integrations.

## Use Claude with your board

This also works with a normal self-hosted AFFiNE, version 0.27.

```bash
claude plugin marketplace add backant-io/brotion
claude plugin install brotion@brotion \
  --config server=https://board.example.com \
  --config email=you@example.com \
  --config workspace=WORKSPACE_ID \
  --config files=/path/to/an/upload/folder
```

Then type `/plugin configure brotion@brotion` in Claude Code and enter the password of your board account. Claude Code keeps it in the keychain. The workspace ID is the part after `/workspace/` in the address of a page.

| Skill | For |
|---|---|
| `board` | Find, read and change pages, tasks and decisions. Claude uses it by itself |
| `paper` | Write, change and design papers: "change the price in the plan" is on the board after one second. Claude uses it by itself |
| `dashboard` | Make overview pages, area pages, projects and project templates |
| `/brotion:week` | Weekly review: late tasks, this week, open decisions, numbers |
| `/brotion:meeting-notes` | Notes of a talk become a page, tasks and decisions |
| `/brotion:new-board` | Makes the operations board in an empty workspace |

The plugin starts [affine-mcp-server](https://github.com/DAWNCR0W/affine-mcp-server) 3.21.0 (MIT) on your computer. Claude can attach files only from the upload folder, so make a new folder for it. Tools that delete for ever or publish a page on the internet are off. You can turn them on in `plugins/brotion/.claude-plugin/plugin.json`.

## Live numbers

`live/live.mjs` reads open pull requests and repos from GitHub, asks each website if it answers, and reads visitors and leads from PostHog. It writes only what has changed. Copy `live/config.example.json` to `~/.config/brotion-live/config.json`, make the databases that it names, and run `live/install-mac.sh`: then it runs each 10 minutes. The PostHog key (a personal API key with read rights for queries) stays in the keychain:

```bash
security add-generic-password -U -s brotion-live -a posthog -w
```

## From a talk to the board

`live/talks.mjs` is for people who record their talks with [Shepetal](https://shepetal.app) on a Mac. After each talk Claude reads the text together with the plan (tasks, assumptions, decisions, dates, papers) and proposes at most eight changes. They stand on the map, each with the exact words from the talk, and one tap says yes or no.

- The text of the talk goes to Claude with your own sign-in, and never to the board. Private talks and other projects are sorted out. When Claude is not sure, it asks on the board before it writes anything.
- Claude has no tools in this job. Code checks each proposal: the quote is in the talk, the table, the row and the choice exist, the old text is in the paper one time.
- Fill the part `talks` of the config. `node live/talks.mjs --look` shows what a run would write.

## Developer view

For people who use the terminal app Rex on a Mac. It shows which session of Claude Code works and which one waits for you, and draws the terminals that you choose on boards. On a phone: the list, one terminal, a message field and the special keys.

- **Mac app:** Command Shift D, or "Developer view" in the sidebar. The terminals stay on this Mac.
- **Each browser and the phone app:** the same link in the sidebar of the board. The way is: browser, server of the board (`devview/line.ts` in `deploy/line`), Tailscale, Rex on the Mac. Only accounts in `line/config.json` see the link.

A terminal is full access to a computer, so the server is strict. It needs the sign-in to the board and, on a new device, a code from the email of the account. The page has an origin of its own, so a page of the board cannot read or type there. The line ends when the sign-in ends or when you remove the device. Still: who controls your server can reach the Mac. Give the server its own small machine.

Setup: turn on Tailscale in Rex (`rex server tailscale on`), start the services `tail` and `line` of `deploy/compose.yml`, run `docker exec brotion_tail tailscale up --shields-up` and sign in with the same Tailscale account as Rex, and copy `devview/dist`, `deploy/line` and your `config.json` to `/srv/brotion/line`.

## AI co-workers

An AI employee gets its own account on the board and works with the command `board`. `relay/install.sh` installs it on the machine of the AI:

- The relay runs as its own user and holds the sign-in. The AI cannot read the password.
- With `"calendar": {"page": "DOC_ID", "who": "Elena"}` in the config, the calendar of the AI (the command `emp calendar`) is on one page for the whole team, in both directions: people see it, move and cancel entries, and add new ones ([`relay/calendar.mjs`](relay/calendar.mjs)). The page has a database with the columns Date (date), Until (text), Who (multi-select), Kind (select), Status (select), Note (text) and Key (text).
- It offers only safe tools: read, search, comment, new pages, tasks. No delete, no publish, no files.
- `edit` in the config names the pages that the AI can change. It can also change its own pages.
- Close a page for the AI on the board itself: Share, "Members in workspace", "No access". The name of a closed page stays visible.

```bash
echo '{"server": "https://board.example.com", "email": "ai@example.com", "password": "...", "workspace": "WORKSPACE_ID", "edit": ["DOC_ID"]}' | sudo ./relay/install.sh employee
```

Then give `relay/skill/SKILL.md` to the AI. With it the AI also makes overview pages and projects in your design, without seeing them.

## Make your own version

Start with the branch [`template`](https://github.com/backant-io/brotion/tree/template). It has a neutral brand. The main branch has the brand of Hegler & Köhler, which you may not use.

1. Change `brand/brand.json` and `brand/theme.css`. Then run `python3 brand/make.py --wordmark` (needs Pillow and fontTools). It makes the icons, and a word mark from your company name. Do you have a logo? Put it into `brand/wordmark.svg` as one path and run `make.py` without `--wordmark`.
2. Build on Linux with Node.js 22, git and Python (fontTools, brotli):

   ```bash
   ./build.sh ~/affine https://board.example.com
   ```

   The result: `dist/static` for the server and `dist/Brotion.app` for Macs with Apple chips.
3. Sign the Mac app on a Mac with your own Apple Developer ID:

   ```bash
   ./mac-sign.sh dist/Brotion.app "Developer ID Application: NAME (TEAM)" NOTARY_PROFILE dist   # raise the number in RELEASE first
   ```

## Run the server

```bash
mkdir -p /srv/brotion && cd /srv/brotion
# copy deploy/compose.yml, deploy/backup.sh and dist/static to this folder
mkdir -p config && cp config.example.json config/config.json   # change name and address
docker compose up -d
```

Open `/admin` on the server **before** you make the address public: the first visitor makes the administrator account. Sign-up is off in `config.example.json`, so the administrator adds the other people.

For email (invitations, new passwords), add `mailer` to `config/config.json` with `SMTP.host`, `SMTP.port`, `SMTP.username`, `SMTP.password` and `SMTP.sender`. Without it, "Invite members" shows success but sends nothing.

`deploy/face` puts your brand on what the server sends out: the emails, the name of the tab and the preview of a link in a chat. It stands in front of the server. Copy `deploy/face`, `brand/brand.json` and `brand/out/word.png` to `/srv/brotion/face`, run `npm ci --omit=dev` there, set `SMTP.host` to `face` and `SMTP.port` to `2525`, and send the path `/workspace/` to port 3011. Test it with `node --test deploy/face/face.test.mjs`.

`deploy/web.sh` puts new web files on a running server. `deploy/brotion-tunnel.service` runs a Cloudflare Tunnel, so no port of the server is open. `deploy/backup.sh` saves the database, the files and the key. Another service on the same server can have its files in the same backup: `more/backup.sh` in the folder of the server prints their names.

A second page on the same address, with the same sign-in, gets a line in the sidebar: `"links": { "Name": "/path/" }` in `brand/brand.json`.

## Your own server, without AFFiNE

`deploy/compose.yml` can run the official image or an image that you build. An own build means: you can change the server, and it works and can be built when AFFiNE takes its files down.

```bash
server/archive.sh ~/affine-archive     # source with all versions, Mac file, npm packages, images. Run it each week
server/build.sh ~/affine-archive       # makes the image brotion-server:VERSION-RELEASE
OFFLINE=1 server/build.sh ~/affine-archive    # the same with no network at all: the proof that the archive is complete
```

- `server/patch.py` has our changes in the server. Put your own there. Raise `server/RELEASE` for each new image.
- `deploy/server.sh BUILD_HOST SERVER_HOST AREA` puts the image on the server. It tries it first beside the live one with a copy of the newest backup (`server/try.sh`), makes a backup, and puts the old image back when the new one does not answer. With `TRY=1` it stops after the first step.
- `node server/check.mjs write` signs in, reads the limits and pages, and writes and removes a page.
- `build.sh` makes the web files and the Mac app from the same archive: `ARCHIVE=~/affine-archive OFFLINE=1 ./build.sh ...`.
- A server that is built from the AFFiNE source without a change has 0 seats and 0 bytes, because the key that checks the free limits is only on the build computers of AFFiNE. `server/patch.py` reads the same free limits without that key. They stay as they are: 10 members for each workspace, 100 GB, 100 MB for a file. We do not raise them, and we do not open what AFFiNE sells.

## Updates of the Mac app

The app looks for a new version on your server after the start and then each 10 minutes, and loads it by itself. When it is ready, a card at the bottom of the window has the button "Update now". People can also look by hand: menu Brotion, "Check for Updates…", or Settings, About. To publish: raise the number in `RELEASE`, run `build.sh` and `mac-sign.sh`, run `mac-update-test.sh` (it clicks the update in a copy of the app), and put the three files into `/download`, `latest-mac.yml` as the last one.

The phone app shows the pages of the server, so it is always new. Only the frame around them comes with TestFlight.

## Update to a new AFFiNE version

Change the version in `VERSION` and in `deploy/compose.yml`, run `server/archive.sh`, `server/build.sh` and `deploy/server.sh` for an own server, put the checksum of the new Mac zip file from the AFFiNE release page into `patch/affine-macos-arm64.zip.sha256` and the one of Electron (its `SHASUMS256.txt`) into `patch/electron-darwin-arm64.zip.sha256`, and run `build.sh`. `patch/apply.py` stops with the name of the file when AFFiNE has changed a place that we patch. Correct that edit and run it again. Web files and server must have the same version.

What the patch changes besides the look: the apps talk only to your server, no use data goes to AFFiNE, the Mac app gets its updates from your server and not from AFFiNE, and the AI button is off because Claude does this work.

## Licenses

- Our scripts, the theme and the plugin: MIT, see `LICENSE`.
- AFFiNE: Copyright (c) TOEVERYTHING PTE. LTD. and its affiliates. The community edition is open source. The price page of AFFiNE says (31 December 2026): "BlockSuite JavaScript packages use MIT unless otherwise noted. The AFFiNE client and shared frontend code use MPL-2.0. The self-hosted CE server uses AGPL-3.0-only and is also available under a commercial license." The file [LICENSE](https://github.com/toeverything/AFFiNE/blob/v0.27.5/packages/backend/server/LICENSE) of the server is older and also names the Enterprise Edition, which we do not use.
- `server/patch.py` changes the server, so it is under AGPL-3.0-only. Who runs a changed server must give its source to the people who use it. This repo is that source: the version of AFFiNE is in `VERSION`, our changes are in `server` and `patch`.
- Fonts EB Garamond and Cabin: SIL Open Font License, see `brand/fonts`.
- The name and the word mark "Hegler & Köhler" are not under a free license. Use your own.

Brotion is not a product of AFFiNE, and it has no connection with Notion Labs.
