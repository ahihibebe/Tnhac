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
        const val MIN_FFT_INTERVAL_NS = 15_000_000L // ~66Hz max
        const val MIN_NEW_SAMPLES = 128
        const val SMOOTHING_TIME_CONSTANT = 0.76f // matches src/App.tsx analyser.smoothingTimeConstant
        const val MIN_DECIBELS = -100f
        const val MAX_DECIBELS = -30f
        const val DB_RANGE = MAX_DECIBELS - MIN_DECIBELS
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
    private val smoothedMag = FloatArray(HALF_FFT)
    private var ringWritePos = 0
    private var samplesFilled = 0
    private var samplesSinceLastFft = 0
    private var lastFftNs = 0L
    private var lastInputNs = 0L

    private val fftReal = FloatArray(FFT_SIZE)
    private val fftImag = FloatArray(FFT_SIZE)
    private val outBands = FloatArray(BAND_COUNT)

    override fun onConfigure(inputAudioFormat: AudioProcessor.AudioFormat): AudioProcessor.AudioFormat {
        resetRing()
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
        smoothedMag.fill(0f)
        ringWritePos = 0
        samplesFilled = 0
        samplesSinceLastFft = 0
        lastFftNs = 0L
        lastInputNs = 0L
    }

    private fun tapPcmSamples(buf: ByteBuffer, byteCount: Int) {
        val nowInputNs = System.nanoTime()
        if (lastInputNs != 0L && (nowInputNs - lastInputNs) > 180_000_000L) {
            resetRing()
        }
        lastInputNs = nowInputNs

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

        if (samplesFilled >= FFT_SIZE && samplesSinceLastFft >= MIN_NEW_SAMPLES) {
            val nowNs = System.nanoTime()
            if (nowNs - lastFftNs >= MIN_FFT_INTERVAL_NS) {
                lastFftNs = nowNs
                samplesSinceLastFft = 0
                computeAndPublishSpectrum()
            }
        }
    }

    private fun pushSample(s: Float) {
        sampleRing[ringWritePos] = s
        ringWritePos = (ringWritePos + 1) and (FFT_SIZE - 1)
        if (samplesFilled < FFT_SIZE) samplesFilled += 1
        samplesSinceLastFft += 1
    }

    private fun computeAndPublishSpectrum() {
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

        // Exact Web Audio AnalyserNode smoothing over magnitude bins (smoothingTimeConstant = 0.76)
        val normScale = 1f / FFT_SIZE.toFloat()
        val k = SMOOTHING_TIME_CONSTANT
        for (bin in 0 until HALF_FFT) {
            val rawMag = hypot(fftReal[bin], fftImag[bin]) * normScale
            smoothedMag[bin] = k * smoothedMag[bin] + (1f - k) * rawMag
        }

        // Map bins identically to TTPodVisualizer.tsx: binLimit = floor(length * 0.72), pow(i/barCount, 1.15)
        val binLimit = max(1, floor(HALF_FFT * 0.72f).toInt()).coerceAtMost(HALF_FFT)
        for (i in 0 until BAND_COUNT) {
            val binIdx = floor((i.toFloat() / BAND_COUNT.toFloat()).pow(1.15f) * binLimit.toFloat())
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

        onSpectrum(outBands)
    }
}
