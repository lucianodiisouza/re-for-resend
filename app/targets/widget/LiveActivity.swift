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
        .activityBackgroundTint(RePalette.dark.surface)
        .activitySystemActionForegroundColor(RePalette.dark.text)
        .widgetURL(URL(string: "re://broadcast/\(ctx.attributes.broadcastId)"))
    } dynamicIsland: { ctx in
      let p = RePalette.dark
      let f = ReFormat(ctx.attributes.lang.hasPrefix("pt"))
      let s = ctx.state
      return DynamicIsland {
        // One region for the whole card, so the header reads as one row like the design.
        DynamicIslandExpandedRegion(.bottom) {
          VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 10) {
              ReBadge(size: 30, edge: true)
              Text(ctx.attributes.name).font(ReFont.ui(15, .semibold)).foregroundColor(p.text).lineLimit(1)
              Spacer(minLength: 8)
              Trailing(ctx: ctx, p: p, f: f).font(ReFont.mono(13)).foregroundColor(p.muted)
            }
            Count(state: s, p: p, f: f, big: 26, small: 17)
            Progress(state: s, p: p)
            HStack(spacing: 0) {
              Text(f.t("entregues ", "delivered ")).foregroundColor(p.muted)
              Text(f.percent(s.deliveryRate)).font(ReFont.mono(13)).foregroundColor(p.text)
              Text(" · bounce ").foregroundColor(p.muted)
              Text(f.percent(s.bounceRate)).font(ReFont.mono(13)).foregroundColor(p.warn)
            }
            .font(ReFont.ui(13))
          }
          .padding(.horizontal, 6)
          .padding(.bottom, 4)
        }
      } compactLeading: {
        ReBadge(size: 22, edge: true)
      } compactTrailing: {
        if let frac = fraction(s) {
          Text(f.percent(frac, digits: 0)).font(ReFont.mono(14, .medium)).foregroundColor(p.hi)
        } else if s.status == "sending" {
          Text(ctx.attributes.startedAt, style: .timer).font(ReFont.mono(14, .medium)).foregroundColor(p.hi)
            .monospacedDigit().frame(maxWidth: 52)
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

private func fraction(_ s: BroadcastActivityAttributes.ContentState) -> Double? {
  if s.status == "sent" { return 1 }
  guard let sent = s.sent, let total = s.total, total > 0 else { return nil }
  return min(1, Double(sent) / Double(total))
}

private struct LockCard: View {
  let ctx: ActivityViewContext<BroadcastActivityAttributes>

  var body: some View {
    let p = RePalette.dark
    let f = ReFormat(ctx.attributes.lang.hasPrefix("pt"))
    let s = ctx.state
    VStack(alignment: .leading, spacing: 14) {
      HStack(spacing: 12) {
        ReBadge(size: 38, edge: true)
        VStack(alignment: .leading, spacing: 1) {
          Text(title(s.status, f)).font(ReFont.ui(15, .semibold)).foregroundColor(p.text)
          Text(ctx.attributes.name).font(ReFont.ui(13)).foregroundColor(p.muted).lineLimit(1)
        }
        Spacer(minLength: 8)
        VStack(alignment: .trailing, spacing: 0) {
          if let sent = s.sent {
            Text(f.number(sent)).font(ReFont.mono(17, .medium)).foregroundColor(p.text)
          }
          if let total = s.total {
            Text(s.sent == nil ? f.number(total) : "/ \(f.number(total))").font(ReFont.mono(s.sent == nil ? 17 : 12, s.sent == nil ? .medium : .regular))
              .foregroundColor(s.sent == nil ? p.text : p.muted)
            if s.sent == nil {
              Text(f.t("destinatários", "recipients")).font(ReFont.ui(12)).foregroundColor(p.muted)
            }
          }
        }
      }
      Progress(state: s, p: p)
      HStack(spacing: 8) {
        stat(f.t("Entregues", "Delivered"), f.percent(s.deliveryRate), p.text, p)
        stat(f.t("Aberturas", "Opens"), f.percent(s.openRate), p.text, p)
        stat("Bounce", f.percent(s.bounceRate), p.warn, p)
      }
      Rectangle().fill(p.border).frame(height: 1)
      HStack(spacing: 6) {
        Image(systemName: "clock").font(.system(size: 12, weight: .medium))
        if s.status == "sending" {
          Text(f.t("enviando há ", "sending for ")).font(ReFont.ui(13))
          Text(ctx.attributes.startedAt, style: .timer).font(ReFont.mono(13)).foregroundColor(p.text)
        } else {
          Text(title(s.status, f)).font(ReFont.ui(13))
        }
      }
      .foregroundColor(p.muted)
    }
    .padding(16)
  }

  private func stat(_ k: String, _ v: String, _ c: Color, _ p: RePalette) -> some View {
    VStack(alignment: .leading, spacing: 1) {
      Text(k).font(ReFont.ui(12)).foregroundColor(p.muted)
      Text(v).font(ReFont.mono(15)).foregroundColor(c)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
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
      Text(ctx.attributes.startedAt, style: .timer).monospacedDigit().frame(maxWidth: 60, alignment: .trailing)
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

// Determinate when the count is known; while sending without a count, a short lime segment marks
// "in progress" instead of inventing a percentage.
private struct Progress: View {
  let state: BroadcastActivityAttributes.ContentState
  let p: RePalette

  var body: some View {
    GeometryReader { geo in
      ZStack(alignment: .leading) {
        Capsule().fill(p.fill)
        if let frac = fraction(state) {
          Capsule().fill(p.hi).frame(width: max(8, geo.size.width * frac))
        } else if state.status == "sending" {
          Capsule().fill(p.hi).frame(width: geo.size.width * 0.18)
        }
      }
    }
    .frame(height: 8)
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
