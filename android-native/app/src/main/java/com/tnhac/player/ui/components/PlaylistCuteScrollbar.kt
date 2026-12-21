package com.tnhac.player.ui.components

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.wrapContentSize
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.PathOperation
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.tnhac.player.model.PlaylistScrollbarStyle
import com.tnhac.player.model.SeekbarStyle
import com.tnhac.player.ui.theme.LocalTnhacPalette
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.roundToInt

private enum class ScrollEdgeBonk { NONE, TOP, BOTTOM }

private fun extractBubbleLetter(title: String): String {
    val trimmed = title.trim()
    val first = trimmed.firstOrNull { it.isLetterOrDigit() }?.uppercaseChar()
    return first?.toString() ?: "♪"
}

@Composable
fun PlaylistCuteScrollbar(
    listState: LazyListState,
    itemCount: Int,
    getItemTitle: (Int) -> String,
    scrollbarStyle: PlaylistScrollbarStyle,
    seekbarStyle: SeekbarStyle,
    modifier: Modifier = Modifier,
) {
    val palette = LocalTnhacPalette.current
    val scope = rememberCoroutineScope()
    val density = LocalDensity.current

    val isScrollable by remember(listState, itemCount) {
        derivedStateOf {
            itemCount > 6 && (listState.canScrollForward || listState.canScrollBackward)
        }
    }
    if (!isScrollable) return

    // Web preview geometry (32dp wide rail, rope start 24dp, thumb 32x44dp)
    val railWidthDp = 32.dp
    val ropeStartDp = 24.dp
    val minRopeLenDp = 6.dp
    val thumbWidthDp = 32.dp
    val thumbHeightDp = 44.dp
    val bottomPadDp = 10.dp
    val topThumbYDp = ropeStartDp + minRopeLenDp

    var isDragging by remember { mutableStateOf(false) }
    var dragPct by remember { mutableFloatStateOf(0f) }
    var showBubble by remember { mutableStateOf(false) }
    var bubbleHideSeq by remember { mutableIntStateOf(0) }
    var edgeBonk by remember { mutableStateOf(ScrollEdgeBonk.NONE) }
    var lastBonkMs by remember { mutableLongStateOf(0L) }
    var bonkSeq by remember { mutableIntStateOf(0) }

    // Real-time spring/velocity physics matching OfflinePanel.tsx
    var scrollVelocity by remember { mutableFloatStateOf(0f) } // px per 60Hz frame
    var swingDeg by remember { mutableFloatStateOf(0f) }
    var squashX by remember { mutableFloatStateOf(1f) }
    var squashY by remember { mutableFloatStateOf(1f) }
    var runnerRunPhase by remember { mutableFloatStateOf(0f) }
    var runnerSpinDeg by remember { mutableFloatStateOf(0f) }
    var runnerBobPhase by remember { mutableFloatStateOf(0f) }
    var trailAlphaBoost by remember { mutableFloatStateOf(0f) }
    var virtualScrollPx by remember { mutableFloatStateOf(0f) }

    // Continuous smooth pixel-accurate scroll ratio
    val listMetrics by remember(listState, itemCount) {
        derivedStateOf {
            val layout = listState.layoutInfo
            val visible = layout.visibleItemsInfo
            if (itemCount <= 1 || visible.isEmpty()) {
                0f to 0f
            } else {
                val avgItemH = visible.sumOf { it.size }.toFloat() / visible.size.toFloat()
                val estViewport = (layout.viewportEndOffset - layout.viewportStartOffset).toFloat().coerceAtLeast(1f)
                val estTotal = (avgItemH * itemCount).coerceAtLeast(estViewport)
                val maxScroll = (estTotal - estViewport).coerceAtLeast(1f)
                val curScroll = (listState.firstVisibleItemIndex * avgItemH + listState.firstVisibleItemScrollOffset).coerceIn(0f, maxScroll)
                (curScroll / maxScroll).coerceIn(0f, 1f) to curScroll
            }
        }
    }

    val listPct = listMetrics.first
    val listScrollPx = listMetrics.second
    val activePct = if (isDragging) dragPct else listPct
    val isBonked = edgeBonk != ScrollEdgeBonk.NONE

    val currentIdx = (activePct * (itemCount - 1).coerceAtLeast(0))
        .roundToInt()
        .coerceIn(0, (itemCount - 1).coerceAtLeast(0))
    val activeLetter = remember(currentIdx, itemCount) {
        extractBubbleLetter(getItemTitle(currentIdx))
    }

    // Auto-clear bonk & squash after web-matching durations (280ms bonk, 170ms squash reset)
    LaunchedEffect(bonkSeq) {
        if (bonkSeq > 0) {
            delay(170L)
            squashX = 1f
            squashY = 1f
            delay(110L)
            edgeBonk = ScrollEdgeBonk.NONE
        }
    }

    // Auto-hide letter bubble after scroll settles
    LaunchedEffect(bubbleHideSeq, isDragging) {
        if (isDragging) {
            showBubble = true
        } else if (bubbleHideSeq > 0) {
            delay(850L)
            if (!isDragging) showBubble = false
        }
    }

    fun triggerBonk(side: ScrollEdgeBonk) {
        val now = System.currentTimeMillis()
        if (now - lastBonkMs < 320L) return
        lastBonkMs = now
        edgeBonk = side
        squashX = 1.18f
        squashY = 0.82f
        bonkSeq += 1
    }

    // Continuous 60fps physics loop for swing, squash/stretch, tail wag, yarn spin, trail & runner limbs
    LaunchedEffect(listState, itemCount) {
        var lastNs = 0L
        var prevScrollPx = listScrollPx
        while (true) {
            withFrameNanos { frameNs ->
                if (lastNs != 0L) {
                    val dt = ((frameNs - lastNs) / 1_000_000_000f).coerceIn(0.001f, 0.05f)
                    val dtFrames = dt * 60f

                    val curScrollPx = if (isDragging) virtualScrollPx else listMetrics.second
                    val rawDeltaPx = (curScrollPx - prevScrollPx) / dtFrames.coerceAtLeast(0.5f)
                    prevScrollPx = curScrollPx

                    val absDelta = abs(rawDeltaPx)
                    if (absDelta > 0.45f) {
                        scrollVelocity = scrollVelocity * 0.35f + rawDeltaPx * 0.65f
                        val absV = abs(scrollVelocity)
                        val targetSwing = (-scrollVelocity * 0.55f).coerceIn(-14f, 14f)
                        swingDeg = swingDeg * 0.55f + targetSwing * 0.45f
                        if (edgeBonk == ScrollEdgeBonk.NONE) {
                            val speedNorm = (absV / 34f).coerceIn(0f, 1f)
                            squashX = 1f - speedNorm * 0.10f
                            squashY = 1f + speedNorm * 0.18f
                        }
                        trailAlphaBoost = (absV / 28f).coerceIn(0f, 1f)
                        if (absV > 5.5f) {
                            showBubble = true
                            bubbleHideSeq += 1
                        }
                        // Edge bonk when slamming into top/bottom quickly
                        if (absV > 9f) {
                            if (activePct <= 0.006f && scrollVelocity < 0f) triggerBonk(ScrollEdgeBonk.TOP)
                            else if (activePct >= 0.994f && scrollVelocity > 0f) triggerBonk(ScrollEdgeBonk.BOTTOM)
                        }
                    } else {
                        // Smooth spring-back damping to neutral rest
                        scrollVelocity *= 0.80f
                        if (abs(scrollVelocity) < 0.08f) scrollVelocity = 0f
                        swingDeg *= 0.82f
                        if (abs(swingDeg) < 0.1f) swingDeg = 0f
                        if (edgeBonk == ScrollEdgeBonk.NONE) {
                            squashX += (1f - squashX) * 0.22f
                            squashY += (1f - squashY) * 0.22f
                        }
                        trailAlphaBoost *= 0.82f
                        if (trailAlphaBoost < 0.01f) trailAlphaBoost = 0f
                    }

                    // Character animation phases for MARIO scrollbar mode
                    runnerBobPhase = (runnerBobPhase + dt * 5.4f) % (PI.toFloat() * 2f)
                    if (isDragging || abs(scrollVelocity) > 1.2f) {
                        runnerRunPhase = (runnerRunPhase + dt * 15f) % (PI.toFloat() * 2f)
                        runnerSpinDeg = (runnerSpinDeg + dt * 260f) % 360f
                    }
                }
                lastNs = frameNs
            }
        }
    }

    val bubbleAlpha by animateFloatAsState(
        targetValue = if (showBubble || isDragging) 1f else 0f,
        animationSpec = tween(durationMillis = 150),
        label = "bubbleAlpha",
    )
    val bubbleScale by animateFloatAsState(
        targetValue = if (showBubble || isDragging) 1f else 0.75f,
        animationSpec = tween(durationMillis = 150),
        label = "bubbleScale",
    )
    val bubbleShiftDp by animateFloatAsState(
        targetValue = if (showBubble || isDragging) 0f else 8f,
        animationSpec = tween(durationMillis = 150),
        label = "bubbleShift",
    )

    val activeCordColor = when (scrollbarStyle) {
        PlaylistScrollbarStyle.CUTE_CAT -> if (isDragging) Color(0xFFEC4899) else Color(0xFFF472B6)
        PlaylistScrollbarStyle.YARN_ROLL -> if (isDragging) Color(0xFF0284C7) else Color(0xFF38BDF8)
        PlaylistScrollbarStyle.CAT_PAW -> if (isDragging) Color(0xFFE11D48) else Color(0xFFFB7185)
        PlaylistScrollbarStyle.MUSIC_CLOUD -> if (isDragging) Color(0xFF0EA5E9) else Color(0xFF7DD3FC)
        PlaylistScrollbarStyle.MARIO -> if (isDragging) Color(0xFF0284C7) else Color(0xFF38BDF8)
    }

    val glowColor = when (scrollbarStyle) {
        PlaylistScrollbarStyle.MUSIC_CLOUD -> Color(0x947DD3FC)
        PlaylistScrollbarStyle.YARN_ROLL -> Color(0x73F472B6)
        PlaylistScrollbarStyle.MARIO -> Color.Transparent
        else -> Color(0x85F472B6)
    }

    val trackGradient = when (scrollbarStyle) {
        PlaylistScrollbarStyle.CUTE_CAT -> listOf(Color(0xCCFBCFE8), Color(0xB3FFE4E6), Color(0xCCFBCFE8))
        PlaylistScrollbarStyle.YARN_ROLL -> listOf(Color(0xBFBAE6FD), Color(0xB3FCE7F3), Color(0xBFFEF3C7))
        PlaylistScrollbarStyle.CAT_PAW -> listOf(Color(0xB3FECDD3), Color(0x99FCE7F3), Color(0xB3FECDD3))
        PlaylistScrollbarStyle.MUSIC_CLOUD -> listOf(Color(0xBFBAE6FD), Color(0x99E0E7FF), Color(0xBFBAE6FD))
        PlaylistScrollbarStyle.MARIO -> listOf(Color(0xFFCBD5E1), Color.White, Color(0xFF94A3B8))
    }

    val trackBorderColor = when (scrollbarStyle) {
        PlaylistScrollbarStyle.CUTE_CAT -> Color(0x73F9A8D4)
        PlaylistScrollbarStyle.YARN_ROLL -> Color(0x737DD3FC)
        PlaylistScrollbarStyle.CAT_PAW -> Color(0x66FDA4AF)
        PlaylistScrollbarStyle.MUSIC_CLOUD -> Color(0x737DD3FC)
        PlaylistScrollbarStyle.MARIO -> Color(0x8094A3B8)
    }

    BoxWithConstraints(
        modifier = modifier
            .fillMaxHeight()
            .width(railWidthDp),
    ) {
        val totalHeightPx = with(density) { maxHeight.toPx() }
        val ropeStartPx = with(density) { ropeStartDp.toPx() }
        val topThumbYPx = with(density) { topThumbYDp.toPx() }
        val thumbHeightPx = with(density) { thumbHeightDp.toPx() }
        val bottomPadPx = with(density) { bottomPadDp.toPx() }
        val maxThumbYPx = (totalHeightPx - thumbHeightPx - bottomPadPx).coerceAtLeast(topThumbYPx)
        val travelPx = (maxThumbYPx - topThumbYPx).coerceAtLeast(1f)
        val thumbYPx = topThumbYPx + activePct * travelPx
        val cordEndYPx = (thumbYPx + with(density) { 4.dp.toPx() }).coerceAtLeast(ropeStartPx + 4f)

        val estScrollRangePx = remember(itemCount) { (itemCount * 64f).coerceAtLeast(100f) }

        fun scrubToY(yPx: Float) {
            val rawPct = (yPx - topThumbYPx) / travelPx
            val pct = rawPct.coerceIn(0f, 1f)
            if (rawPct <= -0.02f) triggerBonk(ScrollEdgeBonk.TOP)
            else if (rawPct >= 1.02f) triggerBonk(ScrollEdgeBonk.BOTTOM)
            dragPct = pct
            virtualScrollPx = pct * estScrollRangePx
            val targetIdx = (pct * (itemCount - 1).coerceAtLeast(0))
                .roundToInt()
                .coerceIn(0, (itemCount - 1).coerceAtLeast(0))
            scope.launch { listState.scrollToItem(targetIdx) }
        }

        val dashEffect = remember(density) {
            PathEffect.dashPathEffect(floatArrayOf(with(density) { 2.5.dp.toPx() }, with(density) { 3.dp.toPx() }), 0f)
        }

        Box(
            modifier = Modifier
                .fillMaxSize()
                .pointerInput(itemCount, travelPx, topThumbYPx) {
                    detectTapGestures { offset ->
                        showBubble = true
                        bubbleHideSeq += 1
                        scrubToY(offset.y - thumbHeightPx * 0.5f)
                    }
                }
                .pointerInput(itemCount, travelPx, topThumbYPx) {
                    detectVerticalDragGestures(
                        onDragStart = { start ->
                            isDragging = true
                            showBubble = true
                            virtualScrollPx = listMetrics.second
                            scrubToY(start.y - thumbHeightPx * 0.5f)
                        },
                        onVerticalDrag = { change, _ ->
                            change.consume()
                            scrubToY(change.position.y - thumbHeightPx * 0.5f)
                        },
                        onDragEnd = {
                            isDragging = false
                            bubbleHideSeq += 1
                        },
                        onDragCancel = {
                            isDragging = false
                            bubbleHideSeq += 1
                        },
                    )
                },
        ) {
            // 1) Track, bottom cushion, top ornament, active dashed cord & motion trail
            Canvas(modifier = Modifier.fillMaxSize()) {
                val u = 1.dp.toPx()
                // Center of cord sits at x = 21.5dp (matching web left-[20px] + 1.5px)
                val trackLeft = 20f * u
                val trackW = 3f * u
                val trackTop = 24f * u
                val trackBottom = size.height - 10f * u
                val trackH = (trackBottom - trackTop).coerceAtLeast(4f * u)
                val cordX = 21.5f * u

                // Full vertical track line gradient + subtle border
                drawRoundRect(
                    brush = if (scrollbarStyle == PlaylistScrollbarStyle.MARIO) {
                        Brush.horizontalGradient(trackGradient, startX = trackLeft, endX = trackLeft + trackW)
                    } else {
                        Brush.verticalGradient(trackGradient, startY = trackTop, endY = trackBottom)
                    },
                    topLeft = Offset(trackLeft, trackTop),
                    size = Size(trackW, trackH),
                    cornerRadius = CornerRadius(trackW * 0.5f, trackW * 0.5f),
                )
                drawRoundRect(
                    color = trackBorderColor,
                    topLeft = Offset(trackLeft, trackTop),
                    size = Size(trackW, trackH),
                    cornerRadius = CornerRadius(trackW * 0.5f, trackW * 0.5f),
                    style = Stroke(width = 0.6f * u),
                )

                // Decorative bottom cushion / base block
                if (scrollbarStyle == PlaylistScrollbarStyle.MARIO) {
                    drawRoundRect(
                        color = Color(0xFFD97706),
                        topLeft = Offset(15f * u, size.height - 10f * u),
                        size = Size(13f * u, 6f * u),
                        cornerRadius = CornerRadius(2f * u, 2f * u),
                    )
                    drawRoundRect(
                        color = Color(0xFF78350F),
                        topLeft = Offset(15f * u, size.height - 10f * u),
                        size = Size(13f * u, 6f * u),
                        cornerRadius = CornerRadius(2f * u, 2f * u),
                        style = Stroke(width = 0.9f * u),
                    )
                } else {
                    val cushFill = if (scrollbarStyle == PlaylistScrollbarStyle.MUSIC_CLOUD) Color(0xFFBAE6FD) else Color(0xFFFBCFE8)
                    val cushStroke = if (scrollbarStyle == PlaylistScrollbarStyle.MUSIC_CLOUD) Color(0xB338BDF8) else Color(0xB3F472B6)
                    drawRoundRect(
                        color = cushFill,
                        topLeft = Offset(16f * u, size.height - 11f * u),
                        size = Size(11f * u, 7f * u),
                        cornerRadius = CornerRadius(3.5f * u, 3.5f * u),
                    )
                    drawRoundRect(
                        color = cushStroke,
                        topLeft = Offset(16f * u, size.height - 11f * u),
                        size = Size(11f * u, 7f * u),
                        cornerRadius = CornerRadius(3.5f * u, 3.5f * u),
                        style = Stroke(width = 0.9f * u),
                    )
                }

                // Dynamic active colored cord + dashed white sparkle line
                drawLine(
                    color = activeCordColor,
                    start = Offset(cordX, ropeStartPx),
                    end = Offset(cordX, cordEndYPx),
                    strokeWidth = 2.4f * u,
                    cap = StrokeCap.Round,
                )
                drawLine(
                    color = Color.White.copy(alpha = 0.72f),
                    start = Offset(cordX, ropeStartPx + 1f * u),
                    end = Offset(cordX, cordEndYPx),
                    strokeWidth = 1f * u,
                    cap = StrokeCap.Round,
                    pathEffect = dashEffect,
                )

                // Top Anchor Ornament (exact 32x26 SVG port)
                translate(left = size.width - 32f * u, top = 2f * u) {
                    when (scrollbarStyle) {
                        PlaylistScrollbarStyle.MARIO -> {
                            drawRoundRect(
                                color = Color(0xFFCBD5E1),
                                topLeft = Offset(20f * u, 7.5f * u),
                                size = Size(3f * u, 18.5f * u),
                                cornerRadius = CornerRadius(1f * u, 1f * u),
                            )
                            drawRoundRect(
                                color = Color(0xFF64748B),
                                topLeft = Offset(20f * u, 7.5f * u),
                                size = Size(3f * u, 18.5f * u),
                                cornerRadius = CornerRadius(1f * u, 1f * u),
                                style = Stroke(width = 0.6f * u),
                            )
                            val flagPath = Path().apply {
                                moveTo(20f * u, 8.5f * u)
                                lineTo((if (isDragging) 4.5f else 5.5f) * u, (if (isDragging) 12.6f else 13.5f) * u)
                                lineTo(20f * u, (if (isDragging) 18.5f else 18.8f) * u)
                                close()
                            }
                            drawPath(flagPath, color = if (isDragging) Color(0xFF16A34A) else Color(0xFF22C55E))
                            drawPath(flagPath, color = Color(0xFF15803D), style = Stroke(width = 1f * u, join = StrokeJoin.Round))
                            drawCircle(color = Color(0xFFFEF08A), radius = 1.8f * u, center = Offset(14.5f * u, 13.6f * u))
                            drawCircle(color = Color(0xFFFACC15), radius = 3.4f * u, center = Offset(21.5f * u, 5f * u))
                            drawCircle(color = Color(0xFFB45309), radius = 3.4f * u, center = Offset(21.5f * u, 5f * u), style = Stroke(width = 1f * u))
                            drawCircle(color = Color(0xFFFEF9C3), radius = 1f * u, center = Offset(20.4f * u, 3.9f * u))
                        }
                        PlaylistScrollbarStyle.YARN_ROLL -> {
                            drawRoundRect(
                                color = Color(0xFFFDE68A),
                                topLeft = Offset(16f * u, 4f * u),
                                size = Size(11f * u, 4.5f * u),
                                cornerRadius = CornerRadius(2.2f * u, 2.2f * u),
                            )
                            drawRoundRect(
                                color = Color(0xFFD97706),
                                topLeft = Offset(16f * u, 4f * u),
                                size = Size(11f * u, 4.5f * u),
                                cornerRadius = CornerRadius(2.2f * u, 2.2f * u),
                                style = Stroke(width = 0.9f * u),
                            )
                            drawRoundRect(
                                color = Color(0xFFBAE6FD),
                                topLeft = Offset(19.8f * u, 8.5f * u),
                                size = Size(3.4f * u, 17f * u),
                                cornerRadius = CornerRadius(1.2f * u, 1.2f * u),
                            )
                            drawRoundRect(
                                color = Color(0xFF38BDF8),
                                topLeft = Offset(19.8f * u, 8.5f * u),
                                size = Size(3.4f * u, 17f * u),
                                cornerRadius = CornerRadius(1.2f * u, 1.2f * u),
                                style = Stroke(width = 0.7f * u),
                            )
                            drawCircle(color = Color.White.copy(alpha = 0.85f), radius = 1.3f * u, center = Offset(21.5f * u, 6.2f * u))
                        }
                        PlaylistScrollbarStyle.MUSIC_CLOUD -> {
                            val star = Path().apply {
                                moveTo(21.5f * u, 2.5f * u)
                                lineTo(22.5f * u, 5f * u)
                                lineTo(25f * u, 6f * u)
                                lineTo(22.5f * u, 7f * u)
                                lineTo(21.5f * u, 9.5f * u)
                                lineTo(20.5f * u, 7f * u)
                                lineTo(18f * u, 6f * u)
                                lineTo(20.5f * u, 5f * u)
                                close()
                            }
                            drawPath(star, color = Color(0xFFFDE047))
                            drawPath(star, color = Color(0xFFEAB308), style = Stroke(width = 0.8f * u, join = StrokeJoin.Round))
                            drawCircle(color = Color(0xFFBAE6FD), radius = 1.4f * u, center = Offset(15f * u, 9f * u))
                        }
                        else -> {
                            // Little Golden Cat Bell + Pink Bow Anchor
                            val bowL = Path().apply {
                                moveTo(21.5f * u, 4.2f * u)
                                lineTo(18f * u, 2.5f * u)
                                lineTo(18f * u, 5.8f * u)
                                close()
                            }
                            val bowR = Path().apply {
                                moveTo(21.5f * u, 4.2f * u)
                                lineTo(25f * u, 2.5f * u)
                                lineTo(25f * u, 5.8f * u)
                                close()
                            }
                            drawPath(bowL, color = Color(0xFFF472B6))
                            drawPath(bowL, color = Color(0xFFDB2777), style = Stroke(width = 0.7f * u, join = StrokeJoin.Round))
                            drawPath(bowR, color = Color(0xFFF472B6))
                            drawPath(bowR, color = Color(0xFFDB2777), style = Stroke(width = 0.7f * u, join = StrokeJoin.Round))
                            drawCircle(color = Color(0xFFFDE047), radius = 4.3f * u, center = Offset(21.5f * u, 8.5f * u))
                            drawCircle(color = Color(0xFFCA8A04), radius = 4.3f * u, center = Offset(21.5f * u, 8.5f * u), style = Stroke(width = 1f * u))
                            drawLine(color = Color(0xFFCA8A04), start = Offset(18.6f * u, 9.2f * u), end = Offset(24.4f * u, 9.2f * u), strokeWidth = 0.9f * u)
                            drawCircle(color = Color(0xFFA16207), radius = 1.1f * u, center = Offset(21.5f * u, 10.4f * u))
                        }
                    }
                }

                // Motion trail particles (paw prints / music notes + sparkle / glow dots)
                if (trailAlphaBoost > 0.02f) {
                    val dir = if (scrollVelocity >= 0f) 1f else -1f
                    for (idx in 0..2) {
                        val tAlpha = (trailAlphaBoost * (1f - idx * 0.27f)).coerceIn(0f, 0.85f)
                        if (tAlpha <= 0.02f) continue
                        val ox = when (idx) {
                            1 -> -4f * u
                            2 -> 2f * u
                            else -> -1f * u
                        }
                        val oy = thumbYPx + thumbHeightPx * 0.5f - dir * (16f + idx * 13f) * u
                        val pScale = 1f - idx * 0.14f
                        val pRot = dir * (if (idx % 2 == 0) -10f else 10f)
                        val cx = size.width - 16f * u + ox
                        rotate(degrees = pRot, pivot = Offset(cx, oy)) {
                            scale(scale = pScale, pivot = Offset(cx, oy)) {
                                when (scrollbarStyle) {
                                    PlaylistScrollbarStyle.CAT_PAW -> {
                                        val pu = 0.7f * u
                                        translate(left = cx - 10f * pu, top = oy - 10f * pu) {
                                            drawOval(Color(0xFFF472B6).copy(alpha = tAlpha), Offset(5.8f * pu, 9.3f * pu), Size(8.4f * pu, 6.4f * pu))
                                            drawCircle(Color(0xFFF9A8D4).copy(alpha = tAlpha), 1.5f * pu, Offset(5.2f * pu, 8.2f * pu))
                                            drawCircle(Color(0xFFF9A8D4).copy(alpha = tAlpha), 1.5f * pu, Offset(8.4f * pu, 5.8f * pu))
                                            drawCircle(Color(0xFFF9A8D4).copy(alpha = tAlpha), 1.5f * pu, Offset(11.8f * pu, 5.8f * pu))
                                            drawCircle(Color(0xFFF9A8D4).copy(alpha = tAlpha), 1.5f * pu, Offset(14.8f * pu, 8.2f * pu))
                                        }
                                    }
                                    PlaylistScrollbarStyle.MUSIC_CLOUD -> {
                                        val pu = 0.7f * u
                                        translate(left = cx - 10f * pu, top = oy - 10f * pu) {
                                            if (idx == 1) {
                                                val sPath = Path().apply {
                                                    moveTo(10f * pu, 3f * pu)
                                                    lineTo(11.3f * pu, 7.1f * pu)
                                                    lineTo(15.5f * pu, 8.4f * pu)
                                                    lineTo(11.3f * pu, 9.7f * pu)
                                                    lineTo(10f * pu, 13.8f * pu)
                                                    lineTo(8.7f * pu, 9.7f * pu)
                                                    lineTo(4.5f * pu, 8.4f * pu)
                                                    lineTo(8.7f * pu, 7.1f * pu)
                                                    close()
                                                }
                                                drawPath(sPath, Color(0xFFFACC15).copy(alpha = tAlpha))
                                            } else {
                                                val nc = (if (idx == 0) Color(0xFF38BDF8) else Color(0xFFF472B6)).copy(alpha = tAlpha)
                                                drawCircle(nc, 2.3f * pu, Offset(8.1f * pu, 13.2f * pu))
                                                drawCircle(nc, 2.3f * pu, Offset(13.6f * pu, 11.8f * pu))
                                                drawLine(nc, Offset(10.1f * pu, 13f * pu), Offset(10.1f * pu, 5.5f * pu), strokeWidth = 1.6f * pu)
                                                drawLine(nc, Offset(15.6f * pu, 11.5f * pu), Offset(15.6f * pu, 4.3f * pu), strokeWidth = 1.6f * pu)
                                                drawLine(nc, Offset(9.8f * pu, 5.5f * pu), Offset(15.9f * pu, 4.3f * pu), strokeWidth = 2.0f * pu)
                                            }
                                        }
                                    }
                                    else -> {
                                        val dotColor = when (scrollbarStyle) {
                                            PlaylistScrollbarStyle.YARN_ROLL -> Color(0xB37DD3FC)
                                            PlaylistScrollbarStyle.MARIO -> Color(0xA6FCD34D)
                                            else -> Color(0xBFF9A8D4)
                                        }
                                        drawCircle(
                                            color = dotColor.copy(alpha = dotColor.alpha * tAlpha),
                                            radius = 5f * u,
                                            center = Offset(cx, oy),
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // 2) Draggable mascot thumb + physics wrapper + A-Z speech bubble
            Box(
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .offset { IntOffset(x = 0, y = thumbYPx.roundToInt()) }
                    .width(thumbWidthDp)
                    .height(thumbHeightDp),
            ) {
                // Floating speech bubble with cat ears / fluffy cloud puffs / mario pill
                if (bubbleAlpha > 0.01f) {
                    val bubbleYOffsetDp = if (scrollbarStyle == PlaylistScrollbarStyle.MARIO) 0.dp else (-4).dp
                    val bubbleGapDp = when (scrollbarStyle) {
                        PlaylistScrollbarStyle.MARIO -> (-38).dp
                        PlaylistScrollbarStyle.CUTE_CAT -> (-38).dp
                        else -> (-40).dp
                    }
                    ScrollbarLetterBubble(
                        letter = activeLetter,
                        style = scrollbarStyle,
                        modifier = Modifier
                            .align(Alignment.CenterEnd)
                            .offset {
                                IntOffset(
                                    x = with(density) { (bubbleGapDp - bubbleShiftDp.dp).roundToPx() },
                                    y = with(density) { bubbleYOffsetDp.roundToPx() },
                                )
                            }
                            .wrapContentSize(align = Alignment.CenterEnd, unbounded = true)
                            .graphicsLayer {
                                alpha = bubbleAlpha
                                scaleX = bubbleScale
                                scaleY = bubbleScale
                                transformOrigin = TransformOrigin(1f, 0.5f)
                            },
                    )
                }

                // Soft glowing halo while dragging
                val isStarMario = scrollbarStyle == PlaylistScrollbarStyle.MARIO && seekbarStyle == SeekbarStyle.STAR_YARN
                val thumbSwing = if (isStarMario) swingDeg * 0.7f else swingDeg
                val dragScale = if (isDragging) (if (isStarMario) 1.10f else 1.07f) else 1f
                val tailDeg = -swingDeg * 1.45f
                val yarnSpinDeg = (if (isDragging) virtualScrollPx else listScrollPx) * 1.65f

                Canvas(
                    modifier = Modifier
                        .fillMaxSize()
                        .graphicsLayer {
                            scaleX = squashX
                            scaleY = squashY
                            transformOrigin = TransformOrigin(21f / 32f, 0.5f)
                        },
                ) {
                    val u = 1.dp.toPx()
                    if (isDragging && glowColor != Color.Transparent) {
                        drawCircle(
                            brush = Brush.radialGradient(
                                colors = listOf(glowColor, Color.Transparent),
                                center = Offset(19f * u, 22f * u),
                                radius = 22f * u,
                            ),
                            radius = 22f * u,
                            center = Offset(19f * u, 22f * u),
                        )
                    }

                    val pivot = when (scrollbarStyle) {
                        PlaylistScrollbarStyle.CUTE_CAT -> Offset(21f * u, 8f * u)
                        PlaylistScrollbarStyle.MARIO -> Offset(16f * u, 14f * u)
                        PlaylistScrollbarStyle.CAT_PAW -> Offset(20f * u, 22f * u)
                        else -> Offset(19f * u, 22f * u)
                    }

                    rotate(degrees = thumbSwing, pivot = pivot) {
                        scale(scale = dragScale, pivot = pivot) {
                            when (scrollbarStyle) {
                                PlaylistScrollbarStyle.CUTE_CAT ->
                                    drawHangingCuteCat(u = u, isBonked = isBonked, tailDeg = tailDeg)
                                PlaylistScrollbarStyle.YARN_ROLL ->
                                    drawRollingYarnBall(u = u, isBonked = isBonked, spinDeg = yarnSpinDeg)
                                PlaylistScrollbarStyle.CAT_PAW ->
                                    drawCuteCatPawThumb(u = u, isBonked = isBonked)
                                PlaylistScrollbarStyle.MUSIC_CLOUD ->
                                    drawMusicCloudThumb(u = u, isBonked = isBonked)
                                PlaylistScrollbarStyle.MARIO -> {
                                    translate(left = 2f * u, top = 8f * u) {
                                        drawRunnerCharacter(
                                            style = seekbarStyle,
                                            topLeft = Offset.Zero,
                                            unit = 1.16f * u,
                                            accent = palette.accent,
                                            isRunning = isDragging || abs(scrollVelocity) > 1.2f,
                                            isJumpingPause = isBonked,
                                            isSmashed = false,
                                            isSeeking = isDragging && seekbarStyle == SeekbarStyle.CAT_YARN,
                                            runPhase = runnerRunPhase,
                                            spinDeg = runnerSpinDeg,
                                            bobPhase = runnerBobPhase,
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun ScrollbarLetterBubble(
    letter: String,
    style: PlaylistScrollbarStyle,
    modifier: Modifier = Modifier,
) {
    val borderColor = when (style) {
        PlaylistScrollbarStyle.MUSIC_CLOUD -> Color(0xFF7DD3FC) // sky-300
        PlaylistScrollbarStyle.MARIO -> Color(0xE67DD3FC)       // sky-300/90
        else -> Color(0xE6F9A8D4)                               // pink-300/90
    }
    val textColor = when (style) {
        PlaylistScrollbarStyle.MUSIC_CLOUD, PlaylistScrollbarStyle.MARIO -> Color(0xFF0369A1) // sky-700
        else -> Color(0xFFE11D48)                                                             // rose-600
    }
    val gradientColors = when (style) {
        PlaylistScrollbarStyle.MUSIC_CLOUD -> listOf(Color.White, Color(0xFFF0F9FF), Color(0xFFEEF2FF))
        PlaylistScrollbarStyle.MARIO -> listOf(Color.White, Color(0xFFF2FAFF), Color(0xFFECFEFF))
        else -> listOf(Color(0xFFFFF1F2), Color(0xFFFFFBEB), Color(0xFFFDF2F8))
    }

    val isMario = style == PlaylistScrollbarStyle.MARIO
    val pillWidthDp = if (isMario) 38.dp else 40.dp
    val pillHeightDp = 36.dp
    val leftPadDp = 5.dp
    val rightPadDp = 9.dp
    val topPadDp = if (isMario) 6.dp else 12.dp
    val bottomPadDp = 6.dp
    val totalWidthDp = pillWidthDp + leftPadDp + rightPadDp
    val totalHeightDp = pillHeightDp + topPadDp + bottomPadDp

    Box(modifier = modifier.size(width = totalWidthDp, height = totalHeightDp)) {
        // Single seamless speech bubble contour (exact web proportions: pill + 10x10 rotated
        // rounded-square tail + perched cat ears or asymmetric top-left cloud puffs).
        Canvas(modifier = Modifier.fillMaxSize()) {
            val u = 1.dp.toPx()
            val left = leftPadDp.toPx()
            val topPad = topPadDp.toPx()
            val pillW = pillWidthDp.toPx()
            val pillH = pillHeightDp.toPx()
            val r = pillH * 0.5f
            val cy = topPad + r

            val pillPath = Path().apply {
                addRoundRect(
                    RoundRect(
                        rect = Rect(left, topPad, left + pillW, topPad + pillH),
                        cornerRadius = CornerRadius(r, r),
                    )
                )
            }

            // Exact web tail: 10x10 rounded-[2px] square rotated 45° at -right-1.5 (peeks ~6dp past pill edge)
            val tailCx = left + pillW + 1.0f * u
            val tailHalf = 5.0f * u * 1.4142f // diagonal half-width (~7.07dp)
            val tailCorner = 1.9f * u
            val tailPath = Path().apply {
                // Top vertex
                moveTo(tailCx - tailCorner, cy - tailHalf + tailCorner)
                quadraticTo(tailCx, cy - tailHalf, tailCx + tailCorner, cy - tailHalf + tailCorner)
                // Right tip vertex (dainty rounded point)
                lineTo(tailCx + tailHalf - tailCorner, cy - tailCorner)
                quadraticTo(tailCx + tailHalf, cy, tailCx + tailHalf - tailCorner, cy + tailCorner)
                // Bottom vertex
                lineTo(tailCx + tailCorner, cy + tailHalf - tailCorner)
                quadraticTo(tailCx, cy + tailHalf, tailCx - tailCorner, cy + tailHalf - tailCorner)
                // Left vertex tucked deeply into pill body
                lineTo(tailCx - tailHalf, cy)
                close()
            }

            var unifiedPath = Path.combine(PathOperation.Union, pillPath, tailPath)

            when (style) {
                PlaylistScrollbarStyle.MUSIC_CLOUD -> {
                    // Exact web cloud puffs: left-2 -top-2 (14x10) and left-4.5 -top-2.5 (16x12)
                    val puffL = Path().apply {
                        addOval(Rect(left + 8f * u, topPad - 8.0f * u, left + 22f * u, topPad + 4.5f * u))
                    }
                    val puffR = Path().apply {
                        addOval(Rect(left + 18f * u, topPad - 10.0f * u, left + 34f * u, topPad + 4.5f * u))
                    }
                    unifiedPath = Path.combine(PathOperation.Union, unifiedPath, puffL)
                    unifiedPath = Path.combine(PathOperation.Union, unifiedPath, puffR)
                }
                PlaylistScrollbarStyle.MARIO -> Unit
                else -> {
                    // Exact web SVG cat ears (28x10 centered at pillW/2, perched at top - 8dp)
                    val earOriginX = left + (pillW - 28f * u) * 0.5f
                    val earOriginY = topPad - 8.0f * u
                    val earL = Path().apply {
                        moveTo(earOriginX + 2.0f * u, earOriginY + 12.5f * u)
                        lineTo(earOriginX + 2.5f * u, earOriginY + 9.0f * u)
                        lineTo(earOriginX + 5.1f * u, earOriginY + 2.2f * u)
                        quadraticTo(earOriginX + 5.8f * u, earOriginY + 0.5f * u, earOriginX + 6.7f * u, earOriginY + 2.1f * u)
                        lineTo(earOriginX + 10.2f * u, earOriginY + 9.0f * u)
                        lineTo(earOriginX + 10.5f * u, earOriginY + 12.5f * u)
                        close()
                    }
                    val earR = Path().apply {
                        moveTo(earOriginX + 17.5f * u, earOriginY + 12.5f * u)
                        lineTo(earOriginX + 17.8f * u, earOriginY + 9.0f * u)
                        lineTo(earOriginX + 21.3f * u, earOriginY + 2.1f * u)
                        quadraticTo(earOriginX + 22.2f * u, earOriginY + 0.5f * u, earOriginX + 22.9f * u, earOriginY + 2.2f * u)
                        lineTo(earOriginX + 25.5f * u, earOriginY + 9.0f * u)
                        lineTo(earOriginX + 26.0f * u, earOriginY + 12.5f * u)
                        close()
                    }
                    unifiedPath = Path.combine(PathOperation.Union, unifiedPath, earL)
                    unifiedPath = Path.combine(PathOperation.Union, unifiedPath, earR)
                }
            }

            // Soft Tailwind shadow-md equivalent wrapping the unified contour
            translate(left = 0f, top = 3.6f * u) {
                drawPath(path = unifiedPath, color = Color(0x0D0F172A))
            }
            translate(left = 0f, top = 2.0f * u) {
                drawPath(path = unifiedPath, color = Color(0x140F172A))
            }
            translate(left = 0f, top = 0.8f * u) {
                drawPath(path = unifiedPath, color = Color(0x0F0F172A))
            }

            // Seamless diagonal fill flowing across pill, ears/puffs, and tail
            val bgBrush = Brush.linearGradient(
                colors = gradientColors,
                start = Offset(left, if (isMario) topPad else topPad - 8f * u),
                end = Offset(left + pillW + 6f * u, topPad + pillH),
            )
            drawPath(path = unifiedPath, brush = bgBrush)

            // Single continuous outer stroke with zero interior seam lines
            drawPath(
                path = unifiedPath,
                color = borderColor,
                style = Stroke(width = 1.1f * u, join = StrokeJoin.Round, cap = StrokeCap.Round),
            )

            // Exact inner pink cat ear patches matching web SVG
            if (style != PlaylistScrollbarStyle.MUSIC_CLOUD && style != PlaylistScrollbarStyle.MARIO) {
                val earOriginX = left + (pillW - 28f * u) * 0.5f
                val earOriginY = topPad - 8.0f * u
                val earLIn = Path().apply {
                    moveTo(earOriginX + 4.8f * u, earOriginY + 8.2f * u)
                    lineTo(earOriginX + 6.0f * u, earOriginY + 3.6f * u)
                    lineTo(earOriginX + 8.0f * u, earOriginY + 8.2f * u)
                    close()
                }
                val earRIn = Path().apply {
                    moveTo(earOriginX + 20.0f * u, earOriginY + 8.2f * u)
                    lineTo(earOriginX + 22.0f * u, earOriginY + 3.6f * u)
                    lineTo(earOriginX + 23.2f * u, earOriginY + 8.2f * u)
                    close()
                }
                drawPath(path = earLIn, color = Color(0xFFF9A8D4))
                drawPath(path = earRIn, color = Color(0xFFF9A8D4))
            }
        }

        // Centered bubble letter anchored directly over the capsule body
        Box(
            contentAlignment = Alignment.Center,
            modifier = Modifier
                .offset(x = leftPadDp, y = topPadDp)
                .size(width = pillWidthDp, height = pillHeightDp),
        ) {
            Text(
                text = letter,
                fontSize = 16.sp,
                fontWeight = FontWeight.Black,
                color = textColor,
                maxLines = 1,
            )
        }
    }
}

// Exact 32x44 SVG port of hanging cute kitten clinging to the yarn cord (x=21)
private fun DrawScope.drawHangingCuteCat(u: Float, isBonked: Boolean, tailDeg: Float) {
    // Wagging Curved Cat Tail
    rotate(degrees = tailDeg, pivot = Offset(11f * u, 31f * u)) {
        val tail = Path().apply {
            moveTo(11f * u, 31f * u)
            cubicTo(6f * u, 31f * u, 4.2f * u, 26.5f * u, 6.8f * u, 23.8f * u)
            cubicTo(8.4f * u, 22.1f * u, 7.2f * u, 19.5f * u, 5.2f * u, 20f * u)
        }
        drawPath(tail, color = Color(0xFFFDBA74), style = Stroke(width = 3.2f * u, cap = StrokeCap.Round))
    }

    // Chubby Cream Kitten Body + Belly Patch + Back Paw
    drawOval(color = Color(0xFFFFF7ED), topLeft = Offset(8.4f * u, 19.8f * u), size = Size(12.4f * u, 14.8f * u))
    drawOval(color = Color(0xFFF472B6), topLeft = Offset(8.4f * u, 19.8f * u), size = Size(12.4f * u, 14.8f * u), style = Stroke(1.15f * u))
    drawOval(color = Color(0xFFFCE7F3), topLeft = Offset(11.8f * u, 23.6f * u), size = Size(6.8f * u, 8.8f * u))
    drawOval(color = Color(0xFFFFF7ED), topLeft = Offset(10.1f * u, 32.6f * u), size = Size(4.8f * u, 3.2f * u))
    drawOval(color = Color(0xFFF472B6), topLeft = Offset(10.1f * u, 32.6f * u), size = Size(4.8f * u, 3.2f * u), style = Stroke(1f * u))

    // Kitten Head
    val head = Path().apply {
        moveTo(8.5f * u, 16.5f * u)
        lineTo(9.8f * u, 11.2f * u)
        lineTo(13.2f * u, 14.5f * u)
        lineTo(16f * u, 14.5f * u)
        lineTo(19.4f * u, 11.2f * u)
        lineTo(20.7f * u, 16.5f * u)
        cubicTo(22.2f * u, 18f * u, 22.7f * u, 20.5f * u, 22f * u, 22.8f * u)
        cubicTo(21.1f * u, 25.3f * u, 18.2f * u, 26.5f * u, 14.6f * u, 26.5f * u)
        cubicTo(11f * u, 26.5f * u, 8.1f * u, 25.3f * u, 7.2f * u, 22.8f * u)
        cubicTo(6.5f * u, 20.5f * u, 7f * u, 18f * u, 8.5f * u, 16.5f * u)
        close()
    }
    drawPath(head, color = Color(0xFFFFF7ED))
    drawPath(head, color = Color(0xFFF472B6), style = Stroke(width = 1.15f * u, join = StrokeJoin.Round))

    // Calico Ear Patches (Pink & Apricot)
    val earL = Path().apply {
        moveTo(9.6f * u, 15.6f * u)
        lineTo(10.5f * u, 12.6f * u)
        lineTo(12.6f * u, 14.6f * u)
        close()
    }
    val earR = Path().apply {
        moveTo(19.6f * u, 15.6f * u)
        lineTo(18.7f * u, 12.6f * u)
        lineTo(16.6f * u, 14.6f * u)
        close()
    }
    drawPath(earL, color = Color(0xFFF9A8D4))
    drawPath(earR, color = Color(0xFFFDBA74))

    // Paws Clinging Onto Yarn Cord (x=21.5)
    drawLine(color = Color(0xFFFFF7ED), start = Offset(18.2f * u, 19.8f * u), end = Offset(21.5f * u, 17.5f * u), strokeWidth = 3.2f * u, cap = StrokeCap.Round)
    drawCircle(color = Color(0xFFFFF1F2), radius = 2.2f * u, center = Offset(21.5f * u, 17.2f * u))
    drawCircle(color = Color(0xFFF472B6), radius = 2.2f * u, center = Offset(21.5f * u, 17.2f * u), style = Stroke(0.95f * u))
    drawCircle(color = Color(0xFFFFF1F2), radius = 2.1f * u, center = Offset(21.5f * u, 24.2f * u))
    drawCircle(color = Color(0xFFF472B6), radius = 2.1f * u, center = Offset(21.5f * u, 24.2f * u), style = Stroke(0.95f * u))

    // Eyes (> < Bonk expression vs glossy dark eyes + smile)
    if (isBonked) {
        val eyeL = Path().apply {
            moveTo(10.4f * u, 19.1f * u); lineTo(12.4f * u, 20.2f * u); lineTo(10.4f * u, 21.3f * u)
        }
        val eyeR = Path().apply {
            moveTo(18.8f * u, 19.1f * u); lineTo(16.8f * u, 20.2f * u); lineTo(18.8f * u, 21.3f * u)
        }
        drawPath(eyeL, color = Color(0xFF1E293B), style = Stroke(1.25f * u, cap = StrokeCap.Round, join = StrokeJoin.Round))
        drawPath(eyeR, color = Color(0xFF1E293B), style = Stroke(1.25f * u, cap = StrokeCap.Round, join = StrokeJoin.Round))
        drawCircle(color = Color(0xFFF43F5E), radius = 1.05f * u, center = Offset(14.6f * u, 22.1f * u))
        // Golden 5-point bonk star perched above head
        val star = Path().apply {
            moveTo(14.6f * u, 6.2f * u)
            lineTo(15.4f * u, 8.2f * u)
            lineTo(17.4f * u, 8.5f * u)
            lineTo(15.8f * u, 9.8f * u)
            lineTo(16.2f * u, 11.8f * u)
            lineTo(14.6f * u, 10.8f * u)
            lineTo(13f * u, 11.8f * u)
            lineTo(13.4f * u, 9.8f * u)
            lineTo(11.8f * u, 8.5f * u)
            lineTo(13.8f * u, 8.2f * u)
            close()
        }
        drawPath(star, color = Color(0xFFFACC15))
        drawPath(star, color = Color(0xFFCA8A04), style = Stroke(0.6f * u, join = StrokeJoin.Round))
    } else {
        drawCircle(color = Color(0xFF0F172A), radius = 1.25f * u, center = Offset(11.6f * u, 20f * u))
        drawCircle(color = Color(0xFF0F172A), radius = 1.25f * u, center = Offset(17.6f * u, 20f * u))
        drawCircle(color = Color.White, radius = 0.45f * u, center = Offset(11.2f * u, 19.5f * u))
        drawCircle(color = Color.White, radius = 0.45f * u, center = Offset(17.2f * u, 19.5f * u))
        val smile = Path().apply {
            moveTo(13.3f * u, 21.8f * u)
            quadraticTo(14.6f * u, 23f * u, 15.9f * u, 21.8f * u)
        }
        drawPath(smile, color = Color(0xFFEC4899), style = Stroke(1.05f * u, cap = StrokeCap.Round))
    }

    // Rosy Blush Cheeks
    drawOval(color = Color(0xD9F9A8D4), topLeft = Offset(8.2f * u, 20.75f * u), size = Size(2.8f * u, 1.7f * u))
    drawOval(color = Color(0xD9F9A8D4), topLeft = Offset(18.2f * u, 20.75f * u), size = Size(2.8f * u, 1.7f * u))
}

// Exact 32x44 SVG port of spinning knitted pastel yarn ball
private fun DrawScope.drawRollingYarnBall(u: Float, isBonked: Boolean, spinDeg: Float) {
    val center = Offset(19f * u, 22f * u)
    drawCircle(color = Color(0xFFFCE7F3), radius = 10.2f * u, center = center)

    // Spinning knitted yarn bands
    rotate(degrees = spinDeg, pivot = center) {
        val pinkBands = Path().apply {
            moveTo(11.5f * u, 16.5f * u); cubicTo(15.5f * u, 13.5f * u, 22.5f * u, 13.5f * u, 26.5f * u, 16.5f * u)
            moveTo(10f * u, 22f * u); cubicTo(15f * u, 19f * u, 23f * u, 19f * u, 28f * u, 22f * u)
            moveTo(11.5f * u, 27.5f * u); cubicTo(15.5f * u, 24.5f * u, 22.5f * u, 24.5f * u, 26.5f * u, 27.5f * u)
        }
        val skyBands = Path().apply {
            moveTo(19f * u, 12.2f * u); cubicTo(15.8f * u, 17f * u, 15.8f * u, 27f * u, 19f * u, 31.8f * u)
            moveTo(23.5f * u, 13.5f * u); cubicTo(21.2f * u, 18f * u, 21.2f * u, 26f * u, 23.5f * u, 30.5f * u)
        }
        drawPath(pinkBands, color = Color(0xFFF472B6), style = Stroke(1.35f * u, cap = StrokeCap.Round))
        drawPath(skyBands, color = Color(0xFF38BDF8), style = Stroke(1.35f * u, cap = StrokeCap.Round))
    }

    drawCircle(color = Color(0xFFEC4899), radius = 10.2f * u, center = center, style = Stroke(1.25f * u))

    // Kawaii face overlay
    if (isBonked) {
        val eyeL = Path().apply { moveTo(14.4f * u, 20.5f * u); lineTo(16.3f * u, 21.6f * u); lineTo(14.4f * u, 22.7f * u) }
        val eyeR = Path().apply { moveTo(23.6f * u, 20.5f * u); lineTo(21.7f * u, 21.6f * u); lineTo(23.6f * u, 22.7f * u) }
        drawPath(eyeL, color = Color(0xFF0F172A), style = Stroke(1.2f * u, cap = StrokeCap.Round, join = StrokeJoin.Round))
        drawPath(eyeR, color = Color(0xFF0F172A), style = Stroke(1.2f * u, cap = StrokeCap.Round, join = StrokeJoin.Round))
    } else {
        drawCircle(color = Color(0xFF0F172A), radius = 1.2f * u, center = Offset(15.7f * u, 21.2f * u))
        drawCircle(color = Color(0xFF0F172A), radius = 1.2f * u, center = Offset(22.3f * u, 21.2f * u))
        drawCircle(color = Color.White, radius = 0.4f * u, center = Offset(15.3f * u, 20.7f * u))
        drawCircle(color = Color.White, radius = 0.4f * u, center = Offset(21.9f * u, 20.7f * u))
        val smile = Path().apply { moveTo(17.8f * u, 23.3f * u); quadraticTo(19f * u, 24.5f * u, 20.2f * u, 23.3f * u) }
        drawPath(smile, color = Color(0xFFDB2777), style = Stroke(1.1f * u, cap = StrokeCap.Round))
    }
    drawOval(color = Color(0xFFF9A8D4), topLeft = Offset(12.6f * u, 22.1f * u), size = Size(2.4f * u, 1.4f * u))
    drawOval(color = Color(0xFFF9A8D4), topLeft = Offset(23f * u, 22.1f * u), size = Size(2.4f * u, 1.4f * u))
}

// Exact 32x44 SVG port of soft white fur cushion + rotated toe beans + heart-shaped paw pad
private fun DrawScope.drawCuteCatPawThumb(u: Float, isBonked: Boolean) {
    drawOval(color = Color(0xFFFFF1F2), topLeft = Offset(10f * u, 12.8f * u), size = Size(19f * u, 22.4f * u))
    drawOval(color = Color(0xFFFB7185), topLeft = Offset(10f * u, 12.8f * u), size = Size(19f * u, 22.4f * u), style = Stroke(1.25f * u))

    // 4 Toe Beans
    rotate(degrees = -18f, pivot = Offset(13f * u, 18.2f * u)) {
        drawOval(color = Color(0xFFF9A8D4), topLeft = Offset(11f * u, 15.5f * u), size = Size(4f * u, 5.4f * u))
        drawOval(color = Color(0xFFE11D48), topLeft = Offset(11f * u, 15.5f * u), size = Size(4f * u, 5.4f * u), style = Stroke(0.9f * u))
    }
    drawOval(color = Color(0xFFF9A8D4), topLeft = Offset(15.5f * u, 12.3f * u), size = Size(4f * u, 5.8f * u))
    drawOval(color = Color(0xFFE11D48), topLeft = Offset(15.5f * u, 12.3f * u), size = Size(4f * u, 5.8f * u), style = Stroke(0.9f * u))
    drawOval(color = Color(0xFFF9A8D4), topLeft = Offset(20.2f * u, 12.6f * u), size = Size(4f * u, 5.8f * u))
    drawOval(color = Color(0xFFE11D48), topLeft = Offset(20.2f * u, 12.6f * u), size = Size(4f * u, 5.8f * u), style = Stroke(0.9f * u))
    rotate(degrees = 18f, pivot = Offset(26f * u, 18.8f * u)) {
        drawOval(color = Color(0xFFF9A8D4), topLeft = Offset(24.1f * u, 16.2f * u), size = Size(3.8f * u, 5.2f * u))
        drawOval(color = Color(0xFFE11D48), topLeft = Offset(24.1f * u, 16.2f * u), size = Size(3.8f * u, 5.2f * u), style = Stroke(0.9f * u))
    }

    // Heart-Shaped Pink Paw Pad
    val pad = Path().apply {
        moveTo(19.5f * u, 29.8f * u)
        cubicTo(16f * u, 29.8f * u, 14.1f * u, 27.6f * u, 14.5f * u, 25.1f * u)
        cubicTo(14.8f * u, 23.1f * u, 16.7f * u, 22f * u, 18.4f * u, 22.8f * u)
        cubicTo(19.1f * u, 23.1f * u, 19.9f * u, 23.1f * u, 20.6f * u, 22.8f * u)
        cubicTo(22.3f * u, 22f * u, 24.2f * u, 23.1f * u, 24.5f * u, 25.1f * u)
        cubicTo(24.9f * u, 27.6f * u, 23f * u, 29.8f * u, 19.5f * u, 29.8f * u)
        close()
    }
    drawPath(pad, color = if (isBonked) Color(0xFFFB7185) else Color(0xFFF472B6))
    drawPath(pad, color = Color(0xFFBE185D), style = Stroke(0.9f * u, join = StrokeJoin.Round))
    if (isBonked) {
        drawCircle(color = Color(0xFFFFF1F2), radius = 1.4f * u, center = Offset(19.5f * u, 26.2f * u))
    }
}

// Exact 32x44 SVG port of fluffy sky music cloud
private fun DrawScope.drawMusicCloudThumb(u: Float, isBonked: Boolean) {
    val cloud = Path().apply {
        moveTo(11f * u, 29.5f * u)
        lineTo(25.2f * u, 29.5f * u)
        cubicTo(27.9f * u, 29.5f * u, 30f * u, 27.4f * u, 30f * u, 24.8f * u)
        cubicTo(30f * u, 22.4f * u, 28.2f * u, 20.4f * u, 25.8f * u, 20f * u)
        cubicTo(25f * u, 16.5f * u, 22f * u, 14f * u, 18.4f * u, 14f * u)
        cubicTo(14.8f * u, 14f * u, 11.8f * u, 16.6f * u, 11.1f * u, 20.2f * u)
        cubicTo(8.5f * u, 20.6f * u, 6.5f * u, 22.7f * u, 6.5f * u, 25.2f * u)
        cubicTo(6.5f * u, 27.6f * u, 8.5f * u, 29.5f * u, 11f * u, 29.5f * u)
        close()
    }
    drawPath(cloud, color = Color(0xFFF0F9FF))
    drawPath(cloud, color = Color(0xFF38BDF8), style = Stroke(1.25f * u, join = StrokeJoin.Round))
    drawOval(color = Color.White.copy(alpha = 0.72f), topLeft = Offset(10.7f * u, 19.5f * u), size = Size(15f * u, 8f * u))

    if (isBonked) {
        val eyeL = Path().apply { moveTo(13.8f * u, 21.8f * u); lineTo(15.6f * u, 22.8f * u); lineTo(13.8f * u, 23.8f * u) }
        val eyeR = Path().apply { moveTo(22.6f * u, 21.8f * u); lineTo(20.8f * u, 22.8f * u); lineTo(22.6f * u, 23.8f * u) }
        drawPath(eyeL, color = Color(0xFF0F172A), style = Stroke(1.2f * u, cap = StrokeCap.Round, join = StrokeJoin.Round))
        drawPath(eyeR, color = Color(0xFF0F172A), style = Stroke(1.2f * u, cap = StrokeCap.Round, join = StrokeJoin.Round))
    } else {
        drawCircle(color = Color(0xFF0F172A), radius = 1.15f * u, center = Offset(15f * u, 22.4f * u))
        drawCircle(color = Color(0xFF0F172A), radius = 1.15f * u, center = Offset(21.4f * u, 22.4f * u))
        val smile = Path().apply { moveTo(17f * u, 24.3f * u); quadraticTo(18.2f * u, 25.4f * u, 19.4f * u, 24.3f * u) }
        drawPath(smile, color = Color(0xFF0284C7), style = Stroke(1.1f * u, cap = StrokeCap.Round))
    }
    drawOval(color = Color(0xD9F9A8D4), topLeft = Offset(11.9f * u, 23.45f * u), size = Size(2.6f * u, 1.5f * u))
    drawOval(color = Color(0xD9F9A8D4), topLeft = Offset(21.9f * u, 23.45f * u), size = Size(2.6f * u, 1.5f * u))
}

// Exact 24x24 preview icon matching PlaylistScrollbarIcon in PlaylistCuteScrollbar.tsx (used in SettingsSheet)
@Composable
fun PlaylistScrollbarMascot(
    style: PlaylistScrollbarStyle,
    seekbarStyle: SeekbarStyle,
    accent: Color,
    bonked: Boolean = false,
    sizeDp: Dp = 28.dp,
    modifier: Modifier = Modifier,
) {
    if (style == PlaylistScrollbarStyle.MARIO) {
        SeekbarRunnerIcon(style = seekbarStyle, sizeDp = sizeDp, modifier = modifier)
        return
    }
    Canvas(modifier = modifier.size(sizeDp)) {
        val u = size.minDimension / 24f
        when (style) {
            PlaylistScrollbarStyle.CUTE_CAT -> {
                val head = Path().apply {
                    moveTo(6.2f * u, 9f * u)
                    lineTo(7.6f * u, 4.5f * u)
                    lineTo(10.8f * u, 7.4f * u)
                    lineTo(13.2f * u, 7.4f * u)
                    lineTo(16.4f * u, 4.5f * u)
                    lineTo(17.8f * u, 9f * u)
                    cubicTo(19.1f * u, 10.4f * u, 19.6f * u, 12.5f * u, 19.2f * u, 14.7f * u)
                    cubicTo(18.7f * u, 17.6f * u, 15.8f * u, 19.5f * u, 12f * u, 19.5f * u)
                    cubicTo(8.2f * u, 19.5f * u, 5.3f * u, 17.6f * u, 4.8f * u, 14.7f * u)
                    cubicTo(4.4f * u, 12.5f * u, 4.9f * u, 10.4f * u, 6.2f * u, 9f * u)
                    close()
                }
                drawPath(head, color = Color(0xFFFFF7ED))
                drawPath(head, color = Color(0xFFF472B6), style = Stroke(1.3f * u, join = StrokeJoin.Round))
                val earL = Path().apply { moveTo(7.5f * u, 8.2f * u); lineTo(8.3f * u, 5.9f * u); lineTo(10.1f * u, 7.6f * u); close() }
                val earR = Path().apply { moveTo(16.5f * u, 8.2f * u); lineTo(15.7f * u, 5.9f * u); lineTo(13.9f * u, 7.6f * u); close() }
                drawPath(earL, color = Color(0xFFF9A8D4))
                drawPath(earR, color = Color(0xFFF9A8D4))
                if (bonked) {
                    val eyeL = Path().apply { moveTo(8.4f * u, 11.6f * u); lineTo(10.4f * u, 12.7f * u); lineTo(8.4f * u, 13.8f * u) }
                    val eyeR = Path().apply { moveTo(15.6f * u, 11.6f * u); lineTo(13.6f * u, 12.7f * u); lineTo(15.6f * u, 13.8f * u) }
                    drawPath(eyeL, color = Color(0xFF0F172A), style = Stroke(1.1f * u, cap = StrokeCap.Round, join = StrokeJoin.Round))
                    drawPath(eyeR, color = Color(0xFF0F172A), style = Stroke(1.1f * u, cap = StrokeCap.Round, join = StrokeJoin.Round))
                } else {
                    drawCircle(color = Color(0xFF0F172A), radius = 1.05f * u, center = Offset(9.6f * u, 12.6f * u))
                    drawCircle(color = Color(0xFF0F172A), radius = 1.05f * u, center = Offset(14.4f * u, 12.6f * u))
                    val smile = Path().apply { moveTo(11f * u, 14.2f * u); quadraticTo(12f * u, 15.2f * u, 13f * u, 14.2f * u) }
                    drawPath(smile, color = Color(0xFFEC4899), style = Stroke(1.1f * u, cap = StrokeCap.Round))
                }
                drawOval(color = Color(0xFFF9A8D4), topLeft = Offset(6.8f * u, 13.4f * u), size = Size(2.4f * u, 1.4f * u))
                drawOval(color = Color(0xFFF9A8D4), topLeft = Offset(14.8f * u, 13.4f * u), size = Size(2.4f * u, 1.4f * u))
            }

            PlaylistScrollbarStyle.YARN_ROLL -> {
                drawCircle(color = Color(0xFFFBCFE8), radius = 8.2f * u, center = Offset(12f * u, 12f * u))
                drawCircle(color = Color(0xFFDB2777), radius = 8.2f * u, center = Offset(12f * u, 12f * u), style = Stroke(1.3f * u))
                val pBands = Path().apply {
                    moveTo(5.8f * u, 9.2f * u); cubicTo(9.2f * u, 6.8f * u, 14.8f * u, 6.8f * u, 18.2f * u, 9.2f * u)
                    moveTo(5f * u, 13f * u); cubicTo(9f * u, 10.6f * u, 15f * u, 10.6f * u, 19f * u, 13f * u)
                    moveTo(6.5f * u, 16.5f * u); cubicTo(10f * u, 14.5f * u, 14f * u, 14.5f * u, 17.5f * u, 16.5f * u)
                }
                drawPath(pBands, color = Color(0xFFEC4899), style = Stroke(1.2f * u, cap = StrokeCap.Round))
                val bBand = Path().apply { moveTo(12f * u, 4.2f * u); cubicTo(9.5f * u, 8f * u, 9.5f * u, 16f * u, 12f * u, 19.8f * u) }
                drawPath(bBand, color = Color(0xFF38BDF8), style = Stroke(1.3f * u, cap = StrokeCap.Round))
                drawCircle(color = Color(0xFF0F172A), radius = 1f * u, center = Offset(9.6f * u, 11.2f * u))
                drawCircle(color = Color(0xFF0F172A), radius = 1f * u, center = Offset(14.4f * u, 11.2f * u))
            }

            PlaylistScrollbarStyle.CAT_PAW -> {
                drawOval(color = Color(0xFFF472B6), topLeft = Offset(6.8f * u, 11f * u), size = Size(10.4f * u, 8f * u))
                drawOval(color = Color(0xFFBE185D), topLeft = Offset(6.8f * u, 11f * u), size = Size(10.4f * u, 8f * u), style = Stroke(1.1f * u))
                drawOval(color = Color(0xFFF9A8D4), topLeft = Offset(4.3f * u, 7.4f * u), size = Size(3.8f * u, 4.8f * u))
                drawOval(color = Color(0xFFBE185D), topLeft = Offset(4.3f * u, 7.4f * u), size = Size(3.8f * u, 4.8f * u), style = Stroke(1.1f * u))
                drawOval(color = Color(0xFFF9A8D4), topLeft = Offset(8.3f * u, 4.3f * u), size = Size(3.8f * u, 5f * u))
                drawOval(color = Color(0xFFBE185D), topLeft = Offset(8.3f * u, 4.3f * u), size = Size(3.8f * u, 5f * u), style = Stroke(1.1f * u))
                drawOval(color = Color(0xFFF9A8D4), topLeft = Offset(12.5f * u, 4.3f * u), size = Size(3.8f * u, 5f * u))
                drawOval(color = Color(0xFFBE185D), topLeft = Offset(12.5f * u, 4.3f * u), size = Size(3.8f * u, 5f * u), style = Stroke(1.1f * u))
                drawOval(color = Color(0xFFF9A8D4), topLeft = Offset(16.1f * u, 7.6f * u), size = Size(3.8f * u, 4.8f * u))
                drawOval(color = Color(0xFFBE185D), topLeft = Offset(16.1f * u, 7.6f * u), size = Size(3.8f * u, 4.8f * u), style = Stroke(1.1f * u))
            }

            PlaylistScrollbarStyle.MUSIC_CLOUD -> {
                val cloud = Path().apply {
                    moveTo(6.8f * u, 17.5f * u)
                    lineTo(17.4f * u, 17.5f * u)
                    cubicTo(19.4f * u, 17.5f * u, 21f * u, 15.9f * u, 21f * u, 13.9f * u)
                    cubicTo(21f * u, 12.1f * u, 19.7f * u, 10.6f * u, 17.9f * u, 10.3f * u)
                    cubicTo(17.4f * u, 7.7f * u, 15.1f * u, 5.8f * u, 12.4f * u, 5.8f * u)
                    cubicTo(9.6f * u, 5.8f * u, 7.3f * u, 7.8f * u, 6.8f * u, 10.5f * u)
                    cubicTo(4.8f * u, 10.8f * u, 3.2f * u, 12.4f * u, 3.2f * u, 14.4f * u)
                    cubicTo(3.2f * u, 16.1f * u, 4.8f * u, 17.5f * u, 6.8f * u, 17.5f * u)
                    close()
                }
                drawPath(cloud, color = Color(0xFFE0F2FE))
                drawPath(cloud, color = Color(0xFF0284C7), style = Stroke(1.3f * u, join = StrokeJoin.Round))
                drawCircle(color = Color(0xFF0F172A), radius = 0.9f * u, center = Offset(10f * u, 13f * u))
                drawCircle(color = Color(0xFF0F172A), radius = 0.9f * u, center = Offset(14.2f * u, 13f * u))
                drawCircle(color = Color(0xA6F472B6), radius = 1.1f * u, center = Offset(8.6f * u, 14.3f * u))
                drawCircle(color = Color(0xA6F472B6), radius = 1.1f * u, center = Offset(15.6f * u, 14.3f * u))
            }

            PlaylistScrollbarStyle.MARIO -> Unit
        }
    }
}
