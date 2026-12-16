import SwiftUI
import Capacitor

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
