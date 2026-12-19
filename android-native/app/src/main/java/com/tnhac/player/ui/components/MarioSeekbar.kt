package com.tnhac.player.ui.components

import androidx.compose.animation.core.EaseInOutSine
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.tnhac.player.model.SeekbarStyle
import com.tnhac.player.ui.theme.LocalTnhacPalette
import kotlin.math.abs
import kotlin.math.sin

@Composable
fun MarioSeekbar(
    currentPositionMs: Long,
    durationMs: Long,
    isPlaying: Boolean,
    hasTrack: Boolean,
    seekbarStyle: SeekbarStyle,
    onSeekMs: (Long) -> Unit,
    modifier: Modifier = Modifier,
) {
    val palette = LocalTnhacPalette.current
    val safeDur = durationMs.coerceAtLeast(1L)
    val liveProgress = if (hasTrack) (currentPositionMs.toFloat() / safeDur.toFloat()).coerceIn(0f, 1f) else 0f

    var isDragging by remember { mutableStateOf(false) }
    var dragFraction by remember { mutableFloatStateOf(liveProgress) }
    val displayFraction = if (isDragging) dragFraction else liveProgress

    val transition = rememberInfiniteTransition(label = "runnerAnim")
    val bouncePhase by transition.animateFloat(
        initialValue = 0f,
        targetValue = (Math.PI * 2.0).toFloat(),
        animationSpec = infiniteRepeatable(tween(640, easing = EaseInOutSine), RepeatMode.Restart),
        label = "bounce",
    )

    // v1.68 behavior: run smoothly when playing, gentle idle jump bounce when paused!
    val runBobDp = if (isPlaying || isDragging) {
        abs(sin(bouncePhase)) * 3.8f
    } else if (hasTrack) {
        abs(sin(bouncePhase * 0.5f)) * 2.4f
    } else 0f
    val hitEndBlock = displayFraction >= 0.985f && (isDragging || isPlaying)

    Box(
        modifier = modifier
            .fillMaxWidth()
            .height(36.dp)
            .pointerInput(hasTrack, safeDur) {
                if (!hasTrack) return@pointerInput
                detectTapGestures { offset ->
                    val frac = (offset.x / size.width.toFloat().coerceAtLeast(1f)).coerceIn(0f, 1f)
                    onSeekMs((frac * safeDur).toLong())
                }
            }
            .pointerInput(hasTrack, safeDur) {
                if (!hasTrack) return@pointerInput
                detectHorizontalDragGestures(
                    onDragStart = { startOffset ->
                        isDragging = true
                        dragFraction = (startOffset.x / size.width.toFloat().coerceAtLeast(1f)).coerceIn(0f, 1f)
                    },
                    onHorizontalDrag = { change, _ ->
                        change.consume()
                        dragFraction = (change.position.x / size.width.toFloat().coerceAtLeast(1f)).coerceIn(0f, 1f)
                    },
                    onDragEnd = {
                        onSeekMs((dragFraction * safeDur).toLong())
                        isDragging = false
                    },
                    onDragCancel = {
                        isDragging = false
                    },
                )
            },
    ) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            val w = size.width
            val h = size.height
            val padStart = 12.dp.toPx()
            val padEnd = 16.dp.toPx()
            val trackLeft = padStart
            val trackRight = (w - padEnd).coerceAtLeast(trackLeft + 10f)
            val trackW = trackRight - trackLeft
            val trackY = h * 0.72f
            val trackH = 10.dp.toPx()

            val (trackBg, fillColors) = colorsForSeekbar(seekbarStyle)
            val trackBorder = borderForSeekbar(seekbarStyle)

            // Base background track with subtle border
            drawRoundRect(
                color = trackBg,
                topLeft = Offset(trackLeft, trackY - trackH / 2f),
                size = Size(trackW, trackH),
                cornerRadius = CornerRadius(trackH / 2f, trackH / 2f),
            )
            drawRoundRect(
                color = trackBorder,
                topLeft = Offset(trackLeft, trackY - trackH / 2f),
                size = Size(trackW, trackH),
                cornerRadius = CornerRadius(trackH / 2f, trackH / 2f),
                style = Stroke(width = 1.dp.toPx()),
            )

            // Style-specific track pattern on full bar
            drawTrackTexture(seekbarStyle, trackLeft, trackY, trackW, trackH)

            // Filled progress track
            val filledW = trackW * displayFraction
            if (filledW > 1f) {
                drawRoundRect(
                    brush = Brush.horizontalGradient(
                        colors = fillColors,
                        startX = trackLeft,
                        endX = trackLeft + trackW,
                    ),
                    topLeft = Offset(trackLeft, trackY - trackH / 2f),
                    size = Size(filledW, trackH),
                    cornerRadius = CornerRadius(trackH / 2f, trackH / 2f),
                )

                val stitchCount = (filledW / 10.dp.toPx()).toInt().coerceAtLeast(0)
                for (i in 1..stitchCount) {
                    val sx = trackLeft + i * 10.dp.toPx()
                    if (sx < trackLeft + filledW - 3.dp.toPx()) {
                        drawCircle(
                            color = Color.White.copy(alpha = 0.55f),
                            radius = 1.1.dp.toPx(),
                            center = Offset(sx, trackY),
                        )
                    }
                }
            }

            // 100% Goal marker matching each v1.68 seekbar style
            val goalX = trackRight + 4.dp.toPx()
            drawGoalOrnament(seekbarStyle, goalX, trackY, hitEndBlock)

            // Elliptical soft shadow under runner on track
            val charX = (trackLeft + filledW).coerceIn(trackLeft, trackRight)
            val shadowScale = (1f - runBobDp / 10f).coerceIn(0.6f, 1f)
            drawOval(
                color = Color(0xFF0F172A).copy(alpha = 0.16f * shadowScale),
                topLeft = Offset(charX - 7.dp.toPx() * shadowScale, trackY - 1.5.dp.toPx()),
                size = Size(14.dp.toPx() * shadowScale, 3.dp.toPx()),
            )

            val charY = trackY - trackH / 2f - 10.dp.toPx() - runBobDp.dp.toPx()
            drawRunnerCharacter(
                style = seekbarStyle,
                topLeft = Offset(charX - 11.dp.toPx(), charY - 11.dp.toPx()),
                unit = 1.1.dp.toPx(),
                accent = palette.accent,
                happy = isDragging,
                wheelRotDeg = displayFraction * 1080f,
            )
        }
    }
}

@Composable
fun SeekbarRunnerIcon(
    style: SeekbarStyle,
    sizeDp: Dp = 26.dp,
    modifier: Modifier = Modifier,
) {
    val palette = LocalTnhacPalette.current
    Canvas(modifier = modifier.size(sizeDp)) {
        val unit = size.minDimension / 21f
        drawRunnerCharacter(
            style = style,
            topLeft = Offset(0.5f * unit, 0.5f * unit),
            unit = unit,
            accent = palette.accent,
            happy = false,
            wheelRotDeg = 0f,
        )
    }
}

private fun colorsForSeekbar(
    style: SeekbarStyle,
): Pair<Color, List<Color>> = when (style) {
    SeekbarStyle.CAT_YARN -> Color(0xFFFCE7F3) to listOf(Color(0xFFF472B6), Color(0xFFFB7185))
    SeekbarStyle.STAR_YARN -> Color(0xFFEDE9FE) to listOf(Color(0xFFA78BFA), Color(0xFFF472B6))
    SeekbarStyle.PANDA -> Color(0xFFD1FAE5) to listOf(Color(0xFF34D399), Color(0xFF059669))
    SeekbarStyle.BIKE -> Color(0xFFE2E8F0) to listOf(Color(0xFF475569), Color(0xFF0EA5E9))
    SeekbarStyle.SNAIL -> Color(0xFFEDE9FE) to listOf(Color(0xFFA78BFA), Color(0xFFE879F9), Color(0xFFEC4899))
    SeekbarStyle.FIRE_MARIO -> Color(0xFFFEF3C7) to listOf(Color(0xFFF97316), Color(0xFFEF4444))
}

private fun borderForSeekbar(style: SeekbarStyle): Color = when (style) {
    SeekbarStyle.CAT_YARN -> Color(0xFFFBCFE8)
    SeekbarStyle.STAR_YARN -> Color(0xFFDDD6FE)
    SeekbarStyle.PANDA -> Color(0xFFA7F3D0)
    SeekbarStyle.BIKE -> Color(0xFFCBD5E1)
    SeekbarStyle.SNAIL -> Color(0xFFDDD6FE)
    SeekbarStyle.FIRE_MARIO -> Color(0xFFFDE68A)
}

private fun DrawScope.drawTrackTexture(
    style: SeekbarStyle,
    trackLeft: Float,
    trackY: Float,
    trackW: Float,
    trackH: Float,
) {
    val u = 1.dp.toPx()
    when (style) {
        SeekbarStyle.BIKE -> {
            // Road dashed white centerline
            var x = trackLeft + 5f * u
            while (x < trackLeft + trackW - 6f * u) {
                drawLine(
                    color = Color.White.copy(alpha = 0.72f),
                    start = Offset(x, trackY),
                    end = Offset((x + 5f * u).coerceAtMost(trackLeft + trackW - 2f * u), trackY),
                    strokeWidth = 1.1f * u,
                )
                x += 10f * u
            }
        }
        SeekbarStyle.FIRE_MARIO -> {
            // Brick mortar dividers along track
            var x = trackLeft + 10f * u
            while (x < trackLeft + trackW - 4f * u) {
                drawLine(
                    color = Color(0xFFB45309).copy(alpha = 0.25f),
                    start = Offset(x, trackY - trackH / 2f),
                    end = Offset(x, trackY + trackH / 2f),
                    strokeWidth = 1f * u,
                )
                x += 11f * u
            }
        }
        SeekbarStyle.SNAIL -> {
            // Subtle musical staff lines + note dots
            val staffColor = Color(0xFF8B5CF6).copy(alpha = 0.22f)
            drawLine(
                color = staffColor,
                start = Offset(trackLeft + 4f * u, trackY - 2.2f * u),
                end = Offset(trackLeft + trackW - 4f * u, trackY - 2.2f * u),
                strokeWidth = 0.7f * u,
            )
            drawLine(
                color = staffColor,
                start = Offset(trackLeft + 4f * u, trackY + 2.2f * u),
                end = Offset(trackLeft + trackW - 4f * u, trackY + 2.2f * u),
                strokeWidth = 0.7f * u,
            )
            var x = trackLeft + 11f * u
            while (x < trackLeft + trackW - 6f * u) {
                drawCircle(
                    color = Color(0xFFEC4899).copy(alpha = 0.28f),
                    radius = 1.0f * u,
                    center = Offset(x, trackY),
                )
                x += 12f * u
            }
        }
        else -> Unit
    }
}

private fun DrawScope.drawGoalOrnament(style: SeekbarStyle, x: Float, trackY: Float, hitEnd: Boolean) {
    val u = 1.dp.toPx()
    when (style) {
        SeekbarStyle.CAT_YARN -> {
            // Pink yarn ball + wooden knitting needle
            drawCircle(color = Color(0xFFFBCFE8), radius = 5f * u, center = Offset(x, trackY - 1f * u))
            drawCircle(color = Color(0xFFDB2777), radius = 5f * u, center = Offset(x, trackY - 1f * u), style = Stroke(width = 1f * u))
            drawLine(color = Color(0xFFB45309), start = Offset(x - 4f * u, trackY - 6f * u), end = Offset(x + 4f * u, trackY + 3f * u), strokeWidth = 1.3f * u, cap = StrokeCap.Round)
        }
        SeekbarStyle.STAR_YARN -> {
            // Golden yarn spool
            drawRoundRect(color = Color(0xFFFDE68A), topLeft = Offset(x - 4f * u, trackY - 6.5f * u), size = Size(8f * u, 11f * u), cornerRadius = CornerRadius(2f * u, 2f * u))
            drawRoundRect(color = Color(0xFFD97706), topLeft = Offset(x - 4f * u, trackY - 6.5f * u), size = Size(8f * u, 11f * u), cornerRadius = CornerRadius(2f * u, 2f * u), style = Stroke(width = 1f * u))
            drawLine(color = Color(0xFF92400E), start = Offset(x - 5f * u, trackY - 6.5f * u), end = Offset(x + 5f * u, trackY - 6.5f * u), strokeWidth = 1.6f * u)
            drawLine(color = Color(0xFF92400E), start = Offset(x - 5f * u, trackY + 4.5f * u), end = Offset(x + 5f * u, trackY + 4.5f * u), strokeWidth = 1.6f * u)
        }
        SeekbarStyle.PANDA -> {
            // Fresh green bamboo shoot at 100%
            drawLine(color = Color(0xFF15803D), start = Offset(x, trackY + 4f * u), end = Offset(x, trackY - 12f * u), strokeWidth = 2.6f * u, cap = StrokeCap.Round)
            val leafL = Path().apply { moveTo(x, trackY - 8f * u); quadraticTo(x - 6f * u, trackY - 11f * u, x - 5f * u, trackY - 5f * u); close() }
            val leafR = Path().apply { moveTo(x, trackY - 10f * u); quadraticTo(x + 6f * u, trackY - 14f * u, x + 5f * u, trackY - 8f * u); close() }
            drawPath(leafL, color = Color(0xFF22C55E))
            drawPath(leafR, color = Color(0xFF4ADE80))
        }
        SeekbarStyle.BIKE -> {
            // Checkered racing finish flag
            drawLine(color = Color(0xFF334155), start = Offset(x - 2f * u, trackY + 4f * u), end = Offset(x - 2f * u, trackY - 14f * u), strokeWidth = 1.5f * u)
            drawRoundRect(color = Color.White, topLeft = Offset(x - 1.5f * u, trackY - 13.5f * u), size = Size(8f * u, 6f * u), cornerRadius = CornerRadius(1f * u, 1f * u))
            drawRect(color = Color(0xFF0F172A), topLeft = Offset(x - 1.5f * u, trackY - 13.5f * u), size = Size(4f * u, 3f * u))
            drawRect(color = Color(0xFF0F172A), topLeft = Offset(x + 2.5f * u, trackY - 10.5f * u), size = Size(4f * u, 3f * u))
        }
        SeekbarStyle.SNAIL -> {
            // Beamed musical note badge at 100%
            drawCircle(color = Color(0xFFFDF2F8), radius = 6f * u, center = Offset(x, trackY - 3f * u))
            drawCircle(color = Color(0xFFF472B6), radius = 6f * u, center = Offset(x, trackY - 3f * u), style = Stroke(width = 1.1f * u))
            drawCircle(color = Color(0xFFDB2777), radius = 1.7f * u, center = Offset(x - 1.5f * u, trackY - 0.5f * u))
            drawLine(color = Color(0xFFDB2777), start = Offset(x, trackY - 0.5f * u), end = Offset(x, trackY - 6.5f * u), strokeWidth = 1.3f * u)
            drawLine(color = Color(0xFFDB2777), start = Offset(x, trackY - 6.5f * u), end = Offset(x + 3.5f * u, trackY - 5f * u), strokeWidth = 1.4f * u, cap = StrokeCap.Round)
        }
        SeekbarStyle.FIRE_MARIO -> {
            // Classic ? block + flying brick shards + popping coin on finish
            val bx = x - 5.5f * u
            val by = trackY - 8f * u
            drawRoundRect(
                color = if (hitEnd) Color(0xFFFDE047) else Color(0xFFF59E0B),
                topLeft = Offset(bx, by),
                size = Size(11f * u, 11f * u),
                cornerRadius = CornerRadius(2f * u, 2f * u),
            )
            drawRoundRect(
                color = Color(0xFF78350F),
                topLeft = Offset(bx, by),
                size = Size(11f * u, 11f * u),
                cornerRadius = CornerRadius(2f * u, 2f * u),
                style = Stroke(width = 1.1f * u),
            )
            if (hitEnd) {
                // Popping gold coin + 4 corner brick shards
                drawCircle(color = Color(0xFFFACC15), radius = 3.2f * u, center = Offset(x, by - 7f * u))
                drawCircle(color = Color(0xFFCA8A04), radius = 3.2f * u, center = Offset(x, by - 7f * u), style = Stroke(width = 0.9f * u))
                drawRect(color = Color(0xFFD97706), topLeft = Offset(bx - 4f * u, by - 4f * u), size = Size(2.5f * u, 2.5f * u))
                drawRect(color = Color(0xFFD97706), topLeft = Offset(bx + 12f * u, by - 4f * u), size = Size(2.5f * u, 2.5f * u))
                drawRect(color = Color(0xFFD97706), topLeft = Offset(bx - 3f * u, by + 6f * u), size = Size(2.5f * u, 2.5f * u))
                drawRect(color = Color(0xFFD97706), topLeft = Offset(bx + 11f * u, by + 6f * u), size = Size(2.5f * u, 2.5f * u))
            } else {
                drawCircle(color = Color.White, radius = 1.2f * u, center = Offset(x, by + 7.5f * u))
                drawArc(
                    color = Color.White,
                    startAngle = -140f,
                    sweepAngle = 210f,
                    useCenter = false,
                    topLeft = Offset(x - 2f * u, by + 2.2f * u),
                    size = Size(4f * u, 3.6f * u),
                    style = Stroke(width = 1.3f * u, cap = StrokeCap.Round),
                )
            }
        }
    }
}

fun DrawScope.drawRunnerCharacter(
    style: SeekbarStyle,
    topLeft: Offset,
    unit: Float,
    accent: Color,
    happy: Boolean = false,
    wheelRotDeg: Float = 0f,
) {
    val u = unit
    translate(left = topLeft.x, top = topLeft.y) {
        when (style) {
            SeekbarStyle.CAT_YARN -> {
                val tail = Path().apply {
                    moveTo(5.5f * u, 14f * u)
                    cubicTo(2.5f * u, 13f * u, 2f * u, 9f * u, 4.5f * u, 8f * u)
                }
                drawPath(tail, color = Color(0xFFFB923C), style = Stroke(width = 2f * u, cap = StrokeCap.Round))
                drawOval(color = Color(0xFFFFF7ED), topLeft = Offset(5.2f * u, 11f * u), size = Size(8.5f * u, 7.5f * u))
                drawOval(color = Color(0xFFEA580C), topLeft = Offset(5.2f * u, 11f * u), size = Size(8.5f * u, 7.5f * u), style = Stroke(width = 0.9f * u))
                drawCircle(color = Color(0xFFFFF7ED), radius = 4.6f * u, center = Offset(10.5f * u, 9.2f * u))
                drawCircle(color = Color(0xFFEA580C), radius = 4.6f * u, center = Offset(10.5f * u, 9.2f * u), style = Stroke(width = 0.9f * u))
                val earL = Path().apply { moveTo(6.8f * u, 6.6f * u); lineTo(7.4f * u, 3.2f * u); lineTo(9.8f * u, 5.4f * u); close() }
                val earR = Path().apply { moveTo(14.2f * u, 6.6f * u); lineTo(13.6f * u, 3.2f * u); lineTo(11.2f * u, 5.4f * u); close() }
                drawPath(earL, color = Color(0xFFF9A8D4))
                drawPath(earR, color = Color(0xFFFDBA74))
                if (happy) {
                    drawArc(color = Color(0xFF0F172A), startAngle = 190f, sweepAngle = 160f, useCenter = false, topLeft = Offset(8.2f * u, 8.2f * u), size = Size(2f * u, 1.8f * u), style = Stroke(1f * u, cap = StrokeCap.Round))
                    drawArc(color = Color(0xFF0F172A), startAngle = 190f, sweepAngle = 160f, useCenter = false, topLeft = Offset(11.2f * u, 8.2f * u), size = Size(2f * u, 1.8f * u), style = Stroke(1f * u, cap = StrokeCap.Round))
                } else {
                    drawCircle(color = Color(0xFF0F172A), radius = 1.0f * u, center = Offset(9.2f * u, 9.0f * u))
                    drawCircle(color = Color(0xFF0F172A), radius = 1.0f * u, center = Offset(12.2f * u, 9.0f * u))
                }
                drawCircle(color = Color(0xFFF9A8D4), radius = 0.9f * u, center = Offset(7.7f * u, 10.4f * u))
                drawCircle(color = Color(0xFFF9A8D4), radius = 0.9f * u, center = Offset(13.5f * u, 10.4f * u))
                drawCircle(color = Color(0xFFFBCFE8), radius = 3.1f * u, center = Offset(16.8f * u, 16.5f * u))
                drawCircle(color = Color(0xFFDB2777), radius = 3.1f * u, center = Offset(16.8f * u, 16.5f * u), style = Stroke(width = 0.9f * u))
            }

            SeekbarStyle.STAR_YARN -> {
                rotate(degrees = wheelRotDeg * 0.4f, pivot = Offset(10f * u, 12f * u)) {
                    drawCircle(color = Color(0xFFFDE68A), radius = 7.2f * u, center = Offset(10f * u, 12f * u))
                    drawCircle(color = Color(0xFFF472B6), radius = 7.2f * u, center = Offset(10f * u, 12f * u), style = Stroke(width = 1.2f * u))
                    drawArc(
                        color = Color(0xFFDB2777),
                        startAngle = 20f,
                        sweepAngle = 150f,
                        useCenter = false,
                        topLeft = Offset(4.5f * u, 6.5f * u),
                        size = Size(11f * u, 11f * u),
                        style = Stroke(width = 1.1f * u, cap = StrokeCap.Round),
                    )
                    drawArc(
                        color = accent,
                        startAngle = 190f,
                        sweepAngle = 140f,
                        useCenter = false,
                        topLeft = Offset(4.5f * u, 6.5f * u),
                        size = Size(11f * u, 11f * u),
                        style = Stroke(width = 1.1f * u, cap = StrokeCap.Round),
                    )
                }
            }

            SeekbarStyle.PANDA -> {
                drawCircle(color = Color(0xFF0F172A), radius = 2.4f * u, center = Offset(6f * u, 6f * u))
                drawCircle(color = Color(0xFF0F172A), radius = 2.4f * u, center = Offset(14f * u, 6f * u))
                drawCircle(color = Color.White, radius = 6.5f * u, center = Offset(10f * u, 11.5f * u))
                drawCircle(color = Color(0xFF0F172A), radius = 6.5f * u, center = Offset(10f * u, 11.5f * u), style = Stroke(width = 1f * u))
                drawOval(color = Color(0xFF0F172A), topLeft = Offset(6.2f * u, 8.8f * u), size = Size(2.8f * u, 3.3f * u))
                drawOval(color = Color(0xFF0F172A), topLeft = Offset(11.0f * u, 8.8f * u), size = Size(2.8f * u, 3.3f * u))
                drawCircle(color = Color.White, radius = 0.7f * u, center = Offset(7.6f * u, 10.2f * u))
                drawCircle(color = Color.White, radius = 0.7f * u, center = Offset(12.4f * u, 10.2f * u))
                drawCircle(color = Color(0xFFF472B6), radius = 1f * u, center = Offset(6.5f * u, 13f * u))
                drawCircle(color = Color(0xFFF472B6), radius = 1f * u, center = Offset(13.5f * u, 13f * u))
            }

            SeekbarStyle.BIKE -> {
                rotate(degrees = wheelRotDeg, pivot = Offset(5f * u, 16.5f * u)) {
                    drawCircle(color = Color(0xFF0EA5E9), radius = 3.2f * u, center = Offset(5f * u, 16.5f * u), style = Stroke(width = 1.4f * u))
                    drawLine(color = Color(0xFF94A3B8), start = Offset(2f * u, 16.5f * u), end = Offset(8f * u, 16.5f * u), strokeWidth = 0.7f * u)
                }
                rotate(degrees = wheelRotDeg, pivot = Offset(15f * u, 16.5f * u)) {
                    drawCircle(color = Color(0xFF0EA5E9), radius = 3.2f * u, center = Offset(15f * u, 16.5f * u), style = Stroke(width = 1.4f * u))
                    drawLine(color = Color(0xFF94A3B8), start = Offset(12f * u, 16.5f * u), end = Offset(18f * u, 16.5f * u), strokeWidth = 0.7f * u)
                }
                drawLine(color = Color(0xFFEC4899), start = Offset(5f * u, 16.5f * u), end = Offset(10f * u, 11.5f * u), strokeWidth = 1.5f * u)
                drawLine(color = Color(0xFFEC4899), start = Offset(10f * u, 11.5f * u), end = Offset(15f * u, 16.5f * u), strokeWidth = 1.5f * u)
                drawCircle(color = Color(0xFFFED7AA), radius = 3f * u, center = Offset(10.5f * u, 6.2f * u))
                drawCircle(color = Color(0xFFF43F5E), radius = 2.6f * u, center = Offset(10.2f * u, 10.2f * u))
            }

            SeekbarStyle.SNAIL -> {
                // Soft aqua foot body
                drawOval(color = Color(0xFF67E8F9), topLeft = Offset(3f * u, 13.8f * u), size = Size(14.6f * u, 5.2f * u))
                drawOval(color = Color(0xFF0891B2), topLeft = Offset(3f * u, 13.8f * u), size = Size(14.6f * u, 5.2f * u), style = Stroke(width = 0.8f * u))
                // Amber spiral shell
                drawCircle(color = Color(0xFFFBBF24), radius = 5.5f * u, center = Offset(9.2f * u, 11.4f * u))
                drawCircle(color = Color(0xFFB45309), radius = 5.5f * u, center = Offset(9.2f * u, 11.4f * u), style = Stroke(width = 0.85f * u))
                drawCircle(color = Color(0xFF92400E), radius = 3.0f * u, center = Offset(9.2f * u, 11.4f * u), style = Stroke(width = 1.15f * u))
                drawCircle(color = Color(0xFFFEF3C7), radius = 1.2f * u, center = Offset(9.2f * u, 11.4f * u))
                // Eye stalks + kawaii eyes
                drawLine(color = Color(0xFF0E7490), start = Offset(15f * u, 14f * u), end = Offset(16.6f * u, 9.8f * u), strokeWidth = 1.1f * u, cap = StrokeCap.Round)
                drawLine(color = Color(0xFF0E7490), start = Offset(16.6f * u, 14.5f * u), end = Offset(18.4f * u, 10.5f * u), strokeWidth = 1.1f * u, cap = StrokeCap.Round)
                drawCircle(color = Color(0xFF0F172A), radius = 0.8f * u, center = Offset(16.6f * u, 9.6f * u))
                drawCircle(color = Color(0xFF0F172A), radius = 0.8f * u, center = Offset(18.4f * u, 10.3f * u))
                // Little pink eighth note floating above shell
                drawCircle(color = Color(0xFFEC4899), radius = 1.2f * u, center = Offset(6.2f * u, 5.2f * u))
                drawLine(color = Color(0xFFEC4899), start = Offset(7.2f * u, 5.2f * u), end = Offset(7.2f * u, 1.5f * u), strokeWidth = 1.0f * u, cap = StrokeCap.Round)
                drawLine(color = Color(0xFFEC4899), start = Offset(7.2f * u, 1.5f * u), end = Offset(9.4f * u, 2.5f * u), strokeWidth = 1.1f * u, cap = StrokeCap.Round)
            }

            SeekbarStyle.FIRE_MARIO -> {
                drawRoundRect(color = Color(0xFFEF4444), topLeft = Offset(5.5f * u, 3.5f * u), size = Size(9.5f * u, 4.2f * u), cornerRadius = CornerRadius(2f * u, 2f * u))
                drawCircle(color = Color(0xFFFED7AA), radius = 4.2f * u, center = Offset(10f * u, 9.8f * u))
                drawRoundRect(color = Color.White, topLeft = Offset(6f * u, 13.5f * u), size = Size(8f * u, 5.5f * u), cornerRadius = CornerRadius(2f * u, 2f * u))
                drawRoundRect(color = Color(0xFFEF4444), topLeft = Offset(6.5f * u, 15.2f * u), size = Size(7f * u, 4.2f * u), cornerRadius = CornerRadius(1.5f * u, 1.5f * u))
            }
        }
        if (happy) {
            // Little sparkle beside runner when actively scrubbing
            drawLine(color = Color(0xFFFACC15), start = Offset(18f * u, 2f * u), end = Offset(18f * u, 6f * u), strokeWidth = 1f * u, cap = StrokeCap.Round)
            drawLine(color = Color(0xFFFACC15), start = Offset(16f * u, 4f * u), end = Offset(20f * u, 4f * u), strokeWidth = 1f * u, cap = StrokeCap.Round)
        }
    }
}
