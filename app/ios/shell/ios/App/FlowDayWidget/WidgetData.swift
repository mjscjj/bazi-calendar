import Foundation
import WidgetKit

// Shared with the app through the App Group. The app writes it (FlowDayNative.setWidgetData) whenever Today renders;
// for signed-in people the widget also refreshes it itself from /api/us/widget/<token> (the read-only lock screen link).
enum WidgetStore {
    static let group = "group.zone.mindflow.flowday"
    static var defaults: UserDefaults? { UserDefaults(suiteName: group) }
    static var token: String? { defaults?.string(forKey: "token") }
    static var base: String { defaults?.string(forKey: "base") ?? "https://flowday.mindflow.zone" }
    static var tz: String { defaults?.string(forKey: "tz") ?? TimeZone.current.identifier }

    static func load() -> WData? {
        guard let raw = defaults?.data(forKey: "data") else { return nil }
        return try? JSONDecoder().decode(WData.self, from: raw)
    }
    static func save(_ raw: Data) {
        defaults?.set(raw, forKey: "data")
        defaults?.set(Date().timeIntervalSince1970, forKey: "fetchedAt")
    }
    static var fetchedAt: Date { Date(timeIntervalSince1970: defaults?.double(forKey: "fetchedAt") ?? 0) }

    // Only our own site; a short timeout so the widget never hangs.
    static func fetch() async -> WData? {
        guard let token, token.count > 20,
              var url = URLComponents(string: base + "/api/us/widget/" + token) else { return nil }
        url.queryItems = [URLQueryItem(name: "tz", value: tz)]
        guard let u = url.url, u.scheme == "https", u.host?.hasSuffix("mindflow.zone") == true else { return nil }
        var req = URLRequest(url: u, timeoutInterval: 8)
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        guard let (raw, res) = try? await URLSession.shared.data(for: req) else { return nil }
        let status = (res as? HTTPURLResponse)?.statusCode ?? 0
        // The link was reset or the account deleted: forget what we had.
        if status == 404 { defaults?.removeObject(forKey: "data"); defaults?.removeObject(forKey: "token"); return nil }
        guard status == 200, let data = try? JSONDecoder().decode(WData.self, from: raw) else { return nil }
        save(raw)
        return data
    }
}

struct WData: Codable {
    let v: Int
    let lang: String
    let today: String
    let you: WSign
    let days: [WDay]
    let cups: [String: String]
    let words: [String: String]
    func word(_ k: String) -> String { words[k] ?? k }
    func day(_ date: Date) -> WDay? { days.first { $0.date == WDay.key(date) } }
}
struct WSign: Codable { let slug: String; let name: String }
struct WHour: Codable { let start: Int; let label: String }
struct WSeg: Codable { let start: Int; let level: Int; let cup: String }
struct WDay: Codable {
    let date: String
    let score: Int
    let level: Int
    let cup: String
    let word: String
    let cupName: String
    let title: String
    let line: String
    let doList: [String]
    let dont: [String]
    let best: WHour
    let easy: WHour
    let hours: [WSeg]
    let sign: WSign
    enum CodingKeys: String, CodingKey {
        case date, score, level, cup, word, cupName, title, line, dont, best, easy, hours, sign
        case doList = "do"
    }
    static func key(_ d: Date) -> String {
        let c = Calendar.current.dateComponents([.year, .month, .day], from: d)
        return String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
    }
    // The two-hour segment that holds this moment (segments start at 23, 1, 3 … 21)
    func segment(at d: Date) -> Int {
        let h = Calendar.current.component(.hour, from: d)
        return ((h + 1) % 24) / 2
    }
}

// The painting of any day without the network: the 60-day cycle, 1970-01-01 was index 17 (辛巳).
enum Pillars {
    struct Table: Codable { let slugs: [String]; let names: [String: [String]] }
    static let table: Table? = {
        guard let url = Bundle.main.url(forResource: "pillars", withExtension: "json"),
              let raw = try? Data(contentsOf: url) else { return nil }
        return try? JSONDecoder().decode(Table.self, from: raw)
    }()
    static func index(_ d: Date) -> Int {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(identifier: "UTC")!
        let c = Calendar.current.dateComponents([.year, .month, .day], from: d)
        let day = cal.date(from: c) ?? d
        let n = Int(floor(day.timeIntervalSince1970 / 86400))
        return ((n + 17) % 60 + 60) % 60
    }
    static func slug(_ d: Date) -> String { table?.slugs[index(d)] ?? "jiazi" }
    static func name(_ d: Date, lang: String) -> String { table?.names[lang]?[index(d)] ?? table?.names["en"]?[index(d)] ?? "" }
}

// Words for the few lines the widget needs before it has any data
enum Lang {
    static var code: String {
        let p = Locale.preferredLanguages.first ?? "en"
        if p.hasPrefix("zh-Hant") || p.hasPrefix("zh-TW") || p.hasPrefix("zh-HK") { return "zh-Hant" }
        if p.hasPrefix("zh") { return "zh" }
        if p.hasPrefix("es") { return "es" }
        return "en"
    }
    static func t(_ en: String, _ zh: String, _ hant: String, _ es: String) -> String {
        switch code { case "zh": return zh; case "zh-Hant": return hant; case "es": return es; default: return en }
    }
    // "1 PM", "1 p. m.", "13点"
    static func hour(_ h: Int, lang: String) -> String {
        let h = (h % 24 + 24) % 24
        if lang == "zh" || lang == "zh-Hant" { return "\(h == 0 ? 24 : h)点" }
        let ap = lang == "es" ? (h < 12 ? "a. m." : "p. m.") : (h < 12 ? "AM" : "PM")
        return "\(h % 12 == 0 ? 12 : h % 12) \(ap)"
    }
}

struct FDEntry: TimelineEntry {
    let date: Date
    let data: WData?
    var day: WDay? { data?.day(date) }
    var tomorrow: WDay? { data?.day(date.addingTimeInterval(86400)) }
    var evening: Bool { Calendar.current.component(.hour, from: date) >= 21 }
    var lang: String { data?.lang ?? Lang.code }
}

struct FDProvider: TimelineProvider {
    func placeholder(in context: Context) -> FDEntry { FDEntry(date: Date(), data: WidgetStore.load()) }
    func getSnapshot(in context: Context, completion: @escaping (FDEntry) -> Void) {
        completion(FDEntry(date: Date(), data: WidgetStore.load()))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<FDEntry>) -> Void) {
        Task {
            var data = WidgetStore.load()
            let now = Date()
            let stale = data == nil || data?.day(now.addingTimeInterval(86400)) == nil
                || now.timeIntervalSince(WidgetStore.fetchedAt) > 6 * 3600
            if stale, WidgetStore.token != nil { data = await WidgetStore.fetch() ?? WidgetStore.load() }
            // An entry now, then at every two-hour boundary (odd hours) and midnight for the next 36 hours.
            var dates = [now]
            let cal = Calendar.current
            var t = cal.date(bySetting: .minute, value: 0, of: now) ?? now
            if t <= now { t = t.addingTimeInterval(3600) }
            while t < now.addingTimeInterval(36 * 3600) {
                let h = cal.component(.hour, from: t)
                if h % 2 == 1 || h == 0 { dates.append(t) }
                t = t.addingTimeInterval(3600)
            }
            let entries = dates.map { FDEntry(date: $0, data: data) }
            // Ask again in 6 hours (sooner refresh when signed in); the app also reloads us when Today changes.
            completion(Timeline(entries: entries, policy: .after(now.addingTimeInterval(6 * 3600))))
        }
    }
}
