package com.tnhac.player.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.RectF
import android.net.Uri
import android.os.Build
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
        for (appWidgetId in appWidgetIds) {
            appWidgetManager.updateAppWidget(appWidgetId, buildRemoteViews(context, state))
        }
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

        private const val PREFS_NAME = "tnhac_widget_state"
        private const val KEY_TITLE = "title"
        private const val KEY_ARTIST = "artist"
        private const val KEY_COVER_URI = "cover_uri"
        private const val KEY_IS_PLAYING = "is_playing"
        private const val KEY_GLASS_OPACITY = "glass_opacity"

        private data class WidgetState(
            val title: String,
            val artist: String,
            val coverUri: String?,
            val isPlaying: Boolean,
            val glassOpacity: Float,
        )

        fun updateAllWidgets(
            context: Context,
            title: String? = null,
            artist: String? = null,
            coverUri: String? = null,
            updateCover: Boolean = false,
            isPlaying: Boolean? = null,
            glassOpacity: Float? = null,
        ) {
            val appContext = context.applicationContext
            val prefs = appContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val editor = prefs.edit()
            if (title != null) editor.putString(KEY_TITLE, title)
            if (artist != null) editor.putString(KEY_ARTIST, artist)
            if (updateCover) editor.putString(KEY_COVER_URI, coverUri.orEmpty())
            if (isPlaying != null) editor.putBoolean(KEY_IS_PLAYING, isPlaying)
            if (glassOpacity != null) editor.putFloat(KEY_GLASS_OPACITY, glassOpacity.coerceIn(0.06f, 0.90f))
            editor.apply()

            val manager = AppWidgetManager.getInstance(appContext)
            val ids = manager.getAppWidgetIds(ComponentName(appContext, TnhacAppWidgetProvider::class.java))
            if (ids.isEmpty()) return
            val state = readCachedState(appContext)
            val views = buildRemoteViews(appContext, state)
            for (id in ids) {
                manager.updateAppWidget(id, views)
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
                "Nhấn giữ màn hình chính → Widget → chọn TNhac Player để thêm.",
                Toast.LENGTH_LONG,
            ).show()
            return false
        }

        private fun readCachedState(context: Context): WidgetState {
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val rawTitle = prefs.getString(KEY_TITLE, null).orEmpty().ifBlank { "TNhac Player" }
            val rawArtist = prefs.getString(KEY_ARTIST, null).orEmpty().ifBlank { "Chạm để mở trình phát" }
            val rawCover = prefs.getString(KEY_COVER_URI, null)?.takeIf { it.isNotBlank() }
            val isPlaying = prefs.getBoolean(KEY_IS_PLAYING, false)
            val glassOpacity = prefs.getFloat(KEY_GLASS_OPACITY, 0.22f).coerceIn(0.06f, 0.90f)
            return WidgetState(rawTitle, rawArtist, rawCover, isPlaying, glassOpacity)
        }

        private fun buildRemoteViews(context: Context, state: WidgetState): RemoteViews {
            val views = RemoteViews(context.packageName, R.layout.widget_tnhac_player)
            views.setTextViewText(R.id.widget_title, state.title)
            views.setTextViewText(R.id.widget_artist, state.artist)
            views.setImageViewResource(
                R.id.widget_btn_play,
                if (state.isPlaying) R.drawable.ic_widget_pause else R.drawable.ic_widget_play,
            )

            // Sync glass opacity with appearance slider while keeping rounded shape drawable intact
            val bgAlpha = (115 + (state.glassOpacity * 185f).toInt()).coerceIn(60, 245)
            views.setInt(R.id.widget_card_bg, "setImageAlpha", bgAlpha)

            val roundedCover = loadRoundedCoverBitmap(context, state.coverUri, 144)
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

            views.setOnClickPendingIntent(
                R.id.widget_btn_prev,
                buildBroadcastIntent(context, ACTION_PREV, 101),
            )
            views.setOnClickPendingIntent(
                R.id.widget_btn_play,
                buildBroadcastIntent(context, ACTION_PLAY_PAUSE, 102),
            )
            views.setOnClickPendingIntent(
                R.id.widget_btn_next,
                buildBroadcastIntent(context, ACTION_NEXT, 103),
            )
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

        private fun loadRoundedCoverBitmap(context: Context, uriString: String?, sizePx: Int): Bitmap? {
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
                val radius = sizePx * 0.22f
                canvas.drawRoundRect(RectF(0f, 0f, sizePx.toFloat(), sizePx.toFloat()), radius, radius, paint)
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
}
