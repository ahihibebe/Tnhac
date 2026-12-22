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
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChange
import androidx.compose.ui.input.pointer.util.VelocityTracker
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import com.tnhac.player.ui.theme.LocalTnhacPalette
import kotlinx.coroutines.Job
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
    HOLD_DIZZY,
    MULTI_TAP_GRIMACE,
}

const val BUBBLE_MSG_HOLD = "đá dỡ mông bây giờ  (¬‿¬)"
const val BUBBLE_MSG_MULTI_TAP = "Nhẹ tay thôi má (＞﹏＜)"

/**
 * Lightweight 3D floating track-skip bubble rendered purely with Jetpack Compose + Canvas.
 * Styled after the Anker Zolo A1695 smart-display emoji face inside a glossy eared bubble:
 * - Idle: glowing rounded-pill eyes, bold smile, occasional single-eye wink & long playful tongue.
 * - Hold: spins continuously, inflates (~1.24x), dizzy spiral eyes + wavy grimace + orbiting stars,
 *   and triggers header marquee message.
 * - Multi-tap: quick scrunched "> <" grimacing face + sweat drop + header marquee message.
 */
@Composable
fun FloatingGlassBall(
    onNextTrack: () -> Unit,
    onReactionMessage: (String) -> Unit = {},
    modifier: Modifier = Modifier,
) {
    val palette = LocalTnhacPalette.current
    val density = LocalDensity.current
    val scope = rememberCoroutineScope()
    val ballSizeDp = 62.dp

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
    val spinDeg = remember { Animatable(0f) }
    val glowPulse = remember { Animatable(0f) }
    val leftBlink = remember { Animatable(0f) }  // 0f = open, 1f = closed
    val rightBlink = remember { Animatable(0f) } // 0f = open, 1f = closed
    val tongueAmount = remember { Animatable(0f) } // 0f = tucked, 1f = long tongue out

    var isPressing by remember { mutableStateOf(false) }
    var isDragging by remember { mutableStateOf(false) }
    var isHoldDizzy by remember { mutableStateOf(false) }
    var isDizzyRecover by remember { mutableStateOf(false) }
    var isMultiTapGrimace by remember { mutableStateOf(false) }
    var dizzyRecoverTicket by remember { mutableIntStateOf(0) }
    var grimaceTicket by remember { mutableIntStateOf(0) }
    var tongueTicket by remember { mutableIntStateOf(0) }
    var dizzyOrbitRad by remember { mutableFloatStateOf(0f) }

    // Natural random blink & playful single-eye wink ("lâu lâu chớp 1 mắt") + occasional long tongue
    LaunchedEffect(Unit) {
        while (true) {
            delay(Random.nextLong(1800L, 3800L))
            if (!isPressing && !isHoldDizzy && !isDizzyRecover && !isMultiTapGrimace) {
                val roll = Random.nextFloat()
                when {
                    roll < 0.36f -> {
                        // Left eye wink + occasional long tongue sticking out
                        val showTongue = Random.nextFloat() < 0.65f
                        launch {
                            leftBlink.animateTo(1f, tween(80))
                            delay(340L)
                            leftBlink.animateTo(0f, tween(110))
                        }
                        if (showTongue) {
                            tongueTicket += 1
                        }
                        delay(520L)
                    }
                    roll < 0.72f -> {
                        // Right eye wink + occasional long tongue sticking out
                        val showTongue = Random.nextFloat() < 0.65f
                        launch {
                            rightBlink.animateTo(1f, tween(80))
                            delay(340L)
                            rightBlink.animateTo(0f, tween(110))
                        }
                        if (showTongue) {
                            tongueTicket += 1
                        }
                        delay(520L)
                    }
                    else -> {
                        // Both eyes quick blink (sometimes cute double blink)
                        launch { leftBlink.animateTo(1f, tween(68)) }
                        rightBlink.animateTo(1f, tween(68))
                        launch { leftBlink.animateTo(0f, tween(92)) }
                        rightBlink.animateTo(0f, tween(92))
                        if (Random.nextFloat() < 0.30f && !isPressing && !isHoldDizzy) {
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

    // Playful long pink tongue animation ("lưỡi thè dài")
    LaunchedEffect(tongueTicket) {
        if (tongueTicket == 0) return@LaunchedEffect
        tongueAmount.animateTo(1f, spring(dampingRatio = 0.45f, stiffness = 420f))
        delay(980L)
        tongueAmount.animateTo(0f, tween(180))
    }

    // Brief dizzy recovery after releasing a spin-hold
    LaunchedEffect(dizzyRecoverTicket) {
        if (dizzyRecoverTicket == 0) return@LaunchedEffect
        isDizzyRecover = true
        delay(900L)
        isDizzyRecover = false
    }

    // Multi-tap grimace hold timer
    LaunchedEffect(grimaceTicket) {
        if (grimaceTicket == 0) return@LaunchedEffect
        isMultiTapGrimace = true
        delay(1050L)
        isMultiTapGrimace = false
    }

    // Continuous spin + orbiting dizzy stars while holding in place or recovering
    LaunchedEffect(isHoldDizzy, isDizzyRecover) {
        if (isHoldDizzy) {
            var lastNanos = 0L
            while (isHoldDizzy) {
                val now = withFrameNanos { it }
                if (lastNanos == 0L) {
                    lastNanos = now
                    continue
                }
                val dt = ((now - lastNanos) / 1_000_000_000f).coerceIn(0.001f, 0.032f)
                lastNanos = now
                spinDeg.snapTo(spinDeg.value + 540f * dt)
                dizzyOrbitRad = (dizzyOrbitRad + 7.2f * dt) % (2f * PI.toFloat())
            }
        } else {
            // Smoothly unwind back upright to nearest 0° multiple
            val rem = spinDeg.value % 360f
            val target = when {
                rem > 180f -> spinDeg.value + (360f - rem)
                rem < -180f -> spinDeg.value - (360f + rem)
                else -> spinDeg.value - rem
            }
            launch {
                spinDeg.animateTo(target, spring(dampingRatio = 0.56f, stiffness = 260f))
                spinDeg.snapTo(0f)
            }
            if (isDizzyRecover) {
                var lastNanos = 0L
                while (isDizzyRecover) {
                    val now = withFrameNanos { it }
                    if (lastNanos == 0L) {
                        lastNanos = now
                        continue
                    }
                    val dt = ((now - lastNanos) / 1_000_000_000f).coerceIn(0.001f, 0.032f)
                    lastNanos = now
                    dizzyOrbitRad = (dizzyOrbitRad + 5.6f * dt) % (2f * PI.toFloat())
                }
            }
        }
    }

    val faceState = when {
        isHoldDizzy || isDizzyRecover -> BubbleFaceState.HOLD_DIZZY
        isMultiTapGrimace -> BubbleFaceState.MULTI_TAP_GRIMACE
        else -> BubbleFaceState.IDLE
    }

    val holdScale by animateFloatAsState(
        targetValue = when {
            isHoldDizzy -> 1.24f
            isPressing && !isDragging -> 1.14f
            else -> 1f
        },
        animationSpec = spring(dampingRatio = 0.48f, stiffness = 440f),
        label = "bubbleHoldScale",
    )

    fun triggerJellyPop(horizontalImpact: Boolean = false, intensity: Float = 1f) {
        val sx = if (horizontalImpact) 1f - 0.22f * intensity else 1f + 0.24f * intensity
        val sy = if (horizontalImpact) 1f + 0.22f * intensity else 1f - 0.20f * intensity
        scope.launch {
            squishX.snapTo(sx.coerceIn(0.70f, 1.36f))
            squishX.animateTo(1f, spring(dampingRatio = 0.34f, stiffness = 420f))
        }
        scope.launch {
            squishY.snapTo(sy.coerceIn(0.70f, 1.36f))
            squishY.animateTo(1f, spring(dampingRatio = 0.34f, stiffness = 420f))
        }
        scope.launch {
            glowPulse.snapTo(1f)
            glowPulse.animateTo(0f, tween(durationMillis = 520))
        }
    }

    BoxWithConstraints(modifier = modifier.fillMaxSize()) {
        val ballPx = with(density) { ballSizeDp.toPx() }
        val padSidePx = with(density) { 8.dp.toPx() }
        val padTopPx = with(density) { 74.dp.toPx() }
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
            val bobPx = if (!isDragging && !isPressing && !isHoldDizzy && hypot(velX, velY) < 30f) {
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
                        rotationZ = spinDeg.value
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
                            velX = 0f
                            velY = 0f

                            // Start spinning dizzy easter egg if held in place >= 250ms
                            var triggeredHold = false
                            val holdJob: Job = scope.launch {
                                delay(250L)
                                if (isPressing && !isDragging) {
                                    triggeredHold = true
                                    isHoldDizzy = true
                                    isDizzyRecover = false
                                    onReactionMessage(BUBBLE_MSG_HOLD)
                                }
                            }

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
                                    holdJob.cancel()
                                    if (isHoldDizzy) {
                                        isHoldDizzy = false
                                    }
                                    posX = (posX + delta.x).coerceIn(minX, maxX)
                                    posY = (posY + delta.y).coerceIn(minY, maxY)
                                    vt.addPosition(change.uptimeMillis, Offset(posX, posY))
                                    change.consume()
                                }
                            }
                            holdJob.cancel()
                            val heldMs = upTime - downTime
                            isPressing = false
                            isDragging = false

                            if (triggeredHold && !dragged) {
                                // Released from dizzy spin-hold: unwind & recover briefly with dizzy face
                                isHoldDizzy = false
                                dizzyRecoverTicket += 1
                                triggerJellyPop(horizontalImpact = false, intensity = 1.15f)
                            } else if (!dragged) {
                                isHoldDizzy = false
                                // Rapid multi-tap detection ("Nhẹ tay thôi má (＞﹏＜)")
                                if (upTime - lastTapMs <= 850L) {
                                    rapidTapCount += 1
                                } else {
                                    rapidTapCount = 1
                                }
                                lastTapMs = upTime

                                if (rapidTapCount >= 2) {
                                    grimaceTicket += 1
                                    onReactionMessage(BUBBLE_MSG_MULTI_TAP)
                                    if (rapidTapCount >= 4) rapidTapCount = 0
                                } else {
                                    // Single playful tap sticks out long pink tongue!
                                    tongueTicket += 1
                                }

                                // Elastic bounce around screen + skip to next track
                                val angle = Random.nextFloat() * (2f * PI.toFloat())
                                val speed = 1150f + Random.nextFloat() * 460f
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
                                    intensity = if (rapidTapCount >= 2) 1.2f else 1.0f,
                                )
                                bounceTicket++
                                if (heldMs < 480L) {
                                    onNextTrack()
                                }
                            } else {
                                isHoldDizzy = false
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
                                    if (speed > 1100f) {
                                        dizzyRecoverTicket += 1
                                    }
                                    bounceTicket++
                                }
                            }
                        }
                    },
            ) {
                Canvas(modifier = Modifier.fillMaxSize()) {
                    val cx = size.width / 2f
                    val cy = size.height * 0.55f
                    val r = size.minDimension * 0.365f
                    val glow = glowPulse.value
                    val tongue = tongueAmount.value

                    // 1) Soft floating drop shadow beneath the sphere
                    drawOval(
                        brush = Brush.radialGradient(
                            colors = listOf(Color(0x420F172A), Color.Transparent),
                            center = Offset(cx, cy + r * 0.96f),
                            radius = r * 0.94f,
                        ),
                        topLeft = Offset(cx - r * 0.86f, cy + r * 0.60f),
                        size = Size(r * 1.72f, r * 0.58f),
                    )

                    // 2) Subtle outer theme aura
                    val auraBoost = when (faceState) {
                        BubbleFaceState.HOLD_DIZZY -> 0.28f
                        BubbleFaceState.MULTI_TAP_GRIMACE -> 0.22f
                        BubbleFaceState.IDLE -> 0f
                    }
                    drawCircle(
                        brush = Brush.radialGradient(
                            colors = listOf(
                                palette.accent.copy(alpha = 0.20f + glow * 0.22f + auraBoost),
                                Color.Transparent,
                            ),
                            center = Offset(cx, cy),
                            radius = r * 1.32f,
                        ),
                        radius = r * 1.32f,
                        center = Offset(cx, cy),
                    )

                    // 3) Burst shockwave ring when multi-tapped or dizzy
                    if (glow > 0.05f && faceState != BubbleFaceState.IDLE) {
                        val ringRadius = r * (1.06f + (1f - glow) * 0.48f)
                        drawCircle(
                            color = palette.accentBorder.copy(alpha = glow * 0.68f),
                            radius = ringRadius,
                            center = Offset(cx, cy),
                            style = Stroke(width = 2.dp.toPx() * glow + 0.6f),
                        )
                    }

                    // 4) Cute rounded cat/bear ears fused behind the top of the bubble
                    drawCuteBubbleEars(
                        cx = cx,
                        cy = cy,
                        r = r,
                        accentBorder = palette.accentBorder,
                    )

                    // 5) Glossy 3D outer glass bubble shell
                    drawCircle(
                        brush = Brush.radialGradient(
                            colors = listOf(
                                Color.White.copy(alpha = 0.96f),
                                Color.White.copy(alpha = 0.72f),
                                palette.accent.copy(alpha = 0.26f + glow * 0.12f),
                                Color(0xFF334155).copy(alpha = 0.26f),
                            ),
                            center = Offset(cx - r * 0.30f, cy - r * 0.34f),
                            radius = r * 1.40f,
                        ),
                        radius = r,
                        center = Offset(cx, cy),
                    )

                    // 6) Sleek Anker Zolo A1695 dark OLED smart-display face visor
                    val visorW = r * 1.56f
                    val visorH = r * 1.24f
                    val visorTopLeft = Offset(cx - visorW * 0.5f, cy - visorH * 0.48f)
                    val visorCorner = CornerRadius(visorH * 0.46f, visorH * 0.46f)
                    drawRoundRect(
                        brush = Brush.verticalGradient(
                            colors = listOf(Color(0xFF0F172A), Color(0xFF020617)),
                            startY = visorTopLeft.y,
                            endY = visorTopLeft.y + visorH,
                        ),
                        topLeft = visorTopLeft,
                        size = Size(visorW, visorH),
                        cornerRadius = visorCorner,
                    )
                    // Subtle inner visor glow bevel
                    drawRoundRect(
                        color = Color(0xFF38BDF8).copy(alpha = if (faceState == BubbleFaceState.HOLD_DIZZY) 0.55f else 0.30f),
                        topLeft = visorTopLeft,
                        size = Size(visorW, visorH),
                        cornerRadius = visorCorner,
                        style = Stroke(width = 1.1.dp.toPx()),
                    )

                    // 7) Iconic Anker Zolo A1695 glowing facial expressions
                    drawZoloFace(
                        cx = cx,
                        cy = cy + r * 0.02f,
                        visorW = visorW,
                        visorH = visorH,
                        faceState = faceState,
                        leftBlink = leftBlink.value,
                        rightBlink = rightBlink.value,
                        tongueAmount = tongue,
                        dizzyPhase = dizzyOrbitRad,
                    )

                    // 8) Curved glossy glass highlight across top-left of the bubble
                    rotate(degrees = -28f, pivot = Offset(cx - r * 0.32f, cy - r * 0.52f)) {
                        drawOval(
                            brush = Brush.verticalGradient(
                                colors = listOf(
                                    Color.White.copy(alpha = 0.85f),
                                    Color.White.copy(alpha = 0.08f),
                                ),
                            ),
                            topLeft = Offset(cx - r * 0.58f, cy - r * 0.67f),
                            size = Size(r * 0.54f, r * 0.22f),
                        )
                    }

                    // 9) Outer 3D beveled crystal rim stroke
                    drawCircle(
                        brush = Brush.linearGradient(
                            colors = listOf(
                                Color.White.copy(alpha = 0.98f),
                                palette.accentBorder.copy(alpha = 0.82f),
                                Color(0xFF334155).copy(alpha = 0.36f),
                            ),
                            start = Offset(cx - r, cy - r),
                            end = Offset(cx + r, cy + r),
                        ),
                        radius = r,
                        center = Offset(cx, cy),
                        style = Stroke(width = 1.6.dp.toPx()),
                    )

                    // 10) Orbiting yellow/cyan dizzy stars above ears during HOLD_DIZZY
                    if (faceState == BubbleFaceState.HOLD_DIZZY) {
                        drawDizzyStars(
                            cx = cx,
                            cy = cy - r * 1.06f,
                            orbitRx = r * 0.86f,
                            orbitRy = r * 0.26f,
                            phase = dizzyOrbitRad,
                        )
                    }
                }
            }
        }
    }
}

private fun DrawScope.drawCuteBubbleEars(
    cx: Float,
    cy: Float,
    r: Float,
    accentBorder: Color,
) {
    val earOffsets = listOf(-1f, 1f)
    for (dir in earOffsets) {
        val baseX = cx + dir * r * 0.52f
        val baseY = cy - r * 0.72f
        rotate(degrees = dir * 24f, pivot = Offset(baseX, baseY)) {
            val earPath = Path().apply {
                moveTo(baseX - r * 0.26f, baseY + r * 0.20f)
                quadraticTo(baseX - r * 0.20f, baseY - r * 0.44f, baseX, baseY - r * 0.48f)
                quadraticTo(baseX + r * 0.20f, baseY - r * 0.44f, baseX + r * 0.26f, baseY + r * 0.20f)
                close()
            }
            drawPath(
                path = earPath,
                brush = Brush.verticalGradient(
                    colors = listOf(Color.White, Color(0xFFF1F5F9)),
                    startY = baseY - r * 0.48f,
                    endY = baseY + r * 0.20f,
                ),
            )
            drawPath(
                path = earPath,
                color = accentBorder.copy(alpha = 0.75f),
                style = Stroke(width = 1.4.dp.toPx(), join = StrokeJoin.Round, cap = StrokeCap.Round),
            )
            // Soft pink inner ear hollow
            val innerEar = Path().apply {
                moveTo(baseX - r * 0.13f, baseY + r * 0.08f)
                quadraticTo(baseX - r * 0.10f, baseY - r * 0.28f, baseX, baseY - r * 0.30f)
                quadraticTo(baseX + r * 0.10f, baseY - r * 0.28f, baseX + r * 0.13f, baseY + r * 0.08f)
                close()
            }
            drawPath(
                path = innerEar,
                brush = Brush.verticalGradient(
                    colors = listOf(Color(0xFFFDA4AF), Color(0xFFFB7185)),
                    startY = baseY - r * 0.30f,
                    endY = baseY + r * 0.08f,
                ),
            )
        }
    }
}

private fun DrawScope.drawZoloFace(
    cx: Float,
    cy: Float,
    visorW: Float,
    visorH: Float,
    faceState: BubbleFaceState,
    leftBlink: Float,
    rightBlink: Float,
    tongueAmount: Float,
    dizzyPhase: Float,
) {
    val ledCore = Color(0xFFE0F2FE)  // Crisp ice-white LED face like Anker Zolo A1695
    val ledGlow = Color(0x6638BDF8)  // Soft cyan smart-display bloom
    val cheekColor = Color(0x88FB7185)
    val eyeOffsetX = visorW * 0.23f
    val eyeY = cy - visorH * 0.10f
    val mouthY = cy + visorH * 0.22f
    val strokeW = (visorW * 0.072f).coerceAtLeast(1.8f)

    // Cute glowing rosy cheeks
    drawOval(
        color = cheekColor,
        topLeft = Offset(cx - eyeOffsetX - visorW * 0.15f, cy + visorH * 0.07f),
        size = Size(visorW * 0.16f, visorH * 0.11f),
    )
    drawOval(
        color = cheekColor,
        topLeft = Offset(cx + eyeOffsetX - visorW * 0.01f, cy + visorH * 0.07f),
        size = Size(visorW * 0.16f, visorH * 0.11f),
    )

    when (faceState) {
        BubbleFaceState.IDLE -> {
            // Left & right chunky rounded vertical-pill LED eyes (independent blink/wink!)
            val pillW = visorW * 0.18f
            val pillH = visorH * 0.34f
            drawZoloEye(cx - eyeOffsetX, eyeY, pillW, pillH, leftBlink, ledCore, ledGlow, strokeW)
            drawZoloEye(cx + eyeOffsetX, eyeY, pillW, pillH, rightBlink, ledCore, ledGlow, strokeW)

            // Bold rounded smile mouth
            val smileW = visorW * 0.18f
            val smilePath = Path().apply {
                moveTo(cx - smileW, mouthY - visorH * 0.02f)
                quadraticTo(cx, mouthY + visorH * 0.18f, cx + smileW, mouthY - visorH * 0.02f)
            }
            drawPath(
                path = smilePath,
                color = ledGlow,
                style = Stroke(width = strokeW * 1.9f, cap = StrokeCap.Round, join = StrokeJoin.Round),
            )
            drawPath(
                path = smilePath,
                color = ledCore,
                style = Stroke(width = strokeW * 0.95f, cap = StrokeCap.Round, join = StrokeJoin.Round),
            )

            // Playful EXTRA-LONG pink tongue sticking out ("lưỡi thè dài")
            if (tongueAmount > 0.04f) {
                val tW = visorW * 0.15f
                val tLen = visorH * 0.48f * tongueAmount
                val tStartY = mouthY + visorH * 0.05f
                val tonguePath = Path().apply {
                    moveTo(cx - tW * 0.52f, tStartY)
                    lineTo(cx - tW * 0.46f, tStartY + tLen * 0.68f)
                    cubicTo(
                        cx - tW * 0.42f, tStartY + tLen * 1.15f,
                        cx + tW * 0.42f, tStartY + tLen * 1.15f,
                        cx + tW * 0.46f, tStartY + tLen * 0.68f,
                    )
                    lineTo(cx + tW * 0.52f, tStartY)
                    close()
                }
                drawPath(
                    path = tonguePath,
                    brush = Brush.verticalGradient(
                        colors = listOf(Color(0xFFFDA4AF), Color(0xFFFB7185), Color(0xFFF43F5E)),
                        startY = tStartY,
                        endY = tStartY + tLen,
                    ),
                )
                drawPath(
                    path = tonguePath,
                    color = Color(0xFFBE123C),
                    style = Stroke(width = (strokeW * 0.40f).coerceAtLeast(1f), join = StrokeJoin.Round),
                )
                // Center glossy tongue crease
                drawLine(
                    color = Color(0xFFE11D48).copy(alpha = 0.65f),
                    start = Offset(cx, tStartY + tLen * 0.15f),
                    end = Offset(cx, tStartY + tLen * 0.72f),
                    strokeWidth = (strokeW * 0.34f).coerceAtLeast(0.9f),
                    cap = StrokeCap.Round,
                )
            }
        }

        BubbleFaceState.HOLD_DIZZY -> {
            // Animated dizzy spiral eyes "@ @"
            val spiralR = visorW * 0.12f
            drawDizzySpiralEye(
                center = Offset(cx - eyeOffsetX, eyeY),
                maxR = spiralR,
                phase = dizzyPhase,
                core = ledCore,
                glow = ledGlow,
                strokeW = strokeW * 0.72f,
            )
            drawDizzySpiralEye(
                center = Offset(cx + eyeOffsetX, eyeY),
                maxR = spiralR,
                phase = -dizzyPhase,
                core = ledCore,
                glow = ledGlow,
                strokeW = strokeW * 0.72f,
            )

            // Scrunched wavy grimacing mouth
            val mw = visorW * 0.24f
            val wavy = Path().apply {
                moveTo(cx - mw, mouthY + visorH * 0.04f)
                quadraticTo(cx - mw * 0.5f, mouthY - visorH * 0.10f, cx, mouthY + visorH * 0.04f)
                quadraticTo(cx + mw * 0.5f, mouthY + visorH * 0.16f, cx + mw, mouthY)
            }
            drawPath(
                path = wavy,
                color = ledGlow,
                style = Stroke(width = strokeW * 1.9f, cap = StrokeCap.Round, join = StrokeJoin.Round),
            )
            drawPath(
                path = wavy,
                color = ledCore,
                style = Stroke(width = strokeW * 0.92f, cap = StrokeCap.Round, join = StrokeJoin.Round),
            )
        }

        BubbleFaceState.MULTI_TAP_GRIMACE -> {
            // Scrunched "> <" eyes
            val spanX = visorW * 0.10f
            val halfH = visorH * 0.11f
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
            drawPath(leftEye, ledGlow, style = Stroke(strokeW * 1.9f, cap = StrokeCap.Round, join = StrokeJoin.Round))
            drawPath(rightEye, ledGlow, style = Stroke(strokeW * 1.9f, cap = StrokeCap.Round, join = StrokeJoin.Round))
            drawPath(leftEye, ledCore, style = Stroke(strokeW * 1.0f, cap = StrokeCap.Round, join = StrokeJoin.Round))
            drawPath(rightEye, ledCore, style = Stroke(strokeW * 1.0f, cap = StrokeCap.Round, join = StrokeJoin.Round))

            // Cute anime sweat drop on top-right edge of visor
            val sx = cx + visorW * 0.34f
            val sy = cy - visorH * 0.34f
            val drop = Path().apply {
                moveTo(sx, sy - visorH * 0.09f)
                quadraticTo(sx + visorW * 0.07f, sy + visorH * 0.04f, sx, sy + visorH * 0.08f)
                quadraticTo(sx - visorW * 0.07f, sy + visorH * 0.04f, sx, sy - visorH * 0.09f)
                close()
            }
            drawPath(path = drop, color = Color(0xFF38BDF8))

            // Scrunched zig-zag mouth
            val mw = visorW * 0.23f
            val mouth = Path().apply {
                moveTo(cx - mw, mouthY + visorH * 0.04f)
                quadraticTo(cx - mw * 0.5f, mouthY - visorH * 0.09f, cx, mouthY + visorH * 0.04f)
                quadraticTo(cx + mw * 0.5f, mouthY + visorH * 0.16f, cx + mw, mouthY)
            }
            drawPath(mouth, ledGlow, style = Stroke(strokeW * 1.85f, cap = StrokeCap.Round, join = StrokeJoin.Round))
            drawPath(mouth, ledCore, style = Stroke(strokeW * 0.92f, cap = StrokeCap.Round, join = StrokeJoin.Round))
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
        // Outer soft cyan LED halo
        drawRoundRect(
            color = glow,
            topLeft = Offset(cx - pillW * 0.58f, cy - h * 0.56f),
            size = Size(pillW * 1.16f, h * 1.12f),
            cornerRadius = cr,
        )
        // Crisp rounded vertical pill eye
        drawRoundRect(
            color = core,
            topLeft = Offset(cx - pillW * 0.5f, cy - h * 0.5f),
            size = Size(pillW, h),
            cornerRadius = cr,
        )
    } else {
        // Happy cute winking curved arc
        val winkPath = Path().apply {
            moveTo(cx - pillW * 0.56f, cy + pillH * 0.05f)
            quadraticTo(cx, cy - pillH * 0.30f, cx + pillW * 0.56f, cy + pillH * 0.05f)
        }
        drawPath(winkPath, glow, style = Stroke(strokeW * 1.9f, cap = StrokeCap.Round))
        drawPath(winkPath, core, style = Stroke(strokeW * 0.95f, cap = StrokeCap.Round))
    }
}

private fun DrawScope.drawDizzySpiralEye(
    center: Offset,
    maxR: Float,
    phase: Float,
    core: Color,
    glow: Color,
    strokeW: Float,
) {
    val spiral = Path()
    val steps = 28
    val turns = 2.1f
    for (i in 0..steps) {
        val t = i / steps.toFloat()
        val theta = phase + t * turns * 2f * PI.toFloat()
        val rad = maxR * t
        val px = center.x + cos(theta) * rad
        val py = center.y + sin(theta) * rad
        if (i == 0) spiral.moveTo(px, py) else spiral.lineTo(px, py)
    }
    drawPath(spiral, glow, style = Stroke(strokeW * 2.0f, cap = StrokeCap.Round, join = StrokeJoin.Round))
    drawPath(spiral, core, style = Stroke(strokeW, cap = StrokeCap.Round, join = StrokeJoin.Round))
}

private fun DrawScope.drawDizzyStars(
    cx: Float,
    cy: Float,
    orbitRx: Float,
    orbitRy: Float,
    phase: Float,
) {
    // Faint orbital dizzy ring
    drawOval(
        color = Color(0x99FDE047),
        topLeft = Offset(cx - orbitRx, cy - orbitRy),
        size = Size(orbitRx * 2f, orbitRy * 2f),
        style = Stroke(width = 1.dp.toPx()),
    )
    val starColors = listOf(Color(0xFFFDE047), Color(0xFF38BDF8), Color(0xFFFB7185))
    for (i in 0 until 3) {
        val ang = phase + i * (2f * PI.toFloat() / 3f)
        val sx = cx + cos(ang) * orbitRx
        val sy = cy + sin(ang) * orbitRy
        val sr = 3.6.dp.toPx()
        val star = Path().apply {
            moveTo(sx, sy - sr)
            lineTo(sx + sr * 0.34f, sy - sr * 0.34f)
            lineTo(sx + sr, sy)
            lineTo(sx + sr * 0.34f, sy + sr * 0.34f)
            lineTo(sx, sy + sr)
            lineTo(sx - sr * 0.34f, sy + sr * 0.34f)
            lineTo(sx - sr, sy)
            lineTo(sx - sr * 0.34f, sy - sr * 0.34f)
            close()
        }
        drawPath(star, color = starColors[i])
    }
}
