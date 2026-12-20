package com.tnhac.player.model

import androidx.compose.runtime.Immutable
import java.util.Locale

enum class TrackSource {
    OFFLINE,
    ONLINE,
}

enum class VisualizerMode(val id: String, val label: String) {
    BARS("bars", "Sóng cột"),
    WAVE("wave", "Sóng lượn"),
    DISC("disc", "Đĩa xoay"),
    COVER("cover", "Ảnh bìa"),
    LYRICS("lyrics", "Lời bài hát");

    companion object {
        fun fromId(id: String?): VisualizerMode =
            entries.firstOrNull { it.id == id } ?: BARS
    }
}

enum class RepeatMode(val id: String, val label: String) {
    ALL("all", "Lặp tất cả"),
    ONE("one", "Lặp 1 bài"),
    OFF("off", "Không lặp");

    fun next(): RepeatMode = when (this) {
        ALL -> ONE
        ONE -> OFF
        OFF -> ALL
    }

    companion object {
        fun fromId(id: String?): RepeatMode =
            entries.firstOrNull { it.id == id } ?: ALL
    }
}

enum class EqPreset(val id: String, val label: String, val gainsDb: List<Float>) {
    FLAT("flat", "Mặc định", listOf(0f, 0f, 0f, 0f, 0f)),
    WARM_BASS("warm", "Bass ấm", listOf(5.0f, 3.5f, 0.5f, -0.5f, 0.5f)),
    CRYSTAL("crystal", "Trong trẻo", listOf(-0.5f, 0.5f, 2.5f, 4.0f, 5.0f)),
    ACOUSTIC("acoustic", "Acoustic", listOf(2.5f, 1.5f, 2.0f, 3.0f, 2.5f)),
    VOCAL("vocal", "Giọng hát", listOf(-2.0f, 0.5f, 4.5f, 3.5f, 1.0f));

    companion object {
        fun fromId(id: String?): EqPreset = when (id) {
            "bass" -> WARM_BASS
            "pop", "rock", "jazz", "classical" -> CRYSTAL
            else -> entries.firstOrNull { it.id == id } ?: FLAT
        }
    }
}

enum class HapticStrength(val id: String, val label: String, val hint: String, val amplitude: Int) {
    GENTLE("gentle", "Nhẹ nhàng", "Êm nhẹ", 115),
    STANDARD("standard", "Tiêu chuẩn", "Cân bằng", 190),
    CRISP("crisp", "Gõ nhịp", "2 nhịp gọn", 220),
    STRONG("strong", "Mạnh mẽ", "Rõ lực", 255),
    HEARTBEAT("heartbeat", "Nhịp tim", "Nhấn nhịp", 215);

    companion object {
        fun fromId(id: String?): HapticStrength = when (id) {
            "soft" -> GENTLE
            "medium" -> STANDARD
            else -> entries.firstOrNull { it.id == id } ?: STANDARD
        }
    }
}

enum class PlayButtonStyle(val id: String, val label: String) {
    CAT_PAW("cat-paw", "Đệm chân mèo"),
    CLASSIC("classic", "Cổ điển");

    companion object {
        fun fromId(id: String?): PlayButtonStyle =
            entries.firstOrNull { it.id == id } ?: CAT_PAW
    }
}

enum class SeekbarStyle(val id: String, val label: String) {
    CAT_YARN("cat-yarn", "Mèo vờn len"),
    STAR_YARN("star-mario", "Cuộn len"),
    PANDA("ice-mario", "Gấu trúc lăn"),
    BIKE("luigi", "Cô gái đạp xe"),
    SNAIL("pixel-mario", "Ốc sên nhạc"),
    FIRE_MARIO("fire-mario", "Mario Lửa");

    companion object {
        fun fromId(id: String?): SeekbarStyle =
            entries.firstOrNull { it.id == id } ?: SNAIL
    }
}

enum class PlaylistScrollbarStyle(val id: String, val label: String) {
    CUTE_CAT("cute-cat", "Mèo đu dây"),
    YARN_ROLL("yarn-roll", "Cuộn len"),
    CAT_PAW("cat-paw", "Chân mèo"),
    MUSIC_CLOUD("music-cloud", "Mây nhạc"),
    MARIO("mario", "Nhân vật");

    companion object {
        fun fromId(id: String?): PlaylistScrollbarStyle =
            entries.firstOrNull { it.id == id } ?: CUTE_CAT
    }
}

enum class UiThemeColor(val id: String, val label: String, val swatchHex: Long) {
    AUTO("auto", "Tự động", 0xFFEC4899L),
    PINK("pink", "Hồng phấn", 0xFFEC4899L),
    SKY("sky", "Xanh dương", 0xFF0284C7L),
    VIOLET("violet", "Tím pastel", 0xFF7C3AEDL),
    EMERALD("emerald", "Xanh ngọc", 0xFF059669L),
    AMBER("amber", "Hổ phách", 0xFFD97706L),
    BLACK("black", "Đen", 0xFF18181BL),
    WHITE("white", "Trắng", 0xFFFFFFFFL);

    companion object {
        fun fromId(id: String?): UiThemeColor =
            entries.firstOrNull { it.id == id } ?: AUTO
    }
}

enum class OfflineSortBy(val id: String, val label: String) {
    NAME("name", "Theo tên"),
    MOST_PLAYED("mostPlayed", "Nghe nhiều");

    companion object {
        fun fromId(id: String?): OfflineSortBy =
            entries.firstOrNull { it.id == id } ?: NAME
    }
}

enum class FormatFilter(val id: String, val label: String) {
    ALL("all", "Tất cả"),
    HIRES("hires", "Hi-Res"),
    LOSSLESS("lossless", "Lossless"),
    FLAC("flac", "FLAC"),
    WAV("wav", "WAV"),
    MP3("mp3", "MP3"),
    M4A("m4a", "M4A / AAC"),
    OGG("ogg", "OGG"),
    K320("320", "320k"),
    K128("128", "128k"),
    FAVORITES("favorites", "Yêu thích");
}

@Immutable
data class Track(
    val id: String,
    val title: String,
    val artist: String,
    val album: String,
    val durationSec: Double,
    val streamUri: String,
    val coverUri: String? = null,
    val fileName: String = "",
    val fileSizeBytes: Long = 0L,
    val format: String = "MP3",
    val bitrateKbps: Int = 0,
    val sampleRateHz: Int = 0,
    val bitDepth: Int = 0,
    val isLossless: Boolean = false,
    val folderName: String = "",
    val source: TrackSource = TrackSource.OFFLINE,
    val filePath: String? = null,
    val lyrics: String? = null,
    val playCount: Int = 0,
) {
    val isHiFi: Boolean
        get() = isLossless || format.uppercase(Locale.ROOT) in setOf(
            "FLAC", "WAV", "ALAC", "AIFF", "AIF", "DSD", "DSF", "DFF", "WV", "APE"
        )

    val isHiRes: Boolean
        get() {
            if (!isHiFi) return false
            if (bitDepth >= 24 || sampleRateHz > 48_000) return true
            if (format.uppercase(Locale.ROOT) == "WAV" && estimatedBitrateKbps() >= 2000) return true
            return false
        }

    fun estimatedBitrateKbps(): Int {
        if (bitrateKbps > 0) return bitrateKbps
        if (durationSec > 0.0 && fileSizeBytes > 0L) {
            return ((fileSizeBytes * 8.0) / (durationSec * 1000.0)).toInt()
        }
        return 0
    }

    fun qualityBadge(): String {
        val parts = mutableListOf<String>()
        if (format.isNotBlank()) parts += format.uppercase(Locale.ROOT)
        if (bitDepth > 0 && sampleRateHz > 0) {
            val khz = if (sampleRateHz % 1000 == 0) {
                "${sampleRateHz / 1000}kHz"
            } else {
                String.format(Locale.US, "%.1fkHz", sampleRateHz / 1000.0)
            }
            parts += "${bitDepth}bit/$khz"
        } else if (sampleRateHz > 0) {
            val khz = if (sampleRateHz % 1000 == 0) {
                "${sampleRateHz / 1000}kHz"
            } else {
                String.format(Locale.US, "%.1fkHz", sampleRateHz / 1000.0)
            }
            parts += khz
        } else if (bitrateKbps > 0) {
            parts += "${bitrateKbps}k"
        }
        return parts.joinToString(" · ")
    }

    fun bitAndKhzShort(): String {
        if (bitDepth > 0 && sampleRateHz > 0) {
            val khz = if (sampleRateHz % 1000 == 0) {
                "${sampleRateHz / 1000}kHz"
            } else {
                String.format(Locale.US, "%.1fkHz", sampleRateHz / 1000.0)
            }
            return "${bitDepth}bit/$khz"
        }
        if (sampleRateHz > 0) {
            return if (sampleRateHz % 1000 == 0) "${sampleRateHz / 1000}kHz" else String.format(Locale.US, "%.1fkHz", sampleRateHz / 1000.0)
        }
        val kbps = estimatedBitrateKbps()
        return if (kbps > 0) "${kbps}k" else ""
    }

    fun matchesFilter(filter: FormatFilter, favoriteIds: Set<String>): Boolean {
        val fmt = format.uppercase(Locale.ROOT)
        return when (filter) {
            FormatFilter.ALL -> true
            FormatFilter.HIRES -> isHiRes
            FormatFilter.LOSSLESS -> isHiFi
            FormatFilter.FLAC -> fmt == "FLAC"
            FormatFilter.WAV -> fmt == "WAV"
            FormatFilter.MP3 -> fmt == "MP3"
            FormatFilter.M4A -> fmt in setOf("M4A", "AAC", "ALAC")
            FormatFilter.OGG -> fmt in setOf("OGG", "OPUS")
            FormatFilter.K320 -> !isHiFi && (estimatedBitrateKbps() >= 290 || fileName.contains("320") || title.contains("320"))
            FormatFilter.K128 -> !isHiFi && estimatedBitrateKbps() in 1..191
            FormatFilter.FAVORITES -> favoriteIds.contains(id)
        }
    }
}

@Immutable
data class LyricLine(
    val timeSec: Double?,
    val text: String,
)

@Immutable
data class AppearanceSettings(
    val visualizerMode: VisualizerMode = VisualizerMode.BARS,
    val barColorHex: Long = 0xFF0EA5E9L,
    val visualizerBarOpacity: Float = 0.72f,
    val uiThemeColor: UiThemeColor = UiThemeColor.AUTO,
    val playButtonStyle: PlayButtonStyle = PlayButtonStyle.CAT_PAW,
    val seekbarStyle: SeekbarStyle = SeekbarStyle.SNAIL,
    val playlistScrollbarStyle: PlaylistScrollbarStyle = PlaylistScrollbarStyle.CUTE_CAT,
    val wallpaperUri: String = "",
    val blurRadiusDp: Float = 10f,
    val whiteVeilOpacity: Float = 0.85f,
    val cardOpacity: Float = 0.92f,
    val barOpacity: Float = 0.92f,
    val miniBarGlassOpacity: Float = 0.24f,
    val glass3dEnabled: Boolean = true,
    val defaultCoverUri: String = "",
    val defaultCoverOpacity: Float = 1.0f,
    val defaultCoverScale: Float = 100f,
    val defaultCoverOffsetX: Float = 0f,
    val defaultCoverOffsetY: Float = 0f,
    val widgetSize: String = "medium",
    val widgetGlassOpacity: Float = 0.22f,
    val knittedWidgetEnabled: Boolean = true,
    val floatingGlassBallEnabled: Boolean = true,
    val buttonSoundsEnabled: Boolean = true,
    val hapticsEnabled: Boolean = true,
    val menuHapticEnabled: Boolean = true,
    val hapticStrength: HapticStrength = HapticStrength.STANDARD,
    val shakeToNextEnabled: Boolean = true,
    val marqueeLines: List<String> = DEFAULT_MARQUEE_LINES,
    val marqueeFileName: String = "",
    val eqPreset: EqPreset = EqPreset.FLAT,
)

val DEFAULT_MARQUEE_LINES = listOf(
    "Chúc các thầy nghe nhạc vui vẻ sinh đẻ nhiều",
)

@Immutable
data class SleepTimerUiState(
    val active: Boolean = false,
    val remainingLabel: String = "",
    val remainingTracks: Int? = null,
    val targetEpochMs: Long? = null,
    val isClockTimer: Boolean = false,
    val targetTimeLabel: String = "",
    val isTomorrow: Boolean = false,
)
