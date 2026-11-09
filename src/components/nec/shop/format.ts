/** Persian number formatting helpers shared by the shop pages. */
export function fa(n: number): string {
  return n.toLocaleString("fa-IR");
}
export function faMoney(n: number): string {
  return `${n.toLocaleString("fa-IR")} تومان`;
}
