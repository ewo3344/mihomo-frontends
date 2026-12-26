# 桌面端：与手机、路由器共用一份配置

电脑上直接用 [Clash Party](https://github.com/mihomo-party-org/clash-party)（Windows / macOS / Linux），不需要单独的客户端。它自带支持 Smart 策略组的内核，也能带令牌从 GitHub 私有仓库拉配置。

`override.js` 是给它用的覆写脚本：去掉配置里只对手机、路由器有意义的部分（eBPF、TProxy、Redir、TUN 入站，绑定的网卡等），订阅、节点、策略组、规则和 DNS 上游原样保留。TUN 与端口由客户端自己设置。

配置里有 Tailscale 出站时，脚本默认去掉它，让 Tailnet 地址直连并绕过 TUN，交给电脑上的官方 Tailscale 客户端；想让 mihomo 自己登录，把脚本开头的 `KEEP_TAILSCALE` 改成 `true`。规则集里失效的 ghfast.top 镜像会换成 gh-proxy.com。

## 用法

1. 「内核设置」里启用 Smart 内核，关掉「使用自动 Smart 规则覆写」（它会把 url-test 策略组改成 Smart 并改名）。官方内核不认识 `smart` 策略组，会启动失败。
2. 「覆写」里导入脚本：

   ```
   https://testingcf.jsdelivr.net/gh/liuran001/mihomo-frontends@master/desktop/override.js
   ```

3. 「订阅管理」里添加配置地址，在编辑信息里选上这个覆写。

配置放在 GitHub 私有仓库时，地址用 `https://raw.githubusercontent.com/<用户>/<仓库>/main/config.yaml`，「授权令牌」填 `token <令牌>`。令牌用只能读这一个仓库的 Fine-grained token，也不要在地址前加公共镜像，否则令牌会泄露。

配置里本来就没有平台设置时，不需要这个脚本。

## 测试

```sh
node --test desktop/tests/override.test.js
```
