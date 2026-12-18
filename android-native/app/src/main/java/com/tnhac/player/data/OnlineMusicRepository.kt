package com.tnhac.player.data

import com.tnhac.player.model.Track
import com.tnhac.player.model.TrackSource
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

object OnlineMusicRepository {
    suspend fun fetchTracks(serverBaseUrl: String): Result<List<Track>> = withContext(Dispatchers.IO) {
        val cleanBase = serverBaseUrl.trim().trimEnd('/')
        if (cleanBase.isEmpty()) {
            return@withContext Result.failure(IllegalArgumentException("Chưa cấu hình địa chỉ máy chủ."))
        }
        var conn: HttpURLConnection? = null
        try {
            val url = URL("$cleanBase/api/tracks")
            conn = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 5000
                readTimeout = 8000
                setRequestProperty("Accept", "application/json")
            }
            val code = conn.responseCode
            val body = (if (code in 200..299) conn.inputStream else conn.errorStream)
                ?.bufferedReader(Charsets.UTF_8)
                ?.use { it.readText() }
                .orEmpty()
            if (code !in 200..299) {
                return@withContext Result.failure(RuntimeException("Máy chủ trả về mã $code"))
            }

            val root = JSONObject(body)
            val arr = root.optJSONArray("tracks") ?: return@withContext Result.success(emptyList())
            val out = ArrayList<Track>(arr.length())
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                val id = obj.optString("id").trim()
                if (id.isEmpty()) continue
                val encodedId = URLEncoder.encode(id, "UTF-8")
                val rawCover = obj.optString("coverUrl", "").trim()
                val coverUri = when {
                    rawCover.startsWith("http://") || rawCover.startsWith("https://") -> rawCover
                    rawCover.startsWith("/") -> "$cleanBase$rawCover"
                    else -> "$cleanBase/api/tracks/$encodedId/cover"
                }
                val format = obj.optString("format", "MP3").uppercase()
                out += Track(
                    id = id,
                    title = obj.optString("title", "Bài hát").ifBlank { "Bài hát" },
                    artist = obj.optString("artist", "Nghệ sĩ").ifBlank { "Nghệ sĩ" },
                    album = obj.optString("album", "Kho nhạc Online").ifBlank { "Kho nhạc Online" },
                    durationSec = obj.optDouble("duration", 0.0).takeIf { !it.isNaN() } ?: 0.0,
                    streamUri = "$cleanBase/api/tracks/$encodedId/stream",
                    coverUri = coverUri,
                    fileName = obj.optString("fileName", ""),
                    fileSizeBytes = obj.optLong("fileSize", 0L),
                    format = format,
                    bitrateKbps = obj.optInt("bitrateKbps", 0),
                    sampleRateHz = obj.optInt("sampleRate", 0),
                    bitDepth = obj.optInt("bitDepth", 0),
                    isLossless = obj.optBoolean("isLossless", format in setOf("FLAC", "WAV", "ALAC", "AIFF")),
                    folderName = "Online",
                    source = TrackSource.ONLINE,
                    lyrics = obj.optString("lyrics", "").takeIf { it.isNotBlank() },
                )
            }
            Result.success(out)
        } catch (t: Throwable) {
            Result.failure(t)
        } finally {
            conn?.disconnect()
        }
    }
}
