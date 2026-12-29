import { SHAPES, compare, cpu, fromKubectl, memory, plan } from './size.mjs';
const $ = id => document.getElementById(id), el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const COLOURS = ['#0a6b4f', '#1d4f91', '#8a4b08', '#7a2d6b', '#3f5b16', '#a0342a', '#2b6c7c', '#5a4a9c', '#6b5a10', '#844a56'];
let rows = [['web', 6, '250m', '512Mi'], ['orders', 6, '500m', '1Gi'], ['payments', 4, '500m', '1Gi'], ['search', 3, '1', '4Gi'], ['worker', 8, '300m', '768Mi'], ['cache', 3, '250m', '2Gi']], daemons = { cpu: 200, memory: 300, pods: 3 }, gone = -1;
$('shape').append(...SHAPES.map((s, i) => { const o = el('option', '', s.name); o.value = i; return o; })); $('shape').value = 1;

function table() {
  $('work').tBodies[0].replaceChildren(...rows.map((r, n) => {
    const tr = el('tr');
    ['Workload', 'Replicas', 'CPU each', 'Memory each'].forEach((label, k) => { const td = el('td'), i = el('input'); i.value = r[k]; i.setAttribute('aria-label', `${label}, row ${n + 1}`); if (k === 1) { i.type = 'number'; i.min = 1; i.max = 500; } i.oninput = () => { r[k] = i.value; run(); }; td.append(i); tr.append(td); });
    const td = el('td'), b = el('button', 'quiet', 'Remove'); b.type = 'button'; b.setAttribute('aria-label', `Remove ${r[0]}`); b.onclick = () => { rows.splice(n, 1); table(); run(); }; td.append(b); tr.append(td); return tr;
  }));
}
function read() {
  const list = [];
  rows.forEach((r, n) => { const v = { name: String(r[0]).trim(), replicas: Math.round(+r[1]), cpu: cpu(r[2]), memory: memory(r[3]) }, inputs = $('work').tBodies[0].rows[n].querySelectorAll('input'), ok = [!!v.name && !list.some(x => x.name === v.name), v.replicas >= 1 && v.replicas <= 500, v.cpu > 0, v.memory > 0]; ok.forEach((o, i) => { inputs[i].classList.toggle('wrong', !o); inputs[i].setAttribute('aria-invalid', !o); }); if (ok.every(Boolean)) list.push(v); });
  return list;
}
const pct = n => `${Math.round(n * 100)}%`;
function run() {
  const workloads = read(), zones = +$('zones').value, survive = $('survive').checked; $('survive').disabled = zones === 1;
  const input = { workloads, zones, survive, headroom: +$('headroom').value, daemons }, shape = SHAPES[$('shape').value]; if (gone >= zones) gone = -1;
  if (!workloads.length) { $('headline').textContent = 'Add a workload to start'; $('says').textContent = ''; $('racks').replaceChildren(); $('others').replaceChildren(); return; }
  const r = plan({ ...input, shape });
  if (!r.ok) { $('headline').textContent = 'This machine is too small'; $('says').textContent = `${r.never.join(', ')} will never fit on ${shape.name}. Choose a bigger one.`; $('racks').replaceChildren(); }
  else {
    $('headline').textContent = `You need ${r.count} machines${zones > 1 ? `, ${r.per} in each zone` : ''}`;
    $('says').textContent = zones === 1 ? 'With one zone, everything stops when that zone does.' : r.stranded ? `When a zone goes, ${r.stranded} of ${r.pods} pods find no place${r.down.length ? `, and ${r.down.join(' and ')} would be gone completely` : ''}.` : 'When a zone goes, every pod finds a place in the others.';
    draw(r, workloads, zones);
  }
  $('others').replaceChildren(...compare(input).map(({ shape: s, result: x }, i) => { const tr = el('tr', +$('shape').value === i ? 'on' : ''), td = el('td'), b = el('button', '', s.name); b.type = 'button'; td.append(b); tr.append(td, ...(x.ok ? [x.count, pct(x.usedCpu), pct(x.usedMemory), `up to ${pct(x.mostOnOne)}`] : ['too small', '', '', '']).map(t => el('td', '', t))); tr.onclick = () => { $('shape').value = i; run(); }; return tr; }));
}
function draw(r, workloads, zones) {
  const colour = Object.fromEntries(workloads.map((w, i) => [w.name, COLOURS[i % COLOURS.length]])), of = Object.fromEntries(workloads.map(w => [w.name, w]));
  const share = n => Math.max(of[n].cpu / r.size.cpu, of[n].memory / r.size.memory);
  let machines = r.machines.map(m => ({ ...m, pods: m.has.map(n => ({ n })) }));
  if (gone >= 0) { const homeless = machines.filter(m => m.zone === gone).flatMap(m => m.has).sort((a, b) => share(b) - share(a)); machines = machines.map(m => m.zone === gone ? { ...m, pods: [] } : m); for (const n of homeless) { const m = machines.filter(x => x.zone !== gone && x.cpu >= of[n].cpu && x.memory >= of[n].memory && x.pods.length < r.size.pods).sort((a, b) => a.cpu / r.size.cpu + a.memory / r.size.memory - b.cpu / r.size.cpu - b.memory / r.size.memory)[0]; if (m) { m.cpu -= of[n].cpu; m.memory -= of[n].memory; m.pods.push({ n, moved: true }); } } }
  $('racks').replaceChildren(...Array.from({ length: zones }, (_, z) => {
    const box = el('div', `zone ${gone === z ? 'dark' : ''}`), h = el('h2', '', `Zone ${'abc'[z]}`), list = el('div', 'machines');
    if (zones > 1) { const b = el('button', 'quiet', gone === z ? 'Bring it back' : 'Take it away'); b.type = 'button'; b.setAttribute('aria-label', `${b.textContent}, zone ${'abc'[z]}`); b.onclick = () => { gone = gone === z ? -1 : z; run(); }; h.append(b); }
    for (const m of machines.filter(x => x.zone === z)) { const d = el('div', 'machine'); d.setAttribute('role', 'img'); d.setAttribute('aria-label', `Machine with ${m.pods.length} pods: ${m.pods.map(p => p.n).join(', ') || 'empty'}`); for (const p of m.pods) { const h_ = share(p.n) * 100, i = el('i', `${p.moved ? 'moved' : ''} ${h_ > 13 ? 'tall' : ''}`, h_ > 9 ? p.n : ''); i.style.cssText = `--c:${colour[p.n]};height:${h_}%`; i.title = p.n; d.append(i); } list.append(d); }
    box.append(h, list); return box;
  }));
}
for (const id of ['shape', 'zones', 'headroom', 'survive']) $(id).addEventListener('change', run);
$('add').onclick = () => { let n = rows.length + 1; while (rows.some(r => r[0] === `app-${n}`)) n++; rows.push([`app-${n}`, 3, '250m', '256Mi']); table(); run(); $('work').tBodies[0].lastChild.querySelector('input').select(); };
$('paste').onclick = () => { $('import').hidden = !$('import').hidden; if (!$('import').hidden) $('json').focus(); };
$('json').oninput = () => {
  if (!$('json').value.trim()) return;
  try { const k = fromKubectl(JSON.parse($('json').value)); if (!k.workloads.length) throw new Error('There are no running workloads in it');
    rows = k.workloads.map(w => [w.name, w.replicas, `${Math.round(w.cpu)}m`, `${Math.round(w.memory)}Mi`]); daemons = k.daemons; gone = -1; table(); run();
    $('read').textContent = `Read ${rows.length} workloads and ${k.daemons.pods} that run on every machine.${k.guessed.length ? ` ${k.guessed.length} of them request nothing, so I assumed 100m and 128Mi: ${k.guessed.slice(0, 5).join(', ')}${k.guessed.length > 5 ? ' and more' : ''}.` : ''}`; }
  catch (e) { $('read').textContent = e instanceof SyntaxError ? 'This is not complete JSON yet.' : e.message; }
};
table(); run();
