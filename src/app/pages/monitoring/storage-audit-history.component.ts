import { CommonModule } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthService } from '../../services/auth.service';
import { environment } from '../../../environments/environment';
import { describeEvent } from './monitoring-event-catalog';
import { WorkshopAuditEvent, workshopChanges } from './workshop-audit';

interface StorageAuditEvent extends WorkshopAuditEvent {
  boxId?: string;
}

@Component({
  selector: 'app-storage-audit-history',
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (auth.user()?.permissions?.includes('monitoring:app')) {
      <section class="history">
        <h2>Historial de auditoría: {{ scope() === 'boxes' ? 'cajas' : 'taller' }}</h2>
        <p>Se muestran los cambios publicados; los pendientes y los anteriores a la auditoría pueden no aparecer. Las lecturas se registran por separado en monitorización.</p>
        @if (scope() === 'workshop') {
          <label>Entorno
            <select [value]="environmentFilter()" [disabled]="loading()" (change)="setEnvironment($any($event.target).value)">
              <option value="all">Todos, incluidos registros antiguos</option>
              <option value="current">Solo entorno actual</option>
            </select>
          </label>
        }
        <button type="button" [disabled]="loading()" (click)="load()"
          [attr.aria-label]="scope() === 'boxes' ? 'Consultar historial de cajas' : 'Consultar historial del taller'">Consultar historial</button>
        @if (loading()) { <p role="status">Consultando historial…</p> }
        @if (error()) { <p role="alert">{{ error() }}</p> }
        @if (detailsRestricted()) { <p>Los detalles requieren acceso a la aplicación y al inventario de taller.</p> }
        @if (events(); as records) {
          @if (!records.length) { <p>No hay cambios publicados para mostrar.</p> }
          @else {
            <ul>
              @for (event of records; track event.eventId) {
                <li>
                  <time>{{ event.occurredAt | date:'dd/MM/yyyy HH:mm:ss' }}</time> ·
                  {{ describeEvent(event.action) }} · actor: {{ event.actorId }} ·
                  objetivo: {{ event.categoryId || event.targetId }}
                  @if (event.boxId) { · caja: {{ event.boxId }} }
                  @if (scope() === 'workshop') {
                    · entorno: {{ event.auditEnvironment || 'desconocido' }}
                    @for (change of changes(event); track change.label) {
                      <div>{{ change.label }}: {{ change.before }} → {{ change.after }}</div>
                    }
                  }
                </li>
              }
              @if (nextCursor()) {
                <button type="button" [disabled]="loading()" (click)="loadMore()">Mostrar más</button>
              }
            </ul>
          }
        }
      </section>
    }
  `,
  styles: [`
    .history { padding: 1rem; color: var(--text); }
    h2 { margin: 0 0 .5rem; font-size: .9rem; }
    p { color: var(--muted); font-size: .78rem; line-height: 1.5; }
    button { min-height: 2.4rem; padding: .5rem .75rem; border: 1.5px solid var(--primary); border-radius: .65rem; background: var(--accent-yellow); color: var(--primary); font-weight: 800; cursor: pointer; }
    button:disabled { opacity: .6; cursor: wait; }
    button:focus-visible { outline: 3px solid #f47d00; outline-offset: 3px; }
    ul { padding-left: 1.2rem; max-height: 18rem; overflow: auto; }
    li { overflow-wrap: anywhere; margin: .5rem 0; font-size: .78rem; }
    [role="alert"] { color: #a22d36; }
  `]
})
export class StorageAuditHistoryComponent {
  readonly scope = input.required<'workshop' | 'boxes'>();
  protected readonly auth = inject(AuthService);
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly events = signal<StorageAuditEvent[] | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly environmentFilter = signal<'all' | 'current'>('all');
  protected readonly nextCursor = signal<string | null>(null);
  protected readonly detailsRestricted = signal(false);
  protected readonly describeEvent = describeEvent;
  protected readonly changes = workshopChanges;

  protected setEnvironment(value: string): void {
    if (value !== 'all' && value !== 'current') return;
    this.environmentFilter.set(value);
    this.events.set(null);
    this.nextCursor.set(null);
    this.error.set('');
  }

  protected load(): void {
    this.fetchPage(false);
  }

  protected loadMore(): void {
    this.fetchPage(true);
  }

  private fetchPage(append: boolean): void {
    if (this.loading()) return;
    const cursor = append ? this.nextCursor() : null;
    if (append && !cursor) return;
    this.loading.set(true);
    this.error.set('');
    if (!append) { this.events.set(null); this.nextCursor.set(null); }
    const params = new URLSearchParams();
    if (this.scope() === 'workshop' && this.environmentFilter() === 'current') params.set('environment', 'current');
    if (cursor) params.set('cursor', cursor);
    const query = params.toString();
    this.http.get<{ events: StorageAuditEvent[]; nextCursor?: string | null; detailsRestricted?: boolean }>(
      `${environment.apiUrl}/api/monitoring/storage-history/${this.scope()}${query ? `?${query}` : ''}`)
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (result) => {
          this.events.set(append ? [...(this.events() ?? []), ...result.events] : result.events);
          this.nextCursor.set(result.nextCursor ?? null);
          this.detailsRestricted.set(Boolean(result.detailsRestricted));
          this.loading.set(false);
        },
        error: (error: unknown) => {
          this.error.set(error instanceof HttpErrorResponse && error.status === 503 &&
            error.error?.code === 'MONITORING_INDEX_UNAVAILABLE'
            ? 'El historial no está disponible. Comprueba los índices de Firestore.'
            : 'No se pudo consultar el historial. Comprueba los permisos y la conexión.');
          this.loading.set(false);
        }
      });
  }
}
