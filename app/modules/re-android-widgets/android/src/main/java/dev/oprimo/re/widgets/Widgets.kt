package dev.oprimo.re.widgets

import android.content.Context
import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.LocalContext
import androidx.glance.LocalSize
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.cornerRadius
import androidx.glance.appwidget.provideContent
import androidx.glance.appwidget.updateAll
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxHeight
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.width
import androidx.glance.text.FontWeight
import androidx.glance.unit.ColorProvider

// Below this width a widget drops its second column.
private const val WIDE = 240f
private const val TILE_W = 128f

object ReWidgets {
  suspend fun updateAll(context: Context) {
    OverviewWidget().updateAll(context)
    AttentionWidget().updateAll(context)
    InboxWidget().updateAll(context)
  }
}

// 24 hourly buckets read better as 12 bars at widget size (as in the design).
private fun pairs(v: List<Double>) = v.chunked(2).map { it.sum() }

// Approximate heights in dp, to decide what fits: a line of text, and a Geist Mono number bitmap.
private fun line(sp: Float, scale: Float) = sp * 1.35f * scale
private fun mono(sp: Float, scale: Float) = sp * scale + 4

// ---- Visão geral (4×2): sent in 24h with the chart, inbox and bounce tiles --------------------------

class OverviewWidget : GlanceAppWidget(errorUiLayout = R.layout.re_widget_loading) {
  override val sizeMode = SizeMode.Exact

  override suspend fun provideGlance(context: Context, id: GlanceId) {
    val s = SummaryStore.read(context)
    provideContent { Overview(s) }
  }
}

class OverviewWidgetReceiver : GlanceAppWidgetReceiver() {
  override val glanceAppWidget: GlanceAppWidget = OverviewWidget()
}

@Composable
private fun Overview(s: Summary?) {
  val t = tokensFor(s)
  val team = Gate(t, s) ?: return
  val f = Format(LocalContext.current, s!!.lang)
  val size = LocalSize.current
  val scale = fontScale()
  val wide = size.width.value >= WIDE
  val innerW = size.width.value - 2 * INSET
  val innerH = size.height.value - 2 * INSET
  val p = team.day
  // The chart takes what the text leaves, and goes away rather than squeezing it.
  val chartH = (innerH - 24 - line(12f, scale) - mono(28f, scale) - GAP - GAP).coerceAtMost(40f)
  WidgetCard(t, Links.HOME) {
    Row(modifier = GlanceModifier.fillMaxSize()) {
      Column(modifier = GlanceModifier.defaultWeight().fillMaxHeight()) {
        Header(t, f, team)
        Spacer(GlanceModifier.defaultWeight())
        Label(f.s(R.string.re_widget_sent24h), t.muted)
        Spacer(GlanceModifier.height(4.dp))
        Mono(p?.let { f.number(it.sent) } ?: "—", 28f, t.text, if (wide) innerW - TILE_W - GAP else innerW)
        if (chartH >= 20f) {
          Spacer(GlanceModifier.height(GAP.dp))
          val chartW = if (wide) innerW - TILE_W - GAP else innerW
          Bars(pairs(p?.bars.orEmpty()), chartW, chartH, t.fill, t.hi, f.s(R.string.re_widget_chart))
        }
      }
      if (wide) {
        Spacer(GlanceModifier.width(GAP.dp))
        Column(modifier = GlanceModifier.width(TILE_W.dp).fillMaxHeight()) {
          val inbox = team.inbox
          if (inbox != null) {
            Tile(t.bg, Links.INBOX, GlanceModifier.defaultWeight()) {
              Label(f.s(R.string.re_widget_inbox), t.muted, 11.sp)
              Spacer(GlanceModifier.height(4.dp))
              Label(f.n(R.plurals.re_widget_unread, inbox.unread), t.text, 14.sp, FontWeight.Medium)
            }
          } else {
            Tile(t.bg, Links.HOME, GlanceModifier.defaultWeight()) {
              Label(f.s(R.string.re_widget_delivered), t.muted, 11.sp)
              Spacer(GlanceModifier.height(4.dp))
              Mono(f.percent(p?.deliveryRate), 18f, t.text, TILE_W - 2 * GAP)
            }
          }
          Spacer(GlanceModifier.height(8.dp))
          Tile(t.warnBg, Links.PROBLEMS, GlanceModifier.defaultWeight()) {
            Label(f.s(R.string.re_widget_bounce24h), t.warn, 11.sp)
            Spacer(GlanceModifier.height(4.dp))
            Mono(f.percent(p?.bounceRate), 18f, t.warn, TILE_W - 2 * GAP)
          }
        }
      }
    }
  }
}

@Composable
private fun Tile(bg: ColorProvider, url: String, modifier: GlanceModifier, content: @Composable () -> Unit) {
  val ctx = LocalContext.current
  Column(
    modifier = modifier.fillMaxWidth().background(bg).cornerRadius(16.dp).padding(horizontal = GAP.dp)
      .clickable(open(ctx, url)),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    content()
  }
}

// ---- Precisa de atenção (2×2, grows to 4×2): bounce 24h, last hour and domains to fix -----------------

class AttentionWidget : GlanceAppWidget(errorUiLayout = R.layout.re_widget_loading) {
  override val sizeMode = SizeMode.Exact

  override suspend fun provideGlance(context: Context, id: GlanceId) {
    val s = SummaryStore.read(context)
    provideContent { AttentionContent(s) }
  }
}

class AttentionWidgetReceiver : GlanceAppWidgetReceiver() {
  override val glanceAppWidget: GlanceAppWidget = AttentionWidget()
}

@Composable
private fun AttentionContent(s: Summary?) {
  val t = tokensFor(s)
  val team = Gate(t, s) ?: return
  val f = Format(LocalContext.current, s!!.lang)
  val size = LocalSize.current
  val scale = fontScale()
  val wide = size.width.value >= WIDE
  val innerW = size.width.value - 2 * INSET
  val innerH = size.height.value - 2 * INSET
  val bounces = team.bouncesLastHour ?: 0
  val domains = team.domains
  val pending = domains.size.takeIf { it > 0 } ?: team.pendingDomains ?: 0
  val url = when {
    bounces > 0 -> Links.PROBLEMS
    domains.size == 1 -> Links.domain(domains[0].id)
    else -> Links.HOME
  }
  val sparkH = (innerH - line(13f, scale) - mono(36f, scale) - line(12f, scale) - 3 * GAP).coerceAtMost(24f)
  WidgetCard(t, url) {
    Row(modifier = GlanceModifier.fillMaxSize()) {
      Column(modifier = GlanceModifier.defaultWeight().fillMaxHeight()) {
        Row(modifier = GlanceModifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
          Label(f.s(R.string.re_widget_bounce24h), t.muted, 13.sp, modifier = GlanceModifier.defaultWeight())
          // The badge always sits in the widget's top-right corner.
          if (!wide) Badge(18f)
        }
        Spacer(GlanceModifier.defaultWeight())
        Mono(f.percent(team.day?.bounceRate), 36f, t.text, if (wide) (innerW - 2 * GAP) / 2 else innerW)
        if (sparkH >= 14f) {
          Spacer(GlanceModifier.height(GAP.dp))
          val sparkW = if (wide) (innerW - 2 * GAP) / 2 else innerW
          Sparkline(team.day?.bounceBars.orEmpty(), sparkW, sparkH, t.hi)
        }
        Spacer(GlanceModifier.defaultWeight())
        when {
          bounces > 0 -> Status(t.warn, f.n(R.plurals.re_widget_last_hour, bounces))
          pending > 0 && !wide -> Status(t.warn, f.n(R.plurals.re_widget_domains_pending, pending))
          else -> Status(t.ok, f.s(R.string.re_widget_all_clear), t.muted)
        }
      }
      if (wide) {
        Spacer(GlanceModifier.width((2 * GAP).dp))
        Column(modifier = GlanceModifier.defaultWeight().fillMaxHeight()) {
          Row(modifier = GlanceModifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Label(f.s(R.string.re_widget_domains), t.muted, 13.sp, modifier = GlanceModifier.defaultWeight())
            Badge(18f)
          }
          Spacer(GlanceModifier.height(GAP.dp))
          if (pending == 0) Status(t.ok, f.s(R.string.re_widget_domains_ok), t.text)
          else if (domains.isEmpty()) Status(t.warn, f.n(R.plurals.re_widget_domains_pending, pending))
          // As many rows as fit; Column children also cap at 10.
          val rows = ((innerH - line(13f, scale) - GAP) / (line(13f, scale) + line(12f, scale) + 8)).toInt().coerceIn(1, 3)
          domains.take(rows).forEachIndexed { i, d ->
            if (i > 0) Spacer(GlanceModifier.height(8.dp))
            DomainRow(t, f, d)
          }
        }
      }
    }
  }
}

@Composable
private fun DomainRow(t: Tokens, f: Format, d: DomainIssue) {
  val ctx = LocalContext.current
  Column(modifier = GlanceModifier.fillMaxWidth().clickable(open(ctx, Links.domain(d.id)))) {
    Label(d.name, t.text, 13.sp, FontWeight.Medium)
    Status(t.warn, f.domainStatus(d.status))
  }
}

// ---- Inbox (4×2): address, unread count and the latest unread threads --------------------------------

class InboxWidget : GlanceAppWidget(errorUiLayout = R.layout.re_widget_loading) {
  override val sizeMode = SizeMode.Exact

  override suspend fun provideGlance(context: Context, id: GlanceId) {
    val s = SummaryStore.read(context)
    provideContent { InboxContent(s) }
  }
}

class InboxWidgetReceiver : GlanceAppWidgetReceiver() {
  override val glanceAppWidget: GlanceAppWidget = InboxWidget()
}

private const val ROW_GAP_MIN = 8f

@Composable
private fun InboxContent(s: Summary?) {
  val t = tokensFor(s)
  val team = Gate(t, s) ?: return
  val f = Format(LocalContext.current, s!!.lang)
  val size = LocalSize.current
  val scale = fontScale()
  val inbox = team.inbox
  WidgetCard(t, Links.INBOX) {
    Column(modifier = GlanceModifier.fillMaxSize()) {
      Row(modifier = GlanceModifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Badge(20f)
        Spacer(GlanceModifier.width(8.dp))
        when {
          inbox == null -> Label(f.s(R.string.re_widget_inbox), t.text, 13.sp, FontWeight.Medium)
          size.width.value >= WIDE -> {
            Label(inbox.address, t.text, 13.sp, FontWeight.Medium, GlanceModifier.defaultWeight())
            Spacer(GlanceModifier.width(8.dp))
            Label(f.n(R.plurals.re_widget_unread, inbox.unread), t.muted, 13.sp)
          }
          else -> Label(f.n(R.plurals.re_widget_unread, inbox.unread), t.text, 13.sp, FontWeight.Medium)
        }
      }
      if (inbox == null || inbox.threads.isEmpty()) {
        Spacer(GlanceModifier.defaultWeight())
        Body(f.s(if (inbox == null) R.string.re_widget_inbox_missing else R.string.re_widget_inbox_empty), t.muted, 13f, maxLines = 2)
        Spacer(GlanceModifier.defaultWeight())
        return@Column
      }
      // Each thread: divider with the same space above and below, then its two lines. As many as fit at
      // the smallest gap; the leftover height is shared equally by every gap, so nothing pools at the bottom.
      val avail = size.height.value - 2 * INSET - 20
      val content = 1 + line(13f, scale) + line(12f, scale)
      // With fewer threads than room, they keep the standard gap and sit at the top instead.
      val fits = (avail / (content + 2 * ROW_GAP_MIN)).toInt().coerceIn(1, 4)
      val full = inbox.threads.size >= fits
      inbox.threads.take(fits).forEach { th ->
        val gap = if (full) GlanceModifier.defaultWeight() else GlanceModifier.height(GAP.dp)
        Column(modifier = if (full) GlanceModifier.fillMaxWidth().defaultWeight() else GlanceModifier.fillMaxWidth()) {
          Spacer(gap)
          Divider(t)
          Spacer(gap)
          ThreadRow(t, f, inbox.id, th)
        }
      }
    }
  }
}

@Composable
private fun ThreadRow(t: Tokens, f: Format, inboxId: String?, th: ThreadPreview) {
  val ctx = LocalContext.current
  val url = if (th.id != null && inboxId != null) Links.thread(th.id, inboxId) else Links.INBOX
  Row(modifier = GlanceModifier.fillMaxWidth().clickable(open(ctx, url))) {
    // Centered on the first line (13sp), at any font size.
    // Read threads keep the dot's room so every name lines up.
    Box(modifier = GlanceModifier.padding(top = ((13 * 1.45f * fontScale() - 7) / 2).dp)) {
      if (th.unread) Dot(t.hi, 7f) else Spacer(GlanceModifier.width(7.dp))
    }
    Spacer(GlanceModifier.width(10.dp))
    Column(modifier = GlanceModifier.defaultWeight()) {
      Row(modifier = GlanceModifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Label(th.from, t.text, 13.sp, if (th.unread) FontWeight.Medium else FontWeight.Normal, GlanceModifier.defaultWeight())
        Spacer(GlanceModifier.width(8.dp))
        Label(f.time(th.at), t.muted)
      }
      Label(th.subject, t.muted)
    }
  }
}
