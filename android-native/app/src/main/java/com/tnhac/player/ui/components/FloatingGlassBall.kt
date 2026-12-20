package com.tnhac.player.ui.components

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.EaseInOutSine
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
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
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.SkipNext
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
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
import kotlinx.coroutines.launch
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.random.Random

/**
 * Interactive floating 3D crystal-glass orb overlaid on the player.
 * Tapping triggers an elastic jelly bounce, ricochets around screen edges,
 * and skips to the next track. Supports dragging & flicking freely.
 */
@Composable
fun FloatingGlassBall(
    onNextTrack: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val palette = LocalTnhacPalette.current
    val density = LocalDensity.current
    val scope = rememberCoroutineScope()
    val ballSizeDp = 54.dp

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

    fun triggerJellyPop(horizontalImpact: Boolean = false, intensity: Float = 1f) {
        val sx = if (horizontalImpact) 1f - 0.24f * intensity else 1f + 0.28f * intensity
        val sy = if (horizontalImpact) 1f + 0.24f * intensity else 1f - 0.24f * intensity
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
        var isDragging by remember { mutableStateOf(false) }
        var bounceTicket by remember { mutableIntStateOf(0) }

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
            while (!isDragging) {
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

                // Smooth air damping normalized to 60fps
                val drag = Math.pow(0.976, (dt * 60.0)).toFloat()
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
            val bobPx = if (!isDragging && hypot(velX, velY) < 30f) {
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
                        scaleX = squishX.value
                        scaleY = squishY.value
                    }
                    .pointerInput(minX, maxX, minY, maxY) {
                        val touchSlop = viewConfiguration.touchSlop
                        awaitEachGesture {
                            val down = awaitFirstDown(requireUnconsumed = false)
                            var moved = 0f
                            val vt = VelocityTracker()
                            vt.addPosition(down.uptimeMillis, down.position)
                            isDragging = true
                            velX = 0f
                            velY = 0f

                            var lastChangeTime = down.uptimeMillis
                            var dragged = false
                            while (true) {
                                val event = awaitPointerEvent()
                                val change = event.changes.firstOrNull { it.id == down.id } ?: break
                                if (!change.pressed) {
                                    lastChangeTime = change.uptimeMillis
                                    break
                                }
                                val delta = change.positionChange()
                                moved += hypot(delta.x, delta.y)
                                if (moved > touchSlop) {
                                    dragged = true
                                    posX = (posX + delta.x).coerceIn(minX, maxX)
                                    posY = (posY + delta.y).coerceIn(minY, maxY)
                                    vt.addPosition(change.uptimeMillis, Offset(posX, posY))
                                    change.consume()
                                }
                            }
                            isDragging = false

                            if (!dragged) {
                                // Quick tap: elastic bounce around screen + skip to next track!
                                val angle = Random.nextFloat() * (2f * PI.toFloat())
                                val speed = 1150f + Random.nextFloat() * 480f
                                // Bias horizontally away from closest edge so bounce travels dramatically!
                                val dirX = if (posX > (minX + maxX) * 0.5f) -abs(cos(angle)).coerceAtLeast(0.55f) else abs(cos(angle)).coerceAtLeast(0.55f)
                                val dirY = if (sin(angle) >= 0f) abs(sin(angle)).coerceAtLeast(0.42f) else -abs(sin(angle)).coerceAtLeast(0.42f)
                                val norm = hypot(dirX, dirY).coerceAtLeast(0.01f)
                                velX = (dirX / norm) * speed
                                velY = (dirY / norm) * speed
                                triggerJellyPop(horizontalImpact = false, intensity = 1.05f)
                                bounceTicket++
                                onNextTrack()
                            } else {
                                // Flick release: keep momentum and ricochet gently
                                val v = vt.calculateVelocity()
                                if (hypot(v.x, v.y) > 120f && lastChangeTime > 0L) {
                                    velX = v.x.coerceIn(-2200f, 2200f)
                                    velY = v.y.coerceIn(-2200f, 2200f)
                                    triggerJellyPop(horizontalImpact = abs(velX) > abs(velY), intensity = 0.65f)
                                    bounceTicket++
                                }
                            }
                        }
                    },
            ) {
                Canvas(modifier = Modifier.fillMaxSize()) {
                    val cx = size.width / 2f
                    val cy = size.height / 2f
                    val r = size.minDimension * 0.44f
                    val glow = glowPulse.value

                    // Soft floating drop shadow beneath the glass sphere
                    drawOval(
                        brush = Brush.radialGradient(
                            colors = listOf(Color(0x3D0F172A), Color.Transparent),
                            center = Offset(cx, cy + r * 0.92f),
                            radius = r * 0.95f,
                        ),
                        topLeft = Offset(cx - r * 0.85f, cy + r * 0.58f),
                        size = Size(r * 1.70f, r * 0.62f),
                    )

                    // Subtle theme refraction glow (brightens on bounce!)
                    drawCircle(
                        brush = Brush.radialGradient(
                            colors = listOf(
                                palette.accent.copy(alpha = 0.22f + glow * 0.26f),
                                Color.Transparent,
                            ),
                            center = Offset(cx, cy),
                            radius = r * 1.24f,
                        ),
                        radius = r * 1.24f,
                        center = Offset(cx, cy),
                    )

                    // Spherical transparent 3D crystal body
                    drawCircle(
                        brush = Brush.radialGradient(
                            colors = listOf(
                                Color.White.copy(alpha = 0.72f),
                                Color.White.copy(alpha = 0.24f),
                                palette.accent.copy(alpha = 0.16f + glow * 0.12f),
                                Color(0xFF334155).copy(alpha = 0.16f),
                            ),
                            center = Offset(cx - r * 0.30f, cy - r * 0.34f),
                            radius = r * 1.38f,
                        ),
                        radius = r,
                        center = Offset(cx, cy),
                    )

                    // Bottom-right internal caustic light refraction
                    drawCircle(
                        brush = Brush.radialGradient(
                            colors = listOf(
                                Color.White.copy(alpha = 0.46f),
                                palette.accentBorder.copy(alpha = 0.24f),
                                Color.Transparent,
                            ),
                            center = Offset(cx + r * 0.36f, cy + r * 0.44f),
                            radius = r * 0.55f,
                        ),
                        radius = r * 0.55f,
                        center = Offset(cx + r * 0.30f, cy + r * 0.38f),
                    )

                    // Glossy curved top-left specular highlight oval (true glass orb look!)
                    rotate(degrees = -28f, pivot = Offset(cx - r * 0.30f, cy - r * 0.42f)) {
                        drawOval(
                            brush = Brush.verticalGradient(
                                colors = listOf(
                                    Color.White.copy(alpha = 0.94f),
                                    Color.White.copy(alpha = 0.28f),
                                ),
                            ),
                            topLeft = Offset(cx - r * 0.62f, cy - r * 0.60f),
                            size = Size(r * 0.64f, r * 0.34f),
                        )
                    }

                    // Tiny crisp pinpoint sparkle
                    drawCircle(
                        color = Color.White.copy(alpha = 0.92f),
                        radius = r * 0.085f,
                        center = Offset(cx - r * 0.02f, cy - r * 0.62f),
                    )

                    // Asymmetric 3D glass bevel rim stroke
                    drawCircle(
                        brush = Brush.linearGradient(
                            colors = listOf(
                                Color.White.copy(alpha = 0.98f),
                                palette.accentBorder.copy(alpha = 0.72f),
                                Color(0xFF334155).copy(alpha = 0.36f),
                            ),
                            start = Offset(cx - r, cy - r),
                            end = Offset(cx + r, cy + r),
                        ),
                        radius = r,
                        center = Offset(cx, cy),
                        style = Stroke(width = 1.8.dp.toPx()),
                    )
                }

                // Subtle white glow icon behind main themed next glyph for high contrast on dark/light covers
                Icon(
                    imageVector = Icons.Rounded.SkipNext,
                    contentDescription = null,
                    tint = Color.White.copy(alpha = 0.85f),
                    modifier = Modifier
                        .size(26.dp)
                        .offset(y = 0.8.dp),
                )
                Icon(
                    imageVector = Icons.Rounded.SkipNext,
                    contentDescription = "Bóng kính chuyển bài",
                    tint = palette.accentStrong,
                    modifier = Modifier.size(24.dp),
                )
            }
        }
    }
}
