import Foundation

// The summary the app writes into the App Group after the overview and inbox queries refresh
// (src/features/widgets.ts). Compiled into the app (App Intents) and the widget extension. Neither
// side here calls the Resend API: the app owns the OAuth tokens.

// "group." + the app's bundle id (app.config.ts). The widget extension's own id is the app's plus
// ".widgets", so it strips that to land on the same group.
let reAppGroup: String = {
  let id = Bundle.main.bundleIdentifier ?? "dev.oprimo.re"
  let app = id.hasSuffix(".widgets") ? String(id.dropLast(".widgets".count)) : id
  return "group." + app
}()
let reSummaryKey = "summary"

struct ReSummary: Codable {
  var v: Int
  var updatedAt: Double
  var lang: String
  var theme: String // "dark" | "light" | "system"
  var activeTeam: String?
  var teams: [ReTeam]

  var isPT: Bool { lang.hasPrefix("pt") }

  func team(_ id: String?) -> ReTeam? {
    if let id, let t = teams.first(where: { $0.id == id }) { return t }
    return teams.first(where: { $0.id == activeTeam }) ?? teams.first
  }

  static func load() -> ReSummary? {
    guard let defaults = UserDefaults(suiteName: reAppGroup) else { return nil }
    // ExtensionStorage stores strings as strings and objects as JSON data.
    let data = defaults.string(forKey: reSummaryKey).flatMap { $0.data(using: .utf8) } ?? defaults.data(forKey: reSummaryKey)
    guard let data else { return nil }
    return try? JSONDecoder().decode(ReSummary.self, from: data)
  }
}

struct ReTeam: Codable, Identifiable {
  var id: String
  var name: String
  var updatedAt: Double
  var day: RePeriod?
  var week: RePeriod?
  var bouncesLastHour: Int?
  var pendingDomains: Int?
  var inbox: ReInbox?

  func period(_ week: Bool) -> RePeriod? { week ? self.week : day }
}

struct RePeriod: Codable {
  var sent: Int
  var sentDelta: Double?
  var deliveryRate: Double?
  var openRate: Double?
  var bounceRate: Double?
  var bounced: Int?
  var bars: [Int]
  var bounceBars: [Double]?
}

struct ReInbox: Codable {
  var address: String
  var unread: Int
  var received7d: Int?
  var threads: [ReThread]
}

struct ReThread: Codable {
  var from: String
  var subject: String
  var at: Double
  var unread: Bool?
}

// Number and date formatting that matches the app: pt-BR (12.480 · 98,6%) or en, 24h clock.
struct ReFormat {
  let pt: Bool
  init(_ pt: Bool) { self.pt = pt }

  var locale: Locale { Locale(identifier: pt ? "pt_BR" : "en_US") }

  func t(_ ptText: String, _ en: String) -> String { pt ? ptText : en }

  func number(_ n: Int) -> String {
    let f = NumberFormatter()
    f.locale = locale
    f.numberStyle = .decimal
    return f.string(from: NSNumber(value: n)) ?? "\(n)"
  }

  // Rates are fractions (0.986). nil means "not measured" and shows a dash, never 0%.
  func percent(_ r: Double?, digits: Int = 1) -> String {
    guard let r else { return "—" }
    let f = NumberFormatter()
    f.locale = locale
    f.numberStyle = .decimal
    f.minimumFractionDigits = digits
    f.maximumFractionDigits = digits
    return (f.string(from: NSNumber(value: r * 100)) ?? "\(r * 100)") + "%"
  }

  func delta(_ d: Double?) -> String? {
    guard let d else { return nil }
    return (d >= 0 ? "+" : "−") + percent(abs(d))
  }

  func time(_ ms: Double) -> String {
    let date = Date(timeIntervalSince1970: ms / 1000)
    let f = DateFormatter()
    f.locale = locale
    f.dateFormat = Calendar.current.isDateInToday(date) ? "HH:mm" : (pt ? "d MMM" : "MMM d")
    return f.string(from: date)
  }
}
