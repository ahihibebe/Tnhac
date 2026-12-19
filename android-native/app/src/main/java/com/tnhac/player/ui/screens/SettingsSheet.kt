package com.tnhac.player.ui.screens

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AdminPanelSettings
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.CenterFocusStrong
import androidx.compose.material.icons.rounded.Chat
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Equalizer
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material.icons.rounded.FolderOpen
import androidx.compose.material.icons.rounded.Image
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.OpenInNew
import androidx.compose.material.icons.rounded.Palette
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.RestartAlt
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.UploadFile
import androidx.compose.material.icons.rounded.Vibration
import androidx.compose.material.icons.rounded.VolumeUp
import androidx.compose.material.icons.rounded.Widgets
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.PrimaryTabRow
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRowDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import com.tnhac.player.R
import com.tnhac.player.model.AppearanceSettings
import com.tnhac.player.model.DEFAULT_MARQUEE_LINES
import com.tnhac.player.model.EqPreset
import com.tnhac.player.model.HapticStrength
import com.tnhac.player.model.PlayButtonStyle
import com.tnhac.player.model.PlaylistScrollbarStyle
import com.tnhac.player.model.SeekbarStyle
import com.tnhac.player.model.UiThemeColor
import com.tnhac.player.player.PlayerUiState
import com.tnhac.player.ui.components.HapticSignalBars
import androidx.compose.material.icons.rounded.Lyrics
import com.tnhac.player.ui.components.KnittedPlayerWidgetPreview
import com.tnhac.player.ui.components.LyricsWidgetPreview
import com.tnhac.player.ui.components.PlayButtonStylePreview
import com.tnhac.player.ui.components.PlaylistScrollbarMascot
import com.tnhac.player.ui.components.SeekbarRunnerIcon
import com.tnhac.player.ui.components.TnhacSleekSlider
import com.tnhac.player.ui.components.TrackCoverImage
import com.tnhac.player.ui.theme.LocalTnhacPalette
import com.tnhac.player.ui.theme.VISUALIZER_COLOR_PRESETS
import com.tnhac.player.ui.theme.paletteForColor
import com.tnhac.player.widget.TnhacAppWidgetProvider
import com.tnhac.player.widget.TnhacLyricsWidgetProvider
import java.util.Locale

private const val INFO_FACEBOOK_URL = "https://www.facebook.com/truongalone"
private const val INFO_MESSENGER_URL = "https://m.me/truongalone"
private const val INFO_BANK_NAME = "MB Bank"
private const val INFO_BANK_ACCOUNT = "220011026789"

private data class BuiltinWallpaperOption(
    val uri: String,
    val label: String,
    val drawableRes: Int?,
)

private val BUILTIN_WALLPAPERS = listOf(
    BuiltinWallpaperOption("", "Mặc định (Trắng)", null),
    BuiltinWallpaperOption("builtin://clouds", "Mây trắng kiến trúc", R.drawable.wallpaper_minimal_clouds),
    BuiltinWallpaperOption("builtin://botanical", "Hoa trà kính mờ", R.drawable.wallpaper_botanical_glass),
    BuiltinWallpaperOption("builtin://studio", "Phòng nghe Bắc Âu", R.drawable.wallpaper_acoustic_studio),
)

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun SettingsSheet(
    state: PlayerUiState,
    onDismiss: () -> Unit,
    onUpdateAppearance: ((AppearanceSettings) -> AppearanceSettings, Boolean) -> Unit,
    onPreviewHaptic: (HapticStrength) -> Unit,
    onPickWallpaper: () -> Unit,
    onPickDefaultCover: () -> Unit,
    onImportMarqueeTxt: () -> Unit,
    onPickOfflineFolder: () -> Unit,
    onClearOffline: () -> Unit,
    onSaveServerUrl: (String) -> Unit,
    onTogglePlayPause: () -> Unit,
    onPrev: () -> Unit,
    onNext: () -> Unit,
) {
    val palette = LocalTnhacPalette.current
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var activeTab by remember { mutableIntStateOf(0) }
    val appearance = state.appearance

    var serverDraft by remember(state.serverUrl) { mutableStateOf(state.serverUrl) }
    var wallpaperUrlDraft by remember(appearance.wallpaperUri) {
        mutableStateOf(
            if (appearance.wallpaperUri.startsWith("http")) appearance.wallpaperUri else ""
        )
    }
    var marqueeDraft by remember(appearance.marqueeLines) {
        mutableStateOf(appearance.marqueeLines.joinToString("\n"))
    }
    var showHexDialog by remember { mutableStateOf(false) }
    var hexDraft by remember(appearance.barColorHex) {
        mutableStateOf(String.format(Locale.US, "#%06X", (appearance.barColorHex and 0xFFFFFFL)))
    }
    var widgetPreviewTab by remember { mutableIntStateOf(0) } // 0 = Player, 1 = Lyrics
    var copiedKey by remember { mutableStateOf<String?>(null) }

    val context = LocalContext.current
    val copyToClipboard = { text: String ->
        val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
        cm?.setPrimaryClip(ClipData.newPlainText("TNhac", text))
    }

    val tabs = listOf(
        "Ảnh nền" to Icons.Rounded.Image,
        "Hiệu ứng" to Icons.Rounded.AutoAwesome,
        "Hiển thị" to Icons.Rounded.Palette,
        "Quản trị" to Icons.Rounded.AdminPanelSettings,
        "Info" to Icons.Rounded.Info,
    )

    val sheetBg = lerp(Color.White, palette.accentSoftBg, 0.36f)
    val softDivider = palette.accentBorder.copy(alpha = 0.45f)
    val themedOutlinedBorder = BorderStroke(1.dp, palette.accentBorder.copy(alpha = 0.85f))
    val themedOutlinedColors = ButtonDefaults.outlinedButtonColors(contentColor = palette.accentStrong)
    val themedButtonColors = ButtonDefaults.buttonColors(
        containerColor = palette.accent,
        contentColor = Color.White,
        disabledContainerColor = palette.accent.copy(alpha = 0.35f),
        disabledContentColor = Color.White.copy(alpha = 0.8f),
    )
    val themedFieldColors = OutlinedTextFieldDefaults.colors(
        focusedBorderColor = palette.accent,
        unfocusedBorderColor = palette.accentBorder.copy(alpha = 0.7f),
        cursorColor = palette.accent,
        focusedTextColor = palette.heading,
        unfocusedTextColor = palette.heading,
        focusedContainerColor = Color.White.copy(alpha = 0.86f),
        unfocusedContainerColor = Color.White.copy(alpha = 0.78f),
    )

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = sheetBg,
        dragHandle = {
            Box(
                modifier = Modifier
                    .padding(top = 8.dp, bottom = 4.dp)
                    .width(34.dp)
                    .height(4.dp)
                    .clip(RoundedCornerShape(50))
                    .background(palette.accentBorder.copy(alpha = 0.85f))
            )
        },
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .fillMaxHeight(0.88f),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 14.dp, vertical = 2.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                    Box(
                        contentAlignment = Alignment.Center,
                        modifier = Modifier
                            .size(26.dp)
                            .clip(RoundedCornerShape(8.dp))
                            .background(palette.accentSoftBg)
                            .border(1.dp, palette.accentBorder, RoundedCornerShape(8.dp)),
                    ) {
                        Icon(Icons.Rounded.Settings, contentDescription = null, tint = palette.accent, modifier = Modifier.size(15.dp))
                    }
                    Text("Cài đặt TNhac", fontSize = 15.sp, fontWeight = FontWeight.Bold, color = palette.heading)
                }
                IconButton(onClick = onDismiss, modifier = Modifier.size(28.dp)) {
                    Icon(Icons.Rounded.Close, contentDescription = "Đóng", tint = palette.muted, modifier = Modifier.size(18.dp))
                }
            }

            PrimaryTabRow(
                selectedTabIndex = activeTab,
                containerColor = Color.Transparent,
                contentColor = palette.accent,
                divider = { HorizontalDivider(color = softDivider) },
                indicator = {
                    TabRowDefaults.PrimaryIndicator(
                        modifier = Modifier.tabIndicatorOffset(activeTab, matchContentSize = true),
                        width = androidx.compose.ui.unit.Dp.Unspecified,
                        height = 2.5.dp,
                        color = palette.accent,
                    )
                },
            ) {
                tabs.forEachIndexed { idx, (label, icon) ->
                    val sel = activeTab == idx
                    Tab(
                        selected = sel,
                        onClick = { activeTab = idx },
                        modifier = Modifier.height(44.dp),
                        text = {
                            Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(1.dp)) {
                                Icon(
                                    imageVector = icon,
                                    contentDescription = null,
                                    tint = if (sel) palette.accent else palette.muted,
                                    modifier = Modifier.size(15.dp),
                                )
                                Text(
                                    text = label,
                                    fontSize = 9.5.sp,
                                    fontWeight = if (sel) FontWeight.Bold else FontWeight.Medium,
                                    color = if (sel) palette.accent else palette.muted,
                                    maxLines = 1,
                                    softWrap = false,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                        },
                    )
                }
            }

            Column(
                verticalArrangement = Arrangement.spacedBy(10.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f)
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 13.dp, vertical = 10.dp),
            ) {
                when (activeTab) {
                    // 1. Ảnh nền
                    0 -> {
                        Text("Mẫu nền có sẵn", fontWeight = FontWeight.Bold, fontSize = 12.5.sp, color = palette.heading)
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            BUILTIN_WALLPAPERS.chunked(2).forEach { rowItems ->
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                                    rowItems.forEach { opt ->
                                        val isSel = appearance.wallpaperUri == opt.uri
                                        Column(
                                            modifier = Modifier
                                                .weight(1f)
                                                .clip(RoundedCornerShape(12.dp))
                                                .background(Color.White)
                                                .border(
                                                    width = if (isSel) 2.dp else 1.dp,
                                                    color = if (isSel) palette.accent else softDivider,
                                                    shape = RoundedCornerShape(11.dp),
                                                )
                                                .clickable { onUpdateAppearance({ it.copy(wallpaperUri = opt.uri) }, false) },
                                        ) {
                                            Box(
                                                modifier = Modifier
                                                    .fillMaxWidth()
                                                    .height(52.dp)
                                                    .background(Color.White),
                                                contentAlignment = Alignment.Center,
                                            ) {
                                                if (opt.drawableRes != null) {
                                                    Image(
                                                        painter = painterResource(id = opt.drawableRes),
                                                        contentDescription = opt.label,
                                                        contentScale = ContentScale.Crop,
                                                        modifier = Modifier.fillMaxSize(),
                                                    )
                                                } else {
                                                    Text("Trắng tinh tế", fontSize = 11.sp, color = Color(0xFF94A3B8))
                                                }
                                                if (isSel) {
                                                    Box(
                                                        modifier = Modifier
                                                            .align(Alignment.TopEnd)
                                                            .padding(5.dp)
                                                            .size(18.dp)
                                                            .clip(CircleShape)
                                                            .background(palette.accent),
                                                        contentAlignment = Alignment.Center,
                                                    ) {
                                                        Icon(Icons.Rounded.Check, contentDescription = null, tint = Color.White, modifier = Modifier.size(12.dp))
                                                    }
                                                }
                                            }
                                            Text(
                                                text = opt.label,
                                                fontSize = 11.sp,
                                                fontWeight = if (isSel) FontWeight.Bold else FontWeight.Medium,
                                                color = if (isSel) palette.accent else Color(0xFF334155),
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 6.dp),
                                            )
                                        }
                                    }
                                }
                            }
                        }

                        Text("Ảnh cá nhân", fontWeight = FontWeight.Bold, fontSize = 12.5.sp, color = palette.heading)
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            OutlinedTextField(
                                value = wallpaperUrlDraft,
                                onValueChange = { wallpaperUrlDraft = it },
                                placeholder = { Text("Dán link ảnh nền https://...", fontSize = 11.sp, color = palette.muted) },
                                singleLine = true,
                                colors = themedFieldColors,
                                shape = RoundedCornerShape(10.dp),
                                modifier = Modifier.weight(1f),
                            )
                            Button(
                                enabled = wallpaperUrlDraft.isNotBlank(),
                                colors = themedButtonColors,
                                shape = RoundedCornerShape(10.dp),
                                onClick = {
                                    onUpdateAppearance({ it.copy(wallpaperUri = wallpaperUrlDraft.trim()) }, false)
                                },
                                contentPadding = PaddingValues(horizontal = 11.dp, vertical = 10.dp),
                            ) {
                                Text("Áp dụng", fontSize = 11.5.sp, maxLines = 1)
                            }
                        }

                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedButton(
                                border = themedOutlinedBorder,
                                colors = themedOutlinedColors,
                                shape = RoundedCornerShape(10.dp),
                                contentPadding = PaddingValues(horizontal = 11.dp, vertical = 6.dp),
                                onClick = onPickWallpaper,
                            ) {
                                Icon(Icons.Rounded.Image, contentDescription = null, modifier = Modifier.size(15.dp))
                                Spacer(Modifier.width(5.dp))
                                Text("Chọn từ máy", fontSize = 11.5.sp)
                            }
                            if (appearance.wallpaperUri.isNotBlank()) {
                                OutlinedButton(
                                    border = themedOutlinedBorder,
                                    colors = themedOutlinedColors,
                                    shape = RoundedCornerShape(10.dp),
                                    contentPadding = PaddingValues(horizontal = 11.dp, vertical = 6.dp),
                                    onClick = {
                                        wallpaperUrlDraft = ""
                                        onUpdateAppearance({ it.copy(wallpaperUri = "") }, false)
                                    },
                                ) {
                                    Text("Xóa nền", fontSize = 11.5.sp)
                                }
                            }
                        }

                        SettingSliderRow(
                            label = "Phủ trắng nền",
                            value = appearance.whiteVeilOpacity,
                            range = 0.0f..1.0f,
                            displayText = "${(appearance.whiteVeilOpacity * 100).toInt()}%",
                            onValueChange = { v -> onUpdateAppearance({ it.copy(whiteVeilOpacity = v) }, false) },
                        )
                        SettingSliderRow(
                            label = "Khung trình phát",
                            value = appearance.cardOpacity,
                            range = 0.35f..1.0f,
                            displayText = "${(appearance.cardOpacity * 100).toInt()}%",
                            onValueChange = { v -> onUpdateAppearance({ it.copy(cardOpacity = v) }, false) },
                        )
                        SettingSliderRow(
                            label = "Tab & Mini bar",
                            value = appearance.barOpacity,
                            range = 0.0f..1.0f,
                            displayText = "${(appearance.barOpacity * 100).toInt()}%",
                            onValueChange = { v -> onUpdateAppearance({ it.copy(barOpacity = v) }, false) },
                        )
                        SettingSliderRow(
                            label = "Độ mờ kính",
                            value = appearance.blurRadiusDp,
                            range = 0f..24f,
                            displayText = "${appearance.blurRadiusDp.toInt()}dp",
                            onValueChange = { v -> onUpdateAppearance({ it.copy(blurRadiusDp = v) }, false) },
                        )

                        HorizontalDivider(color = softDivider)

                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = "Ảnh cover mặc định",
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 12.5.sp,
                                    color = palette.heading,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                Text(
                                    text = "Kéo để di chuyển • Chụm 2 ngón thu phóng",
                                    fontSize = 10.5.sp,
                                    color = palette.muted,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                            OutlinedButton(
                                border = themedOutlinedBorder,
                                colors = themedOutlinedColors,
                                shape = RoundedCornerShape(9.dp),
                                contentPadding = PaddingValues(horizontal = 9.dp, vertical = 4.dp),
                                onClick = {
                                    onUpdateAppearance(
                                        {
                                            it.copy(
                                                defaultCoverUri = "",
                                                defaultCoverOpacity = 1f,
                                                defaultCoverScale = 100f,
                                                defaultCoverOffsetX = 0f,
                                                defaultCoverOffsetY = 0f,
                                            )
                                        },
                                        false,
                                    )
                                },
                            ) {
                                Icon(Icons.Rounded.RestartAlt, contentDescription = null, modifier = Modifier.size(13.dp))
                                Spacer(Modifier.width(3.dp))
                                Text("Mặc định", fontSize = 10.5.sp, maxLines = 1, softWrap = false)
                            }
                        }

                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(76.dp)
                                    .clip(RoundedCornerShape(12.dp))
                                    .border(1.5.dp, palette.accentBorder, RoundedCornerShape(12.dp))
                                    .pointerInput(Unit) {
                                        detectTransformGestures { _, pan, zoom, _ ->
                                            onUpdateAppearance(
                                                { ap ->
                                                    val nextScale = (ap.defaultCoverScale * zoom).coerceIn(50f, 400f)
                                                    val dxPct = (pan.x / size.width.toFloat().coerceAtLeast(1f)) * 100f
                                                    val dyPct = (pan.y / size.height.toFloat().coerceAtLeast(1f)) * 100f
                                                    ap.copy(
                                                        defaultCoverScale = nextScale,
                                                        defaultCoverOffsetX = (ap.defaultCoverOffsetX + dxPct).coerceIn(-60f, 60f),
                                                        defaultCoverOffsetY = (ap.defaultCoverOffsetY + dyPct).coerceIn(-60f, 60f),
                                                    )
                                                },
                                                false,
                                            )
                                        }
                                    },
                            ) {
                                TrackCoverImage(
                                    coverUri = appearance.defaultCoverUri.ifBlank { null },
                                    contentDescription = "Cover mặc định",
                                    defaultCoverOpacity = appearance.defaultCoverOpacity,
                                    defaultCoverScale = appearance.defaultCoverScale,
                                    defaultCoverOffsetX = appearance.defaultCoverOffsetX,
                                    defaultCoverOffsetY = appearance.defaultCoverOffsetY,
                                    modifier = Modifier.fillMaxSize(),
                                )
                            }
                            Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                                OutlinedButton(
                                    border = themedOutlinedBorder,
                                    colors = themedOutlinedColors,
                                    shape = RoundedCornerShape(9.dp),
                                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 5.dp),
                                    onClick = onPickDefaultCover,
                                ) {
                                    Icon(Icons.Rounded.Image, contentDescription = null, modifier = Modifier.size(14.dp))
                                    Spacer(Modifier.width(5.dp))
                                    Text("Chọn ảnh từ máy", fontSize = 11.5.sp)
                                }
                                OutlinedButton(
                                    border = themedOutlinedBorder,
                                    colors = themedOutlinedColors,
                                    shape = RoundedCornerShape(9.dp),
                                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 5.dp),
                                    onClick = {
                                        onUpdateAppearance(
                                            { it.copy(defaultCoverScale = 100f, defaultCoverOffsetX = 0f, defaultCoverOffsetY = 0f) },
                                            false,
                                        )
                                    },
                                ) {
                                    Icon(Icons.Rounded.CenterFocusStrong, contentDescription = null, modifier = Modifier.size(14.dp))
                                    Spacer(Modifier.width(4.dp))
                                    Text("Căn giữa", fontSize = 11.sp)
                                }
                            }
                        }

                        SettingSliderRow(
                            label = "Phóng to cover",
                            value = appearance.defaultCoverScale,
                            range = 50f..400f,
                            displayText = "${appearance.defaultCoverScale.toInt()}%",
                            onValueChange = { v -> onUpdateAppearance({ it.copy(defaultCoverScale = v) }, false) },
                        )

                        SettingSliderRow(
                            label = "Độ hiển thị cover",
                            value = appearance.defaultCoverOpacity,
                            range = 0.1f..1.0f,
                            displayText = "${(appearance.defaultCoverOpacity * 100).toInt()}%",
                            onValueChange = { v -> onUpdateAppearance({ it.copy(defaultCoverOpacity = v) }, false) },
                        )
                    }

                    // 2. Hiệu ứng (Âm thanh bấm nút + Lắc chuyển bài + 5 kiểu Rung + Equalizer)
                    1 -> {
                        Text("Cảm biến & Phản hồi", fontWeight = FontWeight.Bold, fontSize = 12.5.sp, color = palette.heading)

                        SettingToggleCard(
                            title = "Âm thanh bấm nút",
                            subtitle = "Âm thanh pha lê êm dịu khi bấm điều khiển & menu",
                            checked = appearance.buttonSoundsEnabled,
                            onCheckedChange = { c -> onUpdateAppearance({ it.copy(buttonSoundsEnabled = c) }, false) },
                        )

                        SettingToggleCard(
                            title = "Lắc chuyển bài",
                            subtitle = "Lắc thiết bị để chuyển bài ngẫu nhiên như TTPod",
                            checked = appearance.shakeToNextEnabled,
                            onCheckedChange = { c -> onUpdateAppearance({ it.copy(shakeToNextEnabled = c) }, false) },
                        )

                        SettingToggleCard(
                            title = "Chế độ rung",
                            subtitle = "Rung phản hồi khi lắc chuyển bài và bấm điều khiển",
                            checked = appearance.hapticsEnabled,
                            onCheckedChange = { c -> onUpdateAppearance({ it.copy(hapticsEnabled = c) }, c) },
                        )

                        SettingToggleCard(
                            title = "Rung khi bấm menu",
                            subtitle = "Tắt để chỉ rung khi điều khiển phát nhạc & lắc",
                            checked = appearance.menuHapticEnabled,
                            onCheckedChange = { c -> onUpdateAppearance({ it.copy(menuHapticEnabled = c) }, c) },
                        )

                        if (appearance.hapticsEnabled) {
                            Row(
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Text(
                                    text = "Kiểu rung (5 chế độ)",
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 12.5.sp,
                                    color = palette.heading,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = Modifier.weight(1f),
                                )
                                OutlinedButton(
                                    border = themedOutlinedBorder,
                                    colors = themedOutlinedColors,
                                    shape = RoundedCornerShape(9.dp),
                                    contentPadding = PaddingValues(horizontal = 9.dp, vertical = 4.dp),
                                    onClick = { onPreviewHaptic(appearance.hapticStrength) },
                                ) {
                                    Icon(Icons.Rounded.Vibration, contentDescription = null, modifier = Modifier.size(13.dp))
                                    Spacer(Modifier.width(4.dp))
                                    Text("Thử rung", fontSize = 11.sp, maxLines = 1, softWrap = false)
                                }
                            }
                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                                verticalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                HapticStrength.entries.forEach { strength ->
                                    val sel = appearance.hapticStrength == strength
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(10.dp))
                                            .background(if (sel) palette.chipActiveBg else Color.White.copy(alpha = 0.88f))
                                            .border(1.dp, if (sel) palette.accent else softDivider, RoundedCornerShape(10.dp))
                                            .clickable {
                                                onUpdateAppearance({ it.copy(hapticStrength = strength) }, false)
                                                onPreviewHaptic(strength)
                                            }
                                            .padding(horizontal = 9.dp, vertical = 6.dp),
                                    ) {
                                        HapticSignalBars(
                                            strength = strength,
                                            tint = if (sel) palette.accent else palette.muted,
                                        )
                                        Column {
                                            Text(
                                                text = strength.label,
                                                fontSize = 11.5.sp,
                                                fontWeight = if (sel) FontWeight.Bold else FontWeight.SemiBold,
                                                color = if (sel) palette.accent else palette.heading,
                                            )
                                            Text(
                                                text = strength.hint,
                                                fontSize = 9.5.sp,
                                                color = palette.muted,
                                            )
                                        }
                                    }
                                }
                            }
                        }

                        HorizontalDivider(color = softDivider)

                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            Icon(Icons.Rounded.Equalizer, contentDescription = null, tint = palette.accent, modifier = Modifier.size(16.dp))
                            Text("Equalizer 5 băng tần", fontWeight = FontWeight.Bold, fontSize = 12.5.sp, color = palette.heading)
                        }

                        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                            EqPreset.entries.forEach { preset ->
                                SelectPill(
                                    selected = appearance.eqPreset == preset,
                                    label = preset.label,
                                    onClick = { onUpdateAppearance({ it.copy(eqPreset = preset) }, false) },
                                )
                            }
                        }

                        Surface(
                            shape = RoundedCornerShape(12.dp),
                            color = Color.White.copy(alpha = 0.86f),
                            border = BorderStroke(1.dp, softDivider),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            val labels = listOf("60Hz", "230Hz", "910Hz", "3.6kHz", "14kHz")
                            Row(
                                horizontalArrangement = Arrangement.SpaceEvenly,
                                verticalAlignment = Alignment.Bottom,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 10.dp, vertical = 8.dp)
                                    .height(92.dp),
                            ) {
                                appearance.eqPreset.gainsDb.forEachIndexed { idx, db ->
                                    val norm = ((db + 6f) / 12f).coerceIn(0.14f, 1f)
                                    Column(
                                        horizontalAlignment = Alignment.CenterHorizontally,
                                        verticalArrangement = Arrangement.Bottom,
                                        modifier = Modifier.fillMaxHeight(),
                                    ) {
                                        Text("${if (db >= 0) "+" else ""}${db.toInt()}dB", fontSize = 9.5.sp, fontFamily = FontFamily.Monospace, color = palette.muted)
                                        Spacer(Modifier.height(3.dp))
                                        Box(
                                            modifier = Modifier
                                                .width(16.dp)
                                                .height((norm * 50f).dp)
                                                .clip(RoundedCornerShape(8.dp))
                                                .background(palette.accent)
                                        )
                                        Spacer(Modifier.height(3.dp))
                                        Text(labels[idx], fontSize = 9.5.sp, fontWeight = FontWeight.SemiBold, color = palette.heading)
                                    }
                                }
                            }
                        }
                    }

                    // 3. Hiển thị (3D Glass + Mini-Bar + Widget Preview + Sóng cột + 6 Seekbar + 5 Scrollbar + 2 Play + 6 Theme + Chữ chạy .txt)
                    2 -> {
                        SettingToggleCard(
                            title = "Kính trong 3D",
                            subtitle = "Viền kính nổi trong suốt cho giao diện",
                            checked = appearance.glass3dEnabled,
                            onCheckedChange = { c -> onUpdateAppearance({ it.copy(glass3dEnabled = c) }, false) },
                        )

                        SettingSliderRow(
                            label = "Đục kính mini bar",
                            value = appearance.miniBarGlassOpacity,
                            range = 0f..0.95f,
                            displayText = "${(appearance.miniBarGlassOpacity * 100).toInt()}%",
                            onValueChange = { v -> onUpdateAppearance({ it.copy(miniBarGlassOpacity = v) }, false) },
                        )

                        HorizontalDivider(color = softDivider)

                        Row(
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(
                                text = "Widget",
                                fontWeight = FontWeight.Bold,
                                fontSize = 12.5.sp,
                                color = palette.heading,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f),
                            )
                            Button(
                                colors = themedButtonColors,
                                shape = RoundedCornerShape(9.dp),
                                contentPadding = PaddingValues(horizontal = 9.dp, vertical = 4.dp),
                                onClick = { TnhacAppWidgetProvider.requestPinWidget(context) },
                                modifier = Modifier.height(29.dp),
                            ) {
                                Icon(Icons.Rounded.Widgets, contentDescription = null, modifier = Modifier.size(12.dp))
                                Spacer(Modifier.width(3.dp))
                                Text("Nhạc", fontSize = 10.5.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, softWrap = false)
                            }
                            OutlinedButton(
                                border = themedOutlinedBorder,
                                colors = themedOutlinedColors,
                                shape = RoundedCornerShape(9.dp),
                                contentPadding = PaddingValues(horizontal = 9.dp, vertical = 4.dp),
                                onClick = { TnhacLyricsWidgetProvider.requestPinWidget(context) },
                                modifier = Modifier.height(29.dp),
                            ) {
                                Icon(Icons.Rounded.Lyrics, contentDescription = null, modifier = Modifier.size(12.dp))
                                Spacer(Modifier.width(3.dp))
                                Text("Lời", fontSize = 10.5.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, softWrap = false)
                            }
                        }

                        Row(
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            SelectPill(
                                selected = widgetPreviewTab == 0,
                                label = "Xem trước: Trình phát",
                                onClick = { widgetPreviewTab = 0 },
                            )
                            SelectPill(
                                selected = widgetPreviewTab == 1,
                                label = "Xem trước: Lời bài hát",
                                onClick = { widgetPreviewTab = 1 },
                            )
                        }

                        Box(
                            contentAlignment = Alignment.Center,
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(14.dp))
                                .border(1.dp, Color(0xFFE2E8F0), RoundedCornerShape(14.dp)),
                        ) {
                            val stageBuiltin = BUILTIN_WALLPAPERS.firstOrNull { it.uri == appearance.wallpaperUri }?.drawableRes
                            if (stageBuiltin != null) {
                                Image(
                                    painter = painterResource(id = stageBuiltin),
                                    contentDescription = null,
                                    contentScale = ContentScale.Crop,
                                    modifier = Modifier.matchParentSize(),
                                )
                            } else if (appearance.wallpaperUri.isNotBlank()) {
                                AsyncImage(
                                    model = appearance.wallpaperUri,
                                    contentDescription = null,
                                    contentScale = ContentScale.Crop,
                                    modifier = Modifier.matchParentSize(),
                                )
                            } else {
                                // Exact .tnhac-glass-preview-stage backdrop from src/index.css
                                Box(
                                    modifier = Modifier
                                        .matchParentSize()
                                        .background(
                                            Brush.linearGradient(
                                                colors = listOf(
                                                    Color(0xFFE0F2FE),
                                                    Color(0xFFEDE9FE),
                                                    Color(0xFFFEF3C7),
                                                )
                                            )
                                        )
                                )
                                Box(
                                    modifier = Modifier
                                        .matchParentSize()
                                        .background(
                                            Brush.radialGradient(
                                                colors = listOf(
                                                    Color(0x8C38BDF8),
                                                    Color.Transparent,
                                                ),
                                                center = androidx.compose.ui.geometry.Offset(90f, 40f),
                                                radius = 280f,
                                            )
                                        )
                                )
                                Box(
                                    modifier = Modifier
                                        .matchParentSize()
                                        .background(
                                            Brush.radialGradient(
                                                colors = listOf(
                                                    Color(0x73A78BFA),
                                                    Color.Transparent,
                                                ),
                                                center = androidx.compose.ui.geometry.Offset(680f, 220f),
                                                radius = 320f,
                                            )
                                        )
                                )
                            }
                            Box(
                                contentAlignment = Alignment.Center,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 10.dp, vertical = 12.dp),
                            ) {
                                if (widgetPreviewTab == 0) {
                                    KnittedPlayerWidgetPreview(
                                        track = state.currentTrack,
                                        isPlaying = state.isPlaying,
                                        positionMs = state.positionMs,
                                        durationMs = state.durationMs,
                                        widgetSize = appearance.widgetSize,
                                        widgetGlassOpacity = appearance.widgetGlassOpacity,
                                        glass3dEnabled = appearance.glass3dEnabled,
                                        playButtonStyle = appearance.playButtonStyle,
                                        defaultCoverUri = appearance.defaultCoverUri,
                                        defaultCoverOpacity = appearance.defaultCoverOpacity,
                                        onCycleWidgetSize = {
                                            val nextSize = when (appearance.widgetSize) {
                                                "compact" -> "medium"
                                                "medium" -> "large"
                                                else -> "compact"
                                            }
                                            onUpdateAppearance({ it.copy(widgetSize = nextSize) }, false)
                                        },
                                        onTogglePlayPause = onTogglePlayPause,
                                        onPrev = onPrev,
                                        onNext = onNext,
                                    )
                                } else {
                                    val idx = state.activeLyricIndex
                                    val lyrics = state.currentLyrics
                                    val prevLine = if (idx > 0 && idx - 1 < lyrics.size) lyrics[idx - 1].text else ""
                                    val activeLine = if (idx in lyrics.indices) lyrics[idx].text else lyrics.firstOrNull()?.text.orEmpty()
                                    val nextLine = lyrics.getOrNull(if (idx in lyrics.indices) idx + 1 else 1)?.text.orEmpty()
                                    LyricsWidgetPreview(
                                        track = state.currentTrack,
                                        isPlaying = state.isPlaying,
                                        prevLine = prevLine,
                                        activeLine = activeLine,
                                        nextLine = nextLine,
                                        widgetGlassOpacity = appearance.widgetGlassOpacity,
                                        glass3dEnabled = appearance.glass3dEnabled,
                                        playButtonStyle = appearance.playButtonStyle,
                                        defaultCoverUri = appearance.defaultCoverUri,
                                        defaultCoverOpacity = appearance.defaultCoverOpacity,
                                        onTogglePlayPause = onTogglePlayPause,
                                        onPrev = onPrev,
                                        onNext = onNext,
                                    )
                                }
                            }
                        }

                        SettingSliderRow(
                            label = "Mờ nền widget",
                            value = appearance.widgetGlassOpacity,
                            range = 0.06f..0.75f,
                            displayText = "${(appearance.widgetGlassOpacity * 100).toInt()}%",
                            onValueChange = { v -> onUpdateAppearance({ it.copy(widgetGlassOpacity = v) }, false) },
                        )

                        HorizontalDivider(color = softDivider)

                        Row(
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(
                                text = "Sóng cột trên ảnh bìa",
                                fontWeight = FontWeight.Bold,
                                fontSize = 12.5.sp,
                                color = palette.heading,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f),
                            )
                            OutlinedButton(
                                border = themedOutlinedBorder,
                                colors = themedOutlinedColors,
                                shape = RoundedCornerShape(9.dp),
                                contentPadding = PaddingValues(horizontal = 9.dp, vertical = 4.dp),
                                onClick = {
                                    onUpdateAppearance({ it.copy(barColorHex = 0xFF0EA5E9L, visualizerBarOpacity = 0.72f) }, false)
                                },
                            ) {
                                Text("Mặc định", fontSize = 10.5.sp, maxLines = 1, softWrap = false)
                            }
                        }

                        FlowRow(
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            VISUALIZER_COLOR_PRESETS.forEach { preset ->
                                val selected = appearance.barColorHex == preset.hex
                                Box(
                                    contentAlignment = Alignment.Center,
                                    modifier = Modifier
                                        .size(30.dp)
                                        .clip(CircleShape)
                                        .background(Color(preset.hex))
                                        .border(
                                            width = if (selected) 2.5.dp else 1.dp,
                                            color = if (selected) Color(0xFF0F172A) else Color(0xFFCBD5E1),
                                            shape = CircleShape,
                                        )
                                        .clickable { onUpdateAppearance({ it.copy(barColorHex = preset.hex) }, false) },
                                ) {
                                    if (selected) {
                                        Icon(
                                            Icons.Rounded.Check,
                                            contentDescription = preset.label,
                                            tint = if (preset.hex == 0xFFFFFFFFL) Color(0xFF0F172A) else Color.White,
                                            modifier = Modifier.size(14.dp),
                                        )
                                    }
                                }
                            }
                            OutlinedButton(
                                border = themedOutlinedBorder,
                                colors = themedOutlinedColors,
                                shape = RoundedCornerShape(9.dp),
                                onClick = { showHexDialog = true },
                                contentPadding = PaddingValues(horizontal = 9.dp, vertical = 4.dp),
                            ) {
                                Text("Khác", fontSize = 11.sp)
                            }
                        }

                        SettingSliderRow(
                            label = "Đục sóng cột",
                            value = appearance.visualizerBarOpacity,
                            range = 0.1f..1.0f,
                            displayText = "${(appearance.visualizerBarOpacity * 100).toInt()}%",
                            onValueChange = { v -> onUpdateAppearance({ it.copy(visualizerBarOpacity = v) }, false) },
                        )

                        HorizontalDivider(color = softDivider)

                        Text("Nhân vật thanh trượt & cuộn", fontWeight = FontWeight.Bold, fontSize = 12.5.sp, color = palette.heading)
                        LazyRow(horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                            items(SeekbarStyle.entries) { styleOpt ->
                                val sel = appearance.seekbarStyle == styleOpt
                                Column(
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.spacedBy(3.dp),
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(10.dp))
                                        .background(if (sel) palette.chipActiveBg else Color.White.copy(alpha = 0.88f))
                                        .border(1.2.dp, if (sel) palette.accent else softDivider, RoundedCornerShape(10.dp))
                                        .clickable { onUpdateAppearance({ it.copy(seekbarStyle = styleOpt) }, false) }
                                        .padding(horizontal = 9.dp, vertical = 6.dp),
                                ) {
                                    SeekbarRunnerIcon(style = styleOpt, sizeDp = 22.dp)
                                    Text(
                                        text = styleOpt.label,
                                        fontSize = 10.5.sp,
                                        fontWeight = if (sel) FontWeight.Bold else FontWeight.Medium,
                                        color = if (sel) palette.accent else palette.subtitle,
                                    )
                                }
                            }
                        }

                        Text("Thanh cuộn danh sách bài hát", fontWeight = FontWeight.Bold, fontSize = 12.5.sp, color = palette.heading)
                        LazyRow(horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                            items(PlaylistScrollbarStyle.entries) { sbOpt ->
                                val sel = appearance.playlistScrollbarStyle == sbOpt
                                Column(
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.spacedBy(3.dp),
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(10.dp))
                                        .background(if (sel) palette.chipActiveBg else Color.White.copy(alpha = 0.88f))
                                        .border(1.2.dp, if (sel) palette.accent else softDivider, RoundedCornerShape(10.dp))
                                        .clickable { onUpdateAppearance({ it.copy(playlistScrollbarStyle = sbOpt) }, false) }
                                        .padding(horizontal = 9.dp, vertical = 6.dp),
                                ) {
                                    PlaylistScrollbarMascot(
                                        style = sbOpt,
                                        seekbarStyle = appearance.seekbarStyle,
                                        accent = palette.accent,
                                        sizeDp = 22.dp,
                                    )
                                    Text(
                                        text = sbOpt.label,
                                        fontSize = 10.5.sp,
                                        fontWeight = if (sel) FontWeight.Bold else FontWeight.Medium,
                                        color = if (sel) palette.accent else palette.subtitle,
                                    )
                                }
                            }
                        }

                        HorizontalDivider(color = softDivider)

                        Text("Kiểu nút phát", fontWeight = FontWeight.Bold, fontSize = 12.5.sp, color = palette.heading)
                        Row(horizontalArrangement = Arrangement.spacedBy(7.dp), modifier = Modifier.fillMaxWidth()) {
                            PlayButtonStyle.entries.forEach { btnStyle ->
                                val sel = appearance.playButtonStyle == btnStyle
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(7.dp),
                                    modifier = Modifier
                                        .weight(1f)
                                        .clip(RoundedCornerShape(10.dp))
                                        .background(if (sel) palette.chipActiveBg else Color.White.copy(alpha = 0.88f))
                                        .border(1.2.dp, if (sel) palette.accent else softDivider, RoundedCornerShape(10.dp))
                                        .clickable { onUpdateAppearance({ it.copy(playButtonStyle = btnStyle) }, false) }
                                        .padding(horizontal = 9.dp, vertical = 7.dp),
                                ) {
                                    PlayButtonStylePreview(style = btnStyle, accent = palette.accent)
                                    Text(
                                        text = btnStyle.label,
                                        fontSize = 11.5.sp,
                                        fontWeight = if (sel) FontWeight.Bold else FontWeight.Medium,
                                        color = if (sel) palette.accent else palette.subtitle,
                                    )
                                }
                            }
                        }

                        Row(
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(
                                text = "Màu giao diện",
                                fontWeight = FontWeight.Bold,
                                fontSize = 12.5.sp,
                                color = palette.heading,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f),
                            )
                            if (appearance.uiThemeColor == UiThemeColor.AUTO) {
                                Text(
                                    text = "Đang theo: ${palette.label}",
                                    fontSize = 10.5.sp,
                                    color = palette.accent,
                                    fontWeight = FontWeight.SemiBold,
                                    maxLines = 1,
                                    softWrap = false,
                                )
                            }
                        }
                        FlowRow(
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            UiThemeColor.entries.forEach { themeOpt ->
                                val sel = appearance.uiThemeColor == themeOpt
                                val optPalette = paletteForColor(themeOpt, appearance.playButtonStyle)
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(9.dp))
                                        .background(if (sel) optPalette.chipActiveBg else Color.White.copy(alpha = 0.88f))
                                        .border(1.2.dp, if (sel) optPalette.accent else softDivider, RoundedCornerShape(9.dp))
                                        .clickable { onUpdateAppearance({ it.copy(uiThemeColor = themeOpt) }, false) }
                                        .padding(horizontal = 9.dp, vertical = 6.dp),
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .size(11.dp)
                                            .clip(CircleShape)
                                            .background(Color(themeOpt.swatchHex))
                                    )
                                    Text(
                                        text = themeOpt.label,
                                        fontSize = 11.5.sp,
                                        fontWeight = if (sel) FontWeight.Bold else FontWeight.Medium,
                                        color = if (sel) optPalette.accent else palette.subtitle,
                                    )
                                }
                            }
                        }

                        HorizontalDivider(color = softDivider)

                        Row(
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(
                                text = "Chữ chạy tiêu đề (.txt / Tự nhập)",
                                fontWeight = FontWeight.Bold,
                                fontSize = 12.5.sp,
                                color = palette.heading,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f),
                            )
                            OutlinedButton(
                                border = themedOutlinedBorder,
                                colors = themedOutlinedColors,
                                shape = RoundedCornerShape(9.dp),
                                contentPadding = PaddingValues(horizontal = 9.dp, vertical = 4.dp),
                                onClick = {
                                    marqueeDraft = DEFAULT_MARQUEE_LINES.joinToString("\n")
                                    onUpdateAppearance({ it.copy(marqueeLines = DEFAULT_MARQUEE_LINES, marqueeFileName = "") }, false)
                                },
                            ) {
                                Text("Mặc định", fontSize = 10.5.sp, maxLines = 1, softWrap = false)
                            }
                        }
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            OutlinedButton(
                                border = themedOutlinedBorder,
                                colors = themedOutlinedColors,
                                shape = RoundedCornerShape(9.dp),
                                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 5.dp),
                                onClick = onImportMarqueeTxt,
                            ) {
                                Icon(Icons.Rounded.UploadFile, contentDescription = null, modifier = Modifier.size(15.dp))
                                Spacer(Modifier.width(5.dp))
                                Text("Chọn tệp .txt", fontSize = 11.5.sp)
                            }
                            if (appearance.marqueeFileName.isNotBlank()) {
                                Text(
                                    text = appearance.marqueeFileName,
                                    fontSize = 10.5.sp,
                                    color = palette.accent,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                        }
                        OutlinedTextField(
                            value = marqueeDraft,
                            onValueChange = { marqueeDraft = it },
                            placeholder = { Text("Mỗi dòng 1 câu chữ chạy trên tiêu đề...", fontSize = 11.5.sp, color = palette.muted) },
                            colors = themedFieldColors,
                            shape = RoundedCornerShape(10.dp),
                            minLines = 2,
                            maxLines = 3,
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Button(
                            colors = themedButtonColors,
                            shape = RoundedCornerShape(10.dp),
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 7.dp),
                            onClick = {
                                val parsed = marqueeDraft.split('\n').map { it.trim() }.filter { it.isNotEmpty() }
                                onUpdateAppearance({ it.copy(marqueeLines = parsed.ifEmpty { DEFAULT_MARQUEE_LINES }) }, false)
                            },
                            modifier = Modifier.align(Alignment.End),
                        ) {
                            Text("Áp dụng chữ nhập", fontSize = 11.5.sp)
                        }
                    }

                    // 4. Quản trị (Server URL & Local Music Folders)
                    3 -> {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            Icon(Icons.Rounded.AdminPanelSettings, contentDescription = null, tint = palette.accent, modifier = Modifier.size(16.dp))
                            Text("Quản trị kho nhạc & Máy chủ", fontWeight = FontWeight.Bold, fontSize = 13.sp, color = palette.heading)
                        }
                        Text(
                            text = "Kết nối máy chủ TNhạc Online hoặc quản lý thư mục nhạc Offline trên thiết bị.",
                            fontSize = 11.5.sp,
                            color = palette.muted,
                        )
                        OutlinedTextField(
                            value = serverDraft,
                            onValueChange = { serverDraft = it },
                            placeholder = { Text("https://your-tnhac-server.run.app", fontSize = 11.5.sp, color = palette.muted) },
                            colors = themedFieldColors,
                            shape = RoundedCornerShape(10.dp),
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Button(
                            colors = themedButtonColors,
                            shape = RoundedCornerShape(10.dp),
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 7.dp),
                            onClick = { onSaveServerUrl(serverDraft) },
                            modifier = Modifier.align(Alignment.End),
                        ) {
                            Text("Lưu & kết nối Online", fontSize = 11.5.sp)
                        }

                        HorizontalDivider(color = softDivider)

                        Text("Thư viện Offline (${state.offlineTracks.size} bài)", fontWeight = FontWeight.Bold, fontSize = 12.5.sp, color = palette.heading)
                        FlowRow(
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            OutlinedButton(
                                border = themedOutlinedBorder,
                                colors = themedOutlinedColors,
                                shape = RoundedCornerShape(10.dp),
                                contentPadding = PaddingValues(horizontal = 11.dp, vertical = 6.dp),
                                onClick = onPickOfflineFolder,
                            ) {
                                Icon(Icons.Rounded.FolderOpen, contentDescription = null, modifier = Modifier.size(15.dp))
                                Spacer(Modifier.width(5.dp))
                                Text("Chọn thư mục quét", fontSize = 11.5.sp, maxLines = 1, softWrap = false)
                            }
                            if (state.offlineTracks.isNotEmpty()) {
                                OutlinedButton(
                                    border = BorderStroke(1.dp, Color(0xFFFCA5A5)),
                                    shape = RoundedCornerShape(10.dp),
                                    contentPadding = PaddingValues(horizontal = 11.dp, vertical = 6.dp),
                                    onClick = onClearOffline,
                                ) {
                                    Icon(Icons.Rounded.DeleteOutline, contentDescription = null, tint = Color(0xFFDC2626), modifier = Modifier.size(15.dp))
                                    Spacer(Modifier.width(5.dp))
                                    Text("Xóa danh sách", fontSize = 11.5.sp, color = Color(0xFFDC2626), maxLines = 1, softWrap = false)
                                }
                            }
                        }
                    }

                    // 5. Info
                    4 -> {
                        Text("Thông tin", fontWeight = FontWeight.Bold, fontSize = 13.sp, color = palette.heading)
                        Text(
                            text = "• Trình Phát nhạc offline hỗ trợ hiển thị lời bài hát.",
                            fontSize = 11.5.sp,
                            color = palette.subtitle,
                        )

                        Surface(
                            shape = RoundedCornerShape(12.dp),
                            color = Color.White.copy(alpha = 0.88f),
                            modifier = Modifier
                                .fillMaxWidth()
                                .border(1.dp, softDivider, RoundedCornerShape(12.dp)),
                        ) {
                            Column {
                                InfoLinkRow(
                                    icon = Icons.Rounded.Person,
                                    label = "Facebook · truongalone",
                                    copied = copiedKey == "fb",
                                    onOpen = {
                                        runCatching {
                                            context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(INFO_FACEBOOK_URL)))
                                        }
                                    },
                                    onCopy = {
                                        copyToClipboard(INFO_FACEBOOK_URL)
                                        copiedKey = "fb"
                                    },
                                )
                                HorizontalDivider(color = softDivider)
                                InfoLinkRow(
                                    icon = Icons.Rounded.Chat,
                                    label = "Messenger · truongalone",
                                    copied = copiedKey == "msg",
                                    onOpen = {
                                        runCatching {
                                            context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(INFO_MESSENGER_URL)))
                                        }
                                    },
                                    onCopy = {
                                        copyToClipboard(INFO_MESSENGER_URL)
                                        copiedKey = "msg"
                                    },
                                )
                            }
                        }

                        HorizontalDivider(color = softDivider)

                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            Icon(Icons.Rounded.Favorite, contentDescription = null, tint = Color(0xFFD97706), modifier = Modifier.size(15.dp))
                            Text("Cúng giường · Bim bim, kẹo, bánh", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = palette.subtitle)
                        }

                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(palette.accentSoftBg)
                                .border(1.dp, palette.accentBorder, RoundedCornerShape(12.dp))
                                .padding(horizontal = 12.dp, vertical = 10.dp),
                        ) {
                            Column {
                                Text(INFO_BANK_NAME, fontSize = 10.5.sp, fontWeight = FontWeight.Bold, color = palette.accentStrong)
                                Text(INFO_BANK_ACCOUNT, fontSize = 14.sp, fontWeight = FontWeight.ExtraBold, fontFamily = FontFamily.Monospace, color = palette.heading)
                            }
                            Button(
                                colors = themedButtonColors,
                                shape = RoundedCornerShape(9.dp),
                                contentPadding = PaddingValues(horizontal = 11.dp, vertical = 6.dp),
                                onClick = {
                                    copyToClipboard(INFO_BANK_ACCOUNT)
                                    copiedKey = "bank"
                                },
                            ) {
                                Text(if (copiedKey == "bank") "Đã sao chép" else "Sao chép STK", fontSize = 11.sp)
                            }
                        }

                        Text("Cảm ưn các khầy. Mình đớp😂", fontSize = 11.5.sp, fontWeight = FontWeight.Medium, color = palette.subtitle)
                    }
                }
            }

            HorizontalDivider(color = softDivider)
            Box(
                contentAlignment = Alignment.Center,
                modifier = Modifier
                    .fillMaxWidth()
                    .background(palette.accentSoftBg.copy(alpha = 0.55f))
                    .padding(vertical = 8.dp),
            ) {
                Text("Desided by Trường", fontSize = 11.sp, fontWeight = FontWeight.Medium, color = palette.muted)
            }
        }
    }

    if (showHexDialog) {
        AlertDialog(
            onDismissRequest = { showHexDialog = false },
            title = { Text("Màu sóng cột tùy chỉnh", fontWeight = FontWeight.Bold) },
            text = {
                OutlinedTextField(
                    value = hexDraft,
                    onValueChange = { hexDraft = it },
                    label = { Text("Mã màu Hex (VD: #EC4899)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
            },
            confirmButton = {
                Button(onClick = {
                    val clean = hexDraft.trim().removePrefix("#")
                    val parsed = clean.toLongOrNull(16)
                    if (parsed != null) {
                        val argb = 0xFF000000L or (parsed and 0xFFFFFFL)
                        onUpdateAppearance({ it.copy(barColorHex = argb) }, false)
                    }
                    showHexDialog = false
                }) { Text("Áp dụng") }
            },
            dismissButton = {
                TextButton(onClick = { showHexDialog = false }) { Text("Hủy") }
            },
        )
    }
}

@Composable
private fun SettingSliderRow(
    label: String,
    value: Float,
    range: ClosedFloatingPointRange<Float>,
    displayText: String,
    onValueChange: (Float) -> Unit,
) {
    val palette = LocalTnhacPalette.current
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 1.dp),
    ) {
        Text(
            text = label,
            fontSize = 11.5.sp,
            fontWeight = FontWeight.Medium,
            color = palette.heading,
            maxLines = 1,
            softWrap = false,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.width(106.dp),
        )
        TnhacSleekSlider(
            value = value,
            valueRange = range,
            onValueChange = onValueChange,
            accentColor = palette.accent,
            modifier = Modifier.weight(1f),
        )
        Box(
            contentAlignment = Alignment.CenterEnd,
            modifier = Modifier
                .width(42.dp)
                .clip(RoundedCornerShape(6.dp))
                .background(palette.accentSoftBg)
                .padding(horizontal = 5.dp, vertical = 2.dp),
        ) {
            Text(
                text = displayText,
                fontSize = 10.5.sp,
                fontWeight = FontWeight.SemiBold,
                fontFamily = FontFamily.Monospace,
                color = palette.accentStrong,
                maxLines = 1,
                softWrap = false,
            )
        }
    }
}

@Composable
private fun SettingToggleCard(
    title: String,
    subtitle: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
) {
    val palette = LocalTnhacPalette.current
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(Color.White.copy(alpha = 0.88f))
            .border(1.dp, palette.accentBorder.copy(alpha = 0.55f), RoundedCornerShape(12.dp))
            .padding(horizontal = 11.dp, vertical = 8.dp),
    ) {
        Column(modifier = Modifier.weight(1f).padding(end = 8.dp)) {
            Text(title, fontSize = 12.5.sp, fontWeight = FontWeight.Bold, color = palette.heading)
            Text(subtitle, fontSize = 10.5.sp, color = palette.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        Switch(
            checked = checked,
            onCheckedChange = onCheckedChange,
            colors = SwitchDefaults.colors(
                checkedTrackColor = palette.accent,
                checkedBorderColor = palette.accent,
                uncheckedBorderColor = palette.accentBorder,
            ),
        )
    }
}

@Composable
private fun SelectPill(
    selected: Boolean,
    label: String,
    onClick: () -> Unit,
) {
    val palette = LocalTnhacPalette.current
    Box(
        modifier = Modifier
            .clip(RoundedCornerShape(8.dp))
            .background(if (selected) palette.chipActiveBg else Color.White.copy(alpha = 0.88f))
            .border(1.dp, if (selected) palette.accent else palette.accentBorder.copy(alpha = 0.5f), RoundedCornerShape(8.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 10.dp, vertical = 5.dp),
    ) {
        Text(
            text = label,
            fontSize = 11.5.sp,
            fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
            color = if (selected) palette.accent else palette.subtitle,
        )
    }
}

@Composable
private fun InfoLinkRow(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    copied: Boolean,
    onOpen: () -> Unit,
    onCopy: () -> Unit,
) {
    val palette = LocalTnhacPalette.current
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onOpen)
            .padding(horizontal = 12.dp, vertical = 10.dp),
    ) {
        Icon(icon, contentDescription = null, tint = palette.accent, modifier = Modifier.size(16.dp))
        Spacer(Modifier.width(8.dp))
        Text(
            text = label,
            fontSize = 12.5.sp,
            fontWeight = FontWeight.SemiBold,
            color = palette.accent,
            modifier = Modifier.weight(1f),
        )
        IconButton(onClick = onOpen, modifier = Modifier.size(30.dp)) {
            Icon(Icons.Rounded.OpenInNew, contentDescription = "Mở liên kết", tint = palette.accent, modifier = Modifier.size(16.dp))
        }
        IconButton(onClick = onCopy, modifier = Modifier.size(30.dp)) {
            Icon(
                imageVector = if (copied) Icons.Rounded.Check else Icons.Rounded.ContentCopy,
                contentDescription = "Chép",
                tint = if (copied) Color(0xFF10B981) else Color(0xFF64748B),
                modifier = Modifier.size(16.dp),
            )
        }
    }
}
