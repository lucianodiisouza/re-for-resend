package dev.oprimo.re.widgets

import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// The app hands the widgets a ready summary and asks for a redraw. Nothing here reads tokens or the API.
class ReWidgetsModule : Module() {
  private val context
    get() = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("ReWidgets")

    Function("getSummary") {
      SummaryStore.raw(context)
    }

    AsyncFunction("setSummary") Coroutine { json: String ->
      SummaryStore.write(context, json)
      ReWidgets.updateAll(context)
    }

    AsyncFunction("clear") Coroutine { ->
      SummaryStore.clear(context)
      ReWidgets.updateAll(context)
    }
  }
}
