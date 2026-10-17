import SwiftUI
import WidgetKit

// design/platform/pf-Widgets (small: bounce 24h, medium: sent today, medium: inbox) and
// pf-WidgetConfig (the same card for any metric and period).

struct MetricsWidgetView: View {
  let entry: ReEntry
  @Environment(\.widgetFamily) private var family
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let p = RePalette.resolve(entry.summary?.theme, scheme)
    let f = ReFormat(entry.summary?.isPT ?? (Locale.current.language.languageCode?.identifier == "pt"))
    let metric = entry.metric ?? (family == .systemSmall ? .bounce : .sent)
    Group {
      if let s = entry.summary, !s.pro {
        LockedView(p: p, f: f)
      } else if let team = entry.team {
        content(team, metric, p, f)
      } else {
        EmptyStateView(p: p, f: f)
      }
    }
    .reTextSizeLimit()
    .containerBackground(p.surface, for: .widget)
    .widgetURL(URL(string: entry.summary?.pro == false ? "re://paywall" : metric == .inbox ? "re://inbox" : "re://"))
  }

  @ViewBuilder
  private func content(_ team: ReTeam, _ metric: WidgetMetric, _ p: RePalette, _ f: ReFormat) -> some View {
    // A period the app has not loaded yet falls back to the other one, labelled as what it is.
    let week = entry.week ? team.week != nil || team.day == nil : team.day == nil && team.week != nil
    let period = team.period(week)
    switch (family, metric) {
    case (.systemMedium, .inbox): InboxMedium(team: team, p: p, f: f)
    case (.systemMedium, .sent): SentMedium(period: period, week: week, p: p, f: f)
    case (.systemMedium, .bounce): CardMedium(card: .bounce(team, period, week, f), team: team, p: p, f: f)
    case (_, .inbox): CardSmall(card: .inbox(team, f), p: p, f: f)
    case (_, .sent): CardSmall(card: .sent(period, week, f), p: p, f: f)
    default: CardSmall(card: .bounce(team, period, week, f), p: p, f: f)
    }
  }
}

// One metric as label, value, chart and footer. Shared by the small widget and the medium bounce card.
struct Card {
  var label: String
  var value: String
  var warn = false
  var spark: [Double]? = nil
  var bars: [Double]? = nil
  var foot: String
  var footCount: String? = nil

  static func bounce(_ team: ReTeam, _ period: RePeriod?, _ week: Bool, _ f: ReFormat) -> Card {
    let lastHour = team.bouncesLastHour ?? 0
    return Card(
      label: week ? f.t("Bounce · 7 dias", "Bounce · 7 days") : "Bounce 24h",
      value: f.percent(period?.bounceRate),
      warn: true,
      spark: week ? nil : period?.bounceBars,
      bars: week ? period?.bounceBars : nil,
      foot: week
        ? f.t("\(f.number(period?.bounced ?? 0)) bounces", "\(f.number(period?.bounced ?? 0)) bounces")
        : f.t(" na última hora", " in the last hour"),
      footCount: week ? nil : f.number(lastHour))
  }

  static func sent(_ period: RePeriod?, _ week: Bool, _ f: ReFormat) -> Card {
    let delta = f.delta(period?.sentDelta)
    return Card(
      label: week ? f.t("Enviados · 7 dias", "Sent · 7 days") : f.t("Enviados hoje", "Sent today"),
      value: f.number(period?.sent ?? 0),
      bars: period?.bars.map(Double.init),
      foot: delta.map { week ? f.t("\($0) vs. semana anterior", "\($0) vs. last week") : f.t("\($0) vs. ontem", "\($0) vs. yesterday") }
        ?? f.t("Entregues \(f.percent(period?.deliveryRate))", "Delivered \(f.percent(period?.deliveryRate))"))
  }

  static func inbox(_ team: ReTeam, _ f: ReFormat) -> Card {
    guard let inbox = team.inbox else {
      return Card(label: "Inbox", value: "—", foot: f.t("Sem inbox neste time", "No inbox on this team"))
    }
    let last = inbox.threads.first
    return Card(
      label: "Inbox · \(inbox.address.split(separator: "@").first.map { "\($0)@" } ?? inbox.address)",
      value: f.number(inbox.unread),
      foot: last.map { "\($0.from), \(f.time($0.at))" } ?? f.t("não lidas", "unread"))
  }
}

struct CardSmall: View {
  let card: Card
  let p: RePalette
  let f: ReFormat

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      HStack {
        Text(card.label).font(ReFont.ui(13)).foregroundColor(p.muted).lineLimit(1)
        Spacer(minLength: 4)
        ReBadge(size: 18, edge: p.isDark)
      }
      Spacer(minLength: 4)
      // The small card keeps the value in text color; the warning lives in the footer (pf-Widgets).
      Text(card.value)
        .font(ReFont.mono(36, .medium)).tracking(-1).foregroundColor(p.text)
        .minimumScaleFactor(0.5).lineLimit(1)
      Spacer(minLength: 4)
      if let spark = card.spark, spark.count > 1 {
        Sparkline(values: spark).stroke(p.hi, style: StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
          .frame(height: 26)
      } else if let bars = card.bars {
        Bars(values: bars, p: p, last: card.warn ? p.warn : p.hi, spacing: 3).frame(height: 26)
      }
      Spacer(minLength: 4)
      Foot(card: card, p: p)
    }
  }
}

struct Foot: View {
  let card: Card
  let p: RePalette

  var body: some View {
    HStack(spacing: 6) {
      if let count = card.footCount {
        Circle().fill(p.warn).frame(width: 6, height: 6)
        (Text(count).font(ReFont.mono(12)).foregroundColor(p.warn) + Text(card.foot).font(ReFont.ui(12)).foregroundColor(p.muted))
          .lineLimit(1)
      } else {
        Text(card.foot).font(ReFont.ui(12)).foregroundColor(p.muted).lineLimit(1)
      }
    }
  }
}

struct CardMedium: View {
  let card: Card
  let team: ReTeam
  let p: RePalette
  let f: ReFormat

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      HStack(alignment: .bottom, spacing: 16) {
        VStack(alignment: .leading, spacing: 2) {
          Text(card.label).font(ReFont.ui(13)).foregroundColor(p.muted).lineLimit(1)
          Text(card.value).font(ReFont.mono(30, .medium)).tracking(-0.6).foregroundColor(card.warn ? p.warn : p.text)
            .lineLimit(1).minimumScaleFactor(0.6)
        }
        Spacer(minLength: 0)
        Bars(values: card.bars ?? card.spark ?? [], p: p, last: card.warn ? p.warn : p.hi, spacing: 3)
          .frame(maxWidth: 140, maxHeight: 46)
      }
      Spacer(minLength: 8)
      Rectangle().fill(p.divider).frame(height: 1)
      HStack(spacing: 6) {
        ReBadge(size: 16, edge: p.isDark)
        Text(team.name).font(ReFont.ui(12)).foregroundColor(p.muted).lineLimit(1)
        Spacer(minLength: 8)
        if let count = card.footCount {
          (Text(count).font(ReFont.mono(12)).foregroundColor(p.warn) + Text(card.foot).font(ReFont.ui(12)).foregroundColor(p.muted))
            .lineLimit(1)
        } else {
          Text(card.foot).font(ReFont.ui(12)).foregroundColor(p.muted).lineLimit(1)
        }
      }
      .padding(.top, 10)
    }
  }
}

struct SentMedium: View {
  let period: RePeriod?
  let week: Bool
  let p: RePalette
  let f: ReFormat

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      HStack(alignment: .bottom, spacing: 16) {
        VStack(alignment: .leading, spacing: 2) {
          Text(week ? f.t("Enviados · 7 dias", "Sent · 7 days") : f.t("Enviados hoje", "Sent today"))
            .font(ReFont.ui(13)).foregroundColor(p.muted).lineLimit(1)
          Text(f.number(period?.sent ?? 0)).font(ReFont.mono(30, .medium)).tracking(-0.6).foregroundColor(p.text)
            .lineLimit(1).minimumScaleFactor(0.6)
        }
        Spacer(minLength: 0)
        // The design draws 12 bars: the 24 hourly buckets are paired.
        Bars(values: compact(period?.bars ?? []), p: p, last: p.hi, spacing: 4).frame(maxWidth: 150, maxHeight: 46)
      }
      Spacer(minLength: 8)
      Rectangle().fill(p.divider).frame(height: 1)
      HStack(spacing: 8) {
        stat(f.t("Entregues", "Delivered"), f.percent(period?.deliveryRate), p.text)
        stat(f.t("Aberturas", "Opens"), f.percent(period?.openRate), p.text)
        stat("Bounce", f.percent(period?.bounceRate), p.warn)
      }
      .padding(.top, 10)
    }
  }

  private func compact(_ bars: [Int]) -> [Double] {
    guard bars.count > 12 else { return bars.map(Double.init) }
    return stride(from: bars.count % 2, to: bars.count, by: 2).map { Double(bars[$0] + (bars[safe: $0 + 1] ?? 0)) }
  }

  private func stat(_ k: String, _ v: String, _ c: Color) -> some View {
    VStack(alignment: .leading, spacing: 1) {
      Text(k).font(ReFont.ui(11)).foregroundColor(p.muted).lineLimit(1)
      Text(v).font(ReFont.mono(15)).foregroundColor(c).lineLimit(1)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}

struct InboxMedium: View {
  let team: ReTeam
  let p: RePalette
  let f: ReFormat

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      HStack(spacing: 8) {
        ReBadge(size: 20, edge: p.isDark)
        Text(team.inbox?.address ?? "Inbox").font(ReFont.ui(13, .semibold)).foregroundColor(p.text).lineLimit(1)
          .truncationMode(.middle)
        if let inbox = team.inbox, inbox.unread > 0 {
          (Text("· ") + Text(f.number(inbox.unread)).font(ReFont.mono(13)) + Text(f.t(" não lidas", " unread")))
            .font(ReFont.ui(13)).foregroundColor(p.muted).lineLimit(1).fixedSize()
        }
        Spacer(minLength: 0)
      }
      if let threads = team.inbox?.threads, !threads.isEmpty {
        ForEach(Array(threads.prefix(2).enumerated()), id: \.offset) { _, th in
          Rectangle().fill(p.divider).frame(height: 1).padding(.top, 9)
          ThreadRow(thread: th, p: p, f: f).padding(.top, 8)
        }
        Spacer(minLength: 0)
      } else {
        Rectangle().fill(p.divider).frame(height: 1).padding(.top, 9)
        Spacer(minLength: 0)
        Text(team.inbox == nil ? f.t("Nenhuma inbox neste time.", "No inbox on this team.") : f.t("Nenhuma conversa ainda.", "No conversations yet."))
          .font(ReFont.ui(13)).foregroundColor(p.muted)
        Spacer(minLength: 0)
      }
    }
  }
}

// Unread: lime/ink dot and semibold sender. Read: same grid, no dot, regular weight.
struct ThreadRow: View {
  let thread: ReThread
  let p: RePalette
  let f: ReFormat

  var body: some View {
    let unread = thread.unread ?? true
    HStack(alignment: .firstTextBaseline, spacing: 10) {
      Circle().fill(unread ? p.hi : .clear).frame(width: 7, height: 7).alignmentGuide(.firstTextBaseline) { $0[.bottom] - 1 }
      VStack(alignment: .leading, spacing: 2) {
        HStack(alignment: .firstTextBaseline) {
          Text(thread.from).font(ReFont.ui(14, unread ? .semibold : .regular)).foregroundColor(p.text).lineLimit(1)
          Spacer(minLength: 8)
          Text(f.time(thread.at)).font(ReFont.mono(12)).foregroundColor(p.muted).fixedSize()
        }
        Text(thread.subject.isEmpty ? f.t("(sem assunto)", "(no subject)") : thread.subject)
          .font(ReFont.ui(13)).foregroundColor(p.muted).lineLimit(1)
      }
    }
  }
}

struct LockedView: View {
  let p: RePalette
  let f: ReFormat

  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      ReBadge(size: 28, edge: p.isDark)
      Spacer(minLength: 0)
      Text("re: Pro").font(ReFont.ui(15, .semibold)).foregroundColor(p.text)
      Text(f.t("Widgets fazem parte do re: Pro. Toque para ver.", "Widgets are part of re: Pro. Tap to see."))
        .font(ReFont.ui(12)).foregroundColor(p.muted).lineLimit(3)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}

struct EmptyStateView: View {
  let p: RePalette
  let f: ReFormat

  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      ReBadge(size: 28, edge: p.isDark)
      Spacer(minLength: 0)
      Text(f.t("Abra o re: para carregar os dados.", "Open re: to load your data."))
        .font(ReFont.ui(13)).foregroundColor(p.muted).lineLimit(3)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}

// ---- Charts

struct Sparkline: Shape {
  let values: [Double]

  func path(in rect: CGRect) -> Path {
    var path = Path()
    guard let lo = values.min(), let hi = values.max(), values.count > 1 else { return path }
    let span = max(hi - lo, 0.0001)
    for (i, v) in values.enumerated() {
      let pt = CGPoint(
        x: rect.minX + 1 + CGFloat(i) / CGFloat(values.count - 1) * (rect.width - 2),
        y: rect.maxY - 1 - CGFloat((v - lo) / span) * (rect.height - 2))
      i == 0 ? path.move(to: pt) : path.addLine(to: pt)
    }
    return path
  }
}

// Bars drawn as one shape in its own rect (no GeometryReader, see FillBar).
struct Bars: View {
  let values: [Double]
  let p: RePalette
  let last: Color
  var spacing: CGFloat = 4

  var body: some View {
    ZStack {
      BarShape(values: values, spacing: spacing, only: .rest).fill(p.fill)
      BarShape(values: values, spacing: spacing, only: .last).fill(last)
    }
  }
}

struct BarShape: Shape {
  enum Part { case rest, last }
  let values: [Double]
  let spacing: CGFloat
  let only: Part

  func path(in rect: CGRect) -> Path {
    var path = Path()
    let n = values.count
    guard n > 0, rect.width.isFinite, rect.height.isFinite, rect.width > 0 else { return path }
    let top = max(values.max() ?? 0, 0.0001)
    let w = max(1, (rect.width - spacing * CGFloat(n - 1)) / CGFloat(n))
    for (i, v) in values.enumerated() where (i == n - 1) == (only == .last) {
      let h = max(rect.height * 0.04, rect.height * CGFloat(max(v, 0) / top))
      let r = CGRect(x: rect.minX + CGFloat(i) * (w + spacing), y: rect.maxY - h, width: w, height: h)
      path.addRoundedRect(in: r, cornerSize: CGSize(width: min(2, w / 2), height: min(2, w / 2)))
    }
    return path
  }
}

extension Array {
  subscript(safe i: Int) -> Element? { indices.contains(i) ? self[i] : nil }
}
