// Root navigation: NavHost for all screens and a navigation suite around the top-level tabs, adapted to window size.
package com.wayfinder.app

import android.net.Uri
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.List
import androidx.compose.material.icons.filled.Person
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.adaptive.WindowAdaptiveInfo
import androidx.compose.material3.adaptive.currentWindowAdaptiveInfo
import androidx.compose.material3.adaptive.navigationsuite.NavigationSuiteScaffold
import androidx.compose.material3.adaptive.navigationsuite.NavigationSuiteScaffoldDefaults
import androidx.compose.material3.adaptive.navigationsuite.NavigationSuiteType
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.NavHostController
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import com.wayfinder.feature.auth.AuthRoute
import com.wayfinder.feature.maps.MapsRoute
import com.wayfinder.feature.mapview.MapViewRoute
import com.wayfinder.feature.plan.PlanRoute

private const val ROUTE_AUTH = "auth"
private const val ROUTE_MAPS = "maps"
private const val ROUTE_ACCOUNT = "account"
private const val ROUTE_PLAN = "plan/{mapId}"
private const val ROUTE_MAP = "map/{mapId}"
private const val ARG_MAP_ID = "mapId"
private const val EXPANDED_WIDTH_DP = 840

private enum class TopLevelTab(
    val route: String,
    val icon: ImageVector,
    val labelRes: Int,
) {
    MAPS(ROUTE_MAPS, Icons.AutoMirrored.Filled.List, R.string.nav_maps),
    ACCOUNT(ROUTE_ACCOUNT, Icons.Filled.Person, R.string.nav_account),
}

@Composable
fun WayfinderRoot(modifier: Modifier = Modifier) {
    val navController = rememberNavController()
    val backStackEntry by navController.currentBackStackEntryAsState()
    val currentRoute = backStackEntry?.destination?.route
    val currentTab = TopLevelTab.entries.firstOrNull { it.route == currentRoute }
    val adaptiveInfo = currentWindowAdaptiveInfo()

    if (currentTab == null) {
        AppNavHost(navController = navController, modifier = modifier)
    } else {
        NavigationSuiteScaffold(
            navigationSuiteItems = {
                TopLevelTab.entries.forEach { tab ->
                    item(
                        selected = tab == currentTab,
                        onClick = { navController.navigateToTab(tab.route) },
                        icon = { Icon(imageVector = tab.icon, contentDescription = stringResource(tab.labelRes)) },
                        label = { Text(stringResource(tab.labelRes)) },
                    )
                }
            },
            layoutType = navigationLayoutFor(adaptiveInfo),
            modifier = modifier,
        ) {
            AppNavHost(navController = navController, modifier = Modifier.fillMaxSize())
        }
    }
}

private fun navigationLayoutFor(adaptiveInfo: WindowAdaptiveInfo): NavigationSuiteType =
    if (adaptiveInfo.windowSizeClass.isWidthAtLeastBreakpoint(EXPANDED_WIDTH_DP)) {
        NavigationSuiteType.NavigationDrawer
    } else {
        NavigationSuiteScaffoldDefaults.calculateFromAdaptiveInfo(adaptiveInfo)
    }

private fun NavHostController.navigateToTab(route: String) {
    navigate(route) {
        popUpTo(graph.findStartDestination().id) { saveState = true }
        launchSingleTop = true
        restoreState = true
    }
}

@Composable
private fun AppNavHost(
    navController: NavHostController,
    modifier: Modifier,
) {
    NavHost(
        navController = navController,
        startDestination = ROUTE_AUTH,
        modifier = modifier,
    ) {
        composable(ROUTE_AUTH) {
            AuthRoute(
                onSignedIn = {
                    navController.navigate(ROUTE_MAPS) {
                        popUpTo(navController.graph.id) { inclusive = true }
                    }
                },
            )
        }
        composable(ROUTE_MAPS) {
            MapsRoute(
                onOpenPlan = { mapId -> navController.navigate("plan/${Uri.encode(mapId)}") },
                onOpenMap = { mapId -> navController.navigate("map/${Uri.encode(mapId)}") },
            )
        }
        composable(ROUTE_ACCOUNT) {
            AccountRoute(
                onSignedOut = {
                    navController.navigate(ROUTE_AUTH) {
                        popUpTo(navController.graph.id) { inclusive = true }
                    }
                },
            )
        }
        composable(
            route = ROUTE_PLAN,
            arguments = listOf(navArgument(ARG_MAP_ID) { type = NavType.StringType }),
        ) {
            PlanRoute(onBack = { navController.popBackStack() })
        }
        composable(
            route = ROUTE_MAP,
            arguments = listOf(navArgument(ARG_MAP_ID) { type = NavType.StringType }),
        ) {
            MapViewRoute(onBack = { navController.popBackStack() })
        }
    }
}
