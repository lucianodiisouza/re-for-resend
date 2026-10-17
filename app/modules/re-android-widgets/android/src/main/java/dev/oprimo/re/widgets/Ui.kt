package dev.oprimo.re.widgets

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.ColorFilter
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.LocalContext
import androidx.glance.action.Action
import androidx.glance.action.clickable
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.appWidgetBackground
import androidx.glance.appwidget.cornerRadius
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.ContentScale
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.size
import androidx.glance.layout.width
import androidx.glance.semantics.contentDescription
import androidx.glance.semantics.semantics
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider

// Deep links into the app (expo-router paths on the re:// scheme).
object Links {
  const val HOME = "re://"
  const val INBOX = "re://inbox"
  const val PAYWALL = "re://paywall"
  const val PROBLEMS = "re://emails?filter=problems"
  fun domain(id: String) = "re://domain/${Uri.encode(id)}"
  fun thread(id: String, inbox: String) = "re://thread/${Uri.encode(id)}?inbox=${Uri.encode(inbox)}"
}

fun open(ctx: Context, url: String): Action =
  actionStartActivity(
    Intent(Intent.ACTION_VIEW, Uri.parse(url)).setPackage(ctx.packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
  )

private const val STALE_MS = 30 * 60_000L

@Composable
fun WidgetCard(t: Tokens, url: String, horizontal: Dp = 16.dp, vertical: Dp = 16.dp, content: @Composable () -> Unit) {
  val ctx = LocalContext.current
  Box(
    modifier = GlanceModifier
      .fillMaxSize()
      .appWidgetBackground()
      .background(t.surface)
      .cornerRadius(android.R.dimen.system_app_widget_background_radius)
      .padding(horizontal = horizontal, vertical = vertical)
      .clickable(open(ctx, url)),
  ) {
    content()
  }
}

@Composable
fun Label(text: String, color: ColorProvider, size: TextUnit = 12.sp, weight: FontWeight = FontWeight.Normal, modifier: GlanceModifier = GlanceModifier) {
  Text(text = text, maxLines = 1, modifier = modifier, style = TextStyle(color = color, fontSize = size, fontWeight = weight))
}

@Composable
fun Mono(text: String, sizeSp: Float, color: ColorProvider, description: String = text) {
  val g = Glyphs.number(LocalContext.current, text, sizeSp)
  Image(
    provider = ImageProvider(g.bitmap),
    contentDescription = description,
    modifier = GlanceModifier.size(g.widthDp.dp, g.heightDp.dp),
    contentScale = ContentScale.Fit,
    colorFilter = ColorFilter.tint(color),
  )
}

@Composable
fun Badge(sizeDp: Float) {
  val g = Glyphs.badge(LocalContext.current, sizeDp)
  Image(provider = ImageProvider(g.bitmap), contentDescription = null, modifier = GlanceModifier.size(sizeDp.dp, sizeDp.dp))
}

@Composable
fun Dot(color: ColorProvider, sizeDp: Float = 6f) {
  Box(modifier = GlanceModifier.size(sizeDp.dp, sizeDp.dp).background(color).cornerRadius((sizeDp / 2).dp)) {}
}

@Composable
fun Divider(t: Tokens) {
  Box(modifier = GlanceModifier.fillMaxWidth().height(1.dp).background(t.divider)) {}
}

@Composable
fun Bars(values: List<Double>, widthDp: Float, heightDp: Float, rest: ColorProvider, last: ColorProvider, description: String) {
  val (a, b) = Glyphs.bars(LocalContext.current, values, widthDp, heightDp, gapDp = 4f, radiusDp = 2f)
  Box(modifier = GlanceModifier.size(widthDp.dp, heightDp.dp).semantics { contentDescription = description }) {
    Image(ImageProvider(a.bitmap), null, GlanceModifier.size(widthDp.dp, heightDp.dp), ContentScale.FillBounds, ColorFilter.tint(rest))
    Image(ImageProvider(b.bitmap), null, GlanceModifier.size(widthDp.dp, heightDp.dp), ContentScale.FillBounds, ColorFilter.tint(last))
  }
}

@Composable
fun Sparkline(values: List<Double>, widthDp: Float, heightDp: Float, color: ColorProvider) {
  val g = Glyphs.sparkline(LocalContext.current, values, widthDp, heightDp)
  Image(ImageProvider(g.bitmap), null, GlanceModifier.size(widthDp.dp, heightDp.dp), ContentScale.FillBounds, ColorFilter.tint(color))
}

// Header: app badge and the team, with the time of the data when it is getting old.
@Composable
fun Header(t: Tokens, s: Summary, badge: Float = 24f) {
  Row(modifier = GlanceModifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
    Badge(badge)
    Spacer(GlanceModifier.width(8.dp))
    Label(s.teamName ?: "re:", t.text, 13.sp, FontWeight.Medium, GlanceModifier.defaultWeight())
    if (System.currentTimeMillis() - s.updatedAt > STALE_MS) Label(stamp(s), t.muted, 11.sp)
  }
}

private fun stamp(s: Summary): String {
  val fmt = if (System.currentTimeMillis() - s.updatedAt > 86_400_000L) "dd/MM" else "HH:mm"
  return java.text.SimpleDateFormat(fmt, java.util.Locale.ROOT).format(java.util.Date(s.updatedAt))
}

// Shared states: before the app wrote anything, signed out, and trial over without Pro.
// Returns true when it drew a state and the widget should not draw its content.
@Composable
fun Gate(t: Tokens, s: Summary?): Boolean {
  val ctx = LocalContext.current
  val (text, cta, url) = when {
    s == null -> Triple(ctx.getString(R.string.re_widget_open_app), null, Links.HOME)
    !s.signedIn -> Triple(s.s("signIn", ctx.getString(R.string.re_widget_signed_out)), null, Links.HOME)
    !s.pro -> Triple(
      s.s("locked", ctx.getString(R.string.re_widget_locked)),
      s.s("lockedCta", ctx.getString(R.string.re_widget_locked_cta)),
      Links.PAYWALL,
    )
    else -> return false
  }
  WidgetCard(t, url) {
    Column(modifier = GlanceModifier.fillMaxSize()) {
      Badge(24f)
      Spacer(GlanceModifier.defaultWeight())
      Text(text = text, maxLines = 3, style = TextStyle(color = t.text, fontSize = 14.sp, fontWeight = FontWeight.Medium))
      if (cta != null) {
        Spacer(GlanceModifier.height(4.dp))
        Label(cta, t.muted)
      }
    }
  }
  return true
}

fun tokensFor(s: Summary?) = Tokens(s?.theme ?: "system")
