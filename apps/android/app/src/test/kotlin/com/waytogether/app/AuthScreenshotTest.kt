// Roborazzi captures of the sign-up form at phone, Fold, and tablet sizes, written to build/outputs/roborazzi.
package com.waytogether.app

import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onRoot
import com.waytogether.designsystem.ThemeId
import com.waytogether.designsystem.WayTogetherTheme
import com.waytogether.feature.auth.AuthMode
import com.waytogether.feature.auth.AuthScreen
import com.waytogether.feature.auth.AuthUiState
import io.github.takahirom.roborazzi.captureRoboImage
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class AuthScreenshotTest {
    @get:Rule
    val composeTestRule = createComposeRule()

    @Test
    @Config(sdk = [24], qualifiers = "w320dp-h640dp")
    fun smallPhoneMinSdk24() = capture("auth_signup_small_phone_api24")

    @Test
    @Config(sdk = [36], qualifiers = "w411dp-h891dp")
    fun mediumPhone() = capture("auth_signup_medium_phone")

    @Test
    @Config(sdk = [36], qualifiers = "w673dp-h841dp")
    fun foldUnfolded() = capture("auth_signup_fold_unfolded")

    @Test
    @Config(sdk = [36], qualifiers = "w840dp-h1280dp")
    fun tablet() = capture("auth_signup_tablet")

    private fun capture(name: String) {
        composeTestRule.setContent {
            WayTogetherTheme(themeId = ThemeId.NOTEBOOK, darkTheme = false, dynamicColor = false) {
                AuthScreen(
                    state = AuthUiState.Editing(AuthMode.SIGN_UP),
                    onModeSelected = {},
                    onSignIn = { _, _ -> },
                    onSignUp = { _, _, _, _ -> },
                )
            }
        }
        composeTestRule.onRoot().captureRoboImage("build/outputs/roborazzi/$name.png")
    }
}
