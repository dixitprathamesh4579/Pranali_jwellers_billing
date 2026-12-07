import { Capacitor } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";

const blobToBase64 = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onloadend = () => {
      if (typeof reader.result !== "string") {
        reject(new Error("Unable to convert PDF to Base64."));
        return;
      }

      const base64 = reader.result.split(",")[1];
      if (!base64) {
        reject(new Error("PDF Base64 conversion failed."));
        return;
      }

      resolve(base64);
    };

    reader.onerror = () => {
      reject(new Error("Unable to read PDF file."));
    };

    reader.readAsDataURL(blob);
  });

const sanitizeFileName = (name) =>
  String(name || "invoice.pdf")
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/^_+/, "") || "invoice.pdf";

export async function saveOrSharePdf({
  blob,
  fileName,
  title = "Pranali Jewellers Invoice",
  text = "",
  dialogTitle = "Save or share invoice PDF",
}) {
  const safeName = sanitizeFileName(fileName);

  if (Capacitor.isNativePlatform()) {
    const base64Data = await blobToBase64(blob);

    const savedFile = await Filesystem.writeFile({
      path: `invoices/${safeName}`,
      data: base64Data,
      directory: Directory.Cache,
      recursive: true,
    });

    await Share.share({
      title,
      text,
      url: savedFile.uri,
      dialogTitle,
    });

    return { native: true, uri: savedFile.uri };
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = safeName;
  document.body.appendChild(link);
  link.click();
  link.remove();

  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 3000);

  return { native: false, uri: null };
}
