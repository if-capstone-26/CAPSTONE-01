import { useEffect, useState } from "react";
import { getUkoDetail } from "./services/ukoService";
import ProductTable from "./components/ProductTable";

export default function App() {
  const [data, setData] = useState(null);

  useEffect(() => {
    getUkoDetail().then(setData);
  }, []);

  if (!data) return <p className="p-6">Memuat...</p>;

  return (
    <main className="mx-auto max-w-6xl space-y-4 p-6">
      <h1 className="text-2xl font-bold text-blue-900">{data.uko.name}</h1>
      <ProductTable groups={data.productGroups} />
    </main>
  );
}