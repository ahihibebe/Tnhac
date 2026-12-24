package com.tnhac.player.ui.components

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.EaseInOutSine
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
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
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChange
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.abs
import kotlin.math.hypot
import kotlin.math.roundToInt
import kotlin.random.Random

private enum class BubbleFaceState {
    IDLE,
    GRIMACE,
}

private enum class IdleMouthStyle {
    SMILE,
    CAT_W,
    LITTLE_O,
    WIDE_GRIN,
    SMIRK,
}

const val BUBBLE_MSG_TAP = "nhẹ tay thôi má"
const val BUBBLE_MSG_HOLD_DRAG = "tui đá đis giờ"

private val PaleYellowTop = Color(0xFFFFFAD6)
private val PaleYellowMid = Color(0xFFFFF1A8)
private val PaleYellowBottom = Color(0xFFFDE07A)
private val PaleYellowBorderTop = Color(0xFFFFFDF0)
private val PaleYellowBorderMid = Color(0xFFD6AE5A)
private val PaleYellowBorderBottom = Color(0xFF9E7B47)

private val CoffeeLight = Color(0xFF8D6E63)
private val CoffeeMid = Color(0xFF6D4C41)
private val CoffeeDark = Color(0xFF4E342E)
private val CoffeeAccentStrip = Color(0xCCFDE68A)

private val FaceInk = Color(0xFF3E2723)
private val FaceGlow = Color(0x2E6D4C41)

/**
 * Lightweight pale-yellow floating 3D face bubble wearing coffee-brown headphones,
 * rendered purely with Jetpack Compose + Canvas (fixed colors, independent of app theme).
 * - Horizontal rounded face with no drop shadow beneath, no pink cheeks, no animal ears.
 * - Idle: espresso-brown rounded-pill eyes, occasional single-eye wink, cycling mouths.
 * - Tap: does NOT skip tracks; morphs smoothly into a dialog box showing "nhẹ tay thôi má",
 *   then shrinks back into the face.
 * - Hold & drag: moves freely across the screen while showing "tui đá đis giờ" in the
 *   expanded dialog box, then shrinks back after release.
 */
@Composable
fun FloatingGlassBall(
    onNextTrack: () -> Unit = {},
    onReactionMessage: (String) -> Unit = {},
    modifier: Modifier = Modifier,
) {
    // Kept as optional parameters for caller compatibility; bubble handles reactions inline.
    @Suppress("UNUSED_EXPRESSION")
    onNextTrack
    @Suppress("UNUSED_EXPRESSION")
    onReactionMessage

    val density = LocalDensity.current
    val scope = rememberCoroutineScope()
    val ballSizeDp = 58.dp
    val dialogWidthDp = 152.dp
    val dialogHeightDp = 42.dp

    val idleTransition = rememberInfiniteTransition(label = "glassBallIdle")
    val idleBobDp by idleTransition.animateFloat(
        initialValue = -2.4f,
        targetValue = 2.4f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 2200, easing = EaseInOutSine),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "idleBob",
    )

    val mouthPulse by idleTransition.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 900, easing = EaseInOutSine),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "mouthPulse",
    )

    val squishX = remember { Animatable(1f) }
    val squishY = remember { Animatable(1f) }
    val leftBlink = remember { Animatable(0f) }  // 0f = open, 1f = closed
    val rightBlink = remember { Animatable(0f) } // 0f = open, 1f = closed

    var isPressing by remember { mutableStateOf(false) }
    var isDragging by remember { mutableStateOf(false) }
    var isHolding by remember { mutableStateOf(false) }
    var dialogText by remember { mutableStateOf<String?>(null) }
    var dialogDismissTicket by remember { mutableIntStateOf(0) }
    var dialogDismissDelayMs by remember { mutableStateOf(1900L) }
    var mouthStyleIndex by remember { mutableIntStateOf(0) }

    val isDialogOpen = dialogText != null

    // Auto-shrink dialog back to the cute face after tap or after releasing hold/drag.
    LaunchedEffect(dialogDismissTicket) {
        if (dialogDismissTicket == 0) return@LaunchedEffect
        val waitMs = dialogDismissDelayMs
        delay(waitMs)
        if (!isHolding && !isDragging && !isPressing) {
            dialogText = null
        }
    }

    // Gentle animated idle mouth cycling
    LaunchedEffect(Unit) {
        while (true) {
            delay(Random.nextLong(2200L, 3800L))
            if (!isPressing && !isDragging && !isHolding && !isDialogOpen) {
                mouthStyleIndex = (mouthStyleIndex + 1) % IdleMouthStyle.entries.size
            }
        }
    }

    // Natural random blink & occasional single-eye wink
    LaunchedEffect(Unit) {
        while (true) {
            delay(Random.nextLong(1900L, 3900L))
            if (!isPressing && !isDragging && !isHolding && !isDialogOpen) {
                val roll = Random.nextFloat()
                when {
                    roll < 0.36f -> {
                        launch {
                            leftBlink.animateTo(1f, tween(80))
                            delay(340L)
                            leftBlink.animateTo(0f, tween(110))
                        }
                        mouthStyleIndex = (mouthStyleIndex + 1) % IdleMouthStyle.entries.size
                        delay(520L)
                    }
                    roll < 0.72f -> {
                        launch {
                            rightBlink.animateTo(1f, tween(80))
                            delay(340L)
                            rightBlink.animateTo(0f, tween(110))
                        }
                        mouthStyleIndex = (mouthStyleIndex + 1) % IdleMouthStyle.entries.size
                        delay(520L)
                    }
                    else -> {
                        launch { leftBlink.animateTo(1f, tween(68)) }
                        rightBlink.animateTo(1f, tween(68))
                        launch { leftBlink.animateTo(0f, tween(92)) }
                        rightBlink.animateTo(0f, tween(92))
                        if (Random.nextFloat() < 0.30f && !isPressing && !isHolding && !isDialogOpen) {
                            delay(100L)
                            launch { leftBlink.animateTo(1f, tween(64)) }
                            rightBlink.animateTo(1f, tween(64))
                            launch { leftBlink.animateTo(0f, tween(88)) }
                            rightBlink.animateTo(0f, tween(88))
                        }
                    }
                }
            }
        }
    }

    val morphProgress by animateFloatAsState(
        targetValue = if (isDialogOpen) 1f else 0f,
        animationSpec = spring(dampingRatio = 0.70f, stiffness = 360f),
        label = "bubbleMorphProgress",
    )

    val animatedWidthDp by animateDpAsState(
        targetValue = if (isDialogOpen) dialogWidthDp else ballSizeDp,
        animationSpec = spring(dampingRatio = 0.72f, stiffness = 380f),
        label = "bubbleDialogWidth",
    )

    val animatedHeightDp by animateDpAsState(
        targetValue = if (isDialogOpen) dialogHeightDp else ballSizeDp,
        animationSpec = spring(dampingRatio = 0.72f, stiffness = 380f),
        label = "bubbleDialogHeight",
    )

    val holdScale by animateFloatAsState(
        targetValue = when {
            isDialogOpen -> 1f
            isPressing || isDragging -> 1.08f
            else -> 1f
        },
        animationSpec = spring(dampingRatio = 0.56f, stiffness = 420f),
        label = "bubbleHoldScale",
    )

    fun triggerJellyPop(intensity: Float = 0.85f) {
        val sx = 1f + 0.14f * intensity
        val sy = 1f - 0.12f * intensity
        scope.launch {
            squishX.snapTo(sx.coerceIn(0.84f, 1.22f))
            squishX.animateTo(1f, spring(dampingRatio = 0.42f, stiffness = 420f))
        }
        scope.launch {
            squishY.snapTo(sy.coerceIn(0.84f, 1.22f))
            squishY.animateTo(1f, spring(dampingRatio = 0.42f, stiffness = 420f))
        }
    }

    BoxWithConstraints(modifier = modifier.fillMaxSize()) {
        val ballPx = with(density) { ballSizeDp.toPx() }
        val padSidePx = with(density) { 8.dp.toPx() }
        val padTopPx = with(density) { 74.dp.toPx() }
        val padBottomPx = with(density) { 142.dp.toPx() }
        val containerW = constraints.maxWidth.toFloat()

        val minX = padSidePx
        val maxX = (containerW - ballPx - padSidePx).coerceAtLeast(minX)
        val minY = padTopPx.coerceAtMost((constraints.maxHeight.toFloat() - ballPx).coerceAtLeast(0f))
        val maxY = (constraints.maxHeight.toFloat() - ballPx - padBottomPx).coerceAtLeast(minY)

        var initialized by remember { mutableStateOf(false) }
        var posX by remember { mutableFloatStateOf(0f) }
        var posY by remember { mutableFloatStateOf(0f) }

        LaunchedEffect(maxX, maxY) {
            if (!initialized && constraints.maxWidth > 0 && constraints.maxHeight > 0) {
                posX = maxX - with(density) { 4.dp.toPx() }
                posY = (minY + (maxY - minY) * 0.56f).coerceIn(minY, maxY)
                initialized = true
            } else if (initialized) {
                posX = posX.coerceIn(minX, maxX)
                posY = posY.coerceIn(minY, maxY)
            }
        }

        if (initialized) {
            val bobPx = if (!isDragging && !isPressing && !isHolding && !isDialogOpen) {
                with(density) { idleBobDp.dp.toPx() }
            } else {
                0f
            }

            val curWidthPx = with(density) { animatedWidthDp.toPx() }
            val curHeightPx = with(density) { animatedHeightDp.toPx() }

            // Anchor expansion to the ball's center, then clamp horizontally inside the screen
            // so the expanded dialog box never clips off the left or right edge.
            val ballCenterX = posX + ballPx * 0.5f
            val ballCenterY = posY + ballPx * 0.5f
            val drawMaxX = (containerW - curWidthPx - padSidePx).coerceAtLeast(padSidePx)
            val drawX = (ballCenterX - curWidthPx * 0.5f).coerceIn(padSidePx, drawMaxX)
            val drawY = ballCenterY - curHeightPx * 0.5f + bobPx

            val faceState = if (isHolding || isDragging) BubbleFaceState.GRIMACE else BubbleFaceState.IDLE
            val faceAlpha = (1f - morphProgress * 2.0f).coerceIn(0f, 1f)
            val textAlpha = ((morphProgress - 0.30f) / 0.55f).coerceIn(0f, 1f)

            Box(
                contentAlignment = Alignment.Center,
                modifier = Modifier
                    .offset {
                        IntOffset(
                            drawX.roundToInt(),
                            drawY.roundToInt(),
                        )
                    }
                    .size(width = animatedWidthDp, height = animatedHeightDp)
                    .graphicsLayer {
                        val sX = 1f + (squishX.value - 1f) * (1f - morphProgress * 0.65f)
                        val sY = 1f + (squishY.value - 1f) * (1f - morphProgress * 0.65f)
                        scaleX = sX * holdScale
                        scaleY = sY * holdScale
                    }
                    .pointerInput(minX, maxX, minY, maxY) {
                        val touchSlop = viewConfiguration.touchSlop
                        awaitEachGesture {
                            val down = awaitFirstDown(requireUnconsumed = false)
                            var moved = 0f
                            isPressing = true
                            isDragging = false
                            isHolding = false

                            var triggeredHold = false
                            val holdJob: Job = scope.launch {
                                delay(220L)
                                if (isPressing && !isDragging) {
                                    triggeredHold = true
                                    isHolding = true
                                    dialogText = BUBBLE_MSG_HOLD_DRAG
                                }
                            }

                            var dragged = false
                            while (true) {
                                val event = awaitPointerEvent()
                                val change = event.changes.firstOrNull { it.id == down.id } ?: break
                                if (!change.pressed) {
                                    break
                                }
                                val delta = change.positionChange()
                                moved += hypot(delta.x, delta.y)
                                if (moved > touchSlop) {
                                    dragged = true
                                    isDragging = true
                                    isHolding = true
                                    holdJob.cancel()
                                    dialogText = BUBBLE_MSG_HOLD_DRAG
                                    posX = (posX + delta.x).coerceIn(minX, maxX)
                                    posY = (posY + delta.y).coerceIn(minY, maxY)
                                    change.consume()
                                }
                            }

                            holdJob.cancel()
                            isPressing = false
                            isDragging = false
                            isHolding = false

                            if (dragged || triggeredHold) {
                                // Released after hold or drag-move: keep "tui đá đis giờ" visible briefly, then shrink back.
                                dialogText = BUBBLE_MSG_HOLD_DRAG
                                dialogDismissDelayMs = 680L
                                dialogDismissTicket += 1
                                triggerJellyPop(intensity = 0.6f)
                            } else {
                                // Quick tap: morph bubble into dialog box showing "nhẹ tay thôi má" (NO track skipping!)
                                mouthStyleIndex = (mouthStyleIndex + 1) % IdleMouthStyle.entries.size
                                dialogText = BUBBLE_MSG_TAP
                                dialogDismissDelayMs = 1900L
                                dialogDismissTicket += 1
                                triggerJellyPop(intensity = 0.9f)
                            }
                        }
                    },
            ) {
                Canvas(modifier = Modifier.fillMaxSize()) {
                    val cx = size.width / 2f
                    val cy = size.height / 2f

                    // Base horizontal rounded face size interpolated into the full dialog box size
                    val closedFaceW = ballPx * 0.70f
                    val closedFaceH = ballPx * 0.58f
                    val drawFaceW = closedFaceW + (size.width - 2.dp.toPx() - closedFaceW) * morphProgress
                    val drawFaceH = closedFaceH + (size.height - 2.dp.toPx() - closedFaceH) * morphProgress
                    val bodyCy = cy + (ballPx * 0.06f) * (1f - morphProgress)
                    val faceTopLeft = Offset(cx - drawFaceW * 0.5f, bodyCy - drawFaceH * 0.5f)
                    val cornerFrac = 0.48f - 0.14f * morphProgress
                    val faceCorner = CornerRadius(drawFaceH * cornerFrac, drawFaceH * cornerFrac)

                    // 1) Coffee-brown over-ear headphone headband arch (fades smoothly while morphing into dialog)
                    if (faceAlpha > 0.02f) {
                        drawHeadphoneBand(
                            cx = cx,
                            cy = bodyCy,
                            faceW = drawFaceW,
                            faceH = drawFaceH,
                            alpha = faceAlpha,
                        )
                    }

                    // 2) Soft pale-yellow horizontal rounded body (no drop shadow beneath, fixed color)
                    drawRoundRect(
                        brush = Brush.verticalGradient(
                            colors = listOf(
                                PaleYellowTop,
                                PaleYellowMid,
                                PaleYellowBottom,
                            ),
                            startY = faceTopLeft.y,
                            endY = faceTopLeft.y + drawFaceH,
                        ),
                        topLeft = faceTopLeft,
                        size = Size(drawFaceW, drawFaceH),
                        cornerRadius = faceCorner,
                    )

                    // 3) Delicate cream satin top highlight
                    drawRoundRect(
                        brush = Brush.verticalGradient(
                            colors = listOf(
                                Color.White.copy(alpha = 0.48f),
                                Color.Transparent,
                            ),
                            startY = faceTopLeft.y + 1.dp.toPx(),
                            endY = faceTopLeft.y + drawFaceH * 0.48f,
                        ),
                        topLeft = Offset(faceTopLeft.x + drawFaceW * 0.08f, faceTopLeft.y + 2.dp.toPx()),
                        size = Size(drawFaceW * 0.84f, drawFaceH * 0.40f),
                        cornerRadius = CornerRadius(drawFaceH * 0.32f, drawFaceH * 0.32f),
                    )

                    // 4) Edge bevel (transitions softly to a crisp coffee-brown frame when expanded as a dialog box)
                    drawRoundRect(
                        brush = Brush.linearGradient(
                            colors = listOf(
                                lerpColor(PaleYellowBorderTop, CoffeeLight, morphProgress * 0.72f),
                                lerpColor(PaleYellowBorderMid, CoffeeMid, morphProgress * 0.85f),
                                lerpColor(PaleYellowBorderBottom, CoffeeDark, morphProgress * 0.88f),
                            ),
                            start = faceTopLeft,
                            end = Offset(faceTopLeft.x + drawFaceW, faceTopLeft.y + drawFaceH),
                        ),
                        topLeft = faceTopLeft,
                        size = Size(drawFaceW, drawFaceH),
                        cornerRadius = faceCorner,
                        style = Stroke(width = (1.4f + 0.45f * morphProgress).dp.toPx()),
                    )

                    // 5) Coffee-brown cushioned earcups + cute espresso face expressions
                    if (faceAlpha > 0.02f) {
                        drawHeadphoneCups(
                            cx = cx,
                            cy = bodyCy,
                            faceW = drawFaceW,
                            faceH = drawFaceH,
                            alpha = faceAlpha,
                        )

                        drawZoloFace(
                            cx = cx,
                            cy = bodyCy + drawFaceH * 0.01f,
                            faceW = drawFaceW,
                            faceH = drawFaceH,
                            faceState = faceState,
                            leftBlink = leftBlink.value,
                            rightBlink = rightBlink.value,
                            mouthStyle = IdleMouthStyle.entries[mouthStyleIndex],
                            mouthPulse = mouthPulse,
                            alpha = faceAlpha,
                        )
                    }
                }

                // Dialog message text faded in cleanly once bubble expands
                val currentText = dialogText
                if (currentText != null && textAlpha > 0.02f) {
                    Text(
                        text = currentText,
                        color = FaceInk,
                        fontSize = 12.5.sp,
                        fontWeight = FontWeight.Bold,
                        maxLines = 1,
                        softWrap = false,
                        overflow = TextOverflow.Clip,
                        modifier = Modifier
                            .padding(horizontal = 12.dp)
                            .graphicsLayer { alpha = textAlpha },
                    )
                }
            }
        }
    }
}

private fun lerpColor(start: Color, stop: Color, fraction: Float): Color {
    val t = fraction.coerceIn(0f, 1f)
    return Color(
        red = start.red + (stop.red - start.red) * t,
        green = start.green + (stop.green - start.green) * t,
        blue = start.blue + (stop.blue - start.blue) * t,
        alpha = start.alpha + (stop.alpha - start.alpha) * t,
    )
}

private fun DrawScope.drawHeadphoneBand(
    cx: Float,
    cy: Float,
    faceW: Float,
    faceH: Float,
    alpha: Float,
) {
    val spanX = faceW * 0.54f
    val archStartY = cy + faceH * 0.02f
    val archTopY = cy - faceH * 0.86f
    val bandWidth = 4.4.dp.toPx()

    val bandPath = Path().apply {
        moveTo(cx - spanX, archStartY)
        cubicTo(
            cx - spanX, archTopY + faceH * 0.06f,
            cx + spanX, archTopY + faceH * 0.06f,
            cx + spanX, archStartY,
        )
    }
    // Outer coffee-brown headband arch
    drawPath(
        path = bandPath,
        brush = Brush.verticalGradient(
            colors = listOf(
                CoffeeLight.copy(alpha = alpha),
                CoffeeMid.copy(alpha = alpha),
                CoffeeDark.copy(alpha = alpha),
            ),
            startY = archTopY,
            endY = archStartY,
        ),
        style = Stroke(width = bandWidth, cap = StrokeCap.Round),
    )
    // Soft latte cushion highlight along the upper curve
    val shinePath = Path().apply {
        moveTo(cx - spanX * 0.62f, archTopY + faceH * 0.34f)
        quadraticTo(cx, archTopY + faceH * 0.14f, cx + spanX * 0.62f, archTopY + faceH * 0.34f)
    }
    drawPath(
        path = shinePath,
        color = Color(0xFFFFF3C4).copy(alpha = 0.42f * alpha),
        style = Stroke(width = 1.2.dp.toPx(), cap = StrokeCap.Round),
    )
}

private fun DrawScope.drawHeadphoneCups(
    cx: Float,
    cy: Float,
    faceW: Float,
    faceH: Float,
    alpha: Float,
) {
    val cupW = faceW * 0.175f
    val cupH = faceH * 0.48f
    val cupY = cy - cupH * 0.48f
    val cupCorner = CornerRadius(cupW * 0.56f, cupW * 0.56f)

    for (dir in listOf(-1f, 1f)) {
        val cupLeft = if (dir < 0f) cx - faceW * 0.5f - cupW * 0.78f else cx + faceW * 0.5f - cupW * 0.22f
        val cupTopLeft = Offset(cupLeft, cupY)

        // Coffee-brown earcup shell
        drawRoundRect(
            brush = Brush.verticalGradient(
                colors = listOf(
                    CoffeeLight.copy(alpha = alpha),
                    CoffeeMid.copy(alpha = alpha),
                    CoffeeDark.copy(alpha = alpha),
                ),
                startY = cupY,
                endY = cupY + cupH,
            ),
            topLeft = cupTopLeft,
            size = Size(cupW, cupH),
            cornerRadius = cupCorner,
        )
        // Warm highlight bevel rim
        drawRoundRect(
            color = Color(0xFFFFF3C4).copy(alpha = 0.38f * alpha),
            topLeft = cupTopLeft,
            size = Size(cupW, cupH),
            cornerRadius = cupCorner,
            style = Stroke(width = 1.0.dp.toPx()),
        )
        // Subtle cream-amber accent strip on the earcup
        val stripX = if (dir < 0f) cupLeft + cupW * 0.30f else cupLeft + cupW * 0.70f
        drawLine(
            color = CoffeeAccentStrip.copy(alpha = CoffeeAccentStrip.alpha * alpha),
            start = Offset(stripX, cupY + cupH * 0.28f),
            end = Offset(stripX, cupY + cupH * 0.72f),
            strokeWidth = 1.4.dp.toPx(),
            cap = StrokeCap.Round,
        )
    }
}

private fun DrawScope.drawZoloFace(
    cx: Float,
    cy: Float,
    faceW: Float,
    faceH: Float,
    faceState: BubbleFaceState,
    leftBlink: Float,
    rightBlink: Float,
    mouthStyle: IdleMouthStyle,
    mouthPulse: Float,
    alpha: Float,
) {
    val ink = FaceInk.copy(alpha = alpha)
    val glow = FaceGlow.copy(alpha = FaceGlow.alpha * alpha)
    val eyeOffsetX = faceW * 0.23f
    val eyeY = cy - faceH * 0.11f
    val mouthY = cy + faceH * 0.22f
    val strokeW = (faceW * 0.072f).coerceAtLeast(1.8f)

    when (faceState) {
        BubbleFaceState.IDLE -> {
            val pillW = faceW * 0.165f
            val pillH = faceH * 0.33f
            drawZoloEye(cx - eyeOffsetX, eyeY, pillW, pillH, leftBlink, ink, glow, strokeW)
            drawZoloEye(cx + eyeOffsetX, eyeY, pillW, pillH, rightBlink, ink, glow, strokeW)
            drawAnimatedIdleMouth(
                cx = cx,
                mouthY = mouthY,
                faceW = faceW,
                faceH = faceH,
                style = mouthStyle,
                pulse = mouthPulse,
                core = ink,
                glow = glow,
                strokeW = strokeW,
            )
        }

        BubbleFaceState.GRIMACE -> {
            val spanX = faceW * 0.098f
            val halfH = faceH * 0.11f
            val leftEye = Path().apply {
                moveTo(cx - eyeOffsetX - spanX, eyeY - halfH)
                lineTo(cx - eyeOffsetX + spanX * 0.7f, eyeY)
                lineTo(cx - eyeOffsetX - spanX, eyeY + halfH)
            }
            val rightEye = Path().apply {
                moveTo(cx + eyeOffsetX + spanX, eyeY - halfH)
                lineTo(cx + eyeOffsetX - spanX * 0.7f, eyeY)
                lineTo(cx + eyeOffsetX + spanX, eyeY + halfH)
            }
            drawPath(leftEye, glow, style = Stroke(strokeW * 1.7f, cap = StrokeCap.Round, join = StrokeJoin.Round))
            drawPath(rightEye, glow, style = Stroke(strokeW * 1.7f, cap = StrokeCap.Round, join = StrokeJoin.Round))
            drawPath(leftEye, ink, style = Stroke(strokeW * 0.98f, cap = StrokeCap.Round, join = StrokeJoin.Round))
            drawPath(rightEye, ink, style = Stroke(strokeW * 0.98f, cap = StrokeCap.Round, join = StrokeJoin.Round))

            val mw = faceW * 0.22f
            val mouth = Path().apply {
                moveTo(cx - mw, mouthY + faceH * 0.04f)
                quadraticTo(cx - mw * 0.5f, mouthY - faceH * 0.09f, cx, mouthY + faceH * 0.04f)
                quadraticTo(cx + mw * 0.5f, mouthY + faceH * 0.16f, cx + mw, mouthY)
            }
            drawPath(mouth, glow, style = Stroke(strokeW * 1.7f, cap = StrokeCap.Round, join = StrokeJoin.Round))
            drawPath(mouth, ink, style = Stroke(strokeW * 0.92f, cap = StrokeCap.Round, join = StrokeJoin.Round))
        }
    }
}

private fun DrawScope.drawAnimatedIdleMouth(
    cx: Float,
    mouthY: Float,
    faceW: Float,
    faceH: Float,
    style: IdleMouthStyle,
    pulse: Float,
    core: Color,
    glow: Color,
    strokeW: Float,
) {
    val sway = (pulse - 0.5f) * 2f
    when (style) {
        IdleMouthStyle.SMILE -> {
            val mw = faceW * (0.17f + sway * 0.015f)
            val depth = faceH * (0.16f + sway * 0.025f)
            val path = Path().apply {
                moveTo(cx - mw, mouthY - faceH * 0.02f)
                quadraticTo(cx, mouthY + depth, cx + mw, mouthY - faceH * 0.02f)
            }
            drawPath(path, glow, style = Stroke(strokeW * 1.6f, cap = StrokeCap.Round, join = StrokeJoin.Round))
            drawPath(path, core, style = Stroke(strokeW * 0.92f, cap = StrokeCap.Round, join = StrokeJoin.Round))
        }
        IdleMouthStyle.CAT_W -> {
            val mw = faceW * 0.19f
            val dip = faceH * (0.11f + abs(sway) * 0.025f)
            val path = Path().apply {
                moveTo(cx - mw, mouthY - faceH * 0.01f)
                quadraticTo(cx - mw * 0.5f, mouthY + dip, cx, mouthY - faceH * 0.01f)
                quadraticTo(cx + mw * 0.5f, mouthY + dip, cx + mw, mouthY - faceH * 0.01f)
            }
            drawPath(path, glow, style = Stroke(strokeW * 1.6f, cap = StrokeCap.Round, join = StrokeJoin.Round))
            drawPath(path, core, style = Stroke(strokeW * 0.88f, cap = StrokeCap.Round, join = StrokeJoin.Round))
        }
        IdleMouthStyle.LITTLE_O -> {
            val rx = faceW * (0.078f + sway * 0.010f)
            val ry = faceH * (0.088f + sway * 0.016f)
            drawOval(
                color = glow,
                topLeft = Offset(cx - rx * 1.18f, mouthY - ry * 0.72f),
                size = Size(rx * 2.36f, ry * 2.15f),
                style = Stroke(width = strokeW * 1.5f),
            )
            drawOval(
                color = core,
                topLeft = Offset(cx - rx, mouthY - ry * 0.58f),
                size = Size(rx * 2f, ry * 1.86f),
                style = Stroke(width = strokeW * 0.86f),
            )
        }
        IdleMouthStyle.WIDE_GRIN -> {
            val mw = faceW * (0.21f + sway * 0.015f)
            val depth = faceH * (0.19f + abs(sway) * 0.02f)
            val path = Path().apply {
                moveTo(cx - mw, mouthY - faceH * 0.03f)
                quadraticTo(cx, mouthY + depth, cx + mw, mouthY - faceH * 0.03f)
                close()
            }
            drawPath(path, glow, style = Stroke(strokeW * 1.5f, cap = StrokeCap.Round, join = StrokeJoin.Round))
            drawPath(path, core, style = Stroke(strokeW * 0.82f, cap = StrokeCap.Round, join = StrokeJoin.Round))
        }
        IdleMouthStyle.SMIRK -> {
            val mw = faceW * 0.17f
            val lift = faceH * (0.06f + sway * 0.02f)
            val path = Path().apply {
                moveTo(cx - mw, mouthY + faceH * 0.03f)
                quadraticTo(cx + mw * 0.15f, mouthY + faceH * 0.11f, cx + mw, mouthY - lift)
            }
            drawPath(path, glow, style = Stroke(strokeW * 1.6f, cap = StrokeCap.Round, join = StrokeJoin.Round))
            drawPath(path, core, style = Stroke(strokeW * 0.92f, cap = StrokeCap.Round, join = StrokeJoin.Round))
        }
    }
}

private fun DrawScope.drawZoloEye(
    cx: Float,
    cy: Float,
    pillW: Float,
    pillH: Float,
    blink: Float,
    core: Color,
    glow: Color,
    strokeW: Float,
) {
    if (blink < 0.72f) {
        val h = (pillH * (1f - blink * 0.85f)).coerceAtLeast(strokeW)
        val cr = CornerRadius(pillW * 0.5f, pillW * 0.5f)
        drawRoundRect(
            color = glow,
            topLeft = Offset(cx - pillW * 0.58f, cy - h * 0.56f),
            size = Size(pillW * 1.16f, h * 1.12f),
            cornerRadius = cr,
        )
        drawRoundRect(
            color = core,
            topLeft = Offset(cx - pillW * 0.5f, cy - h * 0.5f),
            size = Size(pillW, h),
            cornerRadius = cr,
        )
    } else {
        val winkPath = Path().apply {
            moveTo(cx - pillW * 0.56f, cy + pillH * 0.05f)
            quadraticTo(cx, cy - pillH * 0.30f, cx + pillW * 0.56f, cy + pillH * 0.05f)
        }
        drawPath(winkPath, glow, style = Stroke(strokeW * 1.7f, cap = StrokeCap.Round))
        drawPath(winkPath, core, style = Stroke(strokeW * 0.95f, cap = StrokeCap.Round))
    }
}
