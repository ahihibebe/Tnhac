package com.tnhac.player.data

import android.content.Context
import android.os.Environment
import com.tnhac.player.model.LyricLine
import com.tnhac.player.model.Track
import java.io.File

object LrcParser {
    private val TIMESTAMP_REGEX = Regex("""\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?]""")

    fun parse(raw: String?): List<LyricLine> {
        if (raw.isNullOrBlank()) return emptyList()
        val timed = mutableListOf<LyricLine>()
        val untimed = mutableListOf<LyricLine>()

        raw.lineSequence().forEach { line ->
            val trimmed = line.trim()
            if (trimmed.isEmpty()) return@forEach

            val matches = TIMESTAMP_REGEX.findAll(trimmed).toList()
            if (matches.isNotEmpty()) {
                val textOnly = TIMESTAMP_REGEX.replace(trimmed, "").trim()
                if (textOnly.isEmpty()) return@forEach
                matches.forEach { m ->
                    val min = m.groupValues[1].toIntOrNull() ?: 0
                    val sec = m.groupValues[2].toIntOrNull() ?: 0
                    val fracStr = m.groupValues[3]
                    val frac = when (fracStr.length) {
                        0 -> 0.0
                        1 -> (fracStr.toIntOrNull() ?: 0) / 10.0
                        2 -> (fracStr.toIntOrNull() ?: 0) / 100.0
                        else -> (fracStr.take(3).toIntOrNull() ?: 0) / 1000.0
                    }
                    timed += LyricLine(timeSec = min * 60.0 + sec + frac, text = textOnly)
                }
            } else if (!trimmed.startsWith("[")) {
                untimed += LyricLine(timeSec = null, text = trimmed)
            }
        }

        return if (timed.isNotEmpty()) {
            timed.sortedBy { it.timeSec ?: 0.0 }
        } else {
            untimed
        }
    }

    fun findActiveLineIndex(lines: List<LyricLine>, positionSec: Double): Int {
        if (lines.isEmpty()) return -1
        var activeIdx = -1
        for (i in lines.indices) {
            val t = lines[i].timeSec ?: continue
            if (t <= positionSec + 0.15) {
                activeIdx = i
            } else {
                break
            }
        }
        return activeIdx
    }

    fun loadCompanionLrc(context: Context, settingsStore: SettingsStore, track: Track): String? {
        settingsStore.loadCustomLyrics(track.id)?.takeIf { it.isNotBlank() }?.let { return it }

        val candidates = mutableListOf<File>()
        val audioPath = track.filePath
        if (!audioPath.isNullOrBlank()) {
            val audioFile = File(audioPath)
            val baseName = audioFile.nameWithoutExtension
            audioFile.parentFile?.let { parent ->
                candidates += File(parent, "$baseName.lrc")
                candidates += File(parent, "$baseName.txt")
            }
        }

        val cleanFileBase = track.fileName.substringBeforeLast('.').trim()
        val cleanTitleArtist = "${track.artist} - ${track.title}".replace(Regex("""[\\/:*?"<>|]"""), "_").trim()
        val cleanTitle = track.title.replace(Regex("""[\\/:*?"<>|]"""), "_").trim()

        val lrcDirs = listOfNotNull(
            File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MUSIC), "tnhac"),
            File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "tnhac"),
            context.getExternalFilesDir("lyrics"),
        )
        for (dir in lrcDirs) {
            if (!dir.exists() || !dir.isDirectory) continue
            if (cleanFileBase.isNotEmpty()) candidates += File(dir, "$cleanFileBase.lrc")
            if (cleanTitleArtist.isNotEmpty()) candidates += File(dir, "$cleanTitleArtist.lrc")
            if (cleanTitle.isNotEmpty()) candidates += File(dir, "$cleanTitle.lrc")
        }

        for (file in candidates) {
            try {
                if (file.exists() && file.isFile && file.canRead() && file.length() in 1..2_000_000L) {
                    val content = file.readText(Charsets.UTF_8).trim()
                    if (content.isNotEmpty()) return content
                }
            } catch (_: Throwable) {
            }
        }
        return null
    }

    fun saveLrcToStorage(context: Context, settingsStore: SettingsStore, track: Track, content: String): Boolean {
        settingsStore.saveCustomLyrics(track.id, content)
        return try {
            val dir = context.getExternalFilesDir("lyrics") ?: return true
            if (!dir.exists()) dir.mkdirs()
            val safeName = (track.fileName.substringBeforeLast('.').ifBlank { track.title })
                .replace(Regex("""[\\/:*?"<>|]"""), "_")
            File(dir, "$safeName.lrc").writeText(content, Charsets.UTF_8)
            true
        } catch (_: Throwable) {
            true
        }
    }
}
