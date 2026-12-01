import path from "node:path";
// En Vercel el disco del proyecto es de sólo lectura: los adjuntos van a /tmp (se pierden al reiniciar).
// Para producción conviene un almacenamiento externo (S3, R2, Vercel Blob).
export const UPLOAD_DIR = process.env.UPLOAD_DIR || (process.env.VERCEL ? "/tmp/uploads" : path.join(process.cwd(), "uploads"));
