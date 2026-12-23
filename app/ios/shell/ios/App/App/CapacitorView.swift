import SwiftUI
import WebKit
import Capacitor
import GoogleSignIn
import AuthenticationServices

public struct CapacitorView: UIViewControllerRepresentable {
    let attempt: Int
    let onLoaded: () -> Void

    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        let controller = FlowDayController()
        controller.onLoaded = onLoaded
        return controller
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {
        (vc as? FlowDayController)?.retryIfNeeded(attempt)
    }
}

private final class FlowDayController: CAPBridgeViewController, UIGestureRecognizerDelegate {
    var onLoaded: (() -> Void)?
    private var attempt = 0
    private var startup: Task<Void, Never>?

    deinit { startup?.cancel() }

    // The US site otherwise starts in the device language. It saves ?lang once.
    override func instanceDescriptor() -> InstanceDescriptor {
        let descriptor = super.instanceDescriptor()
        // Capacitor debug bridge logging includes authentication payloads.
        descriptor.loggingBehavior = .none
        // The site tells people with an older app that an update is in the App Store (public/us/js/update.js).
        // FlowDayCamera stays: the server and the pages know this app by it.
        if let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String {
            descriptor.appendedUserAgentString = "FlowDayCamera FlowDay/\(version)"
        }
        if descriptor.serverURL == "https://flowday.mindflow.zone/",
           !UserDefaults.standard.bool(forKey: "hasOpenedUS") {
            descriptor.serverURL = "https://flowday.mindflow.zone/?lang=en"
        }
        return descriptor
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        UserDefaults.standard.set(UserDefaults.standard.integer(forKey: "startsUnfinished") + 1, forKey: "startsUnfinished")
        waitForFirstRender()
    }

    func retryIfNeeded(_ next: Int) {
        guard next > attempt else { return }
        attempt = next
        loadWebView()
        waitForFirstRender()
    }

    // Waits until the page shows something of its own: its moving loading picture, or the first screen.
    // isLoading can turn false before that, even on a network error, so ask the page itself.
    // When the first request fails (no network yet, or iPhones sold in mainland China, where the system asks
    // for network permission at the first launch and the request made before the answer is lost), nothing of ours is there:
    // load it again every couple of seconds, for as long as it takes. Once our page is there it looks after itself.
    private func waitForFirstRender() {
        startup?.cancel()
        startup = Task { @MainActor [weak self] in
            var idle = 0
            while !Task.isCancelled {
                do { try await Task.sleep(nanoseconds: 120_000_000) } catch { return }
                guard let self, let page = self.webView else { continue }
                // 0: not our page; 1: ours, still blank; 2: something to see
                let state = try? await page.evaluateJavaScript(
                    "document.querySelector('#topRight #langBtn') && document.querySelector('#view > *') ? 2 : document.getElementById('view') ? 1 : 0"
                )
                guard !Task.isCancelled else { return }
                let ours = page.url?.host != nil && page.url?.host == self.bridge?.config.serverURL.host
                if ours, state as? Int == 2 {
                    if page.url?.host == "flowday.mindflow.zone" {
                        UserDefaults.standard.set(true, forKey: "hasOpenedUS")
                    }
                    self.reportStart(to: page)
                    self.onLoaded?()
                    return
                }
                idle = page.isLoading || (ours && state as? Int == 1) ? 0 : idle + 1
                if idle >= 16 {
                    idle = 0
                    self.reloads += 1
                    self.loadWebView()
                }
            }
        }
    }

    // How hard it was to start, for the page to log with its own timing (us.js, us_app_start): numbers only.
    // A start that was given up on is counted here and told the next time the site can be reached.
    private var reloads = 0
    private let began = Date()
    private func reportStart(to page: WKWebView) {
        let store = UserDefaults.standard
        let lost = max(0, store.integer(forKey: "startsUnfinished") - 1)
        store.set(0, forKey: "startsUnfinished")
        let ms = Int(Date().timeIntervalSince(began) * 1000)
        page.evaluateJavaScript("window.fdStart = { ms: \(ms), reloads: \(reloads), taps: \(attempt), lost: \(lost) }", completionHandler: nil)
    }

    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        bridge?.registerPluginInstance(FlowDayGoogle())
        bridge?.registerPluginInstance(FlowDayApple())
        bridge?.registerPluginInstance(FlowDayNative())
        if Bundle.main.bundleIdentifier == "zone.mindflow.flowday",
           bridge?.config.serverURL.scheme == "https",
           bridge?.config.serverURL.host == "flowday.mindflow.zone",
           bridge?.config.serverURL.port == nil || bridge?.config.serverURL.port == 443 {
            bridge?.registerPluginInstance(FlowDayPurchase())
        }
        let back = UIPanGestureRecognizer(target: self, action: #selector(navigateBack(_:)))
        back.delegate = self
        webView?.addGestureRecognizer(back)
    }

    func gestureRecognizerShouldBegin(_ gestureRecognizer: UIGestureRecognizer) -> Bool {
        guard let pan = gestureRecognizer as? UIPanGestureRecognizer else { return false }
        let startX = pan.location(in: view).x - pan.translation(in: view).x
        let velocity = pan.velocity(in: view)
        return startX <= 28 && velocity.x > abs(velocity.y) && webView?.canGoBack == true
    }

    func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer,
                           shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool {
        true
    }

    @objc private func navigateBack(_ gesture: UIPanGestureRecognizer) {
        guard gesture.state == .ended, gesture.translation(in: view).x > 48,
              let webView, webView.canGoBack else { return }
        webView.goBack()
    }
}

@objc(FlowDayApple)
final class FlowDayApple: CAPPlugin, CAPBridgedPlugin, ASAuthorizationControllerDelegate,
                          ASAuthorizationControllerPresentationContextProviding {
    let identifier = "FlowDayApple"
    let jsName = "FlowDayApple"
    let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "signIn", returnType: CAPPluginReturnPromise)]
    private var pendingCall: CAPPluginCall?
    private var authorizationController: ASAuthorizationController?
    private var window: UIWindow?

    // Apple login is enabled for the US App ID only. Never expose credentials to another site.
    private var onSite: Bool {
        guard Bundle.main.bundleIdentifier == "zone.mindflow.flowday",
              let page = bridge?.webView?.url else { return false }
        return page.scheme == "https" && page.host == "flowday.mindflow.zone"
            && (page.port == nil || page.port == 443)
    }

    @objc func signIn(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard self.onSite, let nonce = call.getString("nonce"), !nonce.isEmpty,
                  let window = self.bridge?.viewController?.view.window else {
                call.reject("Invalid Apple sign-in request")
                return
            }
            guard self.pendingCall == nil else {
                call.reject("Apple sign-in already in progress")
                return
            }
            let request = ASAuthorizationAppleIDProvider().createRequest()
            request.requestedScopes = [.email]
            // The server owns the nonce. Send it unchanged; do not hash it in the client.
            request.nonce = nonce
            let controller = ASAuthorizationController(authorizationRequests: [request])
            self.pendingCall = call
            self.window = window
            self.authorizationController = controller
            controller.delegate = self
            controller.presentationContextProvider = self
            controller.performRequests()
        }
    }

    func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        window ?? ASPresentationAnchor()
    }

    func authorizationController(controller: ASAuthorizationController,
                                 didCompleteWithAuthorization authorization: ASAuthorization) {
        DispatchQueue.main.async {
            guard let call = self.finish(controller) else { return }
            guard self.onSite,
                  let credential = authorization.credential as? ASAuthorizationAppleIDCredential,
                  let tokenData = credential.identityToken,
                  let codeData = credential.authorizationCode,
                  let idToken = String(data: tokenData, encoding: .utf8), !idToken.isEmpty,
                  let authorizationCode = String(data: codeData, encoding: .utf8), !authorizationCode.isEmpty else {
                call.reject("Apple sign-in unavailable")
                return
            }
            call.resolve(["idToken": idToken, "authorizationCode": authorizationCode])
        }
    }

    func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        DispatchQueue.main.async {
            guard let call = self.finish(controller) else { return }
            guard self.onSite else {
                call.reject("Apple sign-in unavailable")
                return
            }
            let failure = error as NSError
            if failure.domain == ASAuthorizationError.errorDomain,
               failure.code == ASAuthorizationError.canceled.rawValue {
                call.resolve(["canceled": true])
            } else {
                // Do not forward system errors, tokens, codes or nonces to logs.
                call.reject("Apple sign-in unavailable")
            }
        }
    }

    private func finish(_ controller: ASAuthorizationController) -> CAPPluginCall? {
        guard controller === authorizationController else { return nil }
        let call = pendingCall
        pendingCall = nil
        authorizationController = nil
        window = nil
        return call
    }
}

@objc(FlowDayGoogle)
final class FlowDayGoogle: CAPPlugin, CAPBridgedPlugin {
    let identifier = "FlowDayGoogle"
    let jsName = "FlowDayGoogle"
    let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "signIn", returnType: CAPPluginReturnPromise)]
    private var signingIn = false

    private var onSite: Bool {
        guard let bridge, let page = bridge.webView?.url else { return false }
        return page.scheme == "https" && page.host == bridge.config.serverURL.host && page.port == nil
    }

    @objc func signIn(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let presenter = self.bridge?.viewController, self.onSite, !self.signingIn,
                  let nonce = call.getString("nonce"), !nonce.isEmpty else {
                call.reject("Invalid Google sign-in request")
                return
            }
            self.signingIn = true
            GIDSignIn.sharedInstance.signIn(withPresenting: presenter, hint: nil,
                                             additionalScopes: nil, nonce: nonce) { result, error in
                self.signingIn = false
                if let error = error as NSError?, error.domain == kGIDSignInErrorDomain,
                   error.code == GIDSignInError.canceled.rawValue {
                    call.resolve(["canceled": true])
                    return
                }
                guard self.onSite, let token = result?.user.idToken?.tokenString else {
                    call.reject("Google sign-in unavailable")
                    return
                }
                call.resolve(["idToken": token])
            }
        }
    }
}
