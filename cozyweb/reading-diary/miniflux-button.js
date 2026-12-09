(() => {
    const menu = document.querySelector('#header-menu');
    if (!menu || document.getElementById('cozy-reading-diary')) return;
    const item = document.createElement('li');
    const button = document.createElement('a');
    let pending = false;
    button.id = 'cozy-reading-diary';
    button.href = '/starred';
    button.setAttribute('aria-label', '发布今日日记');
    const icon = menu.querySelector('a[data-page="history"] svg')?.cloneNode(true);
    if (icon) {
        icon.setAttribute('aria-hidden', 'true');
        icon.setAttribute('focusable', 'false');
        button.append(icon);
    }
    button.append(document.createTextNode('发布'));
    const status = document.createElement('span');
    status.setAttribute('role', 'status');
    item.append(button, status);
    menu.append(item);
    button.addEventListener('click', async (event) => {
        event.preventDefault();
        if (pending) return;
        pending = true;
        button.setAttribute('aria-disabled', 'true');
        status.textContent = '正在整理并发布…';
        try {
            const response = await fetch('/cozy-reading-diary/publish', {
                method: 'POST',
                credentials: 'same-origin',
                headers: {'Content-Type': 'application/json'},
                body: '{}'
            });
            if (response.status === 401 || response.status === 403) {
                status.textContent = '请使用 cozy 账号重新登录。';
                return;
            }
            if (response.status === 422) {
                status.textContent = '今天还没有可发布的收藏。';
                return;
            }
            if (!response.ok) throw new Error('Publication failed');
            const {url} = await response.json();
            const link = document.createElement('a');
            if (!/^https:\/\/cozyweb\.cloud\/index\.php\/archives\/\d+\/$/.test(url)) {
                throw new Error('Invalid publication link');
            }
            link.href = url;
            link.textContent = '查看今日日记';
            status.replaceChildren(link);
        } catch {
            status.textContent = '发布暂未确认，可再次点击查询当日结果。';
        } finally {
            pending = false;
            button.removeAttribute('aria-disabled');
        }
    });
})();
