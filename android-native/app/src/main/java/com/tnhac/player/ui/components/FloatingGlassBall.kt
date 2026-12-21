package com.tnhac.player.ui.components

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.EaseInOutSine
import androidx.compose.animation.core.RepeatMode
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
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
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
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChange
import androidx.compose.ui.input.pointer.util.VelocityTracker
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import com.tnhac.player.ui.theme.LocalTnhacPalette
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.random.Random

private enum class BubbleFaceState {
    IDLE,
    PRESSED,
    POPPING,
}

/**
 * Lightweight interactive 3D floating bubble drawn purely with Jetpack Compose + Canvas.
 * - Idle: cute round eyes, smiling mouth, and natural random auto-blinking.
 * - Hold/Press: inflates smoothly (~1.25x), wide/squinted playful eyes, open "O" mouth & pink tongue.
 * - Popping (release after strong hold or 2-3 quick taps): quick scrunched grimacing face + elastic bounce.
 */
@Composable
fun FloatingGlassBall(
    onNextTrack: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val palette = LocalTnhacPalette.current
    val density = LocalDensity.current
    val scope = rememberCoroutineScope()
    val ballSizeDp = 56.dp

    val idleTransition = rememberInfiniteTransition(label = "glassBallIdle")
    val idleBobDp by idleTransition.animateFloat(
        initialValue = -2.8f,
        targetValue = 2.8f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 2200, easing = EaseInOutSine),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "idleBob",
    )

    val squishX = remember { Animatable(1f) }
    val squishY = remember { Animatable(1f) }
    val glowPulse = remember { Animatable(0f) }
    val blinkProgress = remember { Animatable(0f) } // 0f = open, 1f = closed

    var isPressing by remember { mutableStateOf(false) }
    var isDragging by remember { mutableStateOf(false) }
    var isPopping by remember { mutableStateOf(false) }
    var popTicket by remember { mutableIntStateOf(0) }
    var holdVariant by remember { mutableIntStateOf(0) } // 0 = wide eyes, 1 = playful squint

    // Natural occasional auto-blinking when idle
    LaunchedEffect(Unit) {
        while (true) {
            delay(Random.nextLong(2200L, 4600L))
            if (!isPressing && !isPopping) {
                blinkProgress.animateTo(1f, tween(durationMillis = 70))
                blinkProgress.animateTo(0f, tween(durationMillis = 95))
                if (Random.nextFloat() < 0.28f && !isPressing && !isPopping) {
                    delay(110L)
                    blinkProgress.animateTo(1f, tween(durationMillis = 65))
                    blinkProgress.animateTo(0f, tween(durationMillis = 90))
                }
            }
        }
    }

    // Brief grimacing face timer for POPPING state
    LaunchedEffect(popTicket) {
        if (popTicket == 0) return@LaunchedEffect
        isPopping = true
        delay(620L)
        isPopping = false
    }

    val faceState = when {
        isPopping -> BubbleFaceState.POPPING
        isPressing && !isDragging -> BubbleFaceState.PRESSED
        else -> BubbleFaceState.IDLE
    }

    val holdScale by animateFloatAsState(
        targetValue = if (isPressing && !isDragging) 1.25f else 1f,
        animationSpec = spring(dampingRatio = 0.48f, stiffness = 460f),
        label = "bubbleHoldScale",
    )

    fun triggerJellyPop(horizontalImpact: Boolean = false, intensity: Float = 1f) {
        val sx = if (horizontalImpact) 1f - 0.24f * intensity else 1f + 0.26f * intensity
        val sy = if (horizontalImpact) 1f + 0.24f * intensity else 1f - 0.22f * intensity
        scope.launch {
            squishX.snapTo(sx.coerceIn(0.68f, 1.38f))
            squishX.animateTo(1f, spring(dampingRatio = 0.34f, stiffness = 420f))
        }
        scope.launch {
            squishY.snapTo(sy.coerceIn(0.68f, 1.38f))
            squishY.animateTo(1f, spring(dampingRatio = 0.34f, stiffness = 420f))
        }
        scope.launch {
            glowPulse.snapTo(1f)
            glowPulse.animateTo(0f, tween(durationMillis = 520))
        }
    }

    BoxWithConstraints(modifier = modifier.fillMaxSize()) {
        val ballPx = with(density) { ballSizeDp.toPx() }
        val padSidePx = with(density) { 10.dp.toPx() }
        val padTopPx = with(density) { 78.dp.toPx() }
        val padBottomPx = with(density) { 142.dp.toPx() }

        val minX = padSidePx
        val maxX = (constraints.maxWidth.toFloat() - ballPx - padSidePx).coerceAtLeast(minX)
        val minY = padTopPx.coerceAtMost((constraints.maxHeight.toFloat() - ballPx).coerceAtLeast(0f))
        val maxY = (constraints.maxHeight.toFloat() - ballPx - padBottomPx).coerceAtLeast(minY)

        var initialized by remember { mutableStateOf(false) }
        var posX by remember { mutableFloatStateOf(0f) }
        var posY by remember { mutableFloatStateOf(0f) }
        var velX by remember { mutableFloatStateOf(0f) }
        var velY by remember { mutableFloatStateOf(0f) }
        var bounceTicket by remember { mutableIntStateOf(0) }
        var lastTapMs by remember { mutableLongStateOf(0L) }
        var rapidTapCount by remember { mutableIntStateOf(0) }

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

        // Elastic wall-ricochet physics loop (runs only while ball has velocity)
        LaunchedEffect(bounceTicket) {
            if (bounceTicket == 0) return@LaunchedEffect
            var lastNanos = 0L
            while (!isDragging && !isPressing) {
                val now = withFrameNanos { it }
                if (lastNanos == 0L) {
                    lastNanos = now
                    continue
                }
                val dt = ((now - lastNanos) / 1_000_000_000f).coerceIn(0.001f, 0.032f)
                lastNanos = now

                posX += velX * dt
                posY += velY * dt

                var hitX = false
                var hitY = false
                if (posX < minX) {
                    posX = minX
                    velX = abs(velX) * 0.84f
                    hitX = true
                } else if (posX > maxX) {
                    posX = maxX
                    velX = -abs(velX) * 0.84f
                    hitX = true
                }
                if (posY < minY) {
                    posY = minY
                    velY = abs(velY) * 0.84f
                    hitY = true
                } else if (posY > maxY) {
                    posY = maxY
                    velY = -abs(velY) * 0.84f
                    hitY = true
                }

                if (hitX || hitY) {
                    val impactSpeed = hypot(velX, velY)
                    val strength = (impactSpeed / 1200f).coerceIn(0.32f, 1.0f)
                    triggerJellyPop(horizontalImpact = hitX && !hitY, intensity = strength)
                }

                val drag = 0.976.pow(dt * 60.0).toFloat()
                velX *= drag
                velY *= drag

                if (hypot(velX, velY) < 28f) {
                    velX = 0f
                    velY = 0f
                    break
                }
            }
        }

        if (initialized) {
            val bobPx = if (!isDragging && !isPressing && hypot(velX, velY) < 30f) {
                with(density) { idleBobDp.dp.toPx() }
            } else {
                0f
            }

            Box(
                contentAlignment = Alignment.Center,
                modifier = Modifier
                    .offset {
                        IntOffset(
                            posX.roundToInt(),
                            (posY + bobPx).roundToInt(),
                        )
                    }
                    .size(ballSizeDp)
                    .graphicsLayer {
                        scaleX = squishX.value * holdScale
                        scaleY = squishY.value * holdScale
                    }
                    .pointerInput(minX, maxX, minY, maxY) {
                        val touchSlop = viewConfiguration.touchSlop
                        awaitEachGesture {
                            val down = awaitFirstDown(requireUnconsumed = false)
                            val downTime = down.uptimeMillis
                            var moved = 0f
                            val vt = VelocityTracker()
                            vt.addPosition(downTime, down.position)
                            isPressing = true
                            isDragging = false
                            holdVariant = (holdVariant + 1) % 2
                            velX = 0f
                            velY = 0f

                            var upTime = downTime
                            var dragged = false
                            while (true) {
                                val event = awaitPointerEvent()
                                val change = event.changes.firstOrNull { it.id == down.id } ?: break
                                if (!change.pressed) {
                                    upTime = change.uptimeMillis
                                    break
                                }
                                val delta = change.positionChange()
                                moved += hypot(delta.x, delta.y)
                                if (moved > touchSlop) {
                                    dragged = true
                                    isDragging = true
                                    posX = (posX + delta.x).coerceIn(minX, maxX)
                                    posY = (posY + delta.y).coerceIn(minY, maxY)
                                    vt.addPosition(change.uptimeMillis, Offset(posX, posY))
                                    change.consume()
                                }
                            }
                            val heldMs = upTime - downTime
                            isPressing = false
                            isDragging = false

                            if (!dragged) {
                                // Track rapid taps (2-3 times) & strong holds for POPPING grimace face
                                if (upTime - lastTapMs <= 750L) {
                                    rapidTapCount += 1
                                } else {
                                    rapidTapCount = 1
                                }
                                lastTapMs = upTime

                                val shouldGrimace = heldMs >= 300L || rapidTapCount >= 2
                                if (shouldGrimace) {
                                    popTicket += 1
                                    if (rapidTapCount >= 3) rapidTapCount = 0
                                }

                                // Elastic bounce around screen + skip to next track
                                val angle = Random.nextFloat() * (2f * PI.toFloat())
                                val speed = if (heldMs >= 300L) {
                                    1350f + Random.nextFloat() * 480f
                                } else {
                                    1150f + Random.nextFloat() * 460f
                                }
                                val dirX = if (posX > (minX + maxX) * 0.5f) {
                                    -abs(cos(angle)).coerceAtLeast(0.55f)
                                } else {
                                    abs(cos(angle)).coerceAtLeast(0.55f)
                                }
                                val dirY = if (sin(angle) >= 0f) {
                                    abs(sin(angle)).coerceAtLeast(0.42f)
                                } else {
                                    -abs(sin(angle)).coerceAtLeast(0.42f)
                                }
                                val norm = hypot(dirX, dirY).coerceAtLeast(0.01f)
                                velX = (dirX / norm) * speed
                                velY = (dirY / norm) * speed
                                triggerJellyPop(
                                    horizontalImpact = false,
                                    intensity = if (shouldGrimace) 1.22f else 1.0f,
                                )
                                bounceTicket++
                                onNextTrack()
                            } else {
                                // Flick release: keep momentum and ricochet gently
                                val v = vt.calculateVelocity()
                                val speed = hypot(v.x, v.y)
                                if (speed > 120f && upTime > 0L) {
                                    velX = v.x.coerceIn(-2200f, 2200f)
                                    velY = v.y.coerceIn(-2200f, 2200f)
                                    triggerJellyPop(
                                        horizontalImpact = abs(velX) > abs(velY),
                                        intensity = (speed / 1400f).coerceIn(0.5f, 1.05f),
                                    )
                                    if (speed > 1000f) {
                                        popTicket += 1
                                    }
                                    bounceTicket++
                                }
                            }
                        }
                    },
            ) {
                Canvas(modifier = Modifier.fillMaxSize()) {
                    val cx = size.width / 2f
                    val cy = size.height / 2f
                    val r = size.minDimension * 0.43f
                    val glow = glowPulse.value
                    val blink = blinkProgress.value

                    // Soft floating drop shadow beneath the sphere
                    drawOval(
                        brush = Brush.radialGradient(
                            colors = listOf(Color(0x380F172A), Color.Transparent),
                            center = Offset(cx, cy + r * 0.94f),
                            radius = r * 0.92f,
                        ),
                        topLeft = Offset(cx - r * 0.84f, cy + r * 0.60f),
                        size = Size(r * 1.68f, r * 0.58f),
                    )

                    // Subtle outer theme aura (brightens when pressed or popping)
                    val auraBoost = when (faceState) {
                        BubbleFaceState.POPPING -> 0.28f
                        BubbleFaceState.PRESSED -> 0.18f
                        BubbleFaceState.IDLE -> 0f
                    }
                    drawCircle(
                        brush = Brush.radialGradient(
                            colors = listOf(
                                palette.accent.copy(alpha = 0.20f + glow * 0.24f + auraBoost),
                                Color.Transparent,
                            ),
                            center = Offset(cx, cy),
                            radius = r * 1.24f,
                        ),
                        radius = r * 1.24f,
                        center = Offset(cx, cy),
                    )

                    // Popping burst ring wave (lightweight stroke circle)
                    if (glow > 0.05f && faceState == BubbleFaceState.POPPING) {
                        val ringRadius = r * (1.04f + (1f - glow) * 0.44f)
                        drawCircle(
                            color = palette.accentBorder.copy(alpha = glow * 0.65f),
                            radius = ringRadius,
                            center = Offset(cx, cy),
                            style = Stroke(width = 2.dp.toPx() * glow + 0.5f),
                        )
                    }

                    // Glossy translucent 3D soap/crystal bubble body
                    drawCircle(
                        brush = Brush.radialGradient(
                            colors = listOf(
                                Color.White.copy(alpha = 0.90f),
                                Color.White.copy(alpha = 0.56f),
                                palette.accent.copy(alpha = 0.20f + glow * 0.10f),
                                Color(0xFF475569).copy(alpha = 0.18f),
                            ),
                            center = Offset(cx - r * 0.30f, cy - r * 0.32f),
                            radius = r * 1.38f,
                        ),
                        radius = r,
                        center = Offset(cx, cy),
                    )

                    // Soft bottom-right internal caustic glow
                    drawCircle(
                        brush = Brush.radialGradient(
                            colors = listOf(
                                Color.White.copy(alpha = 0.50f),
                                palette.accentBorder.copy(alpha = 0.26f),
                                Color.Transparent,
                            ),
                            center = Offset(cx + r * 0.34f, cy + r * 0.42f),
                            radius = r * 0.56f,
                        ),
                        radius = r * 0.56f,
                        center = Offset(cx + r * 0.28f, cy + r * 0.36f),
                    )

                    // Expressive cute face inside the bubble
                    drawBubbleFace(
                        cx = cx,
                        cy = cy,
                        r = r,
                        faceState = faceState,
                        blink = blink,
                        holdVariant = holdVariant,
                    )

                    // Curved glossy top-left specular highlight oval
                    rotate(degrees = -28f, pivot = Offset(cx - r * 0.32f, cy - r * 0.48f)) {
                        drawOval(
                            brush = Brush.verticalGradient(
                                colors = listOf(
                                    Color.White.copy(alpha = 0.92f),
                                    Color.White.copy(alpha = 0.18f),
                                ),
                            ),
                            topLeft = Offset(cx - r * 0.60f, cy - r * 0.63f),
                            size = Size(r * 0.58f, r * 0.26f),
                        )
                    }

                    // Pinpoint sparkle dot
                    drawCircle(
                        color = Color.White.copy(alpha = 0.90f),
                        radius = r * 0.068f,
                        center = Offset(cx - r * 0.01f, cy - r * 0.66f),
                    )

                    // 3D beveled bubble rim stroke
                    drawCircle(
                        brush = Brush.linearGradient(
                            colors = listOf(
                                Color.White.copy(alpha = 0.98f),
                                palette.accentBorder.copy(alpha = 0.78f),
                                Color(0xFF334155).copy(alpha = 0.34f),
                            ),
                            start = Offset(cx - r, cy - r),
                            end = Offset(cx + r, cy + r),
                        ),
                        radius = r,
                        center = Offset(cx, cy),
                        style = Stroke(width = 1.6.dp.toPx()),
                    )
                }
            }
        }
    }
}

private fun DrawScope.drawBubbleFace(
    cx: Float,
    cy: Float,
    r: Float,
    faceState: BubbleFaceState,
    blink: Float,
    holdVariant: Int,
) {
    val ink = Color(0xFF1E293B)
    val blush = Color(0x66FB7185)
    val eyeOffsetX = r * 0.32f
    val eyeY = cy - r * 0.04f
    val mouthY = cy + r * 0.24f
    val strokeW = (r * 0.082f).coerceAtLeast(1.8f)

    // Rosy soft cheeks
    val cheekAlpha = if (faceState == BubbleFaceState.PRESSED) 0.58f else 0.40f
    drawOval(
        color = blush.copy(alpha = cheekAlpha),
        topLeft = Offset(cx - eyeOffsetX - r * 0.22f, cy + r * 0.10f),
        size = Size(r * 0.26f, r * 0.14f),
    )
    drawOval(
        color = blush.copy(alpha = cheekAlpha),
        topLeft = Offset(cx + eyeOffsetX - r * 0.04f, cy + r * 0.10f),
        size = Size(r * 0.26f, r * 0.14f),
    )

    when (faceState) {
        BubbleFaceState.IDLE -> {
            val openFactor = (1f - blink * 0.90f).coerceIn(0.10f, 1f)
            val eyeR = r * 0.125f
            val eyeH = eyeR * 2f * openFactor

            if (openFactor > 0.28f) {
                // Cute round glossy eyes
                drawOval(
                    color = ink,
                    topLeft = Offset(cx - eyeOffsetX - eyeR, eyeY - eyeH * 0.5f),
                    size = Size(eyeR * 2f, eyeH),
                )
                drawOval(
                    color = ink,
                    topLeft = Offset(cx + eyeOffsetX - eyeR, eyeY - eyeH * 0.5f),
                    size = Size(eyeR * 2f, eyeH),
                )
                // Tiny eye twinkle highlights
                drawCircle(
                    color = Color.White,
                    radius = eyeR * 0.38f,
                    center = Offset(cx - eyeOffsetX - eyeR * 0.26f, eyeY - eyeH * 0.18f),
                )
                drawCircle(
                    color = Color.White,
                    radius = eyeR * 0.38f,
                    center = Offset(cx + eyeOffsetX - eyeR * 0.26f, eyeY - eyeH * 0.18f),
                )
            } else {
                // Closed blinking arcs
                drawLine(
                    color = ink,
                    start = Offset(cx - eyeOffsetX - eyeR, eyeY),
                    end = Offset(cx - eyeOffsetX + eyeR, eyeY),
                    strokeWidth = strokeW,
                    cap = StrokeCap.Round,
                )
                drawLine(
                    color = ink,
                    start = Offset(cx + eyeOffsetX - eyeR, eyeY),
                    end = Offset(cx + eyeOffsetX + eyeR, eyeY),
                    strokeWidth = strokeW,
                    cap = StrokeCap.Round,
                )
            }

            // Gentle smiling curve
            val smile = Path().apply {
                moveTo(cx - r * 0.19f, mouthY - r * 0.03f)
                quadraticTo(cx, mouthY + r * 0.16f, cx + r * 0.19f, mouthY - r * 0.03f)
            }
            drawPath(
                path = smile,
                color = ink,
                style = Stroke(width = strokeW * 0.92f, cap = StrokeCap.Round, join = StrokeJoin.Round),
            )
        }

        BubbleFaceState.PRESSED -> {
            if (holdVariant == 0) {
                // Wide surprised playful eyes
                val eyeRx = r * 0.145f
                val eyeRy = r * 0.165f
                drawOval(
                    color = ink,
                    topLeft = Offset(cx - eyeOffsetX - eyeRx, eyeY - eyeRy),
                    size = Size(eyeRx * 2f, eyeRy * 2f),
                )
                drawOval(
                    color = ink,
                    topLeft = Offset(cx + eyeOffsetX - eyeRx, eyeY - eyeRy),
                    size = Size(eyeRx * 2f, eyeRy * 2f),
                )
                // Twin sparkling highlights
                drawCircle(
                    color = Color.White,
                    radius = eyeRx * 0.42f,
                    center = Offset(cx - eyeOffsetX - eyeRx * 0.25f, eyeY - eyeRy * 0.30f),
                )
                drawCircle(
                    color = Color.White,
                    radius = eyeRx * 0.42f,
                    center = Offset(cx + eyeOffsetX - eyeRx * 0.25f, eyeY - eyeRy * 0.30f),
                )
                drawCircle(
                    color = Color.White.copy(alpha = 0.85f),
                    radius = eyeRx * 0.18f,
                    center = Offset(cx - eyeOffsetX + eyeRx * 0.30f, eyeY + eyeRy * 0.26f),
                )
                drawCircle(
                    color = Color.White.copy(alpha = 0.85f),
                    radius = eyeRx * 0.18f,
                    center = Offset(cx + eyeOffsetX + eyeRx * 0.30f, eyeY + eyeRy * 0.26f),
                )
            } else {
                // Cheeky squinted happy arcs (^ ^)
                val leftSquint = Path().apply {
                    moveTo(cx - eyeOffsetX - r * 0.14f, eyeY + r * 0.04f)
                    quadraticTo(cx - eyeOffsetX, eyeY - r * 0.15f, cx - eyeOffsetX + r * 0.14f, eyeY + r * 0.04f)
                }
                val rightSquint = Path().apply {
                    moveTo(cx + eyeOffsetX - r * 0.14f, eyeY + r * 0.04f)
                    quadraticTo(cx + eyeOffsetX, eyeY - r * 0.15f, cx + eyeOffsetX + r * 0.14f, eyeY + r * 0.04f)
                }
                drawPath(leftSquint, ink, style = Stroke(width = strokeW * 1.05f, cap = StrokeCap.Round))
                drawPath(rightSquint, ink, style = Stroke(width = strokeW * 1.05f, cap = StrokeCap.Round))
            }

            // Open "O" mouth
            val mouthRx = r * 0.15f
            val mouthRy = r * 0.17f
            val mouthCy = mouthY + r * 0.04f
            drawOval(
                color = Color(0xFF881337),
                topLeft = Offset(cx - mouthRx, mouthCy - mouthRy),
                size = Size(mouthRx * 2f, mouthRy * 2f),
            )
            // Cheeky sticking-out pink tongue on lower edge
            val tongue = Path().apply {
                moveTo(cx - mouthRx * 0.45f, mouthCy + mouthRy * 0.22f)
                cubicTo(
                    cx - mouthRx * 0.42f, mouthCy + mouthRy * 1.48f,
                    cx + mouthRx * 0.92f, mouthCy + mouthRy * 1.45f,
                    cx + mouthRx * 0.72f, mouthCy + mouthRy * 0.18f,
                )
                close()
            }
            drawPath(path = tongue, color = Color(0xFFFB7185))
            drawOval(
                color = Color(0xFFFDA4AF),
                topLeft = Offset(cx - mouthRx * 0.10f, mouthCy + mouthRy * 0.48f),
                size = Size(mouthRx * 0.56f, mouthRy * 0.42f),
            )
            drawPath(
                path = tongue,
                color = Color(0xFFBE123C),
                style = Stroke(width = strokeW * 0.45f, cap = StrokeCap.Round, join = StrokeJoin.Round),
            )
            // Crisp outline around upper O mouth rim
            drawOval(
                color = ink,
                topLeft = Offset(cx - mouthRx, mouthCy - mouthRy),
                size = Size(mouthRx * 2f, mouthRy * 2f),
                style = Stroke(width = strokeW * 0.55f),
            )
        }

        BubbleFaceState.POPPING -> {
            // Scrunched "> <" grimacing eyes
            val eSpan = r * 0.135f
            val eHalfH = r * 0.115f
            val leftEye = Path().apply {
                moveTo(cx - eyeOffsetX - eSpan, eyeY - eHalfH)
                lineTo(cx - eyeOffsetX + eSpan * 0.65f, eyeY)
                lineTo(cx - eyeOffsetX - eSpan, eyeY + eHalfH)
            }
            val rightEye = Path().apply {
                moveTo(cx + eyeOffsetX + eSpan, eyeY - eHalfH)
                lineTo(cx + eyeOffsetX - eSpan * 0.65f, eyeY)
                lineTo(cx + eyeOffsetX + eSpan, eyeY + eHalfH)
            }
            drawPath(
                path = leftEye,
                color = ink,
                style = Stroke(width = strokeW * 1.1f, cap = StrokeCap.Round, join = StrokeJoin.Round),
            )
            drawPath(
                path = rightEye,
                color = ink,
                style = Stroke(width = strokeW * 1.1f, cap = StrokeCap.Round, join = StrokeJoin.Round),
            )

            // Scrunched wavy grimacing mouth
            val wavyMouth = Path().apply {
                val mw = r * 0.25f
                val my = mouthY + r * 0.04f
                moveTo(cx - mw, my + r * 0.04f)
                quadraticTo(cx - mw * 0.5f, my - r * 0.09f, cx, my + r * 0.04f)
                quadraticTo(cx + mw * 0.5f, my + r * 0.15f, cx + mw, my - r * 0.01f)
            }
            drawPath(
                path = wavyMouth,
                color = ink,
                style = Stroke(width = strokeW * 1.0f, cap = StrokeCap.Round, join = StrokeJoin.Round),
            )
        }
    }
}
