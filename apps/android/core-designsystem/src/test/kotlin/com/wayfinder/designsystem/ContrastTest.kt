// Checks every text and control colour pair in both themes and modes against WCAG AA (4.5:1).
package com.wayfinder.designsystem

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class ContrastTest {
    @Test
    fun `light and dark text pairs meet WCAG AA`() {
        ThemeId.entries.forEach { theme ->
            listOf(false, true).forEach { dark ->
                val palette = Palettes.of(theme, dark)
                val pairs =
                    listOf(
                        "ink on paper" to (palette.ink to palette.paper),
                        "ink on surface" to (palette.ink to palette.surface),
                        "inkMuted on paper" to (palette.inkMuted to palette.paper),
                        "inkMuted on surface" to (palette.inkMuted to palette.surface),
                        "primaryInk on primary" to (palette.primaryInk to palette.primary),
                        "secondaryInk on secondary" to (palette.secondaryInk to palette.secondary),
                        "danger on surface" to (palette.danger to palette.surface),
                        "promo on surface" to (palette.promo to palette.surface),
                    )
                pairs.forEach { (label, colors) ->
                    val ratio = contrast(colors.first, colors.second)
                    assertTrue(ratio >= MIN_TEXT_CONTRAST, "$theme dark=$dark $label is $ratio:1")
                }
            }
        }
    }

    private fun contrast(
        first: Color,
        second: Color,
    ): Double {
        val a = first.luminance().toDouble()
        val b = second.luminance().toDouble()
        return (maxOf(a, b) + LUMINANCE_OFFSET) / (minOf(a, b) + LUMINANCE_OFFSET)
    }

    private companion object {
        const val MIN_TEXT_CONTRAST = 4.5
        const val LUMINANCE_OFFSET = 0.05
    }
}
