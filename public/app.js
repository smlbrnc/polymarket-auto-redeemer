(function () {
  const API = '/api';
  let ws = null;
  let nextCheckTimer = null;

  const el = {
    wallet: document.getElementById('wallet'),
    autoStatus: document.getElementById('autoStatus'),
    lastCheck: document.getElementById('lastCheck'),
    nextCheck: document.getElementById('nextCheck'),
    interval: document.getElementById('interval'),
    saveSettings: document.getElementById('saveSettings'),
    btnRedeem: document.getElementById('btnRedeem'),
    btnCheck: document.getElementById('btnCheck'),
    btnStartAuto: document.getElementById('btnStartAuto'),
    btnStopAuto: document.getElementById('btnStopAuto'),
    positionsBody: document.getElementById('positionsBody'),
    positionsTable: document.getElementById('positionsTable'),
    positionsEmpty: document.getElementById('positionsEmpty'),
    activityLog: document.getElementById('activityLog')
  };

  function connectWs() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${protocol}//${window.location.host}`;
    ws = new WebSocket(url);
    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === 'status') {
          if (msg.data.lastCheckAt) el.lastCheck.textContent = formatTime(msg.data.lastCheckAt);
          if (msg.data.nextCheckAt !== undefined) {
            el.nextCheck.textContent = msg.data.nextCheckAt ? formatTime(msg.data.nextCheckAt) : '-';
            startNextCheckCountdown(msg.data.nextCheckAt);
          }
          if (msg.data.running !== undefined) updateAutoStatus(msg.data.running);
        } else if (msg.type === 'log') {
          appendLog(msg.data);
        } else if (msg.type === 'redeem_result') {
          appendLog({
            time: new Date().toISOString(),
            action: 'redeem',
            result: msg.data.redeemed > 0 ? 'success' : 'done',
            detail: msg.data
          });
        }
      } catch (_) {}
    };
    ws.onclose = () => {
      setTimeout(connectWs, 3000);
    };
  }

  function formatTime(iso) {
    if (!iso) return '-';
    const d = new Date(iso);
    return d.toLocaleString('tr-TR');
  }

  function startNextCheckCountdown(nextAt) {
    if (nextCheckTimer) clearInterval(nextCheckTimer);
    if (!nextAt) return;
    function tick() {
      const now = Date.now();
      const next = new Date(nextAt).getTime();
      const sec = Math.max(0, Math.floor((next - now) / 1000));
      if (sec <= 0) {
        el.nextCheck.textContent = '-';
        return;
      }
      const m = Math.floor(sec / 60);
      const s = sec % 60;
      el.nextCheck.textContent = `${m}:${String(s).padStart(2, '0')} sonra`;
    }
    tick();
    nextCheckTimer = setInterval(tick, 1000);
  }

  function updateAutoStatus(running) {
    el.autoStatus.textContent = running ? 'Aktif' : 'Pasif';
    el.autoStatus.className = 'value ' + (running ? 'active' : 'stopped');
    el.btnStartAuto.disabled = running;
    el.btnStopAuto.disabled = !running;
  }

  async function fetchStatus() {
    try {
      const r = await fetch(API + '/status');
      const data = await r.json();
      el.lastCheck.textContent = data.lastCheckAt ? formatTime(data.lastCheckAt) : '-';
      el.nextCheck.textContent = data.nextCheckAt ? formatTime(data.nextCheckAt) : '-';
      updateAutoStatus(data.running);
      if (data.nextCheckAt) startNextCheckCountdown(data.nextCheckAt);
    } catch (_) {
      el.lastCheck.textContent = 'Hata';
    }
  }

  async function fetchConfig() {
    try {
      const r = await fetch(API + '/config');
      const data = await r.json();
      el.wallet.textContent = data.proxyWallet || '-';
      if (data.checkIntervalMinutes != null) {
        el.interval.value = data.checkIntervalMinutes;
      }
    } catch (_) {
      el.wallet.textContent = '-';
    }
  }

  async function fetchPositions() {
    try {
      el.btnCheck.disabled = true;
      const r = await fetch(API + '/positions');
      const positions = await r.json();
      renderPositions(positions);
    } catch (e) {
      renderPositions([]);
    } finally {
      el.btnCheck.disabled = false;
    }
  }

  function renderPositions(positions) {
    el.positionsBody.innerHTML = '';
    if (!positions || positions.length === 0) {
      el.positionsTable.classList.add('hidden');
      el.positionsEmpty.classList.remove('hidden');
      return;
    }
    el.positionsTable.classList.remove('hidden');
    el.positionsEmpty.classList.add('hidden');
    positions.forEach((pos) => {
      const title = (pos.title || 'Unknown').substring(0, 50);
      (pos.outcomes || []).forEach((o) => {
        const tr = document.createElement('tr');
        tr.innerHTML =
          '<td>' +
          title +
          '</td><td>' +
          (o.outcome || '-') +
          '</td><td>' +
          Number(o.size).toFixed(2) +
          '</td><td>$' +
          Number(o.value).toFixed(2) +
          '</td>';
        el.positionsBody.appendChild(tr);
      });
    });
  }

  async function fetchActivity() {
    try {
      const r = await fetch(API + '/activity');
      const list = await r.json();
      el.activityLog.innerHTML = '';
      list.forEach((entry) => appendLog(entry, false));
    } catch (_) {}
  }

  function appendLog(entry, prepend = true) {
    const li = document.createElement('li');
    li.className = entry.result === 'error' ? 'error' : entry.result === 'success' ? 'success' : '';
    const time = entry.time ? formatTime(entry.time) : '';
    const detail = entry.detail ? (typeof entry.detail === 'object' ? JSON.stringify(entry.detail) : entry.detail) : '';
    li.innerHTML = '<span class="time">' + time + '</span> ' + entry.action + ' – ' + entry.result + (detail ? ' ' + detail : '');
    if (prepend) el.activityLog.insertBefore(li, el.activityLog.firstChild);
    else el.activityLog.appendChild(li);
  }

  el.saveSettings.addEventListener('click', async () => {
    const val = parseInt(el.interval.value, 10);
    if (val < 1 || val > 60) {
      alert('Aralık 1–60 dakika olmalıdır.');
      return;
    }
    try {
      const r = await fetch(API + '/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ checkIntervalMinutes: val })
      });
      if (r.ok) alert('Kaydedildi.');
      else alert('Kaydetme hatası.');
    } catch (e) {
      alert('Bağlantı hatası.');
    }
  });

  el.btnRedeem.addEventListener('click', async () => {
    try {
      el.btnRedeem.disabled = true;
      const r = await fetch(API + '/redeem', { method: 'POST' });
      const data = await r.json();
      if (data.error) alert('Hata: ' + data.error);
      else {
        alert('Redeem tamamlandı: ' + data.redeemed + '/' + data.total);
        fetchPositions();
      }
    } catch (e) {
      alert('İstek hatası.');
    } finally {
      el.btnRedeem.disabled = false;
    }
  });

  el.btnCheck.addEventListener('click', fetchPositions);

  el.btnStartAuto.addEventListener('click', async () => {
    try {
      const r = await fetch(API + '/auto/start', { method: 'POST' });
      const data = await r.json();
      if (data.running) {
        updateAutoStatus(true);
        fetchStatus();
      }
    } catch (_) {
      alert('Bağlantı hatası.');
    }
  });

  el.btnStopAuto.addEventListener('click', async () => {
    try {
      const r = await fetch(API + '/auto/stop', { method: 'POST' });
      const data = await r.json();
      if (!data.running) {
        updateAutoStatus(false);
        el.nextCheck.textContent = '-';
        if (nextCheckTimer) clearInterval(nextCheckTimer);
      }
    } catch (_) {
      alert('Bağlantı hatası.');
    }
  });

  fetchConfig();
  fetchStatus();
  fetchPositions();
  fetchActivity();
  connectWs();

  setInterval(fetchStatus, 10000);
  setInterval(fetchPositions, 30000);
})();
