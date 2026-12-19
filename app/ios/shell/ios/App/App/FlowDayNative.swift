import Capacitor
import UIKit
import UserNotifications
import WidgetKit

// Native pieces the website asks for when it runs inside the app:
// a daily reminder (local notification, nothing leaves the phone) and the iOS share sheet.
@objc(FlowDayNative)
final class FlowDayNative: CAPPlugin, CAPBridgedPlugin, UNUserNotificationCenterDelegate {
    let identifier = "FlowDayNative"
    let jsName = "FlowDayNative"
    let pluginMethods: [CAPPluginMethod] = [
        "reminderStatus", "setReminder", "cancelReminder", "share", "setWidgetData"
    ].map { CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise) }
    private static let reminderID = "flowday.daily"
    private var sharing = false

    // Only our own site may schedule notifications or open the share sheet.
    private var onSite: Bool {
        guard let bridge, let page = bridge.webView?.url else { return false }
        return page.scheme == "https" && page.host == bridge.config.serverURL.host
            && (page.port == nil || page.port == 443)
    }

    override func load() {
        // Show the reminder even if the app is open when it fires.
        UNUserNotificationCenter.current().delegate = self
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                withCompletionHandler done: @escaping (UNNotificationPresentationOptions) -> Void) {
        done([.banner, .sound])
    }

    // Tapping the reminder opens Today.
    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                withCompletionHandler done: @escaping () -> Void) {
        if response.notification.request.identifier == Self.reminderID {
            DispatchQueue.main.async {
                _ = self.bridge?.webView?.evaluateJavaScript("location.hash = '#/today'")
            }
        }
        done()
    }

    private static func permission(_ s: UNAuthorizationStatus) -> String {
        switch s {
        case .authorized, .provisional, .ephemeral: return "granted"
        case .denied: return "denied"
        default: return "prompt"
        }
    }

    @objc func reminderStatus(_ call: CAPPluginCall) {
        guard onSite else { call.reject("Unavailable"); return }
        let center = UNUserNotificationCenter.current()
        center.getNotificationSettings { settings in
            center.getPendingNotificationRequests { pending in
                let req = pending.first { $0.identifier == Self.reminderID }
                let at = (req?.trigger as? UNCalendarNotificationTrigger)?.dateComponents
                var out: [String: Any] = ["permission": Self.permission(settings.authorizationStatus), "on": req != nil]
                if let h = at?.hour, let m = at?.minute { out["hour"] = h; out["minute"] = m }
                call.resolve(out)
            }
        }
    }

    // { hour, minute, title, body } → asks for permission the first time, then repeats every day at that time.
    @objc func setReminder(_ call: CAPPluginCall) {
        guard onSite else { call.reject("Unavailable"); return }
        let hour = call.getInt("hour") ?? -1, minute = call.getInt("minute") ?? -1
        guard (0...23).contains(hour), (0...59).contains(minute),
              let title = call.getString("title"), !title.isEmpty, title.count <= 80,
              let body = call.getString("body"), body.count <= 200 else {
            call.reject("Invalid reminder"); return
        }
        let center = UNUserNotificationCenter.current()
        center.requestAuthorization(options: [.alert, .sound]) { granted, _ in
            guard granted else { call.resolve(["on": false, "permission": "denied"]); return }
            let content = UNMutableNotificationContent()
            content.title = title
            content.body = body
            content.sound = .default
            var when = DateComponents()
            when.hour = hour
            when.minute = minute
            let request = UNNotificationRequest(identifier: Self.reminderID, content: content,
                                                trigger: UNCalendarNotificationTrigger(dateMatching: when, repeats: true))
            center.removePendingNotificationRequests(withIdentifiers: [Self.reminderID])
            center.add(request) { error in
                if error != nil { call.reject("Could not set the reminder") }
                else { call.resolve(["on": true, "permission": "granted", "hour": hour, "minute": minute]) }
            }
        }
    }

    @objc func cancelReminder(_ call: CAPPluginCall) {
        guard onSite else { call.reject("Unavailable"); return }
        UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: [Self.reminderID])
        call.resolve(["on": false])
    }

    // { image?: data URL (jpeg/png), text?, url? } → the iOS share sheet. Resolves { completed, activity }.
    @objc func share(_ call: CAPPluginCall) {
        guard onSite else { call.reject("Unavailable"); return }
        var items: [Any] = []
        if let image = call.getString("image"), let comma = image.firstIndex(of: ","),
           image.hasPrefix("data:image/"), image.count < 16_000_000,
           let data = Data(base64Encoded: String(image[image.index(after: comma)...])),
           let picture = UIImage(data: data) {
            items.append(picture)
        }
        if let text = call.getString("text"), !text.isEmpty { items.append(String(text.prefix(500))) }
        if let link = call.getString("url"), let url = URL(string: link), url.scheme == "https" { items.append(url) }
        guard !items.isEmpty else { call.reject("Nothing to share"); return }
        DispatchQueue.main.async {
            guard !self.sharing, let presenter = self.bridge?.viewController else {
                call.reject("Share unavailable"); return
            }
            self.sharing = true
            let sheet = UIActivityViewController(activityItems: items, applicationActivities: nil)
            sheet.completionWithItemsHandler = { activity, completed, _, _ in
                self.sharing = false
                call.resolve(["completed": completed, "activity": activity?.rawValue ?? ""])
            }
            // iPad needs an anchor; the app is iPhone only but keep it safe in compatibility mode.
            sheet.popoverPresentationController?.sourceView = presenter.view
            sheet.popoverPresentationController?.sourceRect = CGRect(x: presenter.view.bounds.midX,
                                                                     y: presenter.view.bounds.maxY - 40, width: 1, height: 1)
            presenter.present(sheet, animated: true)
        }
    }

    // { data?: JSON string from /api/us/widget-data, token?: read-only link token, base, tz } → the home screen widgets.
    // data null clears them (signed out, birthday removed). Only our own site may write.
    @objc func setWidgetData(_ call: CAPPluginCall) {
        guard onSite, let store = UserDefaults(suiteName: "group.zone.mindflow.flowday") else { call.reject("Unavailable"); return }
        if let data = call.getString("data"), data.count < 400_000, let raw = data.data(using: .utf8),
           (try? JSONSerialization.jsonObject(with: raw)) != nil {
            store.set(raw, forKey: "data")
            store.set(Date().timeIntervalSince1970, forKey: "fetchedAt")
        } else {
            store.removeObject(forKey: "data")
        }
        if let token = call.getString("token"), token.count > 20, token.count < 100 { store.set(token, forKey: "token") }
        else { store.removeObject(forKey: "token") }
        if let base = bridge?.config.serverURL, base.scheme == "https", let host = base.host {
            store.set("https://" + host, forKey: "base")
        }
        if let tz = call.getString("tz"), TimeZone(identifier: tz) != nil { store.set(tz, forKey: "tz") }
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve(["ok": true])
    }
}
