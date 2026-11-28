import { CommonModule } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { environment } from '../../environments/environment';
import { WorkshopStorageSnapshot } from '../models/workshop-storage.model';
import { AuthService } from '../services/auth.service';
import { WorkshopMaterialCategoryStoreService } from '../services/workshop-material-category-store.service';
import { describeEvent } from '../pages/monitoring/monitoring-event-catalog';
import { WorkshopAuditEvent, workshopChanges } from '../pages/monitoring/workshop-audit';

@Component({
  selector: 'app-workshop-tracing',
  imports: [CommonModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (auth.user()?.permissions?.includes('tracing:app') || auth.user()?.permissions?.includes('monitoring:app')) {
      <section class="workshop-tracing">
        <h2>Seguimiento del almacenamiento del taller</h2>
        @if (auth.user()?.permissions?.includes('monitoring:app')) {
          <p>Las trazas técnicas y las operaciones de escritura se consultan en monitorización por servicio, evento o identificador de traza; no se vinculan automáticamente a un elemento.</p>
          <a routerLink="/monitorizacion">Abrir monitorización y trazas</a>
        }
        @if (auth.user()?.permissions?.includes('tracing:app')) {
          <p>Consulta los cambios publicados; los pendientes y anteriores a la auditoría pueden no aparecer. Para un elemento eliminado, introduce su identificador.</p>
          <label>Elemento
            <select [value]="selectedType() + '|' + selectedId()" (change)="selectOption($any($event.target).value)">
              <option value="">Selecciona un elemento</option>
              @for (option of options(); track option.id) {
                <option [value]="option.id">{{ option.label }}</option>
              }
            </select>
          </label>
          <label>Tipo
            <select [value]="selectedType()" (change)="selectType($any($event.target).value)">
              <option value="entity">Elemento</option><option value="category">Categoría</option>
            </select>
          </label>
          <label>Identificador
            <input [value]="selectedId()" maxlength="128" (input)="selectId($any($event.target).value)" />
          </label>
          <label>Entorno
            <select [value]="environmentFilter()" (change)="selectEnvironment($any($event.target).value)">
              <option value="all">Todos, incluidos registros antiguos</option><option value="current">Solo entorno actual</option>
            </select>
          </label>
          <button type="button" [disabled]="!selectedId() || loading()" (click)="load()">Consultar historial</button>
          @if (loading()) { <p role="status">Consultando historial…</p> }
          @if (error()) { <p role="alert">{{ error() }}</p> }
          @if (detailsRestricted()) { <p>Los detalles requieren acceso a la aplicación.</p> }
          @if (events(); as records) {
            @if (!records.length) { <p>No hay cambios publicados para mostrar.</p> }
            @else {
              <ul>
                @for (event of records; track event.eventId) {
                  <li>
                    <time>{{ event.occurredAt | date:'dd/MM/yyyy HH:mm:ss' }}</time> ·
                    {{ describeEvent(event.action) }} · actor: {{ event.actorId }} ·
                    objetivo: {{ event.categoryId || event.targetId }} · entorno: {{ event.auditEnvironment || 'desconocido' }}
                    @for (change of changes(event); track change.label) {
                      <div>{{ change.label }}: {{ change.before }} → {{ change.after }}</div>
                    }
                  </li>
                }
                @if (nextCursor()) { <button type="button" [disabled]="loading()" (click)="loadMore()">Mostrar más</button> }
              </ul>
            }
          }
        }
      </section>
    }
  `,
  styles: [`
    .workshop-tracing { margin: 1rem; padding: 1rem; border: 1px solid var(--line, #d6dce5); border-radius: .75rem; background: var(--surface-color, white); color: var(--text); }
    h2 { margin: 0 0 .5rem; font-size: .9rem; } p { color: var(--muted); font-size: .78rem; line-height: 1.5; }
    label { display: inline-flex; gap: .5rem; align-items: center; margin: .5rem .5rem .5rem 0; }
    select, input, button { max-width: 100%; padding: .5rem; }
    li { margin: .5rem 0; overflow-wrap: anywhere; font-size: .78rem; }
    [role="alert"] { color: #a22d36; }
  `]
})
export class WorkshopTracingComponent {
  readonly snapshot = input.required<WorkshopStorageSnapshot>();
  protected readonly auth = inject(AuthService);
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly categoryStore = inject(WorkshopMaterialCategoryStoreService);
  private request: Subscription | null = null;
  protected readonly selectedId = signal('');
  protected readonly selectedType = signal<'entity' | 'category'>('entity');
  protected readonly environmentFilter = signal<'all' | 'current'>('all');
  protected readonly nextCursor = signal<string | null>(null);
  protected readonly detailsRestricted = signal(false);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly events = signal<WorkshopAuditEvent[] | null>(null);
  protected readonly describeEvent = describeEvent;
  protected readonly changes = workshopChanges;
  protected readonly options = computed(() => {
    const data = this.snapshot();
    const labelled = (kind: string, items: { id: string; name: string }[]) =>
      items.map((item) => ({ id: `entity|${item.id}`, label: `${kind}: ${item.name}` }));
    return [
      ...labelled('Estantería', data.shelves),
      ...labelled('Nivel', data.levels),
      ...labelled('Organizador', data.organizers),
      ...labelled('Compartimento', data.compartments),
      ...labelled('Material', data.materials),
      ...this.categoryStore.categories().map((item) => ({ id: `category|${item.id}`, label: `Categoría: ${item.name}` }))
    ];
  });

  private reset(): void {
    this.request?.unsubscribe();
    this.events.set(null);
    this.nextCursor.set(null);
    this.detailsRestricted.set(false);
    this.error.set('');
    this.loading.set(false);
  }

  protected selectOption(value: string): void {
    const separator = value.indexOf('|');
    if (separator < 0) { this.reset(); this.selectedId.set(''); return; }
    const type = value.slice(0, separator);
    if (type !== 'entity' && type !== 'category') return;
    this.reset();
    this.selectedType.set(type);
    this.selectedId.set(value.slice(separator + 1));
  }

  protected selectId(id: string): void { this.reset(); this.selectedId.set(id.trim()); }

  protected selectType(type: string): void {
    if (type !== 'entity' && type !== 'category') return;
    this.reset();
    this.selectedType.set(type);
  }

  protected selectEnvironment(value: string): void {
    if (value !== 'all' && value !== 'current') return;
    this.reset();
    this.environmentFilter.set(value);
  }

  protected load(): void {
    this.fetchPage(false);
  }

  protected loadMore(): void {
    this.fetchPage(true);
  }

  private fetchPage(append: boolean): void {
    const id = this.selectedId();
    if (!id || this.loading()) return;
    const cursor = append ? this.nextCursor() : null;
    if (append && !cursor) return;
    this.loading.set(true);
    this.error.set('');
    if (!append) { this.events.set(null); this.nextCursor.set(null); }
    const params = new URLSearchParams();
    if (this.selectedType() === 'category') params.set('type', 'category');
    if (this.environmentFilter() === 'current') params.set('environment', 'current');
    if (cursor) params.set('cursor', cursor);
    const query = params.toString();
    this.request = this.http.get<{ events: WorkshopAuditEvent[]; nextCursor: string | null; detailsRestricted?: boolean }>(
      `${environment.apiUrl}/api/tracing/workshop/${encodeURIComponent(id)}/history${query ? `?${query}` : ''}`
    ).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => {
        this.events.set(append ? [...(this.events() ?? []), ...result.events] : result.events);
        this.nextCursor.set(result.nextCursor);
        this.detailsRestricted.set(Boolean(result.detailsRestricted));
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.error.set(error instanceof HttpErrorResponse && error.status === 503 &&
          error.error?.code === 'TRACING_INDEX_UNAVAILABLE'
          ? 'No se pudo consultar el historial. Comprueba los índices de Firestore.'
          : 'No se pudo consultar el historial. Comprueba los permisos y la conexión.');
        this.loading.set(false);
      }
    });
  }
}
