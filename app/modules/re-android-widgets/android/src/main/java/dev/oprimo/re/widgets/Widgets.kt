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
import androidx.glance.text.Text
import androidx.glance.text.TextStyle

private val WIDE = 240.dp

object ReWidgets {
  suspend fun updateAll(context: Context) {
    OverviewWidget().updateAll(context)
    AttentionWidget().updateAll(context)
    InboxWidget().updateAll(context)
  }
}

// 24 hourly buckets read better as 12 bars at widget size (as in the design).
private fun pairs(v: List<Double>) = v.chunked(2).map { it.sum() }

// ---- Visão geral (4×2): sent in 24h with the chart, inbox and bounce tiles --------------------------

class OverviewWidget : GlanceAppWidget() {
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
  if (Gate(t, s)) return
  s!!
  val size = LocalSize.current
  val wide = size.width >= WIDE
  val m = s.metrics
  WidgetCard(t, Links.HOME, horizontal = 18.dp) {
    Row(modifier = GlanceModifier.fillMaxSize()) {
      Column(modifier = GlanceModifier.defaultWeight().fillMaxHeight()) {
        Header(t, s)
        Spacer(GlanceModifier.defaultWeight())
        Label(s.s("sent24h"), t.muted)
        Mono(m?.sentLabel ?: "—", 28f, t.text)
        Spacer(GlanceModifier.height(8.dp))
        val chartW = (if (wide) size.width.value - 36 - 128 - 14 else size.width.value - 36).coerceAtLeast(40f)
        Bars(pairs(m?.bars.orEmpty()), chartW, 40f, t.fill, t.hi, s.s("chart"))
      }
      if (wide) {
        Spacer(GlanceModifier.width(14.dp))
        Column(modifier = GlanceModifier.width(128.dp).fillMaxHeight()) {
          val inbox = s.inbox
          if (inbox != null) {
            Tile(t, t.bg, Links.INBOX, GlanceModifier.defaultWeight()) {
              Label(s.s("inbox"), t.muted, 11.sp)
              Label(s.s("unread"), t.text, 14.sp, FontWeight.Medium)
            }
          } else {
            Tile(t, t.bg, Links.HOME, GlanceModifier.defaultWeight()) {
              Label(s.s("delivered"), t.muted, 11.sp)
              Mono(m?.deliveryLabel ?: "—", 18f, t.text)
            }
          }
          Spacer(GlanceModifier.height(8.dp))
          Tile(t, t.warnBg, Links.PROBLEMS, GlanceModifier.defaultWeight()) {
            Label(s.s("bounce24h"), t.warn, 11.sp)
            Mono(m?.bounceLabel ?: "—", 18f, t.warn)
          }
        }
      }
    }
  }
}

@Composable
private fun Tile(t: Tokens, bg: androidx.glance.unit.ColorProvider, url: String, modifier: GlanceModifier, content: @Composable () -> Unit) {
  val ctx = LocalContext.current
  Column(
    modifier = modifier.fillMaxWidth().background(bg).cornerRadius(18.dp).padding(horizontal = 12.dp, vertical = 8.dp)
      .clickable(open(ctx, url)),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    content()
  }
}

// ---- Precisa de atenção (2×2, grows to 4×2): bounce 24h, last hour and domains to fix -----------------

class AttentionWidget : GlanceAppWidget() {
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
  if (Gate(t, s)) return
  s!!
  val size = LocalSize.current
  val wide = size.width >= WIDE
  val a = s.attention
  val bounces = a?.bounces1h ?: 0
  val domains = a?.domains.orEmpty()
  val url = when {
    bounces > 0 -> Links.PROBLEMS
    domains.size == 1 -> Links.domain(domains[0].id)
    else -> Links.HOME
  }
  WidgetCard(t, url) {
    Row(modifier = GlanceModifier.fillMaxSize()) {
      Column(modifier = GlanceModifier.defaultWeight().fillMaxHeight()) {
        Row(modifier = GlanceModifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
          Label(s.s("bounce24h"), t.muted, 13.sp, modifier = GlanceModifier.defaultWeight())
          Badge(18f)
        }
        Spacer(GlanceModifier.defaultWeight())
        Mono(s.metrics?.bounceLabel ?: "—", 36f, t.text)
        Spacer(GlanceModifier.defaultWeight())
        val sparkW = (if (wide) (size.width.value - 32) / 2 - 8 else size.width.value - 32).coerceAtLeast(40f)
        Sparkline(s.metrics?.bounceBars.orEmpty(), sparkW, 24f, t.hi)
        Spacer(GlanceModifier.defaultWeight())
        Row(verticalAlignment = Alignment.CenterVertically) {
          when {
            bounces > 0 -> {
              Dot(t.warn)
              Spacer(GlanceModifier.width(6.dp))
              Label(s.s("lastHour"), t.warn)
            }
            domains.isNotEmpty() && !wide -> {
              Dot(t.warn)
              Spacer(GlanceModifier.width(6.dp))
              Label(s.s("domainsPending"), t.warn)
            }
            else -> {
              Dot(t.ok)
              Spacer(GlanceModifier.width(6.dp))
              Label(s.s("allClear"), t.muted)
            }
          }
        }
      }
      if (wide) {
        Spacer(GlanceModifier.width(16.dp))
        Column(modifier = GlanceModifier.defaultWeight().fillMaxHeight()) {
          Label(s.s("domains"), t.muted, 13.sp)
          Spacer(GlanceModifier.height(6.dp))
          if (domains.isEmpty()) {
            Label(s.s("domainsOk"), t.text, 13.sp)
          }
          // Column children cap at 10; three rows fit the 4×2 cell anyway.
          domains.take(3).forEach { d ->
            DomainRow(t, d)
          }
        }
      }
    }
  }
}

@Composable
private fun DomainRow(t: Tokens, d: DomainIssue) {
  val ctx = LocalContext.current
  Column(modifier = GlanceModifier.fillMaxWidth().padding(vertical = 4.dp).clickable(open(ctx, Links.domain(d.id)))) {
    Label(d.name, t.text, 13.sp, FontWeight.Medium)
    Row(verticalAlignment = Alignment.CenterVertically) {
      Dot(t.warn)
      Spacer(GlanceModifier.width(6.dp))
      Label(d.statusLabel, t.warn)
    }
  }
}

// ---- Inbox (4×2): address, unread count and the latest unread threads --------------------------------

class InboxWidget : GlanceAppWidget() {
  override val sizeMode = SizeMode.Exact

  override suspend fun provideGlance(context: Context, id: GlanceId) {
    val s = SummaryStore.read(context)
    provideContent { InboxContent(s) }
  }
}

class InboxWidgetReceiver : GlanceAppWidgetReceiver() {
  override val glanceAppWidget: GlanceAppWidget = InboxWidget()
}

@Composable
private fun InboxContent(s: Summary?) {
  val t = tokensFor(s)
  if (Gate(t, s)) return
  s!!
  val size = LocalSize.current
  val inbox = s.inbox
  WidgetCard(t, Links.INBOX, vertical = 14.dp) {
    Column(modifier = GlanceModifier.fillMaxSize()) {
      Row(modifier = GlanceModifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Badge(20f)
        Spacer(GlanceModifier.width(8.dp))
        if (inbox == null) {
          Label(s.s("inbox"), t.text, 13.sp, FontWeight.Medium)
        } else if (size.width >= WIDE) {
          Label(inbox.address, t.text, 13.sp, FontWeight.Medium, GlanceModifier.defaultWeight())
          Label(" · " + s.s("unread"), t.muted, 13.sp)
        } else {
          Label(s.s("unread"), t.text, 13.sp, FontWeight.Medium)
        }
      }
      if (inbox == null) {
        Spacer(GlanceModifier.defaultWeight())
        Text(s.s("inboxUnavailable"), maxLines = 3, style = TextStyle(color = t.muted, fontSize = 13.sp))
        return@Column
      }
      if (inbox.latest.isEmpty()) {
        Spacer(GlanceModifier.defaultWeight())
        Label(s.s("inboxEmpty"), t.muted, 13.sp)
        Spacer(GlanceModifier.defaultWeight())
        return@Column
      }
      // Roughly 52dp per thread row below the 28dp header.
      val rows = ((size.height.value - 28 - 28) / 52).toInt().coerceIn(1, 4)
      inbox.latest.take(rows).forEach { th ->
        Spacer(GlanceModifier.height(8.dp))
        ThreadRow(t, inbox.id, th)
      }
    }
  }
}

@Composable
private fun ThreadRow(t: Tokens, inboxId: String, th: ThreadPreview) {
  val ctx = LocalContext.current
  Column(modifier = GlanceModifier.fillMaxWidth().clickable(open(ctx, Links.thread(th.threadId, inboxId)))) {
    Divider(t)
    Spacer(GlanceModifier.height(8.dp))
    Row(modifier = GlanceModifier.fillMaxWidth()) {
      Box(modifier = GlanceModifier.padding(top = 6.dp)) { Dot(t.hi, 7f) }
      Spacer(GlanceModifier.width(10.dp))
      Column(modifier = GlanceModifier.defaultWeight()) {
        Row(modifier = GlanceModifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
          Label(th.from, t.text, 13.sp, FontWeight.Medium, GlanceModifier.defaultWeight())
          Spacer(GlanceModifier.width(8.dp))
          Label(th.atLabel, t.muted)
        }
        Label(th.subject, t.muted)
      }
    }
  }
}
