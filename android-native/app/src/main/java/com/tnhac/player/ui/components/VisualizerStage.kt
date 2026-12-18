package com.tnhac.player.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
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
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import com.tnhac.player.R
import com.tnhac.player.model.LyricLine
import com.tnhac.player.model.Track
import com.tnhac.player.model.VisualizerMode
import com.tnhac.player.player.VisualizerFrame
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.tanh

private data class LaserWavePulse(
    val xNorm: Float,
    val vxNorm: Float,
    val amp: Float,
    val sigma: Float,
    val channel: Int, // 0 = silver-white, 1 = accent color
)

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
    val clampedBarAlpha = barOpacity.coerceIn(0.10f, 1.0f)
    var dragAccum by remember { mutableFloatStateOf(0f) }
    var animClock by remember { mutableFloatStateOf(0f) }
    var discAngle by remember { mutableFloatStateOf(0f) }
    var haloRotDeg by remember { mutableFloatStateOf(0f) }
    var beatPulse by remember { mutableFloatStateOf(0f) }
    var prevBass by remember { mutableFloatStateOf(0f) }
    var prevMid by remember { mutableFloatStateOf(0f) }
    val wavePulses = remember { mutableStateListOf<LaserWavePulse>() }

    LaunchedEffect(isPlaying, mode) {
        if (!isPlaying) return@LaunchedEffect
        var lastNs = 0L
        while (true) {
            withFrameNanos { frameNs ->
                if (lastNs != 0L) {
                    val dt = ((frameNs - lastNs) / 1_000_000_000f).coerceIn(0f, 0.05f)
                    animClock += dt
                    discAngle = (discAngle + dt * 36f) % 360f
                    beatPulse = max(0f, beatPulse - dt * 2.5f)
                    // v1.68 oscillating 3-arc halo angular velocity
                    val energy = beatPulse.coerceIn(0f, 1f)
                    val osc = tanh((sin(animClock * 0.85) * 2.6).toFloat())
                    haloRotDeg = (haloRotDeg + osc * (1.9f + energy * 2.2f) * (dt * 60f)) % 360f

                    // Advance & decay traveling laser pulses
                    val updated = wavePulses.mapNotNull { p ->
                        val nextX = p.xNorm + p.vxNorm * dt
                        val nextAmp = p.amp * (1f - dt * 1.45f)
                        if (nextAmp < 0.03f || nextX < -0.15f || nextX > 1.15f) null
                        else p.copy(xNorm = nextX, amp = nextAmp)
                    }
                    wavePulses.clear()
                    wavePulses.addAll(updated)
                }
                lastNs = frameNs
            }
        }
    }

    val effectiveBands = remember(visualizerFrame, animClock, isPlaying) {
        if (visualizerFrame.isLiveFft) {
            visualizerFrame.bands
        } else if (!isPlaying) {
            List(28) { 0.05f }
        } else {
            List(28) { idx ->
                val phase = animClock * (3.2f + (idx % 5) * 0.6f) + idx * 0.42f
                val env = 0.25f + 0.55f * (0.5f + 0.5f * sin(phase)) *
                    (0.65f + 0.35f * cos(animClock * 1.9f + idx * 0.19f))
                env.coerceIn(0.06f, 0.96f)
            }
        }
    }

    val liveBass = if (visualizerFrame.isLiveFft) {
        visualizerFrame.bass
    } else if (isPlaying) {
        0.35f + 0.45f * max(0f, sin(animClock * 4.4f))
    } else {
        0f
    }

    val liveMid = if (visualizerFrame.isLiveFft) {
        visualizerFrame.bands.drop(8).take(10).average().toFloat().coerceIn(0f, 1f)
    } else if (isPlaying) {
        0.28f + 0.40f * max(0f, cos(animClock * 5.6f))
    } else {
        0f
    }

    LaunchedEffect(liveBass, liveMid, isPlaying) {
        if (isPlaying) {
            if (liveBass - prevBass > 0.10f && wavePulses.size < 16) {
                beatPulse = max(beatPulse, (liveBass * 1.15f).coerceIn(0.25f, 1f))
                val fromLeft = (wavePulses.size % 2 == 0)
                wavePulses.add(
                    LaserWavePulse(
                        xNorm = if (fromLeft) 0.14f else 0.86f,
                        vxNorm = if (fromLeft) 0.42f else -0.42f,
                        amp = (0.48f + liveBass * 0.6f).coerceIn(0.35f, 1.1f),
                        sigma = 0.085f,
                        channel = 1,
                    )
                )
            }
            if (liveMid - prevMid > 0.09f && wavePulses.size < 16) {
                val fromLeft = (wavePulses.size % 2 != 0)
                wavePulses.add(
                    LaserWavePulse(
                        xNorm = if (fromLeft) 0.22f else 0.78f,
                        vxNorm = if (fromLeft) 0.55f else -0.55f,
                        amp = (0.40f + liveMid * 0.55f).coerceIn(0.30f, 0.95f),
                        sigma = 0.072f,
                        channel = 0,
                    )
                )
            }
        }
        prevBass = liveBass
        prevMid = liveMid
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

        if (mode != VisualizerMode.COVER) {
            val topAlpha = if (mode == VisualizerMode.LYRICS) 0.72f else 0.58f
            val midAlpha = if (mode == VisualizerMode.LYRICS) 0.68f else 0.54f
            val botAlpha = if (mode == VisualizerMode.LYRICS) 0.84f else 0.78f
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(
                        Brush.verticalGradient(
                            colors = listOf(
                                Color.Black.copy(alpha = topAlpha),
                                Color.Black.copy(alpha = midAlpha),
                                Color.Black.copy(alpha = botAlpha),
                            )
                        )
                    )
            )
        }

        when (mode) {
            VisualizerMode.COVER -> Unit

            VisualizerMode.BARS -> {
                val peakHeights = remember { FloatArray(28) }
                Canvas(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(horizontal = 16.dp, vertical = 18.dp)
                ) {
                    val count = effectiveBands.size
                    val totalW = size.width
                    val h = size.height
                    val step = totalW / count
                    val barW = (step * 0.62f).coerceAtLeast(3.dp.toPx())
                    val baselineY = h * 0.84f
                    val maxBarH = h * 0.68f
                    val maxReflectH = h * 0.14f

                    for (i in 0 until count) {
                        val v = effectiveBands[i].coerceIn(0.03f, 1f)
                        if (v > peakHeights[i]) {
                            peakHeights[i] = v
                        } else {
                            peakHeights[i] = max(v, peakHeights[i] - 0.012f)
                        }
                        val barH = max(4.dp.toPx(), v * maxBarH)
                        val left = i * step + (step - barW) / 2f
                        val top = baselineY - barH

                        drawRoundRect(
                            brush = Brush.verticalGradient(
                                colors = listOf(
                                    Color.White.copy(alpha = (0.95f * clampedBarAlpha).coerceAtMost(1f)),
                                    accentColor.copy(alpha = (0.92f * clampedBarAlpha).coerceAtMost(1f)),
                                    accentColor.copy(alpha = (0.45f * clampedBarAlpha).coerceAtMost(1f)),
                                ),
                                startY = top,
                                endY = baselineY,
                            ),
                            topLeft = Offset(left, top),
                            size = Size(barW, barH),
                            cornerRadius = CornerRadius(barW / 2f, barW / 2f),
                        )

                        val reflH = (barH * 0.22f).coerceAtMost(maxReflectH)
                        drawRoundRect(
                            brush = Brush.verticalGradient(
                                colors = listOf(
                                    accentColor.copy(alpha = 0.26f * clampedBarAlpha),
                                    Color.Transparent,
                                ),
                                startY = baselineY + 2.dp.toPx(),
                                endY = baselineY + 2.dp.toPx() + reflH,
                            ),
                            topLeft = Offset(left, baselineY + 2.dp.toPx()),
                            size = Size(barW, reflH),
                            cornerRadius = CornerRadius(barW / 2f, barW / 2f),
                        )

                        val capY = (baselineY - peakHeights[i] * maxBarH - 5.dp.toPx()).coerceAtLeast(0f)
                        drawRoundRect(
                            color = Color.White.copy(alpha = 0.94f),
                            topLeft = Offset(left, capY),
                            size = Size(barW, 2.8.dp.toPx()),
                            cornerRadius = CornerRadius(2.dp.toPx(), 2.dp.toPx()),
                        )
                    }
                }
            }

            VisualizerMode.WAVE -> {
                Canvas(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(horizontal = 14.dp)
                ) {
                    val w = size.width
                    val h = size.height
                    val midY = h * 0.5f
                    val maxAmp = (h * 0.34f).coerceAtLeast(24f)
                    val segments = 96

                    drawLine(
                        brush = Brush.horizontalGradient(
                            colors = listOf(
                                Color.Transparent,
                                Color.White.copy(alpha = 0.88f),
                                accentColor.copy(alpha = 0.95f),
                                Color.White.copy(alpha = 0.88f),
                                Color.Transparent,
                            )
                        ),
                        start = Offset(0f, midY),
                        end = Offset(w, midY),
                        strokeWidth = 1.8.dp.toPx(),
                    )

                    val upperSilver = Path()
                    val lowerSilver = Path()
                    val upperAccent = Path()
                    val lowerAccent = Path()
                    val idleAmp = if (isPlaying) 0.14f else 0.03f

                    for (s in 0..segments) {
                        val u = s.toFloat() / segments.toFloat()
                        val x = u * w
                        val edgeTaper = sin(u * PI.toFloat())
                        var sum0 = idleAmp * exp(-((u - 0.35f) * (u - 0.35f)) / 0.035f)
                        var sum1 = idleAmp * exp(-((u - 0.65f) * (u - 0.65f)) / 0.035f)
                        for (p in wavePulses) {
                            val d = (u - p.xNorm) / p.sigma
                            val g = p.amp * exp(-(d * d))
                            if (p.channel == 0) sum0 += g else sum1 += g
                        }
                        val disp0 = tanh(sum0) * maxAmp * edgeTaper
                        val disp1 = tanh(sum1) * maxAmp * edgeTaper

                        if (s == 0) {
                            upperSilver.moveTo(x, midY - disp0)
                            lowerSilver.moveTo(x, midY + disp0)
                            upperAccent.moveTo(x, midY - disp1)
                            lowerAccent.moveTo(x, midY + disp1)
                        } else {
                            upperSilver.lineTo(x, midY - disp0)
                            lowerSilver.lineTo(x, midY + disp0)
                            upperAccent.lineTo(x, midY - disp1)
                            lowerAccent.lineTo(x, midY + disp1)
                        }
                    }

                    val haloW = (9.5f + beatPulse * 4.5f).dp.toPx()
                    val midW = (3.2f + beatPulse * 0.9f).dp.toPx()
                    val coreW = 1.35.dp.toPx()

                    drawPath(upperAccent, color = accentColor.copy(alpha = 0.28f), style = Stroke(haloW, cap = StrokeCap.Round))
                    drawPath(lowerAccent, color = accentColor.copy(alpha = 0.28f), style = Stroke(haloW, cap = StrokeCap.Round))
                    drawPath(upperAccent, color = accentColor, style = Stroke(midW, cap = StrokeCap.Round))
                    drawPath(lowerAccent, color = accentColor, style = Stroke(midW, cap = StrokeCap.Round))
                    drawPath(upperAccent, color = Color.White.copy(alpha = 0.92f), style = Stroke(coreW, cap = StrokeCap.Round))
                    drawPath(lowerAccent, color = Color.White.copy(alpha = 0.92f), style = Stroke(coreW, cap = StrokeCap.Round))

                    drawPath(upperSilver, color = Color.White.copy(alpha = 0.22f), style = Stroke(haloW * 0.8f, cap = StrokeCap.Round))
                    drawPath(lowerSilver, color = Color.White.copy(alpha = 0.22f), style = Stroke(haloW * 0.8f, cap = StrokeCap.Round))
                    drawPath(upperSilver, color = Color.White.copy(alpha = 0.94f), style = Stroke(midW * 0.72f, cap = StrokeCap.Round))
                    drawPath(lowerSilver, color = Color.White.copy(alpha = 0.94f), style = Stroke(midW * 0.72f, cap = StrokeCap.Round))
                }
            }

            VisualizerMode.DISC -> {
                // v1.68 single halo ring with 3 symmetric ~85deg white arcs spaced 120deg apart
                val discSizeDp = 148.dp
                Canvas(modifier = Modifier.fillMaxSize()) {
                    val center = Offset(size.width / 2f, size.height / 2f)
                    val discR = discSizeDp.toPx() / 2f
                    val ringR = discR + 10.5.dp.toPx()
                    val topLeft = Offset(center.x - ringR, center.y - ringR)
                    val arcSize = Size(ringR * 2f, ringR * 2f)
                    val baseAngle = if (isPlaying) haloRotDeg else 0f

                    for (k in 0 until 3) {
                        val startA = baseAngle + k * 120f
                        drawArc(
                            color = Color.White.copy(alpha = 0.20f),
                            startAngle = startA,
                            sweepAngle = 85f,
                            useCenter = false,
                            topLeft = topLeft,
                            size = arcSize,
                            style = Stroke(width = 8.dp.toPx(), cap = StrokeCap.Round),
                        )
                        drawArc(
                            color = Color.White.copy(alpha = 0.62f),
                            startAngle = startA,
                            sweepAngle = 85f,
                            useCenter = false,
                            topLeft = topLeft,
                            size = arcSize,
                            style = Stroke(width = 3.8.dp.toPx(), cap = StrokeCap.Round),
                        )
                        drawArc(
                            color = Color.White.copy(alpha = 0.96f),
                            startAngle = startA,
                            sweepAngle = 85f,
                            useCenter = false,
                            topLeft = topLeft,
                            size = arcSize,
                            style = Stroke(width = 1.8.dp.toPx(), cap = StrokeCap.Round),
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
                        .graphicsLayer { rotationZ = discAngle },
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

        // Top-right Audio Quality Badge (Hires-Audio / Lossless) matching TTPodVisualizer.tsx
        if (track != null && mode != VisualizerMode.LYRICS && (track.isHiRes || track.isHiFi)) {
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
    val badgeLabel = if (isHiRes) "Hires-Audio" else "Lossless"
    val badgeBg = if (isHiRes) Color(0xFF047857) else Color(0xFFD97706)
    val detailBg = Color.White.copy(alpha = 0.92f)
    val detailTextColor = if (isHiRes) Color(0xFF065F46) else Color(0xFF92400E)
    val detailBorder = if (isHiRes) Color(0xFF34D399) else Color(0xFFFBBF24)
    val spec = track.qualityBadge()

    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
        modifier = modifier,
    ) {
        Box(
            modifier = Modifier
                .clip(RoundedCornerShape(6.dp))
                .background(badgeBg)
                .padding(horizontal = 6.dp, vertical = 2.dp),
        ) {
            Text(
                text = badgeLabel,
                fontSize = 9.5.sp,
                fontWeight = FontWeight.ExtraBold,
                color = Color.White,
            )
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
