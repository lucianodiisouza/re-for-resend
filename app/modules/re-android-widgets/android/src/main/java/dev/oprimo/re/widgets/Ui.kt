package dev.oprimo.re.widgets

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.runtime.Composable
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

// Spacing: one inset on every side of every widget, and one step between blocks.
const val INSET = 16
const val GAP = 12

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

// Text follows the system font size up to 1.3×; past that a 4×2 cell clips words, so widget text stops
// growing there (the app itself keeps the full size). Layouts use fontScale() to drop decoration first.
private const val MAX_SCALE = 1.3f

@Composable
private fun systemScale(): Float = LocalContext.current.resources.configuration.fontScale

@Composable
fun fontScale(): Float = minOf(systemScale(), MAX_SCALE)

// The sp value to ask for so that, after the system scales it, it is at most MAX_SCALE × the design size.
@Composable
fun capped(size: Float): Float = size * fontScale() / systemScale()

@Composable
fun Body(text: String, color: ColorProvider, size: Float, weight: FontWeight = FontWeight.Normal, maxLines: Int = 1, modifier: GlanceModifier = GlanceModifier) {
  Text(text = text, maxLines = maxLines, modifier = modifier, style = TextStyle(color = color, fontSize = capped(size).sp, fontWeight = weight))
}

@Composable
fun WidgetCard(t: Tokens, url: String, content: @Composable () -> Unit) {
  val ctx = LocalContext.current
  Box(
    modifier = GlanceModifier
      .fillMaxSize()
      .appWidgetBackground()
      .background(t.surface)
      .cornerRadius(android.R.dimen.system_app_widget_background_radius)
      .padding(INSET.dp)
      .clickable(open(ctx, url)),
  ) {
    content()
  }
}

@Composable
fun Label(text: String, color: ColorProvider, size: TextUnit = 12.sp, weight: FontWeight = FontWeight.Normal, modifier: GlanceModifier = GlanceModifier) {
  Body(text, color, size.value, weight, 1, modifier)
}

@Composable
fun Mono(text: String, sizeSp: Float, color: ColorProvider, maxWidthDp: Float = Float.MAX_VALUE, description: String = text) {
  val ctx = LocalContext.current
  val size = capped(sizeSp)
  val first = Glyphs.number(ctx, text, size)
  // A long number in a narrow widget steps down in size instead of getting cut.
  val g = if (first.widthDp <= maxWidthDp) first else Glyphs.number(ctx, text, size * maxWidthDp / first.widthDp)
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

// A colored dot and a line of text, as in the status rows of the app.
@Composable
fun Status(color: ColorProvider, text: String, textColor: ColorProvider = color) {
  Row(verticalAlignment = Alignment.CenterVertically) {
    Dot(color)
    Spacer(GlanceModifier.width(6.dp))
    Label(text, textColor)
  }
}

private const val STALE_MS = 30 * 60_000L

// Header: app badge and the team, with the time of the data once it is getting old.
@Composable
fun Header(t: Tokens, f: Format, team: Team) {
  Row(modifier = GlanceModifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
    Badge(24f)
    Spacer(GlanceModifier.width(8.dp))
    Label(team.name, t.text, 13.sp, FontWeight.Medium, GlanceModifier.defaultWeight())
    if (System.currentTimeMillis() - team.updatedAt > STALE_MS) {
      Spacer(GlanceModifier.width(8.dp))
      Label(f.time(team.updatedAt), t.muted, 11.sp)
    }
  }
}

// What every widget shows before it has data: nothing written yet (or signed out) and no Pro.
// Returns the active team when the widget can draw its content.
@Composable
fun Gate(t: Tokens, s: Summary?): Team? {
  val ctx = LocalContext.current
  val team = s?.team
  if (s != null && s.pro && team != null) return team
  val f = Format(ctx, s?.lang ?: ctx.resources.configuration.locales[0].language)
  val locked = s != null && !s.pro
  WidgetCard(t, if (locked) Links.PAYWALL else Links.HOME) {
    Column(modifier = GlanceModifier.fillMaxSize()) {
      Badge(24f)
      Spacer(GlanceModifier.defaultWeight())
      Body(f.s(if (locked) R.string.re_widget_locked else R.string.re_widget_open_app), t.text, 14f, FontWeight.Medium, 3)
      if (locked) {
        Spacer(GlanceModifier.height(4.dp))
        Label(f.s(R.string.re_widget_locked_cta), t.muted)
      }
    }
  }
  return null
}

fun tokensFor(s: Summary?) = Tokens(s?.theme ?: "dark")
