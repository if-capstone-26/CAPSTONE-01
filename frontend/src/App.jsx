import { useEffect, useState } from "react";
import { getUkoDetail } from "./services/ukoService";
import TopBar from "./components/TopBar";
import UkoHeader from "./components/UkoHeader";
import ProductTable from "./components/ProductTable";

export default function App() {
  const [data, setData] = useState(null);

  useEffect(() => {
    getUkoDetail().then(setData);
  }, []);

  if (!data) return <p className="p-6">Memuat...</p>;

  return (
    <div className="min-h-screen bg-slate-50">
      <TopBar user={data.user} hasNotification />
      <main className="mx-auto max-w-6xl space-y-4 p-6">
        <UkoHeader uko={data.uko} status={data.status} />
        <ProductTable groups={data.productGroups} />
      </main>
    </div>
  );
}