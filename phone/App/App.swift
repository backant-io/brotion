// The board as an app for iPhone and iPad: the web app of your own server in a window without a browser around it.
// The address and the name come from Info.plist (build.sh writes them from brand/brand.json).
import UIKit
import WebKit

let server = URL(string: Bundle.main.object(forInfoDictionaryKey: "BoardServer") as! String)!

@main
final class App: UIResponder, UIApplicationDelegate {
    func application(_ app: UIApplication, configurationForConnecting session: UISceneSession, options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let c = UISceneConfiguration(name: nil, sessionRole: session.role)
        c.delegateClass = Scene.self
        return c
    }
}

final class Scene: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private let board = Board()

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        window = UIWindow(windowScene: scene)
        window?.rootViewController = board
        window?.makeKeyAndVisible()
        if options.shortcutItem != nil { board.openTerminals() }
    }

    func windowScene(_ scene: UIWindowScene, performActionFor item: UIApplicationShortcutItem, completionHandler: @escaping (Bool) -> Void) {
        board.openTerminals()
        completionHandler(true)
    }
}

final class Board: UIViewController, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    private var web: WKWebView!
    private var watch: [NSKeyValueObservation] = []
    private var files: [ObjectIdentifier: URL] = [:]
    private let problem = UIStackView()

    override func viewDidLoad() {
        super.viewDidLoad()
        let c = WKWebViewConfiguration()
        c.allowsInlineMediaPlayback = true
        c.preferences.isElementFullscreenEnabled = true
        c.applicationNameForUserAgent = "Version/18.0 Mobile/15E148 Safari/604.1 BrotionApp/1"
        web = WKWebView(frame: .zero, configuration: c)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.allowsBackForwardNavigationGestures = true
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.isOpaque = false // no white before the page is there
        #if DEBUG
        web.isInspectable = true
        #endif
        fill(web)
        noKeyboardBar()
        makeProblem()
        // The text of the status bar is light on a dark page
        watch = [web.observe(\.themeColor) { [weak self] _, _ in self?.paint() }, web.observe(\.underPageBackgroundColor) { [weak self] _, _ in self?.paint() }]
        paint()
        #if DEBUG
        if let js = ProcessInfo.processInfo.environment["BOARD_JS"] { web.configuration.userContentController.addUserScript(WKUserScript(source: js, injectionTime: .atDocumentStart, forMainFrameOnly: false)) }
        if let s = ProcessInfo.processInfo.environment["BOARD_COOKIES"] {
            let all = s.split(separator: ";").compactMap { p -> HTTPCookie? in
                let kv = p.split(separator: "=", maxSplits: 1).map(String.init)
                return kv.count == 2 ? HTTPCookie(properties: [.name: kv[0], .value: kv[1], .domain: server.host()!, .path: "/", .secure: "TRUE"]) : nil
            }
            Task { for c in all { await web.configuration.websiteDataStore.httpCookieStore.setCookie(c) }; load() }
            if ProcessInfo.processInfo.environment["BOARD_TERMINALS"] != nil { openTerminals() }
            return
        }
        #endif
        load()
    }

    private func fill(_ v: UIView) {
        v.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(v)
        // To the edges of the screen. The page keeps its content below the clock itself (safe-area in brand/theme.css)
        NSLayoutConstraint.activate([v.topAnchor.constraint(equalTo: view.topAnchor), v.bottomAnchor.constraint(equalTo: view.bottomAnchor), v.leadingAnchor.constraint(equalTo: view.leadingAnchor), v.trailingAnchor.constraint(equalTo: view.trailingAnchor)])
    }

    /// iOS puts a bar with arrows above the keyboard. The developer view has its own keys there, and a page does not need it.
    /// There is no setting for it, so the view that takes the text gets an empty bar.
    private func noKeyboardBar() {
        guard let content = web.scrollView.subviews.first(where: { String(describing: type(of: $0)).hasPrefix("WKContent") }), let old = object_getClass(content),
              let new = objc_allocateClassPair(old, "BoardContent", 0) else { return }
        let none: @convention(block) (AnyObject) -> AnyObject? = { _ in nil }
        class_addMethod(new, #selector(getter: UIResponder.inputAccessoryView), imp_implementationWithBlock(none), "@@:")
        objc_registerClassPair(new)
        object_setClass(content, new)
    }

    private func paint() {
        let paper = UIColor { $0.userInterfaceStyle == .dark ? UIColor(red: 0.098, green: 0.098, blue: 0.106, alpha: 1) : UIColor(red: 0.965, green: 0.961, blue: 0.945, alpha: 1) }
        let c = web.themeColor ?? paper
        view.backgroundColor = c
        web.backgroundColor = c
        var white: CGFloat = 1
        c.resolvedColor(with: traitCollection).getWhite(&white, alpha: nil)
        light = white < 0.5
        setNeedsStatusBarAppearanceUpdate()
    }
    private var light = false
    override var preferredStatusBarStyle: UIStatusBarStyle { light ? .lightContent : .darkContent }

    private func load() {
        problem.isHidden = true
        web.load(URLRequest(url: server))
    }

    /* ---------- no connection ---------- */
    private func makeProblem() {
        let text = UILabel(), again = UIButton(configuration: .filled(), primaryAction: UIAction(title: "Try again") { [weak self] _ in self?.load() })
        text.text = "The board does not answer.\nLook at your internet connection."
        text.numberOfLines = 0
        text.textAlignment = .center
        text.font = .preferredFont(forTextStyle: .title3)
        text.adjustsFontForContentSizeCategory = true
        again.configuration?.baseBackgroundColor = .label
        again.configuration?.baseForegroundColor = .systemBackground
        problem.axis = .vertical
        problem.alignment = .center
        problem.spacing = 22
        problem.isHidden = true
        problem.addArrangedSubview(text)
        problem.addArrangedSubview(again)
        problem.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(problem)
        NSLayoutConstraint.activate([problem.centerXAnchor.constraint(equalTo: view.centerXAnchor), problem.centerYAnchor.constraint(equalTo: view.centerYAnchor), problem.widthAnchor.constraint(lessThanOrEqualTo: view.widthAnchor, constant: -60)])
    }
    func webView(_ w: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError e: Error) {
        let e = e as NSError
        // A stopped load (a link to another app, a download) is not a problem
        if e.code == NSURLErrorCancelled || e.domain == "WebKitErrorDomain" { return }
        if w.url == nil || w.backForwardList.currentItem == nil { problem.isHidden = false; view.bringSubviewToFront(problem) }
    }
    func webViewWebContentProcessDidTerminate(_ w: WKWebView) { w.reload() }

    /* ---------- developer view ---------- */
    func webView(_ w: WKWebView, didFinish n: WKNavigation!) {
        problem.isHidden = true
        // Only an account that has terminals gets the entry on the icon
        Task {
            for _ in 0..<20 {
                try? await Task.sleep(for: .seconds(1))
                if await has() { UIApplication.shared.shortcutItems = [UIApplicationShortcutItem(type: "terminals", localizedTitle: "Developer view", localizedSubtitle: nil, icon: UIApplicationShortcutIcon(systemImageName: "apple.terminal"))]; return }
            }
        }
    }
    private func has() async -> Bool { (try? await web.evaluateJavaScript("typeof window.brotionTerminals === 'function'")) as? Bool ?? false }
    func openTerminals() {
        Task {
            for _ in 0..<60 {
                if isViewLoaded, await has() { _ = try? await web.evaluateJavaScript("window.brotionTerminals(); true"); return }
                try? await Task.sleep(for: .milliseconds(500))
            }
        }
    }

    /* ---------- links ---------- */
    private func ours(_ u: URL) -> Bool { u.host() == server.host() || ["about", "blob", "data"].contains(u.scheme) }
    func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard let u = a.request.url else { return .cancel }
        if a.shouldPerformDownload { return .download }
        if ours(u) || a.targetFrame?.isMainFrame == false { return .allow }
        outside(u)
        return .cancel
    }
    func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction, windowFeatures f: WKWindowFeatures) -> WKWebView? {
        guard let u = a.request.url else { return nil }
        if ours(u), u.scheme == "https" { w.load(a.request) } else { outside(u) }
        return nil
    }
    private func outside(_ u: URL) { if ["https", "http", "mailto", "tel"].contains(u.scheme) { UIApplication.shared.open(u) } }

    /* ---------- files ---------- */
    func webView(_ w: WKWebView, decidePolicyFor r: WKNavigationResponse) async -> WKNavigationResponsePolicy {
        let attached = (r.response as? HTTPURLResponse)?.value(forHTTPHeaderField: "Content-Disposition")?.lowercased().hasPrefix("attachment") ?? false
        return r.canShowMIMEType && !attached ? .allow : .download
    }
    func webView(_ w: WKWebView, navigationAction a: WKNavigationAction, didBecome d: WKDownload) { d.delegate = self }
    func webView(_ w: WKWebView, navigationResponse r: WKNavigationResponse, didBecome d: WKDownload) { d.delegate = self }
    func download(_ d: WKDownload, decideDestinationUsing r: URLResponse, suggestedFilename name: String) async -> URL? {
        let dir = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let to = dir.appending(path: name)
        files[ObjectIdentifier(d)] = to
        return to
    }
    func downloadDidFinish(_ d: WKDownload) {
        guard let f = files.removeValue(forKey: ObjectIdentifier(d)) else { return }
        let share = UIActivityViewController(activityItems: [f], applicationActivities: nil)
        share.popoverPresentationController?.sourceView = view
        share.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
        present(share, animated: true)
    }

    /* ---------- questions of the page ---------- */
    private func ask(_ text: String, field: String? = nil, cancel: Bool) async -> String? {
        await withCheckedContinuation { done in
            let a = UIAlertController(title: nil, message: text, preferredStyle: .alert)
            if let field { a.addTextField { $0.text = field } }
            if cancel { a.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in done.resume(returning: nil) }) }
            a.addAction(UIAlertAction(title: "OK", style: .default) { _ in done.resume(returning: a.textFields?.first?.text ?? "") })
            present(a, animated: true)
        }
    }
    func webView(_ w: WKWebView, runJavaScriptAlertPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo) async { _ = await ask(m, cancel: false) }
    func webView(_ w: WKWebView, runJavaScriptConfirmPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo) async -> Bool { await ask(m, cancel: true) != nil }
    func webView(_ w: WKWebView, runJavaScriptTextInputPanelWithPrompt m: String, defaultText t: String?, initiatedByFrame f: WKFrameInfo) async -> String? { await ask(m, field: t ?? "", cancel: true) }
    /// Microphone and camera only for the board itself, and only after the question of the phone.
    func webView(_ w: WKWebView, decideMediaCapturePermissionsFor o: WKSecurityOrigin, initiatedBy f: WKFrameInfo, type: WKMediaCaptureType) async -> WKPermissionDecision { o.host == server.host() ? .prompt : .deny }
}
