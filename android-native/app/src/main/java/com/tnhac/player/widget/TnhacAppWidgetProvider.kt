package com.tnhac.player.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.util.TypedValue
import android.view.View
import android.widget.RemoteViews
import android.widget.Toast
import com.tnhac.player.MainActivity
import com.tnhac.player.R
import com.tnhac.player.player.TnhacPlaybackService
import kotlin.math.min

class TnhacAppWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray,
    ) {
        val state = readCachedState(context)
        for (id in appWidgetIds) {
            val opts = appWidgetManager.getAppWidgetOptions(id)
            appWidgetManager.updateAppWidget(id, buildRemoteViews(context, state, opts))
        }
    }

    override fun onAppWidgetOptionsChanged(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetId: Int,
        newOptions: Bundle,
    ) {
        super.onAppWidgetOptionsChanged(context, appWidgetManager, appWidgetId, newOptions)
        val state = readCachedState(context)
        appWidgetManager.updateAppWidget(appWidgetId, buildRemoteViews(context, state, newOptions))
    }

    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        when (intent.action) {
            ACTION_PLAY_PAUSE -> forwardToService(context, TnhacPlaybackService.ACTION_WIDGET_PLAY_PAUSE)
            ACTION_NEXT -> forwardToService(context, TnhacPlaybackService.ACTION_WIDGET_NEXT)
            ACTION_PREV -> forwardToService(context, TnhacPlaybackService.ACTION_WIDGET_PREV)
        }
    }

    private fun forwardToService(context: Context, serviceAction: String) {
        val svcIntent = Intent(context, TnhacPlaybackService::class.java).apply {
            action = serviceAction
        }
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(svcIntent)
            } else {
                context.startService(svcIntent)
            }
        } catch (_: Throwable) {
            try {
                context.startService(svcIntent)
            } catch (_: Throwable) {
            }
        }
    }

    companion object {
        const val ACTION_PLAY_PAUSE = "com.tnhac.player.widget.ACTION_PLAY_PAUSE"
        const val ACTION_NEXT = "com.tnhac.player.widget.ACTION_NEXT"
        const val ACTION_PREV = "com.tnhac.player.widget.ACTION_PREV"

        private data class WidgetState(
            val title: String,
            val artist: String,
            val coverUri: String?,
            val isPlaying: Boolean,
            val positionMs: Long,
            val durationMs: Long,
            val activeLyric: String,
            val glassOpacity: Float,
            val glass3dEnabled: Boolean,
            val themeColorId: String,
            val playStyleId: String,
        )

        fun persistAppearance(
            context: Context,
            glassOpacity: Float,
            glass3dEnabled: Boolean,
            themeColorId: String,
            playStyleId: String,
        ) {
            val prefs = context.applicationContext.getSharedPreferences(WidgetGlassRenderer.PREFS_NAME, Context.MODE_PRIVATE)
            prefs.edit()
                .putFloat(WidgetGlassRenderer.KEY_GLASS_OPACITY, glassOpacity.coerceIn(0.06f, 0.90f))
                .putBoolean(WidgetGlassRenderer.KEY_GLASS_3D, glass3dEnabled)
                .putString(WidgetGlassRenderer.KEY_THEME_COLOR, themeColorId)
                .putString(WidgetGlassRenderer.KEY_PLAY_STYLE, playStyleId)
                .apply()
        }

        fun updateAllWidgets(
            context: Context,
            title: String? = null,
            artist: String? = null,
            coverUri: String? = null,
            updateCover: Boolean = false,
            isPlaying: Boolean? = null,
            positionMs: Long? = null,
            durationMs: Long? = null,
            glassOpacity: Float? = null,
            glass3dEnabled: Boolean? = null,
            themeColorId: String? = null,
            playStyleId: String? = null,
            alsoRefreshLyricsWidget: Boolean = true,
        ) {
            val appContext = context.applicationContext
            val prefs = appContext.getSharedPreferences(WidgetGlassRenderer.PREFS_NAME, Context.MODE_PRIVATE)
            val editor = prefs.edit()
            if (title != null) editor.putString(WidgetGlassRenderer.KEY_TITLE, title)
            if (artist != null) editor.putString(WidgetGlassRenderer.KEY_ARTIST, artist)
            if (updateCover) editor.putString(WidgetGlassRenderer.KEY_COVER_URI, coverUri.orEmpty())
            if (isPlaying != null) editor.putBoolean(WidgetGlassRenderer.KEY_IS_PLAYING, isPlaying)
            if (positionMs != null) editor.putLong(WidgetGlassRenderer.KEY_POSITION_MS, positionMs.coerceAtLeast(0L))
            if (durationMs != null) editor.putLong(WidgetGlassRenderer.KEY_DURATION_MS, durationMs.coerceAtLeast(0L))
            if (glassOpacity != null) {
                editor.putFloat(WidgetGlassRenderer.KEY_GLASS_OPACITY, glassOpacity.coerceIn(0.06f, 0.90f))
            }
            if (glass3dEnabled != null) editor.putBoolean(WidgetGlassRenderer.KEY_GLASS_3D, glass3dEnabled)
            if (themeColorId != null) editor.putString(WidgetGlassRenderer.KEY_THEME_COLOR, themeColorId)
            if (playStyleId != null) editor.putString(WidgetGlassRenderer.KEY_PLAY_STYLE, playStyleId)
            editor.apply()

            refreshExistingWidgets(appContext)
            if (alsoRefreshLyricsWidget) {
                TnhacLyricsWidgetProvider.refreshExistingWidgets(appContext)
            }
        }

        fun refreshExistingWidgets(context: Context) {
            runCatching {
                val appContext = context.applicationContext
                val manager = AppWidgetManager.getInstance(appContext)
                val ids = manager.getAppWidgetIds(ComponentName(appContext, TnhacAppWidgetProvider::class.java))
                if (ids.isEmpty()) return
                val state = readCachedState(appContext)
                for (id in ids) {
                    runCatching {
                        val opts = manager.getAppWidgetOptions(id)
                        manager.updateAppWidget(id, buildRemoteViews(appContext, state, opts))
                    }
                }
            }
        }

        fun requestPinWidget(context: Context): Boolean {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val manager = AppWidgetManager.getInstance(context)
                val provider = ComponentName(context, TnhacAppWidgetProvider::class.java)
                if (manager.isRequestPinAppWidgetSupported) {
                    val requested = manager.requestPinAppWidget(provider, null, null)
                    if (requested) return true
                }
            }
            Toast.makeText(
                context,
                "Nhấn giữ màn hình chính → Widget → chọn Nhạc để thêm.",
                Toast.LENGTH_LONG,
            ).show()
            return false
        }

        private fun readCachedState(context: Context): WidgetState {
            val prefs = context.getSharedPreferences(WidgetGlassRenderer.PREFS_NAME, Context.MODE_PRIVATE)
            return WidgetState(
                title = prefs.getString(WidgetGlassRenderer.KEY_TITLE, null).orEmpty().ifBlank { "Nhạc" },
                artist = prefs.getString(WidgetGlassRenderer.KEY_ARTIST, null).orEmpty().ifBlank { "Chạm để mở trình phát" },
                coverUri = prefs.getString(WidgetGlassRenderer.KEY_COVER_URI, null)?.takeIf { it.isNotBlank() },
                isPlaying = prefs.getBoolean(WidgetGlassRenderer.KEY_IS_PLAYING, false),
                positionMs = prefs.getLong(WidgetGlassRenderer.KEY_POSITION_MS, 0L).coerceAtLeast(0L),
                durationMs = prefs.getLong(WidgetGlassRenderer.KEY_DURATION_MS, 0L).coerceAtLeast(0L),
                activeLyric = prefs.getString(WidgetGlassRenderer.KEY_LYRIC_ACTIVE, null).orEmpty(),
                glassOpacity = prefs.getFloat(WidgetGlassRenderer.KEY_GLASS_OPACITY, 0.22f).coerceIn(0.06f, 0.90f),
                glass3dEnabled = prefs.getBoolean(WidgetGlassRenderer.KEY_GLASS_3D, true),
                themeColorId = prefs.getString(WidgetGlassRenderer.KEY_THEME_COLOR, "auto").orEmpty(),
                playStyleId = prefs.getString(WidgetGlassRenderer.KEY_PLAY_STYLE, "cat-paw").orEmpty(),
            )
        }

        private fun buildRemoteViews(
            context: Context,
            state: WidgetState,
            options: Bundle?,
        ): RemoteViews {
            val (wDp, hDp) = WidgetGlassRenderer.resolveWidgetSizeDp(context, options, 264, 132)

            val aspect = wDp.toFloat() / hDp.coerceAtLeast(1).toFloat()
            val isSquare = wDp >= 108 && hDp >= 108 && aspect in 0.72f..1.35f
            val isCompact = !isSquare && (hDp < 104 || wDp < 195)
            val isLarge = !isSquare && !isCompact && hDp >= 166

            val layoutId = when {
                isSquare -> R.layout.widget_tnhac_player_square
                isCompact -> R.layout.widget_tnhac_player_compact
                isLarge -> R.layout.widget_tnhac_player_large
                else -> R.layout.widget_tnhac_player
            }

            val scale = when {
                isSquare -> (min(wDp, hDp) / 156f).coerceIn(0.62f, 1.48f)
                isCompact -> min(wDp / 248f, hDp / 68f).coerceIn(0.64f, 1.16f)
                isLarge -> min(wDp / 270f, hDp / 184f).coerceIn(0.76f, 1.44f)
                else -> min(wDp / 252f, hDp / 120f).coerceIn(0.68f, 1.22f)
            }

            val views = RemoteViews(context.packageName, layoutId)
            val theme = WidgetGlassRenderer.resolveTheme(state.themeColorId, state.playStyleId)
            val isCatPaw = state.playStyleId == "cat-paw"
            val density = context.resources.displayMetrics.density

            // Real 3D crystal-glass card bitmap sized cleanly to exact widget dimensions (Binder-safe!)
            val glassBmp = WidgetGlassRenderer.renderGlass3dCard(
                widthDp = wDp,
                heightDp = hDp,
                outerRadiusDp = (if (isCompact) 18f else 22f) * min(scale, 1.16f),
                glassOpacity = state.glassOpacity,
                glass3dEnabled = state.glass3dEnabled,
                density = density,
                accentColor = theme.accent,
            )
            views.setImageViewBitmap(R.id.widget_card_bg, glassBmp)

            // Theme-matched 3D Play / Pause / Prev / Next buttons (Binder-safe <= 96px!)
            val playDp = when {
                isSquare -> (32f * scale).coerceIn(22f, 48f)
                isCompact -> (32f * scale).coerceIn(24f, 42f)
                isLarge -> (40f * scale).coerceIn(32f, 56f)
                else -> (36f * scale).coerceIn(28f, 46f)
            }
            val stepDp = (playDp * 0.78f).coerceIn(19f, 40f)
            val playBmp = WidgetGlassRenderer.renderPlayButton(
                sizePx = (playDp * 1.85f).toInt().coerceIn(68, 96),
                theme = theme,
                isPlaying = state.isPlaying,
                isCatPaw = isCatPaw,
            )
            val prevBmp = WidgetGlassRenderer.renderStepButton(
                sizePx = (stepDp * 1.85f).toInt().coerceIn(56, 76),
                theme = theme,
                isNext = false,
                isCatPaw = isCatPaw,
            )
            val nextBmp = WidgetGlassRenderer.renderStepButton(
                sizePx = (stepDp * 1.85f).toInt().coerceIn(56, 76),
                theme = theme,
                isNext = true,
                isCatPaw = isCatPaw,
            )
            views.setImageViewBitmap(R.id.widget_btn_play, playBmp)
            views.setImageViewBitmap(R.id.widget_btn_prev, prevBmp)
            views.setImageViewBitmap(R.id.widget_btn_next, nextBmp)
            WidgetGlassRenderer.setViewSquareDp(views, R.id.widget_btn_play, playDp)
            WidgetGlassRenderer.setViewSquareDp(views, R.id.widget_btn_prev, stepDp)
            WidgetGlassRenderer.setViewSquareDp(views, R.id.widget_btn_next, stepDp)

            // Hide prev/next only if compact widget is squeezed ultra-narrow
            val stepVisibility = if ((isCompact && wDp < 185) || (isSquare && wDp < 130)) View.GONE else View.VISIBLE
            views.setViewVisibility(R.id.widget_btn_prev, stepVisibility)
            views.setViewVisibility(R.id.widget_btn_next, stepVisibility)

            // Header knitted yarn icon & time label (medium & large layouts only)
            if (!isCompact && !isSquare) {
                val hdrIconDp = ((if (isLarge) 20f else 18f) * scale).coerceIn(15f, 28f)
                WidgetGlassRenderer.loadCircularDrawableBitmap(context, R.drawable.widget_knitted_default_icon, 48)?.let {
                    views.setImageViewBitmap(R.id.widget_header_icon, it)
                }
                WidgetGlassRenderer.setViewSquareDp(views, R.id.widget_header_icon, hdrIconDp)
                views.setTextColor(R.id.widget_header_title, theme.heading)
                views.setTextViewTextSize(
                    R.id.widget_header_title,
                    TypedValue.COMPLEX_UNIT_SP,
                    ((if (isLarge) 11.5f else 10.5f) * scale).coerceIn(9.5f, 15f),
                )

                views.setTextViewText(
                    R.id.widget_time,
                    "${WidgetGlassRenderer.formatDuration(state.positionMs)} / ${WidgetGlassRenderer.formatDuration(state.durationMs)}",
                )
                views.setTextColor(R.id.widget_time, theme.muted)
                views.setTextViewTextSize(
                    R.id.widget_time,
                    TypedValue.COMPLEX_UNIT_SP,
                    (9.5f * scale).coerceIn(8.5f, 13f),
                )
            }

            if (isLarge) {
                if (state.activeLyric.isNotBlank()) {
                    views.setViewVisibility(R.id.widget_large_lyric, View.VISIBLE)
                    views.setTextViewText(R.id.widget_large_lyric, state.activeLyric)
                    views.setTextColor(R.id.widget_large_lyric, theme.accent)
                    views.setTextViewTextSize(
                        R.id.widget_large_lyric,
                        TypedValue.COMPLEX_UNIT_SP,
                        (11.5f * scale).coerceIn(10.5f, 16f),
                    )
                } else {
                    views.setViewVisibility(R.id.widget_large_lyric, View.GONE)
                }
            }

            // Track text & cover artwork scaled proportionally
            views.setTextViewText(R.id.widget_title, state.title)
            views.setTextColor(R.id.widget_title, theme.heading)
            views.setTextViewTextSize(
                R.id.widget_title,
                TypedValue.COMPLEX_UNIT_SP,
                ((if (isLarge) 14f else if (isSquare) 11.8f else if (isCompact) 12f else 12.5f) * scale).coerceIn(9.5f, 19f),
            )
            views.setTextViewText(R.id.widget_artist, state.artist)
            views.setTextColor(R.id.widget_artist, theme.muted)
            views.setTextViewTextSize(
                R.id.widget_artist,
                TypedValue.COMPLEX_UNIT_SP,
                ((if (isLarge) 11f else if (isSquare) 9.5f else 10f) * scale).coerceIn(8.5f, 15f),
            )

            val coverDp = when {
                isSquare -> (52f * scale).coerceIn(34f, 102f)
                isCompact -> (38f * scale).coerceIn(28f, 50f)
                isLarge -> (56f * scale).coerceIn(42f, 88f)
                else -> (44f * scale).coerceIn(32f, 60f)
            }
            WidgetGlassRenderer.setViewSquareDp(views, R.id.widget_cover, coverDp)
            val coverSizePx = (coverDp * 1.55f).toInt().coerceIn(72, 116)
            val roundedCover = WidgetGlassRenderer.loadRoundedCoverBitmap(context, state.coverUri, coverSizePx)
            if (roundedCover != null) {
                views.setImageViewBitmap(R.id.widget_cover, roundedCover)
            } else {
                views.setImageViewResource(R.id.widget_cover, R.drawable.widget_knitted_default_icon)
            }

            val launchIntent = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            }
            val openPending = PendingIntent.getActivity(
                context,
                100,
                launchIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            views.setOnClickPendingIntent(R.id.widget_root, openPending)
            views.setOnClickPendingIntent(R.id.widget_cover, openPending)
            views.setOnClickPendingIntent(R.id.widget_title, openPending)
            views.setOnClickPendingIntent(R.id.widget_artist, openPending)

            views.setOnClickPendingIntent(R.id.widget_btn_prev, buildBroadcastIntent(context, ACTION_PREV, 101))
            views.setOnClickPendingIntent(R.id.widget_btn_play, buildBroadcastIntent(context, ACTION_PLAY_PAUSE, 102))
            views.setOnClickPendingIntent(R.id.widget_btn_next, buildBroadcastIntent(context, ACTION_NEXT, 103))
            return views
        }

        private fun buildBroadcastIntent(context: Context, action: String, requestCode: Int): PendingIntent {
            val intent = Intent(context, TnhacAppWidgetProvider::class.java).apply {
                this.action = action
            }
            return PendingIntent.getBroadcast(
                context,
                requestCode,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
        }
    }
}
