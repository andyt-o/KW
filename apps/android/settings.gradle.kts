// Gradle settings for the WayTogether Android client; declares the app, core, and feature modules.
pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "WayTogether"

include(
    ":app",
    ":core-designsystem",
    ":core-network",
    ":feature-auth",
    ":feature-maps",
    ":feature-plan",
    ":feature-mapview",
)
