import { apiFetch } from "./api";
import { toAreaClusters, toRegionClusters, toUkoCluster } from "./anomalyClusterMapper";

export async function getAreaClusters(areaCode) {
  return toAreaClusters(await apiFetch(`/areas/${encodeURIComponent(areaCode)}/anomaly-clusters`));
}

export async function getUkoCluster(unitCode) {
  return toUkoCluster(await apiFetch(`/uko/${encodeURIComponent(unitCode)}/cluster`));
}

export async function getRegionClusters() {
  return toRegionClusters(await apiFetch("/anomaly-clusters"));
}
