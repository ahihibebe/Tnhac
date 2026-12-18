package com.tnhac.player.data

import com.tnhac.player.model.Track
import com.tnhac.player.model.TrackSource
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import kotlin.math.abs
import kotlin.math.roundToInt

data class OnlineLyricsResult(
    val lyrics: String,
    val synced: Boolean,
    val matchedTitle: String? = null,
    val matchedArtist: String? = null,
)

object OnlineMusicRepository {
    private val GENERIC_ARTIST_REGEX = Regex(
        "^(nhạc trên máy|nghệ sĩ chưa rõ|nghệ sĩ chưa xác định|nghệ sĩ|không rõ|unknown|unknown artist|various artists|tnhac|thư mục download|thư mục nhạc|thiết bị android|bộ nhớ điện thoại)$",
        RegexOption.IGNORE_CASE,
    )
    private val EXT_NOISE_REGEX = Regex("\\.(mp3|flac|wav|m4a|ogg|aac|alac|opus|webm)$", RegexOption.IGNORE_CASE)
    private val PAREN_NOISE_REGEX = Regex("\\((?:official\\s*(?:mv|video|audio|lyric(?:s)?)|mv|lyric(?:s)?|audio|hd|hq|320kbps|128kbps|lossless|hi-res)\\)", RegexOption.IGNORE_CASE)
    private val BRACKET_NOISE_REGEX = Regex("\\[(?:official\\s*(?:mv|video|audio|lyric(?:s)?)|mv|lyric(?:s)?|audio|hd|hq|320kbps|128kbps|lossless|hi-res)\\]", RegexOption.IGNORE_CASE)
    private val ARTIST_BRACKET_REGEX = Regex("\\[[^\\]]*\\]|\\([^)]*\\)")

    fun cleanTitleAndArtistForSearch(
        rawTitle: String?,
        rawArtist: String?,
        fileName: String?,
    ): Pair<String, String> {
        var title = rawTitle?.trim().orEmpty()
        var artist = rawArtist?.trim().orEmpty()

        if (title.isEmpty() && !fileName.isNullOrBlank()) {
            title = fileName.replace(Regex("\\.[^.]+$"), "").trim()
        }

        title = title
            .replace(EXT_NOISE_REGEX, "")
            .replace(PAREN_NOISE_REGEX, " ")
            .replace(BRACKET_NOISE_REGEX, " ")
            .replace(Regex("[_]+"), " ")
            .replace(Regex("\\s+"), " ")
            .trim()

        if (artist.isEmpty() || GENERIC_ARTIST_REGEX.matches(artist)) {
            val parts = title.split(" - ")
            if (parts.size >= 2) {
                artist = parts[0].trim()
                title = parts.drop(1).joinToString(" - ").trim()
            } else {
                artist = ""
            }
        } else {
            artist = artist
                .replace(ARTIST_BRACKET_REGEX, " ")
                .replace(Regex("\\s+"), " ")
                .trim()
        }

        return title to artist
    }

    suspend fun searchOnlineLyrics(
        rawTitle: String,
        rawArtist: String,
        durationSec: Double,
        fileName: String = "",
        serverBaseUrl: String = "",
    ): Result<OnlineLyricsResult> = withContext(Dispatchers.IO) {
        val (title, artist) = cleanTitleAndArtistForSearch(rawTitle, rawArtist, fileName)
        if (title.isBlank()) {
            return@withContext Result.failure(IllegalArgumentException("Cần có tên bài hát để tìm lời online."))
        }

        var networkAttempted = false

        try {
            networkAttempted = true
            if (artist.isNotBlank()) {
                val encTitle = URLEncoder.encode(title, "UTF-8")
                val encArtist = URLEncoder.encode(artist, "UTF-8")
                val durPart = if (durationSec > 5.0 && !durationSec.isNaN()) "&duration=${durationSec.roundToInt()}" else ""
                val getUrl = "https://lrclib.net/api/get?track_name=$encTitle&artist_name=$encArtist$durPart"
                val getJson = fetchHttpString(getUrl)
                if (getJson != null) {
                    val obj = runCatching { JSONObject(getJson) }.getOrNull()
                    if (obj != null) {
                        val picked = pickBestLrcLibItem(listOf(obj), durationSec)
                        if (picked != null && picked.synced) {
                            return@withContext Result.success(picked)
                        }
                        if (picked != null) {
                            val sUrl = "https://lrclib.net/api/search?q=${URLEncoder.encode("$artist $title", "UTF-8")}"
                            val sBody = fetchHttpString(sUrl)
                            val sList = sBody?.let { parseJsonObjectArray(it) }.orEmpty()
                            val searched = pickBestLrcLibItem(sList, durationSec)
                            if (searched != null && searched.synced) {
                                return@withContext Result.success(searched)
                            }
                            return@withContext Result.success(picked)
                        }
                    }
                }
            }

            val queries = linkedSetOf<String>()
            if (artist.isNotBlank()) queries += "$artist $title"
            queries += title

            var bestPlain: OnlineLyricsResult? = null
            for (q in queries) {
                val sUrl = "https://lrclib.net/api/search?q=${URLEncoder.encode(q, "UTF-8")}"
                val body = fetchHttpString(sUrl) ?: continue
                val picked = pickBestLrcLibItem(parseJsonObjectArray(body), durationSec)
                if (picked != null && picked.synced) {
                    return@withContext Result.success(picked)
                }
                if (picked != null && bestPlain == null) {
                    bestPlain = picked
                }
            }
            if (bestPlain != null) {
                return@withContext Result.success(bestPlain)
            }
        } catch (_: Throwable) {
        }

        val cleanBase = serverBaseUrl.trim().trimEnd('/')
        if (cleanBase.isNotEmpty()) {
            runCatching {
                val durQ = if (durationSec > 0.0) "&duration=${durationSec.roundToInt()}" else ""
                val artQ = if (artist.isNotBlank()) "&artist=${URLEncoder.encode(artist, "UTF-8")}" else ""
                val proxyUrl = "$cleanBase/api/lyrics/search?title=${URLEncoder.encode(title, "UTF-8")}$artQ$durQ"
                val body = fetchHttpString(proxyUrl)
                if (body != null) {
                    val obj = JSONObject(body)
                    val lyr = obj.optString("lyrics", "").trim()
                    if (obj.optBoolean("found", false) && lyr.isNotEmpty()) {
                        return@withContext Result.success(
                            OnlineLyricsResult(
                                lyrics = lyr,
                                synced = obj.optBoolean("synced", false),
                                matchedTitle = obj.optString("matchedTitle", "").takeIf { it.isNotBlank() },
                                matchedArtist = obj.optString("matchedArtist", "").takeIf { it.isNotBlank() },
                            )
                        )
                    }
                }
            }
        }

        Result.failure(
            RuntimeException(
                if (networkAttempted) {
                    "Không tìm thấy lời phù hợp. Bạn có thể sửa tên bài hoặc ca sĩ rồi tìm lại."
                } else {
                    "Không thể kết nối mạng để tìm lời bài hát."
                }
            )
        )
    }

    private fun parseJsonObjectArray(raw: String): List<JSONObject> {
        val arr = runCatching { JSONArray(raw) }.getOrNull() ?: return emptyList()
        val list = ArrayList<JSONObject>(arr.length())
        for (i in 0 until arr.length()) {
            arr.optJSONObject(i)?.let { list += it }
        }
        return list
    }

    private fun pickBestLrcLibItem(items: List<JSONObject>, targetDurationSec: Double): OnlineLyricsResult? {
        if (items.isEmpty()) return null
        val synced = items.filter { it.optString("syncedLyrics", "").isNotBlank() }
        val pool = synced.ifEmpty { items.filter { it.optString("plainLyrics", "").isNotBlank() } }
        if (pool.isEmpty()) return null

        var chosen = pool.first()
        if (targetDurationSec > 5.0 && !targetDurationSec.isNaN()) {
            var bestDiff = Double.MAX_VALUE
            for (cand in pool) {
                val d = cand.optDouble("duration", 0.0)
                val diff = if (d > 0.0) abs(d - targetDurationSec) else 9999.0
                if (diff < bestDiff) {
                    bestDiff = diff
                    chosen = cand
                }
            }
        }

        val syncedTxt = chosen.optString("syncedLyrics", "").trim()
        val plainTxt = chosen.optString("plainLyrics", "").trim()
        val content = syncedTxt.ifEmpty { plainTxt }
        if (content.isEmpty()) return null

        return OnlineLyricsResult(
            lyrics = content,
            synced = syncedTxt.isNotEmpty(),
            matchedTitle = chosen.optString("trackName", "").takeIf { it.isNotBlank() },
            matchedArtist = chosen.optString("artistName", "").takeIf { it.isNotBlank() },
        )
    }

    private fun fetchHttpString(urlString: String): String? {
        var conn: HttpURLConnection? = null
        return try {
            conn = (URL(urlString).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 6500
                readTimeout = 7000
                setRequestProperty("Accept", "application/json")
                setRequestProperty("User-Agent", "TNhac-Android/1.68")
            }
            if (conn.responseCode in 200..299) {
                conn.inputStream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }
            } else null
        } catch (_: Throwable) {
            null
        } finally {
            conn?.disconnect()
        }
    }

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
