// Fica num arquivo só dele para o pdfmake (grande) carregar só na hora de exportar.
import pdfMake from "pdfmake/build/pdfmake";
import r400 from "@fontsource/roboto/files/roboto-latin-400-normal.woff?url";
import r700 from "@fontsource/roboto/files/roboto-latin-700-normal.woff?url";
import r400i from "@fontsource/roboto/files/roboto-latin-400-italic.woff?url";
import r700i from "@fontsource/roboto/files/roboto-latin-700-italic.woff?url";
import s400 from "@fontsource/roboto-serif/files/roboto-serif-latin-400-normal.woff?url";
import s700 from "@fontsource/roboto-serif/files/roboto-serif-latin-700-normal.woff?url";
import s400i from "@fontsource/roboto-serif/files/roboto-serif-latin-400-italic.woff?url";
import s700i from "@fontsource/roboto-serif/files/roboto-serif-latin-700-italic.woff?url";
import m400 from "@fontsource/roboto-mono/files/roboto-mono-latin-400-normal.woff?url";
import m700 from "@fontsource/roboto-mono/files/roboto-mono-latin-700-normal.woff?url";
import m400i from "@fontsource/roboto-mono/files/roboto-mono-latin-400-italic.woff?url";
import m700i from "@fontsource/roboto-mono/files/roboto-mono-latin-700-italic.woff?url";

const abs = (u: string) => new URL(u, location.href).href;
let pronto = false;

export async function gerarPdf(definicao: any): Promise<Uint8Array> {
  const pm = pdfMake as any;
  if (!pronto) {
    // só busca as fontes do próprio app; nada de fora
    pm.setUrlAccessPolicy?.((url: string) => url.startsWith(location.origin));
    pm.addFonts({
      Roboto: { normal: abs(r400), bold: abs(r700), italics: abs(r400i), bolditalics: abs(r700i) },
      RobotoSerif: { normal: abs(s400), bold: abs(s700), italics: abs(s400i), bolditalics: abs(s700i) },
      RobotoMono: { normal: abs(m400), bold: abs(m700), italics: abs(m400i), bolditalics: abs(m700i) },
    });
    pronto = true;
  }
  const buf = await pm.createPdf(definicao).getBuffer();
  return buf instanceof Uint8Array ? buf : new Uint8Array(buf);
}