// Packs pods onto machines the way the scheduler has to: requests must fit, replicas are spread over zones.
// CPU is in millicores, memory in MiB.
export const SHAPES = [[2, 8], [4, 16], [8, 32], [16, 64], [32, 128], [4, 32], [8, 64], [16, 128], [4, 8], [8, 16], [16, 32]].map(([cpu, gb]) => ({ cpu, gb, name: `${cpu} CPU, ${gb} GB` }));

export function cpu(v) { const s = String(v ?? '').trim(); const m = /^(\d*\.?\d+)(m?)$/.exec(s); if (!m) return NaN; return m[2] ? +m[1] : +m[1] * 1000; }
const UNIT = { '': 1 / 1048576, k: 1e3 / 1048576, K: 1e3 / 1048576, Ki: 1 / 1024, M: 1e6 / 1048576, Mi: 1, G: 1e9 / 1048576, Gi: 1024, T: 1e12 / 1048576, Ti: 1048576 };
export function memory(v) { const m = /^(\d*\.?\d+)\s*([kKMGT]i?)?$/.exec(String(v ?? '').trim()); return m && UNIT[m[2] || ''] ? +m[1] * UNIT[m[2] || ''] : NaN; }

// What is left for pods after the system and kubelet take their part. These are the formulas Amazon EKS uses.
export function usable({ cpu: cores, gb }, maxPods = 110) {
  const steps = [[1, 60], [1, 10], [2, 5], [Infinity, 2.5]]; let left = cores, taken = 0;
  for (const [n, m] of steps) { const k = Math.min(left, n); taken += k * m; left -= k; if (left <= 0) break; }
  return { cpu: cores * 1000 - taken, memory: gb * 1024 - (255 + 11 * maxPods) - 100, pods: maxPods };
}

const fits = (m, p) => m.cpu >= p.cpu - 1e-6 && m.memory >= p.memory - 1e-6 && m.pods >= 1;
const take = (m, p) => { m.cpu -= p.cpu; m.memory -= p.memory; m.pods--; m.has.push(p.name); };
// Best fit, largest pods first. Replicas of one workload avoid a machine that already has one, where there is a choice.
function pack(pods, size, machines = []) {
  const big = p => Math.max(p.cpu / size.cpu, p.memory / size.memory), missing = [];
  for (const p of [...pods].sort((a, b) => big(b) - big(a))) {
    const free = machines.filter(m => fits(m, p)).sort((a, b) => a.has.filter(n => n === p.name).length - b.has.filter(n => n === p.name).length || (a.cpu / size.cpu + a.memory / size.memory) - (b.cpu / size.cpu + b.memory / size.memory));
    if (free[0]) take(free[0], p); else missing.push(p);
  }
  return { machines, missing };
}
const fresh = (n, size, zone) => Array.from({ length: n }, () => ({ ...size, zone, has: [] }));

export function plan({ workloads, shape, zones = 3, survive = true, headroom = 0, maxPods = 110, daemons = { cpu: 0, memory: 0 } }) {
  const full = usable(shape, maxPods), size = { cpu: (full.cpu - daemons.cpu) * (1 - headroom / 100), memory: (full.memory - daemons.memory) * (1 - headroom / 100), pods: maxPods - (daemons.pods || 0) };
  const pods = workloads.flatMap(w => Array.from({ length: w.replicas }, (_, i) => ({ name: w.name, cpu: w.cpu, memory: w.memory, i })));
  const never = [...new Set(pods.filter(p => p.cpu > size.cpu || p.memory > size.memory).map(p => p.name))];
  if (never.length || size.cpu <= 0 || size.memory <= 0) return { ok: false, never: never.length ? never : ['every pod'] };
  // Replicas go round the zones. The next workload starts where the last one stopped, so no zone gets all the odd ones.
  let turn = 0; const byZone = Array.from({ length: zones }, () => []);
  for (const w of workloads) for (const p of pods.filter(x => x.name === w.name)) byZone[turn++ % zones].push(p);
  const need = byZone.map(list => { let n = list.length ? 1 : 0; while (pack(list, size, fresh(n, size)).missing.length) n++; return n; });
  let per = Math.max(...need, 1);
  const build = n => byZone.flatMap((list, z) => pack(list, size, fresh(n, size, z)).machines);
  const lose = (machines, z) => pack(machines.filter(m => m.zone === z).flatMap(m => m.has.map(name => pods.find(p => p.name === name))), size, machines.filter(m => m.zone !== z).map(m => ({ ...m, has: [...m.has] }))).missing;
  if (survive && zones > 1) while (Array.from({ length: zones }, (_, z) => lose(build(per), z)).some(m => m.length)) per++;
  const machines = build(per), lost = zones > 1 ? Array.from({ length: zones }, (_, z) => lose(machines, z)).sort((a, b) => b.length - a.length)[0] : pods;
  const sum = k => pods.reduce((n, p) => n + p[k], 0), count = per * zones;
  const down = workloads.filter(w => lost.filter(p => p.name === w.name).length >= w.replicas).map(w => w.name);
  return {
    ok: true, per, count, machines, size, pods: pods.length, usedCpu: sum('cpu') / (full.cpu * count), usedMemory: sum('memory') / (full.memory * count),
    stranded: lost.length, down, mostOnOne: Math.max(0, ...machines.map(m => m.has.length)) / Math.max(1, pods.length),
  };
}
export const compare = (input, shapes = SHAPES) => shapes.map(shape => ({ shape, result: plan({ ...input, shape }) }));

// Reads `kubectl get deployments,statefulsets,daemonsets -A -o json`
export function fromKubectl(json) {
  const items = json?.items || (json?.kind ? [json] : null); if (!items) throw new Error('This is not output of kubectl get -o json');
  const workloads = [], daemons = { cpu: 0, memory: 0, pods: 0 }, guessed = [];
  for (const o of items) {
    const s = o.spec?.template?.spec; if (!s) continue;
    const all = (s.containers || []).map(c => c.resources?.requests || {}), init = (s.initContainers || []).map(c => c.resources?.requests || {});
    const add = (list, f, k) => list.reduce((n, r) => n + (f(r[k] ?? 0) || 0), 0), max = (list, f, k) => Math.max(0, ...list.map(r => f(r[k] ?? 0) || 0));
    const c = Math.max(add(all, cpu, 'cpu'), max(init, cpu, 'cpu')), m = Math.max(add(all, memory, 'memory'), max(init, memory, 'memory')), name = `${o.metadata.namespace && o.metadata.namespace !== 'default' ? `${o.metadata.namespace}/` : ''}${o.metadata.name}`;
    if (o.kind === 'DaemonSet') { daemons.cpu += c; daemons.memory += m; daemons.pods++; continue; }
    const replicas = o.spec.replicas ?? 1; if (!replicas) continue;
    if (!c || !m) guessed.push(name);
    workloads.push({ name, replicas, cpu: c || 100, memory: m || 128 });
  }
  return { workloads, daemons, guessed };
}
