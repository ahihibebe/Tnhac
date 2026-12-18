package com.tnhac.player.data

import android.content.Context
import android.content.SharedPreferences
import com.tnhac.player.BuildConfig
import com.tnhac.player.model.AppearanceSettings
import com.tnhac.player.model.EqPreset
import com.tnhac.player.model.HapticStrength
import com.tnhac.player.model.RepeatMode
import com.tnhac.player.model.VisualizerMode

class SettingsStore(context: Context) {
    private val prefs: SharedPreferences =
        context.applicationContext.getSharedPreferences("tnhac_native_prefs", Context.MODE_PRIVATE)

    fun loadAppearance(): AppearanceSettings = AppearanceSettings(
        visualizerMode = VisualizerMode.fromId(prefs.getString("visualizer_mode", VisualizerMode.WAVE.id)),
        barColorHex = prefs.getLong("bar_color_hex", 0xFF0EA5E9L),
        themeColorHex = prefs.getLong("theme_color_hex", 0xFF0EA5E9L),
        wallpaperUri = prefs.getString("wallpaper_uri", "") ?: "",
        blurRadiusDp = prefs.getFloat("blur_radius_dp", 10f),
        whiteVeilOpacity = prefs.getFloat("white_veil_opacity", 0.72f),
        cardOpacity = prefs.getFloat("card_opacity", 0.86f),
        hapticsEnabled = prefs.getBoolean("haptics_enabled", true),
        hapticStrength = HapticStrength.fromId(prefs.getString("haptic_strength", HapticStrength.MEDIUM.id)),
        eqPreset = EqPreset.fromId(prefs.getString("eq_preset", EqPreset.FLAT.id)),
    )

    fun saveAppearance(settings: AppearanceSettings) {
        prefs.edit()
            .putString("visualizer_mode", settings.visualizerMode.id)
            .putLong("bar_color_hex", settings.barColorHex)
            .putLong("theme_color_hex", settings.themeColorHex)
            .putString("wallpaper_uri", settings.wallpaperUri)
            .putFloat("blur_radius_dp", settings.blurRadiusDp)
            .putFloat("white_veil_opacity", settings.whiteVeilOpacity)
            .putFloat("card_opacity", settings.cardOpacity)
            .putBoolean("haptics_enabled", settings.hapticsEnabled)
            .putString("haptic_strength", settings.hapticStrength.id)
            .putString("eq_preset", settings.eqPreset.id)
            .apply()
    }

    fun loadFavorites(): Set<String> =
        prefs.getStringSet("favorite_ids", emptySet())?.toSet() ?: emptySet()

    fun saveFavorites(ids: Set<String>) {
        prefs.edit().putStringSet("favorite_ids", ids.toSet()).apply()
    }

    fun loadRepeatMode(): RepeatMode =
        RepeatMode.fromId(prefs.getString("repeat_mode", RepeatMode.ALL.id))

    fun saveRepeatMode(mode: RepeatMode) {
        prefs.edit().putString("repeat_mode", mode.id).apply()
    }

    fun loadShuffle(): Boolean = prefs.getBoolean("shuffle_enabled", false)

    fun saveShuffle(enabled: Boolean) {
        prefs.edit().putBoolean("shuffle_enabled", enabled).apply()
    }

    fun loadLastTrackId(): String? = prefs.getString("last_track_id", null)

    fun saveLastTrackId(id: String) {
        prefs.edit().putString("last_track_id", id).apply()
    }

    fun loadServerUrl(): String {
        val saved = prefs.getString("server_url", null)?.trim().orEmpty()
        return if (saved.isNotEmpty()) saved else BuildConfig.DEFAULT_SERVER_URL
    }

    fun saveServerUrl(url: String) {
        prefs.edit().putString("server_url", url.trim().trimEnd('/')).apply()
    }

    fun loadFolderTreeUri(): String? = prefs.getString("folder_tree_uri", null)

    fun saveFolderTreeUri(uri: String?) {
        if (uri.isNullOrBlank()) {
            prefs.edit().remove("folder_tree_uri").apply()
        } else {
            prefs.edit().putString("folder_tree_uri", uri).apply()
        }
    }

    fun loadCustomLyrics(trackKey: String): String? =
        prefs.getString("lyrics_$trackKey", null)

    fun saveCustomLyrics(trackKey: String, lrcText: String) {
        prefs.edit().putString("lyrics_$trackKey", lrcText).apply()
    }
}
