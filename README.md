# Kubernetes cluster sizer

**Live: https://githubajaydhage.github.io/k8s-cluster-sizer/**

Adding up requests and dividing by the size of a machine gives the wrong number, because pods do not fill machines like water. This tool places every pod, zone by zone, and shows how many machines you really need. Then take a zone away and see whether everything still finds a place.

- Read your real workloads with `kubectl get deployments,statefulsets,daemonsets -A -o json`. The result stays in your browser
- Compare machine sizes for the same work: how many, how full, and how much you lose when one fails
- Counts what the system keeps for itself, what runs on every machine, and the limit of pods for each machine

## Architecture

Pods do not fill machines like water. This tool places every single pod, takes a whole zone away, and adds machines until everything still fits. On the page you can click through the same map, with the code behind every part: https://githubajaydhage.github.io/k8s-cluster-sizer/#architecture

```mermaid
flowchart LR
  kubectl["Your cluster"]
  reader["Reader"]
  you["You"]
  machine["What a machine offers"]
  zones["Zones"]
  pack["Packing"]
  fail["A zone is gone"]
  result["Result"]
  compare["Other machines"]
  kubectl --> reader
  reader --> zones
  you --> zones
  zones --> pack
  machine --> pack
  pack --> fail
  pack --> result
  pack --> compare
```

**Follow a calculation, step by step**

1. Your workloads come in, with their copies and what each one asks for.
2. A machine with 4 processors and 16 GB offers less than that. First, the part of the system is taken off.
3. The copies are shared out over the zones. Then each zone is packed on its own, with as few machines as possible.
4. Now one zone disappears. Do its pods fit on the others?
5. If not, every zone gets one more machine, and the test starts again, until nothing is left without a place.
6. The answer: the number of machines that survives the loss of a zone, and not only the sum of all requests.

## How it works

`src/size.mjs` places the largest pods first, each on the fullest machine where it still fits, and avoids putting two replicas of the same workload on one machine where it has a choice. It then removes each zone in turn, moves its pods, and adds machines until nothing is left without a place.

This is an estimate, not a copy of the Kubernetes scheduler. It looks at requests, spreading and zones, not at affinity rules, taints, disks or GPUs. A better arrangement may need one machine less.

One test packs 150 random clusters and checks that no machine is ever too full and that no pod is lost.

```
npm test
npm run build && python3 -m http.server -d dist 8000
```
