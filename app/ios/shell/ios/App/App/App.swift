import SwiftUI
import Capacitor
import GoogleSignIn

private enum StartupPhase { case loading, ready, failed }

@main
struct CapacitorApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) var appDelegate

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var phase = StartupPhase.loading
    @State private var attempt = 0
    @State private var startWebView = false
    @State private var slow = false
    private let paper = Color(red: 251/255, green: 244/255, blue: 234/255)

    // The site's translations are unavailable if the first request fails.
    private var retryText: (message: String, action: String) {
        let locale = Locale(identifier: Locale.preferredLanguages.first ?? "en")
        switch locale.language.languageCode?.identifier {
        case "zh":
            if locale.language.script?.identifier == "Hant" {
                return ("無法載入 Flow Day。請檢查網路連線後再試一次。", "重試")
            }
            return ("无法加载 Flow Day。请检查网络连接后重试。", "重试")
        case "es":
            return ("No se pudo cargar Flow Day. Revisa tu conexión a internet.", "Reintentar")
        default:
            return ("Flow Day couldn’t load. Check your internet connection and try again.", "Try again")
        }
    }

    private var loadingText: String {
        let locale = Locale(identifier: Locale.preferredLanguages.first ?? "en")
        switch locale.language.languageCode?.identifier {
        case "zh": return locale.language.script?.identifier == "Hant" ? "正在開啟今天的日曆…" : "正在打开今天的日历…"
        case "es": return "Abriendo tu calendario…"
        default: return "Opening your calendar…"
        }
    }

    var body: some Scene {
        WindowGroup {
            ZStack {
                paper.ignoresSafeArea()
                if startWebView {
                    CapacitorView(attempt: attempt) {
                        withAnimation(!reduceMotion ? .easeOut(duration: 0.25) : nil) {
                            phase = .ready
                        }
                    }
                        .accessibilityHidden(phase != .ready)
                        .ignoresSafeArea(.container, edges: .bottom)
                }
                if phase != .ready {
                    paper.ignoresSafeArea()
                        .overlay {
                            if phase == .failed {
                                VStack(spacing: 18) {
                                    Text(retryText.message)
                                        .multilineTextAlignment(.center)
                                    Button(retryText.action) {
                                        phase = .loading
                                        attempt += 1
                                    }
                                    .buttonStyle(.borderedProminent)
                                    .tint(Color(red: 0.22, green: 0.38, blue: 0.29))
                                }
                                .padding(24)
                            } else {
                                // Same place as the launch screen and the page's own loading picture (index.html, #boot).
                                Image("Splash").accessibilityLabel("Flow Day")
                                    .overlay(alignment: .top) {
                                        if slow {
                                            VStack(spacing: 14) {
                                                ProgressView().tint(Color(red: 0.38, green: 0.45, blue: 0.33))
                                                Text(loadingText)
                                                    .font(.system(size: 15, weight: .semibold, design: .rounded))
                                                    .foregroundStyle(Color(red: 0.45, green: 0.41, blue: 0.36))
                                            }
                                            .fixedSize()
                                            .offset(y: 160)
                                            .transition(.opacity)
                                        }
                                    }
                            }
                        }
                        .transition(.opacity)
                        .onAppear { startWebView = true }
                        .task(id: attempt) {
                            // Say so when it takes a moment, and keep retry available even if WebKit stops responding.
                            // CapacitorView goes on trying behind the message and takes it away when the page arrives.
                            slow = false
                            do { try await Task.sleep(for: .seconds(2)) } catch { return }
                            withAnimation { slow = true }
                            do { try await Task.sleep(for: .seconds(10)) } catch { return }
                            if phase == .loading { phase = .failed }
                        }
                }
            }
                .preferredColorScheme(.light)
                .onOpenURL { url in
                    if !GIDSignIn.sharedInstance.handle(url) {
                        SceneDelegateProxy.shared.handle(openURL: url)
                    }
                }
                .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in
                    SceneDelegateProxy.shared.handle(userActivity: activity)
                }
        }
    }
}
