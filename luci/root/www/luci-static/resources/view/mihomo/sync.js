'use strict';
'require view';
'require mihomo.api as api';
'require mihomo.ui as mui';
'require mihomo.header as header';

/* 配置同步：订阅、策略组、规则等从一个私有仓库统一下发，端口、入站、面板密钥等保留这台路由器自己的。只拉取，不上传。 */

const HOURS = [ [ 1, '每小时' ], [ 3, '每 3 小时' ], [ 6, '每 6 小时' ], [ 12, '每 12 小时' ], [ 24, '每天' ] ];
const SYNC_STEPS = { download: '下载共用配置', merge: '与本机设置合并' };

function ago(now, time) {
	const s = Math.max(0, now - time);
	if (s < 60) return '刚刚';
	if (s < 3600) return Math.floor(s / 60) + ' 分钟前';
	if (s < 86400) return Math.floor(s / 3600) + ' 小时前';
	return Math.floor(s / 86400) + ' 天前';
}

// 上次同步的结果：{ text, cls, error }
function lastText(last, now) {
	if (!last) return { text: '还没有同步过', cls: 'mh-sub' };
	const when = ago(now, last.time);
	if (!last.ok) return { text: when + '失败，仍在使用原来的配置', cls: 'mh-err', error: last.error };
	return { text: when + (last.unchanged ? '检查过，没有变化' : '已更新'), cls: 'mh-ok' };
}

function resultText(s) {
	if (s.unchanged) return '已经是最新的配置';
	if (s.adapted) return '已生成配置，可以在概览页启动服务';
	if (s.note) return s.note;
	return s.restarted ? '已同步，服务已按新配置重启' : '已同步，新配置已生效';
}

return view.extend({
	ago, lastText, resultText,

	handleSave: null,
	handleSaveApply: null,
	handleReset: null,

	load() {
		return api.rpc.syncStatus().catch(e => ({ ok: false, error: e.message }));
	},

	render(st) {
		mui.loadCss();
		this.body = E('div', {});
		this.show(st);
		return E('div', { 'class': 'mh' }, [ header.render(), this.body ]);
	},

	refresh() {
		return api.rpc.syncStatus().then(st => this.show(st), e => mui.notify(e.message, 'error'));
	},

	show(st) {
		if (!st || !st.ok) {
			this.body.replaceChildren(mui.card('配置同步', mui.empty((st && st.error) || '读取失败')));
			return;
		}
		this.body.replaceChildren(this.syncCard(st), this.exportCard(st));
	},

	syncCard(st) {
		const enabled = E('input', { type: 'checkbox' });
		enabled.checked = st.enabled;
		const url = E('input', { 'class': 'cbi-input-text', value: st.url, placeholder: 'https://github.com/用户名/仓库名', style: 'width:100%' });
		const token = E('input', { 'class': 'cbi-input-text', type: 'password', autocomplete: 'new-password', style: 'width:100%',
			placeholder: st.has_token ? '已保存，留空表示不修改' : '公开的地址可以不填' });
		const hours = E('select', { 'class': 'cbi-input-select' }, HOURS.map(h => E('option', { value: h[0] }, h[1])));
		hours.value = String(st.hours);
		const save = clear => api.syncSet({ enabled: enabled.checked, url: url.value.trim(), token: clear ? '' : token.value.trim(),
			clear_token: !!clear, hours: Number(hours.value) }).then(r => {
			if (!r || !r.ok) throw new Error((r && r.error) || '保存失败');
			return r;
		});
		const buttons = [];
		const busy = on => buttons.forEach(b => { b.disabled = on; });
		const run = task => {
			busy(true);
			return task().catch(e => mui.notify(e.message, 'error')).then(() => busy(false));
		};
		buttons.push(mui.btn('保存', () => run(() => save().then(r => { mui.notify('已保存'); this.show(r); })), 'cbi-button-apply'));
		buttons.push(mui.btn('保存并立即同步', () => run(() => save().then(() =>
			mui.runJob(api.rpc.syncRun(), { title: '配置同步', steps: SYNC_STEPS, success: resultText, failTitle: '同步失败' })).then(() => this.refresh())), 'cbi-button-action'));
		const last = lastText(st.last, Date.now() / 1000);
		return mui.card('配置同步', [
			E('p', { 'class': 'mh-note' }, '把订阅、策略组、规则和 DNS 上游放在一个私有仓库里，手机、电脑和路由器用同一份。端口、下联接口、面板密钥、IPv6 和 Tailscale 登录保留这台路由器自己的。'),
			mui.row('上次同步', E('span', { 'class': last.cls }, last.text)),
			last.error ? E('pre', { 'class': 'mh-pre' }, last.error) : '',
			mui.field('地址', url, 'GitHub 仓库地址（默认取 config.yaml），或任意 https 文件地址'),
			mui.field('访问令牌', [ token, st.has_token ? mui.btn('删除令牌', () => run(() => save(true).then(r => { mui.notify('已删除令牌'); this.show(r); })), 'mh-btn-sm') : '' ],
				'私有仓库需要。请用只能读这一个仓库的 Fine-grained token；它只保存在路由器上，也只会发给上面这个网站'),
			mui.field('定时同步', enabled, '仓库里的文件有变化时才更新。校验不通过或启动失败会自动恢复原来的配置'),
			mui.field('检查间隔', hours),
			E('div', { 'class': 'mh-toolbar' }, [ buttons[0], ' ', buttons[1] ]),
			E('p', { 'class': 'mh-note' }, '在这台路由器上改的订阅、策略组和规则，会在仓库下次更新时被覆盖，请改仓库里的文件。每次更新前都有备份，可以在「配置文件」页恢复。')
		]);
	},

	exportCard(st) {
		const load = then => api.rpc.syncExport().then(r => {
			if (!r || !r.ok) throw new Error((r && r.error) || '导出失败');
			return then(r.content);
		}).catch(e => mui.notify(e.message, 'error'));
		const box = E('div', {});
		const btns = st.has_config ? [
			mui.btn('下载 config.yaml', () => load(text => mui.download('config.yaml', text)), 'cbi-button-action'), ' ',
			mui.btn('预览', () => load(text => box.replaceChildren(E('pre', { 'class': 'mh-pre', style: 'max-height:420px;overflow:auto' }, text))))
		] : E('span', { 'class': 'mh-sub' }, '还没有配置文件');
		return mui.card('导出共用配置', [
			E('p', { 'class': 'mh-note' }, '从当前配置里取出可以共用的部分，去掉这台路由器自己的设置。第一次使用时，把它作为 config.yaml 上传到你的私有仓库。'),
			E('p', { 'class': 'mh-warn' }, '里面有订阅地址，不要放进公开仓库。'),
			E('div', { 'class': 'mh-toolbar' }, btns),
			box
		]);
	}
});
