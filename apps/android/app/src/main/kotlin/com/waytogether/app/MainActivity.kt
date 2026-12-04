// Launcher activity: edge-to-edge window, WayTogether theme, and the adaptive root navigation.
package com.waytogether.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.isSystemInDarkTheme
import com.waytogether.designsystem.ThemeId
import com.waytogether.designsystem.WayTogetherTheme
import dagger.hilt.android.AndroidEntryPoint

@AndroidEntryPoint
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            WayTogetherTheme(
                themeId = ThemeId.NOTEBOOK,
                darkTheme = isSystemInDarkTheme(),
                dynamicColor = true,
            ) {
                WayTogetherRoot()
            }
        }
    }
}
