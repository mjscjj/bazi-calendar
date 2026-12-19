import SwiftUI
import WidgetKit

// Flow Day home screen and lock screen widgets. Design: design/widget-plan.md and design/widget-mockups.png.

@main
struct FlowDayWidgets: WidgetBundle {
    var body: some Widget {
        TodayPageWidget()
        HourRingWidget()
        TearOffWidget()
        NowWidget()
    }
}

// MARK: - Look

enum FD {
    static let paper = Color(red: 0.984, green: 0.965, blue: 0.933)
    static let paperDark = Color(red: 0.133, green: 0.114, blue: 0.098)
    static let ink = Color(red: 0.169, green: 0.141, blue: 0.114)
    static let ink2 = Color(red: 0.435, green: 0.392, blue: 0.345)
    static let gold = Color(red: 0.902, green: 0.710, blue: 0.271)
    static let cream = Color(red: 0.937, green: 0.882, blue: 0.741)
    static let pink = Color(red: 0.937, green: 0.780, blue: 0.769)
    static let red = Color(red: 0.788, green: 0.325, blue: 0.247)
    static let label = Color(red: 0.627, green: 0.541, blue: 0.353)
    static func font(_ size: CGFloat, _ weight: Font.Weight = .heavy) -> Font { .custom("Nunito", size: size).weight(weight) }
    static func cupColor(_ cup: String) -> Color { cup == "full" ? gold : cup == "half" ? cream : pink }
}

private func image(_ name: String, _ ext: String) -> UIImage? {
    guard let url = Bundle.main.url(forResource: name, withExtension: ext, subdirectory: "Art")
            ?? Bundle.main.url(forResource: name, withExtension: ext) else { return nil }
    return UIImage(contentsOfFile: url.path)
}

struct Painting: View {
    let slug: String
    @Environment(\.widgetRenderingMode) private var mode
    var body: some View {
        if let ui = image(slug, "jpg") {
            let img = Image(uiImage: ui).resizable()
            if #available(iOSApplicationExtension 18.0, *) {
                img.widgetAccentedRenderingMode(.desaturated).aspectRatio(contentMode: .fill)
            } else {
                img.aspectRatio(contentMode: .fill)
            }
        } else {
            FD.cream
        }
    }
}

struct Cup: View {
    let cup: String
    var size: CGFloat = 28
    var body: some View {
        if let ui = image("cup-" + cup, "png") {
            Image(uiImage: ui).resizable().scaledToFit().frame(width: size, height: size)
        }
    }
}

// What a widget shows at one moment
struct Now {
    let e: FDEntry
    var day: WDay? { e.day }
    var lang: String { e.lang }
    var hour: Int { Calendar.current.component(.hour, from: e.date) }
    // 23:00 already belongs to tomorrow's first segment
    var seg: WSeg? {
        if hour == 23 { return e.tomorrow?.hours.first }
        guard let d = day, !d.hours.isEmpty else { return nil }
        return d.hours[min(d.segment(at: e.date), d.hours.count - 1)]
    }
    var segIndex: Int { hour == 23 ? 0 : ((hour + 1) % 24) / 2 }
    var segHours: [WSeg] { (hour == 23 ? e.tomorrow?.hours : day?.hours) ?? [] }
    // Neighbouring segments with the same cup read as one stretch: "Full cup · until 3 PM", then what comes next
    var runEnd: Int {
        let h = segHours; guard segIndex < h.count else { return segIndex }
        var i = segIndex
        while i + 1 < h.count, h[i + 1].cup == h[segIndex].cup { i += 1 }
        return i
    }
    var segEnd: Int { let h = segHours; return runEnd < h.count ? (h[runEnd].start + 2) % 24 : (hour + 2) % 24 }
    var nextSeg: WSeg? { let h = segHours; return runEnd + 1 < h.count ? h[runEnd + 1] : nil }
    var colon: String { lang.hasPrefix("zh") ? "：" : ": " }
    func w(_ k: String) -> String { e.data?.word(k) ?? Now.fallback[k] ?? k }
    static let fallback: [String: String] = ["now": Lang.t("Now", "现在", "現在", "Ahora")]
    func cupName(_ c: String) -> String { e.data?.cups[c] ?? c }
    var until: String { w("until").replacingOccurrences(of: "{t}", with: Lang.hour(segEnd, lang: lang)) }
    var signSlug: String { day?.sign.slug ?? Pillars.slug(e.date) }
    var signName: String { day?.sign.name ?? Pillars.name(e.date, lang: Lang.code) }
    var weekday: String {
        let f = DateFormatter()
        f.locale = Locale(identifier: lang == "zh" ? "zh_CN" : lang == "zh-Hant" ? "zh_TW" : lang == "es" ? "es_US" : "en_US")
        f.dateFormat = lang.hasPrefix("zh") ? "EEE" : "EEE"
        return f.string(from: e.date).uppercased()
    }
    var dayNum: String { String(Calendar.current.component(.day, from: e.date)) }
    var month: String {
        let f = DateFormatter()
        f.locale = Locale(identifier: lang == "zh" ? "zh_CN" : lang == "zh-Hant" ? "zh_TW" : lang == "es" ? "es_US" : "en_US")
        f.dateFormat = lang.hasPrefix("zh") ? "M月" : "MMMM"
        return f.string(from: e.date).uppercased()
    }
    var longWeekday: String {
        let f = DateFormatter()
        f.locale = Locale(identifier: lang == "zh" ? "zh_CN" : lang == "zh-Hant" ? "zh_TW" : lang == "es" ? "es_US" : "en_US")
        f.dateFormat = "EEEE"
        return f.string(from: e.date)
    }
    static let openApp = Lang.t("Open Flow Day to see your day", "打开 Flow Day 看看你的今天", "打開 Flow Day 看看你的今天", "Abre Flow Day para ver tu día")
}

extension View {
    func paperBackground(_ dark: Bool = false) -> some View {
        containerBackground(for: .widget) { dark ? FD.paperDark : FD.paper }
    }
}

// MARK: - 1 · Today page (small)

struct TodayPageView: View {
    let e: FDEntry
    @Environment(\.colorScheme) private var scheme
    var body: some View {
        let n = Now(e: e), dark = scheme == .dark || e.evening
        GeometryReader { g in
            VStack(spacing: 0) {
                Painting(slug: n.signSlug)
                    .frame(width: g.size.width, height: g.size.height - 52).clipped()
                    .brightness(dark ? -0.12 : 0)
                    .overlay(alignment: .topLeading) {
                        VStack(spacing: 1) {
                            Text(n.weekday).font(FD.font(9, .heavy)).kerning(0.8).foregroundStyle(dark ? Color(red: 0.95, green: 0.63, blue: 0.56) : FD.red)
                            Text(n.dayNum).font(FD.font(20, .black)).foregroundStyle(dark ? FD.paper : FD.ink)
                        }
                        .padding(.horizontal, 8).padding(.vertical, 4)
                        .background(RoundedRectangle(cornerRadius: 10).fill(dark ? FD.paperDark.opacity(0.85) : Color.white.opacity(0.88)))
                        .padding(9)
                    }
                HStack(spacing: 8) {
                    if let d = n.day {
                        Cup(cup: e.evening ? (e.tomorrow?.cup ?? d.cup) : d.cup, size: 30)
                        VStack(alignment: .leading, spacing: 1) {
                            Text(e.evening ? n.w("windDown") : "\(d.word) · \(d.score)").font(FD.font(16, .black)).lineLimit(1).minimumScaleFactor(0.7)
                            Text(e.evening ? tomorrowLine(n) : d.sign.name).font(FD.font(10.5, .bold)).foregroundStyle(dark ? Color(white: 0.78) : FD.ink2).lineLimit(1).minimumScaleFactor(0.8)
                        }
                    } else {
                        VStack(alignment: .leading, spacing: 1) {
                            Text(n.signName).font(FD.font(14, .black)).lineLimit(1).minimumScaleFactor(0.7)
                            Text(Now.openApp).font(FD.font(10, .bold)).foregroundStyle(FD.ink2).lineLimit(2)
                        }
                    }
                    Spacer(minLength: 0)
                }
                .foregroundStyle(dark ? FD.paper : FD.ink)
                .padding(.horizontal, 12).frame(height: 52)
            }
        }
        .paperBackground(dark)
    }
    private func tomorrowLine(_ n: Now) -> String {
        guard let t = e.tomorrow else { return n.signName }
        return "\(n.w("tomorrow"))\(n.colon)\(t.word) · \(t.score)"
    }
}

struct TodayPageWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FlowDayToday", provider: FDProvider()) { TodayPageView(e: $0) }
            .configurationDisplayName(Lang.t("Today's page", "今天这一页", "今天這一頁", "La página de hoy"))
            .description(Lang.t("Today's painting and how the day treats you.", "今天的画，和今天对你怎么样。", "今天的畫，和今天對你怎麼樣。", "La pintura de hoy y cómo te trata el día."))
            .supportedFamilies([.systemSmall])
            .contentMarginsDisabled()
    }
}

// MARK: - 2 · Hour ring (small + lock screen circle)

struct Ring: View {
    let hours: [WSeg]
    let current: Int
    var width: CGFloat = 13
    var mono = false
    var body: some View {
        GeometryReader { g in
            let side = min(g.size.width, g.size.height), r = side / 2 - width / 2
            ZStack {
                ForEach(Array(hours.enumerated()), id: \.offset) { i, s in
                    Arc(start: Double(i) * 30 + 2, end: Double(i + 1) * 30 - 2)
                        .stroke(mono ? Color.white.opacity([0.28, 0.28, 0.28, 0.55, 1, 1][min(max(s.level, 0), 5)])
                                     : FD.cupColor(s.cup),
                                style: StrokeStyle(lineWidth: width, lineCap: .round))
                        .frame(width: r * 2, height: r * 2)
                }
                // the hand sits in the middle of the current segment
                let a = (Double(current) * 30 + 15 - 90) * .pi / 180
                Circle().fill(mono ? Color.white : FD.ink)
                    .overlay(Circle().stroke(mono ? Color.clear : Color.white, lineWidth: 2.5))
                    .frame(width: width * 1.25, height: width * 1.25)
                    .offset(x: r * cos(a), y: r * sin(a))
            }
            .frame(width: g.size.width, height: g.size.height)
        }
    }
}

struct Arc: Shape {
    let start: Double, end: Double
    func path(in rect: CGRect) -> Path {
        var p = Path()
        p.addArc(center: CGPoint(x: rect.midX, y: rect.midY), radius: rect.width / 2,
                 startAngle: .degrees(start - 90), endAngle: .degrees(end - 90), clockwise: false)
        return p
    }
}

struct HourRingView: View {
    let e: FDEntry
    @Environment(\.widgetFamily) private var family
    var body: some View {
        let n = Now(e: e)
        if family == .accessoryCircular {
            ZStack {
                AccessoryWidgetBackground()
                if let d = n.day {
                    Ring(hours: n.segHours, current: n.segIndex, width: 4.5, mono: true).padding(3)
                    VStack(spacing: 0) {
                        Text("\(d.score)").font(FD.font(17, .black))
                        Text(d.word).font(FD.font(8, .bold)).lineLimit(1).minimumScaleFactor(0.6)
                    }
                } else {
                    Text("FD").font(FD.font(14, .black))
                }
            }
            .widgetAccentable()
            .containerBackground(for: .widget) { Color.clear }
        } else {
            ZStack {
                if !n.segHours.isEmpty { Ring(hours: n.segHours, current: n.segIndex).padding(10) }
                VStack(spacing: 1) {
                    if let s = n.seg {
                        Cup(cup: s.cup, size: 44)
                        Text(n.cupName(s.cup)).font(FD.font(15, .black)).foregroundStyle(FD.ink).lineLimit(1).minimumScaleFactor(0.7)
                        Text("\(n.w("now").lowercased()) · \(n.until)").font(FD.font(10.5, .bold)).foregroundStyle(FD.ink2).lineLimit(1).minimumScaleFactor(0.7)
                    } else {
                        Painting(slug: n.signSlug).frame(width: 74, height: 50).clipShape(RoundedRectangle(cornerRadius: 10))
                        Text(Now.openApp).font(FD.font(10, .bold)).foregroundStyle(FD.ink2).multilineTextAlignment(.center).padding(.horizontal, 14)
                    }
                }
                .frame(maxWidth: 96)
            }
            .paperBackground()
        }
    }
}

struct HourRingWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FlowDayHours", provider: FDProvider()) { HourRingView(e: $0) }
            .configurationDisplayName(Lang.t("Your hours", "你的时段", "你的時段", "Tus horas"))
            .description(Lang.t("The day in twelve two-hour cups, with where you are now.", "一天十二个时段，现在走到哪一段。", "一天十二個時段，現在走到哪一段。", "El día en doce tazas de dos horas, y dónde estás ahora."))
            .supportedFamilies([.systemSmall, .accessoryCircular])
            .contentMarginsDisabled()
    }
}

// MARK: - 3 · Tear-off calendar (medium)

struct TearOffView: View {
    let e: FDEntry
    var body: some View {
        let n = Now(e: e)
        ZStack(alignment: .top) {
            HStack(spacing: 0) {
                VStack(alignment: .leading, spacing: 0) {
                    Text(n.month).font(FD.font(10.5, .heavy)).kerning(1.2).foregroundStyle(FD.red)
                    Text(n.dayNum).font(FD.font(50, .black)).kerning(-1.5).foregroundStyle(FD.ink).frame(height: 48)
                    Text(n.longWeekday).font(FD.font(12, .heavy)).foregroundStyle(FD.ink2)
                    Spacer(minLength: 4)
                    if let d = n.day {
                        HStack(spacing: 6) {
                            Cup(cup: d.cup, size: 26)
                            VStack(alignment: .leading, spacing: 0) {
                                Text(d.title).font(FD.font(12.5, .black)).foregroundStyle(FD.ink).lineLimit(2).minimumScaleFactor(0.8).fixedSize(horizontal: false, vertical: true)
                                Text("\(d.word) · \(d.score)").font(FD.font(10, .bold)).foregroundStyle(FD.ink2)
                            }
                        }
                    } else {
                        Text(n.signName).font(FD.font(12.5, .black)).foregroundStyle(FD.ink)
                    }
                }
                .frame(width: 140, alignment: .leading)
                .padding(.leading, 16).padding(.top, 26).padding(.bottom, 12)
                ZStack(alignment: .bottom) {
                    Color.clear.overlay { Painting(slug: n.signSlug) }
                    if let d = n.day, let first = d.doList.first {
                        (Text("\(n.w("best")) \(d.best.label)").font(FD.font(10.5, .black)).foregroundColor(FD.ink)
                         + Text(" · \(n.w("makeRoom"))\(n.colon)\(first)").font(FD.font(10.5, .bold)).foregroundColor(FD.ink2))
                            .lineLimit(2).minimumScaleFactor(0.85)
                            .padding(.horizontal, 9).padding(.vertical, 6)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .background(RoundedRectangle(cornerRadius: 10).fill(FD.paper.opacity(0.93)))
                            .padding(8)
                    }
                }
                .clipShape(RoundedRectangle(cornerRadius: 14))
                .padding(.top, 22).padding(.trailing, 10).padding(.bottom, 10)
            }
            // the binding strip and its perforation
            ZStack {
                Rectangle().fill(FD.red).frame(height: 14)
                HStack(spacing: 120) {
                    Circle().fill(Color(red: 0.49, green: 0.18, blue: 0.13)).frame(width: 7, height: 7)
                    Circle().fill(Color(red: 0.49, green: 0.18, blue: 0.13)).frame(width: 7, height: 7)
                }
            }
            HStack(spacing: 3) {
                ForEach(0..<60, id: \.self) { _ in Circle().fill(FD.red.opacity(0.35)).frame(width: 3, height: 3) }
            }
            .padding(.top, 16).frame(maxWidth: .infinity).clipped()
        }
        .paperBackground()
    }
}

struct TearOffWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FlowDayPage", provider: FDProvider()) { TearOffView(e: $0) }
            .configurationDisplayName(Lang.t("Tear-off calendar", "撕页日历", "撕頁日曆", "Calendario de hojas"))
            .description(Lang.t("A page a day: the date, the day's painting and its best hours.", "一天一页：日期、今天的画和好时段。", "一天一頁：日期、今天的畫和好時段。", "Una hoja al día: la fecha, la pintura del día y sus mejores horas."))
            .supportedFamilies([.systemMedium])
            .contentMarginsDisabled()
    }
}

// MARK: - 4 · Lock screen: now (rectangular) and a line (inline)

struct NowView: View {
    let e: FDEntry
    @Environment(\.widgetFamily) private var family
    var body: some View {
        let n = Now(e: e)
        Group {
            if family == .accessoryInline {
                if let d = n.day { Text("☕ \(d.word) \(d.score) · \(n.w("best").lowercased()) \(d.best.label)") }
                else { Text(n.signName) }
            } else {
                VStack(alignment: .leading, spacing: 1) {
                    Text("FLOW DAY · \(n.w("now").uppercased())").font(FD.font(10, .heavy)).opacity(0.85)
                    if let s = n.seg {
                        Text("\(n.cupName(s.cup)) · \(n.until)").font(FD.font(15, .black)).lineLimit(1).minimumScaleFactor(0.7)
                        if let nx = n.nextSeg {
                            Text(n.w("then").replacingOccurrences(of: "{c}", with: n.cupName(nx.cup).lowercased()))
                                .font(FD.font(11, .bold)).opacity(0.9).lineLimit(1)
                        }
                    } else {
                        Text(n.signName).font(FD.font(15, .black))
                        Text(Now.openApp).font(FD.font(10, .bold)).lineLimit(1)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
        .widgetAccentable()
        .containerBackground(for: .widget) { Color.clear }
    }
}

struct NowWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FlowDayNow", provider: FDProvider()) { NowView(e: $0) }
            .configurationDisplayName(Lang.t("Right now", "现在", "現在", "Ahora"))
            .description(Lang.t("How this part of the day is going, on your lock screen.", "锁屏上看现在这个时段怎么样。", "鎖屏上看現在這個時段怎麼樣。", "Cómo va esta parte del día, en tu pantalla de bloqueo."))
            .supportedFamilies([.accessoryRectangular, .accessoryInline])
    }
}
