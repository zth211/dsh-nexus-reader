window.__ModuleLoader__.load({
  id: 'dsh-nexus-reader',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    function config() {
      const value = globalThis.__NEXUS_READER_CONFIG__;
      const fallback = location.protocol === 'http:' || location.protocol === 'https:' ? location.origin : '';
      return {
        base: typeof value?.base === 'string' && value.base !== '' ? value.base : fallback,
        token: typeof value?.token === 'string' ? value.token : '',
      };
    }

    async function api(path, options) {
      const { base, token } = config();
      const response = await fetch(base + path, {
        ...options,
        headers: {
          'content-type': 'application/json',
          'x-nexus-reader-token': token,
          ...(options?.headers ?? {}),
        },
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
      return data;
    }

    const inputStyle = {
      width: '100%',
      boxSizing: 'border-box',
      padding: '8px 10px',
      borderRadius: '8px',
      border: '1px solid var(--dsw-alias-border, #c8c8c8)',
      background: 'var(--dsw-alias-bg-input, transparent)',
      color: 'inherit',
      fontFamily: 'inherit',
      fontSize: '13px',
    };
    const buttonStyle = {
      padding: '7px 12px',
      borderRadius: '8px',
      border: '1px solid var(--dsw-alias-border, #c8c8c8)',
      background: 'transparent',
      color: 'inherit',
      fontFamily: 'inherit',
      fontSize: '13px',
      cursor: 'pointer',
    };
    const primaryStyle = {
      ...buttonStyle,
      borderColor: 'transparent',
      background: 'var(--dsw-alias-accent, #5B8DEF)',
      color: '#fff',
    };

    const noticeStyle = {
      display: 'grid',
      gap: '2px',
      padding: '8px 10px',
      borderRadius: '8px',
      border: '1px solid var(--dsw-alias-accent, #5B8DEF)',
      background: 'color-mix(in srgb, var(--dsw-alias-accent, #5B8DEF) 12%, transparent)',
      fontSize: '12px',
      lineHeight: 1.5,
    };

    function RestartNotice() {
      return h('div', { style: noticeStyle, role: 'note' },
        '⚠ 首次安装后需重启 DSH，API Key 和预览图开关才会生效。',
      );
    }

    function EncryptionForm({ status, onRefresh }) {
      const [busy, setBusy] = React.useState(false);
      const [message, setMessage] = React.useState('');
      const [failed, setFailed] = React.useState(false);

      async function save(value) {
        if (busy) return;
        setBusy(true);
        setMessage('');
        setFailed(false);
        try {
          const next = await api('/api/nexus-reader/settings', { method: 'POST', body: JSON.stringify({ forceSimpleEncryption: value }) });
          setMessage(value ? '已开启强制简单加密。之后保存的 Key 都用本机密钥加密。' : '已关闭强制简单加密，只使用系统强加密。');
          if (typeof onRefresh === 'function') await onRefresh();
          void next;
        } catch (error) {
          setMessage(String(error?.message ?? error));
          setFailed(true);
        } finally {
          setBusy(false);
        }
      }

      const backends = Array.isArray(status.backends) ? status.backends : [];
      const strong = backends.filter(b => b.strong);
      const simple = backends.filter(b => b.simple);

      return h('div', { style: { display: 'grid', gap: '8px', padding: '10px 0 0', borderTop: '1px solid var(--dsw-alias-border, #c8c8c8)', marginTop: '4px' } },
        h('div', { style: { fontSize: '13px', fontWeight: 600 } }, '加密方式'),
        h('div', { style: { fontSize: '12px', opacity: 0.75 } },
          status.loading ? '正在检测…' : (status.encryptionLabel === '' ? '尚未保存 Key' : `当前：${status.encryptionLabel}`)),
        h('div', { style: { fontSize: '11px', opacity: 0.6 } },
          strong.length > 0 ? `可用强加密：${strong.map(b => b.label).join('、')}` : '当前系统没有可用的强加密，需开启下方开关'),
        h('label', { style: { display: 'flex', gap: '8px', alignItems: 'flex-start', fontSize: '13px', marginTop: '4px' } },
          h('input', {
            type: 'checkbox',
            checked: status.forceSimpleEncryption === true,
            disabled: busy || status.loading,
            onChange: event => save(event.target.checked),
            'aria-label': '强制简单加密',
            style: { marginTop: '3px' },
          }),
          h('span', null,
            h('div', null, '强制简单加密'),
            h('div', { style: { fontSize: '11px', opacity: 0.7, lineHeight: 1.5 } },
              '开启后不使用系统强加密，一律用本机密钥文件做 AES-256-GCM 加密。没有强加密的系统（如 macOS / Linux）必须开启才能保存 Key。密钥与密文在同一台机器上，能防文件被单独拷走，但挡不住能读你用户目录的人。'),
          ),
        ),
        simple.length === 0 ? null : h('div', { style: { fontSize: '11px', opacity: 0.6 } },
          `简单加密：${simple.map(b => b.label).join('、')}`),
        message === '' ? null : h('div', { style: { fontSize: '12px', color: failed ? '#d33' : 'inherit', opacity: failed ? 1 : 0.8 } }, message),
      );
    }

    function PreviewToggleForm() {
      const [enabled, setEnabled] = React.useState(false);
      const [busy, setBusy] = React.useState(false);
      const [message, setMessage] = React.useState('');
      const [failed, setFailed] = React.useState(false);

      React.useEffect(() => {
        let cancelled = false;
        api('/api/nexus-reader/settings').then(next => {
          if (!cancelled) setEnabled(next.previewEnabled === true);
        }).catch(error => {
          if (!cancelled) {
            setMessage(String(error?.message ?? error));
            setFailed(true);
          }
        });
        return () => { cancelled = true; };
      }, []);

      async function save(value) {
        if (busy) return;
        setBusy(true);
        setMessage('');
        setFailed(false);
        try {
          const next = await api('/api/nexus-reader/settings', { method: 'POST', body: JSON.stringify({ previewEnabled: value }) });
          setEnabled(next.previewEnabled === true);
          setMessage(value ? '已开启预览图（只显示一张官方主图）。' : '已关闭预览图输出。');
        } catch (error) {
          setMessage(String(error?.message ?? error));
          setFailed(true);
        } finally {
          setBusy(false);
        }
      }

      return h('div', { style: { display: 'grid', gap: '8px', padding: '4px 0', borderTop: '1px solid var(--dsw-alias-border, #c8c8c8)', marginTop: '8px' } },
        h('div', { style: { fontSize: '13px', fontWeight: 600 } }, '预览图'),
        h('div', { style: { fontSize: '12px', opacity: 0.75 } }, '关闭时不输出；开启后只附加一张官方主图。'),
        h('label', { style: { display: 'flex', gap: '8px', alignItems: 'center', fontSize: '13px' } },
          h('input', {
            type: 'checkbox',
            checked: enabled,
            disabled: busy,
            onChange: event => save(event.target.checked),
            'aria-label': '启用预览图',
          }),
          h('span', null, enabled ? '已开启' : '已关闭'),
        ),
        message === '' ? null : h('div', { style: { fontSize: '12px', color: failed ? '#d33' : 'inherit', opacity: failed ? 1 : 0.8 } }, message),
      );
    }

    function NexusModImage({ attachment, loadImage }) {
      const [url, setUrl] = React.useState(() => {
        try {
          return loadImage?.peek?.(attachment);
        } catch {
          return undefined;
        }
      });
      const [error, setError] = React.useState('');
      React.useEffect(() => {
        if (url !== undefined || typeof loadImage !== 'function') return undefined;
        let alive = true;
        loadImage(attachment)
          .then(next => { if (alive) setUrl(next); })
          .catch(cause => { if (alive) setError(String(cause?.message ?? cause)); });
        return () => { alive = false; };
      }, [attachment, loadImage, url]);
      if (error !== '') return h('div', { style: { fontSize: '12px', opacity: 0.7 } }, `预览图加载失败：${error}`);
      if (url === undefined) return h('div', { style: { fontSize: '12px', opacity: 0.7 } }, '预览图加载中…');
      return h('img', {
        src: url,
        alt: attachment?.name ?? 'mod preview',
        style: { display: 'block', maxWidth: '100%', maxHeight: '480px', borderRadius: '8px' },
      });
    }

    function NexusModToolView(props) {
      const block = props.block ?? {};
      const content = Array.isArray(block.resultView?.content)
        ? block.resultView.content
        : Array.isArray(block.content) ? block.content : [];
      const text = content.filter(item => item.type === 'text').map(item => item.text).join('\n');
      const images = content.filter(item => item.type === 'image' && item.attachment !== undefined);
      if (props.phase !== 'result') {
        return h('div', { style: { fontSize: '12px', opacity: 0.7 } }, props.phase === 'preparing' ? '准备读取 mod 信息…' : '正在读取 mod 信息…');
      }
      return h('div', { style: { display: 'grid', gap: '8px', padding: '4px 0' } },
        text === '' ? null : h('pre', { style: { margin: 0, whiteSpace: 'pre-wrap', fontFamily: 'inherit', fontSize: '12px', lineHeight: 1.5 } }, text),
        images.map((item, index) => h(NexusModImage, { key: index, attachment: item.attachment, loadImage: props.loadImage })),
      );
    }

    function NexusKeyForm() {
      const [status, setStatus] = React.useState({ loading: true, configured: false, fingerprint: '', encryptionAvailable: false, encryptionLabel: '', forceSimpleEncryption: false, backends: [] });
      const [draft, setDraft] = React.useState('');
      const [busy, setBusy] = React.useState(false);
      const [message, setMessage] = React.useState('');
      const [failed, setFailed] = React.useState(false);

      const refresh = React.useCallback(async () => {
        try {
          const next = await api('/api/nexus-reader/status');
          setStatus({
            loading: false,
            configured: next.configured === true,
            fingerprint: next.fingerprint || '',
            encryptionAvailable: next.encryptionAvailable === true,
            encryptionLabel: next.encryptionLabel || '',
            forceSimpleEncryption: next.forceSimpleEncryption === true,
            backends: Array.isArray(next.availableBackends) ? next.availableBackends : [],
          });
        } catch (error) {
          setStatus({ loading: false, configured: false, fingerprint: '', encryptionAvailable: false, encryptionLabel: '', forceSimpleEncryption: false, backends: [] });
          setMessage(String(error?.message ?? error));
          setFailed(true);
        }
      }, []);

      React.useEffect(() => { refresh(); }, [refresh]);

      async function save() {
        if (draft.trim() === '') return;
        setBusy(true);
        setMessage('');
        setFailed(false);
        try {
          const next = await api('/api/nexus-reader/key', { method: 'POST', body: JSON.stringify({ apiKey: draft }) });
          setDraft('');
          setStatus({
            loading: false,
            configured: next.configured === true,
            fingerprint: next.fingerprint || '',
            encryptionAvailable: next.encryptionAvailable === true,
            encryptionLabel: next.encryptionLabel || '',
            forceSimpleEncryption: next.forceSimpleEncryption === true,
            backends: Array.isArray(next.availableBackends) ? next.availableBackends : [],
          });
          setMessage(next.encryptionLabel ? `已用「${next.encryptionLabel}」加密保存，不再显示原文。` : '已加密保存，不再显示原文。');
        } catch (error) {
          setMessage(String(error?.message ?? error));
          setFailed(true);
        } finally {
          setBusy(false);
        }
      }

      async function clear() {
        setBusy(true);
        setMessage('');
        setFailed(false);
        try {
          await api('/api/nexus-reader/key', { method: 'DELETE' });
          setStatus(s => ({ ...s, configured: false, fingerprint: '', encryptionLabel: '' }));
          setMessage('已清除保存的 API Key。');
        } catch (error) {
          setMessage(String(error?.message ?? error));
          setFailed(true);
        } finally {
          setBusy(false);
        }
      }

      let statusText = '正在读取状态…';
      if (!status.loading) {
        statusText = status.configured ? `已保存（指纹 ${status.fingerprint}）` : '未配置';
      }

      return h('div', { style: { display: 'grid', gap: '12px', padding: '4px 0', maxWidth: '560px' } },
        h(RestartNotice),
        h('div', { style: { fontSize: '13px', fontWeight: 600 } }, 'Nexus Mods API Key'),
        h('div', { style: { fontSize: '12px', opacity: 0.75 } }, '在下方输入个人 API Key。保存时会加密，只保存密文；保存后不再显示原文。'),
        h('div', { style: { fontSize: '12px' } }, `状态：${statusText}${status.encryptionAvailable ? '' : '（当前没有可用的加密方式）'}`),
        h('input', {
          type: 'password',
          autoComplete: 'new-password',
          spellCheck: false,
          value: draft,
          placeholder: status.configured ? '输入新 Key 可替换现有 Key' : '粘贴 Nexus 个人 API Key',
          onChange: event => setDraft(event.target.value),
          style: inputStyle,
          'aria-label': 'Nexus Mods API Key',
        }),
        h('div', { style: { display: 'flex', gap: '8px' } },
          h('button', { type: 'button', onClick: save, disabled: busy || draft.trim() === '', style: primaryStyle }, busy ? '处理中…' : '加密保存'),
          h('button', { type: 'button', onClick: clear, disabled: busy || !status.configured, style: buttonStyle }, '清除 Key'),
        ),
        message === '' ? null : h('div', { style: { fontSize: '12px', color: failed ? '#d33' : 'inherit', opacity: failed ? 1 : 0.8 } }, message),
        h('div', { style: { fontSize: '11px', opacity: 0.6 } }, '密钥不会写入插件代码、插件配置或工作区文件；本插件只在调用 Nexus API 时于内存中解密。'),
        h(EncryptionForm, { status, onRefresh: refresh }),
        h(PreviewToggleForm),
      );
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
          name: 'plugins.bundle.config',
          key: 'dsh-nexus-reader',
        }, NexusKeyForm));
        ctx.slots.inject('plugins.row.config', () => ctx.slots.register({
          name: 'plugins.row.config',
          key: 'dsh-nexus-reader#nexus-reader',
        }, NexusKeyForm));
        ctx.slots.inject('tool.call.toolview', () => ctx.slots.register({
          name: 'tool.call.toolview',
          key: 'nexus_mod',
        }, NexusModToolView));
      },
    };
  },
});
