package com.tnhac.player.player

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import android.os.SystemClock
import java.util.concurrent.Executors
import kotlin.math.PI
import kotlin.math.exp
import kotlin.math.ln
import kotlin.math.max
import kotlin.math.sin

object UiSoundHelper {
    private const val SAMPLE_RATE = 24_000
    private val executor = Executors.newSingleThreadExecutor()
    private var lastPlayedAtMs = 0L

    private data class ToneSegment(
        val offsetSec: Float,
        val durationSec: Float,
        val freqStart: Float,
        val freqEnd: Float,
        val peakGain: Float,
        val isTriangle: Boolean = false,
    )

    fun play(enabled: Boolean, event: HapticEvent) {
        if (!enabled) return
        val now = SystemClock.elapsedRealtime()
        if (now - lastPlayedAtMs < 24L) return
        lastPlayedAtMs = now

        val segments = when (event) {
            HapticEvent.PLAY -> listOf(
                ToneSegment(0f, 0.055f, 523.25f, 523.25f, 0.24f, false),
                ToneSegment(0.028f, 0.065f, 783.99f, 783.99f, 0.22f, false),
                ToneSegment(0.056f, 0.095f, 1046.5f, 1046.5f, 0.19f, true),
            )
            HapticEvent.PAUSE -> listOf(
                ToneSegment(0f, 0.050f, 783.99f, 659.25f, 0.20f, false),
                ToneSegment(0.032f, 0.075f, 523.25f, 440.0f, 0.18f, false),
            )
            HapticEvent.PREV -> listOf(
                ToneSegment(0f, 0.040f, 880.0f, 587.33f, 0.22f, true),
                ToneSegment(0.028f, 0.055f, 587.33f, 349.23f, 0.20f, false),
            )
            HapticEvent.NEXT -> listOf(
                ToneSegment(0f, 0.040f, 440.0f, 659.25f, 0.21f, true),
                ToneSegment(0.028f, 0.055f, 659.25f, 987.77f, 0.20f, false),
            )
            HapticEvent.TOGGLE -> listOf(
                ToneSegment(0f, 0.034f, 820f, 480f, 0.18f, false),
            )
            HapticEvent.FAVORITE -> listOf(
                ToneSegment(0f, 0.048f, 659.25f, 783.99f, 0.19f, false),
                ToneSegment(0.036f, 0.075f, 880.0f, 1046.5f, 0.21f, false),
            )
            HapticEvent.SELECT -> listOf(
                ToneSegment(0f, 0.046f, 587.33f, 880.0f, 0.22f, false),
                ToneSegment(0.020f, 0.050f, 880.0f, 1046.5f, 0.13f, true),
            )
            HapticEvent.DICE -> listOf(
                ToneSegment(0f, 0.026f, 740f, 520f, 0.19f, true),
                ToneSegment(0.045f, 0.026f, 860f, 620f, 0.18f, true),
                ToneSegment(0.090f, 0.030f, 980f, 760f, 0.17f, true),
                ToneSegment(0.135f, 0.080f, 783.99f, 1174.66f, 0.20f, false),
            )
            HapticEvent.TAP -> listOf(
                ToneSegment(0f, 0.032f, 680f, 360f, 0.17f, false),
            )
        }

        executor.execute {
            renderAndPlay(segments)
        }
    }

    private fun renderAndPlay(segments: List<ToneSegment>) {
        var track: AudioTrack? = null
        try {
            val totalSec = segments.maxOf { it.offsetSec + it.durationSec } + 0.015f
            val totalSamples = (totalSec * SAMPLE_RATE).toInt().coerceIn(256, SAMPLE_RATE)
            val mix = FloatArray(totalSamples)

            for (seg in segments) {
                val startSample = (seg.offsetSec * SAMPLE_RATE).toInt()
                val segSamples = (seg.durationSec * SAMPLE_RATE).toInt().coerceAtLeast(16)
                val attackSamples = max(4, (segSamples * 0.16f).toInt())
                var phase = 0.0
                val f0 = seg.freqStart.coerceAtLeast(40f).toDouble()
                val f1 = seg.freqEnd.coerceAtLeast(40f).toDouble()
                val ratio = f1 / f0

                for (i in 0 until segSamples) {
                    val dst = startSample + i
                    if (dst >= totalSamples) break
                    val u = i.toDouble() / segSamples.toDouble()
                    val freq = if (f0 == f1) f0 else f0 * Math.pow(ratio, u)
                    phase += 2.0 * PI * freq / SAMPLE_RATE.toDouble()

                    val env = if (i < attackSamples) {
                        i.toDouble() / attackSamples.toDouble()
                    } else {
                        val decayU = (i - attackSamples).toDouble() / max(1, segSamples - attackSamples).toDouble()
                        exp(-4.2 * decayU)
                    }

                    val wave = if (seg.isTriangle) {
                        val norm = (phase / (2.0 * PI)) % 1.0
                        1.0 - 4.0 * kotlin.math.abs(norm - 0.5)
                    } else {
                        sin(phase)
                    }

                    mix[dst] += (wave * env * seg.peakGain).toFloat()
                }
            }

            val pcm = ShortArray(totalSamples)
            for (i in 0 until totalSamples) {
                val clamped = (mix[i] * 0.72f).coerceIn(-0.98f, 0.98f)
                pcm[i] = (clamped * Short.MAX_VALUE).toInt().toShort()
            }

            val byteSize = pcm.size * 2
            val attrs = AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build()
            val format = AudioFormat.Builder()
                .setSampleRate(SAMPLE_RATE)
                .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                .build()

            track = AudioTrack.Builder()
                .setAudioAttributes(attrs)
                .setAudioFormat(format)
                .setBufferSizeInBytes(byteSize)
                .setTransferMode(AudioTrack.MODE_STATIC)
                .build()

            if (track.state != AudioTrack.STATE_INITIALIZED) {
                track.release()
                return
            }
            track.write(pcm, 0, pcm.size)
            track.play()
            Thread.sleep((totalSec * 1000f).toLong() + 25L)
        } catch (_: Throwable) {
        } finally {
            runCatching {
                track?.stop()
                track?.release()
            }
        }
    }
}
