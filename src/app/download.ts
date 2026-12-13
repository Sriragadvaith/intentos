export function downloadJson(name: string, object: unknown) {
  downloadText(name, JSON.stringify(object, null, 2), "application/json");
}

export function downloadText(name: string, content: string, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
