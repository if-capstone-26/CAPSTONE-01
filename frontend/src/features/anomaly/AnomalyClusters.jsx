import useAsync from "../../hooks/useAsync";
import { getAreaClusters } from "../../services/anomalyClusterService";
import ClusterDetail from "./ClusterDetail";
import ClusterOverview from "./ClusterOverview";
import ClusterSection from "./ClusterSection";

export default function AnomalyClusters({ areaCode, onSelectUnit }) {
  const result = useAsync(() => getAreaClusters(areaCode), `clusters:${areaCode}`);

  return (
    <ClusterSection
      result={result}
      description="Unit kerja dikelompokkan menurut metrik yang paling menyimpang dibanding unit kerja lain. Pilih klaster untuk melihat unit kerjanya."
      missingText="Unit kerja di area ini belum dikelompokkan. Coba buka lagi nanti."
    >
      {(data) => (
        <ClusterOverview data={data} renderDetail={(cluster) => <ClusterDetail cluster={cluster} onSelectUnit={onSelectUnit} />} />
      )}
    </ClusterSection>
  );
}
