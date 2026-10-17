import ActivityKit
import Foundation

// Live Activity for a broadcast in flight. Started and updated by the app (native/ReLiveActivity.swift),
// drawn by the widget extension. The Resend API reports status, not per-recipient progress, so `sent`
// stays nil until a source for it exists (relay push updates); the views then show elapsed time instead.
struct BroadcastActivityAttributes: ActivityAttributes {
  struct ContentState: Codable, Hashable {
    var status: String // "sending" | "sent" | "canceled" | "failed"
    var sent: Int?
    var total: Int?
    var deliveryRate: Double?
    var openRate: Double?
    var bounceRate: Double?
  }

  var broadcastId: String
  var name: String
  var startedAt: Date
  var lang: String
}
