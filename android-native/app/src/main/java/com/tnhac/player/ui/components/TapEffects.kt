package com.tnhac.player.ui.components

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.changedToDown
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import kotlin.math.PI
import kotlin.math.atan2
import kotlin.math.min

data class CoverFlightEvent(
    val seq: Int,
    val srcRect: Rect,
    val coverUri: String?,
    val accentColor: Color,
)

@Stable
class TapEffectController {
    var miniCoverRect: Rect? by mutableStateOf(null)
    var activeFlight: CoverFlightEvent? by mutableStateOf(null)
        private set
    var landingSeq: Int by mutableIntStateOf(0)
        private set
    var landingColor: Color by mutableStateOf(Color(0xFF0EA5E9))
        private set

    private var seqCounter = 0

    fun launchCoverFlight(
        srcRect: Rect,
        coverUri: String?,
        accentColor: Color,
    ) {
        if (srcRect.width <= 1f || srcRect.height <= 1f) return
        seqCounter += 1
        activeFlight = CoverFlightEvent(
            seq = seqCounter,
            srcRect = srcRect,
            coverUri = coverUri,
            accentColor = accentColor,
        )
    }

    fun onFlightLanded(event: CoverFlightEvent) {
        if (activeFlight?.seq == event.seq) {
            landingColor = event.accentColor
            landingSeq += 1
        }
    }

    fun clearFlight(seq: Int) {
        if (activeFlight?.seq == seq) {
            activeFlight = null
        }
    }
}

val LocalTapEffects = compositionLocalOf<TapEffectController?> { null }

@Composable
fun rememberTapEffectController(): TapEffectController = remember { TapEffectController() }

@Composable
fun rememberSpringPressScale(
    interactionSource: MutableInteractionSource,
    pressedScale: Float = 0.96f,
): Float {
    val pressed by interactionSource.collectIsPressedAsState()
    val scale by animateFloatAsState(
        targetValue = if (pressed) pressedScale else 1f,
        animationSpec = spring(dampingRatio = 0.48f, stiffness = 560f),
        label = "springPressScale",
    )
    return scale
}

private val FlightLaunchEasing = CubicBezierEasing(0.22f, 0.88f, 0.30f, 1.0f)

private data class TrailOrbSpec(
    val delayMs: Float,
    val sizeRatio: Float,
    val scalePeak: Float,
    val opacityPeak: Float,
)

private val TrailOrbSpecs = listOf(
    TrailOrbSpec(delayMs = 28f, sizeRatio = 0.88f, scalePeak = 0.92f, opacityPeak = 0.84f),
    TrailOrbSpec(delayMs = 56f, sizeRatio = 0.72f, scalePeak = 0.74f, opacityPeak = 0.68f),
    TrailOrbSpec(delayMs = 86f, sizeRatio = 0.56f, scalePeak = 0.56f, opacityPeak = 0.52f),
)

@Composable
fun TapEffectOverlay(
    controller: TapEffectController,
    defaultCoverUri: String? = null,
    defaultCoverOpacity: Float = 1f,
    modifier: Modifier = Modifier,
) {
    val density = LocalDensity.current
    val navBottomPx = WindowInsets.navigationBars.getBottom(density).toFloat()
    var overlayOrigin by remember { mutableStateOf(Offset.Zero) }
    var overlaySize by remember { mutableStateOf(IntSize.Zero) }

    Box(
        modifier = modifier
            .fillMaxSize()
            .onGloballyPositioned { coords ->
                overlayOrigin = coords.positionInRoot()
            }
            .onSizeChanged { overlaySize = it },
    ) {
        val flight = controller.activeFlight ?: return@Box
        key(flight.seq) {
            val elapsedMs = remember { Animatable(0f) }
            var landedSent by remember { mutableStateOf(false) }

            LaunchedEffect(flight.seq) {
                elapsedMs.animateTo(
                    targetValue = 900f,
                    animationSpec = tween(durationMillis = 900, easing = LinearEasing),
                )
                controller.clearFlight(flight.seq)
            }

            val tMs = elapsedMs.value
            LaunchedEffect(tMs >= 460f) {
                if (tMs >= 460f && !landedSent) {
                    landedSent = true
                    controller.onFlightLanded(flight)
                }
            }

            val srcLeft = flight.srcRect.left - overlayOrigin.x
            val srcTop = flight.srcRect.top - overlayOrigin.y
            val srcW = flight.srcRect.width.coerceAtLeast(with(density) { 28.dp.toPx() })
            val srcH = flight.srcRect.height.coerceAtLeast(with(density) { 28.dp.toPx() })
            val srcCenter = Offset(srcLeft + srcW * 0.5f, srcTop + srcH * 0.5f)

            val fallbackSize = with(density) { 40.dp.toPx() }
            val fallbackLeft = with(density) { 12.dp.toPx() }
            val fallbackTop = (overlaySize.height - navBottomPx - with(density) { 56.dp.toPx() } - with(density) { 48.dp.toPx() })
                .coerceAtLeast(0f)
            val rawDst = controller.miniCoverRect
            val dstCenter = if (rawDst != null && rawDst.width > 1f) {
                Offset(
                    x = rawDst.left - overlayOrigin.x + rawDst.width * 0.5f,
                    y = rawDst.top - overlayOrigin.y + rawDst.height * 0.5f,
                )
            } else {
                Offset(
                    x = fallbackLeft + fallbackSize * 0.5f,
                    y = fallbackTop + fallbackSize * 0.5f,
                )
            }
            val dstSize = if (rawDst != null && rawDst.width > 1f) rawDst.width else fallbackSize

            val dx = dstCenter.x - srcCenter.x
            val dy = dstCenter.y - srcCenter.y
            val arcY = if (dy >= 0f) {
                min(dy * 0.22f - with(density) { 22.dp.toPx() }, with(density) { -16.dp.toPx() })
            } else {
                dy * 0.45f - with(density) { 18.dp.toPx() }
            }
            val ctrlX = (srcCenter.x + dstCenter.x) * 0.5f
            val ctrlY = (srcCenter.y + dstCenter.y) * 0.5f + arcY

            fun pointAt(u: Float): Offset {
                val inv = 1f - u
                return Offset(
                    x = inv * inv * srcCenter.x + 2f * inv * u * ctrlX + u * u * dstCenter.x,
                    y = inv * inv * srcCenter.y + 2f * inv * u * ctrlY + u * u * dstCenter.y,
                )
            }

            fun tangentAngleDeg(u: Float): Float {
                val inv = 1f - u
                val tx = 2f * inv * (ctrlX - srcCenter.x) + 2f * u * (dstCenter.x - ctrlX)
                val ty = 2f * inv * (ctrlY - srcCenter.y) + 2f * u * (dstCenter.y - ctrlY)
                return (atan2(ty.toDouble(), tx.toDouble()) * 180.0 / PI).toFloat()
            }

            val baseCoverDp = with(density) { srcW.toDp() }
            val endScale = (dstSize / srcW).coerceIn(0.6f, 1.5f)
            val coverRaw = (tMs / 460f).coerceIn(0f, 1f)
            val coverEased = FlightLaunchEasing.transform(coverRaw)
            val coverPos = pointAt(coverEased)
            val coverScale = if (coverRaw < 0.42f) {
                val k = coverRaw / 0.42f
                1.0f + 0.22f * FastOutSlowInEasing.transform(k)
            } else {
                val k = (coverRaw - 0.42f) / 0.58f
                1.22f + (endScale - 1.22f) * FastOutSlowInEasing.transform(k)
            }
            val coverTilt = if (coverRaw < 0.42f) {
                -5f * (coverRaw / 0.42f)
            } else {
                -5f * (1f - (coverRaw - 0.42f) / 0.58f)
            }
            val coverAlpha = if (coverRaw < 0.72f) {
                1f
            } else {
                1f - 0.42f * ((coverRaw - 0.72f) / 0.28f)
            }

            // Comet tail, staggered luminous orbs & landing impact ring
            Canvas(modifier = Modifier.fillMaxSize()) {
                // 1) Elongated glowing comet tail oriented behind the flying cover
                if (tMs < 470f && coverRaw > 0.03f) {
                    val tailLen = srcW * (1.2f + 1.5f * coverRaw.coerceAtMost(0.65f))
                    val tailThick = srcH * (0.48f - 0.14f * coverRaw)
                    val angle = tangentAngleDeg(coverEased)
                    val tailAlpha = (0.76f * (1f - coverRaw * 0.55f)).coerceIn(0f, 0.85f)
                    rotate(degrees = angle, pivot = coverPos) {
                        drawOval(
                            brush = Brush.horizontalGradient(
                                colors = listOf(
                                    Color.Transparent,
                                    flight.accentColor.copy(alpha = tailAlpha * 0.55f),
                                    Color.White.copy(alpha = tailAlpha * 0.9f),
                                ),
                                startX = coverPos.x - tailLen,
                                endX = coverPos.x,
                            ),
                            topLeft = Offset(coverPos.x - tailLen, coverPos.y - tailThick * 0.5f),
                            size = Size(tailLen, tailThick),
                        )
                    }
                }

                // 2) 3 staggered luminous trailing orbs
                TrailOrbSpecs.forEach { spec ->
                    val localMs = tMs - spec.delayMs
                    if (localMs in 0f..450f) {
                        val raw = (localMs / 450f).coerceIn(0f, 1f)
                        val eased = FlightLaunchEasing.transform(raw)
                        val pos = pointAt(eased)
                        val orbScale = if (raw < 0.35f) {
                            spec.scalePeak * (0.45f + 0.55f * (raw / 0.35f))
                        } else {
                            spec.scalePeak * (1f - 0.72f * ((raw - 0.35f) / 0.65f))
                        }
                        val orbAlpha = if (raw < 0.25f) {
                            spec.opacityPeak * (raw / 0.25f)
                        } else {
                            spec.opacityPeak * (1f - (raw - 0.25f) / 0.75f)
                        }.coerceIn(0f, 1f)
                        val radius = (srcW * 0.52f) * spec.sizeRatio * orbScale
                        if (radius > 1f && orbAlpha > 0.01f) {
                            drawCircle(
                                brush = Brush.radialGradient(
                                    colors = listOf(
                                        Color.White.copy(alpha = orbAlpha * 0.95f),
                                        flight.accentColor.copy(alpha = orbAlpha * 0.72f),
                                        Color.Transparent,
                                    ),
                                    center = pos,
                                    radius = radius * 1.45f,
                                ),
                                radius = radius * 1.45f,
                                center = pos,
                            )
                        }
                    }
                }

                // 3) Landing impact ring around the mini cover
                if (tMs >= 460f) {
                    val impRaw = ((tMs - 460f) / 420f).coerceIn(0f, 1f)
                    val impEased = FastOutSlowInEasing.transform(impRaw)
                    val ringScale = 0.82f + (1.72f - 0.82f) * impEased
                    val ringAlpha = (1f - impEased).coerceIn(0f, 1f)
                    val baseR = dstSize * 0.58f
                    if (ringAlpha > 0.01f) {
                        drawCircle(
                            color = flight.accentColor.copy(alpha = ringAlpha * 0.92f),
                            radius = baseR * ringScale,
                            center = dstCenter,
                            style = Stroke(width = 3.2.dp.toPx() * (1f - impEased * 0.45f)),
                        )
                        drawCircle(
                            color = Color.White.copy(alpha = ringAlpha * 0.78f),
                            radius = baseR * (ringScale * 0.88f),
                            center = dstCenter,
                            style = Stroke(width = 1.6.dp.toPx()),
                        )
                    }
                }
            }

            // Flying rounded cover thumbnail with glowing aura
            if (tMs < 465f) {
                Box(
                    modifier = Modifier
                        .size(baseCoverDp)
                        .graphicsLayer {
                            translationX = coverPos.x - srcW * 0.5f
                            translationY = coverPos.y - srcH * 0.5f
                            scaleX = coverScale
                            scaleY = coverScale
                            rotationZ = coverTilt
                            alpha = coverAlpha
                        }
                        .shadow(
                            elevation = 10.dp,
                            shape = RoundedCornerShape(10.dp),
                            ambientColor = flight.accentColor,
                            spotColor = flight.accentColor,
                        )
                        .clip(RoundedCornerShape(10.dp))
                        .border(1.5.dp, Color.White.copy(alpha = 0.96f), RoundedCornerShape(10.dp))
                        .background(flight.accentColor.copy(alpha = 0.25f)),
                ) {
                    TrackCoverImage(
                        coverUri = flight.coverUri,
                        defaultCoverUri = defaultCoverUri,
                        defaultCoverOpacity = defaultCoverOpacity,
                        contentDescription = "",
                        modifier = Modifier.fillMaxSize(),
                    )
                }
            }
        }
    }
}

/**
 * Song row wrapper replicating the web preview's `.tnhac-row-press` and `triggerListRowTapGlow`:
 * - Non-blocking initial pointer coordinate capture (never fights LazyColumn scroll)
 * - Row squeeze & spring bounce: 1.0 -> 0.982 (10%) -> 1.004 (45%) -> 1.0 (420ms)
 * - Luminous background glow wash & 4dp left accent stripe flash
 * - Expanding 48dp radial light burst centered at exact tap point (380ms)
 * - Persistent 3.5dp left accent bar when row is active
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
fun TnhacSongRowContainer(
    isActive: Boolean,
    accentColor: Color,
    activeBgColor: Color,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    rowHeight: Dp? = null,
    horizontalPadding: Dp = 10.dp,
    verticalPadding: Dp = 6.dp,
    onLongClick: (() -> Unit)? = null,
    content: @Composable RowScope.() -> Unit,
) {
    val interactionSource = remember { MutableInteractionSource() }
    var tapOffset by remember { mutableStateOf(Offset.Unspecified) }
    var burstSeq by remember { mutableIntStateOf(0) }
    val burstProgress = remember { Animatable(1f) }

    LaunchedEffect(burstSeq) {
        if (burstSeq > 0) {
            burstProgress.snapTo(0f)
            burstProgress.animateTo(
                targetValue = 1f,
                animationSpec = tween(durationMillis = 420, easing = LinearEasing),
            )
        }
    }

    val t = burstProgress.value
    val isBursting = burstSeq > 0 && t < 1f

    val rowScale = if (!isBursting) {
        1f
    } else when {
        t < 0.10f -> 1f - 0.018f * (t / 0.10f)
        t < 0.45f -> 0.982f + 0.022f * ((t - 0.10f) / 0.35f)
        else -> 1.004f - 0.004f * ((t - 0.45f) / 0.55f)
    }

    val washAlpha = if (!isBursting) {
        0f
    } else when {
        t < 0.40f -> 0.34f - 0.10f * (t / 0.40f)
        else -> 0.24f * (1f - (t - 0.40f) / 0.60f)
    }.coerceIn(0f, 0.36f)

    val stripeAlpha = if (!isBursting) {
        0f
    } else when {
        t < 0.35f -> 0.98f - 0.26f * (t / 0.35f)
        else -> 0.72f * (1f - (t - 0.35f) / 0.65f)
    }.coerceIn(0f, 1f)

    val heightMod = if (rowHeight != null) Modifier.height(rowHeight) else Modifier

    Box(
        modifier = modifier
            .fillMaxWidth()
            .then(heightMod)
            .clipToBounds()
            .graphicsLayer {
                scaleX = rowScale
                scaleY = rowScale
            }
            .background(if (isActive) activeBgColor else Color.Transparent)
            .drawBehind {
                if (washAlpha > 0.005f) {
                    drawRect(color = accentColor.copy(alpha = washAlpha))
                }
                if (isBursting) {
                    val radialT = (t / (380f / 420f)).coerceIn(0f, 1f)
                    val eased = FastOutSlowInEasing.transform(radialT)
                    val radius = 24.dp.toPx() * (0.35f + (2.6f - 0.35f) * eased)
                    val alpha = (0.95f * (1f - eased)).coerceIn(0f, 1f)
                    val center = if (tapOffset != Offset.Unspecified) {
                        tapOffset
                    } else {
                        Offset(size.width * 0.5f, size.height * 0.5f)
                    }
                    if (alpha > 0.01f && radius > 1f) {
                        drawCircle(
                            brush = Brush.radialGradient(
                                colors = listOf(
                                    Color.White.copy(alpha = alpha * 0.90f),
                                    accentColor.copy(alpha = alpha * 0.62f),
                                    Color.Transparent,
                                ),
                                center = center,
                                radius = radius,
                            ),
                            radius = radius,
                            center = center,
                        )
                    }
                }
            }
            .pointerInput(Unit) {
                awaitPointerEventScope {
                    while (true) {
                        val event = awaitPointerEvent(PointerEventPass.Initial)
                        val down = event.changes.firstOrNull { it.changedToDown() }
                        if (down != null) {
                            tapOffset = down.position
                        }
                    }
                }
            }
            .combinedClickable(
                interactionSource = interactionSource,
                indication = null,
                onClick = {
                    burstSeq += 1
                    onClick()
                },
                onLongClick = onLongClick,
            ),
    ) {
        // Persistent subtle active left bar
        if (isActive) {
            Box(
                modifier = Modifier
                    .align(Alignment.CenterStart)
                    .width(3.5.dp)
                    .fillMaxHeight(0.76f)
                    .clip(RoundedCornerShape(topEnd = 4.dp, bottomEnd = 4.dp))
                    .background(accentColor),
            )
        }

        // Flash 4dp glowing left accent stripe on tap
        if (stripeAlpha > 0.01f) {
            Box(
                modifier = Modifier
                    .align(Alignment.CenterStart)
                    .width(4.dp)
                    .fillMaxHeight()
                    .background(accentColor.copy(alpha = stripeAlpha)),
            )
        }

        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier
                .fillMaxWidth()
                .then(if (rowHeight != null) Modifier.fillMaxHeight() else Modifier)
                .padding(horizontal = horizontalPadding, vertical = verticalPadding),
            content = content,
        )
    }
}
