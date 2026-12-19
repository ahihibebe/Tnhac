package com.tnhac.player.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.graphics.Shadow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import com.tnhac.player.R
import com.tnhac.player.model.LyricLine
import com.tnhac.player.model.Track
import com.tnhac.player.model.VisualizerMode
import com.tnhac.player.player.AudioFxEngine
import com.tnhac.player.player.VisualizerFrame
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.tanh

private data class LaserWavePulse(
    val channel: Int, // 0 = silver-white, 1 = accent color
    val cx: Float,
    val vx: Float,
    val sigma: Float,
    val amp: Float,
    val age: Float,
    val life: Float,
)

private fun mixWithWhite(c: Color, factor: Float): Color {
    val f = factor.coerceIn(0f, 1f)
    return Color(
        red = c.red + (1f - c.red) * f,
        green = c.green + (1f - c.green) * f,
        blue = c.blue + (1f - c.blue) * f,
        alpha = c.alpha,
    )
}

private fun darkenColor(c: Color, factor: Float): Color {
    val f = factor.coerceIn(0f, 1f)
    return Color(
        red = c.red * f,
        green = c.green * f,
        blue = c.blue * f,
        alpha = c.alpha,
    )
}

private fun shiftHueColor(c: Color, deg: Float): Color {
    val hsv = FloatArray(3)
    val argb = android.graphics.Color.argb(
        (c.alpha * 255f).toInt().coerceIn(0, 255),
        (c.red * 255f).toInt().coerceIn(0, 255),
        (c.green * 255f).toInt().coerceIn(0, 255),
        (c.blue * 255f).toInt().coerceIn(0, 255),
    )
    android.graphics.Color.colorToHSV(argb, hsv)
    hsv[0] = ((hsv[0] + deg) % 360f + 360f) % 360f
    return Color(android.graphics.Color.HSVToColor(hsv))
}

@Composable
fun VisualizerStage(
    track: Track?,
    mode: VisualizerMode,
    barColorHex: Long,
    barOpacity: Float,
    defaultCoverUri: String,
    defaultCoverOpacity: Float,
    defaultCoverScale: Float,
    defaultCoverOffsetX: Float,
    defaultCoverOffsetY: Float,
    isPlaying: Boolean,
    visualizerFrame: VisualizerFrame,
    lyrics: List<LyricLine>,
    rawLyrics: String,
    activeLyricIndex: Int,
    positionMs: Long,
    durationMs: Long,
    isSearchingLyrics: Boolean,
    lyricsSearchError: String,
    openLyricsEditorSeq: Int,
    onSeekToSec: (Double) -> Unit,
    onTogglePlayPause: () -> Unit,
    onSearchLyricsOnline: (String?, String?) -> Unit,
    onSaveLyrics: (String) -> Unit,
    onDeleteLyrics: () -> Unit,
    onSwipeNext: () -> Unit,
    onSwipePrev: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val accentColor = Color(barColorHex)
    val lightColor = remember(accentColor) { mixWithWhite(accentColor, 0.45f) }
    val darkColor = remember(accentColor) { darkenColor(accentColor, 0.72f) }
    val laserCore1 = remember(accentColor) { mixWithWhite(accentColor, 0.72f) }
    val silverTint = remember(accentColor) { mixWithWhite(shiftHueColor(accentColor, 145f), 0.82f) }

    val barAlpha = barOpacity.coerceIn(0.10f, 1.0f)
    var dragAccum by remember { mutableFloatStateOf(0f) }
    var animClock by remember { mutableFloatStateOf(0f) }
    var discPhase by remember { mutableFloatStateOf(0f) }
    var discCoverAngle by remember { mutableFloatStateOf(0f) }
    var haloRotDeg by remember { mutableFloatStateOf(0f) }
    var discEnergy by remember { mutableFloatStateOf(0.08f) }
    var beatPulse by remember { mutableFloatStateOf(0f) }
    var bassAvg by remember { mutableFloatStateOf(0f) }
    var midAvg by remember { mutableFloatStateOf(0f) }
    var lastBeatAt by remember { mutableFloatStateOf(0f) }
    var lastMidBeatAt by remember { mutableFloatStateOf(0f) }
    var beatCount by remember { mutableIntStateOf(0) }

    val smoothBars = remember { FloatArray(48) }
    val peakNormBars = remember { FloatArray(48) }
    val peakHoldSec = remember { FloatArray(48) }
    val peakVelBars = remember { FloatArray(48) }
    val rawLevels = remember { FloatArray(48) }
    val liveBands = remember { FloatArray(48) }
    val barPath = remember { Path() }
    val wavePulses = remember { mutableStateListOf<LaserWavePulse>() }
    val latestBarCount = remember { mutableIntStateOf(28) }
    var barAutoPeak by remember { mutableFloatStateOf(0.72f) }

    // Keep rock-steady frame-rate-independent motion across BARS, WAVE & DISC
    LaunchedEffect(isPlaying, mode) {
        var lastNs = 0L
        while (true) {
            withFrameNanos { frameNs ->
                if (lastNs != 0L) {
                    val dt = ((frameNs - lastNs) / 1_000_000_000f).coerceIn(0.001f, 0.05f)
                    val dtFrames = dt * 60f
                    animClock += dt * (if (isPlaying) 2.7f else 0.72f)

                    if (isPlaying) {
                        discCoverAngle = (discCoverAngle + dt * 20f) % 360f
                    }

                    // Sample exact Web Audio-equivalent FFT (smoothingTimeConstant=0.58 @60Hz) directly once per frame
                    val barCountNow = latestBarCount.intValue.coerceIn(24, 48)
                    val hasLiveFft = if (isPlaying) {
                        AudioFxEngine.sampleLiveSpectrum(dt, liveBands)
                    } else {
                        false
                    }

                    // Classic TTPod asymmetric ballistics: snappy fast attack, silky weighty decay
                    val attackAlpha = 1f - (1f - 0.62f).pow(dtFrames)
                    val decayAlpha = 1f - (1f - 0.145f).pow(dtFrames)
                    val autoDecay = 0.996f.pow(dtFrames)

                    var frameMax = 0f
                    if (isPlaying) {
                        for (i in 0 until barCountNow) {
                            val normI = if (barCountNow > 1) i.toFloat() / (barCountNow - 1).toFloat() else 0f
                            val shaped = if (hasLiveFft) {
                                val mappedPos = normI * (liveBands.size - 1)
                                val idx0 = floor(mappedPos).toInt().coerceIn(0, liveBands.lastIndex)
                                val idx1 = min(liveBands.lastIndex, idx0 + 1)
                                val frac = mappedPos - idx0
                                val raw = (liveBands[idx0] * (1f - frac) + liveBands[idx1] * frac).coerceIn(0f, 1f)
                                val tilt = 0.88f + 0.42f * normI
                                raw.pow(1.32f) * tilt
                            } else {
                                // Organic multi-band musical spectrum fallback before first PCM frame
                                val beatPhase = animClock * 2.15f
                                val kick = max(0f, sin(beatPhase)).pow(5f)
                                val snare = max(0f, sin(beatPhase * 0.5f + 1.57f)).pow(7f)
                                val hashA = sin(i * 12.9898f + 78.233f) * 43758.5453f
                                val seed = hashA - floor(hashA)
                                val fastJitter = 0.5f + 0.5f * sin(animClock * (2.8f + seed * 4.1f) + i * 1.43f)
                                val slowSwell = 0.55f + 0.45f * cos(animClock * (0.70f + seed * 0.60f) + normI * 4.2f)
                                val bassBand = exp(-normI * normI * 18f) * (0.28f + 0.70f * kick)
                                val midBand = exp(-((normI - 0.40f) * (normI - 0.40f)) * 12f) * (0.16f + 0.54f * snare + 0.28f * fastJitter * slowSwell)
                                val highBand = exp(-((normI - 0.78f) * (normI - 0.78f)) * 10f) * (0.08f + 0.48f * fastJitter * (0.4f + 0.6f * snare))
                                val baseFloor = (1f - normI * 0.42f) * (0.08f + 0.26f * fastJitter * slowSwell)
                                (baseFloor + bassBand + midBand + highBand).coerceIn(0.03f, 0.96f)
                            }
                            rawLevels[i] = shaped
                            if (shaped > frameMax) frameMax = shaped
                        }
                        if (hasLiveFft) {
                            barAutoPeak = max(0.58f, min(1.25f, max(barAutoPeak * autoDecay, frameMax * 0.94f)))
                        } else {
                            barAutoPeak = max(0.72f, barAutoPeak * autoDecay)
                        }
                    } else {
                        barAutoPeak = max(0.72f, barAutoPeak * autoDecay)
                    }
                    val gain = if (isPlaying && hasLiveFft) 0.92f / barAutoPeak else 1f

                    for (i in 0 until barCountNow) {
                        val idleVal = 0.03f + 0.018f * sin(animClock * 1.4f + i * 0.25f)
                        val target = if (isPlaying) (rawLevels[i] * gain).coerceIn(0.03f, 1f) else idleVal

                        val prevNorm = smoothBars[i]
                        val alpha = if (target > prevNorm) attackAlpha else decayAlpha
                        val nextBar = prevNorm + (target - prevNorm) * alpha
                        smoothBars[i] = nextBar

                        // Classic TTPod floating peak cap: brief hover then gravity-accelerated drop
                        if (nextBar >= peakNormBars[i]) {
                            peakNormBars[i] = nextBar
                            peakHoldSec[i] = 0.16f
                            peakVelBars[i] = 0f
                        } else if (peakHoldSec[i] > 0f) {
                            peakHoldSec[i] = max(0f, peakHoldSec[i] - dt)
                        } else {
                            peakVelBars[i] += 2.6f * dt
                            peakNormBars[i] = max(nextBar, peakNormBars[i] - peakVelBars[i] * dt)
                        }
                    }

                    // Derive bass, mid & energy cleanly from the same 60Hz live FFT snapshot
                    var liveBass = 0f
                    var liveMid = 0f
                    var liveEnergy = 0f
                    if (hasLiveFft) {
                        for (b in 0 until 6) liveBass += liveBands[b]
                        liveBass /= 6f
                        for (b in 10 until 26) liveMid += liveBands[b]
                        liveMid /= 16f
                        for (b in 0 until liveBands.size) liveEnergy += liveBands[b]
                        liveEnergy /= liveBands.size.toFloat()
                    }

                    // DISC oscillating 3-arc white halo (exact TTPodVisualizer.tsx formula!)
                    val rawEnergy = if (isPlaying) {
                        if (hasLiveFft) {
                            liveEnergy.coerceIn(0f, 1f)
                        } else {
                            (0.28f + 0.36f * (0.5f + 0.5f * sin(animClock * 1.45f))).coerceIn(0.12f, 0.78f)
                        }
                    } else 0.05f
                    discEnergy = discEnergy * 0.82f + rawEnergy * 0.18f
                    discPhase += dt * (if (isPlaying) 1.0f else 0.25f)
                    val dirWave = tanh((sin(discPhase * 0.85) * 2.6).toFloat())
                    val angularSpeed = if (isPlaying) (1.9f + discEnergy * 2.2f) else 0.28f
                    // Convert radians/sec -> degrees
                    haloRotDeg = (haloRotDeg + (dirWave * angularSpeed * dt) * (180f / PI.toFloat())) % 360f

                    // WAVE beat-triggered symmetrical drifting Gaussian pulse pairs
                    val nowSec = animClock
                    val bassNow = if (isPlaying) {
                        if (hasLiveFft) liveBass.coerceIn(0f, 1f)
                        else (0.34f + 0.42f * max(0f, sin(animClock * 1.65f))).coerceIn(0f, 1f)
                    } else 0f
                    val midNow = if (isPlaying) {
                        if (hasLiveFft) liveMid.coerceIn(0f, 1f)
                        else (0.26f + 0.38f * max(0f, cos(animClock * 2.15f))).coerceIn(0f, 1f)
                    } else 0f

                    if (isPlaying) {
                        val prevBass = bassAvg
                        bassAvg = prevBass * 0.89f + bassNow * 0.11f
                        val bassDelta = bassNow - prevBass * 1.06f

                        val prevMid = midAvg
                        midAvg = prevMid * 0.89f + midNow * 0.11f
                        val midDelta = midNow - prevMid * 1.08f

                        fun spawnPair(strength: Float) {
                            beatCount += 1
                            val idx = beatCount
                            val baseCx = 0.2f + ((idx * 0.37f) % 0.46f)
                            val pairDir = if (idx % 2 == 0) 1f else -1f
                            val shift = if (baseCx < 0.45f) 0.105f else -0.105f
                            val drift = 0.14f * pairDir

                            wavePulses.add(
                                LaserWavePulse(
                                    channel = 0,
                                    cx = baseCx,
                                    vx = drift * 0.85f,
                                    sigma = 0.072f,
                                    amp = min(1.0f, 0.56f + strength * 0.48f),
                                    age = 0f,
                                    life = 0.88f,
                                )
                            )
                            wavePulses.add(
                                LaserWavePulse(
                                    channel = 1,
                                    cx = (baseCx + shift).coerceIn(0.14f, 0.86f),
                                    vx = drift,
                                    sigma = 0.086f,
                                    amp = min(1.15f, 0.72f + strength * 0.55f),
                                    age = 0f,
                                    life = 0.96f,
                                )
                            )
                        }

                        if (bassDelta > 0.025f && (nowSec - lastBeatAt) > 0.42f) {
                            lastBeatAt = nowSec
                            val strength = min(1.0f, bassDelta * 5.2f + max(0f, bassNow - 0.35f) * 0.55f)
                            beatPulse = max(beatPulse, 0.55f + strength * 0.45f)
                            spawnPair(strength)
                        } else if (bassNow > 0.5f && (nowSec - lastBeatAt) > 0.78f) {
                            lastBeatAt = nowSec
                            val strength = min(0.85f, (bassNow - 0.32f) * 1.15f)
                            beatPulse = max(beatPulse, 0.42f + strength * 0.4f)
                            spawnPair(strength)
                        }

                        if (midDelta > 0.032f && (nowSec - lastMidBeatAt) > 0.56f && wavePulses.size < 7) {
                            lastMidBeatAt = nowSec
                            val mIdx = beatCount + 1
                            val mCx = if (mIdx % 2 == 0) 0.84f else 0.16f
                            wavePulses.add(
                                LaserWavePulse(
                                    channel = if (mIdx % 2 == 0) 1 else 0,
                                    cx = mCx,
                                    vx = if (mCx > 0.5f) -0.1f else 0.1f,
                                    sigma = 0.064f,
                                    amp = min(0.7f, 0.34f + midDelta * 4.5f),
                                    age = 0f,
                                    life = 0.72f,
                                )
                            )
                        }
                        while (wavePulses.size > 8) {
                            wavePulses.removeAt(0)
                        }
                    }

                    beatPulse *= 0.03f.pow(dt)
                    if (!isPlaying && beatPulse < 0.004f) beatPulse = 0f

                    val ageStep = if (isPlaying) dt else dt * 3.8f
                    var i = wavePulses.lastIndex
                    while (i >= 0) {
                        val p = wavePulses[i]
                        val nextAge = p.age + ageStep
                        if (nextAge >= p.life) {
                            wavePulses.removeAt(i)
                        } else {
                            wavePulses[i] = p.copy(age = nextAge, cx = p.cx + p.vx * dt)
                        }
                        i--
                    }
                }
                lastNs = frameNs
            }
        }
    }

    val effectiveCoverUri = track?.coverUri?.takeIf { it.isNotBlank() } ?: defaultCoverUri.takeIf { it.isNotBlank() }
    val usingDefaultCover = track?.coverUri.isNullOrBlank()

    Box(
        modifier = modifier
            .clip(RoundedCornerShape(18.dp))
            .background(Color(0xFF0F172A))
            .pointerInput(track?.id, mode) {
                detectHorizontalDragGestures(
                    onDragStart = { dragAccum = 0f },
                    onHorizontalDrag = { _, dragAmount -> dragAccum += dragAmount },
                    onDragEnd = {
                        if (dragAccum < -95f) onSwipeNext()
                        else if (dragAccum > 95f) onSwipePrev()
                        dragAccum = 0f
                    },
                    onDragCancel = { dragAccum = 0f },
                )
            },
        contentAlignment = Alignment.Center,
    ) {
        TrackCoverImage(
            coverUri = effectiveCoverUri,
            contentDescription = track?.title ?: "Ảnh bìa",
            defaultCoverScale = if (usingDefaultCover) defaultCoverScale else 100f,
            defaultCoverOffsetX = if (usingDefaultCover) defaultCoverOffsetX else 0f,
            defaultCoverOffsetY = if (usingDefaultCover) defaultCoverOffsetY else 0f,
            modifier = Modifier
                .fillMaxSize()
                .alpha(if (usingDefaultCover) defaultCoverOpacity.coerceIn(0f, 1f) else 1f),
        )

        if (mode == VisualizerMode.COVER) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .border(1.dp, Color.White.copy(alpha = 0.25f), RoundedCornerShape(18.dp))
            )
        } else if (mode == VisualizerMode.LYRICS) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color(0xFF020617).copy(alpha = 0.75f))
            )
        } else {
            val scrimColors = if (mode == VisualizerMode.BARS) {
                listOf(
                    Color(0xFF020617).copy(alpha = 0.42f),
                    Color(0xFF020617).copy(alpha = 0.58f),
                    Color(0xFF020617).copy(alpha = 0.82f),
                )
            } else {
                listOf(
                    Color(0xFF020617).copy(alpha = 0.58f),
                    Color(0xFF020617).copy(alpha = 0.68f),
                    Color(0xFF020617).copy(alpha = 0.76f),
                )
            }
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Brush.verticalGradient(colors = scrimColors))
            )
        }

        when (mode) {
            VisualizerMode.COVER -> Unit

            // Exact TTPodVisualizer.tsx BARS port
            VisualizerMode.BARS -> {
                Canvas(modifier = Modifier.fillMaxSize()) {
                    // Read animClock so Compose schedules draw every frame cleanly
                    @Suppress("UNUSED_VARIABLE")
                    val frameSignal = animClock
                    val width = size.width
                    val height = size.height
                    val barCount = min(48, max(24, floor(width / 14.dp.toPx()).toInt()))
                    if (latestBarCount.intValue != barCount) {
                        latestBarCount.intValue = barCount
                    }
                    val gap = max(3.dp.toPx(), floor(width * 0.005f))
                    val totalGap = gap * (barCount - 1)
                    val barWidth = max(4.dp.toPx(), (width - 16.dp.toPx() - totalGap) / barCount)
                    val startX = (width - (barWidth * barCount + totalGap)) / 2f
                    val baselineY = height - 14.dp.toPx()
                    val maxBarHeight = max(36.dp.toPx(), floor(height * 0.48f))

                    // Baseline stroke
                    drawLine(
                        color = lightColor.copy(alpha = min(0.65f, barAlpha * 0.55f)),
                        start = Offset(startX, baselineY + 1.dp.toPx()),
                        end = Offset(startX + barWidth * barCount + totalGap, baselineY + 1.dp.toPx()),
                        strokeWidth = 1.dp.toPx(),
                    )

                    val topRadius = min(3.dp.toPx(), barWidth / 2f)
                    val bottomRadius = 1.dp.toPx()
                    val topCorner = CornerRadius(topRadius, topRadius)
                    val bottomCorner = CornerRadius(bottomRadius, bottomRadius)

                    val barBrush = Brush.verticalGradient(
                        0.0f to lightColor.copy(alpha = (barAlpha * 0.92f).coerceAtMost(1f)),
                        0.5f to accentColor.copy(alpha = barAlpha),
                        1.0f to darkColor.copy(alpha = min(1f, barAlpha * 1.05f)),
                        startY = baselineY - maxBarHeight,
                        endY = baselineY,
                    )
                    val reflectionColor = accentColor.copy(alpha = barAlpha * 0.30f)
                    val peakColor = lightColor.copy(alpha = min(1f, barAlpha + 0.2f))

                    for (i in 0 until barCount) {
                        val barH = max(2.dp.toPx(), smoothBars[i] * maxBarHeight)
                        val peakH = peakNormBars[i] * maxBarHeight
                        val x = startX + i * (barWidth + gap)
                        val y = baselineY - barH

                        // Rounded top [radius, radius], nearly flat bottom [1dp, 1dp]
                        barPath.reset()
                        barPath.addRoundRect(
                            RoundRect(
                                rect = Rect(x, y, x + barWidth, y + barH),
                                topLeft = topCorner,
                                topRight = topCorner,
                                bottomRight = bottomCorner,
                                bottomLeft = bottomCorner,
                            )
                        )
                        drawPath(path = barPath, brush = barBrush)

                        // Soft floor reflection
                        val reflH = min(12.dp.toPx(), barH * 0.16f)
                        drawRect(
                            color = reflectionColor,
                            topLeft = Offset(x, baselineY + 3.dp.toPx()),
                            size = Size(barWidth, reflH),
                        )

                        // Floating peak cap
                        val peakY = max(4.dp.toPx(), baselineY - peakH - 4.dp.toPx())
                        drawRoundRect(
                            color = peakColor,
                            topLeft = Offset(x, peakY),
                            size = Size(barWidth, 2.5.dp.toPx()),
                            cornerRadius = CornerRadius(1.25.dp.toPx(), 1.25.dp.toPx()),
                        )
                    }
                }
            }

            // Exact TTPodVisualizer.tsx WAVE port — dual hue-shifted glowing laser waves w/ quadratic smoothing
            VisualizerMode.WAVE -> {
                Canvas(modifier = Modifier.fillMaxSize()) {
                    val width = size.width
                    val height = size.height
                    val midY = height * 0.54f
                    val beat = if (isPlaying) beatPulse else 0f
                    val segments = 96
                    val maxAmp = min(height * 0.34f, 74.dp.toPx()).coerceAtLeast(24f)

                    val xs = FloatArray(segments + 1)
                    val disp0 = FloatArray(segments + 1)
                    val disp1 = FloatArray(segments + 1)

                    for (i in 0..segments) {
                        val t = i.toFloat() / segments.toFloat()
                        xs[i] = width * t
                        var sum0 = 0f
                        var sum1 = 0f

                        for (p in wavePulses) {
                            val d = (t - p.cx) / p.sigma
                            if (abs(d) > 3.2f) continue
                            val rise = min(1f, p.age / 0.085f)
                            val fall = max(0f, 1f - p.age / p.life).pow(1.4f)
                            val env = p.amp * sin(rise * PI.toFloat() * 0.5f) * fall
                            val gauss = exp(-0.5f * d * d) * env
                            if (p.channel == 0) sum0 += gauss else sum1 += gauss
                        }

                        disp0[i] = maxAmp * tanh(sum0)
                        disp1[i] = maxAmp * tanh(sum1)
                    }

                    fun buildSmoothSymmetricPath(disps: FloatArray, sign: Float): Path {
                        return Path().apply {
                            moveTo(xs[0], midY + sign * disps[0])
                            for (i in 1 until xs.size - 1) {
                                val xc = (xs[i] + xs[i + 1]) * 0.5f
                                val yc = midY + sign * ((disps[i] + disps[i + 1]) * 0.5f)
                                quadraticTo(xs[i], midY + sign * disps[i], xc, yc)
                            }
                            val last = xs.lastIndex
                            lineTo(xs[last], midY + sign * disps[last])
                        }
                    }

                    val upper1 = buildSmoothSymmetricPath(disp1, -1f)
                    val lower1 = buildSmoothSymmetricPath(disp1, 1f)
                    val upper0 = buildSmoothSymmetricPath(disp0, -1f)
                    val lower0 = buildSmoothSymmetricPath(disp0, 1f)

                    val coreAlpha = min(1f, 0.45f + barAlpha * 0.55f)
                    val laser1Outer = accentColor.copy(alpha = barAlpha * 0.28f)
                    val laser1Mid = accentColor.copy(alpha = min(1f, barAlpha * 0.94f))
                    val laser1Core = laserCore1.copy(alpha = coreAlpha)

                    val silverOuter = silverTint.copy(alpha = barAlpha * 0.22f)
                    val silverMid = Color(0xFFE8F2FF).copy(alpha = min(1f, barAlpha * 0.88f))
                    val silverCore = Color.White.copy(alpha = min(1f, 0.62f + barAlpha * 0.38f))

                    // Layer 1: Halo glow
                    val halo1Stroke = Stroke((9.5f + beat * 4.5f).dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
                    val halo0Stroke = Stroke((7.0f + beat * 3.0f).dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
                    drawPath(upper1, color = laser1Outer, style = halo1Stroke)
                    drawPath(lower1, color = laser1Outer, style = halo1Stroke)
                    drawPath(upper0, color = silverOuter, style = halo0Stroke)
                    drawPath(lower0, color = silverOuter, style = halo0Stroke)

                    // Layer 2: Primary accent symmetric laser beams
                    val mid1Stroke = Stroke((3.2f + beat * 0.9f).dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
                    val core1Stroke = Stroke(1.35.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
                    drawPath(upper1, color = laser1Mid, style = mid1Stroke)
                    drawPath(lower1, color = laser1Mid, style = mid1Stroke)
                    drawPath(upper1, color = laser1Core, style = core1Stroke)
                    drawPath(lower1, color = laser1Core, style = core1Stroke)

                    // Layer 3: Interwoven silver-white symmetric laser beams
                    val mid0Stroke = Stroke((2.5f + beat * 0.7f).dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
                    val core0Stroke = Stroke(1.15.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
                    drawPath(upper0, color = silverMid, style = mid0Stroke)
                    drawPath(lower0, color = silverMid, style = mid0Stroke)
                    drawPath(upper0, color = silverCore, style = core0Stroke)
                    drawPath(lower0, color = silverCore, style = core0Stroke)
                }
            }

            // Exact TTPodVisualizer.tsx DISC port — 3 white oscillating arcs scaled by barOpacity
            VisualizerMode.DISC -> {
                val discSizeDp = 108.dp
                Canvas(modifier = Modifier.fillMaxSize()) {
                    val center = Offset(size.width / 2f, size.height / 2f)
                    val minSide = min(size.width, size.height)
                    val discR = max(32.dp.toPx(), min(minSide * 0.36f, discSizeDp.toPx() / 2f))
                    val ringR = min(minSide * 0.44f, discR + 10.5.dp.toPx())
                    val topLeft = Offset(center.x - ringR, center.y - ringR)
                    val arcSize = Size(ringR * 2f, ringR * 2f)
                    val energy = discEnergy.coerceIn(0f, 1f)
                    val arcSpan = 85f

                    val outerColor = Color.White.copy(alpha = barAlpha * 0.28f)
                    val midColor = Color.White.copy(alpha = min(1f, 0.45f + barAlpha * 0.50f))
                    val coreColor = Color.White.copy(alpha = min(1f, 0.78f + barAlpha * 0.22f))

                    for (k in 0 until 3) {
                        val centerAngle = haloRotDeg + k * 120f
                        val startA = centerAngle - arcSpan * 0.5f
                        drawArc(
                            color = outerColor,
                            startAngle = startA,
                            sweepAngle = arcSpan,
                            useCenter = false,
                            topLeft = topLeft,
                            size = arcSize,
                            style = Stroke(width = (15f + energy * 3.0f).dp.toPx(), cap = StrokeCap.Round),
                        )
                        drawArc(
                            color = midColor,
                            startAngle = startA,
                            sweepAngle = arcSpan,
                            useCenter = false,
                            topLeft = topLeft,
                            size = arcSize,
                            style = Stroke(width = 8.5.dp.toPx(), cap = StrokeCap.Round),
                        )
                        drawArc(
                            color = coreColor,
                            startAngle = startA,
                            sweepAngle = arcSpan,
                            useCenter = false,
                            topLeft = topLeft,
                            size = arcSize,
                            style = Stroke(width = 3.0.dp.toPx(), cap = StrokeCap.Round),
                        )
                    }
                }

                Surface(
                    shape = CircleShape,
                    shadowElevation = 10.dp,
                    color = Color.White,
                    modifier = Modifier
                        .size(discSizeDp)
                        .border(2.dp, Color(0xFFE2E8F0), CircleShape)
                        .graphicsLayer { rotationZ = discCoverAngle },
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        TrackCoverImage(
                            coverUri = effectiveCoverUri,
                            contentDescription = track?.title ?: "Đĩa nhạc",
                            defaultCoverScale = if (usingDefaultCover) defaultCoverScale else 100f,
                            defaultCoverOffsetX = if (usingDefaultCover) defaultCoverOffsetX else 0f,
                            defaultCoverOffsetY = if (usingDefaultCover) defaultCoverOffsetY else 0f,
                            modifier = Modifier
                                .fillMaxSize()
                                .padding(4.dp)
                                .clip(CircleShape),
                        )
                        Box(
                            modifier = Modifier
                                .size(24.dp)
                                .clip(CircleShape)
                                .background(Color.White.copy(alpha = 0.94f))
                                .border(2.dp, Color(0xFFE2E8F0), CircleShape)
                        )
                    }
                }
            }

            VisualizerMode.LYRICS -> {
                InlineStageLyricsOverlay(
                    track = track,
                    lyrics = lyrics,
                    rawLyrics = rawLyrics,
                    activeIndex = activeLyricIndex,
                    positionMs = positionMs,
                    durationMs = durationMs,
                    isPlaying = isPlaying,
                    isSearchingOnline = isSearchingLyrics,
                    searchError = lyricsSearchError,
                    openEditorSeq = openLyricsEditorSeq,
                    onSeekToSec = onSeekToSec,
                    onTogglePlayPause = onTogglePlayPause,
                    onSearchOnline = onSearchLyricsOnline,
                    onSaveLyrics = onSaveLyrics,
                    onDeleteLyrics = onDeleteLyrics,
                )
            }
        }

        // Top-right Audio Quality Badge stacked vertically matching TTPodVisualizer.tsx
        if (track != null && mode != VisualizerMode.LYRICS) {
            AudioQualityBadgeOverlay(
                track = track,
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .padding(10.dp),
            )
        }
    }
}

@Composable
private fun AudioQualityBadgeOverlay(
    track: Track,
    modifier: Modifier = Modifier,
) {
    val isHiRes = track.isHiRes
    val isLossless = track.isHiFi
    val badgeLabel = when {
        isHiRes -> "Hires-Audio"
        isLossless -> "Lossless"
        else -> null
    }
    // 60% transparent (40% opacity) translucent glass pills
    val badgeBg = (if (isHiRes) Color(0xFF22C55E) else Color(0xFFF97316)).copy(alpha = 0.40f)
    val badgeBorder = (if (isHiRes) Color(0xFF4ADE80) else Color(0xFFFB923C)).copy(alpha = 0.72f)
    val detailBg = Color(0xFF0F172A).copy(alpha = 0.40f)
    val detailTextColor = when {
        isHiRes -> Color(0xFFBBF7D0)
        isLossless -> Color(0xFFFED7AA)
        else -> Color.White.copy(alpha = 0.96f)
    }
    val detailBorder = when {
        isHiRes -> Color(0xFF86EFAC).copy(alpha = 0.70f)
        isLossless -> Color(0xFFFDBA74).copy(alpha = 0.70f)
        else -> Color.White.copy(alpha = 0.48f)
    }
    val textShadow = Shadow(color = Color(0x99000000), offset = Offset(0f, 1f), blurRadius = 2.5f)
    val spec = track.qualityBadge()

    Column(
        horizontalAlignment = Alignment.End,
        verticalArrangement = Arrangement.spacedBy(4.dp),
        modifier = modifier,
    ) {
        if (badgeLabel != null) {
            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(6.dp))
                    .background(badgeBg)
                    .border(1.dp, badgeBorder, RoundedCornerShape(6.dp))
                    .padding(horizontal = 7.dp, vertical = 2.dp),
            ) {
                Text(
                    text = badgeLabel,
                    fontSize = 9.5.sp,
                    fontWeight = FontWeight.ExtraBold,
                    color = Color.White,
                    style = TextStyle(shadow = textShadow),
                )
            }
        }
        if (spec.isNotBlank()) {
            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(6.dp))
                    .background(detailBg)
                    .border(1.dp, detailBorder, RoundedCornerShape(6.dp))
                    .padding(horizontal = 6.dp, vertical = 2.dp),
            ) {
                Text(
                    text = spec,
                    fontSize = 9.5.sp,
                    fontWeight = FontWeight.Bold,
                    color = detailTextColor,
                    style = TextStyle(shadow = textShadow),
                )
            }
        }
    }
}

@Composable
fun TrackCoverImage(
    coverUri: String?,
    contentDescription: String,
    modifier: Modifier = Modifier,
    defaultCoverUri: String? = null,
    defaultCoverOpacity: Float = 1f,
    defaultCoverScale: Float = 100f,
    defaultCoverOffsetX: Float = 0f,
    defaultCoverOffsetY: Float = 0f,
) {
    val usingCustomOrDefault = coverUri.isNullOrBlank()
    val resolvedUri = coverUri?.takeIf { it.isNotBlank() } ?: defaultCoverUri?.takeIf { it.isNotBlank() }
    val imageAlpha = if (usingCustomOrDefault) defaultCoverOpacity.coerceIn(0f, 1f) else 1f
    val scaleFactor = if (usingCustomOrDefault) (defaultCoverScale / 100f).coerceIn(0.5f, 4f) else 1f

    val transformModifier = modifier
        .alpha(imageAlpha)
        .graphicsLayer {
            scaleX = scaleFactor
            scaleY = scaleFactor
            if (usingCustomOrDefault) {
                translationX = size.width * (defaultCoverOffsetX / 100f)
                translationY = size.height * (defaultCoverOffsetY / 100f)
            }
        }

    if (resolvedUri != null) {
        AsyncImage(
            model = resolvedUri,
            contentDescription = contentDescription,
            contentScale = ContentScale.Crop,
            error = painterResource(id = R.drawable.default_minimal_cover),
            placeholder = painterResource(id = R.drawable.default_minimal_cover),
            modifier = transformModifier,
        )
    } else {
        Image(
            painter = painterResource(id = R.drawable.default_minimal_cover),
            contentDescription = contentDescription,
            contentScale = ContentScale.Crop,
            modifier = transformModifier,
        )
    }
}
