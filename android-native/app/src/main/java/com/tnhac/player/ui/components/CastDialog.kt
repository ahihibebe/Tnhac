package com.tnhac.player.ui.components

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Bluetooth
import androidx.compose.material.icons.rounded.Cast
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.Group
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Radio
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.SkipNext
import androidx.compose.material.icons.rounded.SkipPrevious
import androidx.compose.material.icons.rounded.Speaker
import androidx.compose.material.icons.rounded.Stop
import androidx.compose.material.icons.rounded.VolumeUp
import androidx.compose.material.icons.rounded.Wifi
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.tnhac.player.model.Track
import com.tnhac.player.player.CastDeviceUi
import com.tnhac.player.player.CastUiState
import com.tnhac.player.player.SystemAudioRouteState
import com.tnhac.player.ui.theme.LocalTnhacPalette
import com.tnhac.player.ui.theme.tnhacGlassPanel
import com.tnhac.player.ui.theme.tnhacGlassSub

/**
 * Glass 3D Chromecast & Multi-Device Sync dialog matching `src/components/CastModal.tsx`.
 */
@Composable
fun CastModalDialog(
    currentTrack: Track?,
    castState: CastUiState,
    systemAudio: SystemAudioRouteState,
    glass3d: Boolean,
    cardOpacity: Float,
    onSetSystemVolume: (Float) -> Unit,
    onScanCast: () -> Unit,
    onCastDevice: (CastDeviceUi) -> Unit,
    onToggleCastAutoNext: (Boolean) -> Unit,
    onControlCast: (String, Float?) -> Unit,
    onPrevTrack: () -> Unit,
    onNextTrack: () -> Unit,
    onOpenSystemOutput: () -> Unit,
    onChangeDeviceName: (String) -> Unit,
    onScanWifiRooms: () -> Unit,
    onJoinOrCreateRoom: (String, String) -> Unit,
    onLeaveRoom: () -> Unit,
    onDismiss: () -> Unit,
) {
    val palette = LocalTnhacPalette.current
    val context = LocalContext.current
    var activeTab by remember { mutableIntStateOf(0) } // 0 = Chromecast, 1 = Phát cùng nhiều máy
    var roomInput by remember(castState.syncRoomCode) { mutableStateOf(castState.syncRoomCode.ifBlank { "TNHAC1" }) }
    var copiedCode by remember { mutableStateOf(false) }

    LaunchedEffect(activeTab) {
        if (activeTab == 0) {
            onScanCast()
        } else {
            onScanWifiRooms()
        }
    }

    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 14.dp, vertical = 18.dp),
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 620.dp)
                    .tnhacGlassPanel(
                        shape = RoundedCornerShape(20.dp),
                        alpha = 0.96f,
                        glass3d = glass3d,
                        cornerRadius = 20.dp,
                    )
                    .background(Color(0xFFF8FAFC).copy(alpha = 0.94f), RoundedCornerShape(20.dp)),
            ) {
                // Header
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 13.dp),
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "Phát Chromecast & Nhiều máy",
                            fontSize = 15.5.sp,
                            fontWeight = FontWeight.Bold,
                            color = palette.heading,
                        )
                        Text(
                            text = if (currentTrack != null) "Bài đang chọn: ${currentTrack.title}" else "Chọn bài hát để phát",
                            fontSize = 11.5.sp,
                            color = palette.muted,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    Box(
                        contentAlignment = Alignment.Center,
                        modifier = Modifier
                            .size(32.dp)
                            .clip(RoundedCornerShape(10.dp))
                            .clickable(onClick = onDismiss),
                    ) {
                        Icon(Icons.Rounded.Close, contentDescription = "Đóng", tint = palette.muted, modifier = Modifier.size(18.dp))
                    }
                }

                HorizontalDivider(color = Color.White.copy(alpha = 0.65f))

                // Mode switcher (matches CastModal.tsx 2-tab pill)
                Row(
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 10.dp)
                        .tnhacGlassSub(RoundedCornerShape(12.dp), glass3d)
                        .padding(4.dp),
                ) {
                    val syncTabLabel = if (castState.syncConnected) {
                        "Nhiều máy (${castState.syncPeers.size})"
                    } else {
                        "Nhiều máy"
                    }
                    CastModeTab(
                        selected = activeTab == 0,
                        icon = Icons.Rounded.Cast,
                        label = "Chromecast",
                        onClick = { activeTab = 0 },
                        modifier = Modifier.weight(1f),
                    )
                    CastModeTab(
                        selected = activeTab == 1,
                        icon = Icons.Rounded.Group,
                        label = syncTabLabel,
                        onClick = { activeTab = 1 },
                        modifier = Modifier.weight(1f),
                    )
                }

                // Body
                Column(
                    verticalArrangement = Arrangement.spacedBy(9.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .verticalScroll(rememberScrollState())
                        .padding(start = 14.dp, end = 14.dp, bottom = 14.dp),
                ) {
                    if (activeTab == 0) {
                        // Bluetooth volume control pinned at top ONLY when connected
                        if (systemAudio.isBluetooth) {
                            Column(
                                verticalArrangement = Arrangement.spacedBy(6.dp),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(palette.accentSoftBg.copy(alpha = 0.95f))
                                    .border(1.dp, palette.accentBorder, RoundedCornerShape(12.dp))
                                    .padding(horizontal = 12.dp, vertical = 8.dp),
                            ) {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                    Icon(Icons.Rounded.Bluetooth, contentDescription = null, tint = palette.accent, modifier = Modifier.size(16.dp))
                                    Text(
                                        text = "Bluetooth: ${systemAudio.deviceName.ifBlank { "Đã kết nối" }}",
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = palette.heading,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                        modifier = Modifier.weight(1f),
                                    )
                                    Text(
                                        text = "${(if (systemAudio.isMuted) 0 else (systemAudio.volumeFraction * 100).toInt())}%",
                                        fontSize = 11.sp,
                                        fontFamily = FontFamily.Monospace,
                                        fontWeight = FontWeight.Bold,
                                        color = palette.accentStrong,
                                        maxLines = 1,
                                        softWrap = false,
                                    )
                                }
                                TnhacSleekSlider(
                                    value = if (systemAudio.isMuted) 0f else systemAudio.volumeFraction,
                                    valueRange = 0f..1f,
                                    onValueChange = onSetSystemVolume,
                                    accentColor = palette.accent,
                                )
                            }
                        }

                        Text(
                            text = "Tìm Google TV, Android TV, loa Google Nest trong cùng mạng Wi-Fi.",
                            fontSize = 11.sp,
                            color = palette.muted,
                            lineHeight = 15.sp,
                        )

                        Row(
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.Center,
                                modifier = Modifier
                                    .weight(1f)
                                    .heightIn(min = 38.dp)
                                    .clip(RoundedCornerShape(11.dp))
                                    .background(Color.White.copy(alpha = 0.88f))
                                    .border(1.dp, palette.accentBorder.copy(alpha = 0.7f), RoundedCornerShape(11.dp))
                                    .clickable(onClick = onOpenSystemOutput)
                                    .padding(horizontal = 10.dp, vertical = 8.dp),
                            ) {
                                Icon(Icons.Rounded.Cast, contentDescription = null, tint = palette.accent, modifier = Modifier.size(15.dp))
                                Spacer(Modifier.width(5.dp))
                                Text(
                                    text = "Hộp thoại Cast",
                                    fontSize = 11.5.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = palette.heading,
                                    maxLines = 1,
                                    softWrap = false,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }

                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.Center,
                                modifier = Modifier
                                    .weight(1f)
                                    .heightIn(min = 38.dp)
                                    .clip(RoundedCornerShape(11.dp))
                                    .background(palette.accent)
                                    .clickable(enabled = !castState.isScanning, onClick = onScanCast)
                                    .padding(horizontal = 10.dp, vertical = 8.dp),
                            ) {
                                if (castState.isScanning) {
                                    CircularProgressIndicator(modifier = Modifier.size(13.dp), strokeWidth = 2.dp, color = Color.White)
                                } else {
                                    Icon(Icons.Rounded.Refresh, contentDescription = null, tint = Color.White, modifier = Modifier.size(15.dp))
                                }
                                Spacer(Modifier.width(5.dp))
                                Text(
                                    text = if (castState.isScanning) "Đang tìm..." else "Quét thiết bị",
                                    fontSize = 11.5.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = Color.White,
                                    maxLines = 1,
                                    softWrap = false,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                        }

                        // Auto-next card
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(Color.White.copy(alpha = 0.72f))
                                .border(1.dp, palette.accentBorder.copy(alpha = 0.5f), RoundedCornerShape(12.dp))
                                .clickable { onToggleCastAutoNext(!castState.castAutoNext) }
                                .padding(horizontal = 11.dp, vertical = 6.dp),
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text("Tự chuyển bài khi phát Chromecast", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = palette.heading)
                                Text(
                                    text = "Giữ máy chủ HTTP nội bộ chạy và tự phát bài kế tiếp khi hết bài.",
                                    fontSize = 10.5.sp,
                                    color = palette.muted,
                                )
                            }
                            Checkbox(
                                checked = castState.castAutoNext,
                                onCheckedChange = onToggleCastAutoNext,
                                colors = CheckboxDefaults.colors(checkedColor = palette.accent),
                            )
                        }

                        if (castState.error.isNotBlank()) {
                            Text(
                                text = castState.error,
                                fontSize = 11.5.sp,
                                color = Color(0xFFB91C1C),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(Color(0xFFFEF2F2))
                                    .border(1.dp, Color(0xFFFECACA), RoundedCornerShape(10.dp))
                                    .padding(horizontal = 10.dp, vertical = 7.dp),
                            )
                        }
                        if (castState.message.isNotBlank()) {
                            Text(
                                text = castState.message,
                                fontSize = 11.5.sp,
                                color = palette.accentStrong,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(palette.accentSoftBg)
                                    .border(1.dp, palette.accentBorder, RoundedCornerShape(10.dp))
                                    .padding(horizontal = 10.dp, vertical = 7.dp),
                            )
                        }

                        // Discovered Cast devices list
                        if (castState.devices.isEmpty()) {
                            Column(
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.spacedBy(6.dp),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(12.dp))
                                    .border(1.dp, Color(0xFFCBD5E1), RoundedCornerShape(12.dp))
                                    .padding(horizontal = 16.dp, vertical = 20.dp),
                            ) {
                                if (castState.isScanning) {
                                    CircularProgressIndicator(modifier = Modifier.size(22.dp), strokeWidth = 2.2.dp, color = palette.accent)
                                } else {
                                    Icon(Icons.Rounded.Cast, contentDescription = null, tint = Color(0xFF94A3B8), modifier = Modifier.size(24.dp))
                                }
                                Text(
                                    text = if (castState.isScanning) {
                                        "Đang tự động tìm thiết bị Chromecast trên cùng mạng Wi-Fi..."
                                    } else {
                                        "Chưa phát hiện thiết bị Chromecast nào trên Wi-Fi. Danh sách sẽ tự cập nhật khi tìm thấy hoặc bấm \"Quét thiết bị\"."
                                    },
                                    fontSize = 11.5.sp,
                                    color = palette.muted,
                                    textAlign = TextAlign.Center,
                                )
                            }
                        } else {
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(Color.White.copy(alpha = 0.85f))
                                    .border(1.dp, palette.accentBorder.copy(alpha = 0.5f), RoundedCornerShape(12.dp)),
                            ) {
                                castState.devices.forEachIndexed { idx, dev ->
                                    val isCastingHere = castState.activeDevice?.id == dev.id || dev.isConnected
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(horizontal = 12.dp, vertical = 10.dp),
                                    ) {
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text(dev.name, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = palette.heading, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                            Text(
                                                text = listOf(dev.modelName, dev.ip).filter { it.isNotBlank() }.joinToString(" · ").ifBlank { "Google Cast Receiver" },
                                                fontSize = 11.sp,
                                                color = palette.muted,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                        }
                                        Spacer(Modifier.width(8.dp))
                                        Box(
                                            modifier = Modifier
                                                .clip(RoundedCornerShape(9.dp))
                                                .background(if (isCastingHere) Color(0xFFECFDF5) else palette.accent)
                                                .then(
                                                    if (isCastingHere) Modifier.border(1.dp, Color(0xFFA7F3D0), RoundedCornerShape(9.dp)) else Modifier
                                                )
                                                .clickable(enabled = !castState.isSending) {
                                                    onCastDevice(dev)
                                                }
                                                .padding(horizontal = 10.dp, vertical = 6.dp),
                                        ) {
                                            Text(
                                                text = when {
                                                    castState.isSending -> "Đang nối..."
                                                    isCastingHere -> "Đang phát"
                                                    else -> "Phát lên máy"
                                                },
                                                fontSize = 11.sp,
                                                fontWeight = FontWeight.Bold,
                                                color = if (isCastingHere) Color(0xFF047857) else Color.White,
                                            )
                                        }
                                    }
                                    if (idx < castState.devices.lastIndex) {
                                        HorizontalDivider(color = Color(0xFFF1F5F9))
                                    }
                                }
                            }
                        }

                        // Active Chromecast mini-controller
                        val activeDev = castState.activeDevice
                        if (activeDev != null) {
                            Column(
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(palette.accentSoftBg.copy(alpha = 0.85f))
                                    .border(1.dp, palette.accentBorder, RoundedCornerShape(12.dp))
                                    .padding(12.dp),
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = "Chromecast: ${activeDev.name}",
                                            fontSize = 12.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = palette.heading,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                        Text(
                                            text = when (castState.playbackState) {
                                                "playing" -> "Đang phát"
                                                "paused" -> "Đã tạm dừng"
                                                "buffering" -> "Đang đệm..."
                                                else -> "Đã kết nối"
                                            },
                                            fontSize = 10.5.sp,
                                            color = palette.muted,
                                        )
                                    }
                                    Spacer(Modifier.width(6.dp))
                                    Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                        CastMiniIconButton(Icons.Rounded.SkipPrevious, "Bài trước", onClick = onPrevTrack)
                                        CastMiniIconButton(Icons.Rounded.PlayArrow, "Tiếp tục", onClick = { onControlCast("resume", null) })
                                        CastMiniIconButton(Icons.Rounded.Pause, "Tạm dừng", onClick = { onControlCast("pause", null) })
                                        CastMiniIconButton(Icons.Rounded.SkipNext, "Bài tiếp", onClick = onNextTrack)
                                        CastMiniIconButton(Icons.Rounded.Stop, "Ngắt Cast", tint = Color(0xFFDC2626), onClick = { onControlCast("stop", null) })
                                    }
                                }

                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Icon(Icons.Rounded.VolumeUp, contentDescription = null, tint = palette.accent, modifier = Modifier.size(16.dp))
                                    TnhacSleekSlider(
                                        value = castState.castVolume,
                                        valueRange = 0f..1f,
                                        onValueChange = { v -> onControlCast("volume", v) },
                                        accentColor = palette.accent,
                                        modifier = Modifier.weight(1f),
                                    )
                                    Text(
                                        text = "${(castState.castVolume * 100).toInt()}%",
                                        fontSize = 11.sp,
                                        fontFamily = FontFamily.Monospace,
                                        color = palette.heading,
                                    )
                                }
                            }
                        }

                        // Output devices summary row (Bluetooth / Speaker / Wired)
                        if (castState.outputDevices.isNotEmpty() && !systemAudio.isBluetooth) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(Color.White.copy(alpha = 0.65f))
                                    .border(1.dp, palette.accentBorder.copy(alpha = 0.5f), RoundedCornerShape(12.dp))
                                    .padding(horizontal = 11.dp, vertical = 8.dp),
                            ) {
                                Icon(Icons.Rounded.Speaker, contentDescription = null, tint = palette.muted, modifier = Modifier.size(16.dp))
                                Text(
                                    text = "Đầu ra hiện tại: ${castState.outputDevices.first().name}",
                                    fontSize = 11.sp,
                                    color = palette.muted,
                                    modifier = Modifier.weight(1f),
                                )
                                Text(
                                    text = "${(systemAudio.volumeFraction * 100).toInt()}%",
                                    fontSize = 11.sp,
                                    fontFamily = FontFamily.Monospace,
                                    color = palette.heading,
                                )
                            }
                        }
                    } else {
                        // Tab 2: Compact Multi-Device Wi-Fi Sync
                        Column(
                            verticalArrangement = Arrangement.spacedBy(3.dp),
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(Color.White.copy(alpha = 0.96f))
                                .border(1.dp, palette.accentBorder.copy(alpha = 0.5f), RoundedCornerShape(12.dp))
                                .padding(horizontal = 11.dp, vertical = 8.dp),
                        ) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                Icon(Icons.Rounded.Wifi, contentDescription = null, tint = palette.accent, modifier = Modifier.size(14.dp))
                                Text(
                                    text = "Nghe chung cùng Wi-Fi",
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = palette.heading,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                            Text(
                                text = "Tạo hoặc vào phòng đồng bộ trong mạng Wi-Fi nội bộ.",
                                fontSize = 10.5.sp,
                                color = palette.muted,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }

                        OutlinedTextField(
                            value = castState.deviceName,
                            onValueChange = onChangeDeviceName,
                            label = { Text("Tên thiết bị", fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                        )

                        if (!castState.syncConnected) {
                            Row(
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Text(
                                    text = "Phòng cùng Wi-Fi",
                                    fontSize = 11.5.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = palette.heading,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = Modifier.weight(1f),
                                )
                                Spacer(Modifier.width(6.dp))
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(8.dp))
                                        .clickable(enabled = !castState.isScanningRooms, onClick = onScanWifiRooms)
                                        .padding(horizontal = 6.dp, vertical = 3.dp),
                                ) {
                                    Icon(Icons.Rounded.Refresh, contentDescription = null, tint = palette.accent, modifier = Modifier.size(13.dp))
                                    Text(
                                        text = if (castState.isScanningRooms) "Đang quét..." else "Quét phòng",
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = palette.accent,
                                        maxLines = 1,
                                        softWrap = false,
                                    )
                                }
                            }

                            if (castState.discoveredRooms.isNotEmpty()) {
                                Column(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(12.dp))
                                        .background(Color.White.copy(alpha = 0.96f))
                                        .border(1.dp, palette.accentBorder.copy(alpha = 0.5f), RoundedCornerShape(12.dp)),
                                ) {
                                    castState.discoveredRooms.forEachIndexed { i, room ->
                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .padding(horizontal = 10.dp, vertical = 8.dp),
                                        ) {
                                            Text(
                                                text = "${room.roomCode} · ${room.hostName}",
                                                fontSize = 11.5.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                color = palette.heading,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                                modifier = Modifier.weight(1f),
                                            )
                                            Spacer(Modifier.width(8.dp))
                                            Box(
                                                modifier = Modifier
                                                    .clip(RoundedCornerShape(8.dp))
                                                    .background(palette.accent)
                                                    .clickable {
                                                        roomInput = room.roomCode
                                                        onJoinOrCreateRoom(room.roomCode, "guest")
                                                    }
                                                    .padding(horizontal = 10.dp, vertical = 5.dp),
                                            ) {
                                                Text(
                                                    text = "Vào",
                                                    fontSize = 11.sp,
                                                    fontWeight = FontWeight.Bold,
                                                    color = Color.White,
                                                    maxLines = 1,
                                                    softWrap = false,
                                                )
                                            }
                                        }
                                        if (i < castState.discoveredRooms.lastIndex) HorizontalDivider(color = Color(0xFFF1F5F9))
                                    }
                                }
                            } else {
                                Text(
                                    text = when {
                                        castState.isScanningRooms -> "Đang tìm phòng trên cùng Wi-Fi..."
                                        castState.hasScannedRooms -> "Chưa thấy phòng nào đang mở. Tạo mới hoặc nhập mã bên dưới."
                                        else -> "Bấm \"Quét phòng\" để tìm phòng đang mở."
                                    },
                                    fontSize = 10.5.sp,
                                    color = palette.muted,
                                    lineHeight = 14.5.sp,
                                )
                            }

                            HorizontalDivider(color = palette.accentBorder.copy(alpha = 0.25f))

                            OutlinedTextField(
                                value = roomInput,
                                onValueChange = { roomInput = it.uppercase().replace(Regex("[^A-Z0-9]"), "").take(12) },
                                label = { Text("Mã phòng (VD: TNHAC1)", fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                            )

                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                                Row(
                                    horizontalArrangement = Arrangement.Center,
                                    verticalAlignment = Alignment.CenterVertically,
                                    modifier = Modifier
                                        .weight(1f)
                                        .heightIn(min = 38.dp)
                                        .clip(RoundedCornerShape(11.dp))
                                        .background(palette.accentStrong)
                                        .clickable(enabled = !castState.syncConnecting) {
                                            onJoinOrCreateRoom(roomInput, "guest")
                                        }
                                        .padding(horizontal = 8.dp, vertical = 8.dp),
                                ) {
                                    Icon(Icons.Rounded.Group, contentDescription = null, tint = Color.White, modifier = Modifier.size(14.dp))
                                    Spacer(Modifier.width(4.dp))
                                    Text(
                                        text = if (castState.syncConnecting) "Đang nối..." else "Tham gia",
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = Color.White,
                                        maxLines = 1,
                                        softWrap = false,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                                Row(
                                    horizontalArrangement = Arrangement.Center,
                                    verticalAlignment = Alignment.CenterVertically,
                                    modifier = Modifier
                                        .weight(1f)
                                        .heightIn(min = 38.dp)
                                        .clip(RoundedCornerShape(11.dp))
                                        .background(palette.accent)
                                        .clickable(enabled = !castState.syncConnecting) {
                                            onJoinOrCreateRoom(roomInput, "host")
                                        }
                                        .padding(horizontal = 8.dp, vertical = 8.dp),
                                ) {
                                    Icon(Icons.Rounded.Radio, contentDescription = null, tint = Color.White, modifier = Modifier.size(14.dp))
                                    Spacer(Modifier.width(4.dp))
                                    Text(
                                        text = "Tạo phòng",
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = Color.White,
                                        maxLines = 1,
                                        softWrap = false,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                            }
                        } else {
                            Column(
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(Color(0xFFECFDF5))
                                    .border(1.dp, Color(0xFFA7F3D0), RoundedCornerShape(12.dp))
                                    .padding(12.dp),
                            ) {
                                Row(
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                                            Text("Phòng:", fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold, color = Color(0xFF065F46))
                                            Text(castState.syncRoomCode, fontSize = 13.5.sp, fontFamily = FontFamily.Monospace, fontWeight = FontWeight.Bold, color = Color(0xFF0F172A))
                                            Icon(
                                                imageVector = if (copiedCode) Icons.Rounded.Check else Icons.Rounded.ContentCopy,
                                                contentDescription = "Sao chép",
                                                tint = if (copiedCode) Color(0xFF059669) else Color(0xFF64748B),
                                                modifier = Modifier
                                                    .size(15.dp)
                                                    .clickable {
                                                        val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                                                        cm?.setPrimaryClip(ClipData.newPlainText("RoomCode", castState.syncRoomCode))
                                                        copiedCode = true
                                                    },
                                            )
                                        }
                                        Text(
                                            text = if (castState.syncRole == "host") "Vai trò: Máy phát chính (Host)" else "Vai trò: Máy nghe đồng bộ (Guest)",
                                            fontSize = 10.5.sp,
                                            color = Color(0xFF047857),
                                        )
                                    }
                                    Box(
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(8.dp))
                                            .background(Color.White)
                                            .border(1.dp, Color(0xFFFECACA), RoundedCornerShape(8.dp))
                                            .clickable(onClick = onLeaveRoom)
                                            .padding(horizontal = 10.dp, vertical = 6.dp),
                                    ) {
                                        Text("Rời phòng", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = Color(0xFFDC2626))
                                    }
                                }

                                HorizontalDivider(color = Color(0xFFA7F3D0).copy(alpha = 0.7f))

                                castState.syncPeers.forEach { peer ->
                                    Row(
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically,
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .clip(RoundedCornerShape(8.dp))
                                            .background(Color.White)
                                            .padding(horizontal = 9.dp, vertical = 6.dp),
                                    ) {
                                        Text(peer.deviceName, fontSize = 11.5.sp, fontWeight = FontWeight.Medium, color = Color(0xFF1E293B))
                                        Text(
                                            text = if (peer.role == "host") "Máy phát" else "Máy nghe",
                                            fontSize = 10.5.sp,
                                            fontFamily = FontFamily.Monospace,
                                            color = Color(0xFF64748B),
                                        )
                                    }
                                }
                            }
                        }

                        if (castState.syncError.isNotBlank()) {
                            Text(
                                text = castState.syncError,
                                fontSize = 11.5.sp,
                                color = Color(0xFFB91C1C),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(Color(0xFFFEF2F2))
                                    .border(1.dp, Color(0xFFFECACA), RoundedCornerShape(10.dp))
                                    .padding(horizontal = 10.dp, vertical = 7.dp),
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun CastModeTab(
    selected: Boolean,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val palette = LocalTnhacPalette.current
    Row(
        horizontalArrangement = Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically,
        modifier = modifier
            .clip(RoundedCornerShape(9.dp))
            .background(if (selected) Color.White else Color.Transparent)
            .clickable(onClick = onClick)
            .padding(vertical = 7.dp, horizontal = 6.dp),
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = if (selected) palette.accent else palette.muted,
            modifier = Modifier.size(14.dp),
        )
        Spacer(Modifier.width(4.dp))
        Text(
            text = label,
            fontSize = 11.sp,
            fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
            color = if (selected) palette.accent else palette.muted,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
private fun CastMiniIconButton(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    contentDescription: String,
    tint: Color? = null,
    onClick: () -> Unit,
) {
    val palette = LocalTnhacPalette.current
    Box(
        contentAlignment = Alignment.Center,
        modifier = Modifier
            .size(28.dp)
            .clip(RoundedCornerShape(8.dp))
            .background(Color.White.copy(alpha = 0.92f))
            .border(1.dp, palette.accentBorder.copy(alpha = 0.7f), RoundedCornerShape(8.dp))
            .clickable(onClick = onClick),
    ) {
        Icon(icon, contentDescription = contentDescription, tint = tint ?: palette.heading, modifier = Modifier.size(15.dp))
    }
}
