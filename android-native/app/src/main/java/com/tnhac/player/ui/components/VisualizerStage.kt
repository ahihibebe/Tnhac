package com.tnhac.player.ui.components

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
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
import androidx.compose.ui.unit.dp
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
import kotlin.math.sin

@Composable
fun VisualizerStage(
    track: Track?,
    mode: VisualizerMode,
    barColorHex: Long,
    barOpacity: Float,
    defaultCoverUri: String,
    defaultCoverOpacity: Float,
    isPlaying: Boolean,
    visualizerFrame: VisualizerFrame,
    lyrics: List<LyricLine>,
    rawLyrics: String,
    activeLyricIndex: Int,
    openLyricsEditorSeq: Int,
    onSeekToSec: (Double) -> Unit,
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
    var beatPulse by remember { mutableFloatStateOf(0f) }
    var prevBass by remember { mutableFloatStateOf(0f) }
    var beatTriggerCount by remember { mutableIntStateOf(0) }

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

    LaunchedEffect(liveBass, isPlaying) {
        if (isPlaying && liveBass - prevBass > 0.11f) {
            beatPulse = max(beatPulse, (liveBass * 1.15f).coerceIn(0.25f, 1f))
            beatTriggerCount++
        }
        prevBass = liveBass
    }

    val arcTransition = rememberInfiniteTransition(label = "discArcs")
    val ring1Rot by arcTransition.animateFloat(
        initialValue = 0f,
        targetValue = 360f,
        animationSpec = infiniteRepeatable(tween(9000, easing = LinearEasing)),
        label = "ring1",
    )
    val ring2Rot by arcTransition.animateFloat(
        initialValue = 360f,
        targetValue = 0f,
        animationSpec = infiniteRepeatable(tween(6500, easing = LinearEasing)),
        label = "ring2",
    )
    val ring3Rot by arcTransition.animateFloat(
        initialValue = 0f,
        targetValue = 360f,
        animationSpec = infiniteRepeatable(tween(12000, easing = LinearEasing)),
        label = "ring3",
    )

    val effectiveCoverUri = track?.coverUri?.takeIf { it.isNotBlank() } ?: defaultCoverUri.takeIf { it.isNotBlank() }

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
        // Cover backdrop (uses custom default cover & opacity when track has no embedded cover)
        TrackCoverImage(
            coverUri = effectiveCoverUri,
            contentDescription = track?.title ?: "Ảnh bìa",
            modifier = Modifier
                .fillMaxSize()
                .alpha(if (track?.coverUri.isNullOrBlank()) defaultCoverOpacity.coerceIn(0f, 1f) else 1f),
        )

        // Heavy cover darkening in BARS, WAVE, DISC, LYRICS so foreground visuals pop clearly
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

                        // Floor reflection underneath baseline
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

                        // Crisp floating peak cap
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
                    val amp = ((0.18f + beatPulse * 0.82f) * (h * 0.26f)).coerceAtMost(h * 0.34f)
                    val segments = 96

                    // Horizontal laser centerline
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
                        strokeWidth = 2.dp.toPx(),
                    )

                    if (amp > 2f) {
                        val upperAccent = Path()
                        val lowerAccent = Path()
                        val upperSilver = Path()
                        val lowerSilver = Path()
                        val freqShift = (beatTriggerCount % 3) * 0.05f

                        for (s in 0..segments) {
                            val u = s.toFloat() / segments.toFloat()
                            val x = u * w
                            val bellPrimary = exp(-((u - (0.36f + freqShift)) * (u - (0.36f + freqShift))) / 0.022f)
                            val bellSecondary = exp(-((u - (0.64f - freqShift)) * (u - (0.64f - freqShift))) / 0.022f)
                            val edgeTaper = sin(u * PI.toFloat())
                            val yOffsetA = amp * (0.85f * bellPrimary + 0.65f * bellSecondary) * edgeTaper
                            val yOffsetB = amp * (0.58f * bellPrimary + 0.92f * bellSecondary) * edgeTaper

                            if (s == 0) {
                                upperAccent.moveTo(x, midY - yOffsetA)
                                lowerAccent.moveTo(x, midY + yOffsetA)
                                upperSilver.moveTo(x, midY - yOffsetB)
                                lowerSilver.moveTo(x, midY + yOffsetB)
                            } else {
                                upperAccent.lineTo(x, midY - yOffsetA)
                                lowerAccent.lineTo(x, midY + yOffsetA)
                                upperSilver.lineTo(x, midY - yOffsetB)
                                lowerSilver.lineTo(x, midY + yOffsetB)
                            }
                        }

                        drawPath(
                            path = upperAccent,
                            color = accentColor.copy(alpha = 0.44f),
                            style = Stroke(width = 7.dp.toPx(), cap = StrokeCap.Round),
                        )
                        drawPath(
                            path = lowerAccent,
                            color = accentColor.copy(alpha = 0.44f),
                            style = Stroke(width = 7.dp.toPx(), cap = StrokeCap.Round),
                        )
                        drawPath(
                            path = upperAccent,
                            color = accentColor,
                            style = Stroke(width = 2.6.dp.toPx(), cap = StrokeCap.Round),
                        )
                        drawPath(
                            path = lowerAccent,
                            color = accentColor,
                            style = Stroke(width = 2.6.dp.toPx(), cap = StrokeCap.Round),
                        )
                        drawPath(
                            path = upperSilver,
                            color = Color.White.copy(alpha = 0.92f),
                            style = Stroke(width = 2.2.dp.toPx(), cap = StrokeCap.Round),
                        )
                        drawPath(
                            path = lowerSilver,
                            color = Color.White.copy(alpha = 0.92f),
                            style = Stroke(width = 2.2.dp.toPx(), cap = StrokeCap.Round),
                        )
                    }
                }
            }

            VisualizerMode.DISC -> {
                // 3 rotating white halo arcs around the spinning center vinyl disc
                Canvas(modifier = Modifier.fillMaxSize()) {
                    val center = Offset(size.width / 2f, size.height / 2f)
                    val baseR = size.minDimension * 0.28f
                    val rings = listOf(
                        Triple(baseR * 1.15f, ring1Rot, 5.5.dp.toPx()),
                        Triple(baseR * 1.32f, ring2Rot, 4.5.dp.toPx()),
                        Triple(baseR * 1.48f, ring3Rot, 3.6.dp.toPx()),
                    )
                    rings.forEachIndexed { idx, (radius, rot, strokeW) ->
                        val topLeft = Offset(center.x - radius, center.y - radius)
                        val arcSize = Size(radius * 2f, radius * 2f)
                        val startA = if (isPlaying) rot else idx * 40f
                        for (seg in 0 until 2) {
                            val angle = startA + seg * 180f
                            drawArc(
                                color = Color.White.copy(alpha = 0.22f),
                                startAngle = angle,
                                sweepAngle = 116f,
                                useCenter = false,
                                topLeft = topLeft,
                                size = arcSize,
                                style = Stroke(width = strokeW * 2.1f, cap = StrokeCap.Round),
                            )
                            drawArc(
                                color = Color.White.copy(alpha = 0.94f),
                                startAngle = angle,
                                sweepAngle = 116f,
                                useCenter = false,
                                topLeft = topLeft,
                                size = arcSize,
                                style = Stroke(width = strokeW, cap = StrokeCap.Round),
                            )
                        }
                    }
                }

                Surface(
                    shape = CircleShape,
                    shadowElevation = 10.dp,
                    color = Color(0xFF1E293B),
                    modifier = Modifier
                        .size(144.dp)
                        .graphicsLayer { rotationZ = discAngle },
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        TrackCoverImage(
                            coverUri = effectiveCoverUri,
                            contentDescription = track?.title ?: "Đĩa nhạc",
                            modifier = Modifier
                                .fillMaxSize()
                                .padding(6.dp)
                                .clip(CircleShape),
                        )
                        Box(
                            modifier = Modifier
                                .size(22.dp)
                                .clip(CircleShape)
                                .background(Color.White.copy(alpha = 0.92f))
                        )
                    }
                }
            }

            VisualizerMode.LYRICS -> {
                InlineStageLyricsOverlay(
                    lyrics = lyrics,
                    rawLyrics = rawLyrics,
                    activeIndex = activeLyricIndex,
                    openEditorSeq = openLyricsEditorSeq,
                    onSeekToSec = onSeekToSec,
                    onSaveLyrics = onSaveLyrics,
                    onDeleteLyrics = onDeleteLyrics,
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
) {
    val resolvedUri = coverUri?.takeIf { it.isNotBlank() } ?: defaultCoverUri?.takeIf { it.isNotBlank() }
    val imageAlpha = if (coverUri.isNullOrBlank()) defaultCoverOpacity.coerceIn(0f, 1f) else 1f
    if (resolvedUri != null) {
        AsyncImage(
            model = resolvedUri,
            contentDescription = contentDescription,
            contentScale = ContentScale.Crop,
            error = painterResource(id = R.drawable.widget_knitted_default_icon),
            placeholder = painterResource(id = R.drawable.widget_knitted_default_icon),
            modifier = modifier.alpha(imageAlpha),
        )
    } else {
        Image(
            painter = painterResource(id = R.drawable.widget_knitted_default_icon),
            contentDescription = contentDescription,
            contentScale = ContentScale.Crop,
            modifier = modifier.alpha(imageAlpha),
        )
    }
}
