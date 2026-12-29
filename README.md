# Kubernetes cluster sizer

**Live: https://githubajaydhage.github.io/k8s-cluster-sizer/**

Adding up requests and dividing by the size of a machine gives the wrong number, because pods do not fill machines like water. This tool places every pod, zone by zone, and shows how many machines you really need. Then take a zone away and see whether everything still finds a place.

- Read your real workloads with `kubectl get deployments,statefulsets,daemonsets -A -o json`. The result stays in your browser
- Compare machine sizes for the same work: how many, how full, and how much you lose when one fails
- Counts what the system keeps for itself, what runs on every machine, and the limit of pods for each machine

## How it works

`src/size.mjs` places the largest pods first, each on the fullest machine where it still fits, and avoids putting two replicas of the same workload on one machine where it has a choice. It then removes each zone in turn, moves its pods, and adds machines until nothing is left without a place.

This is an estimate, not a copy of the Kubernetes scheduler. It looks at requests, spreading and zones, not at affinity rules, taints, disks or GPUs. A better arrangement may need one machine less.

One test packs 150 random clusters and checks that no machine is ever too full and that no pod is lost.

```
npm test
npm run build && python3 -m http.server -d dist 8000
```
