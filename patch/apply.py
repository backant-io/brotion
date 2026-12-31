#!/usr/bin/env python3
"""Turn a clean AFFiNE checkout into the brand in ../brand.

    python3 patch/apply.py AFFINE_FOLDER --server https://board.example.com

Each edit must find its text. If AFFiNE changes one of these places, the script stops and names the file,
so an update never goes out half branded. packages/backend is not touched here: server/patch.py does that.
"""
import argparse, json, pathlib, re, shutil, subprocess, sys
from fontTools.ttLib import TTFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
BRAND = ROOT / 'brand'
CFG = json.loads((BRAND / 'brand.json').read_text())
NAME, COMPANY = CFG['name'], CFG['company']
WORD = re.compile(r'(?<![A-Za-z0-9_])AFFiNE(?![A-Za-z0-9_])')


def edit(path, *pairs):
    p = AF / path
    s = p.read_text()
    for old, new in pairs:
        if isinstance(old, re.Pattern):
            s, n = old.subn(lambda _m: new, s)
        else:
            n = s.count(old)
            s = s.replace(old, new)
        if not n:
            sys.exit(f'STOP: {path} has changed in AFFiNE. Not found:\n{getattr(old, "pattern", old)}')
    p.write_text(s)


def put(src, dst):
    if not (AF / dst).exists():
        sys.exit(f'STOP: {dst} does not exist in this AFFiNE version')
    shutil.copyfile(src, AF / dst)


def words(s):
    """The product name in a text that a person reads."""
    s = re.sub(r'AFFiNE (Cloud|Sync|Self-?hosted|AI)(?![A-Za-z])', lambda m: NAME + (' AI' if m[1] == 'AI' else ''), s)
    return WORD.sub(NAME, s)


def translations():
    for f in (AF / 'packages/frontend/i18n/src/resources').glob('*.json'):
        d = json.loads(f.read_text())

        def walk(v):
            if isinstance(v, dict):
                return {k: walk(x) for k, x in v.items()}
            return words(v) if isinstance(v, str) else v
        f.write_text(json.dumps(walk(d), ensure_ascii=False, indent=2) + '\n')


def fixed_texts():
    """Texts that are in the code and not in the translation files."""
    keep = re.compile(r"""toeverything/AFFiNE|Chat With AFFiNE AI|i18nKey|\bt\[|\bt\.t\(|^\s*(//|\*|/\*)""")
    dirs = ['packages/frontend/core/src', 'packages/frontend/component/src', 'packages/frontend/admin/src',
            'packages/frontend/apps', 'blocksuite/affine']
    for d in dirs:
        for f in (AF / d).rglob('*.ts*'):
            if f.suffix not in ('.ts', '.tsx') or re.search(r'__tests__|node_modules|\.spec\.|\.stories\.|/dist/|/apps/\w+/(test|scripts)/', str(f)):
                continue
            s = f.read_text()
            if 'AFFiNE' not in s:
                continue
            n = ''.join(line if keep.search(line) else words(line).replace('1_AFFiNE AI@', f'1_{NAME} AI@')
                        for line in s.splitlines(True))
            if n != s:
                f.write_text(n)


def look():
    front = 'packages/frontend/component/src/'
    fonts = AF / front / 'fonts/brand'
    fonts.mkdir(exist_ok=True)
    for f in ('Cabin', 'Cabin-Italic', 'EBGaramond', 'EBGaramond-Italic'):
        t = TTFont(BRAND / 'fonts' / f'{f}.ttf')
        t.flavor = 'woff2'
        t.save(fonts / f'{f}.woff2')
    for f in ('Cabin-OFL.txt', 'EBGaramond-OFL.txt'):
        shutil.copyfile(BRAND / 'fonts' / f, fonts / f)
    shutil.copyfile(BRAND / 'theme.css', AF / front / 'theme/brand.css')
    edit(front + 'theme/index.ts', ("import './theme.css';", "import './theme.css';\nimport './brand.css';"))

    # Database cells ask for the font "Inter" by its name, so this name now gives the brand font
    edit(front + 'theme/fonts.css', ('url(../fonts/inter/Inter-VariableFont_slnt,wght.ttf)', 'url(../fonts/brand/Cabin.woff2)'), ("  font-variation-settings: 'slnt' -10;\n", ''))

    # One place for the logo: all code asks @blocksuite/icons/rc for Logo1Icon, and gets ours
    mark = json.loads((BRAND / 'out/mark.json').read_text())
    svg = (BRAND / 'wordmark.svg').read_text()
    box, tr, d = (re.search(p, svg).group(1) for p in (r'viewBox="([^"]+)"', r'transform="([^"]+)"', r' d="([^"]+)"'))
    b = AF / front / 'brand'
    b.mkdir(exist_ok=True)
    (b / 'icons-rc.tsx').write_text(f"""// Made by Brotion's patch/apply.py
import type {{ SVGProps }} from 'react';
// @ts-ignore the real icon package
export * from '../../../../../node_modules/@blocksuite/icons/dist/rc.mjs';
export const Logo1Icon = (props: SVGProps<SVGSVGElement>) => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor" {{...props}}>
    <path transform="{mark['transform']}" d="{mark['d']}" />
  </svg>
);
""")
    (b / 'wordmark.tsx').write_text(f"""// Made by Brotion's patch/apply.py
export const Wordmark = () => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="{box}" className="brand-wordmark" role="img" aria-label="{COMPANY.replace('&', '&amp;')}">
    <path fill="currentColor" fillRule="evenodd" transform="{tr}" d="{d}" />
  </svg>
);
""")
    edit('tools/cli/src/rspack/index.ts', ("      alias: {\n        yjs:", """      alias: {
        '@blocksuite/icons/rc$': ProjectRoot.join('packages/frontend/component/src/brand/icons-rc.tsx').value,
        yjs:"""))
    edit(front + 'components/auth-components/auth-header.tsx',
         ("import { Logo1Icon } from '@blocksuite/icons/rc';", "import { Wordmark } from '../../brand/wordmark';"),
         ("""      <p>
        <Logo1Icon className="logo" />
        {title}
      </p>""", """      <Wordmark />
      <p>{title}</p>"""),
         ('<p>{subTitle}</p>', f"<p>{{subTitle === {json.dumps(COMPANY, ensure_ascii=False)} ? null : subTitle}}</p>"))
    edit(front + 'components/affine-other-page-layout/layout.tsx',
         (re.compile(r'\n      style=\{\{ backgroundImage: [^\n]*'), ''), (re.compile(r'  const \{ resolvedTheme \}.*?dotBgLight;\n\n', re.S), ''),
         (re.compile(r"import (?:dotBg\w+|\{ useTheme \}) from [^\n]*\n"), ''))
    (AF / 'packages/frontend/admin/src/modules/accounts/components/logo.tsx').write_text(
        "import { Logo1Icon } from '@blocksuite/icons/rc';\n\nexport const Logo = () => <Logo1Icon width={24} height={24} />;\n")

    out, pub = BRAND / 'out', 'packages/frontend/core/public/'
    for n in (32, 36, 48, 72, 96, 144, 192):
        put(out / f'favicon-{n}.png', f'{pub}favicon-{n}.png')
    put(out / 'favicon.ico', pub + 'favicon.ico')
    put(out / 'apple-touch-icon.png', pub + 'apple-touch-icon.png')
    put(out / 'icon.ico', pub + 'imgs/app-icon-stable.ico')
    m = json.loads((AF / pub / 'manifest.json').read_text())
    m.update(name=NAME, short_name=NAME, description=CFG['description'], background_color='#f6f5f1')
    m.pop('screenshots', None)
    (AF / pub / 'manifest.json').write_text(json.dumps(m, indent=2, ensure_ascii=False) + '\n')
    edit('tools/cli/src/rspack-shared/template.html',
         ('<title>AFFiNE</title>', f'<title>{NAME}</title>'),
         # Without this line a phone takes the colour of the page, in light and in dark mode
         ('    <meta name="theme-color" content="#fafafa" />\n', ''),
         (re.compile(r'\s*<meta\s+(?:name|property)="(?:twitter|og):[^>]*?/>', re.S), ''))
    edit('tools/cli/src/rspack-shared/html-plugin.ts',
         ("BUILD_CONFIG.isMobileEdition ? 'cover' : 'auto'", "'cover'"),
         (re.compile(r'const DESCRIPTION = `[^`]*`;'), f'const DESCRIPTION = {json.dumps(CFG["description"])};'))


def behaviour(server):
    core = 'packages/frontend/core/src/'
    # The app and the web page use our server and no other one
    edit(core + 'modules/cloud/constant.ts',
         (re.compile(r"serverName: 'AFFiNE Cloud'"), f'serverName: {json.dumps(COMPANY, ensure_ascii=False)}'),
         ("""                  : 'https://app.affine.pro'
                : location.origin,""", f"""                  : {json.dumps(server)}
                : location.origin,"""),
         ("stable: 'https://app.affine.pro'", "stable: ''"))
    s = (AF / core / 'modules/cloud/constant.ts').read_text()
    i = s.index("BUILD_CONFIG.appBuildType === 'stable'\n")
    j = s.index("BUILD_CONFIG.appBuildType === 'beta'", i)
    stable = s[i:j]
    stable = re.sub(r'features: \[.*?\]', 'features: []', stable, flags=re.S)
    stable = re.sub(r'oauthProviders: \[.*?\]', 'oauthProviders: []', stable, flags=re.S)
    stable = stable.replace('ServerDeploymentType.Affine', 'ServerDeploymentType.Selfhosted')
    (AF / core / 'modules/cloud/constant.ts').write_text(s[:i] + stable + s[j:])
    edit(core + 'modules/cloud/server-name.ts',
         ("'AFFiNE Self-hosted'", json.dumps(COMPANY, ensure_ascii=False)),
         (re.compile(r'return serverName &&.*?;', re.S), 'return serverName || DEFAULT_SELF_HOSTED_SERVER_NAME;'))
    edit('packages/frontend/apps/electron/src/main/protocol.ts', ("'https://app.affine.pro'", json.dumps(server)))
    edit('packages/frontend/apps/electron/src/main/security/redirect-proxy.ts', ("stable: 'https://app.affine.pro'", f'stable: {json.dumps(server)}'))

    # No use data goes to AFFiNE
    edit('packages/frontend/track/src/telemetry.ts',
         ('export async function sendTelemetryEvent(event: TelemetryEvent) {\n',
          'export async function sendTelemetryEvent(event: TelemetryEvent): Promise<{ queued: boolean }> {\n  if (event) return { queued: false }; // brand: off\n'))
    # Canvas fonts come from our own server
    f = 'blocksuite/affine/shared/src/services/font-loader/config.ts'
    edit(f, ('https://cdn.affine.pro/fonts/', '/fonts/'))

    # The desktop app starts with the sign-in page: no intro film and no demo workspace on the Mac
    edit('packages/frontend/apps/electron/src/main/windows-manager/stage.ts',
         ("persistentConfig.get('onBoarding') ? 'onboarding' : 'main'", "'main'"),
         (re.compile(r"import \{ persistentConfig \}[^\n]*\n"), ''))
    for p in ('desktop/pages/index/index.tsx', 'components/hooks/affine/use-sign-out.ts',
              'components/workspace-selector/user-with-workspace-list/index.tsx',
              'components/workspace-selector/user-with-workspace-list/add-workspace/index.tsx'):
        edit(core + p, ('BUILD_CONFIG.isNative', 'BUILD_CONFIG.isIOS'))
    edit(core + 'components/workspace-selector/user-with-workspace-list/add-server/index.tsx', ('!BUILD_CONFIG.isNative', '!BUILD_CONFIG.isIOS'))

    # No AI button: this server has no AI provider. Claude works through the plugin
    edit(core + 'modules/feature-flag/constant.ts', (re.compile(r"(?<=enable-ai\.description',\n)    hide: true,\n    configurable: true,\n    defaultState: true,"),
                                                     '    hide: true,\n    configurable: false,\n    defaultState: false,'))

    edit(core + 'desktop/pages/workspace/layouts/workspace-layout.tsx', ("import { AIIsland } from '@affine/core/desktop/components/ai-island';\n", ''), ('      <AIIsland />\n', ''))

    # A phone gets the desktop page (the mobile page is only for test releases of AFFiNE): start without the sidebar
    edit(core + 'modules/app-sidebar/entities/app-sidebar.ts',
         ('.pipe(map(value => value ?? true)),', '.pipe(map(value => value ?? window.innerWidth > 760)),'),
         ('this.appSidebarState.get<boolean>(APP_SIDEBAR_STATE.OPEN) ?? true\n', 'this.appSidebarState.get<boolean>(APP_SIDEBAR_STATE.OPEN) ?? window.innerWidth > 760\n'))

    # Own link scheme, so that this app and AFFiNE can be on the same computer
    scheme = CFG['scheme']
    edit(core + 'utils/channel.ts', ("  'affine',\n", f"  '{scheme}',\n"), ("  affine: 'stable'", f"  {scheme}: 'stable'"),
         ("stable: 'affine'", f"stable: '{scheme}'"))
    edit('packages/frontend/apps/electron/src/main/deep-link.ts', ("buildType === 'stable' ? 'affine'", f"buildType === 'stable' ? '{scheme}'"))

    # Updates come from our own server: /download/latest-mac.yml, made by mac-sign.sh. macOS installs only an app with the same Apple signature.
    # The version of the app is the version of AFFiNE and our own number (file RELEASE): 0.27.5 and 1 give 0.27.501
    edit('packages/frontend/apps/electron/src/main/updater/electron-updater.ts',
         ("const disabled = buildType === 'internal' || isDev;", 'const disabled = isDev || !isMacOS();'),
         ("import { buildType } from '../config';", "import { isMacOS } from '../../shared/utils';\nimport { buildType } from '../config';"),
         ("import { AFFiNEUpdateProvider } from './affine-update-provider';\n", ''),
         (re.compile(r'AFFiNEUpdateProvider\.configFeed\(\{.*?\}\);', re.S), f"{{ provider: 'generic', url: {json.dumps(server + '/download')} }} as const;"),
         ('autoUpdater.autoInstallOnAppQuit = false;', 'autoUpdater.autoInstallOnAppQuit = true;'),
         ('        configured &&\n', ''),
         ('  // check update whenever the window is activated\n', '  const look = () => { if (config.autoCheckUpdate) checkForUpdates().catch(err => logger.error(\'Error checking for updates\', err)); };\n  setTimeout(look, 20_000);\n  setInterval(look, 600_000); // also when the window stays open for days\n\n  // check update whenever the window is activated\n'))
    # The app says "update ready" only one time. A window that opens later asks for it (UpdateCard in dashboard/home.tsx)
    up = 'packages/frontend/apps/electron/src/main/updater/'
    edit(up + 'electron-updater.ts', ('let downloading = false;\n', 'let downloading = false;\nlet ready: string | null = null;\n/** The version that is loaded and waits for a restart. */\nexport const readyVersion = () => ready;\n'),
         # A second download of a waiting update deletes the first copy (Squirrel), and a click on "Update now" at that moment installs nothing
         ('if (disabled || downloading) {', 'if (disabled || downloading || ready) {'),
         ("  autoUpdater.on('update-downloaded', e => {\n    downloading = false;\n", "  autoUpdater.on('update-downloaded', e => {\n    downloading = false;\n    ready = e.version;\n"))
    edit(up + 'index.ts', ('  checkForUpdates: async () => {\n', '  ready: async () => readyVersion(),\n  checkForUpdates: async () => {\n'), ('  checkForUpdates,\n', '  checkForUpdates,\n  readyVersion,\n'))
    # The menu gives an answer, and it is in the first menu, where people of a Mac look for it
    menu = 'packages/frontend/apps/electron/src/main/application-menu/create.ts'
    edit(menu, ("import { app, Menu } from 'electron';", "import { app, dialog, Menu } from 'electron';"),
         ("import { checkForUpdates } from '../updater';", "import { checkForUpdates, quitAndInstall, readyVersion } from '../updater';"),
         ("// Unique id for menuitems\n", '''const lookForUpdate = async () => {
  await initAndShowMainWindow();
  const info = await checkForUpdates().catch(() => undefined);
  const next = info?.updateInfo.version, own = app.getVersion(), name = app.getName();
  if (readyVersion()) {
    const { response } = await dialog.showMessageBox({ message: `${name} ${readyVersion()} is ready`, detail: 'The app closes and opens again.', buttons: ['Update now', 'Later'], defaultId: 0, cancelId: 1 });
    if (response === 0) await quitAndInstall();
    return;
  }
  if (!next) await dialog.showMessageBox({ message: 'The server does not answer', detail: 'Try again in some minutes.' });
  else if (next === own) await dialog.showMessageBox({ message: `${name} ${own} is the newest version` });
  else await dialog.showMessageBox({ message: `${name} ${next} is loading`, detail: 'A message at the bottom of the window says when it is ready.' });
};

// Unique id for menuitems
'''),
         ('''          click: async () => {
            await initAndShowMainWindow();
            await checkForUpdates();
          },
''', '          click: lookForUpdate,\n'),
         ('''              { type: 'separator' },
              { role: 'services' },
''', '''              { label: 'Check for Updates…', click: lookForUpdate },
              { type: 'separator' },
              { role: 'services' },
'''))
    major, minor, small = json.loads((AF / 'package.json').read_text())['version'].split('.')
    own = f"{major}.{minor}.{int(small) * 100 + int((ROOT / 'RELEASE').read_text())}"
    edit('packages/frontend/apps/electron/package.json', (re.compile(r'"version": "[^"]+"'), f'"version": "{own}"'))
    edit('packages/frontend/apps/electron/resources/app-update.yml', (re.compile(r'\A.+', re.S), f'provider: generic\nurl: {server}/download\nupdaterCacheDirName: {CFG["scheme"]}-updater\n'))

    # AFFiNE 0.27.5 crashes when it closes a tab, changes the workspace or quits (Segmentation fault in MessagePort::Close):
    # it closes two ports that it has already sent to other processes. They close by themselves when a page ends
    edit('packages/frontend/apps/electron/src/main/helper-process.ts',
         (re.compile(r"    return \(\) => \{\n      try \{\n        helperPort\.close\(\);\n        rendererPort\.close\(\);.*?\n    \};\n", re.S), '    return () => {};\n'))

    # No button to the news of AFFiNE
    edit(core + 'components/root-app-sidebar/updater-button.tsx', ('changelogUnread={appUpdater.changelogUnread}', 'changelogUnread={false}'))

    # Links
    url = '/download/' + NAME + '-arm64.dmg'
    edit('tools/utils/src/build-config.ts',
         ("downloadUrl: 'https://affine.pro/download'", f"downloadUrl: '{url}'"),
         ("githubUrl: 'https://github.com/toeverything/AFFiNE'", f"githubUrl: '{CFG['source']}'"))
    edit(core + 'modules/app-sidebar/views/app-download-button/index.tsx', ('`https://affine.pro/download?channel=stable`', 'BUILD_CONFIG.downloadUrl'))
    edit(core + 'modules/app-sidebar/views/open-in-app-card/open-in-app-card.tsx', ('href="https://affine.pro/download"', 'href={BUILD_CONFIG.downloadUrl}'))
    edit(core + 'modules/open-in-app/views/open-in-app-page.tsx',
         (re.compile(r"'https://affine\.pro/download' \+ \(channel !== 'stable' \? '/beta-canary' : ''\)"), 'BUILD_CONFIG.downloadUrl'),
         (re.compile(r'<div className=\{styles\.topNavLinks\}>.*?</div>', re.S), '<div className={styles.topNavLinks} />'))
    edit('packages/frontend/component/src/components/affine-other-page-layout/use-nav-config.ts',
         (re.compile(r'\(\) => \[.*?\n    \],', re.S), '() => [] as { title: string; path: string }[],'))
    edit(core + 'components/root-app-sidebar/index.tsx', (re.compile(r'\n          <ExternalMenuLinkItem\n.*?\n          />', re.S), ''),
         (re.compile(r"\n  ExternalMenuLinkItem,|import \{ ExternalMenuLinkItem \}[^\n]*\n"), ''))
    edit(core + 'desktop/pages/workspace/share/share-footer.tsx', ('https://affine.pro/', CFG['source']))
    edit(core + 'desktop/pages/workspace/share/share-page.tsx', ('href="https://affine.pro"', f'href="{CFG["source"]}"'))
    edit(core + 'desktop/dialogs/setting/index.tsx',
         (re.compile(r'\s*<div className=\{style\.footer\}>.*?/>\s*</div>(?=\s*<StarAFFiNEModal)', re.S), ''))

    # About page: version and origin
    version = json.loads((AF / 'package.json').read_text())['version']
    a = core + 'desktop/dialogs/setting/general-setting/about/index.tsx'
    row = lambda n, d, link: f"""        <SettingRow name={json.dumps(n)} desc={json.dumps(d)} style={{{{ cursor: 'pointer' }}}} onClick={{() => urlService.openPopupWindow('{link}')}}>
          <OpenInNewIcon />
        </SettingRow>
"""
    edit(a, (re.compile(r'        \{BUILD_CONFIG\.isElectron \? \(.*?\) : null\}\n', re.S), '        {BUILD_CONFIG.isElectron ? <UpdateCheckSection /> : null}\n'),
         (re.compile(r"        <SettingRow\n          name=\{t\['com\.affine\.telemetry\.enable'\].*?</SettingRow>\n", re.S),
          row(f'Based on AFFiNE Community Edition {version}', 'Copyright (c) TOEVERYTHING PTE. LTD. and its affiliates, licenses MIT, MPL-2.0 and AGPL-3.0', f'https://github.com/toeverything/AFFiNE/tree/v{version}')
          + row(f'Source of {NAME}', CFG['source'].removeprefix('https://'), CFG['source'])),
         (re.compile(r"      <SettingWrapper title=\{t\['com\.affine\.aboutAFFiNE\.contact\.title'\].*(?=    </>)", re.S), ''),
         (re.compile(r'  const \{ (?:toggleAutoCheck|appSettings).*?\n'), ''),
         (re.compile(r'  const onSwitch\w+ = useCallback\(.*?\n  \);\n\n', re.S), ''),
         (re.compile(r"import \{ (?:Switch|useAppUpdater|useCallback|useAppSettingHelper|relatedLinks) \}[^\n]*\n"), ''),
         ('ArrowRightSmallIcon, ', ''))


def dashboard(server):
    """Our own part: a code block with the first line "# dashboard" is drawn as a live page."""
    ext = 'packages/frontend/core/src/blocksuite/view-extensions/'
    (AF / ext / 'dashboard').mkdir(exist_ok=True)
    for f in ('affine.tsx', 'dashboard.tsx', 'map.tsx', 'model.ts', 'page.ts', 'terminals.ts', 'symbols.tsx', 'home.tsx', 'style.css'):
        shutil.copyfile(ROOT / 'dashboard' / f, AF / ext / 'dashboard' / f)
    edit('packages/frontend/core/src/components/root-app-sidebar/index.tsx',
         ("import { WorkspaceNavigator } from '../workspace-selector';", "import { DevLink, HomeLink, SideLink, UpdateCard } from '../../blocksuite/view-extensions/dashboard/home';\nimport { WorkspaceNavigator } from '../workspace-selector';"),
         ('        <AllDocsButton />\n', '        <HomeLink />\n        <AllDocsButton />\n        <DevLink />\n' + ''.join(
             f'        <SideLink name={json.dumps(n)} to={json.dumps(server + p)} />\n' for n, p in CFG.get('links', {}).items()) + '        <UpdateCard />\n'))
    edit(ext + 'code-block-preview/index.ts',
         ("import { z } from 'zod';\n", "import { z } from 'zod';\n\nimport { dashboardEffects, dashboardPreview, pagePreview } from '../dashboard/affine';"),
         ('    htmlPreviewEffects();\n', '    htmlPreviewEffects();\n    dashboardEffects();\n'),
         ('  CodeBlockHtmlPreview,\n', ''),
         ('    context.register(CodeBlockHtmlPreview);\n', "    context.register(pagePreview('html', options?.framework));\n    context.register(pagePreview('page', options?.framework));\n    context.register(dashboardPreview(options?.framework));\n"))
    # AFFiNE sends each HTML preview to its own web server (affine.run). Ours is drawn here (dashboard/page.ts)
    (AF / ext / 'code-block-preview/iframe-container.ts').write_text("""// brand: no outside server
export function linkIframe(iframe: HTMLIFrameElement, html: string) {
  iframe.setAttribute('sandbox', 'allow-scripts');
  iframe.srcdoc = html;
}
""")
    # The mark of a dashboard is the first line "# dashboard" in a code block (a designed page: "<!-- page -->"). It is not the language of the block:
    # AFFiNE deletes a language that it does not know, so each older app would break the page for all people
    code = 'blocksuite/affine/blocks/code/src/'
    edit(code + 'code-preview-extension.ts', ('export type CodeBlockPreviewRenderer', """/** The language, or "dashboard" or "page" for a block with this mark in its first line. */
export const previewLang = (model: CodeBlockModel) => {
  const mark = /^\\s*(?:# (dashboard)\\b|<!-- (page) -->)/.exec(
    model.props.text.deltas$.value[0]?.insert ?? ''
  );
  return mark?.[1] ?? mark?.[2] ?? model.props.language$.value ?? '';
};

export type CodeBlockPreviewRenderer"""))
    edit(code + 'code-block.ts',
         ('import { CodeBlockPreviewIdentifier }', 'import { CodeBlockPreviewIdentifier, previewLang }'),
         ('const modelPreview = !!this.model.props.preview$.value;', "const modelPreview = this.model.props.preview$.value ?? ['dashboard', 'page'].includes(previewLang(this.model));"),
         ("CodeBlockPreviewIdentifier(this.model.props.language ?? '')", 'CodeBlockPreviewIdentifier(previewLang(this.model))'))
    edit(code + 'code-toolbar/components/preview-button.ts',
         ('CodeBlockPreviewIdentifier }', 'CodeBlockPreviewIdentifier, previewLang }'),
         ("const lang = this.blockComponent.model.props.language$.value ?? '';", 'const lang = previewLang(this.blockComponent.model);'))


def developer_view():
    """A window of the Mac app with the terminals of Rex on the same Mac (folder devview). Not a part of the web page."""
    app, dev = 'packages/frontend/apps/electron/', ROOT / 'devview'
    subprocess.run('npm ci --ignore-scripts --silent --no-fund --no-audit && node build.mjs', shell=True, cwd=dev, check=True)
    (AF / app / 'src/main/dev-view').mkdir(exist_ok=True)
    for f in ('window.ts', 'desk.ts', 'rex.ts'):
        shutil.copyfile(dev / f, AF / app / 'src/main/dev-view' / f)
    shutil.copytree(dev / 'dist', AF / app / 'resources/dev-view', dirs_exist_ok=True)
    edit(app + 'src/main/application-menu/create.ts',
         ("import { logger, revealLogFile } from '../logger';", "import { openDevView, rexIsHere } from '../dev-view/window';\nimport { logger, revealLogFile } from '../logger';"),
         ("        {\n          role: 'windowMenu',\n        },\n", "        {\n          role: 'windowMenu',\n        },\n        {\n          label: 'Developer view',\n          accelerator: 'CommandOrControl+Shift+D',\n          visible: rexIsHere(),\n          click: () => { openDevView().catch(console.error); },\n        },\n"))
    edit(app + 'src/main/ui/handlers.ts',
         ("import { logger } from '../logger';", "import { openDevView, rexIsHere } from '../dev-view/window';\nimport { logger } from '../logger';"),
         ('export const uiHandlers = {\n', 'export const uiHandlers = {\n  // The page of the board can only open the window. It gets nothing from it\n  hasDevView: async () => rexIsHere(),\n  openDevView: async () => openDevView(),\n'))


def desktop():
    app = 'packages/frontend/apps/electron/'
    edit(app + 'scripts/make-env.ts',
         ("`AFFiNE-${buildType}` : 'AFFiNE'", f"`{NAME}-${{buildType}}` : '{NAME}'"),
         ("stable: 'pro.affine.app'", f"stable: '{CFG['appId']}'"))
    edit(app + 'forge.config.mjs', ("audio from other apps by AFFiNE.", f"audio from other apps by {NAME}."))
    out, icons = BRAND / 'out', app + 'resources/icons/'
    for src, dst in (('icon.icns', 'icon.icns'), ('icon.ico', 'icon.ico'), ('icon.png', 'icon.png'), ('tray-icon.png', 'tray-icon.png'),
                     ('icon_512x512.png', 'icon_stable_512x512.png'), ('icon_64x64.png', 'icon_stable_64x64.png')):
        put(out / src, icons + dst)
    edit(app + 'src/main/application-menu/create.ts', ('https://affine.pro/', CFG['source']),
         ('https://docs.affine.pro/docs/hello-bonjour-aloha-你好', CFG['source'] + '#readme'))


def left_over():
    """Say where a person can still read the old name. The About page must name AFFiNE."""
    r = subprocess.run(['grep', '-rnE', r"[>'\"` ]AFFiNE[ <'\"`.,]", '--include=*.tsx', '--include=en.json', '--include=de.json',
                        'packages/frontend/core/src', 'packages/frontend/component/src', 'packages/frontend/admin/src', 'packages/frontend/i18n/src/resources'],
                       cwd=AF, capture_output=True, text=True).stdout.splitlines()
    skip = re.compile(r"""spec|stories|__tests__|toeverything/AFFiNE|\bt\[|i18nKey|Based on AFFiNE|general-setting/about|^[^:]+:\d+:\s*(//|\*|/\*|\{/\*)|^[^:]+json:\d+:\s*"[^"]*AFFiNE[^"]*": "(?!.*AFFiNE)""")
    return [x[:200] for x in r if not skip.search(x)]


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('affine', type=pathlib.Path)
    ap.add_argument('--server', required=True, help='public https address of your server, without a / at the end')
    a = ap.parse_args()
    AF = a.affine.resolve()
    if not re.fullmatch(r'https?://[^/\s]+', a.server):
        sys.exit('STOP: --server must be like https://board.example.com')
    if subprocess.run(['git', 'status', '--porcelain', '-uno'], cwd=AF, capture_output=True, text=True).stdout:
        sys.exit('STOP: the AFFiNE folder has changes. Run: git checkout -f && git clean -fd packages blocksuite tools')
    behaviour(a.server), look(), dashboard(a.server.rstrip("/")), developer_view(), desktop(), translations(), fixed_texts()
    rest = left_over()
    print('\n'.join(rest))
    print(f'{NAME}: branded. Places with the old name: {len(rest)}')
