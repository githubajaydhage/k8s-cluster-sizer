// The parts, the steps and the setup that arch.mjs shows
export default {
 "lead": "Pods do not fill machines like water. This tool places every single pod, takes a whole zone away, and adds machines until everything still fits.",
 "parts": {
  "kubectl": {
   "at": "1 1",
   "name": "Your cluster",
   "what": "One command lists everything you run, with what it asks for. You paste the result, and it stays in your browser.",
   "try": "kubectl get deployments,statefulsets,daemonsets -A -o json",
   "where": "on your cluster"
  },
  "reader": {
   "at": "2 1",
   "name": "Reader",
   "what": "Adds up what the containers of a pod ask for. What runs on every machine is counted once for each machine.",
   "code": {
    "file": "src/size.mjs",
    "line": 61,
    "lines": 4,
    "text": "if (o.kind === 'DaemonSet') { daemons.cpu += c; daemons.memory += m; daemons.pods++; continue; }\nconst replicas = o.spec.replicas ?? 1; if (!replicas) continue;\nif (!c || !m) guessed.push(name);\nworkloads.push({ name, replicas, cpu: c || 100, memory: m || 128 });"
   }
  },
  "you": {
   "at": "1 2",
   "name": "You",
   "what": "Or type in your workloads, and choose a machine, the number of zones and how much should stay free."
  },
  "machine": {
   "at": "2 3",
   "name": "What a machine offers",
   "what": "Not everything is for you. The system and Kubernetes keep a part of every machine, by the formulas that Amazon EKS uses.",
   "code": {
    "file": "src/size.mjs",
    "line": 10,
    "lines": 5,
    "text": "export function usable({ cpu: cores, gb }, maxPods = 110) {\n  const steps = [[1, 60], [1, 10], [2, 5], [Infinity, 2.5]]; let left = cores, taken = 0;\n  for (const [n, m] of steps) { const k = Math.min(left, n); taken += k * m; left -= k; if (left <= 0) break; }\n  return { cpu: cores * 1000 - taken, memory: gb * 1024 - (255 + 11 * maxPods) - 100, pods: maxPods };\n}"
   }
  },
  "zones": {
   "at": "2 2",
   "name": "Zones",
   "what": "Copies go round the zones. The next workload starts where the last one stopped, so no zone gets all the odd ones.",
   "code": {
    "file": "src/size.mjs",
    "line": 35,
    "lines": 2,
    "text": "let turn = 0; const byZone = Array.from({ length: zones }, () => []);\nfor (const w of workloads) for (const p of pods.filter(x => x.name === w.name)) byZone[turn++ % zones].push(p);"
   }
  },
  "pack": {
   "at": "3 2",
   "name": "Packing",
   "what": "The largest pods go first, each to the fullest machine where it still fits. Two copies of the same program avoid each other.",
   "code": {
    "file": "src/size.mjs",
    "line": 19,
    "lines": 8,
    "text": "function pack(pods, size, machines = []) {\n  const big = p => Math.max(p.cpu / size.cpu, p.memory / size.memory), missing = [];\n  for (const p of [...pods].sort((a, b) => big(b) - big(a))) {\n    const free = machines.filter(m => fits(m, p)).sort((a, b) => a.has.filter(n => n === p.name).length - b.has.filter(n => n === p.name).length || (a.cpu / size.cpu …\n    if (free[0]) take(free[0], p); else missing.push(p);\n  }\n  return { machines, missing };\n}"
   }
  },
  "fail": {
   "at": "3 3",
   "name": "A zone is gone",
   "what": "Every zone is taken away once. Its pods have to find a place on the machines that are left.",
   "code": {
    "file": "src/size.mjs",
    "line": 40,
    "lines": 2,
    "text": "const lose = (machines, z) => pack(machines.filter(m => m.zone === z).flatMap(m => m.has.map(name => pods.find(p => p.name === name))), size, machines.filter(m => m. …\nif (survive && zones > 1) while (Array.from({ length: zones }, (_, z) => lose(build(per), z)).some(m => m.length)) per++;"
   }
  },
  "result": {
   "at": "4 2",
   "name": "Result",
   "what": "How many machines, how full they are, and which pods would find no place.",
   "code": {
    "file": "src/size.mjs",
    "line": 46,
    "lines": 2,
    "text": "ok: true, per, count, machines, size, pods: pods.length, usedCpu: sum('cpu') / (full.cpu * count), usedMemory: sum('memory') / (full.memory * count),\nstranded: lost.length, down, mostOnOne: Math.max(0, ...machines.map(m => m.has.length)) / Math.max(1, pods.length),"
   }
  },
  "compare": {
   "at": "4 1",
   "name": "Other machines",
   "what": "The same calculation for eleven sizes. Few big machines waste less, but you lose more when one fails.",
   "code": {
    "file": "src/size.mjs",
    "line": 50,
    "lines": 1,
    "text": "export const compare = (input, shapes = SHAPES) => shapes.map(shape => ({ shape, result: plan({ ...input, shape }) }));"
   }
  }
 },
 "links": [
  "kubectl reader",
  "reader zones",
  "you zones",
  "zones pack",
  "machine pack",
  "pack fail",
  "pack result",
  "pack compare"
 ],
 "flows": [
  {
   "name": "Follow a calculation",
   "steps": [
    {
     "path": "kubectl reader",
     "say": "Your workloads come in, with their copies and what each one asks for."
    },
    {
     "path": "machine pack",
     "say": "A machine with 4 processors and 16 GB offers less than that. First, the part of the system is taken off."
    },
    {
     "path": "zones pack",
     "say": "The copies are shared out over the zones. Then each zone is packed on its own, with as few machines as possible.",
     "code": {
      "file": "src/size.mjs",
      "line": 37,
      "lines": 2,
      "text": "const need = byZone.map(list => { let n = list.length ? 1 : 0; while (pack(list, size, fresh(n, size)).missing.length) n++; return n; });\nlet per = Math.max(...need, 1);"
     }
    },
    {
     "path": "pack fail",
     "say": "Now one zone disappears. Do its pods fit on the others?"
    },
    {
     "path": "fail pack",
     "say": "If not, every zone gets one more machine, and the test starts again, until nothing is left without a place.",
     "code": {
      "file": "src/size.mjs",
      "line": 41,
      "lines": 1,
      "text": "if (survive && zones > 1) while (Array.from({ length: zones }, (_, z) => lose(build(per), z)).some(m => m.length)) per++;"
     }
    },
    {
     "path": "pack result",
     "say": "The answer: the number of machines that survives the loss of a zone, and not only the sum of all requests."
    }
   ]
  }
 ],
 "setup": [
  {
   "has": "you zones machine pack fail result compare",
   "say": "Open the page. It starts with an example, so you can play with it at once."
  },
  {
   "has": "kubectl reader",
   "say": "Read your real cluster. Press \"Read from my cluster\" and paste the result.",
   "run": "kubectl get deployments,statefulsets,daemonsets -A -o json"
  },
  {
   "has": "result",
   "say": "Or run it on your own computer. One of the tests packs 150 random clusters, and checks that no machine is ever too full and no pod is lost.",
   "run": "git clone https://github.com/githubajaydhage/k8s-cluster-sizer\ncd k8s-cluster-sizer\nnpm test\nnpm run build && python3 -m http.server -d dist 8000"
  }
 ],
 "real": [
  "It counts what pods ask for and not what they use. If the requests are wrong, the result is too.",
  "It is an estimate and not a copy of the scheduler. Affinity rules, taints, disks and GPUs are not part of it.",
  "For a cluster that grows and shrinks by itself, use it to choose the size of the machines, and let the autoscaler choose the number."
 ],
 "repo": "k8s-cluster-sizer",
 "commit": "ec510de05402"
};
