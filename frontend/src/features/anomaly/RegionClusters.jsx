import useAsync from "../../hooks/useAsync";
import { getRegionClusters } from "../../services/anomalyClusterService";
import ClusterAreaDetail from "./ClusterAreaDetail";
import ClusterOverview from "./ClusterOverview";
import ClusterSection from "./ClusterSection";

export default function RegionClusters({ areas, onSelectArea }) {
  const result = useAsync(getRegionClusters, "clusters:region");

  return (
    <ClusterSection
      result={result}
      description="Unit kerja di semua area dikelompokkan menurut metrik yang paling menyimpang dibanding unit kerja lain. Pilih klaster untuk melihat sebarannya per area."
      missingText="Unit kerja di region ini belum dikelompokkan. Coba buka lagi nanti."
    >
      {(data) => (
        <ClusterOverview
          data={data}
          renderDetail={(cluster) => <ClusterAreaDetail cluster={cluster} areas={areas} onSelectArea={onSelectArea} />}
        />
      )}
    </ClusterSection>
  );
}
