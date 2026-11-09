package expo.modules.chekiwidget

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONObject

class ChekiWidgetModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("ChekiWidget")
    AsyncFunction("update") { payload: String ->
      val context = requireNotNull(appContext.reactContext)
      JSONObject(payload) // Validate before replacing the persisted snapshot.
      check(ChekiWidgetProvider.preferences(context).edit().putString("snapshot", payload).commit())
      ChekiWidgetProvider.updateAll(context)
    }
  }
}
