package com.tnhac.player.player

import android.content.Context
import android.media.audiofx.Equalizer
import androidx.annotation.OptIn
import androidx.compose.runtime.Immutable
import androidx.media3.common.util.UnstableApi
import com.tnhac.player.model.EqPreset
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

@Immutable
data class VisualizerFrame(
    val bands: List<Float> = List(48) { 0f },
    val bass: Float = 0f,
    val energy: Float = 0f,
    val isLiveFft: Boolean = false,
)

@OptIn(UnstableApi::class)
object AudioFxEngine {
    private const val BAND_COUNT = 48

    private val _frame = MutableStateFlow(VisualizerFrame())
    val frame: StateFlow<VisualizerFrame> = _frame.asStateFlow()

    private var equalizer: Equalizer? = null
    private var currentSessionId: Int = 0
    private var currentPreset: EqPreset = EqPreset.FLAT

    @Volatile
    private var visualizerWanted: Boolean = false

    @Volatile
    private var uiVisible: Boolean = true

    private val smoothedBands = FloatArray(BAND_COUNT)

    /**
     * In-app PCM tap processor registered in ExoPlayer's DefaultAudioSink.
     * Delivers real beat-reactive FFT spectrum with zero RECORD_AUDIO permission.
     */
    @UnstableApi
    val fftTapProcessor: FftTapAudioProcessor by lazy {
        FftTapAudioProcessor(
            shouldCapture = { visualizerWanted && uiVisible },
            onSpectrum = { rawBands -> publishPcmFft(rawBands) },
            onClear = { clearFrame() },
        )
    }

    @Synchronized
    fun attachSession(context: Context, audioSessionId: Int) {
        if (audioSessionId <= 0) return
        if (audioSessionId != currentSessionId) {
            releaseEqualizerOnly()
            currentSessionId = audioSessionId
        }
        setupEqualizer(audioSessionId)
    }

    @Synchronized
    fun setEqPreset(preset: EqPreset) {
        currentPreset = preset
        val eq = equalizer ?: return
        applyPresetToEqualizer(eq, preset)
    }

    fun setVisualizerActive(context: Context, wanted: Boolean, visible: Boolean) {
        visualizerWanted = wanted
        uiVisible = visible
        if (!wanted || !visible) {
            clearFrame()
        }
    }

    @Synchronized
    fun publishPcmFft(rawBands: FloatArray) {
        if (!visualizerWanted || !uiVisible) return
        val count = minOf(BAND_COUNT, rawBands.size)
        var bassAccum = 0f
        var energyAccum = 0f

        for (i in 0 until count) {
            val target = rawBands[i].coerceIn(0f, 1f)
            val prev = smoothedBands[i]
            val next = if (target > prev) {
                prev * 0.28f + target * 0.72f
            } else {
                prev * 0.72f + target * 0.28f
            }
            smoothedBands[i] = next.coerceIn(0f, 1f)
            if (i < 6) bassAccum += smoothedBands[i]
            energyAccum += smoothedBands[i]
        }

        _frame.value = VisualizerFrame(
            bands = smoothedBands.toList(),
            bass = (bassAccum / 6f).coerceIn(0f, 1f),
            energy = (energyAccum / BAND_COUNT.toFloat()).coerceIn(0f, 1f),
            isLiveFft = true,
        )
    }

    @Synchronized
    fun clearFrame() {
        smoothedBands.fill(0f)
        _frame.value = VisualizerFrame()
    }

    @Synchronized
    fun release() {
        releaseEqualizerOnly()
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

    private fun releaseEqualizerOnly() {
        try {
            equalizer?.release()
        } catch (_: Throwable) {
        }
        equalizer = null
    }
}
