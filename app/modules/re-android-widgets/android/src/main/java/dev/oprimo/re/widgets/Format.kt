package dev.oprimo.re.widgets

import android.content.Context
import android.content.res.Configuration
import java.text.DecimalFormat
import java.text.DecimalFormatSymbols
import java.text.NumberFormat
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

// Texts and numbers in the app's language (not the phone's): the user can pick PT or EN inside re:.
// Same rules as the app and the iOS widgets: 12.480 · 98,6% in PT, 12,480 · 98.6% in EN, 24h clock.
class Format(context: Context, lang: String) {
  private val pt = lang.startsWith("pt")
  private val locale: Locale = if (pt) Locale.forLanguageTag("pt-BR") else Locale.US
  private val res = context.createConfigurationContext(
    Configuration(context.resources.configuration).also { it.setLocale(locale) },
  ).resources

  fun s(id: Int): String = res.getString(id)

  fun n(id: Int, count: Int): String = res.getQuantityString(id, count, count)

  fun number(v: Int): String = NumberFormat.getIntegerInstance(locale).format(v)

  // Rates are fractions (0.986). null means "not measured" and shows a dash, never 0%.
  fun percent(r: Double?): String {
    if (r == null) return "—"
    return DecimalFormat("0.0", DecimalFormatSymbols.getInstance(locale)).format(r * 100) + "%"
  }

  fun time(ms: Long): String {
    val now = Calendar.getInstance()
    val then = Calendar.getInstance().apply { timeInMillis = ms }
    val today = now.get(Calendar.YEAR) == then.get(Calendar.YEAR) && now.get(Calendar.DAY_OF_YEAR) == then.get(Calendar.DAY_OF_YEAR)
    val pattern = if (today) "HH:mm" else if (pt) "d MMM" else "MMM d"
    return SimpleDateFormat(pattern, locale).format(Date(ms))
  }

  fun domainStatus(status: String): String = s(
    when (status) {
      "not_started" -> R.string.re_widget_status_not_started
      "pending" -> R.string.re_widget_status_pending
      "failed" -> R.string.re_widget_status_failed
      "temporary_failure" -> R.string.re_widget_status_temporary_failure
      else -> R.string.re_widget_status_partial
    },
  )
}
