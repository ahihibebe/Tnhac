package com.tnhac.player.player

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.media.audiofx.Equalizer
import android.media.audiofx.Visualizer
import androidx.compose.runtime.Immutable
import androidx.core.content.ContextCompat
import com.tnhac.player.model.EqPreset
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.log10
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow

@Immutable
data class VisualizerFrame(
    val bands: List<Float> = List(48) { 0f },
    val bass: Float = 0f,
    val energy: Float = 0f,
    val isLiveFft: Boolean = false,
)

object AudioFxEngine {
    private val _frame = MutableStateFlow(VisualizerFrame())
    val frame: StateFlow<VisualizerFrame> = _frame.asStateFlow()

    private var equalizer: Equalizer? = null
    private var visualizer: Visualizer? = null
    private var currentSessionId: Int = 0
    private var currentPreset: EqPreset = EqPreset.FLAT
    private var visualizerWanted: Boolean = false
    private var uiVisible: Boolean = true
    private val smoothedBands = FloatArray(48)

    @Synchronized
    fun attachSession(context: Context, audioSessionId: Int) {
        if (audioSessionId <= 0) return
        if (audioSessionId != currentSessionId) {
            releaseInternal()
            currentSessionId = audioSessionId
        }
        setupEqualizer(audioSessionId)
        refreshVisualizerState(context)
    }

    @Synchronized
    fun setEqPreset(preset: EqPreset) {
        currentPreset = preset
        val eq = equalizer ?: return
        applyPresetToEqualizer(eq, preset)
    }

    @Synchronized
    fun setVisualizerActive(context: Context, wanted: Boolean, visible: Boolean) {
        visualizerWanted = wanted
        uiVisible = visible
        refreshVisualizerState(context)
    }

    @Synchronized
    fun clearFrame() {
        smoothedBands.fill(0f)
        _frame.value = VisualizerFrame()
    }

    @Synchronized
    fun release() {
        releaseInternal()
        currentSessionId = 0
        clearFrame()
    }

    private fun setupEqualizer(sessionId: Int) {
        if (equalizer != null) {
            applyPresetToEqualizer(equalizer!!, currentPreset)
            return
        }
        try {
            val eq = Equalizer(0, sessionId)
            equalizer = eq
            applyPresetToEqualizer(eq, currentPreset)
        } catch (_: Throwable) {
            equalizer = null
        }
    }

    private fun applyPresetToEqualizer(eq: Equalizer, preset: EqPreset) {
        try {
            eq.enabled = preset != EqPreset.FLAT
            val numBands = eq.numberOfBands.toInt()
            if (numBands <= 0) return
            val range = eq.bandLevelRange
            val minMb = range[0].toInt()
            val maxMb = range[1].toInt()
            val gains = preset.gainsDb
            for (b in 0 until numBands) {
                val t = if (numBands == 1) 0f else b.toFloat() / (numBands - 1).toFloat()
                val idxFloat = t * (gains.size - 1)
                val i0 = idxFloat.toInt().coerceIn(0, gains.lastIndex)
                val i1 = (i0 + 1).coerceIn(0, gains.lastIndex)
                val frac = idxFloat - i0
                val db = gains[i0] * (1f - frac) + gains[i1] * frac
                val mb = (db * 100f).toInt().coerceIn(minMb, maxMb)
                eq.setBandLevel(b.toShort(), mb.toShort())
            }
        } catch (_: Throwable) {
        }
    }

    private fun refreshVisualizerState(context: Context) {
        val shouldRun = visualizerWanted && uiVisible && currentSessionId > 0
        if (!shouldRun) {
            try {
                visualizer?.enabled = false
            } catch (_: Throwable) {
            }
            if (!visualizerWanted) {
                clearFrame()
            }
            return
        }

        val hasAudioPerm = ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.RECORD_AUDIO
        ) == PackageManager.PERMISSION_GRANTED
        if (!hasAudioPerm) {
            _frame.value = _frame.value.copy(isLiveFft = false)
            return
        }

        if (visualizer == null) {
            try {
                val capRange = Visualizer.getCaptureSizeRange()
                val targetCaptureSize = 1024.coerceIn(capRange[0], capRange[1])
                val vis = Visualizer(currentSessionId).apply {
                    captureSize = targetCaptureSize
                    val rate = min(Visualizer.getMaxCaptureRate(), 20_000)
                    setDataCaptureListener(
                        object : Visualizer.OnDataCaptureListener {
                            override fun onWaveFormDataCapture(
                                visualizer: Visualizer?,
                                waveform: ByteArray?,
                                samplingRate: Int,
                            ) = Unit

                            override fun onFftDataCapture(
                                visualizer: Visualizer?,
                                fft: ByteArray?,
                                samplingRate: Int,
                            ) {
                                if (fft != null && fft.size >= 4) {
                                    processFft(fft)
                                }
                            }
                        },
                        rate,
                        false,
                        true
                    )
                    enabled = true
                }
                visualizer = vis
            } catch (_: Throwable) {
                visualizer = null
                _frame.value = _frame.value.copy(isLiveFft = false)
            }
        } else {
            try {
                visualizer?.enabled = true
            } catch (_: Throwable) {
            }
        }
    }

    private fun processFft(fft: ByteArray) {
        val n = fft.size / 2
        if (n <= 4) return
        val bandCount = smoothedBands.size
        // Match Web Audio AnalyserNode's 0.72 * frequencyBinCount sweep & pow(i/count, 1.15) curve
        val binLimit = max(bandCount, (n * 0.72f).toInt()).coerceAtMost(n - 1)
        var bassAccum = 0f
        var energyAccum = 0f

        for (i in 0 until bandCount) {
            val f0 = (i.toFloat() / bandCount.toFloat()).pow(1.15f)
            val f1 = ((i + 1).toFloat() / bandCount.toFloat()).pow(1.15f)
            val startBin = max(1, floor(f0 * binLimit).toInt()).coerceAtMost(n - 1)
            val endBin = max(startBin, floor(f1 * binLimit).toInt()).coerceAtMost(n - 1)
            var peakMag = 0f
            for (bin in startBin..endBin) {
                val re = fft[2 * bin].toFloat()
                val im = fft[2 * bin + 1].toFloat()
                val mag = hypot(re, im)
                if (mag > peakMag) peakMag = mag
            }
            // Logarithmic dB scaling matching Web Audio AnalyserNode.getByteFrequencyData()
            // Quiet treble lifts smoothly while loud bass stays punchy without clipping
            val normalizedDb = if (peakMag <= 0.15f) {
                0f
            } else {
                val db = 20f * log10((peakMag / 128f).coerceAtLeast(1e-4f))
                ((db + 52f) / 48f).coerceIn(0f, 1f)
            }
            // Subtle high-frequency presence tilt matching human loudness perception
            val tilt = 0.90f + 0.24f * (i.toFloat() / bandCount.toFloat())
            val target = (normalizedDb * tilt).coerceIn(0f, 1f)

            val prev = smoothedBands[i]
            val next = if (target > prev) {
                prev * 0.32f + target * 0.68f
            } else {
                prev * 0.76f + target * 0.24f
            }
            smoothedBands[i] = next.coerceIn(0f, 1f)
            if (i < 8) bassAccum += smoothedBands[i]
            energyAccum += smoothedBands[i]
        }

        _frame.value = VisualizerFrame(
            bands = smoothedBands.toList(),
            bass = (bassAccum / 8f).coerceIn(0f, 1f),
            energy = (energyAccum / bandCount.toFloat()).coerceIn(0f, 1f),
            isLiveFft = true,
        )
    }

    private fun releaseInternal() {
        try {
            visualizer?.enabled = false
            visualizer?.release()
        } catch (_: Throwable) {
        }
        visualizer = null

        try {
            equalizer?.release()
        } catch (_: Throwable) {
        }
        equalizer = null
    }
}
