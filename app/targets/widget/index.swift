import SwiftUI
import WidgetKit

@main
struct ReWidgetBundle: WidgetBundle {
  var body: some Widget {
    MetricsWidget()
    LockWidget()
    BroadcastLiveActivity()
  }
}

// ---- Timeline

struct ReEntry: TimelineEntry {
  let date: Date
  let summary: ReSummary?
  let team: ReTeam?
  let metric: WidgetMetric?
  let week: Bool
}

// The app reloads the timelines whenever it writes a new summary. The 15-minute refresh only
// re-reads the App Group, so a summary written by a background push lands even if no reload came.
private func nextRefresh(_ now: Date) -> Date { now.addingTimeInterval(15 * 60) }

struct MetricsProvider: AppIntentTimelineProvider {
  func placeholder(in context: Context) -> ReEntry {
    ReEntry(date: .now, summary: .sample, team: ReSummary.sample.teams.first, metric: nil, week: false)
  }

  func snapshot(for config: MetricsConfigIntent, in context: Context) async -> ReEntry {
    let s = ReSummary.load() ?? (context.isPreview ? .sample : nil)
    return ReEntry(
      date: .now, summary: s, team: s?.team(config.team), metric: config.metric.flatMap(WidgetMetric.init(rawValue:)), week: WidgetPeriod(stored: config.period) == .week)
  }

  func timeline(for config: MetricsConfigIntent, in context: Context) async -> Timeline<ReEntry> {
    let entry = await snapshot(for: config, in: context)
    return Timeline(entries: [entry], policy: .after(nextRefresh(.now)))
  }
}

struct LockProvider: TimelineProvider {
  func placeholder(in context: Context) -> ReEntry {
    ReEntry(date: .now, summary: .sample, team: ReSummary.sample.teams.first, metric: nil, week: false)
  }

  func getSnapshot(in context: Context, completion: @escaping (ReEntry) -> Void) {
    let s = ReSummary.load() ?? (context.isPreview ? .sample : nil)
    completion(ReEntry(date: .now, summary: s, team: s?.team(nil), metric: nil, week: false))
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<ReEntry>) -> Void) {
    getSnapshot(in: context) { completion(Timeline(entries: [$0], policy: .after(nextRefresh(.now)))) }
  }
}

// ---- Widgets

struct MetricsWidget: Widget {
  var body: some WidgetConfiguration {
    AppIntentConfiguration(kind: "ReMetrics", intent: MetricsConfigIntent.self, provider: MetricsProvider()) { entry in
      MetricsWidgetView(entry: entry)
    }
    .configurationDisplayName("Metrics")
    .description("Sent, bounce or inbox for a team.")
    .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
  }
}

struct LockWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "ReLock", provider: LockProvider()) { entry in
      LockWidgetView(entry: entry)
    }
    .configurationDisplayName("Lock screen")
    .description("Unread and bounce at a glance.")
    .supportedFamilies([.accessoryCircular, .accessoryRectangular, .accessoryInline])
  }
}

// ---- Preview data (widget gallery only; never shown as real numbers)

extension ReSummary {
  static let sample = ReSummary(
    v: 1, updatedAt: Date().timeIntervalSince1970 * 1000, lang: Locale.current.language.languageCode?.identifier ?? "en",
    theme: "system", pro: true, activeTeam: "sample",
    teams: [
      ReTeam(
        id: "sample", name: "PRIMODEV", updatedAt: Date().timeIntervalSince1970 * 1000,
        day: RePeriod(
          sent: 12480, sentDelta: 0.082, deliveryRate: 0.986, openRate: 0.413, bounceRate: 0.009, bounced: 112,
          bars: [34, 42, 38, 55, 48, 62, 51, 66, 58, 72, 80, 94, 70, 66, 61, 59, 72, 75, 80, 77, 84, 88, 90, 94],
          bounceBars: [0.6, 0.7, 0.5, 0.6, 0.8, 0.7, 0.6, 0.7, 0.9, 0.8, 0.7, 0.8, 1.0, 0.9, 0.8, 0.9, 1.1, 1.0, 0.9, 1.2, 1.0, 1.1, 1.3, 1.4]),
        week: RePeriod(
          sent: 81302, sentDelta: 0.031, deliveryRate: 0.984, openRate: 0.402, bounceRate: 0.011, bounced: 138,
          bars: [61, 70, 66, 74, 58, 49, 88], bounceBars: [1.0, 0.9, 1.2, 1.3, 1.0, 0.8, 1.4]),
        bouncesLastHour: 3, pendingDomains: 0,
        inbox: ReInbox(
          address: "suporte@oprimo.dev", unread: 4, received7d: 23,
          threads: [
            ReThread(from: "Marina Costa", subject: "App travando no login (Android 15)", at: Date().timeIntervalSince1970 * 1000),
            ReThread(from: "Rafael Souza", subject: "Nota fiscal de setembro não chegou", at: Date().timeIntervalSince1970 * 1000),
          ]))
    ])
}
