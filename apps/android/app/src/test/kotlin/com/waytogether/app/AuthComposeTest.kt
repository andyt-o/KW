// Robolectric Compose test for the sign-up form: the submit button stays disabled until the terms are accepted.
package com.waytogether.app

import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import com.waytogether.designsystem.ThemeId
import com.waytogether.designsystem.WayTogetherTheme
import com.waytogether.feature.auth.AuthMode
import com.waytogether.feature.auth.AuthScreen
import com.waytogether.feature.auth.AuthUiState
import com.waytogether.feature.auth.SUBMIT_TAG
import com.waytogether.feature.auth.TERMS_TAG
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class AuthComposeTest {
    @get:Rule
    val composeTestRule = createComposeRule()

    @Test
    fun `sign-up submit stays disabled until the terms are accepted`() {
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

        composeTestRule.onNodeWithTag(SUBMIT_TAG).assertIsNotEnabled()

        composeTestRule.onNodeWithTag(TERMS_TAG).performScrollTo().performClick()

        composeTestRule.onNodeWithTag(SUBMIT_TAG).assertIsEnabled()
    }
}
