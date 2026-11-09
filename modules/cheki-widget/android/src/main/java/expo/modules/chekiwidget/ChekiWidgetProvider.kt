package expo.modules.chekiwidget

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.net.Uri
import android.os.Bundle
import android.util.Log
import android.view.View
import android.widget.RemoteViews
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.Executors
import kotlin.math.min

class ChekiWidgetProvider : AppWidgetProvider() {
  override fun onReceive(context: Context, intent: Intent) {
    super.onReceive(context, intent)
    if (intent.action in listOf(REFRESH, Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_TIME_CHANGED,
        Intent.ACTION_TIMEZONE_CHANGED, Intent.ACTION_MY_PACKAGE_REPLACED)) {
      val pending = goAsync()
      executor.execute { try { updateAll(context) } finally { pending.finish() } }
    }
  }

  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    val pending = goAsync()
    executor.execute { try { updateAll(context) } finally { pending.finish() } }
  }

  override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) {
    update(context, manager, id)
  }

  override fun onDeleted(context: Context, ids: IntArray) {
    val editor = preferences(context).edit()
    ids.forEach { editor.remove("binding_$it") }
    editor.apply()
  }

  override fun onDisabled(context: Context) { schedule(context, false) }

  companion object {
    private const val INTERVAL = 30 * 60 * 1000L
    private const val REFRESH = "expo.modules.chekiwidget.REFRESH"
    private val executor = Executors.newSingleThreadExecutor()
    fun preferences(context: Context) = context.getSharedPreferences("cheki_widget", Context.MODE_PRIVATE)
    fun snapshot(context: Context) = JSONObject(preferences(context).getString("snapshot", "{\"groups\":[]}")!!)
    fun groups(context: Context): JSONArray = snapshot(context).getJSONArray("groups")

    fun updateAll(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      val ids = manager.getAppWidgetIds(ComponentName(context, ChekiWidgetProvider::class.java))
      ids.forEach { update(context, manager, it) }
      schedule(context, ids.isNotEmpty())
    }

    private fun schedule(context: Context, enabled: Boolean) {
      val alarm = context.getSystemService(AlarmManager::class.java)
      val intent = PendingIntent.getBroadcast(context, 0,
        Intent(context, ChekiWidgetProvider::class.java).setAction(REFRESH), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
      if (enabled) {
        val next = (System.currentTimeMillis() / INTERVAL + 1) * INTERVAL
        alarm.setInexactRepeating(AlarmManager.RTC, next, INTERVAL, intent)
      } else alarm.cancel(intent)
    }

    fun update(context: Context, manager: AppWidgetManager, id: Int) {
      val payload = snapshot(context)
      val groups = payload.getJSONArray("groups")
      val binding = preferences(context).getString("binding_$id", null)
      val group = (0 until groups.length()).map { groups.getJSONObject(it) }.find { it.getString("id") == binding }
      val views = RemoteViews(context.packageName, R.layout.cheki_widget)
      val options = manager.getAppWidgetOptions(id)
      val landscape = context.resources.configuration.orientation == Configuration.ORIENTATION_LANDSCAPE
      val width = options.getInt(if (landscape) AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH else AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 150)
      val height = options.getInt(if (landscape) AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT else AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 150)
      val images = group?.getJSONArray("imageUris")
      var hasContent = group?.getString("state") == "content" && images!!.length() > 0
      var text = if (binding == null) "请选择拍立得分组" else "分组已删除，请重新选择"
      if (group != null) text = when (group.getString("state")) {
        "unconfigured" -> "尚未配置分组"
        "no_match" -> "暂无符合条件的拍立得"
        else -> "暂无可展示的拍立得"
      }
      if (hasContent) {
        val density = context.resources.displayMetrics.density
        val (bitmapWidth, bitmapHeight) = chekiWidgetBitmapSize(
          ((width - 16).coerceAtLeast(1) * density).toInt(),
          ((height - 16).coerceAtLeast(1) * density).toInt(),
        )
        val bitmap = render(group!!, width >= 250, bitmapWidth, bitmapHeight)
        if (bitmap == null) {
          hasContent = false
          text = "暂无可展示的拍立得"
        } else views.setImageViewBitmap(R.id.cheki_image, bitmap)
      }
      views.setViewVisibility(R.id.cheki_image, if (hasContent) View.VISIBLE else View.GONE)
      views.setViewVisibility(R.id.cheki_empty, if (hasContent) View.GONE else View.VISIBLE)
      views.setTextViewText(R.id.cheki_empty, text)
      val intent = if (group == null) {
        Intent(context, ChekiWidgetConfigurationActivity::class.java).putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id)
      } else {
        val path = if (hasContent) "/cheki" else "/settings/widget/" + group.getInt("slot")
        Intent(Intent.ACTION_VIEW, Uri.parse(payload.getString("scheme") + "://" + path)).setPackage(context.packageName)
      }
      views.setOnClickPendingIntent(R.id.cheki_root, PendingIntent.getActivity(context, id, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
      manager.updateAppWidget(id, views)
    }

    private fun render(group: JSONObject, wide: Boolean, width: Int, height: Int): Bitmap? {
      val images = group.getJSONArray("imageUris")
      val spans = group.getJSONArray("imageSpans")
      val step = ((System.currentTimeMillis() - group.getLong("anchor")) / INTERVAL).coerceAtLeast(0)
      val selected = chekiFrameIndices((0 until spans.length()).map { spans.getInt(it) }, wide, step)
      val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
      val canvas = Canvas(bitmap)
      val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
      val totalSpan = selected.sumOf { if (wide) spans.getInt(it) else 1 }
      val gap = min(width, height) * 0.025f
      var left = 0f
      var rendered = false
      selected.forEach { index ->
        val span = if (wide) spans.getInt(index) else 1
        val slotWidth = (width - gap * (selected.size - 1)) * span / totalSpan
        val uri = Uri.parse(images.getString(index))
        val source = BitmapFactory.decodeFile(uri.path)
        if (source != null) {
          val scale = min(slotWidth / source.width, height.toFloat() / source.height)
          val w = source.width * scale
          val h = source.height * scale
          val rect = RectF(left + (slotWidth - w) / 2, (height - h) / 2, left + (slotWidth + w) / 2, (height + h) / 2)
          val path = Path().apply { addRoundRect(rect, 8f, 8f, Path.Direction.CW) }
          canvas.save()
          canvas.clipPath(path)
          canvas.drawBitmap(source, null, rect, paint)
          canvas.restore()
          source.recycle()
          rendered = true
        } else Log.w("ChekiWidget", "Unable to decode cached image: $uri")
        left += slotWidth + gap
      }
      if (!rendered) { bitmap.recycle(); return null }
      return bitmap
    }
  }
}
