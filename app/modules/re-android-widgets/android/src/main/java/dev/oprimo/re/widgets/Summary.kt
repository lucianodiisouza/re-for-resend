package dev.oprimo.re.widgets

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

// What the app last saw, written by src/features/widgets.ts after its queries refresh. Same JSON as the
// iOS App Group summary (targets/widget/_shared/ReSummary.swift). Widgets only read it: they never call
// the API or touch the OAuth tokens, so a widget refresh can never race the app's token refresh.
// Numbers arrive raw and are formatted here in the app's language (Format.kt).

data class Period(
  val sent: Int,
  val deliveryRate: Double?,
  val openRate: Double?,
  val bounceRate: Double?,
  val bars: List<Double>,
  val bounceBars: List<Double>,
)

data class DomainIssue(val id: String, val name: String, val status: String)

data class ThreadPreview(val id: String?, val from: String, val subject: String, val at: Long, val unread: Boolean)

data class InboxSummary(val id: String?, val address: String, val unread: Int, val threads: List<ThreadPreview>)

data class Team(
  val id: String,
  val name: String,
  val updatedAt: Long,
  val day: Period?,
  val bouncesLastHour: Int?,
  val pendingDomains: Int?,
  val domains: List<DomainIssue>,
  val inbox: InboxSummary?,
)

data class Summary(
  val lang: String,
  val theme: String,
  val pro: Boolean,
  val activeTeam: String?,
  val teams: List<Team>,
) {
  val team: Team? get() = teams.firstOrNull { it.id == activeTeam } ?: teams.firstOrNull()
}

object SummaryStore {
  private const val PREFS = "re.widgets"
  private const val KEY = "summary"

  private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  fun raw(context: Context): String? = prefs(context).getString(KEY, null)

  fun write(context: Context, json: String) {
    prefs(context).edit().putString(KEY, json).apply()
  }

  fun clear(context: Context) {
    prefs(context).edit().remove(KEY).apply()
  }

  fun read(context: Context): Summary? {
    val raw = raw(context) ?: return null
    return try {
      parse(JSONObject(raw))
    } catch (_: Exception) {
      null
    }
  }

  private fun parse(o: JSONObject) = Summary(
    lang = o.optString("lang", "en"),
    theme = o.optString("theme", "dark"),
    pro = o.optBoolean("pro"),
    activeTeam = o.optStringOrNull("activeTeam"),
    teams = o.optJSONArray("teams").objects().map { team(it) },
  )

  private fun team(t: JSONObject) = Team(
    id = t.optString("id"),
    name = t.optString("name"),
    updatedAt = t.optLong("updatedAt"),
    day = t.optJSONObject("day")?.let { p ->
      Period(
        sent = p.optInt("sent"),
        deliveryRate = p.optDoubleOrNull("deliveryRate"),
        openRate = p.optDoubleOrNull("openRate"),
        bounceRate = p.optDoubleOrNull("bounceRate"),
        bars = p.optJSONArray("bars").doubles(),
        bounceBars = p.optJSONArray("bounceBars").doubles(),
      )
    },
    bouncesLastHour = if (t.has("bouncesLastHour")) t.optInt("bouncesLastHour") else null,
    pendingDomains = if (t.has("pendingDomains")) t.optInt("pendingDomains") else null,
    domains = t.optJSONArray("domains").objects().map {
      DomainIssue(it.optString("id"), it.optString("name"), it.optString("status"))
    },
    inbox = t.optJSONObject("inbox")?.let { i ->
      InboxSummary(
        id = i.optStringOrNull("id"),
        address = i.optString("address"),
        unread = i.optInt("unread"),
        threads = i.optJSONArray("threads").objects().map {
          ThreadPreview(it.optStringOrNull("id"), it.optString("from"), it.optString("subject"), it.optLong("at"), it.optBoolean("unread", true))
        },
      )
    },
  )

  private fun JSONObject.optStringOrNull(key: String): String? = if (isNull(key)) null else optString(key)

  private fun JSONObject.optDoubleOrNull(key: String): Double? = if (isNull(key)) null else optDouble(key)

  private fun JSONArray?.doubles(): List<Double> =
    if (this == null) emptyList() else (0 until length()).map { optDouble(it, 0.0) }

  private fun JSONArray?.objects(): List<JSONObject> =
    if (this == null) emptyList() else (0 until length()).mapNotNull { optJSONObject(it) }
}
