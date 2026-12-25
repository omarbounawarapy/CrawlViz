/** Hands the browser a file to save. */
export function downloadFile(name: string, content: string, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

export const downloadJson = (name: string, value: unknown): void => {
  downloadFile(name, JSON.stringify(value, null, 2), "application/json");
};
