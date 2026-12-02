import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/* ================= Utilidades ================= */
const $  = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => crypto.randomUUID();
const fmtM2 = mm2 => (mm2 / 1e6).toFixed(3);
const money = (v, sym = '$') =>
  `${sym} ${Number(v || 0).toLocaleString('es-AR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`;
const blobToDataURL = blob => new Promise(r => {
  const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(blob);
});

/* ================= IndexedDB ================= */
let db;
function openDB(){
  return new Promise((res, rej) => {
    const rq = indexedDB.open('carpinteria', 1);
    rq.onupgradeneeded = e => {
      const d = e.target.result;
      d.createObjectStore('projects', {keyPath: 'id'});
      d.createObjectStore('blobs',    {keyPath: 'id'});
      d.createObjectStore('config',   {keyPath: 'key'});
    };
    rq.onsuccess = () => { db = rq.result; res(db); };
    rq.onerror   = () => rej(rq.error);
  });
}
const store = (s, m = 'readonly') => db.transaction(s, m).objectStore(s);
const idb = {
  get: (s, k)    => new Promise(r => { const q = store(s).get(k); q.onsuccess = () => r(q.result); }),
  put: (s, v)    => new Promise(r => { const q = store(s, 'readwrite').put(v); q.onsuccess = () => r(q.result); }),
  del: (s, k)    => new Promise(r => { const q = store(s, 'readwrite').delete(k); q.onsuccess = () => r(); }),
  all: (s)       => new Promise(r => { const q = store(s).getAll(); q.onsuccess = () => r(q.result || []); })
};

/* ================= Estado ================= */
let current = null;
let cfg = {moneda: '$', iva: 21};

async function saveProject(){
  if (!current) return;
  current.updated = Date.now();
  await idb.put('projects', current);
  renderProjects();
  updateCurrentLabel();
}

/* ================= CSV (formato "Generar informe" de SketchUp) ================= */
function splitCSVLine(line){
  const out = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++){
    const ch = line[i];
    if (ch === '"'){ if (q && line[i+1] === '"'){ cur += '"'; i++; } else q = !q; }
    else if (ch === ';' && !q){ out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out.map(s => s.trim());
}
const mm = s => { const n = parseFloat(String(s).replace(',', '.')); return isNaN(n) ? null : n; };

function parseSketchUpCSV(text){
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim());
  if (lines.length < 2) return [];
  return lines.slice(1).map(line => {
    const c = splitCSVLine(line);
    return {
      cantidad:    parseInt(c[0]) || 1,
      longitud:    mm(c[1]),
      anchura:     mm(c[2]),
      designacion: c[3] || '',
      grosor:      mm(c[4]),
      material:    c[5] || ''
    };
  });
}

async function importCSVFile(file){
  if (!current) return alert('Creá o abrí un proyecto primero.');
  const piezas = parseSketchUpCSV(await file.text());
  if (!piezas.length) return alert('No se encontraron piezas en el CSV.');
  current.piezas = piezas;
  await saveProject();
  renderPieces();
  alert(`Se importaron ${piezas.length} líneas de corte.`);
}

async function importModelFile(file){
  if (!current) return alert('Creá o abrí un proyecto primero.');
  const id = uid();
  await idb.put('blobs', {id, blob: file, name: file.name});
  current.modeloBlobId = id;
  current.modeloName = file.name;
  await saveProject();
  switchTab('vista3d');
  showModel3D();
}

/* ================= Proyectos ================= */
async function renderProjects(){
  const list = (await idb.all('projects')).sort((a, b) => b.updated - a.updated);
  $('#project-list').innerHTML = list.map(p => `
    <div class="card ${current && p.id === current.id ? 'active' : ''}">
      <h3>${esc(p.nombre)}</h3>
      <p>${esc(p.cliente || 'Sin cliente')} · ${p.piezas?.length || 0} líneas de corte
         · ${new Date(p.updated).toLocaleDateString('es-AR')}</p>
      <div class="card-actions">
        <button data-open="${p.id}">Abrir</button>
        <button data-del="${p.id}" class="danger">Eliminar</button>
      </div>
    </div>`).join('') || '<p class="hint">Todavía no hay proyectos. Creá el primero para empezar.</p>';
}

function updateCurrentLabel(){
  $('#current-project').textContent = current ? `Proyecto: ${current.nombre}` : '';
}

/* ================= Tabla de piezas ================= */
const priceKey = p => `${p.material || '(sin material)'}|${p.grosor}`;

function computeTotal(){
  if (!current?.piezas) return 0;
  return current.piezas.reduce((t, p) =>
    t + p.cantidad * (p.longitud || 0) * (p.anchura || 0) / 1e6 * (current.precios?.[priceKey(p)] || 0), 0);
}

function renderTotals(){
  const neto = computeTotal();
  const iva = cfg.iva ?? 21;
  $('#pieces-table tfoot').innerHTML = `
    <tr><th colspan="8">Neto</th><th>${money(neto, cfg.moneda)}</th></tr>
    <tr><th colspan="8">IVA ${iva}%</th><th>${money(neto * iva / 100, cfg.moneda)}</th></tr>
    <tr class="grand"><th colspan="8">TOTAL</th><th>${money(neto * (1 + iva / 100), cfg.moneda)}</th></tr>`;
  $('#pdf-summary').innerHTML = current?.piezas?.length ? `
    <p>Líneas de corte: <b>${current.piezas.length}</b> · Piezas totales:
    <b>${current.piezas.reduce((t, p) => t + p.cantidad, 0)}</b></p>
    <p>Neto: <b>${money(neto, cfg.moneda)}</b> · IVA ${iva}%:
    <b>${money(neto * iva / 100, cfg.moneda)}</b></p>
    <p style="font-size:20px">Total: <b>${money(neto * (1 + iva / 100), cfg.moneda)}</b></p>` :
    '<p class="hint">Importá un CSV para calcular totales.</p>';
}

function renderPieces(){
  const tb = $('#pieces-table tbody');
  if (!current?.piezas?.length){
    tb.innerHTML = '<tr><td colspan="9" class="hint">Importá un CSV de SketchUp para ver la lista de corte.</td></tr>';
    renderTotals(); return;
  }
  tb.innerHTML = current.piezas.map((p, i) => {
    const areaMM2 = (p.longitud || 0) * (p.anchura || 0);
    const precio = current.precios?.[priceKey(p)] ?? '';
    const sub = p.cantidad * areaMM2 / 1e6 * (+precio || 0);
    return `<tr>
      <td>${p.cantidad}</td>
      <td class="left">${esc(p.designacion)}</td>
      <td>${p.longitud ?? '—'} mm</td>
      <td>${p.anchura ?? '—'} mm</td>
      <td>${p.grosor ?? '—'} mm</td>
      <td>${esc(p.material) || '—'}</td>
      <td>${fmtM2(areaMM2)}</td>
      <td><input type="number" min="0" step="0.01" data-price="${i}" value="${precio}" placeholder="0.00"></td>
      <td class="sub">${sub ? money(sub, cfg.moneda) : '—'}</td>
    </tr>`;
  }).join('');
  renderTotals();
}

/* ================= 3D ================= */
const GROSOR_COLORS = {3: 0xd9c9a3, 5: 0x8a94a6, 18: 0xc98a4b, 27: 0x7d8590};
const colorFor = g => GROSOR_COLORS[g] ?? new THREE.Color(`hsl(${(g * 47) % 360},55%,55%)`);

let renderer, scene, camera, controls, raycaster, pieceGroup, loadedModel;

function init3D(){
  if (renderer) return;
  const el = $('#viewer');
  renderer = new THREE.WebGLRenderer({antialias: true});
  renderer.setPixelRatio(devicePixelRatio);
  el.appendChild(renderer.domElement);
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x171b20);
  camera = new THREE.PerspectiveCamera(50, 1, 0.01, 200);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x333a44, 1.1));
  const dl = new THREE.DirectionalLight(0xffffff, 1.4);
  dl.position.set(3, 6, 2);
  scene.add(dl);
  scene.add(new THREE.GridHelper(4, 40, 0x444c55, 0x2c333b));
  raycaster = new THREE.Raycaster();
  renderer.domElement.addEventListener('pointerdown', pickPiece);
  new ResizeObserver(() => {
    const w = el.clientWidth, h = el.clientHeight;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }).observe(el);
  (function loop(){ requestAnimationFrame(loop); controls.update(); renderer.render(scene, camera); })();
}

function clear3D(){
  if (pieceGroup){ scene.remove(pieceGroup); pieceGroup = null; }
  if (loadedModel){ scene.remove(loadedModel); loadedModel = null; }
  $('#piece-info').innerHTML = '<p class="hint">Hacé clic en una pieza para ver sus datos.</p>';
}

function frameObject(obj){
  const box = new THREE.Box3().setFromObject(obj);
  const c = box.getCenter(new THREE.Vector3());
  const s = box.getSize(new THREE.Vector3()).length() || 1;
  controls.target.copy(c);
  camera.position.copy(c).add(new THREE.Vector3(1, .8, 1).multiplyScalar(s * .7 + .6));
  camera.near = s / 100; camera.far = s * 20 + 20;
  camera.updateProjectionMatrix();
}

function layoutPieces(pieces){
  const items = [];
  pieces.forEach((p, i) => { for (let k = 0; k < p.cantidad; k++) items.push({p, i}); });
  items.sort((a, b) => (b.p.longitud * b.p.anchura) - (a.p.longitud * a.p.anchura));
  const group = new THREE.Group();
  const spacing = .02, maxW = 3;
  let x = 0, z = 0, rowH = 0;
  for (const it of items){
    const w = (it.p.longitud || 0) / 1000, d = (it.p.anchura || 0) / 1000;
    const h = Math.max((it.p.grosor || 0) / 1000, .004);
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      new THREE.MeshStandardMaterial({color: colorFor(it.p.grosor)})
    );
    mesh.userData = {...it.p};
    if (x + w > maxW){ x = 0; z += rowH + spacing; rowH = 0; }
    mesh.position.set(x + w / 2, h / 2, z + d / 2);
    x += w + spacing; rowH = Math.max(rowH, d);
    group.add(mesh);
  }
  const box = new THREE.Box3().setFromObject(group);
  group.position.sub(box.getCenter(new THREE.Vector3()));
  return group;
}

function showPieces3D(){
  if (!current?.piezas?.length) return alert('Importá un CSV primero (pestaña Piezas).');
  init3D(); clear3D();
  pieceGroup = layoutPieces(current.piezas);
  scene.add(pieceGroup);
  frameObject(pieceGroup);
  const gs = [...new Set(current.piezas.map(p => p.grosor))];
  $('#legend').innerHTML = 'Grosor: ' + gs.map(g =>
    `<span class="chip"><i style="background:#${colorFor(g).getHexString()}"></i>${g} mm</span>`).join('');
}

async function showModel3D(){
  init3D(); clear3D();
  if (!current?.modeloBlobId) return alert('Importá un modelo 3D primero (.glb recomendado, también .gltf).');
  const rec = await idb.get('blobs', current.modeloBlobId);
  if (!rec) return alert('No se encontró el modelo guardado.');
  const url = URL.createObjectURL(rec.blob);
  new GLTFLoader().load(url,
    g => { loadedModel = g.scene; scene.add(loadedModel); frameObject(loadedModel); URL.revokeObjectURL(url); },
    undefined,
    () => { URL.revokeObjectURL(url); alert('No se pudo cargar el modelo 3D.'); });
}

function pickPiece(e){
  if (!pieceGroup) return;
  const rect = renderer.domElement.getBoundingClientRect();
  const mouse = new THREE.Vector2(
    ((e.clientX - rect.left) / rect.width) * 2 - 1,
    -((e.clientY - rect.top) / rect.height) * 2 + 1);
  raycaster.setFromCamera(mouse, camera);
  const hit = raycaster.intersectObjects(pieceGroup.children, false)[0];
  if (!hit) return;
  const d = hit.object.userData;
  $('#piece-info').innerHTML = `<h4>${esc(d.designacion)}</h4>
    <p><b>${d.longitud} × ${d.anchura} × ${d.grosor} mm</b></p>
    <p>Cantidad: ${d.cantidad}<br>Material: ${esc(d.material) || '—'}<br>
    Área c/u: ${fmtM2((d.longitud || 0) * (d.anchura || 0))} m²</p>`;
}

/* ================= PDF ================= */
async function generarPDF(){
  if (!current) return alert('Abrí un proyecto primero.');
  const {jsPDF} = window.jspdf;
  const doc = new jsPDF();
  const sym = cfg.moneda || '$', iva = cfg.iva ?? 21;

  let xText = 14;
  const logoRec = await idb.get('config', 'logo');
  if (logoRec){
    const dataUrl = await blobToDataURL(logoRec.blob);
    const img = new Image(); img.src = dataUrl; await img.decode();
    const h = 18, w = h * img.width / img.height;
    doc.addImage(dataUrl, 'PNG', 14, 10, w, h);
    xText = 14 + w + 6;
  }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(15);
  doc.text(cfg.empresa || 'Mi Carpintería', xText, 18);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(90);
  doc.text([cfg.direccion, cfg.telefono, cfg.email, cfg.cuit ? `CUIT: ${cfg.cuit}` : '']
    .filter(Boolean).join('  ·  '), xText, 24);
  doc.setTextColor(0);

  doc.setFont('helvetica', 'bold'); doc.setFontSize(20);
  doc.text('PRESUPUESTO', 196, 18, {align: 'right'});
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10);
  doc.text(`N° ${current.id.slice(0, 6).toUpperCase()}`, 196, 24, {align: 'right'});
  doc.text(new Date(current.fecha || Date.now()).toLocaleDateString('es-AR'), 196, 29, {align: 'right'});

  const startY = xText > 14 ? 34 : 30;
  doc.setFillColor(245, 244, 240); doc.rect(14, startY, 182, 14, 'F');
  doc.setFont('helvetica', 'bold');
  doc.text('Cliente:', 17, startY + 6);
  doc.text('Proyecto:', 17, startY + 12);
  doc.setFont('helvetica', 'normal');
  doc.text(current.cliente || '—', 40, startY + 6);
  doc.text(current.nombre, 40, startY + 12);

  const body = (current.piezas || []).map(p => {
    const area = (p.longitud || 0) * (p.anchura || 0) / 1e6;
    const precio = current.precios?.[priceKey(p)] || 0;
    return [p.cantidad, p.designacion, p.longitud ?? '', p.anchura ?? '', p.grosor ?? '',
            p.material || '—', area.toFixed(3), money(precio, sym), money(p.cantidad * area * precio, sym)];
  });
  doc.autoTable({
    startY: startY + 20,
    head: [['Cant.', 'Designación', 'Largo', 'Ancho', 'Grosor', 'Material', 'm² c/u', 'Precio/m²', 'Subtotal']],
    body,
    styles: {fontSize: 8, cellPadding: 1.6},
    headStyles: {fillColor: [60, 54, 45]},
    alternateRowStyles: {fillColor: [248, 246, 242]},
    columnStyles: {1: {cellWidth: 46}}
  });

  const neto = computeTotal();
  const ty = doc.lastAutoTable.finalY + 8;
  doc.setFontSize(10); doc.setFont('helvetica', 'normal');
  doc.text(`Neto: ${money(neto, sym)}`, 196, ty, {align: 'right'});
  doc.text(`IVA ${iva}%: ${money(neto * iva / 100, sym)}`, 196, ty + 6, {align: 'right'});
  doc.setFont('helvetica', 'bold'); doc.setFontSize(12);
  doc.text(`TOTAL: ${money(neto * (1 + iva / 100), sym)}`, 196, ty + 13, {align: 'right'});

  if (current.notas){
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(80);
    doc.text(doc.splitTextToSize('Notas: ' + current.notas, 180), 14, ty + 26);
    doc.setTextColor(0);
  }
  doc.setFontSize(8); doc.setTextColor(130);
  doc.text('Documento generado localmente · Validez del presupuesto: 15 días.', 14, 285);
  doc.save(`${current.nombre.replace(/\s+/g, '-')}-presupuesto.pdf`);
}

/* ================= Configuración ================= */
async function loadConfig(){
  const rec = await idb.get('config', 'empresa');
  cfg = {moneda: '$', iva: 21, ...(rec?.data || {})};
  $('#cfg-empresa').value   = cfg.empresa   || '';
  $('#cfg-cuit').value      = cfg.cuit      || '';
  $('#cfg-direccion').value = cfg.direccion || '';
  $('#cfg-telefono').value  = cfg.telefono  || '';
  $('#cfg-email').value     = cfg.email     || '';
  $('#cfg-moneda').value    = cfg.moneda    || '$';
  $('#cfg-iva').value       = cfg.iva ?? 21;
  const logoRec = await idb.get('config', 'logo');
  if (logoRec){
    $('#cfg-logo-preview').src = await blobToDataURL(logoRec.blob);
    $('#cfg-logo-preview').style.display = 'block';
  }
}

async function saveConfig(){
  cfg = {
    empresa:   $('#cfg-empresa').value.trim(),
    cuit:      $('#cfg-cuit').value.trim(),
    direccion: $('#cfg-direccion').value.trim(),
    telefono:  $('#cfg-telefono').value.trim(),
    email:     $('#cfg-email').value.trim(),
    moneda:    $('#cfg-moneda').value.trim() || '$',
    iva:       parseFloat($('#cfg-iva').value) || 0
  };
  await idb.put('config', {key: 'empresa', data: cfg});
  const f = $('#cfg-logo').files[0];
  if (f) await idb.put('config', {key: 'logo', blob: f});
  alert('Configuración guardada.');
  renderTotals();
}

/* ================= Navegación y eventos ================= */
function switchTab(name){
  $$('.tab').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
  $$('.panel').forEach(p => p.classList.toggle('active', p.id === 'panel-' + name));
  if (name === 'vista3d') init3D();
}

$$('.tab').forEach(b => b.addEventListener('click', () => switchTab(b.dataset.tab)));

$('#btn-new-project').addEventListener('click', () => {
  $('#form-project').reset();
  $('#dlg-project').showModal();
});
$('#btn-save-project').addEventListener('click', async e => {
  const f = $('#form-project');
  if (!f.reportValidity()) return;
  e.preventDefault();
  const d = new FormData(f);
  current = {
    id: uid(), nombre: d.get('nombre').trim(), cliente: d.get('cliente').trim(),
    fecha: d.get('fecha'), notas: d.get('notas').trim(),
    piezas: [], precios: {}, created: Date.now(), updated: Date.now()
  };
  await saveProject();
  renderPieces();
  $('#dlg-project').close();
  switchTab('piezas');
});

$('#project-list').addEventListener('click', async e => {
  const open = e.target.closest('[data-open]');
  const del  = e.target.closest('[data-del]');
  if (open){
    current = await idb.get('projects', open.dataset.open);
    renderPieces(); updateCurrentLabel(); switchTab('piezas');
  }
  if (del && confirm('¿Eliminar este proyecto?')){
    const p = await idb.get('projects', del.dataset.del);
    if (p?.modeloBlobId) await idb.del('blobs', p.modeloBlobId);
    await idb.del('projects', del.dataset.del);
    if (current?.id === del.dataset.del){ current = null; renderPieces(); updateCurrentLabel(); }
    renderProjects();
  }
});

$('#btn-import-csv').addEventListener('click', () => $('#file-csv').click());
$('#file-csv').addEventListener('change', e => { if (e.target.files[0]) importCSVFile(e.target.files[0]); e.target.value=''; });
$('#btn-import-model').addEventListener('click', () => $('#file-model').click());
$('#file-model').addEventListener('change', e => { if (e.target.files[0]) importModelFile(e.target.files[0]); e.target.value=''; });

document.addEventListener('dragover', e => e.preventDefault());
document.addEventListener('drop', e => {
  e.preventDefault();
  const f = e.dataTransfer.files[0];
  if (!f || !current) return;
  if (f.name.toLowerCase().endsWith('.csv')) importCSVFile(f);
  else if (/\.(glb|gltf)$/i.test(f.name)) importModelFile(f);
});

$('#pieces-table tbody').addEventListener('change', async e => {
  const inp = e.target.closest('input[data-price]');
  if (!inp || !current) return;
  const p = current.piezas[+inp.dataset.price];
  current.precios = current.precios || {};
  current.precios[priceKey(p)] = parseFloat(inp.value) || 0;
  await saveProject();
  const sub = p.cantidad * (p.longitud || 0) * (p.anchura || 0) / 1e6 * (parseFloat(inp.value) || 0);
  inp.closest('tr').querySelector('.sub').textContent = sub ? money(sub, cfg.moneda) : '—';
  renderTotals();
});

$('#btn-view-pieces').addEventListener('click', showPieces3D);
$('#btn-view-model').addEventListener('click', showModel3D);
$('#btn-pdf').addEventListener('click', generarPDF);
$('#btn-save-config').addEventListener('click', saveConfig);

/* ================= Arranque ================= */
(async function boot(){
  await openDB();
  await loadConfig();
  await renderProjects();
  renderPieces();
  updateCurrentLabel();
})();
