package com.tnhac.player.ui.components

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.EaseInOutSine
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.keyframes
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Text
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CloseFullscreen
import androidx.compose.material.icons.rounded.OpenInFull
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.SkipNext
import androidx.compose.material.icons.rounded.SkipPrevious
import androidx.compose.material3.Icon
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.tnhac.player.R
import com.tnhac.player.model.PlayButtonStyle
import com.tnhac.player.ui.theme.LocalTnhacPalette

@Composable
fun TnhacPlayButton(
    style: PlayButtonStyle,
    isPlaying: Boolean,
    enabled: Boolean,
    sizeDp: Dp = 54.dp,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val palette = LocalTnhacPalette.current
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val scale by animateFloatAsState(
        targetValue = if (pressed) 0.90f else 1f,
        animationSpec = spring(dampingRatio = 0.45f, stiffness = 420f),
        label = "playScale",
    )
    val pressOffsetY by animateFloatAsState(
        targetValue = if (pressed) 1.5f else 0f,
        animationSpec = spring(dampingRatio = 0.45f, stiffness = 420f),
        label = "playPressOffsetY",
    )

    if (style == PlayButtonStyle.CAT_PAW) {
        val transition = rememberInfiniteTransition(label = "pawWave")
        // Exact port of web preview `tnhac-paw-toe-wave-left` (2800ms burst + rest)
        val leftRot by transition.animateFloat(
            initialValue = 0f,
            targetValue = 0f,
            animationSpec = infiniteRepeatable(
                animation = keyframes {
                    durationMillis = 2800
                    0f at 0 using EaseInOutSine
                    -12f at 280 using EaseInOutSine
                    10f at 616 using EaseInOutSine
                    -9f at 952 using EaseInOutSine
                    0f at 1288 using EaseInOutSine
                    0f at 2800
                },
                repeatMode = RepeatMode.Restart,
            ),
            label = "toeLeftRot",
        )
        val leftLift by transition.animateFloat(
            initialValue = 0f,
            targetValue = 0f,
            animationSpec = infiniteRepeatable(
                animation = keyframes {
                    durationMillis = 2800
                    0f at 0 using EaseInOutSine
                    -2.1f at 280 using EaseInOutSine
                    -0.8f at 616 using EaseInOutSine
                    -1.9f at 952 using EaseInOutSine
                    0f at 1288 using EaseInOutSine
                    0f at 2800
                },
                repeatMode = RepeatMode.Restart,
            ),
            label = "toeLeftLift",
        )
        val leftScale by transition.animateFloat(
            initialValue = 1f,
            targetValue = 1f,
            animationSpec = infiniteRepeatable(
                animation = keyframes {
                    durationMillis = 2800
                    1.0f at 0 using EaseInOutSine
                    1.06f at 280 using EaseInOutSine
                    1.03f at 616 using EaseInOutSine
                    1.05f at 952 using EaseInOutSine
                    1.0f at 1288 using EaseInOutSine
                    1.0f at 2800
                },
                repeatMode = RepeatMode.Restart,
            ),
            label = "toeLeftScale",
        )
        // Exact port of web preview `tnhac-paw-toe-wave-right` (2800ms burst + rest, slightly offset)
        val rightRot by transition.animateFloat(
            initialValue = 0f,
            targetValue = 0f,
            animationSpec = infiniteRepeatable(
                animation = keyframes {
                    durationMillis = 2800
                    0f at 0 using EaseInOutSine
                    12f at 336 using EaseInOutSine
                    -10f at 672 using EaseInOutSine
                    9f at 1008 using EaseInOutSine
                    0f at 1344 using EaseInOutSine
                    0f at 2800
                },
                repeatMode = RepeatMode.Restart,
            ),
            label = "toeRightRot",
        )
        val rightLift by transition.animateFloat(
            initialValue = 0f,
            targetValue = 0f,
            animationSpec = infiniteRepeatable(
                animation = keyframes {
                    durationMillis = 2800
                    0f at 0 using EaseInOutSine
                    -2.1f at 336 using EaseInOutSine
                    -0.8f at 672 using EaseInOutSine
                    -1.9f at 1008 using EaseInOutSine
                    0f at 1344 using EaseInOutSine
                    0f at 2800
                },
                repeatMode = RepeatMode.Restart,
            ),
            label = "toeRightLift",
        )
        val rightScale by transition.animateFloat(
            initialValue = 1f,
            targetValue = 1f,
            animationSpec = infiniteRepeatable(
                animation = keyframes {
                    durationMillis = 2800
                    1.0f at 0 using EaseInOutSine
                    1.06f at 336 using EaseInOutSine
                    1.03f at 672 using EaseInOutSine
                    1.05f at 1008 using EaseInOutSine
                    1.0f at 1344 using EaseInOutSine
                    1.0f at 2800
                },
                repeatMode = RepeatMode.Restart,
            ),
            label = "toeRightScale",
        )

        Box(
            contentAlignment = Alignment.Center,
            modifier = modifier
                .size(sizeDp)
                .graphicsLayer {
                    scaleX = scale
                    scaleY = scale
                    translationY = pressOffsetY * density
                }
                .shadow(
                    elevation = if (pressed) 10.dp else 5.dp,
                    shape = CircleShape,
                    ambientColor = palette.accent.copy(alpha = if (pressed) 0.58f else 0.36f),
                    spotColor = palette.accent.copy(alpha = if (pressed) 0.58f else 0.36f),
                )
                .clip(CircleShape)
                .background(palette.accentSoftBg)
                .border(1.4.dp, palette.accentBorder.copy(alpha = 0.94f), CircleShape)
                .clickable(
                    enabled = enabled,
                    interactionSource = interactionSource,
                    indication = null,
                    onClick = onClick,
                ),
        ) {
            Canvas(modifier = Modifier.fillMaxSize()) {
                val u = size.minDimension / 48f

                // Soft cushion circle background matching widget glass tone
                drawCircle(
                    brush = Brush.radialGradient(
                        colors = listOf(
                            Color.White,
                            palette.accentSoftBg,
                            palette.accentBorder.copy(alpha = 0.28f),
                        ),
                        center = Offset(17f * u, 13f * u),
                        radius = 35f * u,
                    ),
                    radius = 22.5f * u,
                    center = Offset(24f * u, 24f * u),
                )

                // Top plush highlight arc
                drawArc(
                    color = Color.White.copy(alpha = 0.90f),
                    startAngle = -132f,
                    sweepAngle = 84f,
                    useCenter = false,
                    topLeft = Offset(5.4f * u, 5.4f * u),
                    size = Size(37.2f * u, 37.2f * u),
                    style = Stroke(width = 1.6f * u, cap = StrokeCap.Round),
                )

                fun drawToeBean(
                    cx: Float,
                    cy: Float,
                    rx: Float,
                    ry: Float,
                    angleDeg: Float,
                    waveRot: Float = 0f,
                    waveLift: Float = 0f,
                    waveScale: Float = 1f,
                ) {
                    val pivotBase = Offset(cx * u, (cy + ry * 0.7f) * u)
                    translate(left = 0f, top = waveLift * u) {
                        rotate(degrees = waveRot, pivot = pivotBase) {
                            scale(scale = waveScale, pivot = pivotBase) {
                                rotate(degrees = angleDeg, pivot = Offset(cx * u, cy * u)) {
                                    drawOval(
                                        brush = Brush.verticalGradient(
                                            colors = listOf(palette.accentBorder, palette.seekbarFillStart),
                                            startY = (cy - ry) * u,
                                            endY = (cy + ry) * u,
                                        ),
                                        topLeft = Offset((cx - rx) * u, (cy - ry) * u),
                                        size = Size(rx * 2f * u, ry * 2f * u),
                                    )
                                    drawOval(
                                        color = palette.accent.copy(alpha = 0.44f),
                                        topLeft = Offset((cx - rx) * u, (cy - ry) * u),
                                        size = Size(rx * 2f * u, ry * 2f * u),
                                        style = Stroke(width = 0.75f * u),
                                    )
                                    drawOval(
                                        color = Color.White.copy(alpha = 0.82f),
                                        topLeft = Offset((cx - 0.7f - 1f) * u, (cy - 1.4f - 1.2f) * u),
                                        size = Size(2f * u, 2.5f * u),
                                    )
                                }
                            }
                        }
                    }
                }

                // 4 Toe beans (inner two wave playfully while playing, matching web preview)
                drawToeBean(11.1f, 19.1f, 3.1f, 4.0f, -24f)
                drawToeBean(
                    19.1f, 13.2f, 3.2f, 4.2f, -8f,
                    waveRot = if (isPlaying) leftRot else 0f,
                    waveLift = if (isPlaying) leftLift else 0f,
                    waveScale = if (isPlaying) leftScale else 1f,
                )
                drawToeBean(
                    28.9f, 13.2f, 3.2f, 4.2f, 8f,
                    waveRot = if (isPlaying) rightRot else 0f,
                    waveLift = if (isPlaying) rightLift else 0f,
                    waveScale = if (isPlaying) rightScale else 1f,
                )
                drawToeBean(36.9f, 19.1f, 3.1f, 4.0f, 24f)

                // Large sculpted main paw pad tinted identically to widget Play button gradient
                val padPath = Path().apply {
                    moveTo(24f * u, 20.6f * u)
                    cubicTo(27.2f * u, 20.6f * u, 29.4f * u, 22.6f * u, 31.4f * u, 24.7f * u)
                    cubicTo(33.8f * u, 27.1f * u, 35.9f * u, 29.7f * u, 35.1f * u, 33.4f * u)
                    cubicTo(34.4f * u, 36.8f * u, 31.1f * u, 38.8f * u, 28.0f * u, 38.2f * u)
                    cubicTo(26.4f * u, 37.9f * u, 25.2f * u, 37.3f * u, 24.0f * u, 37.3f * u)
                    cubicTo(22.8f * u, 37.3f * u, 21.6f * u, 37.9f * u, 20.0f * u, 38.2f * u)
                    cubicTo(16.9f * u, 38.8f * u, 13.6f * u, 36.8f * u, 12.9f * u, 33.4f * u)
                    cubicTo(12.1f * u, 29.7f * u, 14.2f * u, 27.1f * u, 16.6f * u, 24.7f * u)
                    cubicTo(18.6f * u, 22.6f * u, 20.8f * u, 20.6f * u, 24.0f * u, 20.6f * u)
                    close()
                }
                drawPath(
                    path = padPath,
                    brush = Brush.linearGradient(
                        colors = listOf(palette.seekbarFillStart, palette.accent, palette.accentStrong),
                        start = Offset(14f * u, 20f * u),
                        end = Offset(34f * u, 39f * u),
                    ),
                )
                drawPath(
                    path = padPath,
                    color = palette.accentStrong.copy(alpha = 0.42f),
                    style = Stroke(width = 0.85f * u),
                )

                // Play or Pause bars inside main pad
                if (isPlaying) {
                    drawRoundRect(
                        color = Color.White,
                        topLeft = Offset(20.1f * u, 25.6f * u),
                        size = Size(2.7f * u, 9.2f * u),
                        cornerRadius = CornerRadius(1.35f * u, 1.35f * u),
                    )
                    drawRoundRect(
                        color = Color.White,
                        topLeft = Offset(25.2f * u, 25.6f * u),
                        size = Size(2.7f * u, 9.2f * u),
                        cornerRadius = CornerRadius(1.35f * u, 1.35f * u),
                    )
                } else {
                    val triPath = Path().apply {
                        moveTo(21.4f * u, 25.5f * u)
                        lineTo(28.7f * u, 30.2f * u)
                        lineTo(21.4f * u, 34.9f * u)
                        close()
                    }
                    drawPath(path = triPath, color = Color.White)
                    drawPath(
                        path = triPath,
                        color = Color.White,
                        style = Stroke(width = 1.6f * u, join = StrokeJoin.Round),
                    )
                }
            }
        }
    } else {
        // Exact glossy 3D circle mirror of WidgetGlassRenderer.renderPlayButton
        Box(
            contentAlignment = Alignment.Center,
            modifier = modifier
                .size(sizeDp)
                .scale(scale)
                .shadow(
                    elevation = 5.dp,
                    shape = CircleShape,
                    ambientColor = palette.accent.copy(alpha = 0.36f),
                    spotColor = palette.accent.copy(alpha = 0.36f),
                )
                .clip(CircleShape)
                .background(
                    Brush.linearGradient(
                        colors = if (enabled) {
                            listOf(palette.seekbarFillStart, palette.accentStrong)
                        } else {
                            listOf(palette.seekbarFillStart.copy(alpha = 0.5f), palette.accentStrong.copy(alpha = 0.5f))
                        },
                        start = Offset(0f, 0f),
                        end = Offset(140f, 160f),
                    )
                )
                .border(1.6.dp, Color.White.copy(alpha = 0.94f), CircleShape)
                .clickable(
                    enabled = enabled,
                    interactionSource = interactionSource,
                    indication = null,
                    onClick = onClick,
                ),
        ) {
            Canvas(modifier = Modifier.fillMaxSize()) {
                val cx = size.width / 2f
                val cy = size.height / 2f
                val r = size.minDimension / 2f
                drawCircle(
                    brush = Brush.verticalGradient(
                        colors = listOf(Color.White.copy(alpha = 0.45f), Color.White.copy(alpha = 0f)),
                        startY = cy - r,
                        endY = cy,
                    ),
                    radius = r * 0.78f,
                    center = Offset(cx, cy - r * 0.14f),
                )
            }
            Icon(
                imageVector = if (isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                contentDescription = if (isPlaying) "Tạm dừng" else "Phát nhạc",
                tint = Color.White,
                modifier = Modifier.size(sizeDp * 0.50f),
            )
        }
    }
}

@Composable
fun TnhacStepButton(
    style: PlayButtonStyle,
    isNext: Boolean,
    sizeDp: Dp = 40.dp,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val palette = LocalTnhacPalette.current
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val scale by animateFloatAsState(
        targetValue = if (pressed) 0.90f else 1f,
        animationSpec = tween(100),
        label = "stepScale",
    )

    if (style == PlayButtonStyle.CAT_PAW) {
        Box(
            contentAlignment = Alignment.Center,
            modifier = modifier
                .size(sizeDp)
                .scale(scale)
                .shadow(
                    elevation = 3.dp,
                    shape = CircleShape,
                    ambientColor = Color(0xFF0F172A).copy(alpha = 0.14f),
                    spotColor = Color(0xFF0F172A).copy(alpha = 0.14f),
                )
                .clip(CircleShape)
                .background(
                    Brush.verticalGradient(
                        colors = listOf(Color.White.copy(alpha = 0.94f), palette.accentSoftBg.copy(alpha = 0.86f))
                    )
                )
                .border(1.3.dp, palette.accentBorder.copy(alpha = 0.95f), CircleShape)
                .clickable(
                    interactionSource = interactionSource,
                    indication = null,
                    onClick = onClick,
                ),
        ) {
            Canvas(modifier = Modifier.fillMaxSize()) {
                val u = size.minDimension / 36f
                // Tiny theme-matched toe-bean dots
                drawCircle(color = palette.accentBorder.copy(alpha = 0.88f), radius = 1.4f * u, center = Offset(14.5f * u, 7.5f * u))
                drawCircle(color = palette.accentBorder.copy(alpha = 0.88f), radius = 1.4f * u, center = Offset(21.5f * u, 7.5f * u))

                val padBrush = Brush.linearGradient(
                    colors = listOf(palette.seekbarFillStart, palette.accent),
                    start = Offset(10f * u, 12f * u),
                    end = Offset(26f * u, 24f * u),
                )
                if (!isNext) {
                    drawRoundRect(
                        brush = padBrush,
                        topLeft = Offset(10.2f * u, 12.6f * u),
                        size = Size(2.7f * u, 10.8f * u),
                        cornerRadius = CornerRadius(1.35f * u, 1.35f * u),
                    )
                    val tri = Path().apply {
                        moveTo(24.2f * u, 13.0f * u)
                        lineTo(14.5f * u, 18.0f * u)
                        lineTo(24.2f * u, 23.0f * u)
                        close()
                    }
                    drawPath(tri, brush = padBrush)
                    drawPath(tri, brush = padBrush, style = Stroke(width = 1.8f * u, join = StrokeJoin.Round))
                } else {
                    val tri = Path().apply {
                        moveTo(11.8f * u, 13.0f * u)
                        lineTo(21.5f * u, 18.0f * u)
                        lineTo(11.8f * u, 23.0f * u)
                        close()
                    }
                    drawPath(tri, brush = padBrush)
                    drawPath(tri, brush = padBrush, style = Stroke(width = 1.8f * u, join = StrokeJoin.Round))
                    drawRoundRect(
                        brush = padBrush,
                        topLeft = Offset(23.1f * u, 12.6f * u),
                        size = Size(2.7f * u, 10.8f * u),
                        cornerRadius = CornerRadius(1.35f * u, 1.35f * u),
                    )
                }
            }
        }
    } else {
        // Exact frosted-glass circle mirror of WidgetGlassRenderer.renderStepButton
        Box(
            contentAlignment = Alignment.Center,
            modifier = modifier
                .size(sizeDp)
                .scale(scale)
                .shadow(
                    elevation = 3.dp,
                    shape = CircleShape,
                    ambientColor = Color(0xFF0F172A).copy(alpha = 0.14f),
                    spotColor = Color(0xFF0F172A).copy(alpha = 0.14f),
                )
                .clip(CircleShape)
                .background(
                    Brush.verticalGradient(
                        colors = listOf(Color.White.copy(alpha = 0.92f), palette.accentSoftBg.copy(alpha = 0.80f))
                    )
                )
                .border(1.3.dp, Color.White.copy(alpha = 0.92f), CircleShape)
                .clickable(
                    interactionSource = interactionSource,
                    indication = null,
                    onClick = onClick,
                ),
        ) {
            Icon(
                imageVector = if (isNext) Icons.Rounded.SkipNext else Icons.Rounded.SkipPrevious,
                contentDescription = if (isNext) "Bài tiếp theo" else "Bài trước",
                tint = palette.accent,
                modifier = Modifier.size(sizeDp * 0.54f),
            )
        }
    }
}

@Composable
fun MiniPlayerWaveform(
    active: Boolean,
    accentColor: Color,
    modifier: Modifier = Modifier,
    surgeSeq: Int = 0,
) {
    val transition = rememberInfiniteTransition(label = "miniWave")
    val b0 by transition.animateFloat(
        initialValue = 0.28f,
        targetValue = 1.0f,
        animationSpec = infiniteRepeatable(tween(460, easing = EaseInOutSine), RepeatMode.Reverse),
        label = "b0",
    )
    val b1 by transition.animateFloat(
        initialValue = 0.88f,
        targetValue = 0.30f,
        animationSpec = infiniteRepeatable(tween(380, easing = EaseInOutSine), RepeatMode.Reverse),
        label = "b1",
    )
    val b2 by transition.animateFloat(
        initialValue = 0.35f,
        targetValue = 0.95f,
        animationSpec = infiniteRepeatable(tween(520, easing = EaseInOutSine), RepeatMode.Reverse),
        label = "b2",
    )
    val b3 by transition.animateFloat(
        initialValue = 0.72f,
        targetValue = 0.25f,
        animationSpec = infiniteRepeatable(tween(420, easing = EaseInOutSine), RepeatMode.Reverse),
        label = "b3",
    )

    val surgeAnim = remember { Animatable(1f) }
    LaunchedEffect(surgeSeq) {
        if (surgeSeq > 0) {
            surgeAnim.snapTo(0f)
            surgeAnim.animateTo(1f, tween(durationMillis = 420, easing = LinearEasing))
        }
    }
    val surgeT = surgeAnim.value
    val isSurging = surgeSeq > 0 && surgeT < 1f

    val scales = if (active) listOf(b0, b1, b2, b3) else listOf(0.35f, 0.55f, 0.42f, 0.30f)

    Row(
        horizontalArrangement = Arrangement.spacedBy(2.dp),
        verticalAlignment = Alignment.Bottom,
        modifier = modifier.height(14.dp),
    ) {
        scales.forEachIndexed { idx, f ->
            val surgeScaleY = if (!isSurging) {
                1f
            } else {
                val delay = idx * 0.08f
                val u = ((surgeT - delay) / (1f - delay * 0.5f)).coerceIn(0f, 1f)
                val peak = if (idx % 2 == 0) 1.38f else 1.24f
                val dip = if (idx % 2 == 0) 0.65f else 1.18f
                when {
                    u < 0.25f -> 0.45f + (peak - 0.45f) * (u / 0.25f)
                    u < 0.58f -> peak + (dip - peak) * ((u - 0.25f) / 0.33f)
                    else -> dip + (1f - dip) * ((u - 0.58f) / 0.42f)
                }
            }
            Box(
                modifier = Modifier
                    .width(2.5.dp)
                    .fillMaxHeight(f)
                    .graphicsLayer {
                        scaleY = surgeScaleY
                        transformOrigin = androidx.compose.ui.graphics.TransformOrigin(0.5f, 1f)
                    }
                    .clip(RoundedCornerShape(50))
                    .background(if (active || isSurging) accentColor else Color(0xFF94A3B8).copy(alpha = 0.75f))
            )
        }
    }
}

@Composable
fun OscillatingKnittedBadge(
    isPlaying: Boolean,
    sizeDp: Dp = 17.dp,
    modifier: Modifier = Modifier,
    spinPopSeq: Int = 0,
) {
    val transition = rememberInfiniteTransition(label = "knittedSpin")
    val angle by transition.animateFloat(
        initialValue = -14f,
        targetValue = 14f,
        animationSpec = infiniteRepeatable(tween(1100, easing = EaseInOutSine), RepeatMode.Reverse),
        label = "osc",
    )
    val spinPopAnim = remember { Animatable(1f) }
    LaunchedEffect(spinPopSeq) {
        if (spinPopSeq > 0) {
            spinPopAnim.snapTo(0f)
            spinPopAnim.animateTo(1f, tween(durationMillis = 480, easing = LinearEasing))
        }
    }
    val spT = spinPopAnim.value
    val isPopping = spinPopSeq > 0 && spT < 1f
    val spinAngle = if (isPopping) 360f * spT else 0f
    val popScale = if (!isPopping) {
        1f
    } else when {
        spT < 0.38f -> 1f + 0.36f * (spT / 0.38f)
        spT < 0.72f -> 1.36f - 0.24f * ((spT - 0.38f) / 0.34f)
        else -> 1.12f - 0.12f * ((spT - 0.72f) / 0.28f)
    }

    Box(
        modifier = modifier
            .size(sizeDp)
            .graphicsLayer {
                rotationZ = (if (isPlaying) angle else 0f) + spinAngle
                scaleX = popScale
                scaleY = popScale
            }
            .clip(CircleShape)
            .border(1.dp, Color.White.copy(alpha = 0.85f), CircleShape)
            .background(Color(0xFFF5EFE2)),
    ) {
        Image(
            painter = painterResource(id = R.drawable.widget_knitted_default_icon),
            contentDescription = null,
            contentScale = ContentScale.Crop,
            modifier = Modifier.fillMaxSize(),
        )
    }
}

@Composable
fun TTPodDiceIcon(
    tint: Color,
    shakeSeq: Int,
    modifier: Modifier = Modifier,
) {
    val spin by animateFloatAsState(
        targetValue = shakeSeq * 360f,
        animationSpec = tween(durationMillis = 480, easing = LinearEasing),
        label = "diceSpin",
    )
    Canvas(
        modifier = modifier
            .size(18.dp)
            .graphicsLayer { rotationZ = spin }
    ) {
        val u = size.minDimension / 24f
        // Tilted die body
        rotate(degrees = -12f, pivot = Offset(9.8f * u, 13.5f * u)) {
            drawRoundRect(
                color = tint,
                topLeft = Offset(3.8f * u, 7.5f * u),
                size = Size(12f * u, 12f * u),
                cornerRadius = CornerRadius(2.6f * u, 2.6f * u),
                style = Stroke(width = 1.9f * u),
            )
            drawCircle(color = tint, radius = 1.05f * u, center = Offset(7.2f * u, 10.9f * u))
            drawCircle(color = tint, radius = 1.05f * u, center = Offset(9.8f * u, 13.5f * u))
            drawCircle(color = tint, radius = 1.05f * u, center = Offset(12.4f * u, 16.1f * u))
        }
        // Motion arc + arrow tip
        val arcPath = Path().apply {
            moveTo(13.2f * u, 4.3f * u)
            quadraticTo(19.5f * u, 5.2f * u, 20.5f * u, 11.9f * u)
        }
        drawPath(
            path = arcPath,
            color = tint,
            style = Stroke(width = 1.9f * u, cap = StrokeCap.Round),
        )
        val arrowPath = Path().apply {
            moveTo(18.1f * u, 10.1f * u)
            lineTo(20.5f * u, 12.4f * u)
            lineTo(22.6f * u, 9.9f * u)
        }
        drawPath(
            path = arrowPath,
            color = tint,
            style = Stroke(width = 1.9f * u, cap = StrokeCap.Round, join = StrokeJoin.Round),
        )
    }
}

@Composable
fun HapticSignalBars(
    strength: com.tnhac.player.model.HapticStrength,
    tint: Color,
    modifier: Modifier = Modifier,
) {
    val heights = when (strength) {
        com.tnhac.player.model.HapticStrength.GENTLE -> listOf(0.45f, 0.25f, 0.25f)
        com.tnhac.player.model.HapticStrength.STANDARD -> listOf(0.55f, 0.80f, 0.35f)
        com.tnhac.player.model.HapticStrength.CRISP -> listOf(0.95f, 0.30f, 0.95f)
        com.tnhac.player.model.HapticStrength.STRONG -> listOf(0.75f, 0.92f, 1.0f)
        com.tnhac.player.model.HapticStrength.HEARTBEAT -> listOf(0.45f, 1.0f, 0.65f)
    }
    Row(
        horizontalArrangement = Arrangement.spacedBy(2.dp),
        verticalAlignment = Alignment.Bottom,
        modifier = modifier.height(14.dp),
    ) {
        heights.forEach { frac ->
            Box(
                modifier = Modifier
                    .width(2.5.dp)
                    .fillMaxHeight(frac)
                    .clip(RoundedCornerShape(50))
                    .background(tint)
            )
        }
    }
}

@Composable
fun PlayButtonStylePreview(
    style: PlayButtonStyle,
    accent: Color,
    modifier: Modifier = Modifier,
) {
    TnhacPlayButton(
        style = style,
        isPlaying = false,
        enabled = true,
        sizeDp = 34.dp,
        onClick = {},
        modifier = modifier,
    )
}

@Composable
fun KnittedPlayerWidgetPreview(
    track: com.tnhac.player.model.Track?,
    isPlaying: Boolean,
    positionMs: Long,
    durationMs: Long,
    widgetSize: String,
    widgetGlassOpacity: Float,
    glass3dEnabled: Boolean = true,
    playButtonStyle: PlayButtonStyle,
    defaultCoverUri: String,
    defaultCoverOpacity: Float,
    onCycleWidgetSize: () -> Unit,
    onTogglePlayPause: () -> Unit,
    onPrev: () -> Unit,
    onNext: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val palette = LocalTnhacPalette.current
    val glassAlpha = widgetGlassOpacity.coerceIn(0.06f, 0.75f)
    val isCompact = widgetSize == "compact"
    val targetWidthDp = when (widgetSize) {
        "compact" -> 220.dp
        "large" -> 312.dp
        else -> 264.dp
    }
    val outerRadius = if (isCompact) 20.dp else 24.dp
    val innerRadius = if (isCompact) 15.dp else 18.dp
    val coverSize = if (isCompact) 40.dp else 48.dp
    val frac = if (durationMs > 0L) (positionMs.toFloat() / durationMs.toFloat()).coerceIn(0f, 1f) else 0.35f
    val posSec = (positionMs / 1000L).coerceAtLeast(0L)
    val durSec = (durationMs / 1000L).coerceAtLeast(0L)
    val timeText = "${posSec / 60}:${(posSec % 60).toString().padStart(2, '0')} / ${durSec / 60}:${(durSec % 60).toString().padStart(2, '0')}"

    val shellBrush = Brush.linearGradient(
        colors = listOf(
            Color.White.copy(alpha = (glassAlpha * 1.12f + 0.06f).coerceIn(0.14f, 0.90f)),
            Color.White.copy(alpha = (glassAlpha).coerceIn(0.08f, 0.80f)),
            Color(0xFFE2E8F0).copy(alpha = (glassAlpha * 0.90f + 0.03f).coerceIn(0.10f, 0.82f)),
        ),
    )
    val innerBrush = Brush.linearGradient(
        colors = listOf(
            Color.White.copy(alpha = if (glass3dEnabled) 0.38f else 0.28f),
            Color.White.copy(alpha = if (glass3dEnabled) 0.12f else 0.18f),
            Color(0xFFF1F5F9).copy(alpha = if (glass3dEnabled) 0.26f else 0.22f),
        ),
    )
    val shellBorderBrush = Brush.linearGradient(
        colors = listOf(
            Color.White.copy(alpha = 0.94f),
            Color.White.copy(alpha = 0.72f),
            Color(0xFF94A3B8).copy(alpha = 0.44f),
            Color(0xFF64748B).copy(alpha = 0.48f),
        ),
    )
    val innerBorderBrush = Brush.linearGradient(
        colors = listOf(
            Color.White.copy(alpha = 0.78f),
            Color(0xFFCBD5E1).copy(alpha = 0.38f),
            Color(0xFF94A3B8).copy(alpha = 0.38f),
        ),
    )

    Box(
        modifier = modifier
            .width(targetWidthDp)
            .shadow(
                elevation = if (glass3dEnabled) 10.dp else 3.dp,
                shape = RoundedCornerShape(outerRadius),
                ambientColor = Color(0x330F172A),
                spotColor = Color(0x380F172A),
            )
            .clip(RoundedCornerShape(outerRadius))
            .background(shellBrush)
            .border(width = 1.5.dp, brush = shellBorderBrush, shape = RoundedCornerShape(outerRadius))
            .padding(if (isCompact) 4.dp else 6.dp),
    ) {
        Column(
            verticalArrangement = Arrangement.spacedBy(if (isCompact) 6.dp else 8.dp),
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(innerRadius))
                .background(innerBrush)
                .border(1.dp, innerBorderBrush, RoundedCornerShape(innerRadius))
                .padding(if (isCompact) 8.dp else 10.dp),
        ) {
            // Top header row matching KnittedPlayerWidget.tsx 1:1
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    modifier = Modifier.weight(1f),
                ) {
                    OscillatingKnittedBadge(isPlaying = isPlaying, sizeDp = if (isCompact) 20.dp else 24.dp)
                    Text(
                        text = "Nhạc",
                        fontSize = if (isCompact) 10.sp else 11.sp,
                        fontWeight = FontWeight.Bold,
                        color = palette.heading,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Box(
                    contentAlignment = Alignment.Center,
                    modifier = Modifier
                        .size(24.dp)
                        .clip(RoundedCornerShape(8.dp))
                        .clickable(onClick = onCycleWidgetSize),
                ) {
                    Icon(
                        imageVector = if (isCompact) Icons.Rounded.OpenInFull else Icons.Rounded.CloseFullscreen,
                        contentDescription = if (isCompact) "Phóng to widget" else "Thu gọn widget",
                        tint = Color(0xFF334155),
                        modifier = Modifier.size(13.dp),
                    )
                }
            }

            // Cover + Title / Artist / Time matching KnittedPlayerWidget.tsx
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Box(
                    modifier = Modifier
                        .size(coverSize)
                        .clip(RoundedCornerShape(if (isCompact) 12.dp else 16.dp))
                        .background(Color.White.copy(alpha = 0.45f))
                        .border(1.dp, Color.White.copy(alpha = 0.85f), RoundedCornerShape(if (isCompact) 12.dp else 16.dp))
                        .padding(2.dp),
                ) {
                    TrackCoverImage(
                        coverUri = track?.coverUri,
                        defaultCoverUri = defaultCoverUri.ifBlank { null },
                        defaultCoverOpacity = defaultCoverOpacity,
                        contentDescription = track?.title ?: "Widget",
                        modifier = Modifier
                            .fillMaxSize()
                            .clip(RoundedCornerShape(if (isCompact) 9.dp else 12.dp)),
                    )
                }

                Spacer(Modifier.width(if (isCompact) 8.dp else 10.dp))

                Column(
                    verticalArrangement = Arrangement.spacedBy(1.dp),
                    modifier = Modifier.weight(1f),
                ) {
                    Text(
                        text = track?.title ?: "Nhạc",
                        fontSize = if (isCompact) 12.sp else 13.5.sp,
                        fontWeight = FontWeight.Bold,
                        color = palette.heading,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        text = track?.artist?.takeIf { it.isNotBlank() } ?: "Nhạc",
                        fontSize = if (isCompact) 10.5.sp else 11.5.sp,
                        fontWeight = FontWeight.Medium,
                        color = palette.muted,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    if (!isCompact) {
                        Text(
                            text = timeText,
                            fontSize = 10.sp,
                            color = palette.muted.copy(alpha = 0.85f),
                        )
                    }
                }
            }

            // 4dp frosted progress bar matching KnittedPlayerWidget.tsx
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(4.dp)
                    .clip(RoundedCornerShape(50))
                    .background(Color.White.copy(alpha = 0.42f))
                    .border(0.75.dp, Color.White.copy(alpha = 0.65f), RoundedCornerShape(50)),
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxHeight()
                        .fillMaxWidth(frac)
                        .clip(RoundedCornerShape(50))
                        .background(Brush.horizontalGradient(listOf(palette.seekbarFillStart, palette.seekbarFillEnd)))
                )
            }

            // Centered transport controls matching KnittedPlayerWidget.tsx
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(if (isCompact) 8.dp else 12.dp, Alignment.CenterHorizontally),
                modifier = Modifier.fillMaxWidth(),
            ) {
                TnhacStepButton(
                    style = playButtonStyle,
                    isNext = false,
                    sizeDp = if (isCompact) 30.dp else 34.dp,
                    onClick = onPrev,
                )
                TnhacPlayButton(
                    style = playButtonStyle,
                    isPlaying = isPlaying,
                    enabled = true,
                    sizeDp = if (isCompact) 36.dp else 40.dp,
                    onClick = onTogglePlayPause,
                )
                TnhacStepButton(
                    style = playButtonStyle,
                    isNext = true,
                    sizeDp = if (isCompact) 30.dp else 34.dp,
                    onClick = onNext,
                )
            }
        }
    }
}

@Composable
fun LyricsWidgetPreview(
    track: com.tnhac.player.model.Track?,
    isPlaying: Boolean,
    prevLine: String,
    activeLine: String,
    nextLine: String,
    widgetGlassOpacity: Float,
    glass3dEnabled: Boolean = true,
    playButtonStyle: PlayButtonStyle,
    defaultCoverUri: String,
    defaultCoverOpacity: Float,
    onTogglePlayPause: () -> Unit,
    onPrev: () -> Unit,
    onNext: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val palette = LocalTnhacPalette.current
    val glassAlpha = widgetGlassOpacity.coerceIn(0.06f, 0.75f)
    val shellBrush = Brush.linearGradient(
        colors = listOf(
            Color.White.copy(alpha = (glassAlpha * 1.12f + 0.06f).coerceIn(0.14f, 0.90f)),
            Color.White.copy(alpha = glassAlpha.coerceIn(0.08f, 0.80f)),
            Color(0xFFE2E8F0).copy(alpha = (glassAlpha * 0.90f + 0.03f).coerceIn(0.10f, 0.82f)),
        ),
    )
    val innerBrush = Brush.linearGradient(
        colors = listOf(
            Color.White.copy(alpha = if (glass3dEnabled) 0.38f else 0.28f),
            Color.White.copy(alpha = if (glass3dEnabled) 0.12f else 0.18f),
            Color(0xFFF1F5F9).copy(alpha = if (glass3dEnabled) 0.26f else 0.22f),
        ),
    )
    val shellBorderBrush = Brush.linearGradient(
        colors = listOf(
            Color.White.copy(alpha = 0.94f),
            Color.White.copy(alpha = 0.72f),
            Color(0xFF94A3B8).copy(alpha = 0.44f),
            Color(0xFF64748B).copy(alpha = 0.48f),
        ),
    )

    Box(
        modifier = modifier
            .width(264.dp)
            .shadow(
                elevation = if (glass3dEnabled) 10.dp else 3.dp,
                shape = RoundedCornerShape(24.dp),
                ambientColor = Color(0x330F172A),
                spotColor = Color(0x380F172A),
            )
            .clip(RoundedCornerShape(24.dp))
            .background(shellBrush)
            .border(1.5.dp, shellBorderBrush, RoundedCornerShape(24.dp))
            .padding(6.dp),
    ) {
        Column(
            verticalArrangement = Arrangement.spacedBy(6.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(18.dp))
                .background(innerBrush)
                .border(1.dp, Color.White.copy(alpha = 0.78f), RoundedCornerShape(18.dp))
                .padding(horizontal = 10.dp, vertical = 10.dp),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Box(
                    modifier = Modifier
                        .size(22.dp)
                        .clip(RoundedCornerShape(7.dp))
                        .border(1.dp, Color.White.copy(alpha = 0.85f), RoundedCornerShape(7.dp)),
                ) {
                    TrackCoverImage(
                        coverUri = track?.coverUri,
                        defaultCoverUri = defaultCoverUri.ifBlank { null },
                        defaultCoverOpacity = defaultCoverOpacity,
                        contentDescription = track?.title ?: "Lời",
                        modifier = Modifier.fillMaxSize(),
                    )
                }
                Text(
                    text = track?.title ?: "Lời bài hát · Kính 3D",
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Bold,
                    color = palette.heading,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                TnhacStepButton(style = playButtonStyle, isNext = false, sizeDp = 24.dp, onClick = onPrev)
                TnhacPlayButton(style = playButtonStyle, isPlaying = isPlaying, enabled = true, sizeDp = 28.dp, onClick = onTogglePlayPause)
                TnhacStepButton(style = playButtonStyle, isNext = true, sizeDp = 24.dp, onClick = onNext)
            }

            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(2.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(vertical = 2.dp),
            ) {
                Text(
                    text = prevLine.ifBlank { "Dòng lời trước dịu nhẹ..." },
                    fontSize = 10.5.sp,
                    color = palette.muted.copy(alpha = 0.72f),
                    textAlign = TextAlign.Center,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    text = activeLine.ifBlank { "♪ Dòng lời đang hát nổi bật ♪" },
                    fontSize = 12.5.sp,
                    fontWeight = FontWeight.ExtraBold,
                    color = palette.accent,
                    textAlign = TextAlign.Center,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    text = nextLine.ifBlank { "Dòng lời tiếp theo sắp đến..." },
                    fontSize = 10.5.sp,
                    color = palette.muted.copy(alpha = 0.80f),
                    textAlign = TextAlign.Center,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}


