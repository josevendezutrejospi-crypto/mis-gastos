(function () {
  'use strict';

  const STORAGE_KEY = 'misgastos_v1_data';
  const FS_DB_NAME = 'misgastos_fs_db';
  const FS_STORE = 'handles';
  const FS_KEY = 'rootDir';

  const DEFAULT_CATEGORIES = [
    { id: 'transporte', name: 'Transporte', emoji: '🚌', colorVar: '--c1', suggestions: ['Micro / Combi', 'Taxi / App', 'Metro / Tren', 'Gasolina', 'Pasaje', 'Estacionamiento'] },
    { id: 'comida', name: 'Comida', emoji: '🍽️', colorVar: '--c2', suggestions: ['Almuerzo / Menú', 'Desayuno', 'Cena', 'Café / Snack', 'Delivery', 'Bebidas'] },
    { id: 'mercado', name: 'Mercado y Súper', emoji: '🛒', colorVar: '--c3', suggestions: ['Frutas y verduras', 'Abarrotes', 'Carnes / Pollo', 'Panadería', 'Lácteos', 'Limpieza'] },
    { id: 'servicios', name: 'Servicios y Hogar', emoji: '🏠', colorVar: '--c4', suggestions: ['Luz', 'Agua', 'Internet / Wi-Fi', 'Recarga celular', 'Gas', 'Alquiler'] },
    { id: 'salud', name: 'Salud y Farmacia', emoji: '💊', colorVar: '--c5', suggestions: ['Medicinas', 'Consulta médica', 'Higiene personal', 'Laboratorio', 'Vitaminas'] },
    { id: 'entretenimiento', name: 'Entretenimiento', emoji: '🎮', colorVar: '--c6', suggestions: ['Cine / Salida', 'Suscripción', 'Juegos', 'Evento', 'Música'] },
    { id: 'ropa', name: 'Ropa y Calzado', emoji: '👕', colorVar: '--c1', suggestions: ['Ropa', 'Zapatillas', 'Accesorios', 'Lavandería', 'Costura'] },
    { id: 'educacion', name: 'Educación', emoji: '📚', colorVar: '--c2', suggestions: ['Curso', 'Libros / Útiles', 'Mensualidad', 'Impresiones', 'Fotocopias'] },
    { id: 'mascotas', name: 'Mascotas', emoji: '🐾', colorVar: '--c3', suggestions: ['Alimento', 'Veterinaria', 'Baño', 'Juguetes'] },
    { id: 'otros', name: 'Otros gastos', emoji: '📦', colorVar: '--c4', suggestions: ['Regalo', 'Propina', 'Imprevisto', 'Trámite', 'Varios'] }
  ];

  const CURRENCIES = [
    { code: 'PEN', symbol: 'S/', label: 'Soles (Perú) — S/' },
    { code: 'USD', symbol: '$', label: 'Dólares (USD) — $' },
    { code: 'EUR', symbol: '€', label: 'Euros (EUR) — €' },
    { code: 'MXN', symbol: 'MX$', label: 'Pesos mexicanos — MX$' },
    { code: 'COP', symbol: 'COL$', label: 'Pesos colombianos — COL$' },
    { code: 'ARS', symbol: 'AR$', label: 'Pesos argentinos — AR$' },
    { code: 'CLP', symbol: 'CL$', label: 'Pesos chilenos — CL$' },
    { code: 'BOB', symbol: 'Bs', label: 'Bolivianos — Bs' }
  ];

  const EMOJI_CHOICES = ['📁', '☕', '🚗', '🧾', '🎁', '🏋️', '📱', '✈️', '💈', '🔧', '👶', '🍔', '🎵', '🏦'];

  let state = loadState();
  let activeTab = 'registrar';
  let regStep = 1;
  let selectedCatId = null;
  let draftItem = '';
  let draftAmount = '';
  let draftNote = '';
  let draftDate = todayISO();
  let lastSavedExpense = null;
  let openFolderId = null;
  let summaryMonth = currentMonthISO();
  let useKeypad = false;

  // Folder sync state (persisted handle via IndexedDB)
  let baseDirHandle = null;     // User-selected parent folder
  let appDirHandle = null;      // Auto-created `MisGastos/` folder inside parent (or parent itself if named MisGastos)
  let dirPermissionState = 'none'; // 'none' | 'prompt' | 'granted'

  function todayISO() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function currentMonthISO() {
    return todayISO().slice(0, 7);
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          currency: parsed.currency || 'PEN',
          setupDone: Boolean(parsed.setupDone),
          autoDownloadTxt: Boolean(parsed.autoDownloadTxt),
          categories: Array.isArray(parsed.categories) && parsed.categories.length
            ? parsed.categories
            : DEFAULT_CATEGORIES.map((c) => ({ ...c })),
          expenses: Array.isArray(parsed.expenses) ? parsed.expenses : []
        };
      }
    } catch (e) {
      console.warn('Error loading state:', e);
    }
    return {
      currency: 'PEN',
      setupDone: false,
      autoDownloadTxt: false,
      categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })),
      expenses: []
    };
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.warn('Error saving state:', e);
    }
  }

  // ============== IndexedDB helpers for persisting FileSystemDirectoryHandle ==============
  function openFsDb() {
    return new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) return reject(new Error('No IndexedDB'));
      const req = indexedDB.open(FS_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(FS_STORE)) {
          db.createObjectStore(FS_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function saveHandleToDb(handle) {
    try {
      const db = await openFsDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(FS_STORE, 'readwrite');
        tx.objectStore(FS_STORE).put(handle, FS_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch (e) {
      console.warn('No se pudo guardar referencia de carpeta:', e);
    }
  }

  async function loadHandleFromDb() {
    try {
      const db = await openFsDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(FS_STORE, 'readonly');
        const req = tx.objectStore(FS_STORE).get(FS_KEY);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
    } catch (e) {
      return null;
    }
  }

  async function clearHandleFromDb() {
    try {
      const db = await openFsDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(FS_STORE, 'readwrite');
        tx.objectStore(FS_STORE).delete(FS_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch (e) {
      console.warn('No se pudo limpiar carpeta:', e);
    }
  }

  async function ensureMisGastosFolder(parentHandle) {
    if (String(parentHandle.name || '').toLowerCase() === 'misgastos') {
      return parentHandle;
    }
    return await parentHandle.getDirectoryHandle('MisGastos', { create: true });
  }

  async function restoreSavedFolder() {
    if (!('showDirectoryPicker' in window)) return;
    const saved = await loadHandleFromDb();
    if (!saved || !saved.queryPermission) return;
    baseDirHandle = saved;
    try {
      const perm = await saved.queryPermission({ mode: 'readwrite' });
      if (perm === 'granted') {
        appDirHandle = await ensureMisGastosFolder(saved);
        dirPermissionState = 'granted';
        state.setupDone = true;
        saveState();
        updateLinkedBanner();
      } else {
        dirPermissionState = 'prompt';
        updateLinkedBanner();
      }
    } catch (e) {
      dirPermissionState = 'none';
      baseDirHandle = null;
      appDirHandle = null;
      updateLinkedBanner();
    }
  }

  async function requestReconnectFolder() {
    if (!baseDirHandle) return requestFolderAccessAndCreate();
    try {
      const perm = await baseDirHandle.requestPermission({ mode: 'readwrite' });
      if (perm === 'granted') {
        appDirHandle = await ensureMisGastosFolder(baseDirHandle);
        dirPermissionState = 'granted';
        state.setupDone = true;
        saveState();
        await syncAllToLinkedFolder(true);
        updateLinkedBanner();
        render();
        showToast('Carpeta MisGastos reconectada y sincronizada');
      } else {
        showToast('No se concedió permiso a la carpeta');
      }
    } catch (e) {
      showToast('Elige la carpeta nuevamente');
      await requestFolderAccessAndCreate();
    }
  }

  async function requestFolderAccessAndCreate() {
    if (!('showDirectoryPicker' in window)) {
      state.setupDone = true;
      saveState();
      render();
      showToast('Tu navegador usará descarga directa en Archivos');
      return;
    }
    try {
      const picked = await window.showDirectoryPicker({
        mode: 'readwrite',
        startIn: 'documents'
      });
      baseDirHandle = picked;
      appDirHandle = await ensureMisGastosFolder(picked);
      dirPermissionState = 'granted';
      state.setupDone = true;
      saveState();
      await saveHandleToDb(picked);
      await syncAllToLinkedFolder(true);
      updateLinkedBanner();
      render();
      showToast('¡Carpeta MisGastos creada automáticamente!');
    } catch (err) {
      if (err && err.name !== 'AbortError') {
        showToast('No se pudo acceder a la carpeta');
      }
    }
  }

  async function unlinkFolder() {
    baseDirHandle = null;
    appDirHandle = null;
    dirPermissionState = 'none';
    await clearHandleFromDb();
    updateLinkedBanner();
    render();
    showToast('Carpeta desvinculada');
  }

  function updateLinkedBanner() {
    const banner = document.getElementById('linked-banner');
    if (!banner) return;
    if (dirPermissionState === 'granted' && appDirHandle) {
      banner.className = 'linked-banner';
      banner.innerHTML = `
        <div class="row grow" style="min-width:0">
          <span class="dot-live"></span>
          <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">Auto-guardado activo: <strong class="mono">MisGastos/</strong></span>
        </div>
        <button id="btn-banner-unlink" type="button" class="btn-link">Cambiar</button>`;
      document.getElementById('btn-banner-unlink').addEventListener('click', () => {
        activeTab = 'archivos';
        render();
      });
    } else if (dirPermissionState === 'prompt' && baseDirHandle) {
      banner.className = 'linked-banner';
      banner.innerHTML = `
        <div class="row grow" style="min-width:0">
          <span class="dot-warn"></span>
          <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">Toca para reconectar <strong>MisGastos/</strong></span>
        </div>
        <button id="btn-banner-reconnect" type="button" class="btn btn-primary btn-sm">Conectar</button>`;
      document.getElementById('btn-banner-reconnect').addEventListener('click', requestReconnectFolder);
    } else {
      banner.className = 'linked-banner hidden';
      banner.innerHTML = '';
    }
  }

  // ============== Formatting Helpers ==============
  function getCurrencySymbol() {
    return (CURRENCIES.find((c) => c.code === state.currency) || CURRENCIES[0]).symbol;
  }

  function formatMoney(amount) {
    const num = Number(amount) || 0;
    return `${getCurrencySymbol()} ${num.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  function getCategory(id) {
    return state.categories.find((c) => c.id === id) || {
      id: 'otros', name: 'Otros gastos', emoji: '📦', colorVar: '--c4', suggestions: []
    };
  }

  function sanitizeFolderName(name) {
    return String(name || 'Otros')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9_\-\s]/g, '')
      .trim()
      .replace(/\s+/g, '_') || 'Carpeta';
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatDateHuman(iso) {
    if (!iso) return '';
    const p = iso.split('-');
    if (p.length !== 3) return iso;
    const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    return `${parseInt(p[2], 10)} ${months[parseInt(p[1], 10) - 1] || p[1]} ${p[0]}`;
  }

  function formatMonthHuman(ym) {
    if (ym === 'all') return 'Todos los meses';
    const p = String(ym).split('-');
    if (p.length !== 2) return ym;
    const months = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
    return `${months[parseInt(p[1], 10) - 1] || p[1]} ${p[0]}`;
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 2600);
  }

  // ============== File Builders ==============
  function buildFolderTxt(cat, items) {
    const sorted = [...items].sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || 0) - (a.createdAt || 0));
    const total = sorted.reduce((s, e) => s + Number(e.amount || 0), 0);
    const lines = [
      `CARPETA: ${cat.emoji} ${cat.name}`,
      `Archivo: MisGastos/${sanitizeFolderName(cat.name)}/gastos.txt`,
      `Moneda: ${state.currency} (${getCurrencySymbol()})`,
      `Registros: ${sorted.length}`,
      `Total acumulado: ${formatMoney(total)}`,
      `Actualizado: ${new Date().toLocaleString('es-PE')}`,
      '==================================================',
      ''
    ];
    if (sorted.length === 0) {
      lines.push('(Sin gastos registrados en esta carpeta)');
    } else {
      sorted.forEach((e, idx) => {
        lines.push(`${idx + 1}. ${e.item}  —  ${formatMoney(e.amount)}`);
        let meta = `   Fecha: ${e.date}`;
        if (e.time) meta += ` ${e.time}`;
        if (e.note) meta += ` | Nota: ${e.note}`;
        lines.push(meta);
      });
      lines.push('', '--------------------------------------------------', `TOTAL ${cat.name.toUpperCase()}: ${formatMoney(total)}`);
    }
    return lines.join('\r\n');
  }

  function buildAllTxt() {
    const totalAll = state.expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
    const blocks = [
      '==================================================',
      '          MIS GASTOS — REPORTE POR CARPETAS       ',
      '==================================================',
      `Total general: ${formatMoney(totalAll)}`,
      `Cantidad de registros: ${state.expenses.length}`,
      `Exportado: ${new Date().toLocaleString('es-PE')}`,
      ''
    ];
    state.categories.forEach((cat) => {
      const items = state.expenses.filter((e) => e.categoryId === cat.id);
      if (items.length > 0) blocks.push(buildFolderTxt(cat, items), '', '');
    });
    if (state.expenses.length === 0) blocks.push('Aún no hay gastos registrados.');
    return blocks.join('\r\n');
  }

  function buildCsv(items) {
    const header = ['Fecha', 'Hora', 'Carpeta', 'Que_compraste', 'Monto', 'Moneda', 'Nota'];
    const esc = (v) => {
      const s = String(v ?? '').replace(/"/g, '""');
      return /[",\n\r]/.test(s) ? `"${s}"` : s;
    };
    const rows = [header.join(',')];
    items.forEach((e) => {
      const cat = getCategory(e.categoryId);
      rows.push([e.date || '', e.time || '', cat.name, e.item || '', Number(e.amount || 0).toFixed(2), state.currency, e.note || ''].map(esc).join(','));
    });
    return '\uFEFF' + rows.join('\r\n');
  }

  function buildJsonBackup() {
    return JSON.stringify({
      app: 'MisGastos',
      version: 2,
      exportedAt: new Date().toISOString(),
      currency: state.currency,
      categories: state.categories,
      expenses: state.expenses
    }, null, 2);
  }

  async function writeTextFileInDir(dirHandle, filename, content) {
    const fh = await dirHandle.getFileHandle(filename, { create: true });
    const writable = await fh.createWritable();
    await writable.write(content);
    await writable.close();
  }

  async function syncCategoryToLinkedFolder(catId) {
    if (!appDirHandle || dirPermissionState !== 'granted') return;
    try {
      const cat = getCategory(catId);
      const items = state.expenses.filter((e) => e.categoryId === catId);
      const subDir = await appDirHandle.getDirectoryHandle(sanitizeFolderName(cat.name), { create: true });
      await writeTextFileInDir(subDir, 'gastos.txt', buildFolderTxt(cat, items));
      await writeTextFileInDir(subDir, 'gastos.csv', buildCsv(items));
      await writeTextFileInDir(appDirHandle, 'resumen_completo.txt', buildAllTxt());
      await writeTextFileInDir(appDirHandle, 'todos_los_gastos.csv', buildCsv(state.expenses));
      await writeTextFileInDir(appDirHandle, 'respaldo_importable.json', buildJsonBackup());
    } catch (err) {
      console.warn('Error syncing category folder:', err);
    }
  }

  async function syncAllToLinkedFolder(createEmptyCategories) {
    if (!appDirHandle || dirPermissionState !== 'granted') return;
    try {
      for (const cat of state.categories) {
        const items = state.expenses.filter((e) => e.categoryId === cat.id);
        if (createEmptyCategories || items.length > 0) {
          const subDir = await appDirHandle.getDirectoryHandle(sanitizeFolderName(cat.name), { create: true });
          await writeTextFileInDir(subDir, 'gastos.txt', buildFolderTxt(cat, items));
          if (items.length > 0) {
            await writeTextFileInDir(subDir, 'gastos.csv', buildCsv(items));
          }
        }
      }
      await writeTextFileInDir(appDirHandle, 'resumen_completo.txt', buildAllTxt());
      await writeTextFileInDir(appDirHandle, 'todos_los_gastos.csv', buildCsv(state.expenses));
      await writeTextFileInDir(appDirHandle, 'respaldo_importable.json', buildJsonBackup());
      await writeTextFileInDir(
        appDirHandle,
        'LEEME.txt',
        'Carpeta creada automáticamente por MisGastos.\r\nCada subcarpeta guarda tus compras y precios en gastos.txt y gastos.csv.\r\nNo borres respaldo_importable.json si quieres restaurar tus datos luego.'
      );
    } catch (err) {
      console.warn('Error syncing all folders:', err);
    }
  }

  // ============== Pure-JS ZIP Generator (UTF-8 STORE) ==============
  const crcTable = (function () {
    const table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let j = 0; j < 8; j++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      table[i] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) crc = crcTable[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  function createZipBlob(fileEntries) {
    const encoder = new TextEncoder();
    const localParts = [];
    const centralParts = [];
    let offset = 0;
    const now = new Date();
    const dosTime = ((now.getHours() & 0x1F) << 11) | ((now.getMinutes() & 0x3F) << 5) | (Math.floor(now.getSeconds() / 2) & 0x1F);
    const dosDate = (((now.getFullYear() - 1980) & 0x7F) << 9) | (((now.getMonth() + 1) & 0x0F) << 5) | (now.getDate() & 0x1F);

    fileEntries.forEach((entry) => {
      const nameBytes = encoder.encode(entry.path);
      const dataBytes = encoder.encode(entry.content);
      const crc = crc32(dataBytes);
      const size = dataBytes.length;

      const lh = new ArrayBuffer(30 + nameBytes.length);
      const lv = new DataView(lh);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true);
      lv.setUint16(8, 0, true);
      lv.setUint16(10, dosTime, true);
      lv.setUint16(12, dosDate, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, size, true);
      lv.setUint32(22, size, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      new Uint8Array(lh, 30).set(nameBytes);
      localParts.push(new Uint8Array(lh), dataBytes);

      const ch = new ArrayBuffer(46 + nameBytes.length);
      const cv = new DataView(ch);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, dosTime, true);
      cv.setUint16(14, dosDate, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, size, true);
      cv.setUint32(24, size, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      new Uint8Array(ch, 46).set(nameBytes);
      centralParts.push(new Uint8Array(ch));

      offset += 30 + nameBytes.length + size;
    });

    const centralSize = centralParts.reduce((s, a) => s + a.length, 0);
    const eocd = new ArrayBuffer(22);
    const ev = new DataView(eocd);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, fileEntries.length, true);
    ev.setUint16(10, fileEntries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    return new Blob([...localParts, ...centralParts, new Uint8Array(eocd)], { type: 'application/zip' });
  }

  function buildAllFoldersZipEntries() {
    const entries = [];
    state.categories.forEach((cat) => {
      const items = state.expenses.filter((e) => e.categoryId === cat.id);
      if (items.length > 0) {
        const folder = sanitizeFolderName(cat.name);
        entries.push({ path: `MisGastos/${folder}/gastos.txt`, content: buildFolderTxt(cat, items) });
        entries.push({ path: `MisGastos/${folder}/gastos.csv`, content: buildCsv(items) });
      }
    });
    entries.push({ path: 'MisGastos/resumen_completo.txt', content: buildAllTxt() });
    entries.push({ path: 'MisGastos/todos_los_gastos.csv', content: buildCsv(state.expenses) });
    entries.push({ path: 'MisGastos/respaldo_importable.json', content: buildJsonBackup() });
    return entries;
  }

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 400);
  }

  function downloadFoldersZip() {
    const fname = `MisGastos_${todayISO()}.zip`;
    triggerDownload(createZipBlob(buildAllFoldersZipEntries()), fname);
    showToast(`Carpeta descargada: ${fname}`);
  }

  function downloadCsvAll() {
    triggerDownload(new Blob([buildCsv(state.expenses)], { type: 'text/csv;charset=utf-8' }), `MisGastos_${todayISO()}.csv`);
    showToast('Excel (.csv) guardado');
  }

  function downloadTxtAll() {
    triggerDownload(new Blob([buildAllTxt()], { type: 'text/plain;charset=utf-8' }), `MisGastos_${todayISO()}.txt`);
    showToast('Archivo de texto (.txt) guardado');
  }

  function downloadJsonBackup() {
    triggerDownload(new Blob([buildJsonBackup()], { type: 'application/json;charset=utf-8' }), `MisGastos_respaldo_${todayISO()}.json`);
    showToast('Respaldo (.json) guardado');
  }

  function downloadSingleFolder(catId, format) {
    const cat = getCategory(catId);
    const items = state.expenses.filter((e) => e.categoryId === catId);
    const slug = sanitizeFolderName(cat.name);
    if (format === 'csv') {
      triggerDownload(new Blob([buildCsv(items)], { type: 'text/csv;charset=utf-8' }), `${slug}_${todayISO()}.csv`);
    } else {
      triggerDownload(new Blob([buildFolderTxt(cat, items)], { type: 'text/plain;charset=utf-8' }), `${slug}_${todayISO()}.txt`);
    }
    showToast(`Guardado ${cat.name} (.${format})`);
  }

  async function shareBackupFile() {
    try {
      const blob = createZipBlob(buildAllFoldersZipEntries());
      const file = new File([blob], `MisGastos_${todayISO()}.zip`, { type: 'application/zip' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: 'MisGastos',
          text: `Mis gastos en carpetas (${state.expenses.length} registros).`,
          files: [file]
        });
        showToast('Archivo compartido');
      } else {
        downloadFoldersZip();
      }
    } catch (err) {
      if (err && err.name !== 'AbortError') downloadFoldersZip();
    }
  }

  // ============== Import ==============
  function handleFileImport(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const text = String(reader.result || '');
      try {
        if (file.name.toLowerCase().endsWith('.json')) {
          const data = JSON.parse(text);
          if (Array.isArray(data.expenses)) {
            if (Array.isArray(data.categories) && data.categories.length) state.categories = data.categories;
            if (data.currency) state.currency = data.currency;
            const existing = new Set(state.expenses.map((e) => e.id));
            let added = 0;
            data.expenses.forEach((e) => {
              if (!existing.has(e.id)) { state.expenses.push(e); added++; }
            });
            saveState();
            if (appDirHandle && dirPermissionState === 'granted') await syncAllToLinkedFolder(false);
            render();
            showToast(`Importados ${added} gastos`);
            return;
          }
        } else if (file.name.toLowerCase().endsWith('.csv')) {
          const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
          if (lines.length < 2) throw new Error('CSV vacío');
          let added = 0;
          for (let i = 1; i < lines.length; i++) {
            const cols = parseCsvLine(lines[i]);
            if (cols.length >= 5) {
              const [date, time, catName, item, amtStr, , note] = cols;
              const amount = parseFloat(String(amtStr).replace(',', '.'));
              if (!isNaN(amount) && amount > 0) {
                let cat = state.categories.find((c) => c.name.toLowerCase() === String(catName).trim().toLowerCase());
                if (!cat) {
                  cat = { id: 'cat_' + Date.now() + '_' + i, name: String(catName).trim() || 'Otros gastos', emoji: '📁', colorVar: '--c5', suggestions: [] };
                  state.categories.push(cat);
                }
                state.expenses.push({
                  id: 'imp_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
                  categoryId: cat.id,
                  item: String(item).trim() || cat.name,
                  amount,
                  date: date || todayISO(),
                  time: time || '',
                  note: note || '',
                  createdAt: Date.now()
                });
                added++;
              }
            }
          }
          saveState();
          if (appDirHandle && dirPermissionState === 'granted') await syncAllToLinkedFolder(false);
          render();
          showToast(`Importados ${added} gastos`);
          return;
        }
        showToast('Usa un archivo .json o .csv');
      } catch (e) {
        showToast('No se pudo leer el archivo');
      }
    };
    reader.readAsText(file, 'utf-8');
  }

  function parseCsvLine(line) {
    const res = [];
    let cur = '';
    let inQ = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQ && line[i + 1] === '"') { cur += '"'; i++; }
        else inQ = !inQ;
      } else if (ch === ',' && !inQ) { res.push(cur); cur = ''; }
      else cur += ch;
    }
    res.push(cur);
    return res;
  }

  function loadSampleData() {
    const today = todayISO();
    const d1 = new Date(); d1.setDate(d1.getDate() - 1);
    const yest = `${d1.getFullYear()}-${String(d1.getMonth() + 1).padStart(2, '0')}-${String(d1.getDate()).padStart(2, '0')}`;
    const d2 = new Date(); d2.setDate(d2.getDate() - 3);
    const prev = `${d2.getFullYear()}-${String(d2.getMonth() + 1).padStart(2, '0')}-${String(d2.getDate()).padStart(2, '0')}`;
    [
      { categoryId: 'transporte', item: 'Micro / Combi ida y vuelta', amount: 4.00, date: today, time: '08:20', note: 'Al trabajo' },
      { categoryId: 'comida', item: 'Almuerzo / Menú ejecutivo', amount: 15.00, date: today, time: '13:15', note: '' },
      { categoryId: 'comida', item: 'Café y pan con pollo', amount: 8.50, date: yest, time: '09:10', note: '' },
      { categoryId: 'mercado', item: 'Frutas y verduras', amount: 34.50, date: yest, time: '18:30', note: 'Mercado semanal' },
      { categoryId: 'transporte', item: 'Taxi / App', amount: 18.00, date: prev, time: '22:05', note: 'Regreso a casa' },
      { categoryId: 'servicios', item: 'Recarga celular', amount: 30.00, date: prev, time: '11:40', note: 'Plan mensual' },
      { categoryId: 'salud', item: 'Medicinas farmacia', amount: 22.80, date: prev, time: '16:10', note: '' },
      { categoryId: 'entretenimiento', item: 'Suscripción streaming', amount: 29.90, date: prev, time: '10:00', note: '' }
    ].forEach((s, i) => state.expenses.push({ id: 'demo_' + Date.now() + '_' + i, ...s, createdAt: Date.now() - i * 1000 }));
    saveState();
    if (appDirHandle && dirPermissionState === 'granted') syncAllToLinkedFolder(false);
    render();
    showToast('Se cargaron 8 gastos de ejemplo');
  }

  // ============== Chrome & Render ==============
  function updateChrome() {
    const todayTotal = state.expenses.filter((e) => e.date === todayISO()).reduce((s, e) => s + Number(e.amount || 0), 0);
    document.getElementById('header-subtitle').textContent = `Hoy: ${formatMoney(todayTotal)} · ${state.expenses.length} ${state.expenses.length === 1 ? 'gasto' : 'gastos'}`;
    document.querySelectorAll('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === activeTab));
    document.querySelectorAll('.mob-nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === activeTab));
    updateLinkedBanner();
  }

  function render() {
    updateChrome();
    const root = document.getElementById('main-content');
    if (activeTab === 'registrar') {
      root.innerHTML = renderRegistrar();
      bindRegistrarEvents();
    } else if (activeTab === 'carpetas') {
      root.innerHTML = renderCarpetas();
      bindCarpetasEvents();
    } else if (activeTab === 'resumen') {
      root.innerHTML = renderResumen();
      bindResumenEvents();
    } else {
      root.innerHTML = renderArchivos();
      bindArchivosEvents();
    }
  }

  function renderStepper(current) {
    const steps = [
      { n: 1, label: '¿En qué gastas?' },
      { n: 2, label: 'Monto' },
      { n: 3, label: 'Listo' }
    ];
    return `<div class="stepper">${steps.map((s, i) => `
      <div class="step ${i < 2 ? 'expand' : ''}">
        <div class="step-dot ${current === s.n ? 'active' : current > s.n ? 'done' : ''}">${current > s.n ? '✓' : s.n}</div>
        <span class="step-label ${current === s.n ? 'active' : ''}">${s.label}</span>
        ${i < 2 ? '<div class="step-line"></div>' : ''}
      </div>
    `).join('')}</div>`;
  }

  // Easy first-time Liquid Glass permission prompt to auto-create MisGastos/
  function renderEasySetupCard() {
    const supportsDir = 'showDirectoryPicker' in window;
    return `
      <div class="hero-glass fade-in stack" style="gap:16px">
        <div class="hero-orb-icon">📁</div>
        <div>
          <h2 class="hero-title">Tu carpeta automática MisGastos</h2>
          <p class="hero-sub">
            ${supportsDir
              ? 'Toca una vez para permitir acceso a una carpeta (por ejemplo <strong>Documentos</strong>). La app creará automáticamente <strong class="mono">MisGastos/</strong> con una subcarpeta para cada gasto.'
              : 'En tu teléfono, tus gastos se guardan automáticamente dentro de la app. Además puedes activar la descarga rápida en un toque para guardarlos en Archivos o Descargas.'}
          </p>
        </div>
        <div class="stack" style="gap:10px;max-width:340px;margin:0 auto;width:100%">
          ${supportsDir ? `
            <button id="btn-setup-allow" type="button" class="btn btn-primary btn-full">
              Permitir acceso y crear carpeta
            </button>
            <button id="btn-setup-skip" type="button" class="btn btn-outline btn-full" style="padding:11px 16px;font-size:13px">
              Continuar sin vincular por ahora
            </button>
          ` : `
            <div class="toggle-row" style="text-align:left">
              <div style="min-width:0">
                <div style="font-size:13px;font-weight:650">Guardar archivo al registrar</div>
                <div class="section-sub" style="margin:0">Descarga tu archivo actualizado al guardar</div>
              </div>
              <button id="btn-setup-autodl" type="button" class="switch ${state.autoDownloadTxt ? 'on' : ''}" aria-label="Auto-guardar archivo"></button>
            </div>
            <button id="btn-setup-start" type="button" class="btn btn-primary btn-full">
              Empezar a registrar gastos
            </button>
          `}
        </div>
      </div>`;
  }

  function renderRegistrar() {
    // Show one-tap setup welcome on first open only
    if (!state.setupDone && state.expenses.length === 0 && dirPermissionState !== 'granted') {
      return renderEasySetupCard();
    }

    if (regStep === 1) {
      return `
        <section class="fade-in">
          ${renderStepper(1)}
          <div class="row-between" style="margin-bottom:14px">
            <div>
              <h2 class="section-title">¿En qué vas a gastar?</h2>
              <p class="section-sub">Toca una categoría para guardar tu compra y precio.</p>
            </div>
            <button id="btn-new-cat" type="button" class="btn btn-secondary btn-sm">+ Carpeta</button>
          </div>
          <div class="cat-grid">
            ${state.categories.map((cat) => {
              const items = state.expenses.filter((e) => e.categoryId === cat.id);
              const sum = items.reduce((s, e) => s + Number(e.amount || 0), 0);
              return `
                <button type="button" class="cat-card" data-pick-cat="${escapeHtml(cat.id)}">
                  <div class="row-between" style="width:100%">
                    <div class="cat-badge">${escapeHtml(cat.emoji)}</div>
                    <span class="cat-meta tabular">${items.length > 0 ? items.length + ' reg.' : ''}</span>
                  </div>
                  <div style="min-width:0">
                    <div class="cat-name">${escapeHtml(cat.name)}</div>
                    <div class="cat-meta tabular">${formatMoney(sum)}</div>
                  </div>
                </button>`;
            }).join('')}
          </div>
          ${state.expenses.length === 0 ? `
            <div class="card row-between" style="margin-top:16px">
              <span class="section-sub" style="margin:0">¿Quieres probar cómo se ve con gastos?</span>
              <button id="btn-load-demo" type="button" class="btn-link">Cargar ejemplos</button>
            </div>` : ''}
        </section>`;
    }

    if (regStep === 2) {
      const cat = getCategory(selectedCatId);
      return `
        <section class="fade-in stack">
          ${renderStepper(2)}
          <div class="card row-between" style="padding:13px 16px">
            <div class="row grow" style="min-width:0">
              <div class="cat-badge">${escapeHtml(cat.emoji)}</div>
              <div style="min-width:0">
                <div class="section-sub mono" style="margin:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">MisGastos/${escapeHtml(sanitizeFolderName(cat.name))}</div>
                <div style="font-size:15px;font-weight:700">${escapeHtml(cat.name)}</div>
              </div>
            </div>
            <button id="btn-back-step1" type="button" class="btn btn-secondary btn-sm">← Cambiar</button>
          </div>

          <div class="card stack">
            <div>
              <label for="input-item" class="field-label">¿Qué compraste o pagaste?</label>
              <input id="input-item" class="input" type="text" value="${escapeHtml(draftItem)}" placeholder="Ej: ${escapeHtml((cat.suggestions && cat.suggestions[0]) || 'Describe tu gasto')}" />
              ${(cat.suggestions || []).length ? `
                <div class="chips">${cat.suggestions.map((s) => `
                  <button type="button" data-suggest="${escapeHtml(s)}" class="chip ${draftItem.trim().toLowerCase() === s.toLowerCase() ? 'active' : ''}">${escapeHtml(s)}</button>
                `).join('')}</div>` : ''}
            </div>

            <div>
              <div class="row-between" style="margin-bottom:6px">
                <label for="input-amount" class="field-label" style="margin:0">¿Cuánto costó?</label>
                <button id="btn-toggle-keypad" type="button" class="btn-link">${useKeypad ? 'Teclado normal' : 'Teclado numérico'}</button>
              </div>
              <div class="amount-wrap">
                <span class="amount-symbol">${escapeHtml(getCurrencySymbol())}</span>
                <input id="input-amount" class="amount-input tabular" type="number" inputmode="decimal" step="0.01" min="0" value="${escapeHtml(draftAmount)}" placeholder="0.00" />
              </div>
              <div class="chips" style="align-items:center">
                ${[2, 5, 10, 20, 50, 100].map((n) => `<button type="button" class="quick-amt tabular" data-add-amt="${n}">+${n}</button>`).join('')}
                <button id="btn-clear-amt" type="button" class="btn-link" style="margin-left:auto;color:var(--text-muted)">Limpiar</button>
              </div>
              ${useKeypad ? `
                <div class="keypad">
                  ${['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', '⌫'].map((k) => `<button type="button" class="tabular" data-key="${k}">${k}</button>`).join('')}
                </div>` : ''}
            </div>

            <div class="two-col">
              <div>
                <label for="input-date" class="field-label-muted">Fecha</label>
                <input id="input-date" class="input" type="date" value="${escapeHtml(draftDate)}" />
              </div>
              <div>
                <label for="input-note" class="field-label-muted">Nota (opcional)</label>
                <input id="input-note" class="input" type="text" value="${escapeHtml(draftNote)}" placeholder="Lugar o detalle" />
              </div>
            </div>

            <div id="reg-error" class="error-text hidden"></div>
            <button id="btn-save-expense" type="button" class="btn btn-primary btn-full">Guardar en «${escapeHtml(cat.name)}»</button>
          </div>
        </section>`;
    }

    const e = lastSavedExpense;
    const cat = getCategory(e.categoryId);
    const catItems = state.expenses.filter((x) => x.categoryId === cat.id);
    const catSum = catItems.reduce((s, x) => s + Number(x.amount || 0), 0);
    return `
      <section class="fade-in">
        ${renderStepper(3)}
        <div class="card" style="text-align:center">
          <div class="receipt-check">✓</div>
          <h2 class="section-title">¡Guardado en su carpeta!</h2>
          <p class="section-sub">
            ${dirPermissionState === 'granted' && appDirHandle
              ? 'Escrito automáticamente en tu carpeta MisGastos/.'
              : state.autoDownloadTxt
                ? 'Se descargó el archivo actualizado en tu teléfono.'
                : 'Guardado en tu dispositivo. Toca abajo si quieres descargar el archivo.'}
          </p>
          <div class="receipt-box">
            <div class="section-sub mono" style="margin:0 0 8px">📁 MisGastos/${escapeHtml(sanitizeFolderName(cat.name))}/gastos.txt</div>
            <div class="row-between" style="padding:10px 0;border-top:1px solid var(--glass-border);border-bottom:1px solid var(--glass-border)">
              <div style="min-width:0">
                <div style="font-size:15px;font-weight:700">${escapeHtml(cat.emoji)} ${escapeHtml(e.item)}</div>
                <div class="section-sub">${formatDateHuman(e.date)}${e.time ? ' · ' + e.time : ''}${e.note ? ' · ' + escapeHtml(e.note) : ''}</div>
              </div>
              <div style="font-size:20px;font-weight:750" class="tabular">${formatMoney(e.amount)}</div>
            </div>
            <div class="row-between" style="margin-top:8px;font-size:12px">
              <span style="color:var(--text-muted)">Total en «${escapeHtml(cat.name)}» (${catItems.length} reg.)</span>
              <strong class="tabular">${formatMoney(catSum)}</strong>
            </div>
          </div>
          <div class="two-col" style="margin-top:16px">
            <button id="btn-add-another" type="button" class="btn btn-primary">+ Registrar otro</button>
            <button id="btn-view-saved-folder" type="button" class="btn btn-secondary">Ver «${escapeHtml(cat.name)}»</button>
          </div>
          <button id="btn-download-just-saved" type="button" class="btn-link" style="margin-top:14px">
            Guardar archivo .txt de «${escapeHtml(cat.name)}» en mi teléfono
          </button>
        </div>
      </section>`;
  }

  function bindRegistrarEvents() {
    // First-time setup card
    const btnAllow = document.getElementById('btn-setup-allow');
    if (btnAllow) btnAllow.addEventListener('click', requestFolderAccessAndCreate);
    const btnSkip = document.getElementById('btn-setup-skip');
    if (btnSkip) btnSkip.addEventListener('click', () => { state.setupDone = true; saveState(); render(); });
    const btnAutoDl = document.getElementById('btn-setup-autodl');
    if (btnAutoDl) btnAutoDl.addEventListener('click', () => { state.autoDownloadTxt = !state.autoDownloadTxt; saveState(); render(); });
    const btnStart = document.getElementById('btn-setup-start');
    if (btnStart) btnStart.addEventListener('click', () => { state.setupDone = true; saveState(); render(); });

    document.querySelectorAll('[data-pick-cat]').forEach((b) => b.addEventListener('click', () => {
      selectedCatId = b.dataset.pickCat;
      draftItem = ''; draftAmount = ''; draftNote = ''; draftDate = todayISO();
      regStep = 2; render();
      setTimeout(() => { const el = document.getElementById('input-item'); if (el) el.focus(); }, 60);
    }));
    const nCat = document.getElementById('btn-new-cat'); if (nCat) nCat.addEventListener('click', openNewCategoryModal);
    const demo = document.getElementById('btn-load-demo'); if (demo) demo.addEventListener('click', loadSampleData);
    const back = document.getElementById('btn-back-step1'); if (back) back.addEventListener('click', () => { regStep = 1; render(); });
    const iItem = document.getElementById('input-item'); if (iItem) iItem.addEventListener('input', (e) => { draftItem = e.target.value; });
    const iAmt = document.getElementById('input-amount');
    if (iAmt) {
      iAmt.addEventListener('input', (e) => { draftAmount = e.target.value; });
      iAmt.addEventListener('keydown', (e) => { if (e.key === 'Enter') handleSaveExpense(); });
    }
    const iDate = document.getElementById('input-date'); if (iDate) iDate.addEventListener('change', (e) => { draftDate = e.target.value; });
    const iNote = document.getElementById('input-note'); if (iNote) iNote.addEventListener('input', (e) => { draftNote = e.target.value; });
    document.querySelectorAll('[data-suggest]').forEach((b) => b.addEventListener('click', () => {
      draftItem = b.dataset.suggest;
      render();
      setTimeout(() => { const a = document.getElementById('input-amount'); if (a && !useKeypad) a.focus(); }, 30);
    }));
    document.querySelectorAll('[data-add-amt]').forEach((b) => b.addEventListener('click', () => {
      draftAmount = ((parseFloat(draftAmount) || 0) + parseFloat(b.dataset.addAmt)).toFixed(2).replace(/\.00$/, '');
      const a = document.getElementById('input-amount'); if (a) a.value = draftAmount;
    }));
    const clr = document.getElementById('btn-clear-amt');
    if (clr) clr.addEventListener('click', () => { draftAmount = ''; const a = document.getElementById('input-amount'); if (a) a.value = ''; });
    const tkp = document.getElementById('btn-toggle-keypad');
    if (tkp) tkp.addEventListener('click', () => { useKeypad = !useKeypad; render(); });
    document.querySelectorAll('[data-key]').forEach((b) => b.addEventListener('click', () => {
      const k = b.dataset.key;
      let cur = String(draftAmount || '');
      if (k === '⌫') cur = cur.slice(0, -1);
      else if (k === '.') { if (!cur.includes('.')) cur = (cur || '0') + '.'; }
      else { if (cur.includes('.') && cur.split('.')[1].length >= 2) return; cur = cur === '0' ? k : cur + k; }
      draftAmount = cur;
      const a = document.getElementById('input-amount'); if (a) a.value = draftAmount;
    }));
    const save = document.getElementById('btn-save-expense'); if (save) save.addEventListener('click', handleSaveExpense);
    const another = document.getElementById('btn-add-another'); if (another) another.addEventListener('click', () => { regStep = 1; render(); });
    const vFolder = document.getElementById('btn-view-saved-folder');
    if (vFolder) vFolder.addEventListener('click', () => { activeTab = 'carpetas'; openFolderId = lastSavedExpense ? lastSavedExpense.categoryId : null; render(); });
    const dl = document.getElementById('btn-download-just-saved');
    if (dl) dl.addEventListener('click', () => { if (lastSavedExpense) downloadSingleFolder(lastSavedExpense.categoryId, 'txt'); });
  }

  async function handleSaveExpense() {
    const errEl = document.getElementById('reg-error');
    const amount = parseFloat(String(draftAmount).replace(',', '.'));
    const cat = getCategory(selectedCatId);
    const item = draftItem.trim() || cat.name;
    if (isNaN(amount) || amount <= 0) {
      if (errEl) { errEl.textContent = 'Ingresa un monto mayor a 0.'; errEl.classList.remove('hidden'); }
      const a = document.getElementById('input-amount'); if (a) a.focus();
      return;
    }
    const now = new Date();
    const expense = {
      id: 'g_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      categoryId: selectedCatId,
      item,
      amount: Math.round(amount * 100) / 100,
      date: draftDate || todayISO(),
      time: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
      note: draftNote.trim(),
      createdAt: Date.now()
    };
    state.expenses.unshift(expense);
    saveState();

    if (appDirHandle && dirPermissionState === 'granted') {
      await syncCategoryToLinkedFolder(expense.categoryId);
    } else if (state.autoDownloadTxt) {
      downloadSingleFolder(expense.categoryId, 'txt');
    }

    lastSavedExpense = expense;
    regStep = 3;
    render();
    showToast(`Guardado en ${cat.name}: ${formatMoney(expense.amount)}`);
  }

  function renderCarpetas() {
    if (openFolderId) {
      const cat = getCategory(openFolderId);
      const items = state.expenses.filter((e) => e.categoryId === openFolderId).sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || 0) - (a.createdAt || 0));
      const sum = items.reduce((s, e) => s + Number(e.amount || 0), 0);
      return `
        <section class="fade-in stack">
          <div class="row-between">
            <button id="btn-close-folder" type="button" class="btn btn-secondary btn-sm">← Carpetas</button>
            <div class="row">
              <button id="btn-add-in-folder" type="button" class="btn btn-primary btn-sm">+ Agregar</button>
              <button id="btn-dl-folder-txt" type="button" class="btn btn-outline btn-sm">.txt</button>
              <button id="btn-dl-folder-csv" type="button" class="btn btn-outline btn-sm">.csv</button>
            </div>
          </div>
          <div class="card row-between">
            <div class="row grow" style="min-width:0">
              <div class="cat-badge">${escapeHtml(cat.emoji)}</div>
              <div style="min-width:0">
                <div class="section-sub mono" style="margin:0;overflow:hidden;text-overflow:ellipsis">MisGastos/${escapeHtml(sanitizeFolderName(cat.name))}/gastos.txt</div>
                <h2 class="section-title" style="font-size:17px">${escapeHtml(cat.name)}</h2>
              </div>
            </div>
            <div style="text-align:right">
              <div style="font-size:19px;font-weight:750" class="tabular">${formatMoney(sum)}</div>
              <div class="section-sub">${items.length} ${items.length === 1 ? 'compra' : 'compras'}</div>
            </div>
          </div>
          <div class="list-card">
            <div class="list-header"><span>Compras guardadas</span><span style="color:var(--text-muted);font-weight:400">Compra + precio</span></div>
            ${items.length === 0 ? '<div style="padding:26px;text-align:center;font-size:12px;color:var(--text-muted)">Aún no hay gastos en esta carpeta.</div>' : items.map((e) => `
              <div class="list-item">
                <div class="grow" style="min-width:0">
                  <div class="list-title">${escapeHtml(e.item)}</div>
                  <div class="list-sub">${formatDateHuman(e.date)}${e.time ? ' · ' + e.time : ''}${e.note ? ' · ' + escapeHtml(e.note) : ''}</div>
                </div>
                <div class="row">
                  <strong class="tabular" style="font-size:14px">${formatMoney(e.amount)}</strong>
                  <button type="button" class="icon-btn" data-del-id="${escapeHtml(e.id)}" title="Eliminar">🗑</button>
                </div>
              </div>`).join('')}
          </div>
          <details class="list-card">
            <summary style="padding:12px 16px;font-size:12px;font-weight:650;cursor:pointer">📄 Vista previa de gastos.txt</summary>
            <pre class="preview-pre mono">${escapeHtml(buildFolderTxt(cat, items))}</pre>
          </details>
        </section>`;
    }

    const totalAll = state.expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
    return `
      <section class="fade-in stack">
        <div class="row-between">
          <div>
            <h2 class="section-title">Tus carpetas</h2>
            <p class="section-sub">Total en MisGastos/: <strong style="color:var(--text)" class="tabular">${formatMoney(totalAll)}</strong></p>
          </div>
          <div class="row">
            <button id="btn-new-cat-2" type="button" class="btn btn-secondary btn-sm">+ Carpeta</button>
            <button id="btn-zip-folders" type="button" class="btn btn-primary btn-sm">Descargar .ZIP</button>
          </div>
        </div>
        <div class="folder-grid">
          ${state.categories.map((cat) => {
            const items = state.expenses.filter((e) => e.categoryId === cat.id);
            const sum = items.reduce((s, e) => s + Number(e.amount || 0), 0);
            const pct = totalAll > 0 ? Math.round((sum / totalAll) * 100) : 0;
            return `
              <button type="button" class="cat-card" data-open-folder="${escapeHtml(cat.id)}">
                <div class="row-between" style="width:100%">
                  <div class="row grow" style="min-width:0">
                    <div class="cat-badge">${escapeHtml(cat.emoji)}</div>
                    <div style="min-width:0">
                      <div class="cat-name">${escapeHtml(cat.name)}</div>
                      <div class="cat-meta mono">/${escapeHtml(sanitizeFolderName(cat.name))}/</div>
                    </div>
                  </div>
                  <span class="cat-meta tabular">${items.length}</span>
                </div>
                <div class="row-between" style="width:100%">
                  <strong class="tabular" style="font-size:17px">${formatMoney(sum)}</strong>
                  <span class="cat-meta tabular">${pct}%</span>
                </div>
                <div class="bar-bg"><div class="bar-fill" style="width:${pct}%;background:var(${cat.colorVar || '--c1'})"></div></div>
              </button>`;
          }).join('')}
        </div>
      </section>`;
  }

  function bindCarpetasEvents() {
    document.querySelectorAll('[data-open-folder]').forEach((b) => b.addEventListener('click', () => { openFolderId = b.dataset.openFolder; render(); }));
    const close = document.getElementById('btn-close-folder'); if (close) close.addEventListener('click', () => { openFolderId = null; render(); });
    const addIn = document.getElementById('btn-add-in-folder');
    if (addIn) addIn.addEventListener('click', () => { selectedCatId = openFolderId; draftItem = ''; draftAmount = ''; draftNote = ''; draftDate = todayISO(); activeTab = 'registrar'; regStep = 2; render(); });
    const txt = document.getElementById('btn-dl-folder-txt'); if (txt) txt.addEventListener('click', () => downloadSingleFolder(openFolderId, 'txt'));
    const csv = document.getElementById('btn-dl-folder-csv'); if (csv) csv.addEventListener('click', () => downloadSingleFolder(openFolderId, 'csv'));
    const zip = document.getElementById('btn-zip-folders'); if (zip) zip.addEventListener('click', downloadFoldersZip);
    const nc = document.getElementById('btn-new-cat-2'); if (nc) nc.addEventListener('click', openNewCategoryModal);
    document.querySelectorAll('[data-del-id]').forEach((b) => b.addEventListener('click', async () => {
      const target = state.expenses.find((x) => x.id === b.dataset.delId);
      state.expenses = state.expenses.filter((x) => x.id !== b.dataset.delId);
      saveState();
      if (appDirHandle && dirPermissionState === 'granted' && target) await syncCategoryToLinkedFolder(target.categoryId);
      render();
      showToast('Gasto eliminado');
    }));
  }

  function renderResumen() {
    const monthSet = new Set([currentMonthISO()]);
    state.expenses.forEach((e) => { if (e.date && e.date.length >= 7) monthSet.add(e.date.slice(0, 7)); });
    const months = ['all', ...Array.from(monthSet).sort().reverse()];
    const filtered = summaryMonth === 'all' ? state.expenses : state.expenses.filter((e) => (e.date || '').startsWith(summaryMonth));
    const total = filtered.reduce((s, e) => s + Number(e.amount || 0), 0);
    const todaySum = state.expenses.filter((e) => e.date === todayISO()).reduce((s, e) => s + Number(e.amount || 0), 0);
    const byCat = state.categories.map((cat) => ({ cat, sum: filtered.filter((e) => e.categoryId === cat.id).reduce((s, e) => s + Number(e.amount || 0), 0) })).filter((x) => x.sum > 0).sort((a, b) => b.sum - a.sum);
    const top = byCat[0];
    const maxSum = top ? top.sum : 1;
    const recent = [...filtered].sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 8);

    return `
      <section class="fade-in stack">
        <div class="row-between">
          <h2 class="section-title">Resumen</h2>
          <select id="select-month" class="select" style="width:auto;padding:7px 12px;font-size:12px;border-radius:999px">
            ${months.map((m) => `<option value="${m}" ${m === summaryMonth ? 'selected' : ''}>${escapeHtml(formatMonthHuman(m))}</option>`).join('')}
          </select>
        </div>
        <div class="kpi-grid">
          <div class="card"><div class="section-sub">${summaryMonth === 'all' ? 'Acumulado' : 'Este mes'}</div><div style="font-size:19px;font-weight:750;margin-top:4px" class="tabular">${formatMoney(total)}</div></div>
          <div class="card"><div class="section-sub">Hoy</div><div style="font-size:19px;font-weight:750;margin-top:4px" class="tabular">${formatMoney(todaySum)}</div></div>
          <div class="card kpi-span"><div class="section-sub">Mayor gasto</div><div style="font-size:15px;font-weight:700;margin-top:6px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${top ? `${escapeHtml(top.cat.emoji)} ${escapeHtml(top.cat.name)}` : '—'}</div></div>
        </div>
        <div class="card stack">
          <h3 style="margin:0;font-size:14px">Distribución por carpeta</h3>
          ${byCat.length === 0 ? `<div style="padding:20px;text-align:center"><p class="section-sub">Sin gastos en este período.</p>${state.expenses.length === 0 ? '<button id="btn-demo-resumen" type="button" class="btn-link" style="margin-top:8px">Cargar ejemplos</button>' : ''}</div>`
          : byCat.map(({ cat, sum }) => `
            <div>
              <div class="row-between" style="font-size:12px;margin-bottom:5px">
                <span>${escapeHtml(cat.emoji)} ${escapeHtml(cat.name)}</span>
                <span class="tabular"><strong>${formatMoney(sum)}</strong> <span style="color:var(--text-muted)">(${total > 0 ? Math.round((sum / total) * 100) : 0}%)</span></span>
              </div>
              <div class="bar-bg"><div class="bar-fill" style="width:${Math.max(5, Math.round((sum / maxSum) * 100))}%;background:var(${cat.colorVar || '--c1'})"></div></div>
            </div>`).join('')}
        </div>
        ${recent.length ? `
          <div class="list-card">
            <div class="list-header"><span>Últimos movimientos</span></div>
            ${recent.map((e) => {
              const cat = getCategory(e.categoryId);
              return `
                <div class="list-item">
                  <div class="row grow" style="min-width:0">
                    <div class="cat-badge" style="width:36px;height:36px;font-size:18px;border-radius:12px">${escapeHtml(cat.emoji)}</div>
                    <div style="min-width:0">
                      <div class="list-title">${escapeHtml(e.item)}</div>
                      <div class="list-sub">${escapeHtml(cat.name)} · ${formatDateHuman(e.date)}</div>
                    </div>
                  </div>
                  <strong class="tabular" style="font-size:14px">${formatMoney(e.amount)}</strong>
                </div>`;
            }).join('')}
          </div>` : ''}
      </section>`;
  }

  function bindResumenEvents() {
    const s = document.getElementById('select-month'); if (s) s.addEventListener('change', (e) => { summaryMonth = e.target.value; render(); });
    const d = document.getElementById('btn-demo-resumen'); if (d) d.addEventListener('click', loadSampleData);
  }

  function renderArchivos() {
    const supportsDir = 'showDirectoryPicker' in window;
    return `
      <section class="fade-in stack">
        <div>
          <h2 class="section-title">Archivos y carpeta</h2>
          <p class="section-sub">Conecta una carpeta automática para que todo se guarde solo.</p>
        </div>

        <!-- Automatic Folder Card -->
        <div class="card stack">
          <div class="row-between">
            <h3 style="margin:0;font-size:15px">📁 Carpeta automática <span class="mono">MisGastos/</span></h3>
            ${dirPermissionState === 'granted' ? '<span style="font-size:12px;color:var(--success);font-weight:700">● Conectada</span>' : ''}
          </div>
          <p class="section-sub" style="margin:0;line-height:1.5">
            ${dirPermissionState === 'granted' && appDirHandle
              ? `Todo lo que registras se guarda solo dentro de <strong class="mono">MisGastos/</strong> en carpetas por categoría (<span class="mono">Transporte/gastos.txt</span>, <span class="mono">Comida/gastos.txt</span>, etc.).`
              : supportsDir
                ? 'Toca el botón, elige dónde guardarla (ej. Documentos) y la app creará automáticamente la carpeta <strong>MisGastos/</strong> con todas tus subcarpetas.'
                : 'En este navegador móvil no se permite acceso directo a carpetas, pero puedes activar la descarga rápida o bajar el archivo .ZIP con todas tus carpetas.'}
          </p>
          ${dirPermissionState === 'granted' && appDirHandle ? `
            <div class="two-col">
              <button id="btn-sync-now" type="button" class="btn btn-primary btn-sm">Actualizar carpeta ahora</button>
              <button id="btn-unlink-folder" type="button" class="btn btn-outline btn-sm">Desvincular carpeta</button>
            </div>
          ` : dirPermissionState === 'prompt' && baseDirHandle ? `
            <div class="two-col">
              <button id="btn-reconnect-now" type="button" class="btn btn-primary btn-sm">Reconectar MisGastos/</button>
              <button id="btn-unlink-folder" type="button" class="btn btn-outline btn-sm">Elegir otra</button>
            </div>
          ` : supportsDir ? `
            <button id="btn-link-folder" type="button" class="btn btn-primary btn-full">Permitir acceso y crear carpeta</button>
          ` : ''}
          <div class="toggle-row">
            <div style="min-width:0">
              <div style="font-size:13px;font-weight:650">Auto-descargar al registrar</div>
              <div class="section-sub" style="margin:0">Baja el archivo .txt de la categoría cada vez que guardas</div>
            </div>
            <button id="btn-toggle-autodl" type="button" class="switch ${state.autoDownloadTxt ? 'on' : ''}" aria-label="Auto-descargar archivo"></button>
          </div>
        </div>

        <!-- Export Card -->
        <div class="card stack">
          <div class="row-between"><h3 style="margin:0;font-size:14px">Descargar o compartir</h3><span class="section-sub tabular">${state.expenses.length} registros</span></div>
          <button id="btn-export-zip" type="button" class="btn btn-secondary btn-full">📦 Descargar carpeta completa (.ZIP)</button>
          <div class="three-col">
            <button id="btn-export-txt" type="button" class="btn btn-outline btn-sm">📄 .txt</button>
            <button id="btn-export-csv" type="button" class="btn btn-outline btn-sm">📊 Excel .csv</button>
            <button id="btn-export-json" type="button" class="btn btn-outline btn-sm">💾 Respaldo</button>
          </div>
          <button id="btn-share-zip" type="button" class="btn btn-outline btn-sm">↗ Compartir / Guardar en Drive o Archivos</button>
        </div>

        <!-- Preferences -->
        <div class="card stack">
          <div class="two-col">
            <div>
              <label for="select-currency" class="field-label-muted">Moneda</label>
              <select id="select-currency" class="select">${CURRENCIES.map((c) => `<option value="${c.code}" ${c.code === state.currency ? 'selected' : ''}>${escapeHtml(c.label)}</option>`).join('')}</select>
            </div>
            <div style="display:flex;align-items:flex-end">
              <button id="btn-import-file" type="button" class="btn btn-outline" style="width:100%">📂 Importar archivo</button>
            </div>
          </div>
          <div class="row-between" style="padding-top:10px;border-top:1px solid var(--glass-border)">
            <button id="btn-load-demo-2" type="button" class="btn-link">Cargar ejemplos</button>
            <button id="btn-clear-all" type="button" class="btn-link btn-link-danger">Borrar todo</button>
          </div>
        </div>
      </section>`;
  }

  function bindArchivosEvents() {
    const bl = document.getElementById('btn-link-folder'); if (bl) bl.addEventListener('click', requestFolderAccessAndCreate);
    const br = document.getElementById('btn-reconnect-now'); if (br) br.addEventListener('click', requestReconnectFolder);
    const bu = document.getElementById('btn-unlink-folder'); if (bu) bu.addEventListener('click', unlinkFolder);
    const bs = document.getElementById('btn-sync-now'); if (bs) bs.addEventListener('click', async () => { await syncAllToLinkedFolder(true); showToast('Carpeta MisGastos actualizada'); });
    const ta = document.getElementById('btn-toggle-autodl'); if (ta) ta.addEventListener('click', () => { state.autoDownloadTxt = !state.autoDownloadTxt; saveState(); render(); showToast(state.autoDownloadTxt ? 'Auto-descarga activada' : 'Auto-descarga desactivada'); });

    document.getElementById('btn-export-zip').addEventListener('click', downloadFoldersZip);
    document.getElementById('btn-export-txt').addEventListener('click', downloadTxtAll);
    document.getElementById('btn-export-csv').addEventListener('click', downloadCsvAll);
    document.getElementById('btn-export-json').addEventListener('click', downloadJsonBackup);
    document.getElementById('btn-share-zip').addEventListener('click', shareBackupFile);
    document.getElementById('select-currency').addEventListener('change', (e) => { state.currency = e.target.value; saveState(); render(); showToast(`Moneda: ${state.currency}`); });
    document.getElementById('btn-import-file').addEventListener('click', () => document.getElementById('file-import-input').click());
    document.getElementById('btn-load-demo-2').addEventListener('click', loadSampleData);
    document.getElementById('btn-clear-all').addEventListener('click', openConfirmClearModal);
  }

  function openModal(html) {
    document.getElementById('modal-panel').innerHTML = html;
    document.getElementById('modal-root').classList.remove('hidden');
  }
  function closeModal() { document.getElementById('modal-root').classList.add('hidden'); }

  function openNewCategoryModal() {
    let pickedEmoji = '📁';
    openModal(`
      <div class="stack">
        <div class="row-between"><h3 style="margin:0;font-size:17px">Nueva carpeta</h3><button id="modal-close" type="button" class="icon-btn">✕</button></div>
        <div><label for="new-cat-name" class="field-label">Nombre</label><input id="new-cat-name" class="input" type="text" placeholder="Ej: Gimnasio, Café, Viajes..." /></div>
        <div><div class="field-label">Icono</div><div class="chips" style="margin-top:0">${EMOJI_CHOICES.map((em, i) => `<button type="button" data-emoji="${em}" class="emoji-btn ${i === 0 ? 'active' : ''}">${em}</button>`).join('')}</div></div>
        <button id="btn-create-cat" type="button" class="btn btn-primary btn-full">Crear carpeta</button>
      </div>`);
    document.getElementById('modal-close').addEventListener('click', closeModal);
    document.querySelectorAll('[data-emoji]').forEach((b) => b.addEventListener('click', () => {
      pickedEmoji = b.dataset.emoji;
      document.querySelectorAll('[data-emoji]').forEach((x) => x.classList.toggle('active', x === b));
    }));
    document.getElementById('btn-create-cat').addEventListener('click', async () => {
      const name = document.getElementById('new-cat-name').value.trim();
      if (!name) return;
      const newCat = { id: 'cat_' + Date.now(), name, emoji: pickedEmoji, colorVar: `--c${(state.categories.length % 6) + 1}`, suggestions: [] };
      state.categories.push(newCat);
      saveState();
      if (appDirHandle && dirPermissionState === 'granted') await syncCategoryToLinkedFolder(newCat.id);
      closeModal(); render(); showToast(`Carpeta «${name}» creada`);
    });
    setTimeout(() => document.getElementById('new-cat-name').focus(), 50);
  }

  function openConfirmClearModal() {
    openModal(`
      <div class="stack">
        <h3 style="margin:0;font-size:17px">¿Borrar todos los gastos?</h3>
        <p class="section-sub" style="margin:0">Se eliminarán los ${state.expenses.length} registros guardados.</p>
        <div class="two-col">
          <button id="modal-cancel" type="button" class="btn btn-secondary">Cancelar</button>
          <button id="modal-confirm-del" type="button" class="btn btn-danger">Sí, borrar</button>
        </div>
      </div>`);
    document.getElementById('modal-cancel').addEventListener('click', closeModal);
    document.getElementById('modal-confirm-del').addEventListener('click', async () => {
      state.expenses = [];
      saveState();
      if (appDirHandle && dirPermissionState === 'granted') await syncAllToLinkedFolder(false);
      closeModal(); render(); showToast('Todos los gastos fueron borrados');
    });
  }

  document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => {
    activeTab = b.dataset.tab;
    if (activeTab === 'registrar' && regStep === 3) regStep = 1;
    if (activeTab !== 'carpetas') openFolderId = null;
    render();
  }));
  document.getElementById('btn-quick-save').addEventListener('click', () => { activeTab = 'archivos'; render(); });
  document.getElementById('modal-backdrop').addEventListener('click', closeModal);
  document.getElementById('file-import-input').addEventListener('change', (e) => { if (e.target.files && e.target.files[0]) handleFileImport(e.target.files[0]); e.target.value = ''; });

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  // Initial render + check for previously granted folder handle in IndexedDB
  render();
  restoreSavedFolder();
})();
