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
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChange
import androidx.compose.ui.input.pointer.util.VelocityTracker
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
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

private enum class IdleMouthStyle {
    SMILE,
    CAT_W,
    LITTLE_O,
    WIDE_GRIN,
    SMIRK,
}

const val BUBBLE_MSG_HOLD = "đá dỡ mông bây giờ  (¬‿¬)"
const val BUBBLE_MSG_MULTI_TAP = "Nhẹ tay thôi má (＞﹏＜)"

// Fixed light coffee / latte face palette (independent of UI theme)
private val LatteTop = Color(0xFFD7B899)
private val LatteMid = Color(0xFFC19A76)
private val LatteBottom = Color(0xFFA67C58)
private val LatteBorderTop = Color(0xFFFFF3E0)
private val LatteBorderMid = Color(0xFF8D6E63)
private val LatteBorderBottom = Color(0xFF5D4037)

// Matching warm oat-cream matte headphones with mocha trim & caramel accent
private val CreamBandTop = Color(0xFFFFFDF9)
private val CreamBandMid = Color(0xFFF3E5D8)
private val CreamBandBottom = Color(0xFFD9C3AE)
private val MochaTrim = Color(0xFF6D4C41)
private val MochaPad = Color(0xFF5D4037)
private val CaramelAccent = Color(0xFFD49A6A)

// Crisp warm ivory expression ink on light coffee brown
private val FaceCreamCore = Color(0xFFFFF8EC)
private val FaceWarmGlow = Color(0x664E342E)

/**
 * Lightweight light-coffee floating 3D face bubble wearing matching cream-mocha headphones,
 * rendered purely with Jetpack Compose + Canvas (fixed colors, independent of app theme).
 * - Horizontal rounded face with no drop shadow beneath, no pink cheeks, no animal ears.
 * - Idle: cream rounded-pill eyes, occasional single-eye wink, smoothly cycling mouths.
 * - Hold or drag: supports holding & dragging smoothly while spinning with a dizzy spiral face.
 * - Release after drag: bounces upward & ricochets elastically around screen walls with jelly squish.
 * - Tap: bounces elastically and skips track; rapid multi-tap shows "> <" grimace + sweat drop.
 */
@Composable
fun FloatingGlassBall(
    onNextTrack: () -> Unit,
    onReactionMessage: (String) -> Unit = {},
    modifier: Modifier = Modifier,
) {
    val density = LocalDensity.current
    val scope = rememberCoroutineScope()
    val ballSizeDp = 58.dp

    val idleTransition = rememberInfiniteTransition(label = "glassBallIdle")
    val idleBobDp by idleTransition.animateFloat(
        initialValue = -2.6f,
        targetValue = 2.6f,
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

    var isPressing by remember { mutableStateOf(false) }
    var isDragging by remember { mutableStateOf(false) }
    var isHoldDizzy by remember { mutableStateOf(false) }
    var isDizzyRecover by remember { mutableStateOf(false) }
    var isMultiTapGrimace by remember { mutableStateOf(false) }
    var dizzyRecoverTicket by remember { mutableIntStateOf(0) }
    var grimaceTicket by remember { mutableIntStateOf(0) }
    var mouthStyleIndex by remember { mutableIntStateOf(0) }
    var dizzyPhase by remember { mutableFloatStateOf(0f) }

    val mouthPulse by idleTransition.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 900, easing = EaseInOutSine),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "mouthPulse",
    )

    // Smooth idle mouth cycling
    LaunchedEffect(Unit) {
        while (true) {
            delay(Random.nextLong(2200L, 3800L))
            if (!isPressing && !isDragging && !isHoldDizzy && !isDizzyRecover && !isMultiTapGrimace) {
                mouthStyleIndex = (mouthStyleIndex + 1) % IdleMouthStyle.entries.size
            }
        }
    }

    // Natural random blink & occasional single-eye wink
    LaunchedEffect(Unit) {
        while (true) {
            delay(Random.nextLong(1900L, 3900L))
            if (!isPressing && !isDragging && !isHoldDizzy && !isDizzyRecover && !isMultiTapGrimace) {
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

    // Brief dizzy recovery after releasing hold or drag
    LaunchedEffect(dizzyRecoverTicket) {
        if (dizzyRecoverTicket == 0) return@LaunchedEffect
        isDizzyRecover = true
        delay(950L)
        isDizzyRecover = false
    }

    // Multi-tap grimace hold timer
    LaunchedEffect(grimaceTicket) {
        if (grimaceTicket == 0) return@LaunchedEffect
        isMultiTapGrimace = true
        delay(1050L)
        isMultiTapGrimace = false
    }

    // Spin & animate dizzy spiral eyes while holding or dragging; unwind upright on release
    LaunchedEffect(isHoldDizzy, isDragging, isDizzyRecover) {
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
                spinDeg.snapTo(spinDeg.value + 520f * dt)
                dizzyPhase = (dizzyPhase + 7.2f * dt) % (2f * PI.toFloat())
            }
        } else if (isDragging) {
            var lastNanos = 0L
            while (isDragging) {
                val now = withFrameNanos { it }
                if (lastNanos == 0L) {
                    lastNanos = now
                    continue
                }
                val dt = ((now - lastNanos) / 1_000_000_000f).coerceIn(0.001f, 0.032f)
                lastNanos = now
                dizzyPhase = (dizzyPhase + 6.4f * dt) % (2f * PI.toFloat())
            }
        } else {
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
                    dizzyPhase = (dizzyPhase + 5.6f * dt) % (2f * PI.toFloat())
                }
            }
        }
    }

    val faceState = when {
        isHoldDizzy || isDragging || isDizzyRecover -> BubbleFaceState.HOLD_DIZZY
        isMultiTapGrimace -> BubbleFaceState.MULTI_TAP_GRIMACE
        else -> BubbleFaceState.IDLE
    }

    val holdScale by animateFloatAsState(
        targetValue = when {
            isHoldDizzy -> 1.22f
            isDragging -> 1.12f
            isPressing -> 1.10f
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

        // Elastic wall-ricochet bounce loop (runs whenever bubble has launch/flick velocity)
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

                            var sentHoldMessage = false
                            var triggeredHold = false
                            val holdJob: Job = scope.launch {
                                delay(250L)
                                if (isPressing && !isDragging) {
                                    triggeredHold = true
                                    isHoldDizzy = true
                                    isDizzyRecover = false
                                    if (!sentHoldMessage) {
                                        sentHoldMessage = true
                                        onReactionMessage(BUBBLE_MSG_HOLD)
                                    }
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
                                    if (!sentHoldMessage) {
                                        sentHoldMessage = true
                                        onReactionMessage(BUBBLE_MSG_HOLD)
                                    }
                                    val spinStep = (delta.x - delta.y) * 1.15f
                                    scope.launch {
                                        spinDeg.snapTo(spinDeg.value + spinStep)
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
                                // Released from dizzy hold: pop upward playfully with jelly bounce!
                                isHoldDizzy = false
                                dizzyRecoverTicket += 1
                                velX = if (posX > (minX + maxX) * 0.5f) -260f else 260f
                                velY = -680f
                                triggerJellyPop(horizontalImpact = false, intensity = 1.1f)
                                bounceTicket++
                            } else if (!dragged) {
                                isHoldDizzy = false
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
                                    mouthStyleIndex = (mouthStyleIndex + 1) % IdleMouthStyle.entries.size
                                }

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
                                // Released after drag: preserve flick momentum OR always give a playful upward bounce!
                                isHoldDizzy = false
                                dizzyRecoverTicket += 1
                                val v = vt.calculateVelocity()
                                val speed = hypot(v.x, v.y)
                                if (speed > 180f) {
                                    velX = v.x.coerceIn(-2200f, 2200f)
                                    velY = v.y.coerceIn(-2200f, 2200f)
                                    triggerJellyPop(
                                        horizontalImpact = abs(velX) > abs(velY),
                                        intensity = (speed / 1400f).coerceIn(0.55f, 1.05f),
                                    )
                                } else {
                                    // Gentle drop after drag -> lively upward bounce ("kéo thả thì nảy lên")
                                    val drift = if (abs(v.x) > 40f) {
                                        v.x.coerceIn(-480f, 480f)
                                    } else if (posX > (minX + maxX) * 0.5f) {
                                        -240f
                                    } else {
                                        240f
                                    }
                                    velX = drift
                                    velY = -780f
                                    triggerJellyPop(horizontalImpact = false, intensity = 0.95f)
                                }
                                bounceTicket++
                            }
                        }
                    },
            ) {
                Canvas(modifier = Modifier.fillMaxSize()) {
                    val cx = size.width / 2f
                    val cy = size.height * 0.56f
                    val faceW = size.minDimension * 0.70f
                    val faceH = size.minDimension * 0.58f
                    val faceTopLeft = Offset(cx - faceW * 0.5f, cy - faceH * 0.5f)
                    val faceCorner = CornerRadius(faceH * 0.48f, faceH * 0.48f)
                    val glow = glowPulse.value
                    val currentMouth = IdleMouthStyle.entries[mouthStyleIndex]

                    // 1) Matching cream-mocha over-ear headphone headband arch
                    drawHeadphoneBand(
                        cx = cx,
                        cy = cy,
                        faceW = faceW,
                        faceH = faceH,
                    )

                    // 2) Subtle warm shockwave ring on multi-tap or dizzy hold
                    if (glow > 0.05f && faceState != BubbleFaceState.IDLE) {
                        val grow = (1f - glow) * 14.dp.toPx()
                        drawRoundRect(
                            color = Color(0xFFFFF3E0).copy(alpha = glow * 0.48f),
                            topLeft = Offset(faceTopLeft.x - grow * 0.5f, faceTopLeft.y - grow * 0.5f),
                            size = Size(faceW + grow, faceH + grow),
                            cornerRadius = CornerRadius(faceCorner.x + grow * 0.3f, faceCorner.y + grow * 0.3f),
                            style = Stroke(width = 1.6.dp.toPx() * glow + 0.5f),
                        )
                    }

                    // 3) Soft light coffee-brown horizontal rounded face body (no drop shadow beneath)
                    drawRoundRect(
                        brush = Brush.verticalGradient(
                            colors = listOf(
                                LatteTop,
                                LatteMid,
                                LatteBottom,
                            ),
                            startY = faceTopLeft.y,
                            endY = faceTopLeft.y + faceH,
                        ),
                        topLeft = faceTopLeft,
                        size = Size(faceW, faceH),
                        cornerRadius = faceCorner,
                    )

                    // 4) Soft creamy satin top highlight
                    drawRoundRect(
                        brush = Brush.verticalGradient(
                            colors = listOf(
                                Color(0xFFFFF8EE).copy(alpha = 0.28f),
                                Color.Transparent,
                            ),
                            startY = faceTopLeft.y + 1.dp.toPx(),
                            endY = faceTopLeft.y + faceH * 0.46f,
                        ),
                        topLeft = Offset(faceTopLeft.x + faceW * 0.10f, faceTopLeft.y + 2.dp.toPx()),
                        size = Size(faceW * 0.80f, faceH * 0.40f),
                        cornerRadius = CornerRadius(faceH * 0.36f, faceH * 0.36f),
                    )

                    // 5) Crisp mocha-latte edge bevel
                    drawRoundRect(
                        brush = Brush.linearGradient(
                            colors = listOf(
                                LatteBorderTop.copy(alpha = 0.46f),
                                LatteBorderMid.copy(alpha = 0.52f),
                                LatteBorderBottom.copy(alpha = 0.55f),
                            ),
                            start = faceTopLeft,
                            end = Offset(faceTopLeft.x + faceW, faceTopLeft.y + faceH),
                        ),
                        topLeft = faceTopLeft,
                        size = Size(faceW, faceH),
                        cornerRadius = faceCorner,
                        style = Stroke(width = 1.4.dp.toPx()),
                    )

                    // 6) Matching warm cream & mocha cushioned over-ear headphone cups
                    drawHeadphoneCups(
                        cx = cx,
                        cy = cy,
                        faceW = faceW,
                        faceH = faceH,
                    )

                    // 7) Glowing warm-cream Anker Zolo A1695 facial expressions
                    drawZoloFace(
                        cx = cx,
                        cy = cy + faceH * 0.01f,
                        faceW = faceW,
                        faceH = faceH,
                        faceState = faceState,
                        leftBlink = leftBlink.value,
                        rightBlink = rightBlink.value,
                        mouthStyle = currentMouth,
                        mouthPulse = mouthPulse,
                        dizzyPhase = dizzyPhase,
                    )
                }
            }
        }
    }
}

private fun DrawScope.drawHeadphoneBand(
    cx: Float,
    cy: Float,
    faceW: Float,
    faceH: Float,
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
    // Outer soft mocha contour so the cream headband reads crisply on bright backgrounds
    drawPath(
        path = bandPath,
        color = MochaTrim.copy(alpha = 0.65f),
        style = Stroke(width = bandWidth + 1.5.dp.toPx(), cap = StrokeCap.Round),
    )
    // Cream oat-milk headband body
    drawPath(
        path = bandPath,
        brush = Brush.verticalGradient(
            colors = listOf(CreamBandTop, CreamBandMid, CreamBandBottom),
            startY = archTopY,
            endY = archStartY,
        ),
        style = Stroke(width = bandWidth, cap = StrokeCap.Round),
    )
    // Soft glossy highlight along the top curve
    val shinePath = Path().apply {
        moveTo(cx - spanX * 0.62f, archTopY + faceH * 0.34f)
        quadraticTo(cx, archTopY + faceH * 0.14f, cx + spanX * 0.62f, archTopY + faceH * 0.34f)
    }
    drawPath(
        path = shinePath,
        color = Color.White.copy(alpha = 0.62f),
        style = Stroke(width = 1.2.dp.toPx(), cap = StrokeCap.Round),
    )
}

private fun DrawScope.drawHeadphoneCups(
    cx: Float,
    cy: Float,
    faceW: Float,
    faceH: Float,
) {
    val cupW = faceW * 0.175f
    val cupH = faceH * 0.48f
    val cupY = cy - cupH * 0.48f
    val cupCorner = CornerRadius(cupW * 0.56f, cupW * 0.56f)

    for (dir in listOf(-1f, 1f)) {
        val cupLeft = if (dir < 0f) cx - faceW * 0.5f - cupW * 0.78f else cx + faceW * 0.5f - cupW * 0.22f
        val cupTopLeft = Offset(cupLeft, cupY)

        // Subtle mocha inner cushion strip where earcup hugs the face
        val padLeft = if (dir < 0f) cupLeft + cupW * 0.58f else cupLeft + cupW * 0.02f
        drawRoundRect(
            color = MochaPad,
            topLeft = Offset(padLeft, cupY + cupH * 0.08f),
            size = Size(cupW * 0.40f, cupH * 0.84f),
            cornerRadius = CornerRadius(cupW * 0.28f, cupW * 0.28f),
        )

        // Outer matte cream oat-milk earcup shell
        drawRoundRect(
            brush = Brush.verticalGradient(
                colors = listOf(CreamBandTop, CreamBandMid, CreamBandBottom),
                startY = cupY,
                endY = cupY + cupH,
            ),
            topLeft = cupTopLeft,
            size = Size(cupW, cupH),
            cornerRadius = cupCorner,
        )
        // Warm mocha bevel rim
        drawRoundRect(
            color = MochaTrim.copy(alpha = 0.55f),
            topLeft = cupTopLeft,
            size = Size(cupW, cupH),
            cornerRadius = cupCorner,
            style = Stroke(width = 1.0.dp.toPx()),
        )
        // Subtle caramel metallic accent strip
        val stripX = if (dir < 0f) cupLeft + cupW * 0.30f else cupLeft + cupW * 0.70f
        drawLine(
            color = CaramelAccent,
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
    dizzyPhase: Float,
) {
    val eyeOffsetX = faceW * 0.23f
    val eyeY = cy - faceH * 0.11f
    val mouthY = cy + faceH * 0.22f
    val strokeW = (faceW * 0.072f).coerceAtLeast(1.8f)

    when (faceState) {
        BubbleFaceState.IDLE -> {
            val pillW = faceW * 0.165f
            val pillH = faceH * 0.33f
            drawZoloEye(cx - eyeOffsetX, eyeY, pillW, pillH, leftBlink, FaceCreamCore, FaceWarmGlow, strokeW)
            drawZoloEye(cx + eyeOffsetX, eyeY, pillW, pillH, rightBlink, FaceCreamCore, FaceWarmGlow, strokeW)
            drawAnimatedIdleMouth(
                cx = cx,
                mouthY = mouthY,
                faceW = faceW,
                faceH = faceH,
                style = mouthStyle,
                pulse = mouthPulse,
                core = FaceCreamCore,
                glow = FaceWarmGlow,
                strokeW = strokeW,
            )
        }

        BubbleFaceState.HOLD_DIZZY -> {
            val spiralR = faceW * 0.115f
            drawDizzySpiralEye(
                center = Offset(cx - eyeOffsetX, eyeY),
                maxR = spiralR,
                phase = dizzyPhase,
                core = FaceCreamCore,
                glow = FaceWarmGlow,
                strokeW = strokeW * 0.72f,
            )
            drawDizzySpiralEye(
                center = Offset(cx + eyeOffsetX, eyeY),
                maxR = spiralR,
                phase = -dizzyPhase,
                core = FaceCreamCore,
                glow = FaceWarmGlow,
                strokeW = strokeW * 0.72f,
            )

            val mw = faceW * 0.23f
            val wavy = Path().apply {
                moveTo(cx - mw, mouthY + faceH * 0.04f)
                quadraticTo(cx - mw * 0.5f, mouthY - faceH * 0.10f, cx, mouthY + faceH * 0.04f)
                quadraticTo(cx + mw * 0.5f, mouthY + faceH * 0.16f, cx + mw, mouthY)
            }
            drawPath(wavy, FaceWarmGlow, style = Stroke(strokeW * 1.9f, cap = StrokeCap.Round, join = StrokeJoin.Round))
            drawPath(wavy, FaceCreamCore, style = Stroke(strokeW * 0.92f, cap = StrokeCap.Round, join = StrokeJoin.Round))
        }

        BubbleFaceState.MULTI_TAP_GRIMACE -> {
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
            drawPath(leftEye, FaceWarmGlow, style = Stroke(strokeW * 1.9f, cap = StrokeCap.Round, join = StrokeJoin.Round))
            drawPath(rightEye, FaceWarmGlow, style = Stroke(strokeW * 1.9f, cap = StrokeCap.Round, join = StrokeJoin.Round))
            drawPath(leftEye, FaceCreamCore, style = Stroke(strokeW * 1.0f, cap = StrokeCap.Round, join = StrokeJoin.Round))
            drawPath(rightEye, FaceCreamCore, style = Stroke(strokeW * 1.0f, cap = StrokeCap.Round, join = StrokeJoin.Round))

            // Cute anime sweat drop on top-right corner
            val sx = cx + faceW * 0.34f
            val sy = cy - faceH * 0.30f
            val drop = Path().apply {
                moveTo(sx, sy - faceH * 0.09f)
                quadraticTo(sx + faceW * 0.06f, sy + faceH * 0.04f, sx, sy + faceH * 0.08f)
                quadraticTo(sx - faceW * 0.06f, sy + faceH * 0.04f, sx, sy - faceH * 0.09f)
                close()
            }
            drawPath(path = drop, color = Color(0xFF38BDF8))

            val mw = faceW * 0.22f
            val mouth = Path().apply {
                moveTo(cx - mw, mouthY + faceH * 0.04f)
                quadraticTo(cx - mw * 0.5f, mouthY - faceH * 0.09f, cx, mouthY + faceH * 0.04f)
                quadraticTo(cx + mw * 0.5f, mouthY + faceH * 0.16f, cx + mw, mouthY)
            }
            drawPath(mouth, FaceWarmGlow, style = Stroke(strokeW * 1.85f, cap = StrokeCap.Round, join = StrokeJoin.Round))
            drawPath(mouth, FaceCreamCore, style = Stroke(strokeW * 0.92f, cap = StrokeCap.Round, join = StrokeJoin.Round))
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
            drawPath(path, glow, style = Stroke(strokeW * 1.85f, cap = StrokeCap.Round, join = StrokeJoin.Round))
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
            drawPath(path, glow, style = Stroke(strokeW * 1.8f, cap = StrokeCap.Round, join = StrokeJoin.Round))
            drawPath(path, core, style = Stroke(strokeW * 0.88f, cap = StrokeCap.Round, join = StrokeJoin.Round))
        }
        IdleMouthStyle.LITTLE_O -> {
            val rx = faceW * (0.078f + sway * 0.010f)
            val ry = faceH * (0.088f + sway * 0.016f)
            drawOval(
                color = glow,
                topLeft = Offset(cx - rx * 1.18f, mouthY - ry * 0.72f),
                size = Size(rx * 2.36f, ry * 2.15f),
                style = Stroke(width = strokeW * 1.6f),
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
            drawPath(path, glow, style = Stroke(strokeW * 1.6f, cap = StrokeCap.Round, join = StrokeJoin.Round))
            drawPath(path, core, style = Stroke(strokeW * 0.82f, cap = StrokeCap.Round, join = StrokeJoin.Round))
        }
        IdleMouthStyle.SMIRK -> {
            val mw = faceW * 0.17f
            val lift = faceH * (0.06f + sway * 0.02f)
            val path = Path().apply {
                moveTo(cx - mw, mouthY + faceH * 0.03f)
                quadraticTo(cx + mw * 0.15f, mouthY + faceH * 0.11f, cx + mw, mouthY - lift)
            }
            drawPath(path, glow, style = Stroke(strokeW * 1.85f, cap = StrokeCap.Round, join = StrokeJoin.Round))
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
