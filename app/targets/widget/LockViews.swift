import SwiftUI
import WidgetKit

// Lock screen (pf-Widgets "Tela de bloqueio"): bounce gauge, unread + bounce card, and the inline line.
// The system tints accessory widgets, so these use hierarchy (primary/secondary) instead of tokens.

struct LockWidgetView: View {
  let entry: ReEntry
  @Environment(\.widgetFamily) private var family

  var body: some View {
    let f = ReFormat(entry.summary?.isPT ?? (Locale.current.language.languageCode?.identifier == "pt"))
    let locked = entry.summary?.pro == false
    Group {
      switch family {
      case .accessoryCircular: circular(f, locked)
      case .accessoryInline: inline(f, locked)
      default: rectangular(f, locked)
      }
    }
    .reTextSizeLimit()
    .containerBackground(.clear, for: .widget)
    .widgetURL(URL(string: locked ? "re://paywall" : "re://inbox"))
  }

  // 0–2% scale, the same range as the bounce alert limit.
  private func circular(_ f: ReFormat, _ locked: Bool) -> some View {
    let rate = entry.team?.day?.bounceRate
    return ZStack {
      AccessoryWidgetBackground()
      if locked || rate == nil {
        ReGlyph(dot: 6, color: .primary)
      } else {
        Gauge(value: min(rate ?? 0, 0.02), in: 0...0.02) {
          Text("bounce")
        } currentValueLabel: {
          VStack(spacing: 0) {
            Text(f.percent(rate).replacingOccurrences(of: "%", with: "")).font(ReFont.mono(15, .medium))
            Text(f.t("% bounce", "% bounce")).font(ReFont.ui(8)).foregroundStyle(.secondary)
          }
        }
        .gaugeStyle(.accessoryCircularCapacity)
      }
    }
  }

  private func rectangular(_ f: ReFormat, _ locked: Bool) -> some View {
    VStack(alignment: .leading, spacing: 1) {
      HStack(spacing: 4) {
        Image(systemName: "tray").font(.system(size: 11, weight: .medium))
        Text("re:").font(ReFont.ui(11))
      }
      .foregroundStyle(.secondary)
      if locked {
        Text("re: Pro").font(ReFont.ui(14, .semibold))
        Text(f.t("Toque para ver", "Tap to see")).font(ReFont.ui(12)).foregroundStyle(.secondary)
      } else if let team = entry.team {
        headline(team, f).font(ReFont.ui(14, .semibold)).lineLimit(1).minimumScaleFactor(0.8)
        if let last = team.inbox?.threads.first {
          // The sender truncates, the time never does.
          HStack(spacing: 0) {
            Text("\(last.from),").lineLimit(1).truncationMode(.tail)
            Text(" \(f.time(last.at))").font(ReFont.mono(12)).fixedSize()
          }
          .font(ReFont.ui(12)).foregroundStyle(.secondary)
        } else {
          Text(team.name).font(ReFont.ui(12)).foregroundStyle(.secondary).lineLimit(1)
        }
      } else {
        Text(f.t("Abra o re:", "Open re:")).font(ReFont.ui(14, .semibold))
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }

  private func headline(_ team: ReTeam, _ f: ReFormat) -> Text {
    let bounce = Text(f.percent(team.day?.bounceRate)).font(ReFont.mono(14, .medium)) + Text(" bounce")
    guard let inbox = team.inbox else { return bounce }
    return Text(f.number(inbox.unread)).font(ReFont.mono(14, .medium)) + Text(f.t(" não lidas · ", " unread · ")) + bounce
  }

  private func inline(_ f: ReFormat, _ locked: Bool) -> some View {
    guard !locked, let team = entry.team else { return Text("re:") }
    let bounce = "\(f.percent(team.day?.bounceRate)) bounce"
    guard let inbox = team.inbox else { return Text("re: \(bounce)") }
    return Text("re: \(f.number(inbox.unread))\(f.t(" não lidas", " unread")) · \(bounce)")
  }
}
