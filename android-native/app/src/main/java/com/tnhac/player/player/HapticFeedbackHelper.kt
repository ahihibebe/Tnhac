package com.tnhac.player.player

import android.content.Context
import android.media.AudioAttributes
import android.os.Build
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import com.tnhac.player.model.HapticStrength

enum class HapticEvent {
    TAP,
    PLAY,
    PAUSE,
    PREV,
    NEXT,
    TOGGLE,
    FAVORITE,
    SELECT,
    DICE,
}

object HapticFeedbackHelper {
    private var lastHapticAtMs = 0L

    fun trigger(
        context: Context,
        enabled: Boolean,
        strength: HapticStrength,
        event: HapticEvent = HapticEvent.TAP,
        force: Boolean = false,
    ) {
        if (!force && !enabled) return
        val now = android.os.SystemClock.elapsedRealtime()
        if (!force && now - lastHapticAtMs < 24L) return
        lastHapticAtMs = now

        try {
            val vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                (context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager)?.defaultVibrator
            } else {
                @Suppress("DEPRECATION")
                context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
            } ?: return

            if (!vibrator.hasVibrator()) return

            val timings = patternForEvent(event, strength)
            val amp = strength.amplitude.coerceIn(1, 255)
            val effect = if (timings.size == 1) {
                VibrationEffect.createOneShot(timings[0].coerceIn(8L, 120L), amp)
            } else {
                val amplitudes = IntArray(timings.size) { idx ->
                    if (idx % 2 == 0) amp else 0
                }
                val withLeadZero = longArrayOf(0L) + timings
                val ampWithLeadZero = intArrayOf(0) + amplitudes
                VibrationEffect.createWaveform(withLeadZero, ampWithLeadZero, -1)
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                val attrs = VibrationAttributes.Builder()
                    .setUsage(VibrationAttributes.USAGE_MEDIA)
                    .build()
                vibrator.vibrate(effect, attrs)
            } else {
                @Suppress("DEPRECATION")
                val audioAttrs = AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build()
                @Suppress("DEPRECATION")
                vibrator.vibrate(effect, audioAttrs)
            }
        } catch (_: Throwable) {
        }
    }

    private fun patternForEvent(event: HapticEvent, style: HapticStrength): LongArray {
        if (event == HapticEvent.DICE) {
            return when (style) {
                HapticStrength.GENTLE -> longArrayOf(28L, 28L, 42L)
                HapticStrength.CRISP -> longArrayOf(30L, 24L, 30L, 24L, 54L)
                HapticStrength.STRONG -> longArrayOf(70L, 36L, 98L)
                HapticStrength.HEARTBEAT -> longArrayOf(48L, 46L, 84L, 44L, 48L)
                HapticStrength.STANDARD -> longArrayOf(42L, 32L, 68L)
            }
        }

        val isAccent = event == HapticEvent.PLAY || event == HapticEvent.FAVORITE
        val isTap = event == HapticEvent.TAP
        return when (style) {
            HapticStrength.GENTLE -> when {
                isAccent -> longArrayOf(14L, 18L, 18L)
                isTap -> longArrayOf(12L)
                else -> longArrayOf(15L)
            }
            HapticStrength.CRISP -> when {
                isAccent -> longArrayOf(16L, 20L, 24L)
                isTap -> longArrayOf(12L, 18L, 14L)
                else -> longArrayOf(14L, 20L, 20L)
            }
            HapticStrength.STRONG -> when {
                isAccent -> longArrayOf(28L, 24L, 40L)
                isTap -> longArrayOf(24L)
                else -> longArrayOf(30L)
            }
            HapticStrength.HEARTBEAT -> when {
                isAccent -> longArrayOf(22L, 30L, 34L)
                isTap -> longArrayOf(14L, 24L, 18L)
                else -> longArrayOf(18L, 28L, 26L)
            }
            HapticStrength.STANDARD -> when (event) {
                HapticEvent.PLAY -> longArrayOf(20L, 22L, 28L)
                HapticEvent.FAVORITE -> longArrayOf(18L, 24L, 28L)
                HapticEvent.PAUSE, HapticEvent.PREV, HapticEvent.NEXT, HapticEvent.SELECT -> longArrayOf(20L)
                HapticEvent.TOGGLE -> longArrayOf(18L)
                HapticEvent.TAP -> longArrayOf(15L)
                HapticEvent.DICE -> longArrayOf(42L, 32L, 68L)
            }
        }
    }
}
