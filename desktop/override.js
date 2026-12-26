// 桌面端（Clash Party 等）覆写脚本：让手机、路由器与电脑共用同一份 mihomo 配置。
// 只去掉手机与路由器专用的部分；订阅、节点、策略组、规则、规则集与 DNS 上游原样保留。
// TUN、端口、面板地址由客户端自己的设置决定，这里不写。
// 由客户端在沙箱里执行，只能用标准 JavaScript，不能 require。

// 透明代理入站：电脑上由客户端的 TUN 或系统代理接管流量
const PLATFORM_LISTENERS = ['ebpf', 'tproxy', 'redir', 'tun'];
// 只对手机、路由器有意义，或指向那台设备网卡的顶层设置
const PLATFORM_KEYS = ['ebpf', 'iptables', 'tproxy-port', 'redir-port', 'tun', 'interface-name', 'routing-mark'];

function main(config) {
  if (!config || typeof config !== 'object') return config;

  if (Array.isArray(config.listeners)) {
    config.listeners = config.listeners.filter((item) => !item || !PLATFORM_LISTENERS.includes(item.type));
    if (!config.listeners.length) delete config.listeners;
  }
  for (const key of PLATFORM_KEYS) delete config[key];

  // 路由器要给下联设备解析域名才监听所有网卡；电脑上只留本机，避免把 DNS 开放给局域网
  if (config.dns && typeof config.dns.listen === 'string') {
    config.dns.listen = config.dns.listen.replace(/^(0\.0\.0\.0|\[::\]|\*)?:(\d+)$/, '127.0.0.1:$2');
  }
  return config;
}
