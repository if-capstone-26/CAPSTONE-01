import PageHeader from "../../components/layout/PageHeader";

export default function AreaHeader({ area, unitCount }) {
  return (
    <PageHeader
      title={area.name}
      subtitle={`${area.region} · ${unitCount} unit kerja`}
      dataDate={area.dataDate}
      updatedAt={area.updatedAt}
    />
  );
}
