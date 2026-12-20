package com.tnhac.player.player

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Bundle
import androidx.annotation.OptIn
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.audio.AudioSink
import androidx.media3.exoplayer.audio.DefaultAudioSink
import androidx.media3.session.CommandButton
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService
import androidx.media3.session.SessionCommand
import androidx.media3.session.SessionResult
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import com.tnhac.player.MainActivity
import com.tnhac.player.R
import com.tnhac.player.data.SettingsStore
import com.tnhac.player.widget.TnhacAppWidgetProvider

@OptIn(UnstableApi::class)
class TnhacPlaybackService : MediaSessionService() {
    private var mediaSession: MediaSession? = null
    private lateinit var player: ExoPlayer

    private val closeSessionCommand = SessionCommand(ACTION_CLOSE_PLAYER, Bundle.EMPTY)

    private val closeCommandButton: CommandButton by lazy {
        CommandButton.Builder(CommandButton.ICON_UNDEFINED)
            .setDisplayName("Tắt trình phát")
            .setCustomIconResId(R.drawable.ic_notif_close)
            .setSessionCommand(closeSessionCommand)
            .build()
    }

    private val sessionCallback = object : MediaSession.Callback {
        override fun onConnect(
            session: MediaSession,
            controller: MediaSession.ControllerInfo,
        ): MediaSession.ConnectionResult {
            val baseResult = super.onConnect(session, controller)
            val availableCommands = baseResult.availableSessionCommands
                .buildUpon()
                .add(closeSessionCommand)
                .build()
            return MediaSession.ConnectionResult.AcceptedResultBuilder(session)
                .setAvailableSessionCommands(availableCommands)
                .setAvailablePlayerCommands(baseResult.availablePlayerCommands)
                .build()
        }

        override fun onCustomCommand(
            session: MediaSession,
            controller: MediaSession.ControllerInfo,
            customCommand: SessionCommand,
            args: Bundle,
        ): ListenableFuture<SessionResult> {
            if (customCommand.customAction == ACTION_CLOSE_PLAYER) {
                stopPlayerAndDismissNotification()
                return Futures.immediateFuture(SessionResult(SessionResult.RESULT_SUCCESS))
            }
            return super.onCustomCommand(session, controller, customCommand, args)
        }
    }

    private val playerListener = object : Player.Listener {
        override fun onAudioSessionIdChanged(audioSessionId: Int) {
            AudioFxEngine.attachSession(applicationContext, audioSessionId)
        }

        override fun onIsPlayingChanged(isPlaying: Boolean) {
            if (!isPlaying) {
                AudioFxEngine.clearFrame()
            } else {
                AudioFxEngine.attachSession(applicationContext, player.audioSessionId)
            }
            pushWidgetUpdate()
        }

        override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) {
            pushWidgetUpdate()
        }
    }

    private fun pushWidgetUpdate() {
        val meta = player.currentMediaItem?.mediaMetadata
        TnhacAppWidgetProvider.updateAllWidgets(
            context = applicationContext,
            title = meta?.title?.toString()?.takeIf { it.isNotBlank() },
            artist = meta?.artist?.toString()?.takeIf { it.isNotBlank() },
            coverUri = meta?.artworkUri?.toString(),
            updateCover = meta != null,
            isPlaying = player.isPlaying,
            positionMs = player.currentPosition.coerceAtLeast(0L),
            durationMs = player.duration.takeIf { it > 0L },
        )
    }

    private fun stopPlayerAndDismissNotification() {
        AudioFxEngine.clearFrame()
        runCatching {
            player.pause()
            player.stop()
            player.clearMediaItems()
        }
        TnhacAppWidgetProvider.updateAllWidgets(
            context = applicationContext,
            isPlaying = false,
            positionMs = 0L,
        )
        runCatching {
            stopForeground(STOP_FOREGROUND_REMOVE)
        }
        stopSelf()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_CLOSE_PLAYER -> {
                stopPlayerAndDismissNotification()
                return START_NOT_STICKY
            }
            ACTION_WIDGET_PLAY_PAUSE -> {
                if (player.mediaItemCount == 0) {
                    val launchIntent = Intent(this, MainActivity::class.java).apply {
                        this.flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
                    }
                    runCatching { startActivity(launchIntent) }
                } else if (player.isPlaying) {
                    player.pause()
                } else {
                    if (player.playbackState == Player.STATE_IDLE || player.playbackState == Player.STATE_ENDED) {
                        if (player.playbackState == Player.STATE_ENDED) player.seekTo(0L)
                        player.prepare()
                    }
                    player.play()
                }
                pushWidgetUpdate()
            }
            ACTION_WIDGET_NEXT -> {
                if (player.mediaItemCount > 0) {
                    if (player.hasNextMediaItem()) {
                        player.seekToNextMediaItem()
                    } else {
                        player.seekToDefaultPosition(0)
                    }
                    player.play()
                }
                pushWidgetUpdate()
            }
            ACTION_WIDGET_PREV -> {
                if (player.mediaItemCount > 0) {
                    if (player.currentPosition > 3000L) {
                        player.seekTo(0L)
                    } else if (player.hasPreviousMediaItem()) {
                        player.seekToPreviousMediaItem()
                    } else {
                        player.seekToDefaultPosition(player.mediaItemCount - 1)
                    }
                    player.play()
                }
                pushWidgetUpdate()
            }
        }
        return super.onStartCommand(intent, flags, startId)
    }

    override fun onCreate() {
        super.onCreate()
        val settings = SettingsStore(this).loadAppearance()
        AudioFxEngine.setEqPreset(settings.eqPreset)
        TnhacAppWidgetProvider.updateAllWidgets(
            context = applicationContext,
            glassOpacity = settings.widgetGlassOpacity,
            glass3dEnabled = settings.glass3dEnabled,
            themeColorId = settings.uiThemeColor.id,
            playStyleId = settings.playButtonStyle.id,
        )

        val audioAttrs = AudioAttributes.Builder()
            .setUsage(C.USAGE_MEDIA)
            .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
            .build()

        val renderersFactory = object : DefaultRenderersFactory(this) {
            override fun buildAudioSink(
                context: Context,
                enableFloatOutput: Boolean,
                enableAudioOutputPlaybackParameters: Boolean,
            ): AudioSink {
                return DefaultAudioSink.Builder(context)
                    .setEnableFloatOutput(enableFloatOutput)
                    .setEnableAudioOutputPlaybackParameters(enableAudioOutputPlaybackParameters)
                    .setAudioProcessors(arrayOf<AudioProcessor>(AudioFxEngine.fftTapProcessor))
                    .build()
            }
        }

        player = ExoPlayer.Builder(this, renderersFactory)
            .setAudioAttributes(audioAttrs, true)
            .setHandleAudioBecomingNoisy(true)
            .setWakeMode(C.WAKE_MODE_LOCAL)
            .build()
            .apply {
                addListener(playerListener)
            }

        if (player.audioSessionId > 0) {
            AudioFxEngine.attachSession(applicationContext, player.audioSessionId)
        }

        val launchIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val sessionActivity = PendingIntent.getActivity(
            this,
            0,
            launchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        mediaSession = MediaSession.Builder(this, player)
            .setSessionActivity(sessionActivity)
            .setCallback(sessionCallback)
            .setCustomLayout(listOf(closeCommandButton))
            .build()
    }

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaSession? =
        mediaSession

    override fun onTaskRemoved(rootIntent: Intent?) {
        val currentPlayer = mediaSession?.player
        if (currentPlayer == null || !currentPlayer.playWhenReady || currentPlayer.mediaItemCount == 0) {
            stopSelf()
        }
    }

    override fun onDestroy() {
        AudioFxEngine.release()
        mediaSession?.run {
            player.removeListener(playerListener)
            player.release()
            release()
            mediaSession = null
        }
        super.onDestroy()
    }

    companion object {
        const val ACTION_CLOSE_PLAYER = "com.tnhac.player.service.ACTION_CLOSE_PLAYER"
        const val ACTION_WIDGET_PLAY_PAUSE = "com.tnhac.player.service.ACTION_WIDGET_PLAY_PAUSE"
        const val ACTION_WIDGET_NEXT = "com.tnhac.player.service.ACTION_WIDGET_NEXT"
        const val ACTION_WIDGET_PREV = "com.tnhac.player.service.ACTION_WIDGET_PREV"
    }
}
