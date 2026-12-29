import test from 'node:test';
import assert from 'node:assert/strict';
import { SHAPES, compare, cpu, fromKubectl, memory, plan, usable } from '../src/size.mjs';
const shape = { cpu: 4, gb: 16, name: 'x' }, app = (name, replicas, c, m) => ({ name, replicas, cpu: c, memory: m });

test('reads the ways Kubernetes writes sizes', () => {
  assert.deepEqual(['250m', '1', '0.5', '1.5'].map(cpu), [250, 1000, 500, 1500]); assert.deepEqual(['512Mi', '1Gi', '1.5Gi', '1048576Ki'].map(memory), [512, 1024, 1536, 1024]);
  assert.ok(Math.abs(memory('1G') - 953.674) < 0.01); assert.equal(memory('134217728'), 128); for (const v of ['', 'x', '5Q', '-1', null]) { assert.ok(isNaN(cpu(v))); assert.ok(isNaN(memory(v))); }
});
test('the system keeps its part', () => { assert.deepEqual(usable({ cpu: 4, gb: 16 }), { cpu: 3920, memory: 16384 - 1465 - 100, pods: 110 }); assert.equal(usable({ cpu: 2, gb: 8 }).cpu, 1930); });
test('no machine is ever too full', () => {
  let n = 11; const random = () => (n = (n * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 150; k++) {
    const workloads = Array.from({ length: 1 + Math.floor(random() * 8) }, (_, i) => app(`w${i}`, 1 + Math.floor(random() * 9), 50 + random() * 1500, 64 + random() * 5000));
    const zones = 1 + Math.floor(random() * 3), survive = random() > 0.5, r = plan({ workloads, shape, zones, survive, headroom: random() * 20 });
    assert.ok(r.ok); assert.equal(r.machines.length, r.count); assert.equal(r.machines.reduce((a, m) => a + m.has.length, 0), r.pods);
    for (const m of r.machines) assert.ok(m.cpu >= -1e-6 && m.memory >= -1e-6 && m.pods >= 0);
    if (survive && zones > 1) assert.equal(r.stranded, 0);
  }
});
test('surviving a zone costs machines', () => {
  const workloads = [app('a', 12, 1000, 2048)], safe = plan({ workloads, shape }), cheap = plan({ workloads, shape, survive: false });
  assert.equal(cheap.per, 2); assert.ok(safe.count > cheap.count || !cheap.stranded); assert.equal(safe.stranded, 0);
});
test('replicas are spread over the zones', () => { const r = plan({ workloads: [app('a', 3, 100, 100), app('b', 1, 100, 100)], shape }); assert.deepEqual([0, 1, 2].map(z => r.machines.filter(m => m.zone === z).flatMap(m => m.has).filter(x => x === 'a').length), [1, 1, 1]); });
test('a pod that is larger than the machine is named', () => assert.deepEqual(plan({ workloads: [app('a', 1, 100, 100), app('huge', 1, 9000, 100)], shape }), { ok: false, never: ['huge'] }));
test('the limit of pods for a machine counts', () => assert.equal(plan({ workloads: [app('a', 30, 1, 1)], shape, zones: 1, maxPods: 10 }).count, 3));
test('compares every shape', () => { const c = compare({ workloads: [app('a', 6, 500, 1024)] }); assert.equal(c.length, SHAPES.length); assert.ok(c.every(x => x.result.ok)); });
test('reads a cluster', () => {
  const t = (...c) => ({ template: { spec: { containers: c.map(r => ({ resources: { requests: r } })) } } });
  const k = fromKubectl({ items: [{ kind: 'Deployment', metadata: { name: 'a', namespace: 'shop' }, spec: { replicas: 2, ...t({ cpu: '100m', memory: '1Gi' }, { cpu: '50m', memory: '64Mi' }) } }, { kind: 'Deployment', metadata: { name: 'off' }, spec: { replicas: 0, ...t({}) } }, { kind: 'StatefulSet', metadata: { name: 'b' }, spec: t({}) }, { kind: 'DaemonSet', metadata: { name: 'log' }, spec: t({ cpu: '20m', memory: '50Mi' }) }] });
  assert.deepEqual(k.workloads, [app('shop/a', 2, 150, 1088), app('b', 1, 100, 128)]); assert.deepEqual(k.daemons, { cpu: 20, memory: 50, pods: 1 }); assert.deepEqual(k.guessed, ['b']);
  assert.throws(() => fromKubectl({}), /kubectl/);
});
