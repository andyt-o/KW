// Material 3 theme root; maps palette tokens to a colour scheme and uses dynamic colour on API 31 and newer.
package com.wayfinder.designsystem

import android.content.Context
import android.os.Build
import androidx.annotation.RequiresApi
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.dynamicDarkColorScheme
import androidx.compose.material3.dynamicLightColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.platform.LocalContext

@Composable
fun WayfinderTheme(
    themeId: ThemeId,
    darkTheme: Boolean,
    dynamicColor: Boolean,
    content: @Composable () -> Unit,
) {
    val palette = Palettes.of(themeId, darkTheme)
    val context = LocalContext.current
    val scheme =
        if (dynamicColor && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            dynamicScheme(context, darkTheme)
        } else {
            palette.toColorScheme(darkTheme)
        }
    val shape = RoundedCornerShape(palette.cornerRadius)
    MaterialTheme(
        colorScheme = scheme,
        shapes = Shapes(small = shape, medium = shape, large = shape),
        content = content,
    )
}

@RequiresApi(Build.VERSION_CODES.S)
private fun dynamicScheme(
    context: Context,
    dark: Boolean,
): ColorScheme = if (dark) dynamicDarkColorScheme(context) else dynamicLightColorScheme(context)

internal fun ThemePalette.toColorScheme(dark: Boolean): ColorScheme {
    val base = if (dark) darkColorScheme() else lightColorScheme()
    return base.copy(
        primary = primary,
        onPrimary = primaryInk,
        secondary = secondary,
        onSecondary = secondaryInk,
        tertiary = promo,
        onTertiary = surface,
        background = paper,
        onBackground = ink,
        surface = surface,
        onSurface = ink,
        surfaceVariant = surface,
        onSurfaceVariant = inkMuted,
        outline = line,
        error = danger,
        onError = surface,
    )
}
