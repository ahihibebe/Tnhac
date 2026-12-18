package com.tnhac.player.ui.components

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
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
import kotlinx.coroutines.launch
import java.util.Locale
import kotlin.math.roundToInt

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

    var isDragging by remember { mutableStateOf(false) }
    var dragPct by remember { mutableFloatStateOf(0f) }

    val listPct by remember(listState, itemCount) {
        derivedStateOf {
            if (itemCount <= 1) 0f
            else {
                val layoutInfo = listState.layoutInfo
                val visibleCount = layoutInfo.visibleItemsInfo.size.coerceAtLeast(1)
                val maxIdx = (itemCount - visibleCount).coerceAtLeast(1)
                (listState.firstVisibleItemIndex.toFloat() / maxIdx.toFloat()).coerceIn(0f, 1f)
            }
        }
    }

    val activePct = if (isDragging) dragPct else listPct
    val currentIdx = (activePct * (itemCount - 1).coerceAtLeast(0)).roundToInt().coerceIn(0, (itemCount - 1).coerceAtLeast(0))
    val activeLetter = remember(currentIdx, itemCount) {
        val raw = getItemTitle(currentIdx).trim()
        val first = raw.firstOrNull { it.isLetterOrDigit() }?.uppercaseChar()
        if (first != null && first in 'A'..'Z') first.toString() else "#"
    }
    val bonkBound = isDragging && (activePct <= 0.02f || activePct >= 0.98f)

    val thumbSizeDp = 30.dp
    val topPadDp = 16.dp
    val botPadDp = 14.dp

    BoxWithConstraints(
        modifier = modifier
            .fillMaxHeight()
            .width(34.dp)
            .padding(vertical = 4.dp),
    ) {
        val trackHeightPx = with(density) { (maxHeight - topPadDp - botPadDp - thumbSizeDp).toPx().coerceAtLeast(10f) }
        val topPadPx = with(density) { topPadDp.toPx() }
        val thumbYPx = topPadPx + activePct * trackHeightPx

        fun scrubToY(yPx: Float) {
            val pct = ((yPx - topPadPx) / trackHeightPx).coerceIn(0f, 1f)
            dragPct = pct
            val targetIdx = (pct * (itemCount - 1).coerceAtLeast(0)).roundToInt().coerceIn(0, (itemCount - 1).coerceAtLeast(0))
            scope.launch { listState.scrollToItem(targetIdx) }
        }

        val cordColor = when (scrollbarStyle) {
            PlaylistScrollbarStyle.CUTE_CAT -> Color(0xFFF9A8D4)
            PlaylistScrollbarStyle.YARN_ROLL -> Color(0xFFFBBF24)
            PlaylistScrollbarStyle.CAT_PAW -> Color(0xFFF472B6)
            PlaylistScrollbarStyle.MUSIC_CLOUD -> Color(0xFF7DD3FC)
            PlaylistScrollbarStyle.MARIO -> palette.accent.copy(alpha = 0.72f)
        }

        Box(
            modifier = Modifier
                .fillMaxSize()
                .pointerInput(itemCount, trackHeightPx) {
                    detectTapGestures { offset -> scrubToY(offset.y) }
                }
                .pointerInput(itemCount, trackHeightPx) {
                    detectVerticalDragGestures(
                        onDragStart = { start ->
                            isDragging = true
                            scrubToY(start.y)
                        },
                        onVerticalDrag = { change, _ ->
                            change.consume()
                            scrubToY(change.position.y)
                        },
                        onDragEnd = { isDragging = false },
                        onDragCancel = { isDragging = false },
                    )
                },
        ) {
            // Vertical cord + active colored trail + top bell/bow/cloud ornament
            Canvas(modifier = Modifier.fillMaxSize()) {
                val cx = size.width - 14.dp.toPx()
                val startY = 8.dp.toPx()
                val endY = size.height - 8.dp.toPx()
                drawLine(
                    color = Color(0xFFCBD5E1).copy(alpha = 0.65f),
                    start = Offset(cx, startY),
                    end = Offset(cx, endY),
                    strokeWidth = 2.4.dp.toPx(),
                    cap = StrokeCap.Round,
                )
                drawLine(
                    color = cordColor,
                    start = Offset(cx, startY),
                    end = Offset(cx, (thumbYPx + with(density) { thumbSizeDp.toPx() * 0.45f }).coerceIn(startY, endY)),
                    strokeWidth = 2.8.dp.toPx(),
                    cap = StrokeCap.Round,
                )

                // Top ornament
                when (scrollbarStyle) {
                    PlaylistScrollbarStyle.CUTE_CAT, PlaylistScrollbarStyle.CAT_PAW -> {
                        drawCircle(color = Color(0xFFFACC15), radius = 4.dp.toPx(), center = Offset(cx, startY + 2.dp.toPx()))
                        drawCircle(color = Color(0xFFDB2777), radius = 1.8.dp.toPx(), center = Offset(cx - 3.dp.toPx(), startY + 1.dp.toPx()))
                        drawCircle(color = Color(0xFFDB2777), radius = 1.8.dp.toPx(), center = Offset(cx + 3.dp.toPx(), startY + 1.dp.toPx()))
                    }
                    PlaylistScrollbarStyle.MUSIC_CLOUD -> {
                        drawCircle(color = Color.White, radius = 4.dp.toPx(), center = Offset(cx, startY + 2.dp.toPx()))
                        drawCircle(color = Color(0xFF38BDF8), radius = 4.dp.toPx(), center = Offset(cx, startY + 2.dp.toPx()), style = Stroke(1.dp.toPx()))
                    }
                    else -> {
                        drawCircle(color = cordColor, radius = 3.5.dp.toPx(), center = Offset(cx, startY + 2.dp.toPx()))
                    }
                }
            }

            // Draggable mascot thumb
            Box(
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .offset { IntOffset(x = 0, y = thumbYPx.roundToInt()) }
                    .size(thumbSizeDp),
            ) {
                PlaylistScrollbarMascot(
                    style = scrollbarStyle,
                    seekbarStyle = seekbarStyle,
                    accent = palette.accent,
                    bonked = bonkBound,
                    modifier = Modifier.fillMaxSize(),
                )
            }

            // Floating A-Z Index Bubble next to mascot while dragging
            AnimatedVisibility(
                visible = isDragging || listState.isScrollInProgress,
                enter = fadeIn(),
                exit = fadeOut(),
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .offset {
                        IntOffset(
                            x = with(density) { (-38.dp).roundToPx() },
                            y = thumbYPx.roundToInt(),
                        )
                    },
            ) {
                Box(
                    contentAlignment = Alignment.Center,
                    modifier = Modifier
                        .size(30.dp)
                        .shadow(4.dp, RoundedCornerShape(10.dp))
                        .clip(RoundedCornerShape(10.dp))
                        .background(
                            if (scrollbarStyle == PlaylistScrollbarStyle.CUTE_CAT || scrollbarStyle == PlaylistScrollbarStyle.CAT_PAW) {
                                Color(0xFFFDF2F8)
                            } else Color.White
                        )
                        .border(1.2.dp, palette.accentBorder, RoundedCornerShape(10.dp)),
                ) {
                    Text(
                        text = activeLetter,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.ExtraBold,
                        color = palette.accent,
                    )
                }
            }
        }
    }
}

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
                // Hanging orange-white kitty
                drawOval(color = Color(0xFFFFF7ED), topLeft = Offset(5f * u, 9f * u), size = Size(14f * u, 11f * u))
                drawOval(color = Color(0xFFEA580C), topLeft = Offset(5f * u, 9f * u), size = Size(14f * u, 11f * u), style = Stroke(1f * u))
                val earL = Path().apply { moveTo(6f * u, 11f * u); lineTo(7f * u, 4.5f * u); lineTo(10.5f * u, 9f * u); close() }
                val earR = Path().apply { moveTo(18f * u, 11f * u); lineTo(17f * u, 4.5f * u); lineTo(13.5f * u, 9f * u); close() }
                drawPath(earL, color = Color(0xFFF9A8D4))
                drawPath(earR, color = Color(0xFFFDBA74))
                if (bonked) {
                    // > < eyes when bonked at top/bottom
                    drawLine(color = Color(0xFF0F172A), start = Offset(8f * u, 12.5f * u), end = Offset(10f * u, 14f * u), strokeWidth = 1.1f * u)
                    drawLine(color = Color(0xFF0F172A), start = Offset(10f * u, 14f * u), end = Offset(8f * u, 15.5f * u), strokeWidth = 1.1f * u)
                    drawLine(color = Color(0xFF0F172A), start = Offset(16f * u, 12.5f * u), end = Offset(14f * u, 14f * u), strokeWidth = 1.1f * u)
                    drawLine(color = Color(0xFF0F172A), start = Offset(14f * u, 14f * u), end = Offset(16f * u, 15.5f * u), strokeWidth = 1.1f * u)
                } else {
                    drawCircle(color = Color(0xFF0F172A), radius = 1.2f * u, center = Offset(9.2f * u, 14f * u))
                    drawCircle(color = Color(0xFF0F172A), radius = 1.2f * u, center = Offset(14.8f * u, 14f * u))
                }
                drawCircle(color = Color(0xFFF472B6), radius = 1.3f * u, center = Offset(7.2f * u, 16f * u))
                drawCircle(color = Color(0xFFF472B6), radius = 1.3f * u, center = Offset(16.8f * u, 16f * u))
            }

            PlaylistScrollbarStyle.YARN_ROLL -> {
                drawCircle(color = Color(0xFFFDE68A), radius = 8.5f * u, center = Offset(12f * u, 12f * u))
                drawCircle(color = Color(0xFFD97706), radius = 8.5f * u, center = Offset(12f * u, 12f * u), style = Stroke(1.2f * u))
                drawArc(color = Color(0xFFF472B6), startAngle = 25f, sweepAngle = 140f, useCenter = false, topLeft = Offset(5.5f * u, 5.5f * u), size = Size(13f * u, 13f * u), style = Stroke(1.2f * u, cap = StrokeCap.Round))
                drawArc(color = accent, startAngle = 195f, sweepAngle = 135f, useCenter = false, topLeft = Offset(5.5f * u, 5.5f * u), size = Size(13f * u, 13f * u), style = Stroke(1.2f * u, cap = StrokeCap.Round))
            }

            PlaylistScrollbarStyle.CAT_PAW -> {
                drawCircle(color = Color(0xFFFFF1F2), radius = 9f * u, center = Offset(12f * u, 12f * u))
                drawCircle(color = Color(0xFFF9A8D4), radius = 9f * u, center = Offset(12f * u, 12f * u), style = Stroke(1.1f * u))
                drawCircle(color = Color(0xFFF472B6), radius = 1.8f * u, center = Offset(7.5f * u, 8.5f * u))
                drawCircle(color = Color(0xFFF472B6), radius = 1.8f * u, center = Offset(11.8f * u, 6.8f * u))
                drawCircle(color = Color(0xFFF472B6), radius = 1.8f * u, center = Offset(16.2f * u, 8.5f * u))
                drawOval(color = Color(0xFFEC4899), topLeft = Offset(7.8f * u, 11.5f * u), size = Size(8.4f * u, 6.4f * u))
            }

            PlaylistScrollbarStyle.MUSIC_CLOUD -> {
                drawCircle(color = Color.White, radius = 5.5f * u, center = Offset(9f * u, 12.5f * u))
                drawCircle(color = Color.White, radius = 6.2f * u, center = Offset(13.5f * u, 10.5f * u))
                drawRoundRect(color = Color.White, topLeft = Offset(5f * u, 11.5f * u), size = Size(14f * u, 6.5f * u), cornerRadius = CornerRadius(3.2f * u, 3.2f * u))
                drawRoundRect(color = Color(0xFF38BDF8), topLeft = Offset(5f * u, 11.5f * u), size = Size(14f * u, 6.5f * u), cornerRadius = CornerRadius(3.2f * u, 3.2f * u), style = Stroke(1.1f * u))
                drawCircle(color = accent, radius = 1.4f * u, center = Offset(12f * u, 15.2f * u))
            }

            PlaylistScrollbarStyle.MARIO -> Unit
        }
    }
}
