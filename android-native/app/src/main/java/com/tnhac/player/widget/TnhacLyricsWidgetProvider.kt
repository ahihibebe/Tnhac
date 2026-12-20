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

/**
 * Resizable 3D Frosted Glass Lyrics Home-Screen Widget.
 * Syncs live lyrics lines, active theme accent color, glass opacity, and playback controls.
 */
class TnhacLyricsWidgetProvider : AppWidgetProvider() {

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
            ACTION_LYRICS_PLAY_PAUSE -> forwardToService(context, TnhacPlaybackService.ACTION_WIDGET_PLAY_PAUSE)
            ACTION_LYRICS_NEXT -> forwardToService(context, TnhacPlaybackService.ACTION_WIDGET_NEXT)
            ACTION_LYRICS_PREV -> forwardToService(context, TnhacPlaybackService.ACTION_WIDGET_PREV)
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
        const val ACTION_LYRICS_PLAY_PAUSE = "com.tnhac.player.widget.ACTION_LYRICS_PLAY_PAUSE"
        const val ACTION_LYRICS_NEXT = "com.tnhac.player.widget.ACTION_LYRICS_NEXT"
        const val ACTION_LYRICS_PREV = "com.tnhac.player.widget.ACTION_LYRICS_PREV"

        private data class LyricsWidgetState(
            val title: String,
            val artist: String,
            val coverUri: String?,
            val isPlaying: Boolean,
            val prevLine: String,
            val activeLine: String,
            val activeProgress: Float,
            val nextLine1: String,
            val nextLine2: String,
            val nextLine3: String,
            val glassOpacity: Float,
            val glass3dEnabled: Boolean,
            val themeColorId: String,
            val playStyleId: String,
        )

        fun hasAnyWidgets(context: Context): Boolean {
            val appContext = context.applicationContext
            val manager = AppWidgetManager.getInstance(appContext)
            return manager.getAppWidgetIds(ComponentName(appContext, TnhacLyricsWidgetProvider::class.java)).isNotEmpty()
        }

        fun updateLyrics(
            context: Context,
            prevLine: String,
            activeLine: String,
            nextLine1: String,
            nextLine2: String = "",
            nextLine3: String = "",
            activeProgress: Float = 0f,
        ) {
            val appContext = context.applicationContext
            val prefs = appContext.getSharedPreferences(WidgetGlassRenderer.PREFS_NAME, Context.MODE_PRIVATE)
            prefs.edit()
                .putString(WidgetGlassRenderer.KEY_LYRIC_PREV, prevLine)
                .putString(WidgetGlassRenderer.KEY_LYRIC_ACTIVE, activeLine)
                .putFloat(WidgetGlassRenderer.KEY_LYRIC_PROGRESS, activeProgress.coerceIn(0f, 1f))
                .putString(WidgetGlassRenderer.KEY_LYRIC_NEXT1, nextLine1)
                .putString(WidgetGlassRenderer.KEY_LYRIC_NEXT2, nextLine2)
                .putString(WidgetGlassRenderer.KEY_LYRIC_NEXT3, nextLine3)
                .apply()

            refreshExistingWidgets(appContext)
            TnhacAppWidgetProvider.refreshExistingWidgets(appContext)
        }

        fun refreshExistingWidgets(context: Context) {
            runCatching {
                val appContext = context.applicationContext
                val manager = AppWidgetManager.getInstance(appContext)
                val ids = manager.getAppWidgetIds(ComponentName(appContext, TnhacLyricsWidgetProvider::class.java))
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
                val provider = ComponentName(context, TnhacLyricsWidgetProvider::class.java)
                if (manager.isRequestPinAppWidgetSupported) {
                    val requested = manager.requestPinAppWidget(provider, null, null)
                    if (requested) return true
                }
            }
            Toast.makeText(
                context,
                "Nhấn giữ màn hình chính → Widget → chọn Nhạc — Lời bài hát để thêm.",
                Toast.LENGTH_LONG,
            ).show()
            return false
        }

        private fun readCachedState(context: Context): LyricsWidgetState {
            val prefs = context.getSharedPreferences(WidgetGlassRenderer.PREFS_NAME, Context.MODE_PRIVATE)
            return LyricsWidgetState(
                title = prefs.getString(WidgetGlassRenderer.KEY_TITLE, null).orEmpty().ifBlank { "Nhạc" },
                artist = prefs.getString(WidgetGlassRenderer.KEY_ARTIST, null).orEmpty().ifBlank { "Lời bài hát" },
                coverUri = prefs.getString(WidgetGlassRenderer.KEY_COVER_URI, null)?.takeIf { it.isNotBlank() },
                isPlaying = prefs.getBoolean(WidgetGlassRenderer.KEY_IS_PLAYING, false),
                prevLine = prefs.getString(WidgetGlassRenderer.KEY_LYRIC_PREV, null).orEmpty(),
                activeLine = prefs.getString(WidgetGlassRenderer.KEY_LYRIC_ACTIVE, null).orEmpty()
                    .ifBlank { "Chưa có lời bài hát đồng bộ" },
                activeProgress = prefs.getFloat(WidgetGlassRenderer.KEY_LYRIC_PROGRESS, 0f).coerceIn(0f, 1f),
                nextLine1 = prefs.getString(WidgetGlassRenderer.KEY_LYRIC_NEXT1, null).orEmpty(),
                nextLine2 = prefs.getString(WidgetGlassRenderer.KEY_LYRIC_NEXT2, null).orEmpty(),
                nextLine3 = prefs.getString(WidgetGlassRenderer.KEY_LYRIC_NEXT3, null).orEmpty(),
                glassOpacity = prefs.getFloat(WidgetGlassRenderer.KEY_GLASS_OPACITY, 0.22f).coerceIn(0.06f, 0.90f),
                glass3dEnabled = prefs.getBoolean(WidgetGlassRenderer.KEY_GLASS_3D, true),
                themeColorId = prefs.getString(WidgetGlassRenderer.KEY_THEME_COLOR, "auto").orEmpty(),
                playStyleId = prefs.getString(WidgetGlassRenderer.KEY_PLAY_STYLE, "cat-paw").orEmpty(),
            )
        }

        private fun buildRemoteViews(
            context: Context,
            state: LyricsWidgetState,
            options: Bundle?,
        ): RemoteViews {
            val (wDp, hDp) = WidgetGlassRenderer.resolveWidgetSizeDp(context, options, 264, 136)

            val aspect = wDp.toFloat() / hDp.coerceAtLeast(1).toFloat()
            val isSquare = wDp >= 108 && hDp >= 108 && aspect in 0.72f..1.35f
            val isCompact = !isSquare && hDp < 106
            val isLarge = !isSquare && !isCompact && hDp >= 168

            val layoutId = when {
                isSquare -> R.layout.widget_tnhac_lyrics_square
                isCompact -> R.layout.widget_tnhac_lyrics_compact
                isLarge -> R.layout.widget_tnhac_lyrics_large
                else -> R.layout.widget_tnhac_lyrics
            }

            val scale = when {
                isSquare -> (min(wDp, hDp) / 164f).coerceIn(0.76f, 1.58f)
                isCompact -> min(wDp / 260f, hDp / 82f).coerceIn(0.76f, 1.18f)
                isLarge -> min(wDp / 276f, hDp / 192f).coerceIn(0.92f, 1.52f)
                else -> min(wDp / 264f, hDp / 138f).coerceIn(0.84f, 1.28f)
            }

            val views = RemoteViews(context.packageName, layoutId)
            val theme = WidgetGlassRenderer.resolveTheme(state.themeColorId, state.playStyleId)
            val isCatPaw = state.playStyleId == "cat-paw"
            val density = context.resources.displayMetrics.density

            val glassBmp = WidgetGlassRenderer.renderGlass3dCard(
                widthDp = wDp,
                heightDp = hDp,
                outerRadiusDp = (if (isCompact) 20f else 24f) * min(scale, 1.18f),
                glassOpacity = state.glassOpacity,
                glass3dEnabled = state.glass3dEnabled,
                density = density,
                accentColor = theme.accent,
            )
            views.setImageViewBitmap(R.id.lyrics_widget_bg, glassBmp)

            // Header knitted / cover icon & track info scaled proportionally (Binder-safe!)
            val iconDp = when {
                isSquare -> (24f * scale).coerceIn(20f, 38f)
                isCompact -> (32f * scale).coerceIn(26f, 44f)
                isLarge -> (28f * scale).coerceIn(24f, 40f)
                else -> (22f * scale).coerceIn(19f, 32f)
            }
            WidgetGlassRenderer.setViewSquareDp(views, R.id.lyrics_widget_icon, iconDp)
            val iconPx = (iconDp * 1.6f).toInt().coerceIn(48, 84)
            val coverBmp = WidgetGlassRenderer.loadRoundedCoverBitmap(context, state.coverUri, iconPx, 0.28f)
            if (coverBmp != null) {
                views.setImageViewBitmap(R.id.lyrics_widget_icon, coverBmp)
            } else {
                WidgetGlassRenderer.loadCircularDrawableBitmap(context, R.drawable.widget_knitted_default_icon, iconPx)?.let {
                    views.setImageViewBitmap(R.id.lyrics_widget_icon, it)
                }
            }
            views.setTextViewText(R.id.lyrics_widget_title, state.title)
            views.setTextColor(R.id.lyrics_widget_title, theme.heading)
            views.setTextViewTextSize(
                R.id.lyrics_widget_title,
                TypedValue.COMPLEX_UNIT_SP,
                ((if (isLarge) 12f else if (isSquare) 10.5f else if (isCompact) 10f else 11f) * scale).coerceIn(9f, 16f),
            )

            // Active theme-colored glossy Play/Pause button scaled proportionally (Binder-safe <= 96px!)
            val playDp = when {
                isSquare -> (28f * scale).coerceIn(24f, 44f)
                isCompact -> (34f * scale).coerceIn(28f, 44f)
                isLarge -> (36f * scale).coerceIn(32f, 50f)
                else -> (32f * scale).coerceIn(28f, 42f)
            }
            val playBmp = WidgetGlassRenderer.renderPlayButton(
                sizePx = (playDp * 1.85f).toInt().coerceIn(64, 96),
                theme = theme,
                isPlaying = state.isPlaying,
                isCatPaw = isCatPaw,
            )
            views.setImageViewBitmap(R.id.lyrics_btn_play, playBmp)
            WidgetGlassRenderer.setViewSquareDp(views, R.id.lyrics_btn_play, playDp)

            if (!isCompact && !isSquare) {
                val stepDp = (playDp * 0.82f).coerceIn(22f, 40f)
                val showSteps = wDp >= 215
                if (showSteps) {
                    val stepPx = (stepDp * 1.8f).toInt().coerceIn(52, 76)
                    val prevBmp = WidgetGlassRenderer.renderStepButton(stepPx, theme, isNext = false, isCatPaw = isCatPaw)
                    val nextBmp = WidgetGlassRenderer.renderStepButton(stepPx, theme, isNext = true, isCatPaw = isCatPaw)
                    views.setImageViewBitmap(R.id.lyrics_btn_prev, prevBmp)
                    views.setImageViewBitmap(R.id.lyrics_btn_next, nextBmp)
                    WidgetGlassRenderer.setViewSquareDp(views, R.id.lyrics_btn_prev, stepDp)
                    WidgetGlassRenderer.setViewSquareDp(views, R.id.lyrics_btn_next, stepDp)
                    views.setViewVisibility(R.id.lyrics_btn_prev, View.VISIBLE)
                    views.setViewVisibility(R.id.lyrics_btn_next, View.VISIBLE)
                    views.setOnClickPendingIntent(R.id.lyrics_btn_prev, buildBroadcastIntent(context, ACTION_LYRICS_PREV, 201))
                    views.setOnClickPendingIntent(R.id.lyrics_btn_next, buildBroadcastIntent(context, ACTION_LYRICS_NEXT, 203))
                } else {
                    views.setViewVisibility(R.id.lyrics_btn_prev, View.GONE)
                    views.setViewVisibility(R.id.lyrics_btn_next, View.GONE)
                }
            }

            // Active lyric line rendered with word-by-word karaoke sweep bitmap (Binder-safe <= 320x48 ≈ 60KB)
            val karaokeText = state.activeLine.trim()
            if (karaokeText.isNotEmpty() && state.activeLine != "Chưa có lời bài hát đồng bộ") {
                val bmpW = when {
                    isSquare -> 220
                    isCompact -> 240
                    else -> 320
                }
                val bmpH = when {
                    isSquare -> 44
                    isCompact -> 28
                    isLarge -> 48
                    else -> 44
                }
                val fontPx = when {
                    isSquare -> 17f * scale
                    isCompact -> 16f * scale
                    isLarge -> 20f * scale
                    else -> 18.5f * scale
                }
                val karaokeBmp = WidgetGlassRenderer.renderKaraokeLyricBitmap(
                    text = karaokeText,
                    progress01 = if (state.isPlaying || state.activeProgress > 0.01f) state.activeProgress else 0f,
                    widthPx = bmpW,
                    heightPx = bmpH,
                    fontSizePx = fontPx,
                    theme = theme,
                    maxLines = if (isCompact) 1 else 2,
                    alignLeft = isCompact,
                )
                views.setImageViewBitmap(R.id.lyrics_line_active_img, karaokeBmp)
                views.setViewVisibility(R.id.lyrics_line_active_img, View.VISIBLE)
                views.setViewVisibility(R.id.lyrics_line_active, View.GONE)
            } else {
                views.setViewVisibility(R.id.lyrics_line_active_img, View.GONE)
                views.setViewVisibility(R.id.lyrics_line_active, View.VISIBLE)
                views.setTextViewText(R.id.lyrics_line_active, state.activeLine)
                views.setTextColor(R.id.lyrics_line_active, theme.accent)
                views.setTextViewTextSize(
                    R.id.lyrics_line_active,
                    TypedValue.COMPLEX_UNIT_SP,
                    ((if (isLarge) 15f else if (isSquare) 12.8f else if (isCompact) 12.5f else 13.5f) * scale).coerceIn(11f, 21f),
                )
            }

            if (!isCompact) {
                views.setTextViewText(R.id.lyrics_line_prev, state.prevLine)
                views.setTextColor(R.id.lyrics_line_prev, theme.muted)
                views.setTextViewTextSize(
                    R.id.lyrics_line_prev,
                    TypedValue.COMPLEX_UNIT_SP,
                    ((if (isLarge) 11.5f else if (isSquare) 10.5f else 11f) * scale).coerceIn(9f, 16f),
                )
                views.setViewVisibility(R.id.lyrics_line_prev, if (state.prevLine.isNotBlank()) View.VISIBLE else View.INVISIBLE)
            }

            views.setTextViewText(R.id.lyrics_line_next1, state.nextLine1)
            views.setTextColor(R.id.lyrics_line_next1, theme.muted)
            views.setTextViewTextSize(
                R.id.lyrics_line_next1,
                TypedValue.COMPLEX_UNIT_SP,
                ((if (isLarge) 12f else if (isSquare) 10.5f else if (isCompact) 10.5f else 11f) * scale).coerceIn(9f, 16.5f),
            )
            views.setViewVisibility(R.id.lyrics_line_next1, if (state.nextLine1.isNotBlank()) View.VISIBLE else View.GONE)

            if (isLarge) {
                views.setTextViewText(R.id.lyrics_line_next2, state.nextLine2)
                views.setTextColor(R.id.lyrics_line_next2, theme.muted)
                views.setTextViewTextSize(
                    R.id.lyrics_line_next2,
                    TypedValue.COMPLEX_UNIT_SP,
                    (11.5f * scale).coerceIn(10f, 16f),
                )
                views.setViewVisibility(R.id.lyrics_line_next2, if (state.nextLine2.isNotBlank()) View.VISIBLE else View.GONE)

                views.setTextViewText(R.id.lyrics_line_next3, state.nextLine3)
                views.setTextColor(R.id.lyrics_line_next3, theme.muted)
                views.setTextViewTextSize(
                    R.id.lyrics_line_next3,
                    TypedValue.COMPLEX_UNIT_SP,
                    (11f * scale).coerceIn(9.5f, 15f),
                )
                views.setViewVisibility(R.id.lyrics_line_next3, if (state.nextLine3.isNotBlank()) View.VISIBLE else View.GONE)
            }

            val launchIntent = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            }
            val openPending = PendingIntent.getActivity(
                context,
                200,
                launchIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            views.setOnClickPendingIntent(R.id.lyrics_widget_root, openPending)
            views.setOnClickPendingIntent(R.id.lyrics_btn_play, buildBroadcastIntent(context, ACTION_LYRICS_PLAY_PAUSE, 202))
            return views
        }

        private fun buildBroadcastIntent(context: Context, action: String, requestCode: Int): PendingIntent {
            val intent = Intent(context, TnhacLyricsWidgetProvider::class.java).apply {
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
