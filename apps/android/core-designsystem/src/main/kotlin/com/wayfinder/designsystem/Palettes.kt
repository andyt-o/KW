// Token values per theme and mode; light values come from styling.md and dark values are chosen to meet WCAG AA.
package com.wayfinder.designsystem

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

data class ThemePalette(
    val paper: Color,
    val surface: Color,
    val ink: Color,
    val inkMuted: Color,
    val line: Color,
    val primary: Color,
    val primaryInk: Color,
    val secondary: Color,
    val secondaryInk: Color,
    val danger: Color,
    val promo: Color,
    val cornerRadius: Dp,
)

object Palettes {
    val notebookLight =
        ThemePalette(
            paper = Color(0xFFFAF7F0),
            surface = Color(0xFFFFFFFF),
            ink = Color(0xFF1F2933),
            inkMuted = Color(0xFF52606D),
            line = Color(0xFFD9D2C3),
            primary = Color(0xFFB5482A),
            primaryInk = Color(0xFFFFFFFF),
            secondary = Color(0xFF1F6F6B),
            secondaryInk = Color(0xFFFFFFFF),
            danger = Color(0xFFB42318),
            promo = Color(0xFF6B4FA0),
            cornerRadius = 8.dp,
        )

    val notebookDark =
        ThemePalette(
            paper = Color(0xFF1A1714),
            surface = Color(0xFF26221E),
            ink = Color(0xFFF5F1E8),
            inkMuted = Color(0xFFB8B0A2),
            line = Color(0xFF4A4339),
            primary = Color(0xFFE8906F),
            primaryInk = Color(0xFF1A1714),
            secondary = Color(0xFF6CC4BE),
            secondaryInk = Color(0xFF1A1714),
            danger = Color(0xFFF97066),
            promo = Color(0xFFB9A3E3),
            cornerRadius = 8.dp,
        )

    val professionalLight =
        ThemePalette(
            paper = Color(0xFFF5F7FA),
            surface = Color(0xFFFFFFFF),
            ink = Color(0xFF1A202C),
            inkMuted = Color(0xFF4A5568),
            line = Color(0xFFCBD2DC),
            primary = Color(0xFF1D4ED8),
            primaryInk = Color(0xFFFFFFFF),
            secondary = Color(0xFF0F766E),
            secondaryInk = Color(0xFFFFFFFF),
            danger = Color(0xFFB42318),
            promo = Color(0xFF6B4FA0),
            cornerRadius = 6.dp,
        )

    val professionalDark =
        ThemePalette(
            paper = Color(0xFF111827),
            surface = Color(0xFF1F2937),
            ink = Color(0xFFF3F4F6),
            inkMuted = Color(0xFFB5BDC9),
            line = Color(0xFF374151),
            primary = Color(0xFF60A5FA),
            primaryInk = Color(0xFF0B1220),
            secondary = Color(0xFF5EEAD4),
            secondaryInk = Color(0xFF0B1220),
            danger = Color(0xFFF97066),
            promo = Color(0xFFC4B5FD),
            cornerRadius = 6.dp,
        )

    fun of(
        theme: ThemeId,
        dark: Boolean,
    ): ThemePalette =
        when (theme) {
            ThemeId.NOTEBOOK -> if (dark) notebookDark else notebookLight
            ThemeId.PROFESSIONAL -> if (dark) professionalDark else professionalLight
        }
}
