export type AuditValue = string | number | boolean | null;
export interface WorkshopAuditEvent {
  eventId: string;
  action: string;
  actorId: string;
  targetId: string;
  occurredAt: string;
  categoryId?: string;
  auditEnvironment?: string;
  changesBefore?: Record<string, AuditValue> | null;
  changesAfter?: Record<string, AuditValue> | null;
}

const FIELD_LABELS: Record<string, string> = {
  name: 'Nombre', description: 'Descripción', position: 'Posición', shelfId: 'Estantería',
  levelId: 'Nivel', organizerId: 'Organizador', compartmentId: 'Compartimento',
  type: 'Tipo', columns: 'Columnas', width: 'Ancho', depth: 'Fondo', row: 'Fila', column: 'Columna',
  size: 'Tamaño', category: 'Categoría', reference: 'Referencia', diameter: 'Diámetro',
  length: 'Longitud', innerDiameter: 'Diámetro interior', outerDiameter: 'Diámetro exterior',
  material: 'Material', headType: 'Tipo de cabeza', threadType: 'Tipo de rosca',
  quantity: 'Cantidad', notes: 'Notas', hasImage: 'Tiene imagen'
};

function formatValue(value: AuditValue | undefined): string {
  if (value === undefined || value === null || value === '') return '—';
  return typeof value === 'boolean' ? (value ? 'Sí' : 'No') : String(value);
}

export function workshopChanges(event: WorkshopAuditEvent): { label: string; before: string; after: string }[] {
  if (event.changesBefore === undefined || event.changesAfter === undefined) return [];
  const before = event.changesBefore ?? {};
  const after = event.changesAfter ?? {};
  return [...new Set([...Object.keys(before), ...Object.keys(after)])].map((key) => ({
    label: FIELD_LABELS[key] ?? key, before: formatValue(before[key]), after: formatValue(after[key])
  }));
}
