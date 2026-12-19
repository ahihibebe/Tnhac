package com.tnhac.player.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.view.View
import android.widget.RemoteViews
import android.widget.Toast
import com.tnhac.player.MainActivity
import com.tnhac.player.R
import com.tnhac.player.player.TnhacPlaybackService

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
            val nextLine1: String,
            val nextLine2: String,
            val nextLine3: String,
            val glassOpacity: Float,
            val glass3dEnabled: Boolean,
            val themeColorId: String,
            val playStyleId: String,
        )

        fun updateLyrics(
            context: Context,
            prevLine: String,
            activeLine: String,
            nextLine1: String,
            nextLine2: String = "",
            nextLine3: String = "",
        ) {
            val appContext = context.applicationContext
            val prefs = appContext.getSharedPreferences(WidgetGlassRenderer.PREFS_NAME, Context.MODE_PRIVATE)
            prefs.edit()
                .putString(WidgetGlassRenderer.KEY_LYRIC_PREV, prevLine)
                .putString(WidgetGlassRenderer.KEY_LYRIC_ACTIVE, activeLine)
                .putString(WidgetGlassRenderer.KEY_LYRIC_NEXT1, nextLine1)
                .putString(WidgetGlassRenderer.KEY_LYRIC_NEXT2, nextLine2)
                .putString(WidgetGlassRenderer.KEY_LYRIC_NEXT3, nextLine3)
                .apply()

            refreshExistingWidgets(appContext)
            TnhacAppWidgetProvider.refreshExistingWidgets(appContext)
        }

        fun refreshExistingWidgets(context: Context) {
            val appContext = context.applicationContext
            val manager = AppWidgetManager.getInstance(appContext)
            val ids = manager.getAppWidgetIds(ComponentName(appContext, TnhacLyricsWidgetProvider::class.java))
            if (ids.isEmpty()) return
            val state = readCachedState(appContext)
            for (id in ids) {
                val opts = manager.getAppWidgetOptions(id)
                manager.updateAppWidget(id, buildRemoteViews(appContext, state, opts))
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
                "Nhấn giữ màn hình chính → Widget → chọn TNhac Lời bài hát để thêm.",
                Toast.LENGTH_LONG,
            ).show()
            return false
        }

        private fun readCachedState(context: Context): LyricsWidgetState {
            val prefs = context.getSharedPreferences(WidgetGlassRenderer.PREFS_NAME, Context.MODE_PRIVATE)
            return LyricsWidgetState(
                title = prefs.getString(WidgetGlassRenderer.KEY_TITLE, null).orEmpty().ifBlank { "Trình Phát TNhạc" },
                artist = prefs.getString(WidgetGlassRenderer.KEY_ARTIST, null).orEmpty().ifBlank { "Lời bài hát" },
                coverUri = prefs.getString(WidgetGlassRenderer.KEY_COVER_URI, null)?.takeIf { it.isNotBlank() },
                isPlaying = prefs.getBoolean(WidgetGlassRenderer.KEY_IS_PLAYING, false),
                prevLine = prefs.getString(WidgetGlassRenderer.KEY_LYRIC_PREV, null).orEmpty(),
                activeLine = prefs.getString(WidgetGlassRenderer.KEY_LYRIC_ACTIVE, null).orEmpty()
                    .ifBlank { "Chưa có lời bài hát đồng bộ" },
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
            val minW = options?.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 264) ?: 264
            val minH = options?.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 128) ?: 128
            val wDp = if (minW > 0) minW else 264
            val hDp = if (minH > 0) minH else 128

            val isCompact = hDp < 104
            val isLarge = !isCompact && hDp >= 168

            val layoutId = when {
                isCompact -> R.layout.widget_tnhac_lyrics_compact
                isLarge -> R.layout.widget_tnhac_lyrics_large
                else -> R.layout.widget_tnhac_lyrics
            }

            val views = RemoteViews(context.packageName, layoutId)
            val theme = WidgetGlassRenderer.resolveTheme(state.themeColorId, state.playStyleId)
            val isCatPaw = state.playStyleId == "cat-paw"
            val density = context.resources.displayMetrics.density

            val glassBmp = WidgetGlassRenderer.renderGlass3dCard(
                widthDp = wDp,
                heightDp = if (isCompact) hDp.coerceIn(72, 102) else if (isLarge) hDp.coerceIn(168, 340) else hDp.coerceIn(112, 174),
                outerRadiusDp = if (isCompact) 20f else 24f,
                glassOpacity = state.glassOpacity,
                glass3dEnabled = state.glass3dEnabled,
                density = density,
                accentColor = theme.accent,
            )
            views.setImageViewBitmap(R.id.lyrics_widget_bg, glassBmp)

            // Header knitted / cover icon & track info
            val coverBmp = WidgetGlassRenderer.loadRoundedCoverBitmap(context, state.coverUri, 72, 0.28f)
            if (coverBmp != null) {
                views.setImageViewBitmap(R.id.lyrics_widget_icon, coverBmp)
            } else {
                WidgetGlassRenderer.loadCircularDrawableBitmap(context, R.drawable.widget_knitted_default_icon, 64)?.let {
                    views.setImageViewBitmap(R.id.lyrics_widget_icon, it)
                }
            }
            views.setTextViewText(R.id.lyrics_widget_title, state.title)
            views.setTextColor(R.id.lyrics_widget_title, theme.heading)

            // Active theme-colored glossy Play/Pause button
            val playBmp = WidgetGlassRenderer.renderPlayButton(
                sizePx = if (isCompact) 96 else 108,
                theme = theme,
                isPlaying = state.isPlaying,
                isCatPaw = isCatPaw,
            )
            views.setImageViewBitmap(R.id.lyrics_btn_play, playBmp)

            if (!isCompact) {
                val prevBmp = WidgetGlassRenderer.renderStepButton(88, theme, isNext = false, isCatPaw = isCatPaw)
                val nextBmp = WidgetGlassRenderer.renderStepButton(88, theme, isNext = true, isCatPaw = isCatPaw)
                views.setImageViewBitmap(R.id.lyrics_btn_prev, prevBmp)
                views.setImageViewBitmap(R.id.lyrics_btn_next, nextBmp)
                views.setOnClickPendingIntent(R.id.lyrics_btn_prev, buildBroadcastIntent(context, ACTION_LYRICS_PREV, 201))
                views.setOnClickPendingIntent(R.id.lyrics_btn_next, buildBroadcastIntent(context, ACTION_LYRICS_NEXT, 203))
            }

            // Active lyric line highlighted in active theme accent color
            views.setTextViewText(R.id.lyrics_line_active, state.activeLine)
            views.setTextColor(R.id.lyrics_line_active, theme.accent)

            if (!isCompact) {
                views.setTextViewText(R.id.lyrics_line_prev, state.prevLine)
                views.setTextColor(R.id.lyrics_line_prev, theme.muted)
                views.setViewVisibility(R.id.lyrics_line_prev, if (state.prevLine.isNotBlank()) View.VISIBLE else View.INVISIBLE)
            }

            views.setTextViewText(R.id.lyrics_line_next1, state.nextLine1)
            views.setTextColor(R.id.lyrics_line_next1, theme.muted)
            views.setViewVisibility(R.id.lyrics_line_next1, if (state.nextLine1.isNotBlank()) View.VISIBLE else View.GONE)

            if (isLarge) {
                views.setTextViewText(R.id.lyrics_line_next2, state.nextLine2)
                views.setTextColor(R.id.lyrics_line_next2, theme.muted)
                views.setViewVisibility(R.id.lyrics_line_next2, if (state.nextLine2.isNotBlank()) View.VISIBLE else View.GONE)

                views.setTextViewText(R.id.lyrics_line_next3, state.nextLine3)
                views.setTextColor(R.id.lyrics_line_next3, theme.muted)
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
