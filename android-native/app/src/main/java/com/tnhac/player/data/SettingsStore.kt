package com.tnhac.player.data

import android.content.Context
import android.content.SharedPreferences
import com.tnhac.player.BuildConfig
import com.tnhac.player.model.AppearanceSettings
import com.tnhac.player.model.DEFAULT_MARQUEE_LINES
import com.tnhac.player.model.EqPreset
import com.tnhac.player.model.HapticStrength
import com.tnhac.player.model.OfflineSortBy
import com.tnhac.player.model.PlayButtonStyle
import com.tnhac.player.model.PlaylistScrollbarStyle
import com.tnhac.player.model.RepeatMode
import com.tnhac.player.model.SeekbarStyle
import com.tnhac.player.model.UiThemeColor
import com.tnhac.player.model.VisualizerMode

class SettingsStore(context: Context) {
    private val prefs: SharedPreferences =
        context.applicationContext.getSharedPreferences("tnhac_native_prefs", Context.MODE_PRIVATE)

    fun loadAppearance(): AppearanceSettings {
        val rawMarquee = prefs.getString("marquee_lines", null)
        val marqueeLines = if (rawMarquee.isNullOrBlank()) {
            DEFAULT_MARQUEE_LINES
        } else {
            rawMarquee.split('\n').map { it.trim() }.filter { it.isNotEmpty() }.ifEmpty { DEFAULT_MARQUEE_LINES }
        }
        return AppearanceSettings(
            visualizerMode = VisualizerMode.fromId(prefs.getString("visualizer_mode", VisualizerMode.BARS.id)),
            barColorHex = prefs.getLong("bar_color_hex", 0xFF0EA5E9L),
            visualizerBarOpacity = prefs.getFloat("visualizer_bar_opacity", 0.72f),
            uiThemeColor = UiThemeColor.fromId(prefs.getString("ui_theme_color", UiThemeColor.AUTO.id)),
            playButtonStyle = PlayButtonStyle.fromId(prefs.getString("play_button_style", PlayButtonStyle.CAT_PAW.id)),
            seekbarStyle = SeekbarStyle.fromId(prefs.getString("seekbar_style", SeekbarStyle.SNAIL.id)),
            playlistScrollbarStyle = PlaylistScrollbarStyle.fromId(
                prefs.getString("playlist_scrollbar_style", PlaylistScrollbarStyle.CUTE_CAT.id)
            ),
            wallpaperUri = prefs.getString("wallpaper_uri", "") ?: "",
            blurRadiusDp = prefs.getFloat("blur_radius_dp", 10f),
            whiteVeilOpacity = prefs.getFloat("white_veil_opacity", 0.85f),
            cardOpacity = prefs.getFloat("card_opacity", 0.92f),
            barOpacity = prefs.getFloat("bar_opacity", 0.92f),
            miniBarGlassOpacity = prefs.getFloat("mini_bar_glass_opacity", 0.24f),
            glass3dEnabled = prefs.getBoolean("glass_3d_enabled", true),
            defaultCoverUri = prefs.getString("default_cover_uri", "") ?: "",
            defaultCoverOpacity = prefs.getFloat("default_cover_opacity", 1.0f),
            defaultCoverScale = prefs.getFloat("default_cover_scale", 100f),
            defaultCoverOffsetX = prefs.getFloat("default_cover_offset_x", 0f),
            defaultCoverOffsetY = prefs.getFloat("default_cover_offset_y", 0f),
            widgetSize = prefs.getString("widget_size", "medium") ?: "medium",
            widgetGlassOpacity = prefs.getFloat("widget_glass_opacity", 0.22f),
            knittedWidgetEnabled = prefs.getBoolean("knitted_widget_enabled", true),
            floatingGlassBallEnabled = prefs.getBoolean("floating_glass_ball_enabled", true),
            buttonSoundsEnabled = prefs.getBoolean("button_sounds_enabled", true),
            hapticsEnabled = prefs.getBoolean("haptics_enabled", true),
            menuHapticEnabled = prefs.getBoolean("menu_haptic_enabled", true),
            hapticStrength = HapticStrength.fromId(prefs.getString("haptic_strength", HapticStrength.STANDARD.id)),
            shakeToNextEnabled = prefs.getBoolean("shake_to_next_enabled", true),
            marqueeLines = marqueeLines,
            marqueeFileName = prefs.getString("marquee_file_name", "") ?: "",
            eqPreset = EqPreset.fromId(prefs.getString("eq_preset", EqPreset.FLAT.id)),
        )
    }

    fun saveAppearance(settings: AppearanceSettings) {
        prefs.edit()
            .putString("visualizer_mode", settings.visualizerMode.id)
            .putLong("bar_color_hex", settings.barColorHex)
            .putFloat("visualizer_bar_opacity", settings.visualizerBarOpacity)
            .putString("ui_theme_color", settings.uiThemeColor.id)
            .putString("play_button_style", settings.playButtonStyle.id)
            .putString("seekbar_style", settings.seekbarStyle.id)
            .putString("playlist_scrollbar_style", settings.playlistScrollbarStyle.id)
            .putString("wallpaper_uri", settings.wallpaperUri)
            .putFloat("blur_radius_dp", settings.blurRadiusDp)
            .putFloat("white_veil_opacity", settings.whiteVeilOpacity)
            .putFloat("card_opacity", settings.cardOpacity)
            .putFloat("bar_opacity", settings.barOpacity)
            .putFloat("mini_bar_glass_opacity", settings.miniBarGlassOpacity)
            .putBoolean("glass_3d_enabled", settings.glass3dEnabled)
            .putString("default_cover_uri", settings.defaultCoverUri)
            .putFloat("default_cover_opacity", settings.defaultCoverOpacity)
            .putFloat("default_cover_scale", settings.defaultCoverScale)
            .putFloat("default_cover_offset_x", settings.defaultCoverOffsetX)
            .putFloat("default_cover_offset_y", settings.defaultCoverOffsetY)
            .putString("widget_size", settings.widgetSize)
            .putFloat("widget_glass_opacity", settings.widgetGlassOpacity)
            .putBoolean("knitted_widget_enabled", settings.knittedWidgetEnabled)
            .putBoolean("floating_glass_ball_enabled", settings.floatingGlassBallEnabled)
            .putBoolean("button_sounds_enabled", settings.buttonSoundsEnabled)
            .putBoolean("haptics_enabled", settings.hapticsEnabled)
            .putBoolean("menu_haptic_enabled", settings.menuHapticEnabled)
            .putString("haptic_strength", settings.hapticStrength.id)
            .putBoolean("shake_to_next_enabled", settings.shakeToNextEnabled)
            .putString("marquee_lines", settings.marqueeLines.joinToString("\n"))
            .putString("marquee_file_name", settings.marqueeFileName)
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

    fun loadOfflineSort(): OfflineSortBy =
        OfflineSortBy.fromId(prefs.getString("offline_sort_by", OfflineSortBy.NAME.id))

    fun saveOfflineSort(sortBy: OfflineSortBy) {
        prefs.edit().putString("offline_sort_by", sortBy.id).apply()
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
        if (lrcText.isBlank()) {
            prefs.edit().remove("lyrics_$trackKey").apply()
        } else {
            prefs.edit().putString("lyrics_$trackKey", lrcText).apply()
        }
    }

    fun loadTrackTitleOverride(trackId: String): String? =
        prefs.getString("tag_title_$trackId", null)?.takeIf { it.isNotBlank() }

    fun loadTrackArtistOverride(trackId: String): String? =
        prefs.getString("tag_artist_$trackId", null)?.takeIf { it.isNotBlank() }

    fun loadTrackAlbumOverride(trackId: String): String? =
        prefs.getString("tag_album_$trackId", null)?.takeIf { it.isNotBlank() }

    fun saveTrackTagOverrides(trackId: String, title: String, artist: String, album: String) {
        prefs.edit()
            .putString("tag_title_$trackId", title.trim())
            .putString("tag_artist_$trackId", artist.trim())
            .putString("tag_album_$trackId", album.trim())
            .apply()
    }

    fun loadTrackCoverOverride(trackId: String): String? =
        prefs.getString("cover_override_$trackId", null)?.takeIf { it.isNotBlank() }

    fun saveTrackCoverOverride(trackId: String, coverUri: String?) {
        if (coverUri.isNullOrBlank()) {
            prefs.edit().remove("cover_override_$trackId").apply()
        } else {
            prefs.edit().putString("cover_override_$trackId", coverUri).apply()
        }
    }

    fun getPlayCount(trackId: String): Int =
        prefs.getInt("play_count_$trackId", 0)

    fun incrementPlayCount(trackId: String): Int {
        val next = getPlayCount(trackId) + 1
        prefs.edit().putInt("play_count_$trackId", next).apply()
        return next
    }

    fun loadHiddenOnlineIds(): Set<String> =
        prefs.getStringSet("hidden_online_ids", emptySet())?.toSet() ?: emptySet()

    fun addHiddenOnlineId(id: String) {
        val next = loadHiddenOnlineIds().toMutableSet().apply { add(id) }
        prefs.edit().putStringSet("hidden_online_ids", next).apply()
    }
}
