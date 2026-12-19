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

            val manager = AppWidgetManager.getInstance(appContext)
            val ids = manager.getAppWidgetIds(ComponentName(appContext, TnhacAppWidgetProvider::class.java))
            if (ids.isNotEmpty()) {
                val state = readCachedState(appContext)
                for (id in ids) {
                    val opts = manager.getAppWidgetOptions(id)
                    manager.updateAppWidget(id, buildRemoteViews(appContext, state, opts))
                }
            }
            if (alsoRefreshLyricsWidget) {
                TnhacLyricsWidgetProvider.refreshExistingWidgets(appContext)
            }
        }

        fun refreshExistingWidgets(context: Context) {
            val appContext = context.applicationContext
            val manager = AppWidgetManager.getInstance(appContext)
            val ids = manager.getAppWidgetIds(ComponentName(appContext, TnhacAppWidgetProvider::class.java))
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
                val provider = ComponentName(context, TnhacAppWidgetProvider::class.java)
                if (manager.isRequestPinAppWidgetSupported) {
                    val requested = manager.requestPinAppWidget(provider, null, null)
                    if (requested) return true
                }
            }
            Toast.makeText(
                context,
                "Nhấn giữ màn hình chính → Widget → chọn Trình Phát TNhạc để thêm.",
                Toast.LENGTH_LONG,
            ).show()
            return false
        }

        private fun readCachedState(context: Context): WidgetState {
            val prefs = context.getSharedPreferences(WidgetGlassRenderer.PREFS_NAME, Context.MODE_PRIVATE)
            return WidgetState(
                title = prefs.getString(WidgetGlassRenderer.KEY_TITLE, null).orEmpty().ifBlank { "Trình Phát TNhạc" },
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
            val minW = options?.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 264) ?: 264
            val minH = options?.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 132) ?: 132
            val wDp = if (minW > 0) minW else 264
            val hDp = if (minH > 0) minH else 132

            val isCompact = hDp < 102 || wDp < 205
            val isLarge = !isCompact && hDp >= 164

            val layoutId = when {
                isCompact -> R.layout.widget_tnhac_player_compact
                isLarge -> R.layout.widget_tnhac_player_large
                else -> R.layout.widget_tnhac_player
            }

            val views = RemoteViews(context.packageName, layoutId)
            val theme = WidgetGlassRenderer.resolveTheme(state.themeColorId, state.playStyleId)
            val isCatPaw = state.playStyleId == "cat-paw"
            val density = context.resources.displayMetrics.density

            // Real 3D frosted glass card bitmap sized cleanly to widget dimensions
            val glassBmp = WidgetGlassRenderer.renderGlass3dCard(
                widthDp = wDp,
                heightDp = if (isCompact) hDp.coerceIn(64, 96) else if (isLarge) hDp.coerceIn(164, 300) else hDp.coerceIn(124, 176),
                outerRadiusDp = if (isCompact) 20f else 24f,
                glassOpacity = state.glassOpacity,
                glass3dEnabled = state.glass3dEnabled,
                density = density,
                accentColor = theme.accent,
            )
            views.setImageViewBitmap(R.id.widget_card_bg, glassBmp)

            // Theme-matched 3D Play / Pause / Prev / Next buttons
            val playBmp = WidgetGlassRenderer.renderPlayButton(
                sizePx = if (isCompact) 112 else 128,
                theme = theme,
                isPlaying = state.isPlaying,
                isCatPaw = isCatPaw,
            )
            val prevBmp = WidgetGlassRenderer.renderStepButton(
                sizePx = if (isCompact) 92 else 104,
                theme = theme,
                isNext = false,
                isCatPaw = isCatPaw,
            )
            val nextBmp = WidgetGlassRenderer.renderStepButton(
                sizePx = if (isCompact) 92 else 104,
                theme = theme,
                isNext = true,
                isCatPaw = isCatPaw,
            )
            views.setImageViewBitmap(R.id.widget_btn_play, playBmp)
            views.setImageViewBitmap(R.id.widget_btn_prev, prevBmp)
            views.setImageViewBitmap(R.id.widget_btn_next, nextBmp)

            // Header knitted yarn icon & label (medium & large layouts)
            if (!isCompact) {
                WidgetGlassRenderer.loadCircularDrawableBitmap(context, R.drawable.widget_knitted_default_icon, 64)?.let {
                    views.setImageViewBitmap(R.id.widget_header_icon, it)
                }
                views.setTextColor(R.id.widget_header_title, theme.heading)

                val frac = if (state.durationMs > 0L) {
                    (state.positionMs.toFloat() / state.durationMs.toFloat()).coerceIn(0f, 1f)
                } else {
                    0f
                }
                val progBmp = WidgetGlassRenderer.renderProgressBar(
                    widthPx = 420,
                    heightPx = 10,
                    fraction = frac,
                    theme = theme,
                )
                views.setImageViewBitmap(R.id.widget_progress_img, progBmp)
                views.setTextViewText(
                    R.id.widget_time,
                    "${WidgetGlassRenderer.formatDuration(state.positionMs)} / ${WidgetGlassRenderer.formatDuration(state.durationMs)}",
                )
                views.setTextColor(R.id.widget_time, theme.muted)
            }

            if (isLarge) {
                if (state.activeLyric.isNotBlank()) {
                    views.setViewVisibility(R.id.widget_large_lyric, View.VISIBLE)
                    views.setTextViewText(R.id.widget_large_lyric, state.activeLyric)
                    views.setTextColor(R.id.widget_large_lyric, theme.accent)
                } else {
                    views.setViewVisibility(R.id.widget_large_lyric, View.GONE)
                }
            }

            // Track text & cover artwork
            views.setTextViewText(R.id.widget_title, state.title)
            views.setTextColor(R.id.widget_title, theme.heading)
            views.setTextViewText(R.id.widget_artist, state.artist)
            views.setTextColor(R.id.widget_artist, theme.muted)

            val coverSize = if (isLarge) 180 else 144
            val roundedCover = WidgetGlassRenderer.loadRoundedCoverBitmap(context, state.coverUri, coverSize)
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
