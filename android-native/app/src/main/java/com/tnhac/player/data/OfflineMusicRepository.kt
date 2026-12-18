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
                    return@withContext track.copy(
                        sampleRateHz = sampleRate,
                        bitDepth = bitDepth,
                        bitrateKbps = if (bitrate > 0) bitrate else track.bitrateKbps,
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

    private fun detectFormat(fileName: String, mimeType: String): String {
        val ext = fileName.substringAfterLast('.', "").uppercase(Locale.ROOT)
        if (ext in setOf("FLAC", "WAV", "MP3", "M4A", "AAC", "OGG", "OPUS", "ALAC", "AIFF", "WMA")) {
            return ext
        }
        return when {
            mimeType.contains("flac", true) -> "FLAC"
            mimeType.contains("wav", true) -> "WAV"
            mimeType.contains("mp4", true) || mimeType.contains("m4a", true) || mimeType.contains("aac", true) -> "M4A"
            mimeType.contains("ogg", true) || mimeType.contains("opus", true) -> "OGG"
            else -> "MP3"
        }
    }
}
