package dev.oprimo.re.widgets

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Typeface
import android.util.TypedValue
import kotlin.math.ceil
import kotlin.math.max

// RemoteViews can only use system fonts. Data in re: is always Geist Mono, so the big numbers are
// drawn into bitmaps (white, then tinted with the theme color so day/night still switch on their own).

class Glyph(val bitmap: Bitmap, val widthDp: Float, val heightDp: Float)

object Glyphs {
  private const val REF = "0,%"
  private var mono: Typeface? = null
  private var bold: Typeface? = null

  private fun mono(ctx: Context) =
    mono ?: Typeface.createFromAsset(ctx.assets, "re_widgets/GeistMono_500Medium.ttf").also { mono = it }

  private fun bold(ctx: Context) =
    bold ?: Typeface.createFromAsset(ctx.assets, "re_widgets/Geist_700Bold.ttf").also { bold = it }

  private fun density(ctx: Context) = ctx.resources.displayMetrics.density

  private fun sp(ctx: Context, v: Float) =
    TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, v, ctx.resources.displayMetrics)

  // A line of Geist Mono 500, white on transparent.
  fun number(ctx: Context, text: String, sizeSp: Float, tracking: Float = -0.02f): Glyph {
    val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      typeface = mono(ctx)
      textSize = sp(ctx, sizeSp)
      color = Color.WHITE
      letterSpacing = tracking
    }
    // Cropped to the ink, not the font's line box, so the spacing around a number is the spacing in the
    // layout and nothing else (digits sit on the baseline; a comma may hang below it).
    // The box is the same for every value (digit height plus the comma's drop), so 12.480 and 12,480 line
    // up the same way under their label.
    val ink = Rect()
    paint.getTextBounds(REF, 0, REF.length, ink)
    val w = max(1, ceil(paint.measureText(text)).toInt())
    val h = max(1, ink.height())
    val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
    Canvas(bmp).drawText(text, 0f, -ink.top.toFloat(), paint)
    val d = density(ctx)
    return Glyph(bmp, w / d, h / d)
  }

  // App icon A · Wordmark: black rounded square, "re" white and ":" lime, same in both themes.
  fun badge(ctx: Context, sizeDp: Float): Glyph {
    val d = density(ctx)
    val px = ceil(sizeDp * d).toInt()
    val bmp = Bitmap.createBitmap(px, px, Bitmap.Config.ARGB_8888)
    val c = Canvas(bmp)
    val r = px * 0.32f
    c.drawRoundRect(RectF(0f, 0f, px.toFloat(), px.toFloat()), r, r, Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = 0xFF111113.toInt()
    })
    val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      typeface = bold(ctx)
      textSize = px * 0.4f
      letterSpacing = -0.05f
    }
    val re = "re"
    val colon = ":"
    val total = paint.measureText(re) + paint.measureText(colon)
    val x = (px - total) / 2f
    val fm = paint.fontMetrics
    val y = px / 2f - (fm.ascent + fm.descent) / 2f
    paint.color = 0xFFFFFFFF.toInt()
    c.drawText(re, x, y, paint)
    paint.color = 0xFFE8FF59.toInt()
    c.drawText(colon, x + paint.measureText(re), y, paint)
    return Glyph(bmp, sizeDp, sizeDp)
  }

  // Sparkline over the given points, white stroke with round caps.
  fun sparkline(ctx: Context, values: List<Double>, widthDp: Float, heightDp: Float): Glyph {
    val d = density(ctx)
    val w = ceil(widthDp * d).toInt()
    val h = ceil(heightDp * d).toInt()
    val bmp = Bitmap.createBitmap(max(1, w), max(1, h), Bitmap.Config.ARGB_8888)
    if (values.size >= 2) {
      val stroke = 2f * d
      val lo = values.min()
      val hi = values.max()
      val span = if (hi - lo > 0) hi - lo else 1.0
      val path = Path()
      values.forEachIndexed { i, v ->
        val px = stroke + i * (w - 2 * stroke) / (values.size - 1)
        val py = (h - stroke - (v - lo) / span * (h - 2 * stroke)).toFloat()
        if (i == 0) path.moveTo(px, py) else path.lineTo(px, py)
      }
      Canvas(bmp).drawPath(path, Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.WHITE
        style = Paint.Style.STROKE
        strokeWidth = stroke
        strokeCap = Paint.Cap.ROUND
        strokeJoin = Paint.Join.ROUND
      })
    }
    return Glyph(bmp, widthDp, heightDp)
  }

  // Bar chart as two layers: every bar but the last, and the last one alone, so each can be tinted
  // with its own token (fill and highlight). Rows in RemoteViews cap at 10 children, hence bitmaps.
  fun bars(ctx: Context, values: List<Double>, widthDp: Float, heightDp: Float, gapDp: Float, radiusDp: Float): Pair<Glyph, Glyph> {
    val d = density(ctx)
    val w = max(1, ceil(widthDp * d).toInt())
    val h = max(1, ceil(heightDp * d).toInt())
    val rest = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
    val last = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
    if (values.isNotEmpty()) {
      val gap = gapDp * d
      val bw = (w - gap * (values.size - 1)) / values.size
      val top = values.max().takeIf { it > 0 } ?: 1.0
      val r = radiusDp * d
      val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE }
      values.forEachIndexed { i, v ->
        // Empty buckets keep a sliver so the timeline still reads as a timeline.
        val bh = max(r * 2, (v / top * h).toFloat())
        val x = i * (bw + gap)
        val target = if (i == values.size - 1) last else rest
        Canvas(target).drawRoundRect(RectF(x, h - bh, x + bw, h.toFloat()), r, r, paint)
      }
    }
    return Glyph(rest, widthDp, heightDp) to Glyph(last, widthDp, heightDp)
  }
}
