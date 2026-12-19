package com.tnhac.player.ui.components

import androidx.compose.animation.core.EaseInOutSine
import androidx.compose.animation.core.LinearEasing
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
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.tnhac.player.model.SeekbarStyle
import com.tnhac.player.ui.theme.LocalTnhacPalette
import kotlinx.coroutines.delay
import kotlin.math.PI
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
    var justSeeked by remember { mutableStateOf(false) }
    var dragFraction by remember { mutableFloatStateOf(liveProgress) }
    val displayFraction = if (isDragging) dragFraction else liveProgress

    LaunchedEffect(justSeeked) {
        if (justSeeked) {
            delay(650L)
            justSeeked = false
        }
    }

    val progressPct = displayFraction * 100f
    val isSmashed = hasTrack && durationMs > 0 && progressPct >= 98.5f
    val isJumpingPause = hasTrack && !isPlaying && !isSmashed
    val isRunning = hasTrack && isPlaying && !isSmashed
    val isSeeking = isDragging || justSeeked

    val transition = rememberInfiniteTransition(label = "marioSeekbarAnim")
    val runCycle by transition.animateFloat(
        initialValue = 0f,
        targetValue = (PI * 2.0).toFloat(),
        animationSpec = infiniteRepeatable(tween(420, easing = EaseInOutSine), RepeatMode.Restart),
        label = "runCycle",
    )
    val spinDeg by transition.animateFloat(
        initialValue = 0f,
        targetValue = 360f,
        animationSpec = infiniteRepeatable(tween(1450, easing = LinearEasing), RepeatMode.Restart),
        label = "spinDeg",
    )
    val slowBob by transition.animateFloat(
        initialValue = 0f,
        targetValue = (PI * 2.0).toFloat(),
        animationSpec = infiniteRepeatable(tween(1150, easing = EaseInOutSine), RepeatMode.Restart),
        label = "slowBob",
    )

    val runBobDp = when {
        isSmashed -> abs(sin(runCycle * 1.3f)) * 4.5f
        seekbarStyle == SeekbarStyle.CAT_YARN && isSeeking -> abs(sin(runCycle * 1.2f)) * 5.2f
        isJumpingPause -> abs(sin(slowBob * 0.5f)) * 4.2f
        isRunning && seekbarStyle != SeekbarStyle.STAR_YARN && seekbarStyle != SeekbarStyle.PANDA && seekbarStyle != SeekbarStyle.SNAIL ->
            abs(sin(runCycle)) * 2.4f
        else -> 0f
    }

    Box(
        modifier = modifier
            .fillMaxWidth()
            .height(42.dp)
            .pointerInput(hasTrack, safeDur) {
                if (!hasTrack) return@pointerInput
                detectTapGestures { offset ->
                    val frac = (offset.x / size.width.toFloat().coerceAtLeast(1f)).coerceIn(0f, 1f)
                    justSeeked = true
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
                        justSeeked = true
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
            val trackH = 10.dp.toPx()
            val trackTop = h - trackH - 6.dp.toPx()
            val trackY = trackTop + trackH / 2f
            val trackLeft = 0f
            val trackW = w.coerceAtLeast(10f)
            val cornerR = trackH / 2f

            val (trackBg, trackBorder, fillColors) = seekbarStyleColors(seekbarStyle)

            // 1. Background track pill + crisp inner border
            drawRoundRect(
                color = trackBg,
                topLeft = Offset(trackLeft, trackTop),
                size = Size(trackW, trackH),
                cornerRadius = CornerRadius(cornerR, cornerR),
            )
            drawRoundRect(
                color = trackBorder,
                topLeft = Offset(trackLeft, trackTop),
                size = Size(trackW, trackH),
                cornerRadius = CornerRadius(cornerR, cornerR),
                style = Stroke(width = 1.dp.toPx()),
            )

            // 2. Filled progress bar + repeating SVG texture clipped cleanly inside!
            val filledW = (trackW * displayFraction).coerceIn(0f, trackW)
            if (filledW > 1f) {
                val fillPath = Path().apply {
                    addRoundRect(
                        RoundRect(
                            left = trackLeft,
                            top = trackTop,
                            right = trackLeft + filledW,
                            bottom = trackTop + trackH,
                            cornerRadius = CornerRadius(cornerR, cornerR),
                        )
                    )
                }
                clipPath(fillPath) {
                    drawRoundRect(
                        brush = Brush.horizontalGradient(
                            colors = fillColors,
                            startX = trackLeft,
                            endX = trackLeft + filledW.coerceAtLeast(1f),
                        ),
                        topLeft = Offset(trackLeft, trackTop),
                        size = Size(filledW, trackH),
                        cornerRadius = CornerRadius(cornerR, cornerR),
                    )
                    drawFilledTrackPattern(
                        style = seekbarStyle,
                        left = trackLeft,
                        top = trackTop,
                        width = filledW,
                        height = trackH,
                    )
                }
            }

            // 3. 100% Goal ornament (22x22 SVG viewBox anchored right above track end)
            val goalSize = 22.dp.toPx()
            val goalUnit = goalSize / 22f
            val goalBobY = sin(slowBob) * 1.4.dp.toPx()
            val goalTopLeft = Offset(
                x = (w - goalSize - 2.dp.toPx()).coerceAtLeast(0f),
                y = (trackTop - goalSize - 4.dp.toPx() + if (isSmashed) -4.dp.toPx() else goalBobY).coerceAtLeast(0f),
            )
            drawGoalOrnament22(
                style = seekbarStyle,
                topLeft = goalTopLeft,
                u = goalUnit,
                isSmashed = isSmashed,
                burstProgress = if (isSmashed) (sin(runCycle * 0.5f) * 0.5f + 0.5f) else 0f,
            )

            // 4. Runner character (26x26 SVG viewBox sitting directly atop progress head)
            val charSize = 26.dp.toPx()
            val charUnit = charSize / 24f
            val minCharCenter = 12.dp.toPx()
            val maxCharCenter = (w - 14.dp.toPx()).coerceAtLeast(minCharCenter)
            val charCenterX = if (isSmashed) {
                (w - 12.dp.toPx()).coerceAtLeast(minCharCenter)
            } else {
                (filledW).coerceIn(minCharCenter, maxCharCenter)
            }

            // Soft shadow under runner when jumping/paused or cat-pouncing
            if (isJumpingPause || (seekbarStyle == SeekbarStyle.CAT_YARN && isSeeking)) {
                val shadowScale = (1f - runBobDp / 9f).coerceIn(0.55f, 1f)
                val sw = 16.dp.toPx() * shadowScale
                val sh = 3.6.dp.toPx()
                drawOval(
                    color = Color(0xFF0F172A).copy(alpha = 0.24f * shadowScale),
                    topLeft = Offset(charCenterX - sw / 2f, trackTop - 1.dp.toPx()),
                    size = Size(sw, sh),
                )
            }

            val charTopLeft = Offset(
                x = charCenterX - charSize / 2f,
                y = trackTop - charSize + 2.dp.toPx() - runBobDp.dp.toPx(),
            )
            drawRunnerCharacter(
                style = seekbarStyle,
                topLeft = charTopLeft,
                unit = charUnit,
                accent = palette.accent,
                isRunning = isRunning,
                isJumpingPause = isJumpingPause,
                isSmashed = isSmashed,
                isSeeking = isSeeking,
                runPhase = runCycle,
                spinDeg = spinDeg,
                bobPhase = slowBob,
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
        val unit = size.minDimension / 24f
        drawRunnerCharacter(
            style = style,
            topLeft = Offset.Zero,
            unit = unit,
            accent = palette.accent,
            isRunning = false,
            isJumpingPause = false,
            isSmashed = false,
            isSeeking = false,
            runPhase = 0f,
            spinDeg = 0f,
            bobPhase = 0f,
        )
    }
}

private data class SeekbarColors(
    val trackBg: Color,
    val trackBorder: Color,
    val fillColors: List<Color>,
)

private fun seekbarStyleColors(style: SeekbarStyle): SeekbarColors = when (style) {
    SeekbarStyle.CAT_YARN -> SeekbarColors(
        trackBg = Color(0xD9FCE7F3),
        trackBorder = Color(0xBFFBCFE8),
        fillColors = listOf(Color(0xD9F9A8D4), Color(0xE6F472B6), Color(0xF2FB7185)),
    )
    SeekbarStyle.STAR_YARN -> SeekbarColors(
        trackBg = Color(0xCCFFE4E6),
        trackBorder = Color(0xBFFBCFE8),
        fillColors = listOf(Color(0xE67DD3FC), Color(0xE6F9A8D4), Color(0xF2F472B6)),
    )
    SeekbarStyle.PANDA -> SeekbarColors(
        trackBg = Color(0xCCD1FAE5),
        trackBorder = Color(0xBFA7F3D0),
        fillColors = listOf(Color(0xFF34D399), Color(0xFF22C55E), Color(0xFF059669)),
    )
    SeekbarStyle.BIKE -> SeekbarColors(
        trackBg = Color(0xE6E2E8F0),
        trackBorder = Color(0xBFCBD5E1),
        fillColors = listOf(Color(0xFF14B8A6), Color(0xFF06B6D4), Color(0xFF0EA5E9)),
    )
    SeekbarStyle.SNAIL -> SeekbarColors(
        trackBg = Color(0xCCEDE9FE),
        trackBorder = Color(0xBFDDD6FE),
        fillColors = listOf(Color(0xFFA78BFA), Color(0xFFE879F9), Color(0xFFF472B6)),
    )
    SeekbarStyle.FIRE_MARIO -> SeekbarColors(
        trackBg = Color(0xCCFEF3C7),
        trackBorder = Color(0xBFFCD34D),
        fillColors = listOf(Color(0xFFFBBF24), Color(0xFFF97316), Color(0xFFEF4444)),
    )
}

private fun DrawScope.drawFilledTrackPattern(
    style: SeekbarStyle,
    left: Float,
    top: Float,
    width: Float,
    height: Float,
) {
    val sy = height / 10f
    val sx = sy // keep square SVG userSpaceOnUse proportions
    when (style) {
        SeekbarStyle.CAT_YARN -> {
            val tileW = 16f * sx
            var x = left - tileW * 0.25f
            while (x < left + width + tileW) {
                val p1 = Path().apply {
                    moveTo(x, top + 5f * sy)
                    quadraticTo(x + 4f * sx, top + 1.2f * sy, x + 8f * sx, top + 5f * sy)
                    quadraticTo(x + 12f * sx, top + 8.8f * sy, x + 16f * sx, top + 5f * sy)
                }
                drawPath(p1, color = Color(0xFFFFF1F2), style = Stroke(width = 2.0f * sy, cap = StrokeCap.Round))
                val p2 = Path().apply {
                    moveTo(x + 2f * sx, top + 6.4f * sy)
                    quadraticTo(x + 6f * sx, top + 2.8f * sy, x + 10f * sx, top + 6.4f * sy)
                    quadraticTo(x + 14f * sx, top + 10.0f * sy, x + 18f * sx, top + 6.4f * sy)
                }
                drawPath(p2, color = Color(0x73BE185D), style = Stroke(width = 1.0f * sy, cap = StrokeCap.Round))
                x += tileW
            }
        }
        SeekbarStyle.STAR_YARN -> {
            val tileW = 14f * sx
            var x = left
            while (x < left + width + tileW) {
                val p = Path().apply {
                    moveTo(x, top + 3f * sy)
                    lineTo(x + 7f * sx, top + 7f * sy)
                    lineTo(x + 14f * sx, top + 3f * sy)
                    moveTo(x, top + 7f * sy)
                    lineTo(x + 7f * sx, top + 3f * sy)
                    lineTo(x + 14f * sx, top + 7f * sy)
                }
                drawPath(p, color = Color(0xD9FFFDF9), style = Stroke(width = 1.5f * sy, cap = StrokeCap.Round))
                x += tileW
            }
        }
        SeekbarStyle.PANDA -> {
            val tileW = 22f * sx
            drawLine(
                color = Color(0x8CBBF7D0),
                start = Offset(left, top + 2.5f * sy),
                end = Offset(left + width, top + 2.5f * sy),
                strokeWidth = 1.3f * sy,
            )
            var x = left
            while (x < left + width + tileW) {
                drawLine(
                    color = Color(0x8C14532D),
                    start = Offset(x + 19.5f * sx, top),
                    end = Offset(x + 19.5f * sx, top + height),
                    strokeWidth = 1.6f * sx,
                )
                drawLine(
                    color = Color(0xD9DCFCE7),
                    start = Offset(x + 21f * sx, top),
                    end = Offset(x + 21f * sx, top + height),
                    strokeWidth = 1.1f * sx,
                )
                x += tileW
            }
        }
        SeekbarStyle.BIKE -> {
            val tileW = 18f * sx
            var x = left
            while (x < left + width + tileW) {
                drawRoundRect(
                    color = Color(0xE6FFFFFF),
                    topLeft = Offset(x + 2f * sx, top + 4.2f * sy),
                    size = Size(9f * sx, 1.8f * sy),
                    cornerRadius = CornerRadius(0.9f * sy, 0.9f * sy),
                )
                x += tileW
            }
        }
        SeekbarStyle.SNAIL -> {
            val tileW = 24f * sx
            drawLine(
                color = Color(0x59FFFFFF),
                start = Offset(left, top + 3.5f * sy),
                end = Offset(left + width, top + 3.5f * sy),
                strokeWidth = 0.7f * sy,
            )
            drawLine(
                color = Color(0x59FFFFFF),
                start = Offset(left, top + 6.8f * sy),
                end = Offset(left + width, top + 6.8f * sy),
                strokeWidth = 0.7f * sy,
            )
            var x = left
            while (x < left + width + tileW) {
                drawCircle(
                    color = Color(0xE6FFFDF9),
                    radius = 1.4f * sy,
                    center = Offset(x + 7f * sx, top + 6.2f * sy),
                )
                val stem = Path().apply {
                    moveTo(x + 8.1f * sx, top + 6.2f * sy)
                    lineTo(x + 8.1f * sx, top + 2.4f * sy)
                    lineTo(x + 10.5f * sx, top + 3.0f * sy)
                }
                drawPath(stem, color = Color(0xFFFFFDF9), style = Stroke(width = 1.1f * sy, cap = StrokeCap.Round))
                drawCircle(
                    color = Color(0xE6FEF08A),
                    radius = 1.3f * sy,
                    center = Offset(x + 19f * sx, top + 4.2f * sy),
                )
                x += tileW
            }
        }
        SeekbarStyle.FIRE_MARIO -> {
            val tileW = 16f * sx
            drawLine(
                color = Color(0x597C2D12),
                start = Offset(left, top + 5f * sy),
                end = Offset(left + width, top + 5f * sy),
                strokeWidth = 1.0f * sy,
            )
            var x = left
            while (x < left + width + tileW) {
                drawLine(
                    color = Color(0x597C2D12),
                    start = Offset(x + 8f * sx, top),
                    end = Offset(x + 8f * sx, top + 5f * sy),
                    strokeWidth = 1.0f * sx,
                )
                drawLine(
                    color = Color(0x597C2D12),
                    start = Offset(x + 15.5f * sx, top + 5f * sy),
                    end = Offset(x + 15.5f * sx, top + height),
                    strokeWidth = 1.0f * sx,
                )
                x += tileW
            }
        }
    }
}

private fun DrawScope.drawGoalOrnament22(
    style: SeekbarStyle,
    topLeft: Offset,
    u: Float,
    isSmashed: Boolean,
    burstProgress: Float,
) {
    translate(left = topLeft.x, top = topLeft.y) {
        when (style) {
            SeekbarStyle.PANDA -> {
                // Bamboo stalk + fresh green leaves
                drawRoundRect(
                    color = Color(0xFF22C55E),
                    topLeft = Offset(9f * u, 5f * u),
                    size = Size(4f * u, 15f * u),
                    cornerRadius = CornerRadius(1.5f * u, 1.5f * u),
                )
                drawRoundRect(
                    color = Color(0xFF15803D),
                    topLeft = Offset(9f * u, 5f * u),
                    size = Size(4f * u, 15f * u),
                    cornerRadius = CornerRadius(1.5f * u, 1.5f * u),
                    style = Stroke(width = 1.2f * u),
                )
                drawLine(color = Color(0xFFDCFCE7), start = Offset(9f * u, 10f * u), end = Offset(13f * u, 10f * u), strokeWidth = 1.2f * u)
                drawLine(color = Color(0xFFDCFCE7), start = Offset(9f * u, 15f * u), end = Offset(13f * u, 15f * u), strokeWidth = 1.2f * u)
                val leafR = Path().apply {
                    moveTo(12.8f * u, 7.5f * u)
                    cubicTo(15.5f * u, 5f * u, 18f * u, 5.5f * u, 18.8f * u, 7.5f * u)
                    cubicTo(16.5f * u, 9f * u, 14.5f * u, 9f * u, 12.8f * u, 7.5f * u)
                    close()
                }
                val leafL = Path().apply {
                    moveTo(9.2f * u, 11.5f * u)
                    cubicTo(6.5f * u, 9f * u, 4f * u, 9.5f * u, 3.2f * u, 11.5f * u)
                    cubicTo(5.5f * u, 13f * u, 7.5f * u, 13f * u, 9.2f * u, 11.5f * u)
                    close()
                }
                drawPath(leafR, color = Color(0xFF4ADE80))
                drawPath(leafR, color = Color(0xFF15803D), style = Stroke(width = 1f * u))
                drawPath(leafL, color = Color(0xFF4ADE80))
                drawPath(leafL, color = Color(0xFF15803D), style = Stroke(width = 1f * u))
            }
            SeekbarStyle.BIKE -> {
                // Checkered bike finish flag
                drawRoundRect(
                    color = Color(0xFF64748B),
                    topLeft = Offset(4f * u, 3f * u),
                    size = Size(2.2f * u, 17f * u),
                    cornerRadius = CornerRadius(1f * u, 1f * u),
                )
                drawCircle(color = Color(0xFFFACC15), radius = 1.5f * u, center = Offset(5.1f * u, 2.8f * u))
                drawCircle(color = Color(0xFFCA8A04), radius = 1.5f * u, center = Offset(5.1f * u, 2.8f * u), style = Stroke(width = 0.8f * u))
                drawRect(color = Color.White, topLeft = Offset(6.2f * u, 4f * u), size = Size(12f * u, 8.5f * u))
                drawRect(color = Color(0xFF0F172A), topLeft = Offset(6.2f * u, 4f * u), size = Size(4f * u, 4.2f * u))
                drawRect(color = Color(0xFF0F172A), topLeft = Offset(14.2f * u, 4f * u), size = Size(4f * u, 4.2f * u))
                drawRect(color = Color(0xFF0F172A), topLeft = Offset(10.2f * u, 8.2f * u), size = Size(4f * u, 4.3f * u))
                drawRect(
                    color = Color(0xFF0F172A),
                    topLeft = Offset(6.2f * u, 4f * u),
                    size = Size(12f * u, 8.5f * u),
                    style = Stroke(width = 1f * u, join = StrokeJoin.Round),
                )
            }
            SeekbarStyle.SNAIL -> {
                // Glowing beamed music note badge
                drawCircle(color = Color(0xFFFDF2F8), radius = 9.2f * u, center = Offset(11f * u, 11f * u))
                drawCircle(color = Color(0xFFEC4899), radius = 9.2f * u, center = Offset(11f * u, 11f * u), style = Stroke(width = 1.4f * u))
                val beam = Path().apply {
                    moveTo(8.5f * u, 14.5f * u)
                    lineTo(8.5f * u, 7.2f * u)
                    lineTo(14.5f * u, 5.8f * u)
                    lineTo(14.5f * u, 13.2f * u)
                }
                drawPath(beam, color = Color(0xFFBE185D), style = Stroke(width = 1.6f * u, cap = StrokeCap.Round, join = StrokeJoin.Round))
                rotate(degrees = -18f, pivot = Offset(7.3f * u, 14.7f * u)) {
                    drawOval(color = Color(0xFFEC4899), topLeft = Offset(5.2f * u, 13.2f * u), size = Size(4.2f * u, 3f * u))
                }
                rotate(degrees = -18f, pivot = Offset(13.3f * u, 13.4f * u)) {
                    drawOval(color = Color(0xFFEC4899), topLeft = Offset(11.2f * u, 11.9f * u), size = Size(4.2f * u, 3f * u))
                }
            }
            SeekbarStyle.CAT_YARN, SeekbarStyle.STAR_YARN -> {
                // Big cozy yarn spool + golden knot bell
                drawCircle(color = Color(0xFFFBCFE8), radius = 8.6f * u, center = Offset(11f * u, 11.5f * u))
                drawCircle(color = Color(0xFFDB2777), radius = 8.6f * u, center = Offset(11f * u, 11.5f * u), style = Stroke(width = 1.4f * u))
                val weaveH = Path().apply {
                    moveTo(4.5f * u, 9f * u)
                    cubicTo(8f * u, 6.4f * u, 14f * u, 6.4f * u, 17.5f * u, 9f * u)
                    moveTo(3.8f * u, 13f * u)
                    cubicTo(8f * u, 10.4f * u, 14f * u, 10.4f * u, 18.2f * u, 13f * u)
                }
                drawPath(weaveH, color = Color(0xFFEC4899), style = Stroke(width = 1.25f * u, cap = StrokeCap.Round))
                val weaveV = Path().apply {
                    moveTo(11f * u, 3.4f * u)
                    cubicTo(8.4f * u, 7.6f * u, 8.4f * u, 15.4f * u, 11f * u, 19.6f * u)
                }
                drawPath(weaveV, color = Color(0xFF38BDF8), style = Stroke(width = 1.25f * u, cap = StrokeCap.Round))
                drawCircle(color = Color(0xFFFACC15), radius = 2.2f * u, center = Offset(16.5f * u, 5f * u))
                drawCircle(color = Color(0xFFB45309), radius = 2.2f * u, center = Offset(16.5f * u, 5f * u), style = Stroke(width = 0.9f * u))
            }
            SeekbarStyle.FIRE_MARIO -> {
                // Classic Mario ? block
                drawRoundRect(
                    color = if (isSmashed) Color(0xFFFDE047) else Color(0xFFF59E0B),
                    topLeft = Offset(1f * u, 1f * u),
                    size = Size(20f * u, 20f * u),
                    cornerRadius = CornerRadius(3f * u, 3f * u),
                )
                drawRect(color = Color(0xB3FDE68A), topLeft = Offset(3f * u, 3f * u), size = Size(16f * u, 2f * u))
                drawRect(color = Color(0x8CB45309), topLeft = Offset(3f * u, 17.5f * u), size = Size(16f * u, 2f * u))
                drawRoundRect(
                    color = Color(0xFF92400E),
                    topLeft = Offset(1f * u, 1f * u),
                    size = Size(20f * u, 20f * u),
                    cornerRadius = CornerRadius(3f * u, 3f * u),
                    style = Stroke(width = 1.6f * u),
                )
                // 4 corner rivets
                drawCircle(color = Color(0xFF92400E), radius = 0.9f * u, center = Offset(4.2f * u, 4.2f * u))
                drawCircle(color = Color(0xFF92400E), radius = 0.9f * u, center = Offset(17.8f * u, 4.2f * u))
                drawCircle(color = Color(0xFF92400E), radius = 0.9f * u, center = Offset(4.2f * u, 17.8f * u))
                drawCircle(color = Color(0xFF92400E), radius = 0.9f * u, center = Offset(17.8f * u, 17.8f * u))

                // ? mark
                val qPath = Path().apply {
                    moveTo(8.5f * u, 8.2f * u)
                    cubicTo(8.5f * u, 6.8f * u, 9.6f * u, 6f * u, 11.1f * u, 6f * u)
                    cubicTo(12.7f * u, 6f * u, 13.7f * u, 6.8f * u, 13.7f * u, 8.1f * u)
                    cubicTo(13.7f * u, 9.1f * u, 13.1f * u, 9.8f * u, 12.1f * u, 10.3f * u)
                    cubicTo(11.4f * u, 10.7f * u, 11.1f * u, 11.1f * u, 11.1f * u, 12f * u)
                    lineTo(11.1f * u, 12.5f * u)
                }
                drawPath(qPath, color = Color(0xFFFFFBEB), style = Stroke(width = 2.1f * u, cap = StrokeCap.Round))
                drawCircle(color = Color(0xFFFFFBEB), radius = 1.25f * u, center = Offset(11.1f * u, 15.3f * u))

                if (isSmashed) {
                    val spread = 3.5f * u + burstProgress * 5.5f * u
                    // 4 flying brick shards + popping coin
                    drawRect(color = Color(0xFFF59E0B), topLeft = Offset(-spread, -spread), size = Size(4.2f * u, 4.2f * u))
                    drawRect(color = Color(0xFFFBBF24), topLeft = Offset(18f * u + spread, -spread), size = Size(4.2f * u, 4.2f * u))
                    drawRect(color = Color(0xFFD97706), topLeft = Offset(-spread * 0.8f, 16f * u + spread * 0.5f), size = Size(4.2f * u, 4.2f * u))
                    drawRect(color = Color(0xFFF59E0B), topLeft = Offset(18f * u + spread * 0.8f, 16f * u + spread * 0.5f), size = Size(4.2f * u, 4.2f * u))

                    val coinCy = -8f * u - burstProgress * 5f * u
                    drawOval(color = Color(0xFFFACC15), topLeft = Offset(6.8f * u, coinCy - 5.2f * u), size = Size(8.4f * u, 10.4f * u))
                    drawOval(color = Color(0xFFB45309), topLeft = Offset(6.8f * u, coinCy - 5.2f * u), size = Size(8.4f * u, 10.4f * u), style = Stroke(width = 1.1f * u))
                    drawRoundRect(color = Color(0xFFFEF08A), topLeft = Offset(10.1f * u, coinCy - 3.0f * u), size = Size(1.8f * u, 6.0f * u), cornerRadius = CornerRadius(0.8f * u, 0.8f * u))
                }
            }
        }
    }
}

fun DrawScope.drawRunnerCharacter(
    style: SeekbarStyle,
    topLeft: Offset,
    unit: Float,
    accent: Color,
    isRunning: Boolean = false,
    isJumpingPause: Boolean = false,
    isSmashed: Boolean = false,
    isSeeking: Boolean = false,
    runPhase: Float = 0f,
    spinDeg: Float = 0f,
    bobPhase: Float = 0f,
) {
    val u = unit
    val moving = isRunning || isSeeking
    val happyPose = isSeeking || isJumpingPause || isSmashed

    translate(left = topLeft.x, top = topLeft.y) {
        when (style) {
            // 1. Mèo con vờn cuộn len (cat-yarn) — exact 24x24 SVG port
            SeekbarStyle.CAT_YARN -> {
                val tailWag = if (isSeeking) sin(runPhase * 2.2f) * 14f else if (isRunning || isJumpingPause) sin(bobPhase * 2f) * 8f else 0f
                rotate(degrees = tailWag, pivot = Offset(7.2f * u, 16.4f * u)) {
                    val tail = Path().apply {
                        moveTo(7.2f * u, 16.4f * u)
                        cubicTo(4.2f * u, 15.7f * u, 3f * u, 12.8f * u, 4.8f * u, 10.6f * u)
                        cubicTo(5.9f * u, 9.2f * u, 5.1f * u, 7.6f * u, 3.5f * u, 8.1f * u)
                    }
                    drawPath(tail, color = Color(0xFFFB923C), style = Stroke(width = 2.3f * u, cap = StrokeCap.Round))
                }

                // Chubby cream-apricot body
                drawOval(color = Color(0xFFFFF7ED), topLeft = Offset(5.8f * u, 11.9f * u), size = Size(8.8f * u, 7.8f * u))
                drawOval(color = Color(0xFFEA580C), topLeft = Offset(5.8f * u, 11.9f * u), size = Size(8.8f * u, 7.8f * u), style = Stroke(width = 0.95f * u))
                // Soft pink belly
                drawOval(color = Color(0xFFFCE7F3), topLeft = Offset(8.5f * u, 14.2f * u), size = Size(4.6f * u, 4.4f * u))

                // Back & front paws
                drawOval(color = Color(0xFFFFF7ED), topLeft = Offset(6.3f * u, 18.15f * u), size = Size(3.2f * u, 2.3f * u))
                drawOval(color = Color(0xFFEA580C), topLeft = Offset(6.3f * u, 18.15f * u), size = Size(3.2f * u, 2.3f * u), style = Stroke(width = 0.85f * u))
                drawOval(color = Color(0xFFFFF7ED), topLeft = Offset(12.05f * u, 16.6f * u), size = Size(3.5f * u, 2.4f * u))
                drawOval(color = Color(0xFFEA580C), topLeft = Offset(12.05f * u, 16.6f * u), size = Size(3.5f * u, 2.4f * u), style = Stroke(width = 0.85f * u))
                drawLine(color = Color(0xFFFFF7ED), start = Offset(12.2f * u, 14.9f * u), end = Offset(15.7f * u, 16.2f * u), strokeWidth = 2.4f * u, cap = StrokeCap.Round)
                drawCircle(color = Color(0xFFFFF1F2), radius = 1.3f * u, center = Offset(15.9f * u, 16.3f * u))
                drawCircle(color = Color(0xFFEA580C), radius = 1.3f * u, center = Offset(15.9f * u, 16.3f * u), style = Stroke(width = 0.75f * u))

                // Sculpted kitten head + ears
                val head = Path().apply {
                    moveTo(6.4f * u, 9.2f * u)
                    lineTo(7.3f * u, 5.3f * u)
                    lineTo(9.8f * u, 7.6f * u)
                    lineTo(12.4f * u, 7.6f * u)
                    lineTo(14.8f * u, 5.3f * u)
                    lineTo(15.8f * u, 9.2f * u)
                    cubicTo(16.8f * u, 10.4f * u, 17f * u, 12.2f * u, 16.2f * u, 13.7f * u)
                    cubicTo(15.3f * u, 15.2f * u, 13.4f * u, 15.9f * u, 11.1f * u, 15.9f * u)
                    cubicTo(8.8f * u, 15.9f * u, 6.9f * u, 15.2f * u, 6f * u, 13.7f * u)
                    cubicTo(5.2f * u, 12.2f * u, 5.4f * u, 10.4f * u, 6.4f * u, 9.2f * u)
                    close()
                }
                drawPath(head, color = Color(0xFFFFF7ED))
                drawPath(head, color = Color(0xFFEA580C), style = Stroke(width = 0.95f * u, join = StrokeJoin.Round))

                val earL = Path().apply { moveTo(7.1f * u, 8.6f * u); lineTo(7.7f * u, 6.5f * u); lineTo(9.2f * u, 7.8f * u); close() }
                val earR = Path().apply { moveTo(15.1f * u, 8.6f * u); lineTo(14.5f * u, 6.5f * u); lineTo(13f * u, 7.8f * u); close() }
                drawPath(earL, color = Color(0xFFF9A8D4))
                drawPath(earR, color = Color(0xFFFDBA74))

                // Expressive eyes
                if (happyPose) {
                    val eyeL = Path().apply { moveTo(8.1f * u, 11.5f * u); quadraticTo(9f * u, 10.3f * u, 9.9f * u, 11.5f * u) }
                    val eyeR = Path().apply { moveTo(12.3f * u, 11.5f * u); quadraticTo(13.2f * u, 10.3f * u, 14.1f * u, 11.5f * u) }
                    drawPath(eyeL, color = Color(0xFF0F172A), style = Stroke(width = 1.05f * u, cap = StrokeCap.Round))
                    drawPath(eyeR, color = Color(0xFF0F172A), style = Stroke(width = 1.05f * u, cap = StrokeCap.Round))
                } else {
                    drawCircle(color = Color(0xFF0F172A), radius = 0.95f * u, center = Offset(9.1f * u, 11.2f * u))
                    drawCircle(color = Color(0xFF0F172A), radius = 0.95f * u, center = Offset(13.1f * u, 11.2f * u))
                    drawCircle(color = Color.White, radius = 0.35f * u, center = Offset(8.8f * u, 10.8f * u))
                    drawCircle(color = Color.White, radius = 0.35f * u, center = Offset(12.8f * u, 10.8f * u))
                }

                // Rosy cheeks & smile
                drawOval(color = Color(0xD9F9A8D4), topLeft = Offset(6.45f * u, 11.95f * u), size = Size(1.9f * u, 1.1f * u))
                drawOval(color = Color(0xD9F9A8D4), topLeft = Offset(13.85f * u, 11.95f * u), size = Size(1.9f * u, 1.1f * u))
                val smile = Path().apply { moveTo(10.3f * u, 12.9f * u); quadraticTo(11.1f * u, 13.8f * u, 11.9f * u, 12.9f * u) }
                drawPath(smile, color = Color(0xFFEC4899), style = Stroke(width = 0.9f * u, cap = StrokeCap.Round))

                // Little spinning pink yarn ball in front
                rotate(degrees = if (moving) spinDeg * 1.4f else 0f, pivot = Offset(19.6f * u, 19.2f * u)) {
                    drawCircle(color = Color(0xFFFBCFE8), radius = 3.2f * u, center = Offset(19.6f * u, 19.2f * u))
                    drawCircle(color = Color(0xFFDB2777), radius = 3.2f * u, center = Offset(19.6f * u, 19.2f * u), style = Stroke(width = 0.95f * u))
                    val yh = Path().apply {
                        moveTo(17.2f * u, 18f * u)
                        cubicTo(18.8f * u, 16.9f * u, 20.6f * u, 16.9f * u, 22f * u, 18f * u)
                        moveTo(17.3f * u, 20.5f * u)
                        cubicTo(18.9f * u, 19.4f * u, 20.7f * u, 19.4f * u, 22.1f * u, 20.5f * u)
                    }
                    drawPath(yh, color = Color(0xFFEC4899), style = Stroke(width = 0.8f * u, cap = StrokeCap.Round))
                    val yv = Path().apply {
                        moveTo(19.5f * u, 16.3f * u)
                        cubicTo(18.4f * u, 18.2f * u, 18.4f * u, 20.2f * u, 19.5f * u, 22.1f * u)
                    }
                    drawPath(yv, color = Color(0xFF38BDF8), style = Stroke(width = 0.8f * u, cap = StrokeCap.Round))
                }

                // Joy sparkle star when scrubbing
                if (isSeeking) {
                    val star = Path().apply {
                        moveTo(11.2f * u, 2.2f * u)
                        lineTo(11.7f * u, 3.4f * u)
                        lineTo(13f * u, 3.6f * u)
                        lineTo(12f * u, 4.5f * u)
                        lineTo(12.3f * u, 5.8f * u)
                        lineTo(11.2f * u, 5.1f * u)
                        lineTo(10.1f * u, 5.8f * u)
                        lineTo(10.4f * u, 4.5f * u)
                        lineTo(9.4f * u, 3.6f * u)
                        lineTo(10.7f * u, 3.4f * u)
                        close()
                    }
                    drawPath(star, color = Color(0xFFF472B6))
                }
            }

            // 2. Cuộn len (star-mario) — exact 24x24 SVG port
            SeekbarStyle.STAR_YARN -> {
                val tail = Path().apply {
                    moveTo(5.4f * u, 17.8f * u)
                    cubicTo(3.5f * u, 19f * u, 2.4f * u, 17.8f * u, 1.8f * u, 19.6f * u)
                }
                drawPath(tail, color = Color(0xFFEC4899), style = Stroke(width = 1.4f * u, cap = StrokeCap.Round))

                rotate(degrees = if (moving) spinDeg else 0f, pivot = Offset(12f * u, 12f * u)) {
                    drawCircle(color = Color(0xFFFCE7F3), radius = 8.2f * u, center = Offset(12f * u, 12f * u))
                    drawCircle(color = Color(0xFFDB2777), radius = 8.2f * u, center = Offset(12f * u, 12f * u), style = Stroke(width = 1.2f * u))
                    val wh = Path().apply {
                        moveTo(5.6f * u, 9.3f * u)
                        cubicTo(9f * u, 6.7f * u, 15f * u, 6.7f * u, 18.4f * u, 9.3f * u)
                        moveTo(4.7f * u, 13.1f * u)
                        cubicTo(9f * u, 10.5f * u, 15f * u, 10.5f * u, 19.3f * u, 13.1f * u)
                        moveTo(6.6f * u, 16.6f * u)
                        cubicTo(10f * u, 14.5f * u, 14f * u, 14.5f * u, 17.4f * u, 16.6f * u)
                    }
                    drawPath(wh, color = Color(0xFFF472B6), style = Stroke(width = 1.25f * u, cap = StrokeCap.Round))
                    val wv = Path().apply {
                        moveTo(11.6f * u, 4.1f * u)
                        cubicTo(8.8f * u, 8.3f * u, 8.8f * u, 15.7f * u, 11.6f * u, 19.9f * u)
                        moveTo(15.8f * u, 5.2f * u)
                        cubicTo(13.6f * u, 9f * u, 13.6f * u, 15f * u, 15.8f * u, 18.8f * u)
                    }
                    drawPath(wv, color = Color(0xFF38BDF8), style = Stroke(width = 1.2f * u, cap = StrokeCap.Round))
                }

                // Stationary kawaii face overlay
                drawCircle(color = Color(0xFF0F172A), radius = 1.05f * u, center = Offset(9.6f * u, 11.6f * u))
                drawCircle(color = Color(0xFF0F172A), radius = 1.05f * u, center = Offset(14.4f * u, 11.6f * u))
                drawCircle(color = Color.White, radius = 0.35f * u, center = Offset(9.25f * u, 11.15f * u))
                drawCircle(color = Color.White, radius = 0.35f * u, center = Offset(14.05f * u, 11.15f * u))
                drawOval(color = Color(0xD9F9A8D4), topLeft = Offset(6.85f * u, 12.4f * u), size = Size(2.1f * u, 1.2f * u))
                drawOval(color = Color(0xD9F9A8D4), topLeft = Offset(15.05f * u, 12.4f * u), size = Size(2.1f * u, 1.2f * u))
                val smile = Path().apply { moveTo(10.9f * u, 13.4f * u); quadraticTo(12f * u, 14.5f * u, 13.1f * u, 13.4f * u) }
                drawPath(smile, color = Color(0xFFBE185D), style = Stroke(width = 1f * u, cap = StrokeCap.Round))
            }

            // 3. Gấu trúc lăn tròn có tay chân chuyển động (ice-mario) — exact 24x24 SVG port
            SeekbarStyle.PANDA -> {
                val limbWave = if (moving || isJumpingPause) sin(runPhase) * 14f else 0f
                rotate(degrees = if (moving) spinDeg else 0f, pivot = Offset(12f * u, 12.8f * u)) {
                    // Hind legs + pink pads
                    rotate(degrees = 14f + limbWave, pivot = Offset(8.5f * u, 19.4f * u)) {
                        drawRoundRect(color = Color(0xFF1E293B), topLeft = Offset(6.7f * u, 17.2f * u), size = Size(3.6f * u, 4.4f * u), cornerRadius = CornerRadius(1.8f * u, 1.8f * u))
                        drawOval(color = Color(0xE6F9A8D4), topLeft = Offset(7.1f * u, 19.5f * u), size = Size(2.2f * u, 1.6f * u))
                    }
                    rotate(degrees = -14f - limbWave, pivot = Offset(15.5f * u, 19.4f * u)) {
                        drawRoundRect(color = Color(0xFF1E293B), topLeft = Offset(13.7f * u, 17.2f * u), size = Size(3.6f * u, 4.4f * u), cornerRadius = CornerRadius(1.8f * u, 1.8f * u))
                        drawOval(color = Color(0xE6F9A8D4), topLeft = Offset(14.7f * u, 19.5f * u), size = Size(2.2f * u, 1.6f * u))
                    }

                    // Chubby white belly
                    drawOval(color = Color.White, topLeft = Offset(6.3f * u, 10.9f * u), size = Size(11.4f * u, 9.0f * u))
                    drawOval(color = Color(0xFF1E293B), topLeft = Offset(6.3f * u, 10.9f * u), size = Size(11.4f * u, 9.0f * u), style = Stroke(width = 1.15f * u))

                    // Black shoulder band
                    val band = Path().apply {
                        moveTo(6.8f * u, 14.3f * u)
                        cubicTo(8.5f * u, 15.8f * u, 15.5f * u, 15.8f * u, 17.2f * u, 14.3f * u)
                        lineTo(16.4f * u, 12.6f * u)
                        lineTo(7.6f * u, 12.6f * u)
                        close()
                    }
                    drawPath(band, color = Color(0xFF1E293B))

                    // Front arms / paws
                    rotate(degrees = -28f - limbWave, pivot = Offset(5.7f * u, 14.7f * u)) {
                        drawOval(color = Color(0xFF1E293B), topLeft = Offset(3.5f * u, 13.15f * u), size = Size(4.4f * u, 3.1f * u))
                        drawCircle(color = Color(0xBFF9A8D4), radius = 0.65f * u, center = Offset(4.8f * u, 14.7f * u))
                    }
                    rotate(degrees = 28f + limbWave, pivot = Offset(18.3f * u, 14.7f * u)) {
                        drawOval(color = Color(0xFF1E293B), topLeft = Offset(16.1f * u, 13.15f * u), size = Size(4.4f * u, 3.1f * u))
                        drawCircle(color = Color(0xBFF9A8D4), radius = 0.65f * u, center = Offset(19.2f * u, 14.7f * u))
                    }

                    // Round black ears
                    drawCircle(color = Color(0xFF1E293B), radius = 2.25f * u, center = Offset(7.4f * u, 5.3f * u))
                    drawCircle(color = Color(0xFF1E293B), radius = 2.25f * u, center = Offset(16.6f * u, 5.3f * u))
                    drawCircle(color = Color(0x99475569), radius = 0.85f * u, center = Offset(7.5f * u, 5.4f * u))
                    drawCircle(color = Color(0x99475569), radius = 0.85f * u, center = Offset(16.5f * u, 5.4f * u))

                    // Round panda head
                    drawOval(color = Color.White, topLeft = Offset(6.4f * u, 4.5f * u), size = Size(11.2f * u, 9.8f * u))
                    drawOval(color = Color(0xFF1E293B), topLeft = Offset(6.4f * u, 4.5f * u), size = Size(11.2f * u, 9.8f * u), style = Stroke(width = 1.15f * u))

                    // Tilted iconic eye patches
                    rotate(degrees = -14f, pivot = Offset(9.6f * u, 9.1f * u)) {
                        drawOval(color = Color(0xFF1E293B), topLeft = Offset(8.05f * u, 7.25f * u), size = Size(3.1f * u, 3.7f * u))
                    }
                    rotate(degrees = 14f, pivot = Offset(14.4f * u, 9.1f * u)) {
                        drawOval(color = Color(0xFF1E293B), topLeft = Offset(12.85f * u, 7.25f * u), size = Size(3.1f * u, 3.7f * u))
                    }
                    drawCircle(color = Color.White, radius = 0.6f * u, center = Offset(9.75f * u, 8.85f * u))
                    drawCircle(color = Color.White, radius = 0.6f * u, center = Offset(14.25f * u, 8.85f * u))

                    // Cute nose, cheeks & smile
                    drawOval(color = Color(0xFF1E293B), topLeft = Offset(11.05f * u, 10.05f * u), size = Size(1.9f * u, 1.3f * u))
                    drawOval(color = Color(0xD9F9A8D4), topLeft = Offset(7.3f * u, 10.58f * u), size = Size(1.8f * u, 1.04f * u))
                    drawOval(color = Color(0xD9F9A8D4), topLeft = Offset(14.9f * u, 10.58f * u), size = Size(1.8f * u, 1.04f * u))
                    val smile = Path().apply { moveTo(10.9f * u, 11.9f * u); quadraticTo(12f * u, 12.7f * u, 13.1f * u, 11.9f * u) }
                    drawPath(smile, color = Color(0xFF1E293B), style = Stroke(width = 0.9f * u, cap = StrokeCap.Round))
                }
            }

            // 4. Cô gái đạp xe (luigi) — exact 24x24 SVG port
            SeekbarStyle.BIKE -> {
                val wRot = if (moving) spinDeg * 1.4f else 0f
                fun drawBikeWheel(cx: Float, cy: Float) {
                    rotate(degrees = wRot, pivot = Offset(cx * u, cy * u)) {
                        drawCircle(color = Color(0xA6FFFFFF), radius = 3.7f * u, center = Offset(cx * u, cy * u))
                        drawCircle(color = Color(0xFF0F172A), radius = 3.7f * u, center = Offset(cx * u, cy * u), style = Stroke(width = 1.1f * u))
                        drawCircle(color = Color(0xFF38BDF8), radius = 2.7f * u, center = Offset(cx * u, cy * u), style = Stroke(width = 0.75f * u))
                        drawLine(color = Color(0xFF64748B), start = Offset(cx * u, (cy - 3.1f) * u), end = Offset(cx * u, (cy + 3.1f) * u), strokeWidth = 0.7f * u)
                        drawLine(color = Color(0xFF64748B), start = Offset((cx - 3.1f) * u, cy * u), end = Offset((cx + 3.1f) * u, cy * u), strokeWidth = 0.7f * u)
                        drawCircle(color = Color(0xFF0284C7), radius = 0.8f * u, center = Offset(cx * u, cy * u))
                    }
                }
                drawBikeWheel(6.2f, 18.2f)
                drawBikeWheel(18.2f, 18.2f)

                // Mint bicycle frame + handlebar
                val frame = Path().apply {
                    moveTo(6.2f * u, 18.2f * u)
                    lineTo(10.8f * u, 18.2f * u)
                    lineTo(15.4f * u, 13.8f * u)
                    lineTo(9.8f * u, 13.8f * u)
                    close()
                    moveTo(15.4f * u, 13.8f * u)
                    lineTo(18.2f * u, 18.2f * u)
                    moveTo(15.4f * u, 13.8f * u)
                    lineTo(14.8f * u, 11.4f * u)
                    lineTo(16.8f * u, 11.4f * u)
                }
                drawPath(frame, color = Color(0xFF14B8A6), style = Stroke(width = 1.35f * u, cap = StrokeCap.Round, join = StrokeJoin.Round))

                // Amber front basket
                drawRoundRect(color = Color(0xFFFDE68A), topLeft = Offset(16.8f * u, 12.2f * u), size = Size(2.6f * u, 2f * u), cornerRadius = CornerRadius(0.5f * u, 0.5f * u))
                drawRoundRect(color = Color(0xFFD97706), topLeft = Offset(16.8f * u, 12.2f * u), size = Size(2.6f * u, 2f * u), cornerRadius = CornerRadius(0.5f * u, 0.5f * u), style = Stroke(width = 0.65f * u))

                // Flowing ponytail
                val pony = Path().apply {
                    moveTo(7.5f * u, 6.8f * u)
                    cubicTo(5.1f * u, 6.5f * u, 3.6f * u, 8f * u, 3f * u, 9.9f * u)
                    cubicTo(4.5f * u, 9.8f * u, 5.8f * u, 9.2f * u, 7.2f * u, 8.2f * u)
                    close()
                }
                drawPath(pony, color = Color(0xFF92400E))

                // Pedaling leg & shoe
                drawLine(color = Color(0xFF38BDF8), start = Offset(9.6f * u, 14f * u), end = Offset(12.6f * u, 17.5f * u), strokeWidth = 2.1f * u, cap = StrokeCap.Round)
                drawCircle(color = Color(0xFFF43F5E), radius = 1.05f * u, center = Offset(12.6f * u, 17.8f * u))

                // Pink dress torso
                val dress = Path().apply {
                    moveTo(8.1f * u, 10.6f * u)
                    cubicTo(8.1f * u, 9.5f * u, 9f * u, 8.8f * u, 10.1f * u, 8.8f * u)
                    cubicTo(11.3f * u, 8.8f * u, 12.1f * u, 9.6f * u, 12.1f * u, 10.8f * u)
                    lineTo(11.7f * u, 13.9f * u)
                    lineTo(8.3f * u, 13.9f * u)
                    close()
                }
                drawPath(dress, color = Color(0xFFF472B6))
                drawPath(dress, color = Color(0xFFBE185D), style = Stroke(width = 0.65f * u))

                // Reaching arm
                drawLine(color = Color(0xFFFFE4C4), start = Offset(11.3f * u, 10.2f * u), end = Offset(14.7f * u, 11.6f * u), strokeWidth = 1.7f * u, cap = StrokeCap.Round)

                // Chibi head + pink cap
                drawCircle(color = Color(0xFFFFE4C4), radius = 2.75f * u, center = Offset(10.4f * u, 6.6f * u))
                drawCircle(color = Color(0xFF9A3412), radius = 2.75f * u, center = Offset(10.4f * u, 6.6f * u), style = Stroke(width = 0.6f * u))
                val cap = Path().apply {
                    moveTo(7.6f * u, 5.8f * u)
                    cubicTo(7.8f * u, 3.8f * u, 9.2f * u, 3f * u, 10.7f * u, 3f * u)
                    cubicTo(12.2f * u, 3f * u, 13.3f * u, 4f * u, 13.4f * u, 5.8f * u)
                    close()
                }
                drawPath(cap, color = Color(0xFFEC4899))
                drawPath(cap, color = Color(0xFF9D174D), style = Stroke(width = 0.6f * u))
                drawRoundRect(color = Color(0xFFF9A8D4), topLeft = Offset(10.4f * u, 5.1f * u), size = Size(3.7f * u, 1.05f * u), cornerRadius = CornerRadius(0.5f * u, 0.5f * u))
                drawCircle(color = Color(0xFF0F172A), radius = 0.55f * u, center = Offset(11.5f * u, 6.8f * u))
                drawCircle(color = Color(0xD9F9A8D4), radius = 0.6f * u, center = Offset(10.7f * u, 7.6f * u))
            }

            // 5. Chú ốc sên đội nốt nhạc (pixel-mario) — exact 24x24 SVG port
            SeekbarStyle.SNAIL -> {
                val noteBobY = if (moving || isJumpingPause) sin(bobPhase * 2f) * 0.9f * u else 0f
                translate(top = noteBobY) {
                    val noteStem = Path().apply {
                        moveTo(11.6f * u, 8.3f * u)
                        lineTo(11.6f * u, 3.1f * u)
                        lineTo(15.6f * u, 4.1f * u)
                        lineTo(15.6f * u, 5.8f * u)
                        lineTo(12.7f * u, 5.1f * u)
                        lineTo(12.7f * u, 8.3f * u)
                    }
                    drawPath(noteStem, color = Color(0xFFF472B6))
                    drawPath(noteStem, color = Color(0xFFDB2777), style = Stroke(width = 1.25f * u, cap = StrokeCap.Round, join = StrokeJoin.Round))
                    rotate(degrees = -16f, pivot = Offset(10.5f * u, 8.5f * u)) {
                        drawOval(color = Color(0xFFEC4899), topLeft = Offset(8.65f * u, 7.15f * u), size = Size(3.7f * u, 2.7f * u))
                        drawOval(color = Color(0xFF9D174D), topLeft = Offset(8.65f * u, 7.15f * u), size = Size(3.7f * u, 2.7f * u), style = Stroke(width = 0.65f * u))
                    }
                }

                // Eye stalks
                drawLine(color = Color(0xFF0F766E), start = Offset(18f * u, 15.8f * u), end = Offset(19.1f * u, 13.1f * u), strokeWidth = 1.05f * u, cap = StrokeCap.Round)
                drawLine(color = Color(0xFF0F766E), start = Offset(19.8f * u, 16.4f * u), end = Offset(21.3f * u, 14.1f * u), strokeWidth = 1.05f * u, cap = StrokeCap.Round)
                drawCircle(color = Color.White, radius = 1.05f * u, center = Offset(19.2f * u, 12.7f * u))
                drawCircle(color = Color(0xFF0F766E), radius = 1.05f * u, center = Offset(19.2f * u, 12.7f * u), style = Stroke(width = 0.7f * u))
                drawCircle(color = Color.White, radius = 1.05f * u, center = Offset(21.4f * u, 13.7f * u))
                drawCircle(color = Color(0xFF0F766E), radius = 1.05f * u, center = Offset(21.4f * u, 13.7f * u), style = Stroke(width = 0.7f * u))
                drawCircle(color = Color(0xFF0F172A), radius = 0.45f * u, center = Offset(19.3f * u, 12.7f * u))
                drawCircle(color = Color(0xFF0F172A), radius = 0.45f * u, center = Offset(21.5f * u, 13.7f * u))

                // Soft pastel aqua gliding foot
                val foot = Path().apply {
                    moveTo(3.2f * u, 20.1f * u)
                    cubicTo(3.2f * u, 18.6f * u, 4.7f * u, 17.9f * u, 7.5f * u, 17.9f * u)
                    lineTo(16.6f * u, 17.9f * u)
                    cubicTo(17.4f * u, 16.1f * u, 18.6f * u, 15.5f * u, 20.1f * u, 16f * u)
                    cubicTo(21.3f * u, 16.4f * u, 22f * u, 17.7f * u, 21.7f * u, 19.2f * u)
                    cubicTo(21.4f * u, 20.5f * u, 20f * u, 21.2f * u, 17.8f * u, 21.2f * u)
                    lineTo(5.6f * u, 21.2f * u)
                    cubicTo(4f * u, 21.2f * u, 3.2f * u, 20.8f * u, 3.2f * u, 20.1f * u)
                    close()
                }
                drawPath(foot, color = Color(0xFFA7F3D0))
                drawPath(foot, color = Color(0xFF0F766E), style = Stroke(width = 0.95f * u, join = StrokeJoin.Round))

                // Cheek & smile
                drawOval(color = Color(0xD9F9A8D4), topLeft = Offset(18.15f * u, 18.15f * u), size = Size(1.9f * u, 1.1f * u))
                val smile = Path().apply { moveTo(19.7f * u, 19.5f * u); quadraticTo(20.4f * u, 20f * u, 21f * u, 19.3f * u) }
                drawPath(smile, color = Color(0xFF0F766E), style = Stroke(width = 0.75f * u, cap = StrokeCap.Round))

                // Warm amber spiral shell
                drawCircle(color = Color(0xFFFDE68A), radius = 5.3f * u, center = Offset(10.9f * u, 14.9f * u))
                drawCircle(color = Color(0xFFD97706), radius = 5.3f * u, center = Offset(10.9f * u, 14.9f * u), style = Stroke(width = 1.15f * u))
                val spiral = Path().apply {
                    moveTo(11f * u, 12.1f * u)
                    cubicTo(12.7f * u, 12.1f * u, 13.9f * u, 13.3f * u, 13.9f * u, 14.9f * u)
                    cubicTo(13.9f * u, 16.7f * u, 12.4f * u, 18f * u, 10.6f * u, 18f * u)
                    cubicTo(8.6f * u, 18f * u, 7.3f * u, 16.4f * u, 7.5f * u, 14.4f * u)
                    cubicTo(7.7f * u, 12.4f * u, 9.5f * u, 11.2f * u, 11.4f * u, 11.5f * u)
                }
                drawPath(spiral, color = Color(0xFFD97706), style = Stroke(width = 1.1f * u, cap = StrokeCap.Round))
                drawCircle(color = Color(0xFFF59E0B), radius = 1.05f * u, center = Offset(11.1f * u, 14.8f * u))
            }

            // 6. Mario Lửa (fire-mario) — exact 24x24 SVG port
            SeekbarStyle.FIRE_MARIO -> {
                val capColor = Color.White
                val capShade = Color(0xFFE2E8F0)
                val badgeText = Color(0xFFDC2626)
                val shirt = Color(0xFFF8FAFC)
                val overalls = Color(0xFFDC2626)
                val overallsDark = Color(0xFF991B1B)
                val button = Color(0xFFFACC15)
                val shoe = Color(0xFF92400E)
                val showJumpPose = isJumpingPause || isSmashed
                val swing = if (isRunning) sin(runPhase) * 24f else 0f

                if (showJumpPose) {
                    drawRoundRect(color = shirt, topLeft = Offset(16f * u, 2.2f * u), size = Size(3f * u, 8f * u), cornerRadius = CornerRadius(1.4f * u, 1.4f * u))
                    drawRoundRect(color = Color(0xFF0F172A), topLeft = Offset(16f * u, 2.2f * u), size = Size(3f * u, 8f * u), cornerRadius = CornerRadius(1.4f * u, 1.4f * u), style = Stroke(width = 0.65f * u))
                    drawRoundRect(color = Color.White, topLeft = Offset(15.5f * u, 1f * u), size = Size(4f * u, 3.2f * u), cornerRadius = CornerRadius(1.3f * u, 1.3f * u))
                    drawRoundRect(color = Color(0xFF475569), topLeft = Offset(15.5f * u, 1f * u), size = Size(4f * u, 3.2f * u), cornerRadius = CornerRadius(1.3f * u, 1.3f * u), style = Stroke(width = 0.65f * u))
                }

                // Cap dome + visor + M badge
                val capPath = Path().apply {
                    moveTo(6.2f * u, 7.6f * u)
                    cubicTo(6.2f * u, 4.1f * u, 8.8f * u, 2.3f * u, 12.2f * u, 2.3f * u)
                    cubicTo(15.5f * u, 2.3f * u, 17.7f * u, 4.2f * u, 17.7f * u, 7.6f * u)
                    close()
                }
                drawPath(capPath, color = capColor)
                drawPath(capPath, color = Color(0xFF0F172A), style = Stroke(width = 0.7f * u))
                drawRoundRect(color = capShade, topLeft = Offset(11f * u, 6.2f * u), size = Size(8.4f * u, 2.1f * u), cornerRadius = CornerRadius(1f * u, 1f * u))
                drawRoundRect(color = Color(0xFF0F172A), topLeft = Offset(11f * u, 6.2f * u), size = Size(8.4f * u, 2.1f * u), cornerRadius = CornerRadius(1f * u, 1f * u), style = Stroke(width = 0.65f * u))
                drawCircle(color = Color.White, radius = 1.75f * u, center = Offset(12.3f * u, 4.8f * u))
                drawCircle(color = capShade, radius = 1.75f * u, center = Offset(12.3f * u, 4.8f * u), style = Stroke(width = 0.4f * u))
                val mBadge = Path().apply {
                    moveTo(11.4f * u, 5.5f * u); lineTo(11.4f * u, 4.2f * u)
                    lineTo(12.3f * u, 5f * u); lineTo(13.2f * u, 4.2f * u)
                    lineTo(13.2f * u, 5.5f * u)
                }
                drawPath(mBadge, color = badgeText, style = Stroke(width = 0.8f * u, cap = StrokeCap.Round, join = StrokeJoin.Round))

                // Face, hair, nose, eye, mustache
                drawRoundRect(color = Color(0xFFFDBA74), topLeft = Offset(7f * u, 8.1f * u), size = Size(9.8f * u, 5.4f * u), cornerRadius = CornerRadius(2f * u, 2f * u))
                drawRoundRect(color = Color(0xFF0F172A), topLeft = Offset(7f * u, 8.1f * u), size = Size(9.8f * u, 5.4f * u), cornerRadius = CornerRadius(2f * u, 2f * u), style = Stroke(width = 0.65f * u))
                drawRoundRect(color = Color(0xFF78350F), topLeft = Offset(6.5f * u, 8.2f * u), size = Size(2.4f * u, 3.2f * u), cornerRadius = CornerRadius(0.8f * u, 0.8f * u))
                drawRoundRect(color = Color(0xFFFB923C), topLeft = Offset(15.7f * u, 9.7f * u), size = Size(2.6f * u, 2.2f * u), cornerRadius = CornerRadius(1.1f * u, 1.1f * u))
                drawRoundRect(color = Color(0xFF0F172A), topLeft = Offset(15.7f * u, 9.7f * u), size = Size(2.6f * u, 2.2f * u), cornerRadius = CornerRadius(1.1f * u, 1.1f * u), style = Stroke(width = 0.55f * u))
                drawRoundRect(color = Color(0xFF0F172A), topLeft = Offset(13.4f * u, 8.9f * u), size = Size(1.35f * u, 2f * u), cornerRadius = CornerRadius(0.65f * u, 0.65f * u))
                drawRoundRect(color = Color(0xFF451A03), topLeft = Offset(12.2f * u, 11.6f * u), size = Size(4.4f * u, 1.35f * u), cornerRadius = CornerRadius(0.65f * u, 0.65f * u))

                // Back arm
                if (!showJumpPose) {
                    rotate(degrees = -swing, pivot = Offset(7.5f * u, 14f * u)) {
                        drawRoundRect(color = shirt, topLeft = Offset(6.2f * u, 13.8f * u), size = Size(2.6f * u, 3.8f * u), cornerRadius = CornerRadius(1.2f * u, 1.2f * u))
                        drawRoundRect(color = Color(0xFF0F172A), topLeft = Offset(6.2f * u, 13.8f * u), size = Size(2.6f * u, 3.8f * u), cornerRadius = CornerRadius(1.2f * u, 1.2f * u), style = Stroke(width = 0.55f * u))
                        drawCircle(color = Color.White, radius = 1.45f * u, center = Offset(7.4f * u, 17.8f * u))
                        drawCircle(color = Color(0xFF475569), radius = 1.45f * u, center = Offset(7.4f * u, 17.8f * u), style = Stroke(width = 0.55f * u))
                    }
                }

                // Back leg
                if (isRunning || isJumpingPause) {
                    rotate(degrees = if (isJumpingPause) -16f else swing, pivot = Offset(12f * u, 18.2f * u)) {
                        drawRoundRect(color = overallsDark, topLeft = Offset(10.6f * u, 18.2f * u), size = Size(2.8f * u, 3.3f * u), cornerRadius = CornerRadius(0.9f * u, 0.9f * u))
                        drawRoundRect(color = shoe, topLeft = Offset(10.2f * u, 21f * u), size = Size(4f * u, 2.1f * u), cornerRadius = CornerRadius(1f * u, 1f * u))
                        drawRoundRect(color = Color(0xFF0F172A), topLeft = Offset(10.2f * u, 21f * u), size = Size(4f * u, 2.1f * u), cornerRadius = CornerRadius(1f * u, 1f * u), style = Stroke(width = 0.55f * u))
                    }
                }

                // Shirt + Red overalls + yellow buttons
                drawRoundRect(color = shirt, topLeft = Offset(7.4f * u, 13.4f * u), size = Size(9f * u, 4.6f * u), cornerRadius = CornerRadius(1.5f * u, 1.5f * u))
                drawRoundRect(color = Color(0xFF0F172A), topLeft = Offset(7.4f * u, 13.4f * u), size = Size(9f * u, 4.6f * u), cornerRadius = CornerRadius(1.5f * u, 1.5f * u), style = Stroke(width = 0.6f * u))
                drawRoundRect(color = overalls, topLeft = Offset(8f * u, 14.5f * u), size = Size(7.8f * u, 4.9f * u), cornerRadius = CornerRadius(1.3f * u, 1.3f * u))
                drawRoundRect(color = Color(0xFF0F172A), topLeft = Offset(8f * u, 14.5f * u), size = Size(7.8f * u, 4.9f * u), cornerRadius = CornerRadius(1.3f * u, 1.3f * u), style = Stroke(width = 0.6f * u))
                drawRect(color = overalls, topLeft = Offset(9f * u, 13.4f * u), size = Size(1.5f * u, 2.4f * u))
                drawRect(color = overalls, topLeft = Offset(13.3f * u, 13.4f * u), size = Size(1.5f * u, 2.4f * u))
                drawCircle(color = button, radius = 0.85f * u, center = Offset(9.8f * u, 16.1f * u))
                drawCircle(color = button, radius = 0.85f * u, center = Offset(14f * u, 16.1f * u))

                // Front leg(s)
                if (isJumpingPause) {
                    rotate(degrees = 14f, pivot = Offset(12.5f * u, 18.5f * u)) {
                        drawRoundRect(color = overalls, topLeft = Offset(11.2f * u, 18.5f * u), size = Size(3f * u, 3.3f * u), cornerRadius = CornerRadius(0.9f * u, 0.9f * u))
                        drawRoundRect(color = shoe, topLeft = Offset(11f * u, 21.2f * u), size = Size(4.4f * u, 2.2f * u), cornerRadius = CornerRadius(1f * u, 1f * u))
                        drawRoundRect(color = Color(0xFF0F172A), topLeft = Offset(11f * u, 21.2f * u), size = Size(4.4f * u, 2.2f * u), cornerRadius = CornerRadius(1f * u, 1f * u), style = Stroke(width = 0.55f * u))
                    }
                } else if (isSmashed) {
                    drawRoundRect(color = overallsDark, topLeft = Offset(7.8f * u, 19f * u), size = Size(3.1f * u, 2.6f * u), cornerRadius = CornerRadius(0.9f * u, 0.9f * u))
                    drawRoundRect(color = overalls, topLeft = Offset(13f * u, 18.6f * u), size = Size(3.1f * u, 2.5f * u), cornerRadius = CornerRadius(0.9f * u, 0.9f * u))
                    drawRoundRect(color = shoe, topLeft = Offset(6.8f * u, 21.1f * u), size = Size(4.2f * u, 2.1f * u), cornerRadius = CornerRadius(1f * u, 1f * u))
                    drawRoundRect(color = shoe, topLeft = Offset(13f * u, 20.7f * u), size = Size(4.4f * u, 2.1f * u), cornerRadius = CornerRadius(1f * u, 1f * u))
                } else if (isRunning) {
                    rotate(degrees = -swing, pivot = Offset(12.5f * u, 18.5f * u)) {
                        drawRoundRect(color = overalls, topLeft = Offset(11.2f * u, 18.5f * u), size = Size(3f * u, 3.3f * u), cornerRadius = CornerRadius(0.9f * u, 0.9f * u))
                        drawRoundRect(color = shoe, topLeft = Offset(11f * u, 21.2f * u), size = Size(4.4f * u, 2.2f * u), cornerRadius = CornerRadius(1f * u, 1f * u))
                        drawRoundRect(color = Color(0xFF0F172A), topLeft = Offset(11f * u, 21.2f * u), size = Size(4.4f * u, 2.2f * u), cornerRadius = CornerRadius(1f * u, 1f * u), style = Stroke(width = 0.55f * u))
                    }
                } else {
                    drawRoundRect(color = overallsDark, topLeft = Offset(8.4f * u, 19f * u), size = Size(2.8f * u, 2.9f * u), cornerRadius = CornerRadius(0.8f * u, 0.8f * u))
                    drawRoundRect(color = overalls, topLeft = Offset(12.6f * u, 19f * u), size = Size(2.8f * u, 2.9f * u), cornerRadius = CornerRadius(0.8f * u, 0.8f * u))
                    drawRoundRect(color = shoe, topLeft = Offset(7.8f * u, 21.4f * u), size = Size(3.9f * u, 2f * u), cornerRadius = CornerRadius(1f * u, 1f * u))
                    drawRoundRect(color = shoe, topLeft = Offset(12.5f * u, 21.4f * u), size = Size(3.9f * u, 2f * u), cornerRadius = CornerRadius(1f * u, 1f * u))
                }

                // Front arm
                if (!showJumpPose) {
                    rotate(degrees = swing, pivot = Offset(15.5f * u, 14f * u)) {
                        drawRoundRect(color = shirt, topLeft = Offset(14.2f * u, 14f * u), size = Size(2.7f * u, 3.8f * u), cornerRadius = CornerRadius(1.2f * u, 1.2f * u))
                        drawRoundRect(color = Color(0xFF0F172A), topLeft = Offset(14.2f * u, 14f * u), size = Size(2.7f * u, 3.8f * u), cornerRadius = CornerRadius(1.2f * u, 1.2f * u), style = Stroke(width = 0.55f * u))
                        drawCircle(color = Color.White, radius = 1.55f * u, center = Offset(15.8f * u, 17.8f * u))
                        drawCircle(color = Color(0xFF475569), radius = 1.55f * u, center = Offset(15.8f * u, 17.8f * u), style = Stroke(width = 0.55f * u))
                    }
                } else {
                    drawRoundRect(color = shirt, topLeft = Offset(5.4f * u, 14.2f * u), size = Size(2.5f * u, 3.5f * u), cornerRadius = CornerRadius(1.1f * u, 1.1f * u))
                    drawRoundRect(color = Color(0xFF0F172A), topLeft = Offset(5.4f * u, 14.2f * u), size = Size(2.5f * u, 3.5f * u), cornerRadius = CornerRadius(1.1f * u, 1.1f * u), style = Stroke(width = 0.55f * u))
                    drawCircle(color = Color.White, radius = 1.45f * u, center = Offset(6.2f * u, 17.8f * u))
                    drawCircle(color = Color(0xFF475569), radius = 1.45f * u, center = Offset(6.2f * u, 17.8f * u), style = Stroke(width = 0.55f * u))
                }
            }
        }
    }
}
