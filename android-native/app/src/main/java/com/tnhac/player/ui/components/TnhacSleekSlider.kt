package com.tnhac.player.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.unit.dp

/**
 * Sleek custom slider matching web preview `.ttpod-range`:
 * 4dp rounded track, accent active fill, 14dp circular accent thumb with 2dp white border & soft shadow.
 */
@Composable
fun TnhacSleekSlider(
    value: Float,
    valueRange: ClosedFloatingPointRange<Float>,
    onValueChange: (Float) -> Unit,
    accentColor: Color,
    modifier: Modifier = Modifier,
    trackColor: Color = Color(0x1F0F172A),
    onValueChangeStart: (() -> Unit)? = null,
    onValueChangeFinished: (() -> Unit)? = null,
) {
    val span = (valueRange.endInclusive - valueRange.start).coerceAtLeast(0.0001f)
    val clamped = value.coerceIn(valueRange.start, valueRange.endInclusive)
    val fraction = ((clamped - valueRange.start) / span).coerceIn(0f, 1f)
    var isDragging by remember { mutableStateOf(false) }

    fun updateFromX(xPx: Float, widthPx: Float, thumbRadiusPx: Float) {
        val usable = (widthPx - thumbRadiusPx * 2f).coerceAtLeast(1f)
        val frac = ((xPx - thumbRadiusPx) / usable).coerceIn(0f, 1f)
        onValueChange(valueRange.start + frac * span)
    }

    Box(
        modifier = modifier
            .fillMaxWidth()
            .height(26.dp)
            .pointerInput(valueRange, onValueChange, onValueChangeStart, onValueChangeFinished) {
                val thumbR = 7.dp.toPx()
                detectTapGestures { offset ->
                    onValueChangeStart?.invoke()
                    updateFromX(offset.x, size.width.toFloat(), thumbR)
                    onValueChangeFinished?.invoke()
                }
            }
            .pointerInput(valueRange, onValueChange, onValueChangeStart, onValueChangeFinished) {
                val thumbR = 7.dp.toPx()
                detectHorizontalDragGestures(
                    onDragStart = { start ->
                        isDragging = true
                        onValueChangeStart?.invoke()
                        updateFromX(start.x, size.width.toFloat(), thumbR)
                    },
                    onHorizontalDrag = { change, _ ->
                        change.consume()
                        updateFromX(change.position.x, size.width.toFloat(), thumbR)
                    },
                    onDragEnd = {
                        isDragging = false
                        onValueChangeFinished?.invoke()
                    },
                    onDragCancel = {
                        isDragging = false
                        onValueChangeFinished?.invoke()
                    },
                )
            },
    ) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            val w = size.width
            val h = size.height
            val cy = h / 2f
            val trackH = 4.dp.toPx()
            val thumbBaseR = 7.dp.toPx()
            val thumbR = if (isDragging) 8.2.dp.toPx() else thumbBaseR
            val padX = thumbBaseR
            val usableW = (w - padX * 2f).coerceAtLeast(1f)
            val thumbX = padX + usableW * fraction

            // Full thin background track
            drawRoundRect(
                color = trackColor,
                topLeft = Offset(padX, cy - trackH / 2f),
                size = Size(usableW, trackH),
                cornerRadius = CornerRadius(trackH / 2f, trackH / 2f),
            )

            // Active accent fill
            val activeW = (thumbX - padX).coerceAtLeast(0f)
            if (activeW > 0.5f) {
                drawRoundRect(
                    color = accentColor,
                    topLeft = Offset(padX, cy - trackH / 2f),
                    size = Size(activeW, trackH),
                    cornerRadius = CornerRadius(trackH / 2f, trackH / 2f),
                )
            }

            // Soft colored drop shadow under thumb
            drawCircle(
                color = accentColor.copy(alpha = if (isDragging) 0.42f else 0.30f),
                radius = thumbR + 2.dp.toPx(),
                center = Offset(thumbX, cy + 1.dp.toPx()),
            )

            // Crisp accent circle thumb + 2dp pure white border
            drawCircle(
                color = accentColor,
                radius = thumbR,
                center = Offset(thumbX, cy),
            )
            drawCircle(
                color = Color.White,
                radius = thumbR,
                center = Offset(thumbX, cy),
                style = Stroke(width = 2.dp.toPx()),
            )
        }
    }
}
