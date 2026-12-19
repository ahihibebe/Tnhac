package com.tnhac.player.player

import androidx.media3.common.C
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.audio.BaseAudioProcessor
import androidx.media3.common.util.UnstableApi
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.log10
import kotlin.math.max
import kotlin.math.pow
import kotlin.math.sin

/**
 * Zero-permission, bit-perfect passthrough Media3 AudioProcessor replicating the web preview's
 * exact Web Audio API pipeline on a non-destructive PCM tap:
 *   PCM tap -> Analysis-only DynamicsCompressor (-1.5dB, knee 6, ratio 4, 3ms/80ms)
 *           -> 512-pt Blackman-windowed FFT (alpha=0.16)
 *           -> Real-time playback-paced spectrum FIFO (prevents ExoPlayer decode-burst jumping)
 *           -> AnalyserNode smoothingTimeConstant (0.76 @60Hz) & dB scale (-100..-30 dB)
 *           -> Exact TTPodVisualizer.tsx band mapping (binLimit 0.72, pow 1.15)
 *
 * Audio output bytes are copied untouched (bit-perfect). Zero RECORD_AUDIO permission required.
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
        const val SMOOTHING_TIME_CONSTANT = 0.76f // exact match to src/App.tsx analyser.smoothingTimeConstant
        const val MIN_DECIBELS = -100f
        const val MAX_DECIBELS = -30f
        const val DB_RANGE = MAX_DECIBELS - MIN_DECIBELS
        const val LIVE_TIMEOUT_NS = 3_000_000_000L // tolerates AudioTrack / Bluetooth buffering gaps

        // Real-time paced hop queue (~370ms at 44.1/48kHz) so decode bursts play back smoothly
        const val MAG_RING_CAPACITY = 64
        const val MAG_RING_HIGH_WATER = 44

        // Web Audio DynamicsCompressor constants matching src/App.tsx (threshold=-1.5, knee=6, ratio=4)
        const val COMP_THRESHOLD_DB = -1.5f
        const val COMP_HALF_KNEE_DB = 3.0f
        const val COMP_SLOPE = 0.75f // 1 - 1/ratio for ratio = 4
        const val COMP_ATTACK_SEC = 0.003f
        const val COMP_RELEASE_SEC = 0.080f
        const val DB_TO_LN = 0.11512925f // ln(10) / 20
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

    // Decimation stride so 88.2/96/192kHz Hi-Res keeps ~44.1/48kHz FFT bin spacing
    private var decimationStride = 1
    private var decimationCount = 0
    private var decimationAccum = 0f
    @Volatile
    private var effectiveSampleRate = 44_100f

    // Analysis-only compressor envelope (never modifies audio output buffer)
    private var compEnv = 0f
    private var compAttackCoef = 0f
    private var compReleaseCoef = 0f

    private var ringWritePos = 0
    private var samplesFilled = 0
    private var samplesSinceLastFft = 0

    // Lock-protected spectrum FIFO between ExoPlayer audio thread and 60/120Hz Compose UI loop
    private val specLock = Any()
    private val magRing = Array(MAG_RING_CAPACITY) { FloatArray(HALF_FFT) }
    private var magWriteIdx = 0
    private var magReadIdx = 0
    private var magCount = 0
    private var readFrac = 0f
    private val currentTargetMag = FloatArray(HALF_FFT)
    private val smoothedMag = FloatArray(HALF_FFT)
    private var hasLiveData = false
    private var lastPcmNs = 0L

    init {
        updateCompressorCoefficients(44_100f)
    }

    private fun updateCompressorCoefficients(sr: Float) {
        val safeSr = sr.coerceAtLeast(8_000f)
        compAttackCoef = exp(-1f / (COMP_ATTACK_SEC * safeSr))
        compReleaseCoef = exp(-1f / (COMP_RELEASE_SEC * safeSr))
    }

    override fun onConfigure(inputAudioFormat: AudioProcessor.AudioFormat): AudioProcessor.AudioFormat {
        resetRing(clearSmoothed = true)
        val sr = inputAudioFormat.sampleRate
        decimationStride = if (sr > 0) {
            ((sr + 24_000) / 48_000).coerceIn(1, 8)
        } else {
            1
        }
        effectiveSampleRate = if (sr > 0) sr.toFloat() / decimationStride.toFloat() else 44_100f
        updateCompressorCoefficients(effectiveSampleRate)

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

    override fun onFlush() {
        // Clear queued future hops on seek / track jump while allowing displayed bars to decay smoothly
        resetRing(clearSmoothed = false)
    }

    override fun onReset() {
        resetRing(clearSmoothed = true)
        onClear()
    }

    private fun resetRing(clearSmoothed: Boolean) {
        sampleRing.fill(0f)
        ringWritePos = 0
        samplesFilled = 0
        samplesSinceLastFft = 0
        decimationCount = 0
        decimationAccum = 0f
        compEnv = 0f
        synchronized(specLock) {
            magWriteIdx = 0
            magReadIdx = 0
            magCount = 0
            readFrac = 0f
            currentTargetMag.fill(0f)
            if (clearSmoothed) {
                smoothedMag.fill(0f)
            }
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
                        val b2 = buf.get(o + 2).toInt()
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

    private fun applyAnalysisCompressor(x: Float): Float {
        val absX = abs(x)
        val coef = if (absX > compEnv) compAttackCoef else compReleaseCoef
        compEnv = coef * compEnv + (1f - coef) * absX
        if (compEnv <= 1e-5f) return x
        val db = 20f * log10(compEnv)
        val over = db - COMP_THRESHOLD_DB
        val gainDb = when {
            over <= -COMP_HALF_KNEE_DB -> 0f
            over >= COMP_HALF_KNEE_DB -> -over * COMP_SLOPE
            else -> {
                val t = over + COMP_HALF_KNEE_DB
                -(COMP_SLOPE * t * t) / (4f * COMP_HALF_KNEE_DB)
            }
        }
        return x * exp(gainDb * DB_TO_LN)
    }

    private fun pushSample(rawSample: Float) {
        val decimated = if (decimationStride <= 1) {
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

        // Apply Web Audio-equivalent DynamicsCompressor strictly to the analysis copy
        val sample = applyAnalysisCompressor(decimated)

        sampleRing[ringWritePos] = sample
        ringWritePos = (ringWritePos + 1) and (FFT_SIZE - 1)
        if (samplesFilled < FFT_SIZE) samplesFilled += 1
        samplesSinceLastFft += 1
        if (samplesFilled >= FFT_SIZE && samplesSinceLastFft >= HOP_SIZE) {
            samplesSinceLastFft = 0
            computeAndQueueSpectrum()
        }
    }

    private fun computeAndQueueSpectrum() {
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
            val slot = magRing[magWriteIdx]
            for (bin in 0 until HALF_FFT) {
                slot[bin] = hypot(fftReal[bin], fftImag[bin]) * normScale
            }
            magWriteIdx = (magWriteIdx + 1) % MAG_RING_CAPACITY
            if (magCount < MAG_RING_CAPACITY) {
                magCount += 1
            } else {
                // Drop oldest hop if producer outruns display loop
                magReadIdx = (magReadIdx + 1) % MAG_RING_CAPACITY
            }
            hasLiveData = true
            lastPcmNs = nowNs
        }
    }

    /**
     * Called once per display frame (60Hz/120Hz) directly from Compose's withFrameNanos loop.
     * Drains the FFT hop FIFO at exact real-time playback rate and applies Web Audio AnalyserNode's
     * exact smoothingTimeConstant (0.76 @60Hz), dB scale (-100..-30 dB), and TTPodVisualizer band map.
     */
    fun sampleSpectrumFrame(dtSec: Float, outBands: FloatArray): Boolean {
        val count = outBands.size.coerceAtMost(BAND_COUNT)
        if (count <= 0) return false
        val nowNs = System.nanoTime()
        val dtFrames = (dtSec * 60f).coerceIn(0.25f, 3.0f)
        val k = SMOOTHING_TIME_CONSTANT.pow(dtFrames)
        val invK = 1f - k

        val binLimit = max(1, floor(HALF_FFT * 0.72f).toInt()).coerceAtMost(HALF_FFT)
        val hopsPerSec = (effectiveSampleRate / HOP_SIZE.toFloat()).coerceAtLeast(30f)

        synchronized(specLock) {
            if (!hasLiveData || nowNs - lastPcmNs > LIVE_TIMEOUT_NS) {
                for (bin in 0 until HALF_FFT) {
                    smoothedMag[bin] *= k
                }
                return false
            }

            // Pace hop consumption to real audio time; nudge gently only if FIFO nears capacity
            if (magCount > 0) {
                val paceBoost = if (magCount > MAG_RING_HIGH_WATER) 1.15f else 1.0f
                readFrac += dtSec * hopsPerSec * paceBoost
                val steps = floor(readFrac).toInt()
                if (steps > 0) {
                    readFrac -= steps.toFloat()
                    val toConsume = steps.coerceAtMost(magCount)
                    var lastSlot: FloatArray? = null
                    repeat(toConsume) {
                        lastSlot = magRing[magReadIdx]
                        magReadIdx = (magReadIdx + 1) % MAG_RING_CAPACITY
                        magCount -= 1
                    }
                    lastSlot?.let { src ->
                        System.arraycopy(src, 0, currentTargetMag, 0, HALF_FFT)
                    }
                } else if (currentTargetMag[0] == 0f && magCount > 0) {
                    System.arraycopy(magRing[magReadIdx], 0, currentTargetMag, 0, HALF_FFT)
                }
            } else {
                // Keep fractional clock bounded during short inter-burst pauses
                readFrac = readFrac.coerceAtMost(0.99f)
            }

            for (bin in 0 until HALF_FFT) {
                smoothedMag[bin] = k * smoothedMag[bin] + invK * currentTargetMag[bin]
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
