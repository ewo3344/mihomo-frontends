'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '../..');
const script = fs.readFileSync(path.join(root, 'desktop/override.js'), 'utf8');
const yaml = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(root, 'magisk/webui/bridge/vendor/yaml.min.js'), 'utf8'), yaml);

// 与 Clash Party 的执行方式一致：空沙箱里拼上 main(<JSON>)
function run(config) {
  return JSON.parse(JSON.stringify(vm.runInContext(`${script}\n;main(${JSON.stringify(config)})`, vm.createContext({})) ?? null));
}

test('内置模板：只去掉 eBPF 与 TUN，分流部分原样保留', () => {
  const text = fs.readFileSync(path.join(root, 'shared/template.yaml'), 'utf8').replace(/\r/g, '')
    .replace('    #@use', '    - A').replace('  #@providers', '  A: {<<: *p, url: "https://sub.example/a"}');
  const before = JSON.parse(JSON.stringify(yaml.YAML.parse(text, { merge: true, maxAliasCount: -1 })));
  assert.equal(before.listeners[0].type, 'ebpf');
  const after = run(before);
  assert.equal(after.listeners, undefined);
  assert.equal(after.tun, undefined);
  assert.equal(after.dns.listen, '127.0.0.1:1053');
  for (const key of ['proxy-providers', 'proxies', 'proxy-groups', 'rule-providers', 'rules', 'sniffer', 'profile']) {
    assert.deepEqual(after[key], before[key], key);
  }
  assert.deepEqual({ ...after.dns, listen: '' }, { ...before.dns, listen: '' });
});

test('保留普通入站，去掉透明代理入站与绑定网卡的设置', () => {
  const after = run({
    listeners: [{ type: 'tproxy', port: 1 }, { type: 'mixed', port: 2 }, { type: 'redir', port: 3 }, { type: 'tun' }],
    'tproxy-port': 7893, 'redir-port': 7892, 'routing-mark': 1, 'interface-name': 'eth1', iptables: { enable: true },
    tun: { enable: true, 'include-interface': ['br-lan'] }, 'mixed-port': 7890,
  });
  assert.deepEqual(after, { listeners: [{ type: 'mixed', port: 2 }], 'mixed-port': 7890 });
});

test('DNS 监听地址只收紧通配地址', () => {
  const listen = (value) => run({ dns: { listen: value } }).dns.listen;
  assert.equal(listen(':53'), '127.0.0.1:53');
  assert.equal(listen('[::]:1053'), '127.0.0.1:1053');
  assert.equal(listen('192.168.1.2:53'), '192.168.1.2:53');
});

test('没有这些设置或内容为空时不报错', () => {
  assert.deepEqual(run({}), {});
  assert.deepEqual(run({ listeners: null, dns: null }), { listeners: null, dns: null });
  assert.equal(run(null), null);
});
