import { CommonModule } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, OnChanges, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthService } from '../services/auth.service';
import { describeEvent } from '../pages/monitoring/monitoring-event-catalog';

interface TaskAuditEvent {
  eventId: string;
  action: string;
  actorId: string;
  targetId: string;
  occurredAt: string;
}

@Component({
  selector: 'app-task-tracing',
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (auth.user()?.permissions?.includes('tracing:app')) {
      <section class="task-tracing">
        <h3>Auditoría de la tarea</h3>
        <p>Últimos 25 cambios publicados de la tarea.
          @if (module() === 'todo') { Incluye los nuevos eventos de comentarios, adjuntos, subtareas y recordatorios. }
          @else { Incluye los nuevos eventos de comentarios y adjuntos. }
          La auditoría es experimental; si está desactivada, no se registran cambios. Pueden faltar registros
          pendientes o anteriores y la base no separa entornos.</p>
        @if (module() === 'todo') {
          <p>Solo puedes consultar tareas a las que tienes acceso. Los eventos antiguos relacionados pueden no aparecer.</p>
        }
        @if (module() === 'board') {
          <p>Los eventos antiguos de comentarios y adjuntos pueden no aparecer. El permiso de trazabilidad
            permite consultar cualquier tarea del tablero.</p>
        }
        <button type="button" [disabled]="loading()" (click)="load()">Consultar auditoría</button>
        @if (loading()) { <p role="status">Consultando auditoría…</p> }
        @if (error()) { <p role="alert">{{ error() }}</p> }
        @if (events(); as records) {
          @if (!records.length) { <p>No hay cambios publicados para mostrar.</p> }
          @else {
            <ul>
              @for (event of records; track event.eventId) {
                <li><time>{{ event.occurredAt | date:'dd/MM/yyyy HH:mm:ss' }}</time> · {{ describe(event.action) }} · actor: {{ event.actorId }}</li>
              }
            </ul>
          }
        }
      </section>
    }
  `,
  styles: [`
    .task-tracing { margin: 1rem 0; padding: 1rem; border: 1px solid #d6dce5; border-radius: .75rem; }
    p { font-size: .85rem; line-height: 1.5; } li { margin: .5rem 0; overflow-wrap: anywhere; }
  `]
})
export class TaskTracingComponent implements OnChanges {
  readonly module = input.required<'board' | 'todo'>();
  readonly taskId = input.required<string>();
  protected readonly auth = inject(AuthService);
  protected readonly describe = describeEvent;
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private request: Subscription | null = null;
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly events = signal<TaskAuditEvent[] | null>(null);

  ngOnChanges(): void {
    this.request?.unsubscribe();
    this.loading.set(false);
    this.error.set('');
    this.events.set(null);
  }

  protected load(): void {
    if (!this.taskId() || this.loading()) return;
    this.loading.set(true);
    this.error.set('');
    this.events.set(null);
    this.request = this.http.get<{ events: TaskAuditEvent[] }>(
      `${environment.apiUrl}/api/tracing/tasks/${this.module()}/${encodeURIComponent(this.taskId())}/history`
    ).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => { this.events.set(result.events); this.loading.set(false); },
      error: (error: unknown) => {
        this.error.set(error instanceof HttpErrorResponse && error.status === 503 &&
          error.error?.code === 'TRACING_INDEX_UNAVAILABLE'
          ? 'No se pudo consultar la auditoría. Comprueba los índices de Firestore.'
          : 'No se pudo consultar la auditoría. Comprueba los permisos y la conexión.');
        this.loading.set(false);
      }
    });
  }
}
