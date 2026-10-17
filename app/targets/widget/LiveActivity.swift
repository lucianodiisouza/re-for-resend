import ActivityKit
import SwiftUI
import WidgetKit

// design/platform/pf-LiveActivity: broadcast sending. Lock screen card and the Dynamic Island.
// System surfaces on a dark lock screen: dark tokens, lime as the signal. Compact and minimal use the
// ":" glyph, never the wordmark.

struct BroadcastLiveActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: BroadcastActivityAttributes.self) { ctx in
      LockCard(ctx: ctx)
        .reTextSizeLimit()
        .activityBackgroundTint(RePalette.dark.surface)
        .activitySystemActionForegroundColor(RePalette.dark.text)
        .widgetURL(URL(string: "re://broadcast/\(ctx.attributes.broadcastId)"))
    } dynamicIsland: { ctx in
      let p = RePalette.dark
      let f = ReFormat(ctx.attributes.lang.hasPrefix("pt"))
      let s = ctx.state
      return DynamicIsland {
        // One region for the whole card, so the header reads as one row like the design. The expanded
        // island is ~160pt tall including the sensor area, so the rates sit beside the count instead of
        // taking a row of their own: header (28) · 12 · count + rates (30) · 12 · progress (8).
        DynamicIslandExpandedRegion(.bottom) {
          VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 10) {
              ReBadge(size: 28, edge: true)
              Text(ctx.attributes.name).font(ReFont.ui(15, .semibold)).foregroundColor(p.text).lineLimit(1)
              Spacer(minLength: 8)
              Trailing(ctx: ctx, p: p, f: f).font(ReFont.mono(13)).foregroundColor(p.muted)
            }
            HStack(alignment: .lastTextBaseline, spacing: 12) {
              Count(state: s, p: p, f: f, big: 24, small: 15)
              Spacer(minLength: 0)
              VStack(alignment: .trailing, spacing: 2) {
                rate(f.t("entregues", "delivered"), f.percent(s.deliveryRate), p.text, p)
                rate("bounce", f.percent(s.bounceRate), p.warn, p)
              }
              .fixedSize()
            }
            Progress(state: s, p: p)
          }
          .padding(.horizontal, 8)
          .padding(.bottom, 6)
          .reTextSizeLimit()
        }
      } compactLeading: {
        ReBadge(size: 22, edge: true)
      } compactTrailing: {
        if let frac = fraction(s) {
          Text(f.percent(frac, digits: 0)).font(ReFont.mono(14, .medium)).foregroundColor(p.hi)
        } else if s.status == "sending" {
          Text(ctx.attributes.startedAt, style: .timer).font(ReFont.mono(14, .medium)).foregroundColor(p.hi)
            .monospacedDigit().multilineTextAlignment(.trailing).frame(width: 44, alignment: .trailing)
        } else {
          Image(systemName: s.status == "sent" ? "checkmark" : "xmark").foregroundColor(p.hi)
        }
      } minimal: {
        if let frac = fraction(s) {
          Ring(frac: frac, p: p)
        } else {
          ReGlyph(dot: 4)
        }
      }
      .keylineTint(p.hi)
      .widgetURL(URL(string: "re://broadcast/\(ctx.attributes.broadcastId)"))
    }
  }
}

private func rate(_ k: String, _ v: String, _ c: Color, _ p: RePalette) -> some View {
  HStack(spacing: 4) {
    Text(k).font(ReFont.ui(12)).foregroundColor(p.muted)
    Text(v).font(ReFont.mono(12)).foregroundColor(c)
  }
}

private func fraction(_ s: BroadcastActivityAttributes.ContentState) -> Double? {
  if s.status == "sent" { return 1 }
  guard let sent = s.sent, let total = s.total, total > 0 else { return nil }
  return min(1, Double(sent) / Double(total))
}

// The lock screen gives a Live Activity at most 160pt of height. Everything here fits in ~136pt
// with equal 16pt insets: header (36) · 14 · progress (8) · 14 · metrics (34). The elapsed time
// moved from a footer row into the subtitle so the card never gets squeezed at the top.
private struct LockCard: View {
  let ctx: ActivityViewContext<BroadcastActivityAttributes>

  var body: some View {
    let p = RePalette.dark
    let f = ReFormat(ctx.attributes.lang.hasPrefix("pt"))
    let s = ctx.state
    VStack(alignment: .leading, spacing: 14) {
      HStack(alignment: .top, spacing: 12) {
        // Down by the gap between the title's line top and its cap height, so the tile, the title and
        // the count share one top line and the visual insets match the bottom.
        ReBadge(size: 36, edge: true).alignmentGuide(.top) { $0[.top] - 3 }
        HStack(alignment: .firstTextBaseline, spacing: 12) {
          VStack(alignment: .leading, spacing: 3) {
            Text(title(s.status, f)).font(ReFont.ui(15, .semibold)).foregroundColor(p.text).lineLimit(1)
            Subtitle(ctx: ctx, p: p, f: f)
          }
          Spacer(minLength: 0)
          VStack(alignment: .trailing, spacing: 3) {
            if let sent = s.sent {
              Text(f.number(sent)).font(ReFont.mono(17, .medium)).foregroundColor(p.text)
              if let total = s.total {
                Text("/ \(f.number(total))").font(ReFont.mono(12)).foregroundColor(p.muted)
              }
            } else if let total = s.total {
              Text(f.number(total)).font(ReFont.mono(17, .medium)).foregroundColor(p.text)
              Text(f.t("destinatários", "recipients")).font(ReFont.ui(12)).foregroundColor(p.muted)
            }
          }
          .fixedSize()
        }
      }
      Progress(state: s, p: p)
      HStack(alignment: .top, spacing: 12) {
        stat(f.t("Entregues", "Delivered"), f.percent(s.deliveryRate), p.text, p)
        stat(f.t("Aberturas", "Opens"), f.percent(s.openRate), p.text, p)
        stat("Bounce", f.percent(s.bounceRate), p.warn, p)
      }
    }
    .padding(16)
  }

  private func stat(_ k: String, _ v: String, _ c: Color, _ p: RePalette) -> some View {
    VStack(alignment: .leading, spacing: 3) {
      Text(k).font(ReFont.ui(12)).foregroundColor(p.muted).lineLimit(1)
      Text(v).font(ReFont.mono(15)).foregroundColor(c).lineLimit(1)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}

// "Novidades de outubro · 4:18" while sending: the name truncates, the clock never does.
private struct Subtitle: View {
  let ctx: ActivityViewContext<BroadcastActivityAttributes>
  let p: RePalette
  let f: ReFormat

  var body: some View {
    HStack(spacing: 4) {
      Text(ctx.attributes.name).lineLimit(1).truncationMode(.tail)
      if ctx.state.status == "sending" {
        Text("·")
        // Timer text reports a huge ideal width; a fixed slot (fits "1:23:45") keeps the row in bounds.
        Text(ctx.attributes.startedAt, style: .timer).font(ReFont.mono(13)).monospacedDigit()
          .frame(width: 60, alignment: .leading)
      }
    }
    .font(ReFont.ui(13))
    .foregroundColor(p.muted)
  }
}

private func title(_ status: String, _ f: ReFormat) -> String {
  switch status {
  case "sent": return f.t("Broadcast enviado", "Broadcast sent")
  case "canceled": return f.t("Broadcast cancelado", "Broadcast canceled")
  case "failed": return f.t("Broadcast falhou", "Broadcast failed")
  default: return f.t("Enviando broadcast", "Sending broadcast")
  }
}

private struct Trailing: View {
  let ctx: ActivityViewContext<BroadcastActivityAttributes>
  let p: RePalette
  let f: ReFormat

  var body: some View {
    if ctx.state.status == "sending" {
      // Timer text fills its slot left-aligned unless told otherwise; trailing keeps the right edge
      // in line with the rates and the progress bar below.
      Text(ctx.attributes.startedAt, style: .timer).monospacedDigit().multilineTextAlignment(.trailing)
        .frame(width: 64, alignment: .trailing)
    } else {
      Text(ctx.state.status == "sent" ? f.t("enviado", "sent") : f.t("parado", "stopped"))
    }
  }
}

private struct Count: View {
  let state: BroadcastActivityAttributes.ContentState
  let p: RePalette
  let f: ReFormat
  let big: CGFloat
  let small: CGFloat

  var body: some View {
    if let sent = state.sent, let total = state.total {
      (Text(f.number(sent)).foregroundColor(p.text)
        + Text(" / \(f.number(total))").font(ReFont.mono(small, .medium)).foregroundColor(p.muted))
        .font(ReFont.mono(big, .medium))
    } else if let total = state.total {
      (Text(f.number(total)).foregroundColor(p.text)
        + Text(f.t(" destinatários", " recipients")).font(ReFont.ui(small)).foregroundColor(p.muted))
        .font(ReFont.mono(big, .medium))
    } else {
      Text(title(state.status, f)).font(ReFont.ui(small, .semibold)).foregroundColor(p.text)
    }
  }
}

// Determinate when the count is known. Sending without a count tints the whole track faintly lime:
// "in progress", without a fill that would read as a percentage. Drawn as shapes in their own rect: a
// GeometryReader here crashed the extension when a measuring pass proposed an unbounded width.
private struct Progress: View {
  let state: BroadcastActivityAttributes.ContentState
  let p: RePalette

  var body: some View {
    let frac = fraction(state)
    ZStack {
      Capsule().fill(frac == nil && state.status == "sending" ? p.hi.opacity(0.28) : p.fill)
      FillBar(frac: frac ?? 0).fill(p.hi)
    }
    .frame(maxWidth: .infinity)
    .frame(height: 8)
  }
}

struct FillBar: Shape {
  let frac: Double

  func path(in rect: CGRect) -> Path {
    guard frac > 0, rect.width.isFinite, rect.width > 0 else { return Path() }
    let w = max(rect.height, rect.width * CGFloat(min(frac, 1)))
    return Path(roundedRect: CGRect(x: rect.minX, y: rect.minY, width: w, height: rect.height), cornerRadius: rect.height / 2)
  }
}

private struct Ring: View {
  let frac: Double
  let p: RePalette

  var body: some View {
    ZStack {
      Circle().stroke(p.fill, lineWidth: 3)
      Circle().trim(from: 0, to: frac).stroke(p.hi, style: StrokeStyle(lineWidth: 3, lineCap: .round))
        .rotationEffect(.degrees(-90))
    }
    .padding(2)
  }
}
