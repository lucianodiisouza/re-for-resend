package dev.oprimo.re.widgets

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

// What the app last saw, written by the app after its queries refresh (src/features/widget-summary.ts).
// Widgets only read this: they never call the API or touch the OAuth tokens, so a widget refresh can
// never race the app's serialized token refresh. Labels arrive formatted in the app's language.

data class Metrics(
  val sentLabel: String,
  val deliveryLabel: String,
  val openLabel: String,
  val bounceLabel: String,
  val bounceRate: Double?,
  val bars: List<Double>,
  val bounceBars: List<Double>,
)

data class DomainIssue(val id: String, val name: String, val statusLabel: String)

data class Attention(val bounces1h: Int, val domains: List<DomainIssue>)

data class ThreadPreview(val threadId: String, val from: String, val subject: String, val atLabel: String)

data class InboxSummary(val id: String, val address: String, val unread: Int, val latest: List<ThreadPreview>)

data class Summary(
  val updatedAt: Long,
  val theme: String,
  val pro: Boolean,
  val signedIn: Boolean,
  val teamName: String?,
  val metrics: Metrics?,
  val attention: Attention?,
  val inbox: InboxSummary?,
  val strings: Map<String, String>,
) {
  // Labels come already pluralized for the counts in this summary ("4 não lidas", "1 bounce na última hora").
  fun s(key: String, fallback: String = ""): String = strings[key] ?: fallback
}

object SummaryStore {
  private const val PREFS = "re.widgets"
  private const val KEY = "summary"

  fun write(context: Context, json: String) {
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, json).apply()
  }

  fun clear(context: Context) {
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().remove(KEY).apply()
  }

  fun read(context: Context): Summary? {
    val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, null) ?: return null
    return try {
      parse(JSONObject(raw))
    } catch (_: Exception) {
      null
    }
  }

  private fun parse(o: JSONObject): Summary {
    val strings = o.optJSONObject("strings")?.let { s -> s.keys().asSequence().associateWith { s.optString(it) } }
    return Summary(
      updatedAt = o.optLong("updatedAt"),
      theme = o.optString("theme", "system"),
      pro = o.optBoolean("pro"),
      signedIn = o.optBoolean("signedIn"),
      teamName = o.optJSONObject("team")?.optString("name"),
      metrics = o.optJSONObject("metrics")?.let { m ->
        Metrics(
          sentLabel = m.optString("sentLabel"),
          deliveryLabel = m.optString("deliveryLabel"),
          openLabel = m.optString("openLabel"),
          bounceLabel = m.optString("bounceLabel"),
          bounceRate = if (m.isNull("bounceRate")) null else m.optDouble("bounceRate"),
          bars = m.optJSONArray("bars").doubles(),
          bounceBars = m.optJSONArray("bounceBars").doubles(),
        )
      },
      attention = o.optJSONObject("attention")?.let { a ->
        Attention(
          bounces1h = a.optInt("bounces1h"),
          domains = a.optJSONArray("domains").objects().map {
            DomainIssue(it.optString("id"), it.optString("name"), it.optString("statusLabel"))
          },
        )
      },
      inbox = o.optJSONObject("inbox")?.let { i ->
        InboxSummary(
          id = i.optString("id"),
          address = i.optString("address"),
          unread = i.optInt("unread"),
          latest = i.optJSONArray("latest").objects().map {
            ThreadPreview(it.optString("threadId"), it.optString("from"), it.optString("subject"), it.optString("atLabel"))
          },
        )
      },
      strings = strings ?: emptyMap(),
    )
  }

  private fun JSONArray?.doubles(): List<Double> =
    if (this == null) emptyList() else (0 until length()).map { optDouble(it, 0.0) }

  private fun JSONArray?.objects(): List<JSONObject> =
    if (this == null) emptyList() else (0 until length()).mapNotNull { optJSONObject(it) }
}
