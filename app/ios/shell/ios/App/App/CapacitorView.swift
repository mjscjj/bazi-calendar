import SwiftUI
import Capacitor
import GoogleSignIn
import AuthenticationServices

public struct CapacitorView: UIViewControllerRepresentable {
    let onLoaded: () -> Void

    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        let controller = FlowDayController()
        controller.onLoaded = onLoaded
        return controller
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

private final class FlowDayController: CAPBridgeViewController, UIGestureRecognizerDelegate {
    var onLoaded: (() -> Void)?
    private var initialLoad: NSKeyValueObservation?

    // The US site otherwise starts in the device language. It saves ?lang once.
    override func instanceDescriptor() -> InstanceDescriptor {
        let descriptor = super.instanceDescriptor()
        // Capacitor debug bridge logging includes authentication payloads.
        descriptor.loggingBehavior = .none
        if descriptor.serverURL == "https://flowday.mindflow.zone/",
           !UserDefaults.standard.bool(forKey: "hasOpenedUS") {
            descriptor.serverURL = "https://flowday.mindflow.zone/?lang=en"
        }
        return descriptor
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        guard let webView, webView.isLoading else {
            onLoaded?()
            return
        }
        initialLoad = webView.observe(\.isLoading, options: [.new]) { [weak self] page, _ in
            guard !page.isLoading else { return }
            if page.url?.host == "flowday.mindflow.zone", page.title != nil {
                UserDefaults.standard.set(true, forKey: "hasOpenedUS")
            }
            self?.onLoaded?()
            self?.initialLoad = nil
        }
    }

    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        bridge?.registerPluginInstance(FlowDayGoogle())
        bridge?.registerPluginInstance(FlowDayApple())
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
