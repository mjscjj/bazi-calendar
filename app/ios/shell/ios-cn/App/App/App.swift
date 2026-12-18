import SwiftUI
import Capacitor
import GoogleSignIn

@main
struct CapacitorApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) var appDelegate

    @State private var showSplash = true
    @State private var startWebView = false
    private let paper = Color(red: 251/255, green: 244/255, blue: 234/255)

    var body: some Scene {
        WindowGroup {
            ZStack {
                paper.ignoresSafeArea()
                if startWebView {
                    CapacitorView { showSplash = false }
                        .ignoresSafeArea(.container, edges: .bottom)
                }
                if showSplash {
                    paper.overlay(Image("Splash")).ignoresSafeArea()
                        .onAppear { startWebView = true }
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
