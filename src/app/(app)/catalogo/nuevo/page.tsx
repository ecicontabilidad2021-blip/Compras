import Producto from "../[id]/page";
export default function NuevoProducto() {
  return <Producto params={Promise.resolve({ id: "nuevo" })} />;
}
