'use strict';
const assert = require('assert');
const { load } = require('./harness');

const sync = load('view/mihomo/sync.js', { view: { extend: o => o }, api: {}, mui: {}, header: {} });

assert.strictEqual(sync.lastText(null, 0).text, '还没有同步过');
assert.deepStrictEqual(sync.lastText({ time: 1000, ok: true, unchanged: false }, 1030), { text: '刚刚已更新', cls: 'mh-ok' });
assert.strictEqual(sync.lastText({ time: 1000, ok: true, unchanged: true }, 1000 + 7200).text, '2 小时前检查过，没有变化');
const bad = sync.lastText({ time: 1000, ok: false, error: '找不到文件（404）' }, 1000 + 90000);
assert.deepStrictEqual([ bad.text, bad.error ], [ '1 天前失败，仍在使用原来的配置', '找不到文件（404）' ]);
assert.strictEqual(sync.ago(1000, 2000), '刚刚', '路由器时间比浏览器快时不出现负数');

assert.strictEqual(sync.resultText({ unchanged: true }), '已经是最新的配置');
assert.strictEqual(sync.resultText({ restarted: true }), '已同步，服务已按新配置重启');
assert.strictEqual(sync.resultText({ reloaded: true }), '已同步，新配置已生效');
assert.strictEqual(sync.resultText({ note: '服务未运行，新配置将在下次启动时生效' }), '服务未运行，新配置将在下次启动时生效');
