import ActivityKit
internal import ExpoModulesCore

// Broadcast Live Activity (src/features/live-activity.ts). The attributes type lives in
// targets/widget/_shared so the app and the widget extension compile the same definition.

struct BroadcastStateRecord: Record {
  @Field var status: String = "sending"
  @Field var sent: Int? = nil
  @Field var total: Int? = nil
  @Field var deliveryRate: Double? = nil
  @Field var openRate: Double? = nil
  @Field var bounceRate: Double? = nil

  var state: BroadcastActivityAttributes.ContentState {
    .init(
      status: status, sent: sent, total: total, deliveryRate: deliveryRate, openRate: openRate,
      bounceRate: bounceRate)
  }
}

class ReLiveActivity: Module {
  public func definition() -> ModuleDefinition {
    Function("isSupported") { () -> Bool in
      ActivityAuthorizationInfo().areActivitiesEnabled
    }

    // Broadcast ids with a running activity, so the app can keep them current after a relaunch.
    Function("running") { () -> [String] in
      Activity<BroadcastActivityAttributes>.activities
        .filter { $0.activityState == .active || $0.activityState == .stale }
        .map { $0.attributes.broadcastId }
    }

    // Starts one activity per broadcast; a second call for the same broadcast updates it instead.
    AsyncFunction("start") { (broadcastId: String, name: String, lang: String, startedAt: Double, state: BroadcastStateRecord) -> Bool in
      if let current = Self.find(broadcastId) {
        await current.update(Self.content(state.state))
        return true
      }
      guard ActivityAuthorizationInfo().areActivitiesEnabled else { return false }
      let attributes = BroadcastActivityAttributes(
        broadcastId: broadcastId, name: name, startedAt: Date(timeIntervalSince1970: startedAt / 1000), lang: lang)
      _ = try Activity.request(attributes: attributes, content: Self.content(state.state), pushType: nil)
      return true
    }

    AsyncFunction("update") { (broadcastId: String, state: BroadcastStateRecord) in
      await Self.find(broadcastId)?.update(Self.content(state.state))
    }

    // A finished broadcast stays on the lock screen for a while with its final state, then goes.
    AsyncFunction("end") { (broadcastId: String, state: BroadcastStateRecord) in
      guard let activity = Self.find(broadcastId) else { return }
      await activity.end(
        ActivityContent(state: state.state, staleDate: nil),
        dismissalPolicy: .after(.now.addingTimeInterval(15 * 60)))
    }
  }

  private static func find(_ broadcastId: String) -> Activity<BroadcastActivityAttributes>? {
    Activity<BroadcastActivityAttributes>.activities.first { $0.attributes.broadcastId == broadcastId }
  }

  // Without push updates the app is the only writer; past this the system greys the activity out.
  private static func content(_ state: BroadcastActivityAttributes.ContentState) -> ActivityContent<BroadcastActivityAttributes.ContentState> {
    ActivityContent(state: state, staleDate: .now.addingTimeInterval(30 * 60))
  }
}
