package com.tnhac.player.player

import androidx.media3.common.C
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.audio.BaseAudioProcessor
import androidx.media3.common.util.UnstableApi
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.log10
import kotlin.math.max
import kotlin.math.pow
import kotlin.math.sin

/**
 * Zero-permission, bit-perfect passthrough Media3 AudioProcessor that taps ExoPlayer's
 * decoded PCM frames directly to compute a real 512-point Blackman-windowed FFT spectrum
 * matching Web Audio's AnalyserNode (48 power-curved log-dB bands).
 *
 * Requires NO RECORD_AUDIO / microphone permission and works on every Android device
 * including Bluetooth, USB DAC, speaker, and wired headphones.
 */
@UnstableApi
class FftTapAudioProcessor(
    private val shouldCapture: () -> Boolean,
    private val onSpectrum: (rawBands: FloatArray) -> Unit,
    private val onClear: () -> Unit,
) : BaseAudioProcessor() {

    private companion object {
        const val FFT_SIZE = 512
        const val HALF_FFT = FFT_SIZE / 2
        const val BAND_COUNT = 48
        const val HOP_SIZE = 256
        // Slightly calmer than Web Audio's 0.76 because ExoPlayer taps raw uncompressed PCM
        // without Chrome's pre-analyser DynamicsCompressor and render buffering latency.
        const val SMOOTHING_TIME_CONSTANT = 0.82f
        const val MIN_DECIBELS = -100f
        const val MAX_DECIBELS = -30f
        const val DB_RANGE = MAX_DECIBELS - MIN_DECIBELS
        const val LIVE_TIMEOUT_NS = 3_000_000_000L // 3.0s tolerates AudioTrack / Bluetooth buffering gaps
    }

    // Exact Web Audio AnalyserNode Blackman window (alpha = 0.16)
    private val blackmanWindow = FloatArray(FFT_SIZE) { i ->
        val n = i.toDouble() / (FFT_SIZE - 1).toDouble()
        (0.42 - 0.5 * cos(2.0 * PI * n) + 0.08 * cos(4.0 * PI * n)).toFloat()
    }
    private val bitReverse = IntArray(FFT_SIZE).apply {
        val bits = Integer.numberOfTrailingZeros(FFT_SIZE)
        for (i in 0 until FFT_SIZE) {
            this[i] = Integer.reverse(i) ushr (32 - bits)
        }
    }
    private val cosTable = FloatArray(HALF_FFT) { i -> cos(-2.0 * PI * i / FFT_SIZE).toFloat() }
    private val sinTable = FloatArray(HALF_FFT) { i -> sin(-2.0 * PI * i / FFT_SIZE).toFloat() }

    private val sampleRing = FloatArray(FFT_SIZE)
    private val fftReal = FloatArray(FFT_SIZE)
    private val fftImag = FloatArray(FFT_SIZE)

    // Decimation stride so 96kHz/192kHz Hi-Res FLAC keeps exact ~44.1/48kHz FFT bin spacing
    private var decimationStride = 1
    private var decimationCount = 0
    private var decimationAccum = 0f

    private var ringWritePos = 0
    private var samplesFilled = 0
    private var samplesSinceLastFft = 0

    // Lock-protected handoff between ExoPlayer audio thread and 60fps UI render loop
    private val specLock = Any()
    private val lastBurstMag = FloatArray(HALF_FFT)
    private val frameAccumMag = FloatArray(HALF_FFT)
    private val smoothedMag = FloatArray(HALF_FFT)
    private var frameHopCount = 0
    private var hasLiveData = false
    private var lastPcmNs = 0L

    override fun onConfigure(inputAudioFormat: AudioProcessor.AudioFormat): AudioProcessor.AudioFormat {
        resetRing()
        decimationStride = if (inputAudioFormat.sampleRate > 0) {
            ((inputAudioFormat.sampleRate + 24_000) / 48_000).coerceIn(1, 8)
        } else {
            1
        }
        return when (inputAudioFormat.encoding) {
            C.ENCODING_PCM_16BIT,
            C.ENCODING_PCM_FLOAT,
            C.ENCODING_PCM_24BIT,
            C.ENCODING_PCM_32BIT -> inputAudioFormat
            else -> AudioProcessor.AudioFormat.NOT_SET
        }
    }

    override fun queueInput(inputBuffer: ByteBuffer) {
        val remaining = inputBuffer.remaining()
        if (remaining == 0) return

        // Always tap non-destructively via duplicate buffer so audio output stays bit-perfect
        if (shouldCapture()) {
            runCatching {
                tapPcmSamples(inputBuffer.duplicate().order(ByteOrder.LITTLE_ENDIAN), remaining)
                synchronized(specLock) {
                    if (hasLiveData) {
                        lastPcmNs = System.nanoTime()
                    }
                }
            }
        }

        val outputBuffer = replaceOutputBuffer(remaining)
        outputBuffer.put(inputBuffer)
        outputBuffer.flip()
    }

    override fun onReset() {
        resetRing()
        onClear()
    }

    private fun resetRing() {
        sampleRing.fill(0f)
        ringWritePos = 0
        samplesFilled = 0
        samplesSinceLastFft = 0
        decimationCount = 0
        decimationAccum = 0f
        synchronized(specLock) {
            lastBurstMag.fill(0f)
            frameAccumMag.fill(0f)
            smoothedMag.fill(0f)
            frameHopCount = 0
            hasLiveData = false
            lastPcmNs = 0L
        }
    }

    private fun tapPcmSamples(buf: ByteBuffer, byteCount: Int) {
        val fmt = inputAudioFormat
        val channels = fmt.channelCount
        if (channels <= 0) return

        val bytesPerSample = when (fmt.encoding) {
            C.ENCODING_PCM_16BIT -> 2
            C.ENCODING_PCM_24BIT -> 3
            C.ENCODING_PCM_32BIT, C.ENCODING_PCM_FLOAT -> 4
            else -> return
        }
        val frameSize = bytesPerSample * channels
        val frameCount = byteCount / frameSize
        if (frameCount <= 0) return

        val startPos = buf.position()
        val invChannels = 1f / channels.toFloat()

        when (fmt.encoding) {
            C.ENCODING_PCM_16BIT -> {
                for (f in 0 until frameCount) {
                    var sum = 0f
                    val base = startPos + f * frameSize
                    for (ch in 0 until channels) {
                        sum += buf.getShort(base + ch * 2).toFloat() / 32768f
                    }
                    pushSample(sum * invChannels)
                }
            }
            C.ENCODING_PCM_FLOAT -> {
                for (f in 0 until frameCount) {
                    var sum = 0f
                    val base = startPos + f * frameSize
                    for (ch in 0 until channels) {
                        val s = buf.getFloat(base + ch * 4)
                        if (s.isFinite()) sum += s
                    }
                    pushSample((sum * invChannels).coerceIn(-1f, 1f))
                }
            }
            C.ENCODING_PCM_24BIT -> {
                for (f in 0 until frameCount) {
                    var sum = 0f
                    val base = startPos + f * frameSize
                    for (ch in 0 until channels) {
                        val o = base + ch * 3
                        val b0 = buf.get(o).toInt() and 0xFF
                        val b1 = buf.get(o + 1).toInt() and 0xFF
                        val b2 = buf.get(o + 2).toInt() // sign-extended top byte
                        val sample24 = (b2 shl 16) or (b1 shl 8) or b0
                        sum += sample24.toFloat() / 8388608f
                    }
                    pushSample(sum * invChannels)
                }
            }
            C.ENCODING_PCM_32BIT -> {
                for (f in 0 until frameCount) {
                    var sum = 0f
                    val base = startPos + f * frameSize
                    for (ch in 0 until channels) {
                        sum += buf.getInt(base + ch * 4).toFloat() / 2147483648f
                    }
                    pushSample(sum * invChannels)
                }
            }
        }
    }

    private fun pushSample(rawSample: Float) {
        val sample = if (decimationStride <= 1) {
            rawSample
        } else {
            decimationAccum += rawSample
            decimationCount += 1
            if (decimationCount < decimationStride) return
            val avg = decimationAccum / decimationStride.toFloat()
            decimationAccum = 0f
            decimationCount = 0
            avg
        }

        sampleRing[ringWritePos] = sample
        ringWritePos = (ringWritePos + 1) and (FFT_SIZE - 1)
        if (samplesFilled < FFT_SIZE) samplesFilled += 1
        samplesSinceLastFft += 1
        if (samplesFilled >= FFT_SIZE && samplesSinceLastFft >= HOP_SIZE) {
            samplesSinceLastFft = 0
            computeAndStoreSpectrum()
        }
    }

    private fun computeAndStoreSpectrum() {
        // Copy chronologically from ring buffer into bit-reversed slots with Blackman window
        for (i in 0 until FFT_SIZE) {
            val srcIdx = (ringWritePos + i) and (FFT_SIZE - 1)
            val dstIdx = bitReverse[i]
            fftReal[dstIdx] = sampleRing[srcIdx] * blackmanWindow[i]
            fftImag[dstIdx] = 0f
        }

        // Iterative Radix-2 Cooley-Tukey FFT
        var size = 2
        while (size <= FFT_SIZE) {
            val half = size ushr 1
            val tableStep = FFT_SIZE / size
            var start = 0
            while (start < FFT_SIZE) {
                var twiddle = 0
                for (k in 0 until half) {
                    val i1 = start + k
                    val i2 = i1 + half
                    val wr = cosTable[twiddle]
                    val wi = sinTable[twiddle]
                    val tr = wr * fftReal[i2] - wi * fftImag[i2]
                    val ti = wr * fftImag[i2] + wi * fftReal[i2]
                    fftReal[i2] = fftReal[i1] - tr
                    fftImag[i2] = fftImag[i1] - ti
                    fftReal[i1] += tr
                    fftImag[i1] += ti
                    twiddle += tableStep
                }
                start += size
            }
            size = size shl 1
        }

        val normScale = 1f / FFT_SIZE.toFloat()
        val nowNs = System.nanoTime()
        synchronized(specLock) {
            for (bin in 0 until HALF_FFT) {
                val rawMag = hypot(fftReal[bin], fftImag[bin]) * normScale
                // Average all hops inside the same display frame so micro-transients never spike bars
                frameAccumMag[bin] += rawMag
            }
            frameHopCount += 1
            hasLiveData = true
            lastPcmNs = nowNs
        }
    }

    /**
     * Called once per display frame (60Hz/120Hz) directly from Compose's withFrameNanos loop.
     * Applies Web Audio AnalyserNode's smoothingTimeConstant (0.80 @60Hz) and pure averaged
     * octave band mapping matching TTPodVisualizer.tsx 1:1.
     */
    fun sampleSpectrumFrame(dtSec: Float, outBands: FloatArray): Boolean {
        val count = outBands.size.coerceAtMost(BAND_COUNT)
        if (count <= 0) return false
        val nowNs = System.nanoTime()
        val dtFrames = (dtSec * 60f).coerceIn(0.25f, 3.0f)
        val k = SMOOTHING_TIME_CONSTANT.pow(dtFrames)
        val invK = 1f - k

        val binLimit = max(1, floor(HALF_FFT * 0.72f).toInt()).coerceAtMost(HALF_FFT)
        synchronized(specLock) {
            if (!hasLiveData || nowNs - lastPcmNs > LIVE_TIMEOUT_NS) {
                // Smoothly decay smoothedMag toward zero while inactive
                for (bin in 0 until HALF_FFT) {
                    smoothedMag[bin] *= k
                }
                return false
            }

            val hops = frameHopCount
            if (hops > 0) {
                val invHops = 1f / hops.toFloat()
                for (bin in 0 until HALF_FFT) {
                    val avgMag = frameAccumMag[bin] * invHops
                    lastBurstMag[bin] = avgMag
                    frameAccumMag[bin] = 0f
                }
                frameHopCount = 0
            }
            for (bin in 0 until HALF_FFT) {
                smoothedMag[bin] = k * smoothedMag[bin] + invK * lastBurstMag[bin]
            }

            // Exact TTPodVisualizer.tsx mapping: binLimit = floor(length * 0.72), pow(i/count, 1.15)
            for (i in 0 until count) {
                val binIdx = floor((i.toFloat() / count.toFloat()).pow(1.15f) * binLimit.toFloat())
                    .toInt()
                    .coerceIn(0, binLimit - 1)
                val mag = smoothedMag[binIdx]
                val dbNorm = if (mag <= 1e-6f) {
                    0f
                } else {
                    val db = 20f * log10(mag)
                    ((db - MIN_DECIBELS) / DB_RANGE).coerceIn(0f, 1f)
                }
                outBands[i] = dbNorm
            }
            return true
        }
    }
}
