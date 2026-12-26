package mihomo

// 配置同步：订阅、策略组、规则等从一个私有仓库统一下发，端口、入站、面板密钥等保留本机自己的。只拉取，不上传。

import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.intOrNull
import top.yukonga.miuix.kmp.icon.MiuixIcons
import top.yukonga.miuix.kmp.icon.extended.Refresh

@JsFun("() => Date.now() / 1000")
private external fun nowSeconds(): Double

internal object SyncState {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    var status by mutableStateOf<JsonObject?>(null)
    var busy by mutableStateOf("")
    var error by mutableStateOf("")
    var notice by mutableStateOf("")
    var exported by mutableStateOf<String?>(null)

    val enabled: Boolean get() = status?.boolean("enabled") == true
    val url: String get() = status?.string("url").orEmpty()
    val hasToken: Boolean get() = status?.boolean("has_token") == true
    val hasConfig: Boolean get() = status?.boolean("has_config") == true
    val hours: Int get() = (status?.get("hours") as? JsonPrimitive)?.intOrNull ?: 6

    private fun run(label: String, block: suspend () -> Unit) {
        if (busy.isNotEmpty()) return
        busy = label
        error = ""
        notice = ""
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

    fun load() = run("读取…") { status = request("syncStatus") }

    fun set(enabled: Boolean = this.enabled, url: String = this.url, token: String = "", clearToken: Boolean = false, hours: Int = this.hours,
            message: String = "已保存") = run("保存…") {
        status = request("syncSet", json("enabled" to enabled, "url" to url, "token" to token, "clearToken" to clearToken, "hours" to hours))
        notice = message
    }

    fun sync() = run("下载并应用共用配置…") {
        try {
            val result = request("syncRun")
            notice = when {
                result.boolean("unchanged") == true -> "已经是最新的配置"
                result.string("result") == "restarted" -> "已同步，服务已按新配置重启"
                result.string("result") == "reloaded" -> "已同步，新配置已生效"
                else -> "已同步，下次启动服务时生效"
            }
            if (result.boolean("unchanged") != true) {
                markToolsConfigChanged()
                LiveOverview.invalidate()
                ProfileState.invalidate()
            }
        } finally {
            status = request("syncStatus")
        }
    }

    fun export() = run("生成共用配置…") { exported = request("syncExport").string("content") }

    /** 上次同步的结果：右侧短状态、下方说明。 */
    fun last(): Triple<String, String?, Boolean?> {
        val last = status?.get("last") as? JsonObject ?: return Triple("还没有同步过", null, null)
        val seconds = (nowSeconds() - ((last["time"] as? JsonPrimitive)?.doubleOrNull ?: 0.0)).coerceAtLeast(0.0)
        val time = when {
            seconds < 60 -> "刚刚"
            seconds < 3600 -> "${(seconds / 60).toInt()} 分钟前"
            seconds < 86400 -> "${(seconds / 3600).toInt()} 小时前"
            else -> "${(seconds / 86400).toInt()} 天前"
        }
        if (last.boolean("ok") != true) return Triple("${time}失败", "仍在使用原来的配置：" + last.string("error"), false)
        return Triple(if (last.boolean("unchanged") == true) "${time}检查过" else "${time}已更新", null, true)
    }
}

@Composable
fun SyncPage(onBack: () -> Unit) {
    val state = SyncState
    var editUrl by remember { mutableStateOf(false) }
    var editToken by remember { mutableStateOf(false) }
    var confirmClear by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { state.exported = null; state.load() }
    val idle = state.busy.isEmpty()
    Page(title = "配置同步", navigationIcon = { BackIcon(onBack) }, actions = {
        BarAction(MiuixIcons.Regular.Refresh, "刷新", enabled = idle) { state.load() }
    }) {
        banner(state.busy, BannerKind.Progress, "busy")
        banner(state.error, BannerKind.Error, "error")
        banner(state.notice, BannerKind.Success, "notice")
        if (state.status == null) return@Page
        group("共用配置") {
            Caption("把订阅、策略组、规则和 DNS 上游放在一个私有仓库里，手机、电脑和路由器用同一份。端口、入站、面板密钥、IPv6 和 Tailscale 登录保留本机自己的。")
            ArrowRow("地址", "GitHub 仓库地址，或任意 https 文件地址", value = state.url.ifEmpty { "未填写" }, enabled = idle) { editUrl = true }
            ArrowRow("访问令牌", "私有仓库需要；只保存在本机", value = if (state.hasToken) "已保存" else "未填写",
                enabled = idle && state.url.isNotEmpty()) { editToken = true }
            val (text, detail, ok) = state.last()
            InfoRow("上次同步", text, summary = detail, valueColor = when (ok) { true -> Tone.success; false -> Tone.danger; else -> Tone.muted })
            ButtonRow(Modifier.padding(top = 4.dp)) {
                ActionButton("立即同步", primary = true, enabled = idle && state.url.isNotEmpty() && state.hasConfig) { state.sync() }
            }
            if (!state.hasConfig) Caption("${hostWord}上还没有配置，请先运行一次向导。")
        }
        group("定时同步") {
            SwitchRow("定时同步", state.enabled, "仓库里的文件有变化时才更新；校验不通过或启动失败会自动恢复原来的配置", enabled = idle) { value ->
                if (value && state.url.isEmpty()) editUrl = true
                else state.set(enabled = value, message = if (value) "已开启定时同步" else "已关闭定时同步")
            }
            val hours = listOf(1, 3, 6, 12, 24)
            DropdownRow("检查间隔", listOf("每小时", "每 3 小时", "每 6 小时", "每 12 小时", "每天"), hours.indexOf(state.hours).coerceAtLeast(0),
                enabled = idle && state.enabled) { index -> state.set(hours = hours[index]) }
        }
        item(key = "note") {
            Caption("在${hostWord}上改的订阅、策略组和规则，会在仓库下次更新时被覆盖，请改仓库里的文件。每次更新前都有备份，可以在「配置文件与备份」里恢复。")
        }
        group("导出共用配置") {
            Caption("从当前配置里取出可以共用的部分，去掉本机自己的设置。第一次使用时，把它作为 config.yaml 放进你的私有仓库。里面有订阅地址，不要放进公开仓库。")
            val content = state.exported
            ButtonRow(Modifier.padding(top = 4.dp)) {
                ActionButton("生成", enabled = idle && state.hasConfig) { state.export() }
                if (content != null) ActionButton("复制", primary = true) {
                    state.error = ""
                    state.notice = ""
                    if (copyText(content)) state.notice = "已复制到剪贴板" else state.error = "复制失败，请长按下方文字手动选择"
                }
            }
            if (content != null) CodeBlock(content)
        }
    }
    EditDialog(show = editUrl, title = "共用配置的地址", initial = state.url,
        summary = "例如 https://github.com/用户名/仓库名，默认取其中的 config.yaml", onDismiss = { editUrl = false }) { text ->
        val value = text.trim()
        if (value.isNotEmpty() && !Regex("^https?://[^\\s\"'\\\\]+$").matches(value)) return@EditDialog "请填写 https 链接"
        editUrl = false
        state.set(url = value, enabled = state.enabled && value.isNotEmpty())
        null
    }
    EditDialog(show = editToken, title = "访问令牌", initial = "",
        summary = "请用只能读这一个仓库的 Fine-grained token。它只会发给上面填写的网站" + if (state.hasToken) "；留空则删除已保存的令牌" else "",
        onDismiss = { editToken = false }) { text ->
        val value = text.trim()
        if (value.isNotEmpty() && !Regex("^[A-Za-z0-9_.~+/=-]{1,512}$").matches(value)) return@EditDialog "令牌含有无效字符"
        editToken = false
        if (value.isNotEmpty()) state.set(token = value, message = "已保存令牌")
        else if (state.hasToken) confirmClear = true
        null
    }
    ConfirmDialog(show = confirmClear, title = "删除访问令牌", summary = "删除后无法再从私有仓库同步，直到重新填写。", confirm = "删除",
        danger = true, onDismiss = { confirmClear = false }) {
        confirmClear = false
        state.set(clearToken = true, message = "已删除令牌")
    }
}
