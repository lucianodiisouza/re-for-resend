package dev.oprimo.re.widgets

import androidx.compose.ui.graphics.Color
import androidx.glance.color.ColorProvider
import androidx.glance.unit.ColorProvider

// The re: tokens (src/theme/tokens.ts), by name. "system" follows the launcher's day/night switch
// without a re-render; "light"/"dark" pin the theme the user chose in the app.

private class Palette(
  val bg: Color,
  val surface: Color,
  val divider: Color,
  val fill: Color,
  val text: Color,
  val muted: Color,
  val hi: Color,
  val ok: Color,
  val okBg: Color,
  val warn: Color,
  val warnBg: Color,
)

private val LIGHT = Palette(
  bg = Color(0xFFF5F5F2),
  surface = Color(0xFFFFFFFF),
  divider = Color(0xFFEEEEEA),
  fill = Color(0xFFE4E4DF),
  text = Color(0xFF111113),
  muted = Color(0xFF6B6B72),
  hi = Color(0xFF111113),
  ok = Color(0xFF15803D),
  okBg = Color(0xFFDCFCE7),
  warn = Color(0xFFC2410C),
  warnBg = Color(0xFFFFEDD5),
)

private val DARK = Palette(
  bg = Color(0xFF0B0B0C),
  surface = Color(0xFF151517),
  divider = Color(0xFF1E1E21),
  fill = Color(0xFF2E2E33),
  text = Color(0xFFF2F2F0),
  muted = Color(0xFF9A9AA2),
  hi = Color(0xFFE8FF59),
  ok = Color(0xFF4ADE80),
  okBg = Color(0xFF0F2417),
  warn = Color(0xFFFB923C),
  warnBg = Color(0xFF2A1A0E),
)

class Tokens(theme: String) {
  private val day = if (theme == "dark") DARK else LIGHT
  private val night = if (theme == "light") LIGHT else DARK
  private fun pick(f: Palette.() -> Color): ColorProvider = ColorProvider(day = day.f(), night = night.f())

  val bg = pick { bg }
  val surface = pick { surface }
  val divider = pick { divider }
  val fill = pick { fill }
  val text = pick { text }
  val muted = pick { muted }
  val hi = pick { hi }
  val ok = pick { ok }
  val okBg = pick { okBg }
  val warn = pick { warn }
  val warnBg = pick { warnBg }
}
