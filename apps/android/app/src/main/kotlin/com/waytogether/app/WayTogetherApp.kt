// Hilt application class; declared in AndroidManifest.xml as the application entry point.
package com.waytogether.app

import android.app.Application
import dagger.hilt.android.HiltAndroidApp

@HiltAndroidApp
class WayTogetherApp : Application()
