import SwiftUI
import WidgetKit

@main
struct Render: App {
    var body: some Scene {
        WindowGroup {
            Color.clear.onAppear {
                do {
                    try render()
                    exit(0)
                } catch {
                    print(error)
                    exit(1)
                }
            }
        }
    }

    @MainActor
    func render() throws {
        let lang = Lang.code
        let url = Bundle.main.url(forResource: lang, withExtension: "json")!
        let data = try JSONDecoder().decode(WData.self, from: Data(contentsOf: url))
        precondition(data.lang == lang && Pillars.table != nil)
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyy-MM-dd HH:mm"
        for (state, time) in [("day", "12:00"), ("night", "22:00"), ("empty", "12:00")] {
            let date = formatter.date(from: "\(data.today) \(time)")!
            let entry = FDEntry(date: date, data: state == "empty" ? nil : data)
            precondition(state == "empty" || (entry.day != nil && entry.tomorrow != nil))
            @MainActor func save<V: View>(_ view: V, _ name: String, _ w: CGFloat, _ h: CGFloat, lock: Bool = false) throws {
                let content = view.frame(width: w, height: h)
                    .foregroundStyle(lock ? Color.white : Color.primary)
                    .background(lock ? Color(white: 0.2) : FD.paper)
                    .environment(\.displayScale, 3)
                    .environment(\.colorScheme, lock ? .dark : .light)
                let renderer = ImageRenderer(content: content)
                renderer.scale = 3
                let file = URL.documentsDirectory.appending(path: "\(lang)-\(state)-\(name).png")
                try renderer.uiImage!.pngData()!.write(to: file)
            }
            try save(TodayPageView(e: entry), "today-small", 170, 170)
            try save(HourRingView(e: entry, family: .systemSmall), "hours-small", 170, 170)
            try save(HourRingView(e: entry, family: .accessoryCircular), "hours-circle", 76, 76, lock: true)
            try save(TearOffView(e: entry), "page-medium", 364, 170)
            try save(NowView(e: entry, family: .accessoryRectangular), "now-rect", 172, 76, lock: true)
            try save(NowView(e: entry, family: .accessoryInline), "now-inline", 260, 28, lock: true)
        }
    }
}
