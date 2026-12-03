import Producto from "../[id]/page";
export default function NuevoProducto({ searchParams }: { searchParams: Promise<{ desdeItem?: string }> }) {
  return <Producto params={Promise.resolve({ id: "nuevo" })} searchParams={searchParams} />;
}
