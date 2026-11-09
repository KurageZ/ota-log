package expo.modules.chekiwidget

import org.junit.Assert.assertEquals
import org.junit.Test

class ChekiWidgetFramesTest {
  @Test fun smallAdvancesOneAtATime() {
    assertEquals(listOf(1), chekiFrameIndices(listOf(1, 1, 1), false, 4))
  }
  @Test fun widePlacesCurrentInTheMiddleAndAdvancesTheWholeBatch() {
    assertEquals(listOf(1, 0, 2), chekiFrameIndices(List(5) { 1 }, true, 0))
    assertEquals(listOf(4, 3, 0), chekiFrameIndices(List(5) { 1 }, true, 1))
  }
  @Test fun neverDuplicatesPhotosToFillSlots() {
    assertEquals(listOf(0), chekiFrameIndices(listOf(1), true, 17))
    assertEquals(listOf(0, 1), chekiFrameIndices(listOf(1, 1), true, 0))
  }
  @Test fun landscapePhotosUseTwoColumns() {
    assertEquals(listOf(0), chekiFrameIndices(listOf(2, 2), true, 0))
    assertEquals(listOf(1), chekiFrameIndices(listOf(2, 2), true, 1))
    assertEquals(listOf(0, 1), chekiFrameIndices(listOf(2, 1, 1), true, 0))
    assertEquals(listOf(2, 0), chekiFrameIndices(listOf(2, 1, 1), true, 1))
  }
  @Test fun longRunningRotationMatchesSequentialBatches() {
    val spans = listOf(1, 2, 1, 1, 2)
    var current = 0
    repeat(1000) { step ->
      val selected = mutableListOf<Int>()
      var used = 0
      while (selected.size < spans.size) {
        val next = (current + selected.size) % spans.size
        if (used + spans[next] > 3) break
        selected.add(next)
        used += spans[next]
      }
      val visual = if (selected.size == 3) listOf(selected[1], selected[0], selected[2]) else selected
      assertEquals(visual, chekiFrameIndices(spans, true, step.toLong()))
      current = (current + selected.size) % spans.size
    }
  }
}
