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
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.input.pointer.pointerInput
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
        animationSpec = infiniteRepeatable(tween(520, easing = EaseInOutSine), RepeatMode.Restart),
        label = "bounce",
    )

    val bounceOffsetDp = if (isPlaying || isDragging) abs(sin(bouncePhase)) * 3.5f else 0f

    Box(
        modifier = modifier
            .fillMaxWidth()
            .height(34.dp)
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
            val padEnd = 14.dp.toPx()
            val trackLeft = padStart
            val trackRight = (w - padEnd).coerceAtLeast(trackLeft + 10f)
            val trackW = trackRight - trackLeft
            val trackY = h * 0.72f
            val trackH = 6.5.dp.toPx()

            // Base background track
            drawRoundRect(
                color = palette.seekbarTrack,
                topLeft = Offset(trackLeft, trackY - trackH / 2f),
                size = Size(trackW, trackH),
                cornerRadius = CornerRadius(trackH / 2f, trackH / 2f),
            )

            // Filled gradient progress track
            val filledW = trackW * displayFraction
            if (filledW > 1f) {
                drawRoundRect(
                    brush = Brush.horizontalGradient(
                        colors = listOf(palette.seekbarFillStart, palette.seekbarFillEnd),
                        startX = trackLeft,
                        endX = trackLeft + trackW,
                    ),
                    topLeft = Offset(trackLeft, trackY - trackH / 2f),
                    size = Size(filledW, trackH),
                    cornerRadius = CornerRadius(trackH / 2f, trackH / 2f),
                )

                // Decorative stitches/dots along the progress track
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

            // 100% Goal marker (yarn basket / flower / flagpole)
            val goalX = trackRight + 3.dp.toPx()
            drawGoalOrnament(seekbarStyle, goalX, trackY)

            // Animated character sprite hovering right above thumb position
            val charX = (trackLeft + filledW).coerceIn(trackLeft, trackRight)
            val charY = trackY - trackH / 2f - 10.dp.toPx() - bounceOffsetDp.dp.toPx()
            drawRunnerCharacter(
                style = seekbarStyle,
                center = Offset(charX, charY),
                accent = palette.accent,
                happy = isDragging || !isPlaying,
            )
        }
    }
}

private fun DrawScope.drawGoalOrnament(style: SeekbarStyle, x: Float, trackY: Float) {
    val u = 1.dp.toPx()
    when (style) {
        SeekbarStyle.CAT_YARN, SeekbarStyle.STAR_YARN -> {
            // Little pastel yarn ball / heart target at end
            drawCircle(
                color = Color(0xFFFBCFE8),
                radius = 4.5f * u,
                center = Offset(x, trackY - 1f * u),
            )
            drawCircle(
                color = Color(0xFFDB2777),
                radius = 4.5f * u,
                center = Offset(x, trackY - 1f * u),
                style = Stroke(width = 1f * u),
            )
        }
        SeekbarStyle.FIRE_MARIO -> {
            // Classic flagpole + red flag
            drawLine(
                color = Color(0xFF64748B),
                start = Offset(x, trackY + 2f * u),
                end = Offset(x, trackY - 14f * u),
                strokeWidth = 1.5f * u,
            )
            drawCircle(color = Color(0xFFFACC15), radius = 2.2f * u, center = Offset(x, trackY - 15f * u))
            val flag = Path().apply {
                moveTo(x, trackY - 13.5f * u)
                lineTo(x - 6f * u, trackY - 10.5f * u)
                lineTo(x, trackY - 7.5f * u)
                close()
            }
            drawPath(flag, color = Color(0xFFEF4444))
        }
        else -> {
            // Cute pink blossom/music mark at 100%
            drawCircle(color = Color(0xFFF9A8D4), radius = 4f * u, center = Offset(x, trackY - 3f * u))
            drawCircle(color = Color(0xFFFDE047), radius = 1.8f * u, center = Offset(x, trackY - 3f * u))
        }
    }
}

private fun DrawScope.drawRunnerCharacter(
    style: SeekbarStyle,
    center: Offset,
    accent: Color,
    happy: Boolean,
) {
    val u = 1.dp.toPx()
    translate(left = center.x - 10f * u, top = center.y - 10f * u) {
        when (style) {
            SeekbarStyle.CAT_YARN -> {
                // Tail
                val tail = Path().apply {
                    moveTo(5.5f * u, 14f * u)
                    cubicTo(2.5f * u, 13f * u, 2f * u, 9f * u, 4.5f * u, 8f * u)
                }
                drawPath(tail, color = Color(0xFFFB923C), style = Stroke(width = 2f * u, cap = StrokeCap.Round))
                // Body
                drawOval(color = Color(0xFFFFF7ED), topLeft = Offset(5.2f * u, 11f * u), size = Size(8.5f * u, 7.5f * u))
                drawOval(color = Color(0xFFEA580C), topLeft = Offset(5.2f * u, 11f * u), size = Size(8.5f * u, 7.5f * u), style = Stroke(width = 0.9f * u))
                // Ears & head
                drawCircle(color = Color(0xFFFFF7ED), radius = 4.6f * u, center = Offset(10.5f * u, 9.2f * u))
                drawCircle(color = Color(0xFFEA580C), radius = 4.6f * u, center = Offset(10.5f * u, 9.2f * u), style = Stroke(width = 0.9f * u))
                val earL = Path().apply { moveTo(6.8f * u, 6.6f * u); lineTo(7.4f * u, 3.2f * u); lineTo(9.8f * u, 5.4f * u); close() }
                val earR = Path().apply { moveTo(14.2f * u, 6.6f * u); lineTo(13.6f * u, 3.2f * u); lineTo(11.2f * u, 5.4f * u); close() }
                drawPath(earL, color = Color(0xFFF9A8D4))
                drawPath(earR, color = Color(0xFFFDBA74))
                // Eyes
                drawCircle(color = Color(0xFF0F172A), radius = if (happy) 0.8f * u else 1.0f * u, center = Offset(9.2f * u, 9.0f * u))
                drawCircle(color = Color(0xFF0F172A), radius = if (happy) 0.8f * u else 1.0f * u, center = Offset(12.2f * u, 9.0f * u))
                // Pink cheeks
                drawCircle(color = Color(0xFFF9A8D4), radius = 0.9f * u, center = Offset(7.7f * u, 10.4f * u))
                drawCircle(color = Color(0xFFF9A8D4), radius = 0.9f * u, center = Offset(13.5f * u, 10.4f * u))
                // Yarn ball in front
                drawCircle(color = Color(0xFFFBCFE8), radius = 3.1f * u, center = Offset(16.8f * u, 16.5f * u))
                drawCircle(color = Color(0xFFDB2777), radius = 3.1f * u, center = Offset(16.8f * u, 16.5f * u), style = Stroke(width = 0.9f * u))
            }

            SeekbarStyle.STAR_YARN -> {
                // Big rolled yarn ball with crisscross wool threads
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

            SeekbarStyle.PANDA -> {
                // Rolling Panda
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
                // Girl cycling
                drawCircle(color = Color(0xFF0EA5E9), radius = 3.2f * u, center = Offset(5f * u, 16.5f * u), style = Stroke(width = 1.4f * u))
                drawCircle(color = Color(0xFF0EA5E9), radius = 3.2f * u, center = Offset(15f * u, 16.5f * u), style = Stroke(width = 1.4f * u))
                drawLine(color = Color(0xFFEC4899), start = Offset(5f * u, 16.5f * u), end = Offset(10f * u, 11.5f * u), strokeWidth = 1.5f * u)
                drawLine(color = Color(0xFFEC4899), start = Offset(10f * u, 11.5f * u), end = Offset(15f * u, 16.5f * u), strokeWidth = 1.5f * u)
                drawCircle(color = Color(0xFFFED7AA), radius = 3f * u, center = Offset(10.5f * u, 6.2f * u))
                drawCircle(color = Color(0xFFF43F5E), radius = 2.6f * u, center = Offset(10.2f * u, 10.2f * u))
            }

            SeekbarStyle.SNAIL -> {
                // Musical snail
                drawOval(color = Color(0xFFFDE68A), topLeft = Offset(3f * u, 14f * u), size = Size(14f * u, 5f * u))
                drawCircle(color = Color(0xFFF472B6), radius = 5.4f * u, center = Offset(9.2f * u, 11.8f * u))
                drawCircle(color = Color(0xFFDB2777), radius = 3.1f * u, center = Offset(9.2f * u, 11.8f * u), style = Stroke(width = 1.2f * u))
                drawLine(color = Color(0xFF92400E), start = Offset(15f * u, 14f * u), end = Offset(16.5f * u, 10f * u), strokeWidth = 1.1f * u)
                drawLine(color = Color(0xFF92400E), start = Offset(16.5f * u, 14.5f * u), end = Offset(18.2f * u, 10.6f * u), strokeWidth = 1.1f * u)
            }

            SeekbarStyle.FIRE_MARIO -> {
                // Red/White Fire Mario silhouette
                drawRoundRect(color = Color(0xFFEF4444), topLeft = Offset(5.5f * u, 3.5f * u), size = Size(9.5f * u, 4.2f * u), cornerRadius = CornerRadius(2f * u, 2f * u))
                drawCircle(color = Color(0xFFFED7AA), radius = 4.2f * u, center = Offset(10f * u, 9.8f * u))
                drawRoundRect(color = Color.White, topLeft = Offset(6f * u, 13.5f * u), size = Size(8f * u, 5.5f * u), cornerRadius = CornerRadius(2f * u, 2f * u))
                drawRoundRect(color = Color(0xFFEF4444), topLeft = Offset(6.5f * u, 15.2f * u), size = Size(7f * u, 4.2f * u), cornerRadius = CornerRadius(1.5f * u, 1.5f * u))
            }
        }
    }
}
