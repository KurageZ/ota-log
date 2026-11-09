package expo.modules.chekiwidget

import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

// RemoteViews must receive the same aspect ratio as its ImageView; capping each
// dimension separately creates a second fitCenter pass with excessive margins.
internal fun chekiWidgetBitmapSize(width: Int, height: Int): Pair<Int, Int> {
  val scale = min(1f, 800f / max(width, height))
  return max(1, (width * scale).roundToInt()) to max(1, (height * scale).roundToInt())
}
