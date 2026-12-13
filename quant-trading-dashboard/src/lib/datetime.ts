// Helper untuk input <input type="datetime-local">, yang butuh format
// "YYYY-MM-DDTHH:mm" dalam waktu LOKAL (bukan UTC).

export function toDatetimeLocalValue(date: Date): string {
  const offsetMs = date.getTimezoneOffset() * 60000;
  const local = new Date(date.getTime() - offsetMs);
  return local.toISOString().slice(0, 16);
}

// Mengubah nilai dari <input type="datetime-local"> (string tanpa timezone,
// yang oleh JS otomatis diparse sebagai waktu LOKAL) kembali ke epoch ms.
// Fallback ke waktu sekarang jika kosong/tidak valid.
export function fromDatetimeLocalValue(value: string): number {
  if (!value) return Date.now();
  const parsed = new Date(value).getTime();
  return isNaN(parsed) ? Date.now() : parsed;
}
