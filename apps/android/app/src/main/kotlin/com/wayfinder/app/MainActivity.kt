// Launcher activity: edge-to-edge window, Wayfinder theme, and the adaptive root navigation.
package com.wayfinder.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.isSystemInDarkTheme
import com.wayfinder.designsystem.ThemeId
import com.wayfinder.designsystem.WayfinderTheme
import dagger.hilt.android.AndroidEntryPoint

@AndroidEntryPoint
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            WayfinderTheme(
                themeId = ThemeId.NOTEBOOK,
                darkTheme = isSystemInDarkTheme(),
                dynamicColor = true,
            ) {
                WayfinderRoot()
            }
        }
    }
}
