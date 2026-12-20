package com.tnhac.player.widget

import android.appwidget.AppWidgetManager
import android.content.Context
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.RadialGradient
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.TypedValue
import android.widget.RemoteViews
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Shared 3D crystal-glass Bitmap renderer, responsive sizing resolver, and theme palette
 * for all TNhac home-screen widgets.
 */
internal object WidgetGlassRenderer {

    const val PREFS_NAME = "tnhac_widget_state"
    const val KEY_TITLE = "title"
    const val KEY_ARTIST = "artist"
    const val KEY_COVER_URI = "cover_uri"
    const val KEY_IS_PLAYING = "is_playing"
    const val KEY_POSITION_MS = "position_ms"
    const val KEY_DURATION_MS = "duration_ms"
    const val KEY_GLASS_OPACITY = "glass_opacity"
    const val KEY_GLASS_3D = "glass_3d_enabled"
    const val KEY_THEME_COLOR = "ui_theme_color"
    const val KEY_PLAY_STYLE = "play_button_style"

    const val KEY_LYRIC_PREV = "lyric_prev"
    const val KEY_LYRIC_ACTIVE = "lyric_active"
    const val KEY_LYRIC_PROGRESS = "lyric_progress"
    const val KEY_LYRIC_NEXT1 = "lyric_next1"
    const val KEY_LYRIC_NEXT2 = "lyric_next2"
    const val KEY_LYRIC_NEXT3 = "lyric_next3"

    data class ThemeColors(
        val accent: Int,
        val accentStrong: Int,
        val accentBorder: Int,
        val heading: Int,
        val muted: Int,
        val fillStart: Int,
        val fillEnd: Int,
        val softTint: Int,
    )

    fun resolveTheme(themeColorId: String?, playStyleId: String?): ThemeColors {
        val isCatPaw = (playStyleId ?: "cat-paw") == "cat-paw"
        val resolved = when (themeColorId?.lowercase()) {
            "pink" -> "pink"
            "sky" -> "sky"
            "violet" -> "violet"
            "emerald" -> "emerald"
            "amber" -> "amber"
            "black" -> "black"
            "white" -> "white"
            else -> if (isCatPaw) "pink" else "sky"
        }
        return when (resolved) {
            "sky" -> ThemeColors(
                accent = 0xFF0284C7.toInt(),
                accentStrong = 0xFF0369A1.toInt(),
                accentBorder = 0xFF7DD3FC.toInt(),
                heading = 0xFF0F172A.toInt(),
                muted = 0xD9334155.toInt(),
                fillStart = 0xFF38BDF8.toInt(),
                fillEnd = 0xFF0284C7.toInt(),
                softTint = 0xFFF0F9FF.toInt(),
            )
            "violet" -> ThemeColors(
                accent = 0xFF7C3AED.toInt(),
                accentStrong = 0xFF6D28D9.toInt(),
                accentBorder = 0xFFC4B5FD.toInt(),
                heading = 0xFF4C1D95.toInt(),
                muted = 0xD95B21B6.toInt(),
                fillStart = 0xFFA78BFA.toInt(),
                fillEnd = 0xFF9333EA.toInt(),
                softTint = 0xFFF5F3FF.toInt(),
            )
            "emerald" -> ThemeColors(
                accent = 0xFF059669.toInt(),
                accentStrong = 0xFF047857.toInt(),
                accentBorder = 0xFF6EE7B7.toInt(),
                heading = 0xFF064E3B.toInt(),
                muted = 0xD9065F46.toInt(),
                fillStart = 0xFF34D399.toInt(),
                fillEnd = 0xFF0D9488.toInt(),
                softTint = 0xFFECFDF5.toInt(),
            )
            "amber" -> ThemeColors(
                accent = 0xFFD97706.toInt(),
                accentStrong = 0xFFB45309.toInt(),
                accentBorder = 0xFFFCD34D.toInt(),
                heading = 0xFF78350F.toInt(),
                muted = 0xD992400E.toInt(),
                fillStart = 0xFFFBBF24.toInt(),
                fillEnd = 0xFFF97316.toInt(),
                softTint = 0xFFFFFBEB.toInt(),
            )
            "black" -> ThemeColors(
                accent = 0xFF18181B.toInt(),
                accentStrong = 0xFF09090B.toInt(),
                accentBorder = 0xFF71717A.toInt(),
                heading = 0xFF09090B.toInt(),
                muted = 0xD93F3F46.toInt(),
                fillStart = 0xFF52525B.toInt(),
                fillEnd = 0xFF09090B.toInt(),
                softTint = 0xFFF4F4F5.toInt(),
            )
            "white" -> ThemeColors(
                accent = 0xFF475569.toInt(),
                accentStrong = 0xFF334155.toInt(),
                accentBorder = 0xFFCBD5E1.toInt(),
                heading = 0xFF0F172A.toInt(),
                muted = 0xD9475569.toInt(),
                fillStart = 0xFFCBD5E1.toInt(),
                fillEnd = 0xFF64748B.toInt(),
                softTint = 0xFFFFFFFF.toInt(),
            )
            else -> ThemeColors( // pink
                accent = 0xFFDB2777.toInt(),
                accentStrong = 0xFFBE185D.toInt(),
                accentBorder = 0xFFF9A8D4.toInt(),
                heading = 0xFF831843.toInt(),
                muted = 0xD99D174D.toInt(),
                fillStart = 0xFFF472B6.toInt(),
                fillEnd = 0xFFF43F5E.toInt(),
                softTint = 0xFFFDF2F8.toInt(),
            )
        }
    }

    /**
     * Resolves real current widget (widthDp, heightDp) correctly on portrait & landscape phones.
     * In portrait Android stores portrait height inside OPTION_APPWIDGET_MAX_HEIGHT (NOT MIN_HEIGHT).
     */
    fun resolveWidgetSizeDp(
        context: Context,
        options: Bundle?,
        defaultW: Int,
        defaultH: Int,
    ): Pair<Int, Int> {
        if (options == null) return defaultW to defaultH
        val isPortrait = context.resources.configuration.orientation != Configuration.ORIENTATION_LANDSCAPE
        val minW = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0)
        val maxW = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, 0)
        val minH = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0)
        val maxH = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0)
        val w = if (isPortrait) {
            if (minW > 0) minW else defaultW
        } else {
            if (maxW > 0) maxW else if (minW > 0) minW else defaultW
        }
        val h = if (isPortrait) {
            if (maxH > 0) maxH else if (minH > 0) minH else defaultH
        } else {
            if (minH > 0) minH else defaultH
        }
        return w.coerceIn(104, 620) to h.coerceIn(56, 520)
    }

    /** Safely resizes a RemoteViews child view in dp on API 31+ (gracefully no-op on API 26–30). */
    fun setViewSquareDp(views: RemoteViews, viewId: Int, sizeDp: Float) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            views.setViewLayoutWidth(viewId, sizeDp, TypedValue.COMPLEX_UNIT_DIP)
            views.setViewLayoutHeight(viewId, sizeDp, TypedValue.COMPLEX_UNIT_DIP)
        }
    }

    /** Safely resizes a RemoteViews child view height in dp on API 31+. */
    fun setViewHeightDp(views: RemoteViews, viewId: Int, heightDp: Float) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            views.setViewLayoutHeight(viewId, heightDp, TypedValue.COMPLEX_UNIT_DIP)
        }
    }

    private fun withAlpha(color: Int, alpha01: Float): Int {
        val a = (alpha01.coerceIn(0f, 1f) * 255f).roundToInt().coerceIn(0, 255)
        return (color and 0x00FFFFFF) or (a shl 24)
    }

    /**
     * Renders a true 3D crystal-glass card Bitmap whose transparency follows glassOpacity (0.06..0.75)
     * faithfully — crystal clear at 6%, balanced frosted 3D glass at 22%, thick milk glass at 75% —
     * while keeping bright bevel highlights, bottom-right depth rim, specular glass sheen, and soft
     * drop shadow unmistakable across every wallpaper.
     */
    fun renderGlass3dCard(
        widthDp: Int,
        heightDp: Int,
        outerRadiusDp: Float,
        glassOpacity: Float,
        glass3dEnabled: Boolean,
        density: Float,
        accentColor: Int,
    ): Bitmap {
        val safeDensity = density.coerceIn(1.2f, 2.2f)
        val clampedWDp = widthDp.coerceIn(104, 580)
        val clampedHDp = heightDp.coerceIn(56, 500)
        val rawW = (clampedWDp * safeDensity).roundToInt()
        val rawH = (clampedHDp * safeDensity).roundToInt()
        // CRITICAL: Keep total ARGB_8888 pixels <= ~82,000 (~328 KB) so RemoteViews
        // NEVER exceed Android's 1 MB Binder IPC limit (which silently drops updates!).
        val maxDimScale = min(400f / rawW.toFloat(), 320f / rawH.toFloat())
        val areaScale = kotlin.math.sqrt(80_000f / max(1f, rawW.toFloat() * rawH.toFloat()))
        val scaleDown = min(1f, min(maxDimScale, areaScale))
        val w = max(112, (rawW * scaleDown).roundToInt())
        val h = max(60, (rawH * scaleDown).roundToInt())
        val px = safeDensity * scaleDown

        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)

        val padBottom = if (glass3dEnabled) 4.8f * px else 1.2f * px
        val padSide = if (glass3dEnabled) 2.6f * px else 1.2f * px
        val padTop = if (glass3dEnabled) 1.6f * px else 1.2f * px
        val outerRect = RectF(padSide, padTop, w - padSide, h - padBottom)
        val outerR = (outerRadiusDp * px).coerceAtMost(min(outerRect.width(), outerRect.height()) * 0.36f)

        // True linear transparency mapped cleanly from 6% (crystal clear!) -> 75% (frosted milk glass!)
        val g = glassOpacity.coerceIn(0.06f, 0.90f)

        if (glass3dEnabled) {
            // Outer-only floating elevation drop shadow (punches out interior via DST_OUT
            // so translucent white glass stays luminous crystal instead of turning smoky grey!)
            val layerSave = canvas.saveLayer(0f, 0f, w.toFloat(), h.toFloat(), null)
            for (layer in 0 until 4) {
                val expand = (layer + 1) * 0.95f * px
                val shRect = RectF(
                    outerRect.left - expand * 0.25f,
                    outerRect.top + (1.5f + layer * 0.9f) * px,
                    outerRect.right + expand * 0.25f,
                    outerRect.bottom + expand * 0.85f,
                )
                paint.xfermode = null
                paint.style = Paint.Style.FILL
                paint.shader = null
                paint.color = withAlpha(0xFF0F172A.toInt(), 0.12f - layer * 0.024f)
                canvas.drawRoundRect(shRect, outerR + expand * 0.3f, outerR + expand * 0.3f, paint)
            }
            paint.xfermode = PorterDuffXfermode(PorterDuff.Mode.DST_OUT)
            paint.color = Color.BLACK
            canvas.drawRoundRect(outerRect, outerR, outerR, paint)
            paint.xfermode = null
            canvas.restoreToCount(layerSave)
        }

        // Main translucent glass body (respects g faithfully!)
        val topBodyA = (g * 1.05f + 0.02f).coerceIn(0.05f, 0.92f)
        val midBodyA = (g * 0.88f).coerceIn(0.03f, 0.85f)
        val botBodyA = (g * 0.95f + 0.01f).coerceIn(0.04f, 0.88f)
        paint.style = Paint.Style.FILL
        paint.shader = LinearGradient(
            outerRect.left,
            outerRect.top,
            outerRect.right,
            outerRect.bottom,
            intArrayOf(
                withAlpha(Color.WHITE, topBodyA),
                withAlpha(Color.WHITE, midBodyA),
                withAlpha(0xFFE2E8F0.toInt(), botBodyA),
            ),
            floatArrayOf(0f, 0.50f, 1f),
            Shader.TileMode.CLAMP,
        )
        canvas.drawRoundRect(outerRect, outerR, outerR, paint)

        if (glass3dEnabled) {
            canvas.save()
            val clipPath = Path().apply { addRoundRect(outerRect, outerR, outerR, Path.Direction.CW) }
            canvas.clipPath(clipPath)

            // Subtle ambient theme refraction glow in bottom-left corner
            paint.shader = RadialGradient(
                outerRect.left + outerRect.width() * 0.16f,
                outerRect.bottom - outerRect.height() * 0.12f,
                max(outerRect.width(), outerRect.height()) * 0.65f,
                withAlpha(accentColor, (0.14f + g * 0.06f).coerceAtMost(0.22f)),
                withAlpha(accentColor, 0f),
                Shader.TileMode.CLAMP,
            )
            canvas.drawRect(outerRect, paint)

            // Glossy diagonal specular glass reflection (unmistakable 3D lens curve!)
            val sheenPath = Path().apply {
                moveTo(outerRect.left, outerRect.top)
                lineTo(outerRect.right, outerRect.top)
                lineTo(outerRect.right, outerRect.top + outerRect.height() * 0.28f)
                quadTo(
                    outerRect.centerX(),
                    outerRect.top + outerRect.height() * 0.50f,
                    outerRect.left,
                    outerRect.top + outerRect.height() * 0.42f,
                )
                close()
            }
            paint.shader = LinearGradient(
                outerRect.left,
                outerRect.top,
                outerRect.left,
                outerRect.top + outerRect.height() * 0.50f,
                withAlpha(Color.WHITE, (0.34f + g * 0.14f).coerceAtMost(0.50f)),
                withAlpha(Color.WHITE, 0.0f),
                Shader.TileMode.CLAMP,
            )
            canvas.drawPath(sheenPath, paint)

            // Bottom inner thickness shade (simulates real 3D glass slab depth)
            val slabRect = RectF(outerRect.left, outerRect.bottom - outerRect.height() * 0.18f, outerRect.right, outerRect.bottom)
            paint.shader = LinearGradient(
                slabRect.left,
                slabRect.top,
                slabRect.left,
                slabRect.bottom,
                withAlpha(0xFF0F172A.toInt(), 0f),
                withAlpha(0xFF0F172A.toInt(), 0.12f),
                Shader.TileMode.CLAMP,
            )
            canvas.drawRect(slabRect, paint)
            canvas.restore()

            // Crisp thin inner glass plate (keeps very low opacity crystal clear instead of milky!)
            val inset = 4.2f * px
            val innerRect = RectF(
                outerRect.left + inset,
                outerRect.top + inset,
                outerRect.right - inset,
                outerRect.bottom - inset,
            )
            val innerR = max(6f * px, outerR - inset)
            if (innerRect.width() > 24f && innerRect.height() > 24f) {
                paint.style = Paint.Style.FILL
                paint.shader = LinearGradient(
                    innerRect.left,
                    innerRect.top,
                    innerRect.right,
                    innerRect.bottom,
                    intArrayOf(
                        withAlpha(Color.WHITE, (g * 0.30f + 0.04f).coerceIn(0.05f, 0.34f)),
                        withAlpha(Color.WHITE, (g * 0.12f).coerceIn(0.01f, 0.14f)),
                        withAlpha(0xFFF1F5F9.toInt(), (g * 0.24f + 0.02f).coerceIn(0.03f, 0.28f)),
                    ),
                    floatArrayOf(0f, 0.55f, 1f),
                    Shader.TileMode.CLAMP,
                )
                canvas.drawRoundRect(innerRect, innerR, innerR, paint)

                // Inner specular bevel rim
                paint.style = Paint.Style.STROKE
                paint.strokeWidth = max(1f, 0.95f * px)
                paint.shader = LinearGradient(
                    innerRect.left,
                    innerRect.top,
                    innerRect.right,
                    innerRect.bottom,
                    intArrayOf(
                        withAlpha(Color.WHITE, 0.85f),
                        withAlpha(Color.WHITE, 0.18f),
                        withAlpha(0xFF475569.toInt(), 0.26f),
                    ),
                    floatArrayOf(0f, 0.52f, 1f),
                    Shader.TileMode.CLAMP,
                )
                canvas.drawRoundRect(innerRect, innerR, innerR, paint)
            }
        }

        // Bold outer 3D bevel edge (bright white top-left -> cool dark slate bottom-right!)
        paint.style = Paint.Style.STROKE
        paint.strokeWidth = max(1.4f, (if (glass3dEnabled) 2.0f else 1.0f) * px)
        paint.shader = LinearGradient(
            outerRect.left,
            outerRect.top,
            outerRect.right,
            outerRect.bottom,
            intArrayOf(
                withAlpha(Color.WHITE, 0.98f),
                withAlpha(Color.WHITE, 0.72f),
                withAlpha(0xFF64748B.toInt(), if (glass3dEnabled) 0.44f else 0.28f),
                withAlpha(0xFF334155.toInt(), if (glass3dEnabled) 0.50f else 0.30f),
            ),
            floatArrayOf(0f, 0.32f, 0.74f, 1f),
            Shader.TileMode.CLAMP,
        )
        canvas.drawRoundRect(outerRect, outerR, outerR, paint)

        return bmp
    }

    /**
     * Renders a crisp themed Play/Pause circular 3D glossy button matching the app's active color.
     */
    fun renderPlayButton(
        sizePx: Int,
        theme: ThemeColors,
        isPlaying: Boolean,
        isCatPaw: Boolean,
    ): Bitmap {
        val s = sizePx.coerceIn(64, 100)
        val bmp = Bitmap.createBitmap(s, s, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        val cx = s / 2f
        val cy = s / 2f
        val pad = s * 0.08f
        val r = (s - pad * 2f) / 2f

        paint.style = Paint.Style.FILL
        paint.color = withAlpha(theme.accent, 0.36f)
        canvas.drawCircle(cx, cy + s * 0.045f, r, paint)

        paint.shader = LinearGradient(
            cx - r * 0.6f,
            cy - r,
            cx + r * 0.6f,
            cy + r,
            theme.fillStart,
            theme.accentStrong,
            Shader.TileMode.CLAMP,
        )
        canvas.drawCircle(cx, cy, r, paint)

        paint.shader = LinearGradient(
            cx,
            cy - r,
            cx,
            cy,
            withAlpha(Color.WHITE, 0.48f),
            withAlpha(Color.WHITE, 0f),
            Shader.TileMode.CLAMP,
        )
        canvas.drawCircle(cx, cy - r * 0.14f, r * 0.78f, paint)

        paint.shader = null
        paint.style = Paint.Style.STROKE
        paint.strokeWidth = s * (if (isCatPaw) 0.05f else 0.038f)
        paint.color = withAlpha(Color.WHITE, 0.94f)
        canvas.drawCircle(cx, cy, r - paint.strokeWidth * 0.5f, paint)

        paint.style = Paint.Style.FILL
        paint.color = Color.WHITE
        if (isPlaying) {
            val barW = s * 0.115f
            val barH = s * 0.34f
            val gap = s * 0.085f
            val corner = barW * 0.42f
            canvas.drawRoundRect(
                RectF(cx - gap * 0.5f - barW, cy - barH * 0.5f, cx - gap * 0.5f, cy + barH * 0.5f),
                corner,
                corner,
                paint,
            )
            canvas.drawRoundRect(
                RectF(cx + gap * 0.5f, cy - barH * 0.5f, cx + gap * 0.5f + barW, cy + barH * 0.5f),
                corner,
                corner,
                paint,
            )
        } else {
            val path = Path()
            val triW = s * 0.28f
            val triH = s * 0.34f
            val offsetX = s * 0.035f
            path.moveTo(cx - triW * 0.45f + offsetX, cy - triH * 0.5f)
            path.lineTo(cx + triW * 0.58f + offsetX, cy)
            path.lineTo(cx - triW * 0.45f + offsetX, cy + triH * 0.5f)
            path.close()
            canvas.drawPath(path, paint)
        }
        return bmp
    }

    /** Renders matching frosted-glass Prev/Next buttons delicately tinted in the active theme. */
    fun renderStepButton(
        sizePx: Int,
        theme: ThemeColors,
        isNext: Boolean,
        isCatPaw: Boolean,
    ): Bitmap {
        val s = sizePx.coerceIn(52, 80)
        val bmp = Bitmap.createBitmap(s, s, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        val cx = s / 2f
        val cy = s / 2f
        val r = s * 0.43f

        paint.style = Paint.Style.FILL
        paint.color = withAlpha(0xFF0F172A.toInt(), 0.14f)
        canvas.drawCircle(cx, cy + s * 0.035f, r, paint)

        paint.shader = LinearGradient(
            cx,
            cy - r,
            cx,
            cy + r,
            withAlpha(Color.WHITE, 0.92f),
            withAlpha(theme.softTint, 0.80f),
            Shader.TileMode.CLAMP,
        )
        canvas.drawCircle(cx, cy, r, paint)

        paint.shader = null
        paint.style = Paint.Style.STROKE
        paint.strokeWidth = s * 0.038f
        paint.color = if (isCatPaw) withAlpha(theme.accentBorder, 0.95f) else withAlpha(Color.WHITE, 0.92f)
        canvas.drawCircle(cx, cy, r - paint.strokeWidth * 0.5f, paint)

        paint.style = Paint.Style.FILL
        paint.color = theme.accent
        val dir = if (isNext) 1f else -1f
        val barW = s * 0.068f
        val iconH = s * 0.30f
        val barX = cx + dir * s * 0.115f
        canvas.drawRoundRect(
            RectF(barX - barW * 0.5f, cy - iconH * 0.5f, barX + barW * 0.5f, cy + iconH * 0.5f),
            barW * 0.4f,
            barW * 0.4f,
            paint,
        )
        val triPath = Path()
        val tipX = cx + dir * s * 0.09f
        val baseX = cx - dir * s * 0.145f
        triPath.moveTo(baseX, cy - iconH * 0.48f)
        triPath.lineTo(tipX, cy)
        triPath.lineTo(baseX, cy + iconH * 0.48f)
        triPath.close()
        canvas.drawPath(triPath, paint)
        return bmp
    }

    /** Renders a crisp rounded frosted progress bar with active theme gradient fill. */
    fun renderProgressBar(
        widthPx: Int,
        heightPx: Int,
        fraction: Float,
        theme: ThemeColors,
    ): Bitmap {
        val w = widthPx.coerceIn(100, 280)
        val h = heightPx.coerceIn(6, 12)
        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        val r = h / 2f

        paint.style = Paint.Style.FILL
        paint.color = withAlpha(Color.WHITE, 0.46f)
        canvas.drawRoundRect(RectF(0f, 0f, w.toFloat(), h.toFloat()), r, r, paint)

        val clamped = fraction.coerceIn(0f, 1f)
        if (clamped > 0.01f) {
            val fillW = max(h.toFloat(), w * clamped)
            paint.shader = LinearGradient(0f, 0f, fillW, 0f, theme.fillStart, theme.fillEnd, Shader.TileMode.CLAMP)
            canvas.drawRoundRect(RectF(0f, 0f, fillW, h.toFloat()), r, r, paint)
        }

        paint.shader = null
        paint.style = Paint.Style.STROKE
        paint.strokeWidth = 1f
        paint.color = withAlpha(Color.WHITE, 0.78f)
        canvas.drawRoundRect(RectF(0.5f, 0.5f, w - 0.5f, h - 0.5f), r, r, paint)
        return bmp
    }

    fun formatDuration(ms: Long): String {
        val sec = (ms / 1000L).coerceAtLeast(0L)
        return "${sec / 60}:${(sec % 60).toString().padStart(2, '0')}"
    }

    /**
     * Renders a Binder-safe ARGB_8888 bitmap (max ~320x48 ≈ 60 KB) showing the active lyric
     * line with smooth left-to-right word-by-word karaoke sweep in the active theme accent color.
     */
    fun renderKaraokeLyricBitmap(
        text: String,
        progress01: Float,
        widthPx: Int,
        heightPx: Int,
        fontSizePx: Float,
        theme: ThemeColors,
        maxLines: Int = 2,
        alignLeft: Boolean = false,
    ): Bitmap {
        val w = widthPx.coerceIn(120, 320)
        val h = heightPx.coerceIn(24, 48)
        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)

        val cleanText = text.trim()
        if (cleanText.isEmpty()) return bmp

        val safeTextSize = fontSizePx.coerceIn(11f, (h * 0.62f).coerceAtLeast(13f))
        val basePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            textSize = safeTextSize
            color = withAlpha(theme.heading, 0.42f)
            setShadowLayer(2f, 0f, 1f, withAlpha(Color.WHITE, 0.85f))
        }
        val activePaint = Paint(basePaint).apply {
            color = theme.accent
            setShadowLayer(2.2f, 0f, 1f, withAlpha(Color.WHITE, 0.90f))
        }

        val words = cleanText.split(Regex("\\s+")).filter { it.isNotEmpty() }
        val spaceW = basePaint.measureText(" ")
        val maxLineW = (w - 8f).coerceAtLeast(40f)

        // Wrap words cleanly into at most `maxLines` lines
        val lines = ArrayList<List<String>>()
        var curLine = ArrayList<String>()
        var curLineW = 0f
        for (word in words) {
            val wordW = basePaint.measureText(word)
            val added = if (curLine.isEmpty()) wordW else spaceW + wordW
            if (curLine.isNotEmpty() && curLineW + added > maxLineW && lines.size < maxLines - 1) {
                lines.add(curLine)
                curLine = ArrayList()
                curLine.add(word)
                curLineW = wordW
            } else {
                curLine.add(word)
                curLineW += added
            }
        }
        if (curLine.isNotEmpty()) lines.add(curLine)

        // Shrink text size slightly if single/last line still overflows horizontally
        val widest = lines.maxOfOrNull { lineWords ->
            lineWords.sumOf { basePaint.measureText(it).toDouble() }.toFloat() +
                spaceW * (lineWords.size - 1).coerceAtLeast(0)
        } ?: 0f
        if (widest > maxLineW && widest > 1f) {
            val fitScale = (maxLineW / widest).coerceIn(0.68f, 1f)
            basePaint.textSize *= fitScale
            activePaint.textSize *= fitScale
        }

        val fitSpaceW = basePaint.measureText(" ")
        val fm = basePaint.fontMetrics
        val lineH = (fm.descent - fm.ascent) * 1.08f
        val totalTextH = lineH * lines.size
        var baselineY = (h - totalTextH) / 2f - fm.ascent

        val weights = words.map { it.length.coerceAtLeast(1).toFloat() + 0.35f }
        val totalWeight = weights.sum().coerceAtLeast(1f)
        val prog = progress01.coerceIn(0f, 1f)
        var globalWordIdx = 0
        var cumWeight = 0f

        for (lineWords in lines) {
            val lineW = lineWords.sumOf { basePaint.measureText(it).toDouble() }.toFloat() +
                fitSpaceW * (lineWords.size - 1).coerceAtLeast(0)
            var cursorX = if (alignLeft) 4f else (w - lineW) / 2f

            for (word in lineWords) {
                val wordW = basePaint.measureText(word)
                val wWeight = weights.getOrElse(globalWordIdx) { 1f }
                val startFrac = cumWeight / totalWeight
                val endFrac = (cumWeight + wWeight) / totalWeight
                cumWeight += wWeight
                globalWordIdx += 1

                val wordProgress = ((prog - startFrac) / (endFrac - startFrac).coerceAtLeast(0.001f))
                    .coerceIn(0f, 1f)

                canvas.drawText(word, cursorX, baselineY, basePaint)
                if (wordProgress > 0.005f) {
                    canvas.save()
                    canvas.clipRect(cursorX - 1f, 0f, cursorX + wordW * wordProgress + 1f, h.toFloat())
                    canvas.drawText(word, cursorX, baselineY, activePaint)
                    canvas.restore()
                }
                cursorX += wordW + fitSpaceW
            }
            baselineY += lineH
        }
        return bmp
    }

    fun loadRoundedCoverBitmap(context: Context, uriString: String?, sizePx: Int, radiusRatio: Float = 0.22f): Bitmap? {
        if (uriString.isNullOrBlank()) return null
        if (!uriString.startsWith("content://") && !uriString.startsWith("file://")) return null
        return try {
            val uri = Uri.parse(uriString)
            val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            context.contentResolver.openInputStream(uri)?.use { stream ->
                BitmapFactory.decodeStream(stream, null, opts)
            }
            if (opts.outWidth <= 0 || opts.outHeight <= 0) return null
            var sample = 1
            while (opts.outWidth / (sample * 2) >= sizePx && opts.outHeight / (sample * 2) >= sizePx) {
                sample *= 2
            }
            val decodeOpts = BitmapFactory.Options().apply { inSampleSize = sample }
            val raw = context.contentResolver.openInputStream(uri)?.use { stream ->
                BitmapFactory.decodeStream(stream, null, decodeOpts)
            } ?: return null

            val minSide = raw.width.coerceAtMost(raw.height)
            val cropX = (raw.width - minSide) / 2
            val cropY = (raw.height - minSide) / 2
            val square = Bitmap.createBitmap(raw, cropX, cropY, minSide, minSide)
            val scaled = Bitmap.createScaledBitmap(square, sizePx, sizePx, true)
            val output = Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.ARGB_8888)
            val canvas = Canvas(output)
            val paint = Paint(Paint.ANTI_ALIAS_FLAG)
            val radius = sizePx * radiusRatio
            canvas.drawRoundRect(RectF(0f, 0f, sizePx.toFloat(), sizePx.toFloat()), radius, radius, paint)
            paint.xfermode = PorterDuffXfermode(PorterDuff.Mode.SRC_IN)
            canvas.drawBitmap(scaled, 0f, 0f, paint)
            paint.xfermode = null
            paint.style = Paint.Style.STROKE
            paint.strokeWidth = max(2f, sizePx * 0.028f)
            paint.color = withAlpha(Color.WHITE, 0.90f)
            canvas.drawRoundRect(
                RectF(paint.strokeWidth * 0.5f, paint.strokeWidth * 0.5f, sizePx - paint.strokeWidth * 0.5f, sizePx - paint.strokeWidth * 0.5f),
                radius,
                radius,
                paint,
            )
            if (square !== raw) square.recycle()
            if (scaled !== square && scaled !== raw) scaled.recycle()
            raw.recycle()
            output
        } catch (_: Throwable) {
            null
        }
    }

    fun loadCircularDrawableBitmap(context: Context, drawableRes: Int, sizePx: Int): Bitmap? {
        return try {
            val raw = BitmapFactory.decodeResource(context.resources, drawableRes) ?: return null
            val minSide = raw.width.coerceAtMost(raw.height)
            val square = Bitmap.createBitmap(raw, (raw.width - minSide) / 2, (raw.height - minSide) / 2, minSide, minSide)
            val scaled = Bitmap.createScaledBitmap(square, sizePx, sizePx, true)
            val output = Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.ARGB_8888)
            val canvas = Canvas(output)
            val paint = Paint(Paint.ANTI_ALIAS_FLAG)
            canvas.drawCircle(sizePx / 2f, sizePx / 2f, sizePx / 2f, paint)
            paint.xfermode = PorterDuffXfermode(PorterDuff.Mode.SRC_IN)
            canvas.drawBitmap(scaled, 0f, 0f, paint)
            if (square !== raw) square.recycle()
            if (scaled !== square && scaled !== raw) scaled.recycle()
            raw.recycle()
            output
        } catch (_: Throwable) {
            null
        }
    }
}
