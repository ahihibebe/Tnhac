package com.tnhac.player.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

data class ColorPreset(val hex: Long, val label: String)

val ACCENT_COLOR_PRESETS = listOf(
    ColorPreset(0xFF0EA5E9L, "Xanh trời"),
    ColorPreset(0xFF6366F1L, "Xanh chàm"),
    ColorPreset(0xFF10B981L, "Ngọc lục"),
    ColorPreset(0xFFF43F5EL, "Hồng đỏ"),
    ColorPreset(0xFFF59E0BL, "Vàng hổ phách"),
    ColorPreset(0xFFA855F7L, "Tím neon"),
)

val VISUALIZER_COLOR_PRESETS = ACCENT_COLOR_PRESETS + ColorPreset(0xFFFFFFFFL, "Trắng sáng")

private val TnhacTypography = Typography(
    titleLarge = TextStyle(fontSize = 20.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.3).sp),
    titleMedium = TextStyle(fontSize = 16.sp, fontWeight = FontWeight.SemiBold),
    bodyMedium = TextStyle(fontSize = 14.sp, fontWeight = FontWeight.Normal),
    labelMedium = TextStyle(fontSize = 12.sp, fontWeight = FontWeight.SemiBold),
)

@Composable
fun TnhacTheme(
    accentHex: Long = 0xFF0EA5E9L,
    content: @Composable () -> Unit,
) {
    val accent = Color(accentHex)
    val colors = lightColorScheme(
        primary = accent,
        onPrimary = Color.White,
        primaryContainer = accent.copy(alpha = 0.14f),
        onPrimaryContainer = Color(0xFF0F172A),
        secondary = accent.copy(alpha = 0.85f),
        background = Color(0xFFF8FAFC),
        surface = Color.White,
        surfaceVariant = Color(0xFFF1F5F9),
        onBackground = Color(0xFF0F172A),
        onSurface = Color(0xFF0F172A),
        onSurfaceVariant = Color(0xFF475569),
        outline = Color(0xFFCBD5E1),
    )

    MaterialTheme(
        colorScheme = colors,
        typography = TnhacTypography,
        content = content,
    )
}
