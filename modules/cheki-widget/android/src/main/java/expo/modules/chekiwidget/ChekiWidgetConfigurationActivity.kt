package expo.modules.chekiwidget

import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

class ChekiWidgetConfigurationActivity : Activity() {
  private var widgetId = AppWidgetManager.INVALID_APPWIDGET_ID

  override fun onCreate(state: Bundle?) {
    super.onCreate(state)
    widgetId = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID)
    setResult(RESULT_CANCELED)
    if (widgetId == AppWidgetManager.INVALID_APPWIDGET_ID) finish()
  }

  override fun onResume() {
    super.onResume()
    if (widgetId == AppWidgetManager.INVALID_APPWIDGET_ID) return
    val density = resources.displayMetrics.density
    val padding = (24 * density).toInt()
    val column = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      setPadding(padding, padding, padding, padding)
      setBackgroundColor(Color.rgb(244, 240, 232))
    }
    column.addView(TextView(this).apply {
      text = "选择拍立得分组"
      textSize = 24f
      setTextColor(Color.rgb(79, 48, 40))
      setPadding(0, padding, 0, padding)
    })
    val groups = ChekiWidgetProvider.groups(this)
    for (index in 0 until groups.length()) {
      val group = groups.getJSONObject(index)
      column.addView(Button(this).apply {
        text = group.getString("name")
        isAllCaps = false
        setOnClickListener {
          check(ChekiWidgetProvider.preferences(this@ChekiWidgetConfigurationActivity).edit().putString("binding_$widgetId", group.getString("id")).commit())
          ChekiWidgetProvider.updateAll(this@ChekiWidgetConfigurationActivity)
          setResult(RESULT_OK, Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId))
          finish()
        }
      })
    }
    column.addView(Button(this).apply {
      text = if (groups.length() == 0) "打开 App 创建分组" else "在 App 中管理分组"
      setOnClickListener {
        val scheme = ChekiWidgetProvider.snapshot(this@ChekiWidgetConfigurationActivity).optString("scheme")
        val launch = if (scheme.isEmpty()) packageManager.getLaunchIntentForPackage(packageName)!!
          else Intent(Intent.ACTION_VIEW, Uri.parse("$scheme:///settings/widget")).setPackage(packageName)
        startActivity(launch)
      }
    })
    setContentView(ScrollView(this).apply { addView(column) })
  }
}
