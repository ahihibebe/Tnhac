package com.tnhac.player.model

import androidx.compose.runtime.Immutable

enum class TrackSource {
    OFFLINE,
    ONLINE,
}

enum class VisualizerMode(val id: String, val label: String) {
    COVER("cover", "Ảnh bìa"),
    BARS("bars", "Sóng cột"),
    WAVE("wave", "Sóng lượn"),
    DISC("disc", "Đĩa xoay");

    companion object {
        fun fromId(id: String?): VisualizerMode =
            entries.firstOrNull { it.id == id } ?: WAVE
    }
}

enum class RepeatMode(val id: String, val label: String) {
    ALL("all", "Lặp danh sách"),
    ONE("one", "Lặp 1 bài"),
    OFF("off", "Phát một lượt");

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
    FLAT("flat", "Phẳng", listOf(0f, 0f, 0f, 0f, 0f)),
    POP("pop", "Pop", listOf(1.5f, 3.0f, 4.0f, 2.0f, -1.0f)),
    ROCK("rock", "Rock", listOf(4.5f, 2.5f, -1.0f, 3.0f, 4.5f)),
    BASS("bass", "Siêu trầm", listOf(6.0f, 4.0f, 0.5f, 0f, 1.0f)),
    VOCAL("vocal", "Giọng hát", listOf(-2.0f, 0.5f, 4.0f, 3.5f, 1.0f)),
    JAZZ("jazz", "Jazz", listOf(2.5f, 1.0f, -1.5f, 2.5f, 3.5f)),
    CLASSICAL("classical", "Cổ điển", listOf(3.0f, 2.0f, -1.0f, 2.5f, 4.0f));

    companion object {
        fun fromId(id: String?): EqPreset =
            entries.firstOrNull { it.id == id } ?: FLAT
    }
}

enum class HapticStrength(val id: String, val label: String, val amplitude: Int, val durationMs: Long) {
    SOFT("soft", "Nhẹ", 110, 14L),
    MEDIUM("medium", "Vừa", 185, 22L),
    STRONG("strong", "Mạnh", 255, 32L);

    companion object {
        fun fromId(id: String?): HapticStrength =
            entries.firstOrNull { it.id == id } ?: MEDIUM
    }
}

enum class FormatFilter(val id: String, val label: String) {
    ALL("all", "Tất cả"),
    FLAC("flac", "FLAC"),
    WAV("wav", "WAV"),
    MP3("mp3", "MP3"),
    M4A("m4a", "M4A"),
    OGG("ogg", "OGG"),
    HIRES("hires", "Hi-Res"),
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
) {
    val isHiRes: Boolean
        get() = sampleRateHz > 48_000 || bitDepth > 16 || (isLossless && format.equals("FLAC", true))

    fun qualityBadge(): String {
        val parts = mutableListOf<String>()
        if (format.isNotBlank()) parts += format.uppercase()
        if (bitDepth > 0 && sampleRateHz > 0) {
            val khz = if (sampleRateHz % 1000 == 0) {
                "${sampleRateHz / 1000}kHz"
            } else {
                String.format(java.util.Locale.US, "%.1fkHz", sampleRateHz / 1000.0)
            }
            parts += "${bitDepth}bit/$khz"
        } else if (sampleRateHz > 0) {
            val khz = if (sampleRateHz % 1000 == 0) {
                "${sampleRateHz / 1000}kHz"
            } else {
                String.format(java.util.Locale.US, "%.1fkHz", sampleRateHz / 1000.0)
            }
            parts += khz
        } else if (bitrateKbps > 0) {
            parts += "${bitrateKbps}kbps"
        }
        return parts.joinToString(" · ")
    }
}

@Immutable
data class LyricLine(
    val timeSec: Double?,
    val text: String,
)

@Immutable
data class AppearanceSettings(
    val visualizerMode: VisualizerMode = VisualizerMode.WAVE,
    val barColorHex: Long = 0xFF0EA5E9L,
    val themeColorHex: Long = 0xFF0EA5E9L,
    val wallpaperUri: String = "",
    val blurRadiusDp: Float = 10f,
    val whiteVeilOpacity: Float = 0.72f,
    val cardOpacity: Float = 0.86f,
    val hapticsEnabled: Boolean = true,
    val hapticStrength: HapticStrength = HapticStrength.MEDIUM,
    val eqPreset: EqPreset = EqPreset.FLAT,
)

@Immutable
data class SleepTimerUiState(
    val active: Boolean = false,
    val remainingLabel: String = "",
    val remainingTracks: Int? = null,
    val targetEpochMs: Long? = null,
)
