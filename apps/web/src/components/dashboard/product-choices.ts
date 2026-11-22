export type ProductChoice = { isAvailable: boolean; id: string; name: string; slug: string; configurationMode: "LEGACY" | "NETWORK" };
type ChoicePage = { data: ProductChoice[]; meta: { page: number; hasMore: boolean; total?: number } };
const pageSize = 100;
const batchSize = 3;

export async function loadProductChoices(request: (path: string, init: RequestInit) => Promise<Response>, signal: AbortSignal) {
  async function fetchPage(page: number) {
    signal.throwIfAborted();
    const response = await request(`/dashboard/products?view=choices&limit=${pageSize}&page=${page}`, { signal });
    if (!response.ok) throw new Error("تعذر تحميل قائمة الأصناف.");
    const { data: result } = await response.json() as { data: ChoicePage };
    if (result.meta.page !== page || !Array.isArray(result.data)) throw new Error("تعذر تحميل قائمة الأصناف كاملة.");
    return result;
  }

  const first = await fetchPage(1);
  const total = first.meta.total;
  if (total === undefined || !Number.isSafeInteger(total) || total < 0) throw new Error("تعذر تحميل قائمة الأصناف كاملة.");
  const expectedTotal: number = total;
  const pages = Math.max(1, Math.ceil(expectedTotal / pageSize));
  const choices: ProductChoice[] = [];
  const seen = new Set<string>();
  function append(result: ChoicePage) {
    signal.throwIfAborted();
    const remaining = expectedTotal - choices.length;
    if (result.meta.hasMore !== (remaining > pageSize) || result.data.length !== Math.min(pageSize, remaining)) {
      throw new Error("تغيرت القائمة أثناء التحميل. أعد المحاولة.");
    }
    for (const row of result.data) {
      if (seen.has(row.id)) throw new Error("تغيرت القائمة أثناء التحميل. أعد المحاولة.");
      seen.add(row.id);
      choices.push(row);
    }
  }
  append(first);
  for (let next = 2; next <= pages; next += batchSize) {
    const count = Math.min(batchSize, pages - next + 1);
    const batch = await Promise.all(Array.from({ length: count }, (_, index) => fetchPage(next + index)));
    for (const result of batch) append(result);
  }
  return choices;
}
