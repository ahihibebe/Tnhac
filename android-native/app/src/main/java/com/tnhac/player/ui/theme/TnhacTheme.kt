package com.tnhac.player.ui.theme

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.tnhac.player.model.AppearanceSettings
import com.tnhac.player.model.PlayButtonStyle
import com.tnhac.player.model.UiThemeColor

data class ColorPreset(val hex: Long, val label: String)

val VISUALIZER_COLOR_PRESETS = listOf(
    ColorPreset(0xFF0EA5E9L, "Xanh trời"),
    ColorPreset(0xFF6366F1L, "Xanh chàm"),
    ColorPreset(0xFF10B981L, "Ngọc lục"),
    ColorPreset(0xFFF43F5EL, "Hồng đỏ"),
    ColorPreset(0xFFF59E0BL, "Vàng hổ phách"),
    ColorPreset(0xFFA855F7L, "Tím neon"),
    ColorPreset(0xFFFFFFFFL, "Trắng sáng"),
)

@Immutable
data class TnhacUiPalette(
    val colorId: UiThemeColor,
    val label: String,
    val accent: Color,
    val accentStrong: Color,
    val accentSoftBg: Color,
    val accentBorder: Color,
    val heading: Color,
    val subtitle: Color,
    val muted: Color,
    val shellGradientTop: Color,
    val shellGradientBottom: Color,
    val activeRowBg: Color,
    val chipActiveBg: Color,
    val chipActiveBorder: Color,
    val indicatorColor: Color,
    val seekbarTrack: Color,
    val seekbarFillStart: Color,
    val seekbarFillEnd: Color,
    val karaokeHighlight: Color,
    val folderSelectedBorder: Color,
    val tickerText: Color,
)

private val PINK_PALETTE = TnhacUiPalette(
    colorId = UiThemeColor.PINK,
    label = "Hồng phấn",
    accent = Color(0xFFDB2777),
    accentStrong = Color(0xFFBE185D),
    accentSoftBg = Color(0xFFFDF2F8),
    accentBorder = Color(0xFFF9A8D4),
    heading = Color(0xFF9D174D),
    subtitle = Color(0xFFBE185D),
    muted = Color(0xBD9D174D),
    shellGradientTop = Color(0xFFFFF1F2),
    shellGradientBottom = Color(0xFFFCE7F3),
    activeRowBg = Color(0x8CFCE7F3),
    chipActiveBg = Color(0xF2FDF2F8),
    chipActiveBorder = Color(0xFFF472B6),
    indicatorColor = Color(0xFFE63E88),
    seekbarTrack = Color(0xE6FCE7F3),
    seekbarFillStart = Color(0xFFF472B6),
    seekbarFillEnd = Color(0xFFF43F5E),
    karaokeHighlight = Color(0xFFF9A8D4),
    folderSelectedBorder = Color(0xFFEC4899),
    tickerText = Color(0xFFBE185D),
)

private val SKY_PALETTE = TnhacUiPalette(
    colorId = UiThemeColor.SKY,
    label = "Xanh dương",
    accent = Color(0xFF0284C7),
    accentStrong = Color(0xFF0369A1),
    accentSoftBg = Color(0xFFF0F9FF),
    accentBorder = Color(0xFF7DD3FC),
    heading = Color(0xFF0F172A),
    subtitle = Color(0xFF475569),
    muted = Color(0xFF64748B),
    shellGradientTop = Color(0xFFF0F9FF),
    shellGradientBottom = Color(0xFFE0E7FF),
    activeRowBg = Color(0x8CE0F2FE),
    chipActiveBg = Color(0xE6F0F9FF),
    chipActiveBorder = Color(0xFF0EA5E9),
    indicatorColor = Color(0xE60284C7),
    seekbarTrack = Color(0xE6E2E8F0),
    seekbarFillStart = Color(0xFF38BDF8),
    seekbarFillEnd = Color(0xFF0284C7),
    karaokeHighlight = Color(0xFF7DD3FC),
    folderSelectedBorder = Color(0xFF0EA5E9),
    tickerText = Color(0xFF0369A1),
)

private val VIOLET_PALETTE = TnhacUiPalette(
    colorId = UiThemeColor.VIOLET,
    label = "Tím pastel",
    accent = Color(0xFF7C3AED),
    accentStrong = Color(0xFF6D28D9),
    accentSoftBg = Color(0xFFF5F3FF),
    accentBorder = Color(0xFFC4B5FD),
    heading = Color(0xFF4C1D95),
    subtitle = Color(0xFF6D28D9),
    muted = Color(0xBD5B21B6),
    shellGradientTop = Color(0xFFF5F3FF),
    shellGradientBottom = Color(0xFFFAE8FF),
    activeRowBg = Color(0x8CEDE9FE),
    chipActiveBg = Color(0xF2F5F3FF),
    chipActiveBorder = Color(0xFF8B5CF6),
    indicatorColor = Color(0xE68B5CF6),
    seekbarTrack = Color(0xE6EDE9FE),
    seekbarFillStart = Color(0xFFA78BFA),
    seekbarFillEnd = Color(0xFF9333EA),
    karaokeHighlight = Color(0xFFC4B5FD),
    folderSelectedBorder = Color(0xFF8B5CF6),
    tickerText = Color(0xFF6D28D9),
)

private val EMERALD_PALETTE = TnhacUiPalette(
    colorId = UiThemeColor.EMERALD,
    label = "Xanh ngọc",
    accent = Color(0xFF059669),
    accentStrong = Color(0xFF047857),
    accentSoftBg = Color(0xFFECFDF5),
    accentBorder = Color(0xFF6EE7B7),
    heading = Color(0xFF064E3B),
    subtitle = Color(0xFF047857),
    muted = Color(0xBD065F46),
    shellGradientTop = Color(0xFFECFDF5),
    shellGradientBottom = Color(0xFFCCFBF1),
    activeRowBg = Color(0x8CD1FAE5),
    chipActiveBg = Color(0xF2ECFDF5),
    chipActiveBorder = Color(0xFF10B981),
    indicatorColor = Color(0xE610B981),
    seekbarTrack = Color(0xE6D1FAE5),
    seekbarFillStart = Color(0xFF34D399),
    seekbarFillEnd = Color(0xFF0D9488),
    karaokeHighlight = Color(0xFF6EE7B7),
    folderSelectedBorder = Color(0xFF10B981),
    tickerText = Color(0xFF047857),
)

private val AMBER_PALETTE = TnhacUiPalette(
    colorId = UiThemeColor.AMBER,
    label = "Hổ phách",
    accent = Color(0xFFD97706),
    accentStrong = Color(0xFFB45309),
    accentSoftBg = Color(0xFFFFFBEB),
    accentBorder = Color(0xFFFCD34D),
    heading = Color(0xFF78350F),
    subtitle = Color(0xFFB45309),
    muted = Color(0xBD92400E),
    shellGradientTop = Color(0xFFFFFBEB),
    shellGradientBottom = Color(0xFFFFEDD5),
    activeRowBg = Color(0x8CFEF3C7),
    chipActiveBg = Color(0xF2FFFBEB),
    chipActiveBorder = Color(0xFFF59E0B),
    indicatorColor = Color(0xE6F59E0B),
    seekbarTrack = Color(0xE6FEF3C7),
    seekbarFillStart = Color(0xFFFBBF24),
    seekbarFillEnd = Color(0xFFF97316),
    karaokeHighlight = Color(0xFFFDE68A),
    folderSelectedBorder = Color(0xFFF59E0B),
    tickerText = Color(0xFFB45309),
)

private val BLACK_PALETTE = TnhacUiPalette(
    colorId = UiThemeColor.BLACK,
    label = "Đen",
    accent = Color(0xFF18181B),
    accentStrong = Color(0xFF09090B),
    accentSoftBg = Color(0xFFF4F4F5),
    accentBorder = Color(0xFF71717A),
    heading = Color(0xFF09090B),
    subtitle = Color(0xFF27272A),
    muted = Color(0xFF52525B),
    shellGradientTop = Color(0xFFF4F4F5),
    shellGradientBottom = Color(0xFFE4E4E7),
    activeRowBg = Color(0x99E4E4E7),
    chipActiveBg = Color(0xF2F4F4F5),
    chipActiveBorder = Color(0xFF27272A),
    indicatorColor = Color(0xFF18181B),
    seekbarTrack = Color(0xE6E4E4E7),
    seekbarFillStart = Color(0xFF52525B),
    seekbarFillEnd = Color(0xFF09090B),
    karaokeHighlight = Color(0xFFE4E4E7),
    folderSelectedBorder = Color(0xFF18181B),
    tickerText = Color(0xFF18181B),
)

private val WHITE_PALETTE = TnhacUiPalette(
    colorId = UiThemeColor.WHITE,
    label = "Trắng",
    accent = Color(0xFF475569),
    accentStrong = Color(0xFF334155),
    accentSoftBg = Color(0xFFFFFFFF),
    accentBorder = Color(0xFFCBD5E1),
    heading = Color(0xFF0F172A),
    subtitle = Color(0xFF334155),
    muted = Color(0xFF64748B),
    shellGradientTop = Color(0xFFFFFFFF),
    shellGradientBottom = Color(0xFFF8FAFC),
    activeRowBg = Color(0xB3FFFFFF),
    chipActiveBg = Color(0xFFFFFFFF),
    chipActiveBorder = Color(0xFF94A3B8),
    indicatorColor = Color(0xFF64748B),
    seekbarTrack = Color(0xCCF1F5F9),
    seekbarFillStart = Color(0xFFCBD5E1),
    seekbarFillEnd = Color(0xFF64748B),
    karaokeHighlight = Color(0xFFFFFFFF),
    folderSelectedBorder = Color(0xFF94A3B8),
    tickerText = Color(0xFF334155),
)

fun resolveUiPalette(appearance: AppearanceSettings): TnhacUiPalette {
    val resolvedColor = when (appearance.uiThemeColor) {
        UiThemeColor.AUTO -> if (appearance.playButtonStyle == PlayButtonStyle.CAT_PAW) UiThemeColor.PINK else UiThemeColor.SKY
        else -> appearance.uiThemeColor
    }
    return when (resolvedColor) {
        UiThemeColor.PINK, UiThemeColor.AUTO -> PINK_PALETTE
        UiThemeColor.SKY -> SKY_PALETTE
        UiThemeColor.VIOLET -> VIOLET_PALETTE
        UiThemeColor.EMERALD -> EMERALD_PALETTE
        UiThemeColor.AMBER -> AMBER_PALETTE
        UiThemeColor.BLACK -> BLACK_PALETTE
        UiThemeColor.WHITE -> WHITE_PALETTE
    }
}

fun paletteForColor(color: UiThemeColor, fallbackStyle: PlayButtonStyle = PlayButtonStyle.CAT_PAW): TnhacUiPalette =
    when (color) {
        UiThemeColor.AUTO -> if (fallbackStyle == PlayButtonStyle.CAT_PAW) PINK_PALETTE else SKY_PALETTE
        UiThemeColor.PINK -> PINK_PALETTE
        UiThemeColor.SKY -> SKY_PALETTE
        UiThemeColor.VIOLET -> VIOLET_PALETTE
        UiThemeColor.EMERALD -> EMERALD_PALETTE
        UiThemeColor.AMBER -> AMBER_PALETTE
        UiThemeColor.BLACK -> BLACK_PALETTE
        UiThemeColor.WHITE -> WHITE_PALETTE
    }

val LocalTnhacPalette = staticCompositionLocalOf { PINK_PALETTE }

private val TnhacTypography = Typography(
    titleLarge = TextStyle(fontSize = 18.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = (-0.3).sp),
    titleMedium = TextStyle(fontSize = 15.sp, fontWeight = FontWeight.Bold),
    bodyMedium = TextStyle(fontSize = 13.5.sp, fontWeight = FontWeight.Normal),
    labelMedium = TextStyle(fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold),
)

@Composable
fun TnhacTheme(
    appearance: AppearanceSettings = AppearanceSettings(),
    content: @Composable () -> Unit,
) {
    val palette = resolveUiPalette(appearance)
    val colors = lightColorScheme(
        primary = palette.accent,
        onPrimary = Color.White,
        primaryContainer = palette.accentSoftBg,
        onPrimaryContainer = palette.heading,
        secondary = palette.accentStrong,
        background = Color.White,
        surface = Color.White,
        surfaceVariant = palette.accentSoftBg,
        onBackground = palette.heading,
        onSurface = palette.heading,
        onSurfaceVariant = palette.muted,
        outline = palette.accentBorder,
    )

    CompositionLocalProvider(LocalTnhacPalette provides palette) {
        MaterialTheme(
            colorScheme = colors,
            typography = TnhacTypography,
            content = content,
        )
    }
}

fun Modifier.tnhacGlassPanel(
    shape: Shape,
    alpha: Float = 0.92f,
    glass3d: Boolean = true,
    cornerRadius: Dp = 20.dp,
): Modifier = composed {
    val clamped = alpha.coerceIn(0.32f, 0.98f)
    if (glass3d) {
        val topAlpha = (clamped * 0.96f + 0.04f).coerceIn(0f, 0.98f)
        val midAlpha = (clamped * 0.86f).coerceIn(0f, 0.96f)
        val botAlpha = (clamped * 0.78f).coerceIn(0f, 0.94f)
        this
            .shadow(elevation = 8.dp, shape = shape, clip = false, ambientColor = Color(0x1F0F172A), spotColor = Color(0x260F172A))
            .clip(shape)
            .background(
                Brush.linearGradient(
                    colors = listOf(
                        Color.White.copy(alpha = topAlpha),
                        Color(0xFFF8FAFC).copy(alpha = midAlpha),
                        Color(0xFFF1F5F9).copy(alpha = botAlpha),
                    ),
                    start = Offset(0f, 0f),
                    end = Offset(900f, 1200f),
                )
            )
            .drawBehind {
                val r = cornerRadius.toPx()
                // Crisp outer bottom-right bevel shadow stroke
                drawRoundRect(
                    brush = Brush.linearGradient(
                        colors = listOf(
                            Color.White.copy(alpha = 0.96f),
                            Color(0xFFCBD5E1).copy(alpha = 0.62f),
                            Color(0xFF94A3B8).copy(alpha = 0.50f),
                        ),
                        start = Offset.Zero,
                        end = Offset(size.width, size.height),
                    ),
                    cornerRadius = CornerRadius(r, r),
                    style = Stroke(width = 1.6.dp.toPx()),
                )
                // Inner top highlight sheen line
                val inset = 1.2.dp.toPx()
                drawLine(
                    brush = Brush.horizontalGradient(
                        colors = listOf(
                            Color.White.copy(alpha = 0.1f),
                            Color.White.copy(alpha = 0.92f),
                            Color.White.copy(alpha = 0.1f),
                        )
                    ),
                    start = Offset(r * 0.6f, inset),
                    end = Offset((size.width - r * 0.6f).coerceAtLeast(r * 0.6f), inset),
                    strokeWidth = 1.1.dp.toPx(),
                )
            }
    } else {
        this
            .shadow(elevation = 2.dp, shape = shape, clip = false, ambientColor = Color(0x140F172A), spotColor = Color(0x140F172A))
            .clip(shape)
            .background(Color.White.copy(alpha = clamped.coerceAtLeast(0.88f)))
            .border(1.dp, Color(0xFFE2E8F0).copy(alpha = 0.95f), shape)
    }
}

fun Modifier.tnhacGlassBar(
    alpha: Float = 0.92f,
    glass3d: Boolean = true,
    isTopBar: Boolean = false,
): Modifier = composed {
    val clamped = alpha.coerceIn(0.0f, 0.98f)
    if (glass3d) {
        this
            .background(
                Brush.verticalGradient(
                    colors = listOf(
                        Color.White.copy(alpha = (clamped * 0.98f + 0.02f).coerceIn(0f, 0.98f)),
                        Color(0xFFF8FAFC).copy(alpha = (clamped * 0.90f).coerceIn(0f, 0.96f)),
                    )
                )
            )
            .drawBehind {
                val edgeY = if (isTopBar) size.height - 0.75.dp.toPx() else 0.75.dp.toPx()
                val edgeColor = if (isTopBar) Color(0xFF94A3B8).copy(alpha = 0.34f) else Color.White.copy(alpha = 0.95f)
                drawLine(
                    color = edgeColor,
                    start = Offset(0f, edgeY),
                    end = Offset(size.width, edgeY),
                    strokeWidth = if (isTopBar) 1.dp.toPx() else 1.4.dp.toPx(),
                )
                if (!isTopBar) {
                    drawLine(
                        color = Color(0xFF94A3B8).copy(alpha = 0.22f),
                        start = Offset(0f, 0f),
                        end = Offset(size.width, 0f),
                        strokeWidth = 0.75.dp.toPx(),
                    )
                }
            }
    } else {
        this
            .background(Color.White.copy(alpha = clamped.coerceAtLeast(0.88f)))
            .drawBehind {
                val edgeY = if (isTopBar) size.height - 0.5.dp.toPx() else 0.5.dp.toPx()
                drawLine(
                    color = Color(0xFFE2E8F0).copy(alpha = 0.95f),
                    start = Offset(0f, edgeY),
                    end = Offset(size.width, edgeY),
                    strokeWidth = 1.dp.toPx(),
                )
            }
    }
}

fun Modifier.tnhacGlassSub(
    shape: Shape,
    glass3d: Boolean = true,
): Modifier = if (glass3d) {
    this
        .shadow(elevation = 2.dp, shape = shape, clip = false, ambientColor = Color(0x180F172A), spotColor = Color(0x140F172A))
        .clip(shape)
        .background(
            Brush.linearGradient(
                colors = listOf(
                    Color.White.copy(alpha = 0.88f),
                    Color(0xFFF8FAFC).copy(alpha = 0.74f),
                    Color(0xFFE2E8F0).copy(alpha = 0.58f),
                )
            )
        )
        .border(
            width = 1.dp,
            brush = Brush.linearGradient(
                colors = listOf(
                    Color.White.copy(alpha = 0.96f),
                    Color(0xFF94A3B8).copy(alpha = 0.34f),
                )
            ),
            shape = shape,
        )
} else {
    this
        .clip(shape)
        .background(Color(0xFFF8FAFC).copy(alpha = 0.94f))
        .border(1.dp, Color(0xFFE2E8F0).copy(alpha = 0.95f), shape)
}

fun Modifier.tnhacGlassInner(
    shape: Shape,
    glass3d: Boolean = true,
): Modifier = if (glass3d) {
    this
        .clip(shape)
        .background(
            Brush.linearGradient(
                colors = listOf(
                    Color.White.copy(alpha = 0.38f),
                    Color.White.copy(alpha = 0.14f),
                    Color(0xFFF1F5F9).copy(alpha = 0.26f),
                )
            )
        )
        .border(
            width = 1.dp,
            brush = Brush.linearGradient(
                colors = listOf(
                    Color.White.copy(alpha = 0.88f),
                    Color(0xFF94A3B8).copy(alpha = 0.26f),
                )
            ),
            shape = shape,
        )
} else {
    this
        .clip(shape)
        .background(Color(0xFFF8FAFC).copy(alpha = 0.70f))
        .border(1.dp, Color(0xFFE2E8F0).copy(alpha = 0.85f), shape)
}
