package expo.modules.chekiwidget

// Matches the shared iOS timeline's single-image and span-aware batch progression.
internal fun chekiFrameIndices(spans: List<Int>, wide: Boolean, step: Long): List<Int> {
  val count = spans.size
  if (!wide) return listOf((step % count).toInt())
  fun batch(start: Int): List<Int> {
    val result = mutableListOf<Int>()
    var used = 0
    while (result.size < count) {
      val next = (start + result.size) % count
      if (used + spans[next] > 3) break
      result.add(next)
      used += spans[next]
    }
    return result
  }
  val seen = mutableMapOf<Int, Int>()
  val starts = mutableListOf<Int>()
  var current = 0
  while (!seen.containsKey(current)) {
    seen[current] = starts.size
    starts.add(current)
    current = (current + batch(current).size) % count
  }
  val cycleStart = seen.getValue(current)
  val position = if (step < starts.size) step.toInt() else cycleStart + ((step - cycleStart) % (starts.size - cycleStart)).toInt()
  val selected = batch(starts[position])
  return if (selected.size == 3) listOf(selected[1], selected[0], selected[2]) else selected
}
