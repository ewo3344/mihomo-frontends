'use strict';
// 路由器的 C 库是 musl，正则重复次数上限是 255（本机与 CI 的 glibc 是 32767）。超过时 ucode 编译失败，
// 整个 rpcd 插件都不会注册，页面全部报 Object not found。本机测试跑不出来，所以在这里静态检查
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '../../root/usr');
const MAX = 255;

function tooLarge(text) {
	return [ ...text.matchAll(/\{(\d+)(?:,(\d*))?\}/g) ].filter(m => Math.max(+m[1], +(m[2] || 0)) > MAX).map(m => m[0]);
}

assert.deepStrictEqual(tooLarge('/^[a-z]{1,512}$/ /a{256}/ /a{300,}/ /b{1,255}/ /c{8}/'), [ '{1,512}', '{256}', '{300,}' ]);

const files = fs.readdirSync(ROOT, { recursive: true }).map(f => path.join(ROOT, f)).filter(f =>
	f.endsWith('.uc') || (path.basename(path.dirname(f)) === 'mihomo-luci' && f.includes('libexec')));
assert(files.some(f => f.endsWith('sync.uc')) && files.some(f => f.endsWith('luci.mihomo.uc')), '应能找到后端文件');
for (const f of files)
	fs.readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
		if (!/^\s*\/\//.test(line))
			assert.deepStrictEqual(tooLarge(line), [], path.relative(ROOT, f) + ':' + (i + 1) + ' 正则重复次数超过 musl 上限 ' + MAX);
	});
