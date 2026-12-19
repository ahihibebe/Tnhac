package com.tnhac.player.data

import android.content.ContentUris
import android.content.Context
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import androidx.documentfile.provider.DocumentFile
import com.tnhac.player.model.Track
import com.tnhac.player.model.TrackSource
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.util.Locale

object OfflineMusicRepository {
    private val AUDIO_EXTENSIONS = setOf("mp3", "flac", "wav", "m4a", "aac", "ogg", "opus", "alac", "aiff", "wma")

    suspend fun scanMediaStore(context: Context): List<Track> = withContext(Dispatchers.IO) {
        val result = mutableListOf<Track>()
        val resolver = context.contentResolver
        val collection = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            MediaStore.Audio.Media.getContentUri(MediaStore.VOLUME_EXTERNAL)
        } else {
            MediaStore.Audio.Media.EXTERNAL_CONTENT_URI
        }

        val projection = buildList {
            add(MediaStore.Audio.Media._ID)
            add(MediaStore.Audio.Media.TITLE)
            add(MediaStore.Audio.Media.ARTIST)
            add(MediaStore.Audio.Media.ALBUM)
            add(MediaStore.Audio.Media.ALBUM_ID)
            add(MediaStore.Audio.Media.DURATION)
            add(MediaStore.Audio.Media.SIZE)
            add(MediaStore.Audio.Media.DISPLAY_NAME)
            add(MediaStore.Audio.Media.MIME_TYPE)
            add(MediaStore.Audio.Media.IS_MUSIC)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                add(MediaStore.Audio.Media.RELATIVE_PATH)
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                add(MediaStore.Audio.Media.BITRATE)
            }
            @Suppress("DEPRECATION")
            add(MediaStore.Audio.Media.DATA)
        }.toTypedArray()

        val selection = "${MediaStore.Audio.Media.DURATION} > 2000"
        val sortOrder = "${MediaStore.Audio.Media.DATE_MODIFIED} DESC"

        try {
            resolver.query(collection, projection, selection, null, sortOrder)?.use { cursor ->
                val idCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media._ID)
                val titleCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.TITLE)
                val artistCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.ARTIST)
                val albumCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.ALBUM)
                val albumIdCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.ALBUM_ID)
                val durCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.DURATION)
                val sizeCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.SIZE)
                val nameCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.DISPLAY_NAME)
                val mimeCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.MIME_TYPE)
                val isMusicCol = cursor.getColumnIndex(MediaStore.Audio.Media.IS_MUSIC)
                val relPathCol = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    cursor.getColumnIndex(MediaStore.Audio.Media.RELATIVE_PATH)
                } else -1
                val bitrateCol = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    cursor.getColumnIndex(MediaStore.Audio.Media.BITRATE)
                } else -1
                @Suppress("DEPRECATION")
                val dataCol = cursor.getColumnIndex(MediaStore.Audio.Media.DATA)

                while (cursor.moveToNext()) {
                    val id = cursor.getLong(idCol)
                    val displayName = cursor.getString(nameCol) ?: ""
                    val ext = displayName.substringAfterLast('.', "").lowercase(Locale.ROOT)
                    val isMusic = if (isMusicCol >= 0) cursor.getInt(isMusicCol) != 0 else true
                    if (!isMusic && ext !in AUDIO_EXTENSIONS) continue

                    val sizeBytes = cursor.getLong(sizeCol)
                    if (sizeBytes < 8_192L) continue

                    val contentUri = ContentUris.withAppendedId(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, id)
                    val albumId = cursor.getLong(albumIdCol)
                    val albumArtUri = if (albumId > 0L) {
                        ContentUris.withAppendedId(Uri.parse("content://media/external/audio/albumart"), albumId).toString()
                    } else null

                    val rawTitle = cursor.getString(titleCol)?.trim().orEmpty()
                    val title = if (rawTitle.isNotEmpty() && rawTitle != "<unknown>") {
                        rawTitle
                    } else {
                        displayName.substringBeforeLast('.').ifBlank { "Bài hát" }
                    }

                    val rawArtist = cursor.getString(artistCol)?.trim().orEmpty()
                    val artist = if (rawArtist.isNotEmpty() && rawArtist != "<unknown>") rawArtist else "Nghệ sĩ"

                    val rawAlbum = cursor.getString(albumCol)?.trim().orEmpty()
                    val album = if (rawAlbum.isNotEmpty() && rawAlbum != "<unknown>") rawAlbum else "Thư viện máy"

                    val durMs = cursor.getLong(durCol)
                    val mime = cursor.getString(mimeCol) ?: ""
                    val format = detectFormat(displayName, mime)
                    val relPath = if (relPathCol >= 0) cursor.getString(relPathCol) ?: "" else ""
                    val filePath = if (dataCol >= 0) cursor.getString(dataCol) else null
                    val folderName = relPath.trim('/').substringAfterLast('/', "").ifBlank {
                        filePath?.substringBeforeLast('/')?.substringAfterLast('/') ?: "Download"
                    }
                    val rawBitrate = if (bitrateCol >= 0) cursor.getInt(bitrateCol) else 0
                    val bitrateKbps = if (rawBitrate > 0) rawBitrate / 1000 else {
                        if (durMs > 0L) ((sizeBytes * 8L) / durMs).toInt() else 0
                    }

                    result += Track(
                        id = "ms_$id",
                        title = title,
                        artist = artist,
                        album = album,
                        durationSec = durMs / 1000.0,
                        streamUri = contentUri.toString(),
                        coverUri = albumArtUri,
                        fileName = displayName.ifBlank { "$title.${format.lowercase(Locale.ROOT)}" },
                        fileSizeBytes = sizeBytes,
                        format = format,
                        bitrateKbps = bitrateKbps,
                        sampleRateHz = if (format in setOf("FLAC", "WAV", "AIFF")) 44100 else 0,
                        bitDepth = if (format in setOf("FLAC", "WAV", "AIFF")) 16 else 0,
                        isLossless = format in setOf("FLAC", "WAV", "ALAC", "AIFF"),
                        folderName = folderName,
                        source = TrackSource.OFFLINE,
                        filePath = filePath,
                    )
                }
            }
        } catch (_: Throwable) {
        }
        result
    }

    suspend fun scanFolderTree(context: Context, treeUri: Uri): List<Track> = withContext(Dispatchers.IO) {
        val root = DocumentFile.fromTreeUri(context, treeUri) ?: return@withContext emptyList()
        val files = mutableListOf<Pair<DocumentFile, String>>()

        fun walk(dir: DocumentFile, folderLabel: String) {
            if (files.size >= 1500) return
            dir.listFiles().forEach { child ->
                if (child.isDirectory) {
                    walk(child, child.name ?: folderLabel)
                } else if (child.isFile) {
                    val name = child.name ?: return@forEach
                    val ext = name.substringAfterLast('.', "").lowercase(Locale.ROOT)
                    if (ext in AUDIO_EXTENSIONS && child.length() >= 8_192L) {
                        files += child to folderLabel
                    }
                }
            }
        }
        walk(root, root.name ?: "Thư mục đã chọn")

        files.mapNotNull { (doc, folderLabel) ->
            val name = doc.name ?: return@mapNotNull null
            val mime = doc.type ?: ""
            val format = detectFormat(name, mime)
            var title = name.substringBeforeLast('.').ifBlank { "Bài hát" }
            var artist = "Nghệ sĩ"
            var album = folderLabel
            var durationSec = 0.0
            var bitrateKbps = 0

            val mmr = MediaMetadataRetriever()
            try {
                mmr.setDataSource(context, doc.uri)
                mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_TITLE)
                    ?.trim()?.takeIf { it.isNotEmpty() }?.let { title = it }
                mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ARTIST)
                    ?.trim()?.takeIf { it.isNotEmpty() }?.let { artist = it }
                mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ALBUM)
                    ?.trim()?.takeIf { it.isNotEmpty() }?.let { album = it }
                mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)
                    ?.toLongOrNull()?.let { durationSec = it / 1000.0 }
                mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_BITRATE)
                    ?.toIntOrNull()?.let { bitrateKbps = it / 1000 }
            } catch (_: Throwable) {
            } finally {
                try {
                    mmr.release()
                } catch (_: Throwable) {
                }
            }

            Track(
                id = "doc_${doc.uri.toString().hashCode()}",
                title = title,
                artist = artist,
                album = album,
                durationSec = durationSec,
                streamUri = doc.uri.toString(),
                coverUri = null,
                fileName = name,
                fileSizeBytes = doc.length(),
                format = format,
                bitrateKbps = bitrateKbps,
                sampleRateHz = if (format in setOf("FLAC", "WAV", "AIFF")) 44100 else 0,
                bitDepth = if (format in setOf("FLAC", "WAV", "AIFF")) 16 else 0,
                isLossless = format in setOf("FLAC", "WAV", "ALAC", "AIFF"),
                folderName = folderLabel,
                source = TrackSource.OFFLINE,
            )
        }
    }

    suspend fun probeAudioSpec(context: Context, track: Track): Track = withContext(Dispatchers.IO) {
        if (track.source != TrackSource.OFFLINE) return@withContext track

        // 1) Ultra-fast binary header probe for FLAC / WAV / AIFF (sub-millisecond per file)
        val fmtUpper = track.format.uppercase(Locale.ROOT)
        if (fmtUpper in setOf("FLAC", "WAV", "AIFF", "AIF")) {
            val headerSpec = readLosslessHeaderSpec(context, Uri.parse(track.streamUri))
            if (headerSpec != null) {
                val (sr, bd) = headerSpec
                if (sr > 0 || bd > 0) {
                    return@withContext track.copy(
                        sampleRateHz = if (sr > 0) sr else track.sampleRateHz,
                        bitDepth = if (bd > 0) bd else track.bitDepth,
                        isLossless = true,
                    )
                }
            }
        }

        // 2) Fallback to MediaExtractor for ALAC / MP3 / M4A / other containers
        val extractor = MediaExtractor()
        try {
            extractor.setDataSource(context, Uri.parse(track.streamUri), null)
            for (i in 0 until extractor.trackCount) {
                val fmt = extractor.getTrackFormat(i)
                val mime = fmt.getString(MediaFormat.KEY_MIME) ?: ""
                if (mime.startsWith("audio/")) {
                    val sampleRate = if (fmt.containsKey(MediaFormat.KEY_SAMPLE_RATE)) {
                        fmt.getInteger(MediaFormat.KEY_SAMPLE_RATE)
                    } else track.sampleRateHz
                    val bitDepth = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && fmt.containsKey("bits-per-sample")) {
                        fmt.getInteger("bits-per-sample")
                    } else if (fmt.containsKey(MediaFormat.KEY_PCM_ENCODING)) {
                        val pcmEnc = fmt.getInteger(MediaFormat.KEY_PCM_ENCODING)
                        when {
                            Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
                                pcmEnc == android.media.AudioFormat.ENCODING_PCM_24BIT_PACKED -> 24
                            Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
                                pcmEnc == android.media.AudioFormat.ENCODING_PCM_32BIT -> 32
                            pcmEnc == android.media.AudioFormat.ENCODING_PCM_FLOAT -> 32
                            else -> 16
                        }
                    } else track.bitDepth
                    val bitrate = if (fmt.containsKey(MediaFormat.KEY_BIT_RATE)) {
                        fmt.getInteger(MediaFormat.KEY_BIT_RATE) / 1000
                    } else track.bitrateKbps
                    val isLosslessMime = mime.contains("flac", true) ||
                        mime.contains("alac", true) ||
                        mime.contains("raw", true) ||
                        mime.contains("wav", true)
                    return@withContext track.copy(
                        sampleRateHz = sampleRate,
                        bitDepth = bitDepth,
                        bitrateKbps = if (bitrate > 0) bitrate else track.bitrateKbps,
                        isLossless = track.isLossless || isLosslessMime,
                    )
                }
            }
        } catch (_: Throwable) {
        } finally {
            try {
                extractor.release()
            } catch (_: Throwable) {
            }
        }
        track
    }

    private fun readLosslessHeaderSpec(context: Context, uri: Uri): Pair<Int, Int>? {
        return try {
            context.contentResolver.openInputStream(uri)?.use { stream ->
                val buf = ByteArray(4096)
                var total = 0
                while (total < buf.size) {
                    val n = stream.read(buf, total, buf.size - total)
                    if (n <= 0) break
                    total += n
                }
                if (total < 26) return null

                // FLAC: "fLaC" + metadata block header + STREAMINFO (bytes 18..25 hold sampleRate & bitDepth)
                if (buf[0] == 'f'.code.toByte() &&
                    buf[1] == 'L'.code.toByte() &&
                    buf[2] == 'a'.code.toByte() &&
                    buf[3] == 'C'.code.toByte()
                ) {
                    val blockType = buf[4].toInt() and 0x7F
                    if (blockType == 0 && total >= 26) {
                        val b18 = buf[18].toInt() and 0xFF
                        val b19 = buf[19].toInt() and 0xFF
                        val b20 = buf[20].toInt() and 0xFF
                        val b21 = buf[21].toInt() and 0xFF
                        val sampleRate = (b18 shl 12) or (b19 shl 4) or (b20 ushr 4)
                        val bitDepth = (((b20 and 0x01) shl 4) or (b21 ushr 4)) + 1
                        if (sampleRate in 8_000..768_000 && bitDepth in 8..32) {
                            return sampleRate to bitDepth
                        }
                    }
                }

                // WAV: "RIFF"...."WAVE" + "fmt " chunk
                if (total >= 44 &&
                    buf[0] == 'R'.code.toByte() && buf[1] == 'I'.code.toByte() &&
                    buf[2] == 'F'.code.toByte() && buf[3] == 'F'.code.toByte() &&
                    buf[8] == 'W'.code.toByte() && buf[9] == 'A'.code.toByte() &&
                    buf[10] == 'V'.code.toByte() && buf[11] == 'E'.code.toByte()
                ) {
                    var offset = 12
                    while (offset + 8 <= total) {
                        val c0 = buf[offset].toInt().toChar()
                        val c1 = buf[offset + 1].toInt().toChar()
                        val c2 = buf[offset + 2].toInt().toChar()
                        val c3 = buf[offset + 3].toInt().toChar()
                        val chunkSize = (buf[offset + 4].toInt() and 0xFF) or
                            ((buf[offset + 5].toInt() and 0xFF) shl 8) or
                            ((buf[offset + 6].toInt() and 0xFF) shl 16) or
                            ((buf[offset + 7].toInt() and 0xFF) shl 24)
                        if (c0 == 'f' && c1 == 'm' && c2 == 't' && c3 == ' ' && offset + 24 <= total) {
                            val sr = (buf[offset + 12].toInt() and 0xFF) or
                                ((buf[offset + 13].toInt() and 0xFF) shl 8) or
                                ((buf[offset + 14].toInt() and 0xFF) shl 16) or
                                ((buf[offset + 15].toInt() and 0xFF) shl 24)
                            val bd = (buf[offset + 22].toInt() and 0xFF) or
                                ((buf[offset + 23].toInt() and 0xFF) shl 8)
                            if (sr in 8_000..768_000 && bd in 8..64) {
                                return sr to bd
                            }
                            break
                        }
                        val next = offset + 8 + chunkSize + (chunkSize and 1)
                        if (next <= offset || next >= total) break
                        offset = next
                    }
                }

                // AIFF / AIFC: "FORM"...."AIFF" + "COMM" chunk
                if (total >= 38 &&
                    buf[0] == 'F'.code.toByte() && buf[1] == 'O'.code.toByte() &&
                    buf[2] == 'R'.code.toByte() && buf[3] == 'M'.code.toByte() &&
                    buf[8] == 'A'.code.toByte() && buf[9] == 'I'.code.toByte() &&
                    buf[10] == 'F'.code.toByte() &&
                    (buf[11] == 'F'.code.toByte() || buf[11] == 'C'.code.toByte())
                ) {
                    var offset = 12
                    while (offset + 8 <= total) {
                        val c0 = buf[offset].toInt().toChar()
                        val c1 = buf[offset + 1].toInt().toChar()
                        val c2 = buf[offset + 2].toInt().toChar()
                        val c3 = buf[offset + 3].toInt().toChar()
                        val chunkSize = ((buf[offset + 4].toInt() and 0xFF) shl 24) or
                            ((buf[offset + 5].toInt() and 0xFF) shl 16) or
                            ((buf[offset + 6].toInt() and 0xFF) shl 8) or
                            (buf[offset + 7].toInt() and 0xFF)
                        if (c0 == 'C' && c1 == 'O' && c2 == 'M' && c3 == 'M' && offset + 26 <= total) {
                            val bd = ((buf[offset + 14].toInt() and 0xFF) shl 8) or
                                (buf[offset + 15].toInt() and 0xFF)
                            val exp = ((buf[offset + 16].toInt() and 0x7F) shl 8) or
                                (buf[offset + 17].toInt() and 0xFF)
                            val mant = ((buf[offset + 18].toLong() and 0xFFL) shl 24) or
                                ((buf[offset + 19].toLong() and 0xFFL) shl 16) or
                                ((buf[offset + 20].toLong() and 0xFFL) shl 8) or
                                (buf[offset + 21].toLong() and 0xFFL)
                            val shift = 16383 + 31 - exp
                            val sr = if (shift in 0..31) (mant ushr shift).toInt() else 0
                            if (sr in 8_000..768_000 && bd in 8..64) {
                                return sr to bd
                            }
                            break
                        }
                        val next = offset + 8 + chunkSize + (chunkSize and 1)
                        if (next <= offset || next >= total) break
                        offset = next
                    }
                }
                null
            }
        } catch (_: Throwable) {
            null
        }
    }

    private fun detectFormat(fileName: String, mimeType: String): String {
        val ext = fileName.substringAfterLast('.', "").uppercase(Locale.ROOT)
        if (ext in setOf("FLAC", "WAV", "MP3", "M4A", "AAC", "OGG", "OPUS", "ALAC", "AIFF", "AIF", "DSD", "DSF", "DFF", "WV", "APE", "WMA")) {
            return ext
        }
        return when {
            mimeType.contains("flac", true) -> "FLAC"
            mimeType.contains("wav", true) -> "WAV"
            mimeType.contains("aiff", true) -> "AIFF"
            mimeType.contains("alac", true) -> "ALAC"
            mimeType.contains("mp4", true) || mimeType.contains("m4a", true) || mimeType.contains("aac", true) -> "M4A"
            mimeType.contains("ogg", true) || mimeType.contains("opus", true) -> "OGG"
            else -> "MP3"
        }
    }
}
