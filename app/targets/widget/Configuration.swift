import AppIntents
import WidgetKit

// "Configurar widget" (design/platform/pf-WidgetConfig): team, metric and period. Teams are the ones
// the app has written a summary for on this device.

// Teams are offered as plain ids with titles. An AppEntity here failed to register in the extension
// ("TeamEntity is not a registered AppEntity identifier"), which dropped every saved parameter.
struct TeamOptions: DynamicOptionsProvider {
  func results() async throws -> ItemCollection<String> {
    let items = (ReSummary.load()?.teams ?? []).map { IntentItem<String>($0.id, title: "\($0.name)") }
    return ItemCollection(sections: [ItemSection(items: items)])
  }

}

enum WidgetMetric: String {
  case sent, bounce, inbox
}

// The stored value is also what the configuration sheet shows for a default, so it is the label.
enum WidgetPeriod: String {
  case day = "24h"
  case week = "7d"

  // Values saved by earlier builds.
  init?(stored: String?) {
    switch stored {
    case "24h", "day": self = .day
    case "7d", "week": self = .week
    default: return nil
    }
  }
}

// Metric and period are also plain strings with options: AppEnum parameters came back nil in the
// extension (the saved values were there, but resolved to nothing). Labels follow the app language.
private func fmt() -> ReFormat {
  ReFormat(ReSummary.load()?.isPT ?? (Locale.current.language.languageCode?.identifier == "pt"))
}

struct MetricOptions: DynamicOptionsProvider {
  func results() async throws -> ItemCollection<String> {
    let f = fmt()
    return ItemCollection(sections: [
      ItemSection(items: [
        IntentItem<String>(WidgetMetric.sent.rawValue, title: "\(f.t("Enviados", "Sent"))"),
        IntentItem<String>(WidgetMetric.bounce.rawValue, title: "Bounce"),
        IntentItem<String>(WidgetMetric.inbox.rawValue, title: "Inbox"),
      ])
    ])
  }
}

struct PeriodOptions: DynamicOptionsProvider {
  func results() async throws -> ItemCollection<String> {
    ItemCollection(sections: [
      ItemSection(items: [
        IntentItem<String>(WidgetPeriod.day.rawValue, title: "24h"),
        IntentItem<String>(WidgetPeriod.week.rawValue, title: "7d"),
      ])
    ])
  }

  func defaultResult() async -> String? { WidgetPeriod.day.rawValue }
}

struct MetricsConfigIntent: WidgetConfigurationIntent {
  static var title: LocalizedStringResource = "re:"
  static var description = IntentDescription("Choose what the widget shows.")

  // Unset: the team active in the app.
  @Parameter(title: "Team", optionsProvider: TeamOptions())
  var team: String?

  // Unset: the small widget shows bounce and the medium one shows sent, as in the design.
  @Parameter(title: "Metric", optionsProvider: MetricOptions())
  var metric: String?

  // Unset: 24h.
  @Parameter(title: "Period", optionsProvider: PeriodOptions())
  var period: String?
}
