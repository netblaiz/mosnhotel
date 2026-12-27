/** A short, human-friendly code for a maintenance request, derived from its id. */
export function maintenanceReference(id: string): string {
  return `MR-${id.replace(/-/g, '').slice(0, 6).toUpperCase()}`;
}