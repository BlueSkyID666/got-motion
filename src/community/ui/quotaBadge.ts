export function renderQuotaBadge(used: number, max: number): HTMLElement {
  const el = document.createElement("div");
  el.className = "community-quota-badge";
  el.dataset.full = used >= max ? "true" : "false";
  el.textContent = `Your published levels: ${used}/${max}`;
  return el;
}
