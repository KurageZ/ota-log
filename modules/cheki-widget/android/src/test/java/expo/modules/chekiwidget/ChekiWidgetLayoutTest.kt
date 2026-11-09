package expo.modules.chekiwidget

import org.junit.Assert.assertEquals
import org.junit.Test

class ChekiWidgetLayoutTest {
  @Test fun wideHighDensityWidgetKeepsItsAspectRatio() {
    assertEquals(800 to 400, chekiWidgetBitmapSize(1200, 600))
    assertEquals(800 to 320, chekiWidgetBitmapSize(1500, 600))
  }

  @Test fun tallAndSquareWidgetsScaleUniformly() {
    assertEquals(400 to 800, chekiWidgetBitmapSize(600, 1200))
    assertEquals(800 to 800, chekiWidgetBitmapSize(1200, 1200))
  }

  @Test fun smallWidgetsKeepTheirOriginalResolution() {
    assertEquals(600 to 300, chekiWidgetBitmapSize(600, 300))
    assertEquals(1 to 800, chekiWidgetBitmapSize(1, 1600))
  }
}
