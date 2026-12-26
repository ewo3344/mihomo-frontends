@file:OptIn(kotlin.js.ExperimentalWasmJsInterop::class)

package mihomo

import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject

@JsFun("() => document.documentElement.dataset.platform === 'linux'")
private external fun linuxPlatform(): Boolean

/** 是否为 Linux 无界面版（linux/build.sh 打包时在 index.html 里写入）：隐藏热点、应用绕过、短信等手机功能。 */
internal val isLinux: Boolean by lazy { linuxPlatform() }

/** 本机的称呼：界面文字里用。 */
internal val hostWord: String get() = if (isLinux) "本机" else "手机"

/** 透明代理方式：自动、eBPF、TUN、仅端口。改动立即生效，不经过设置页底部的保存条。 */
internal object LinuxHost {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    var info by mutableStateOf<JsonObject?>(null)
        private set
    var busy by mutableStateOf("")
        private set
    var error by mutableStateOf("")
        private set

    val modes = listOf("auto", "ebpf", "tun", "off")
    fun modeName(mode: String): String = when (mode) { "auto" -> "自动"; "ebpf" -> "eBPF"; "tun" -> "TUN"; "off" -> "仅代理端口"; else -> "—" }

    fun load() = run("") { info = request("machineGet") }

    fun set(mode: String) = run("正在切换代理方式…") {
        try {
            request("machineSet", json("mode" to mode))
        } finally {
            info = request("machineGet")
        }
        LiveOverview.invalidate()
    }

    private fun run(label: String, block: suspend () -> Unit) {
        if (!isLinux || busy.isNotEmpty()) return
        busy = label
        error = ""
        scope.launch {
            try {
                block()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (failure: Exception) {
                error = failure.message ?: "操作失败"
            } finally {
                busy = ""
            }
        }
    }
}

/** 设置页里只有 Linux 版才有的「代理方式」。 */
internal fun LazyListScope.linuxModeGroup() {
    val state = LinuxHost
    val info = state.info
    banner(state.busy, BannerKind.Progress, "machine-busy")
    banner(state.error, BannerKind.Error, "machine-error")
    if (info == null) return
    group("代理方式", "machine") {
        val active = info.string("active")
        DropdownRow("接管本机流量", listOf("自动（推荐）", "eBPF", "TUN", "不接管，仅提供代理端口"),
            state.modes.indexOf(info.string("mode")).coerceAtLeast(0),
            summary = if (active.isEmpty()) "启动后生效" else "正在使用 ${state.modeName(active)}", enabled = state.busy.isEmpty()) { index ->
            if (state.modes[index] != info.string("mode")) state.set(state.modes[index])
        }
        Caption("自动：支持 eBPF 时用 eBPF（开销更小），否则用 TUN。切换时代理会重启，已有连接会断开。")
        if (!info.boolean("ebpf")) Caption("这台机器用不了 eBPF：${info.string("ebpf_reason")}", Tone.warning)
        if (!info.boolean("nft")) Caption("没有安装 nftables：TUN 和网关的部分功能受限，建议安装。", Tone.warning)
    }
}
