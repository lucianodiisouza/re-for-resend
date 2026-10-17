import AppIntents
import UIKit

// Siri and Shortcuts (re: Pro). None of these call the Resend API: the summary comes from the App
// Group the app writes, and the actions open the app at the right screen, where the app's own
// session (and its serialized OAuth refresh) does the work.

private func summary() -> ReSummary? { ReSummary.load() }
private func fmt(_ s: ReSummary?) -> ReFormat {
  ReFormat(s?.isPT ?? (Locale.current.language.languageCode?.identifier == "pt"))
}

@MainActor
private func open(_ path: String) async {
  // Free plan: the shortcut lands on the paywall instead.
  let target = summary()?.pro == false ? "paywall" : path
  if let url = URL(string: "re://\(target)") { await UIApplication.shared.open(url) }
}

struct OpenInboxIntent: AppIntent {
  static var title: LocalizedStringResource = "Open Inbox"
  static var description = IntentDescription("Opens the re: inbox.")
  static var openAppWhenRun = true

  @MainActor
  func perform() async throws -> some IntentResult {
    await open("inbox")
    return .result()
  }
}

struct SendTestEmailIntent: AppIntent {
  static var title: LocalizedStringResource = "Send Test Email"
  static var description = IntentDescription("Opens a new email in re:, ready to send a test.")
  static var openAppWhenRun = true

  @MainActor
  func perform() async throws -> some IntentResult {
    await open("new/email")
    return .result()
  }
}

struct MetricsSummaryIntent: AppIntent {
  static var title: LocalizedStringResource = "Metrics Summary"
  static var description = IntentDescription("Says how the last 24 hours went: sent, delivered, bounce and unread.")

  func perform() async throws -> some IntentResult & ProvidesDialog & ReturnsValue<String> {
    let s = summary()
    let f = fmt(s)
    let text: String
    if s?.pro == false {
      text = f.t("Atalhos fazem parte do re: Pro. Abra o app para ver.", "Shortcuts are part of re: Pro. Open the app to see.")
    } else if let team = s?.team(nil), let day = team.day {
      var parts = [
        f.t("\(team.name): \(f.number(day.sent)) enviados nas últimas 24 h", "\(team.name): \(f.number(day.sent)) sent in the last 24 h"),
        f.t("entregues \(f.percent(day.deliveryRate))", "delivered \(f.percent(day.deliveryRate))"),
        "bounce \(f.percent(day.bounceRate))",
      ]
      if let unread = team.inbox?.unread { parts.append(f.t("\(f.number(unread)) não lidas", "\(f.number(unread)) unread")) }
      let ago = Int((Date().timeIntervalSince1970 * 1000 - team.updatedAt) / 60_000)
      let fresh = ago < 2 ? "" : f.t(" (atualizado há \(ago) min)", " (updated \(ago) min ago)")
      text = parts.joined(separator: ", ") + "." + fresh
    } else {
      text = f.t("Ainda sem dados. Abra o re: uma vez para carregar.", "No data yet. Open re: once to load it.")
    }
    return .result(value: text, dialog: IntentDialog(stringLiteral: text))
  }
}

struct ReShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: MetricsSummaryIntent(),
      phrases: [
        "How is \(.applicationName) doing",
        "\(.applicationName) metrics",
        "Resumo do \(.applicationName)",
        "Como está o \(.applicationName)",
      ],
      shortTitle: "Metrics",
      systemImageName: "chart.bar")
    AppShortcut(
      intent: OpenInboxIntent(),
      phrases: ["Open \(.applicationName) inbox", "Abrir inbox do \(.applicationName)"],
      shortTitle: "Inbox",
      systemImageName: "tray")
    AppShortcut(
      intent: SendTestEmailIntent(),
      phrases: ["Send a test email with \(.applicationName)", "Enviar teste no \(.applicationName)"],
      shortTitle: "Send Test",
      systemImageName: "paperplane")
  }
}
