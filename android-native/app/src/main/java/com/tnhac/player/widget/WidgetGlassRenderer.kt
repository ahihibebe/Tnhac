package com.tnhac.player.widget

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.RectF
import android.graphics.Shader
import android.net.Uri
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Shared 3D frosted-glass Bitmap renderer and theme palette resolver for all TNhac home-screen widgets.
 * Renders crisp asymmetric bevel borders, diagonal glass sheen, soft shadow depth, themed glossy
 * Play/Pause/Prev/Next buttons, and smooth progress bars across every Android launcher (API 26–36).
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
            else -> if (isCatPaw) "pink" else "sky"
        }
        return when (resolved) {
            "sky" -> ThemeColors(
                accent = 0xFF0284C7.toInt(),
                accentStrong = 0xFF0369A1.toInt(),
                accentBorder = 0xFF7DD3FC.toInt(),
                heading = 0xFF0F172A.toInt(),
                muted = 0xCC475569.toInt(),
                fillStart = 0xFF38BDF8.toInt(),
                fillEnd = 0xFF0284C7.toInt(),
                softTint = 0xFFF0F9FF.toInt(),
            )
            "violet" -> ThemeColors(
                accent = 0xFF7C3AED.toInt(),
                accentStrong = 0xFF6D28D9.toInt(),
                accentBorder = 0xFFC4B5FD.toInt(),
                heading = 0xFF4C1D95.toInt(),
                muted = 0xCC5B21B6.toInt(),
                fillStart = 0xFFA78BFA.toInt(),
                fillEnd = 0xFF9333EA.toInt(),
                softTint = 0xFFF5F3FF.toInt(),
            )
            "emerald" -> ThemeColors(
                accent = 0xFF059669.toInt(),
                accentStrong = 0xFF047857.toInt(),
                accentBorder = 0xFF6EE7B7.toInt(),
                heading = 0xFF064E3B.toInt(),
                muted = 0xCC065F46.toInt(),
                fillStart = 0xFF34D399.toInt(),
                fillEnd = 0xFF0D9488.toInt(),
                softTint = 0xFFECFDF5.toInt(),
            )
            "amber" -> ThemeColors(
                accent = 0xFFD97706.toInt(),
                accentStrong = 0xFFB45309.toInt(),
                accentBorder = 0xFFFCD34D.toInt(),
                heading = 0xFF78350F.toInt(),
                muted = 0xCC92400E.toInt(),
                fillStart = 0xFFFBBF24.toInt(),
                fillEnd = 0xFFF97316.toInt(),
                softTint = 0xFFFFFBEB.toInt(),
            )
            else -> ThemeColors( // pink
                accent = 0xFFDB2777.toInt(),
                accentStrong = 0xFFBE185D.toInt(),
                accentBorder = 0xFFF9A8D4.toInt(),
                heading = 0xFF9D174D.toInt(),
                muted = 0xCC9D174D.toInt(),
                fillStart = 0xFFF472B6.toInt(),
                fillEnd = 0xFFF43F5E.toInt(),
                softTint = 0xFFFDF2F8.toInt(),
            )
        }
    }

    private fun withAlpha(color: Int, alpha01: Float): Int {
        val a = (alpha01.coerceIn(0f, 1f) * 255f).roundToInt().coerceIn(0, 255)
        return (color and 0x00FFFFFF) or (a shl 24)
    }

    /**
     * Renders a crisp 3D translucent frosted-glass card matching .tnhac-glass-3d-shell & .tnhac-glass-3d-inner.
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
        val safeDensity = density.coerceIn(1.25f, 3.0f)
        val rawW = (widthDp.coerceIn(160, 460) * safeDensity).roundToInt()
        val rawH = (heightDp.coerceIn(56, 360) * safeDensity).roundToInt()
        // Keep Bitmap compact so RemoteViews IPC payload always stays fast & safe
        val scaleDown = min(1f, min(920f / rawW.toFloat(), 620f / rawH.toFloat()))
        val w = max(120, (rawW * scaleDown).roundToInt())
        val h = max(56, (rawH * scaleDown).roundToInt())
        val px = safeDensity * scaleDown

        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)

        val padBottom = if (glass3dEnabled) 4.5f * px else 1.5f * px
        val padSide = if (glass3dEnabled) 2.5f * px else 1.5f * px
        val padTop = 1.5f * px
        val outerRect = RectF(padSide, padTop, w - padSide, h - padBottom)
        val outerR = (outerRadiusDp * px).coerceAtMost(min(outerRect.width(), outerRect.height()) * 0.42f)

        val g = glassOpacity.coerceIn(0.06f, 0.90f)

        if (glass3dEnabled) {
            // Soft outer elevation drop shadow (3 layered passes for smooth feather)
            for (layer in 0 until 3) {
                val expand = (layer + 1) * 1.15f * px
                val shRect = RectF(
                    outerRect.left - expand * 0.25f,
                    outerRect.top + (1.4f + layer * 0.9f) * px,
                    outerRect.right + expand * 0.25f,
                    outerRect.bottom + expand * 0.85f,
                )
                paint.style = Paint.Style.FILL
                paint.shader = null
                paint.color = withAlpha(0xFF0F172A.toInt(), 0.055f - layer * 0.015f)
                canvas.drawRoundRect(shRect, outerR + expand * 0.4f, outerR + expand * 0.4f, paint)
            }
        }

        // Outer translucent glass shell (145° white -> slate sheen)
        val shellTopAlpha = if (glass3dEnabled) (g * 0.92f + 0.16f).coerceIn(0.20f, 0.92f) else (g * 0.90f + 0.18f).coerceIn(0.22f, 0.94f)
        val shellMidAlpha = (g * 0.84f + 0.10f).coerceIn(0.14f, 0.88f)
        val shellBotAlpha = (g * 0.78f + 0.12f).coerceIn(0.16f, 0.88f)
        paint.style = Paint.Style.FILL
        paint.shader = LinearGradient(
            outerRect.left,
            outerRect.top,
            outerRect.right,
            outerRect.bottom,
            intArrayOf(
                withAlpha(Color.WHITE, shellTopAlpha),
                withAlpha(Color.WHITE, shellMidAlpha),
                withAlpha(0xFFE2E8F0.toInt(), shellBotAlpha),
            ),
            floatArrayOf(0f, 0.52f, 1f),
            Shader.TileMode.CLAMP,
        )
        canvas.drawRoundRect(outerRect, outerR, outerR, paint)

        // Subtle accent ambient glow in top-right / bottom-left corner so glass feels alive
        val glowPaint = Paint(Paint.ANTI_ALIAS_FLAG)
        glowPaint.shader = LinearGradient(
            outerRect.left,
            outerRect.bottom,
            outerRect.right,
            outerRect.top,
            intArrayOf(
                withAlpha(accentColor, 0.09f),
                withAlpha(Color.WHITE, 0f),
                withAlpha(0xFFFFFFFF.toInt(), 0.22f),
            ),
            floatArrayOf(0f, 0.48f, 1f),
            Shader.TileMode.CLAMP,
        )
        canvas.drawRoundRect(outerRect, outerR, outerR, glowPaint)

        // Diagonal glossy top sheen band
        if (glass3dEnabled) {
            canvas.save()
            val clipPath = Path().apply { addRoundRect(outerRect, outerR, outerR, Path.Direction.CW) }
            canvas.clipPath(clipPath)
            val sheenRect = RectF(outerRect.left, outerRect.top, outerRect.right, outerRect.top + outerRect.height() * 0.44f)
            paint.shader = LinearGradient(
                sheenRect.left,
                sheenRect.top,
                sheenRect.left,
                sheenRect.bottom,
                withAlpha(Color.WHITE, 0.42f),
                withAlpha(Color.WHITE, 0.0f),
                Shader.TileMode.CLAMP,
            )
            canvas.drawRect(sheenRect, paint)
            canvas.restore()
        }

        // Inner frosted plate (.tnhac-glass-3d-inner)
        val inset = 4.5f * px
        val innerRect = RectF(outerRect.left + inset, outerRect.top + inset, outerRect.right - inset, outerRect.bottom - inset)
        val innerR = max(6f * px, outerR - inset)
        if (innerRect.width() > 20f && innerRect.height() > 20f) {
            paint.style = Paint.Style.FILL
            paint.shader = LinearGradient(
                innerRect.left,
                innerRect.top,
                innerRect.right,
                innerRect.bottom,
                intArrayOf(
                    withAlpha(Color.WHITE, (0.36f + g * 0.22f).coerceIn(0.28f, 0.72f)),
                    withAlpha(Color.WHITE, (0.14f + g * 0.16f).coerceIn(0.12f, 0.52f)),
                    withAlpha(0xFFF1F5F9.toInt(), (0.24f + g * 0.20f).coerceIn(0.18f, 0.62f)),
                ),
                floatArrayOf(0f, 0.55f, 1f),
                Shader.TileMode.CLAMP,
            )
            canvas.drawRoundRect(innerRect, innerR, innerR, paint)

            // Inner 3D bevel stroke
            paint.style = Paint.Style.STROKE
            paint.strokeWidth = max(1f, 1.0f * px)
            paint.shader = LinearGradient(
                innerRect.left,
                innerRect.top,
                innerRect.right,
                innerRect.bottom,
                intArrayOf(
                    withAlpha(Color.WHITE, 0.85f),
                    withAlpha(0xFFCBD5E1.toInt(), 0.36f),
                    withAlpha(0xFF94A3B8.toInt(), 0.42f),
                ),
                floatArrayOf(0f, 0.55f, 1f),
                Shader.TileMode.CLAMP,
            )
            canvas.drawRoundRect(innerRect, innerR, innerR, paint)
        }

        // Outer 3D bevel rim (bright white top-left -> cool slate bottom-right!)
        paint.style = Paint.Style.STROKE
        paint.strokeWidth = max(1.2f, (if (glass3dEnabled) 1.55f else 1.0f) * px)
        paint.shader = LinearGradient(
            outerRect.left,
            outerRect.top,
            outerRect.right,
            outerRect.bottom,
            intArrayOf(
                withAlpha(Color.WHITE, 0.96f),
                withAlpha(Color.WHITE, 0.76f),
                withAlpha(0xFF94A3B8.toInt(), if (glass3dEnabled) 0.54f else 0.36f),
                withAlpha(0xFF64748B.toInt(), if (glass3dEnabled) 0.58f else 0.36f),
            ),
            floatArrayOf(0f, 0.35f, 0.78f, 1f),
            Shader.TileMode.CLAMP,
        )
        canvas.drawRoundRect(outerRect, outerR, outerR, paint)

        return bmp
    }

    /**
     * Renders a crisp themed Play/Pause circular 3D button matching the app's exact active theme color.
     */
    fun renderPlayButton(
        sizePx: Int,
        theme: ThemeColors,
        isPlaying: Boolean,
        isCatPaw: Boolean,
    ): Bitmap {
        val s = sizePx.coerceIn(72, 168)
        val bmp = Bitmap.createBitmap(s, s, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        val cx = s / 2f
        val cy = s / 2f
        val pad = s * 0.08f
        val r = (s - pad * 2f) / 2f

        // Soft colored elevation shadow
        paint.style = Paint.Style.FILL
        paint.color = withAlpha(theme.accent, 0.30f)
        canvas.drawCircle(cx, cy + s * 0.04f, r, paint)

        // Main glossy gradient circle in EXACT active theme color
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

        // Top glossy highlight crescent
        paint.shader = LinearGradient(
            cx,
            cy - r,
            cx,
            cy,
            withAlpha(Color.WHITE, 0.42f),
            withAlpha(Color.WHITE, 0f),
            Shader.TileMode.CLAMP,
        )
        canvas.drawCircle(cx, cy - r * 0.14f, r * 0.78f, paint)

        // Outer rim border (soft pastel ring for CAT_PAW or crisp white glass rim)
        paint.shader = null
        paint.style = Paint.Style.STROKE
        paint.strokeWidth = s * (if (isCatPaw) 0.048f else 0.036f)
        paint.color = if (isCatPaw) withAlpha(Color.WHITE, 0.92f) else withAlpha(Color.WHITE, 0.88f)
        canvas.drawCircle(cx, cy, r - paint.strokeWidth * 0.5f, paint)

        // Crisp white Play / Pause icon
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

    /**
     * Renders matching frosted-glass Prev/Next buttons tinted delicately with the active theme.
     */
    fun renderStepButton(
        sizePx: Int,
        theme: ThemeColors,
        isNext: Boolean,
        isCatPaw: Boolean,
    ): Bitmap {
        val s = sizePx.coerceIn(60, 144)
        val bmp = Bitmap.createBitmap(s, s, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        val cx = s / 2f
        val cy = s / 2f
        val r = s * 0.43f

        paint.style = Paint.Style.FILL
        paint.color = withAlpha(0xFF0F172A.toInt(), 0.10f)
        canvas.drawCircle(cx, cy + s * 0.03f, r, paint)

        paint.shader = LinearGradient(
            cx,
            cy - r,
            cx,
            cy + r,
            withAlpha(Color.WHITE, 0.90f),
            withAlpha(theme.softTint, 0.80f),
            Shader.TileMode.CLAMP,
        )
        canvas.drawCircle(cx, cy, r, paint)

        paint.shader = null
        paint.style = Paint.Style.STROKE
        paint.strokeWidth = s * 0.036f
        paint.color = if (isCatPaw) withAlpha(theme.accentBorder, 0.95f) else withAlpha(Color.WHITE, 0.90f)
        canvas.drawCircle(cx, cy, r - paint.strokeWidth * 0.5f, paint)

        // Crisp Skip Prev/Next glyph in theme accent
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

    /**
     * Renders a crisp rounded frosted progress bar with active theme gradient fill.
     */
    fun renderProgressBar(
        widthPx: Int,
        heightPx: Int,
        fraction: Float,
        theme: ThemeColors,
    ): Bitmap {
        val w = widthPx.coerceIn(120, 720)
        val h = heightPx.coerceIn(8, 16)
        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        val r = h / 2f

        paint.style = Paint.Style.FILL
        paint.color = withAlpha(Color.WHITE, 0.50f)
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
        paint.color = withAlpha(Color.WHITE, 0.72f)
        canvas.drawRoundRect(RectF(0.5f, 0.5f, w - 0.5f, h - 0.5f), r, r, paint)
        return bmp
    }

    fun formatDuration(ms: Long): String {
        val sec = (ms / 1000L).coerceAtLeast(0L)
        return "${sec / 60}:${(sec % 60).toString().padStart(2, '0')}"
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
            paint.strokeWidth = max(2f, sizePx * 0.025f)
            paint.color = withAlpha(Color.WHITE, 0.88f)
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
