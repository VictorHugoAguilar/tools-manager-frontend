import { CommonModule, DOCUMENT } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { BaseChartDirective } from 'ng2-charts';
import { ChartData, ChartOptions } from 'chart.js';
import { FormsModule } from '@angular/forms';
import { MonitoringApiService, MonitoringAuditStatus, MonitoringBaseline, MonitoringEvent, MonitoringEventFilters, MonitoringMemory, MonitoringMetricInterval, MonitoringMetricRequest, MonitoringMetricResult, MonitoringOverview, MonitoringPeriod, MonitoringServices } from '../../services/monitoring-api.service';
import { StorageAuditHistoryComponent } from './storage-audit-history.component';
import { AreaAuditHistoryComponent } from './area-audit-history.component';
import { describeEvent } from './monitoring-event-catalog';
import { buildTraceView } from './monitoring-trace';
import { activityChartData, errorRateChartData, latencyChartData, collectorStatus, levelCountsDoughnutData, levelDoughnutData, statusDoughnutData, usagePercent } from './monitoring-charts';
import { buildMemoryView } from './monitoring-memory';
import { recentStorageActivity } from './monitoring-activity';

const TRACE_EVENT_LIMIT = 200;

interface PreviousEventView {
  results: MonitoringEvent[] | null;
  filters: MonitoringEventFilters | null;
  activeFilters: MonitoringEventFilters | null;
  activeRange: { from: string; to: string } | null;
  error: string;
  nextCursor: string | null;
  pageNumber: number;
  pageCursors: (string | null)[];
}

export type AutoRefreshSeconds = 0 | 30 | 60 | 300;
export type ServiceView = 'all' | 'backend' | 'database' | 'websocket' | 'frontend';

@Component({
  selector: 'app-monitoring-page',
  imports: [CommonModule, FormsModule, BaseChartDirective, StorageAuditHistoryComponent, AreaAuditHistoryComponent],
  templateUrl: './monitoring-page.component.html',
  styleUrl: './monitoring-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class MonitoringPageComponent {
  private readonly api = inject(MonitoringApiService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  protected readonly period = signal<MonitoringPeriod>('1h');
  protected readonly serviceView = signal<ServiceView>('all');
  protected readonly autoRefreshSeconds = signal<AutoRefreshSeconds>(0);
  protected readonly liveError = signal('');
  private memoryInFlight = false;
  private liveTimer: ReturnType<typeof setInterval> | null = null;
  private liveInFlight = false;
  protected readonly data = signal<MonitoringOverview | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly searchLoading = signal(false);
  protected readonly searchError = signal('');
  protected readonly searchResults = signal<MonitoringEvent[] | null>(null);
  protected readonly nextCursor = signal<string | null>(null);
  protected readonly pageNumber = signal(1);
  protected readonly traceView = signal<string | null>(null);
  protected readonly activeRange = signal<{ from: string; to: string } | null>(null);
  protected readonly activeFilters = signal<MonitoringEventFilters | null>(null);
  protected readonly canReturnToEvents = signal(false);
  protected readonly baseline = signal<MonitoringBaseline | null>(null);
  protected readonly baselineLoading = signal(false);
  protected readonly baselineError = signal('');
  protected readonly baselineTopOperations = computed(() => (this.baseline()?.operations ?? []).slice(0, 12));
  protected readonly baselineTopRequests = computed(() =>
    [...(this.baseline()?.requests ?? [])]
      .sort((a, b) => (b.rtdbReads + b.firestoreReads) - (a.rtdbReads + a.firestoreReads))
      .slice(0, 12));
  protected readonly memoryResult = signal<MonitoringMemory | null>(null);
  protected readonly memoryError = signal('');
  protected readonly baselineMemory = computed(() => {
    const result = this.memoryResult();
    const view = result ? buildMemoryView(result.memory) : null;
    return result && view ? { memory: result.memory, view, generatedAt: result.generatedAt } : null;
  });
  protected readonly auditStatus = signal<MonitoringAuditStatus | null>(null);
  protected readonly auditStatusLoading = signal(false);
  protected readonly auditStatusError = signal('');
  protected readonly metricResult = signal<MonitoringMetricResult | null>(null);
  protected readonly metricLoading = signal(false);
  protected readonly metricError = signal('');
  protected readonly servicesResult = signal<MonitoringServices | null>(null);
  protected readonly servicesLoading = signal(false);
  protected readonly servicesError = signal('');
  protected metricService: 'backend' | 'database' | 'websocket' = 'backend';
  protected metricInterval: MonitoringMetricInterval = '1h';
  protected metricFrom = '';
  protected metricTo = '';
  protected searchService = '';
  protected searchLevel = '';
  protected searchEventName = '';
  protected searchTraceId = '';
  protected searchFrom = '';
  protected searchTo = '';
  private searchFilters: MonitoringEventFilters | null = null;
  private pageCursors: (string | null)[] = [null];
  private previousEventView: PreviousEventView | null = null;
  protected readonly resourceInstances = computed(() => {
    const resources = this.data()?.heartbeats.resources;
    return resources ? [
      ...resources.backend.map((instance) => ({ ...instance, service: 'Backend' })),
      ...resources.websocket.map((instance) => ({ ...instance, service: 'WebSocket' }))
    ] : [];
  });
  protected readonly recentActivity = computed(() => recentStorageActivity(this.data()?.events ?? []));
  protected readonly latencyChart = computed<ChartData<'line'>>(() => {
    const metrics = this.data()?.httpMetrics;
    return metrics ? latencyChartData(metrics) ?? { labels: [], datasets: [] } : { labels: [], datasets: [] };
  });
  protected readonly httpActivityChart = computed(() => {
    const metrics = this.data()?.httpMetrics;
    return metrics ? activityChartData({ ...metrics, service: 'backend', metric: 'http_requests' }) : null;
  });
  protected readonly errorRateChart = computed(() => {
    const metrics = this.data()?.httpMetrics;
    return metrics ? errorRateChartData(metrics) : null;
  });
  protected readonly statusChart = computed(() => {
    const metrics = this.data()?.httpMetrics;
    return metrics ? statusDoughnutData(metrics.count, metrics.errors) : null;
  });
  protected readonly levelChart = computed(() => {
    const search = this.searchResults();
    if (search) return levelDoughnutData(search);
    const overview = this.data();
    return overview?.levelCounts ? levelCountsDoughnutData(overview.levelCounts) : levelDoughnutData(overview?.events ?? []);
  });
  protected readonly levelChartSource = computed(() => this.searchResults()
    ? 'Muestra: resultados de la búsqueda actual.'
    : this.data()?.levelCounts ? 'Total de eventos del periodo seleccionado.' : 'Muestra: últimos eventos del resumen.');
  protected readonly errorRate = computed(() => {
    const metrics = this.data()?.httpMetrics;
    return metrics?.count ? metrics.errors / metrics.count * 100 : null;
  });
  protected readonly usagePercent = usagePercent;
  protected readonly traceTruncated = signal(false);
  protected readonly traceDetail = computed(() => (this.traceView()
    ? buildTraceView(this.searchResults() ?? [], { truncated: this.traceTruncated(), limit: TRACE_EVENT_LIMIT })
    : null));
  protected readonly describeEvent = describeEvent;
  protected readonly traceCopied = signal(false);
  protected readonly collectorState = computed(() => {
    const collector = this.data()?.collector;
    return collector ? collectorStatus(collector) : null;
  });
  protected readonly doughnutOptions: ChartOptions<'doughnut'> = {
    responsive: true,
    maintainAspectRatio: false,
    cutout: '62%',
    plugins: { legend: { position: 'bottom' } }
  };
  protected readonly percentChartOptions: ChartOptions<'line'> = {
    responsive: true,
    maintainAspectRatio: false,
    scales: { y: { beginAtZero: true, suggestedMax: 5, title: { display: true, text: '% de peticiones' } } }
  };
  protected readonly metricActivityChart = computed(() => {
    const metrics = this.metricResult();
    return metrics ? activityChartData(metrics) : null;
  });
  protected readonly metricLatencyChart = computed(() => {
    const metrics = this.metricResult();
    if (metrics?.service !== 'backend') return null;
    return metrics.metric === 'database_operations'
      ? latencyChartData(metrics, 'Latencia media de base de datos (ms)')
      : latencyChartData(metrics);
  });
  protected readonly websocketChart = computed(() => {
    const metrics = this.data()?.webSocketMetrics;
    return metrics ? activityChartData({ ...metrics, service: 'websocket', metric: 'websocket_activity' }) : null;
  });
  protected readonly activityChartOptions: ChartOptions<'line'> = {
    responsive: true,
    maintainAspectRatio: false,
    scales: { y: { beginAtZero: true, title: { display: true, text: 'Eventos registrados' } } }
  };
  protected readonly chartOptions: ChartOptions<'line'> = {
    responsive: true,
    maintainAspectRatio: false,
    scales: { y: { beginAtZero: true, title: { display: true, text: 'Milisegundos' } } }
  };

  constructor() {
    this.refresh();
    this.loadMemory();
    this.destroyRef.onDestroy?.(() => this.stopLiveTimer());
  }

  protected setAutoRefresh(value: string | number): void {
    const seconds = Number(value);
    if (seconds !== 0 && seconds !== 30 && seconds !== 60 && seconds !== 300) return;
    this.stopLiveTimer();
    this.autoRefreshSeconds.set(seconds);
    this.liveError.set('');
    if (seconds) this.liveTimer = setInterval(() => this.liveRefresh(), seconds * 1000);
  }

  // Actualiza solo el resumen: no borra búsquedas, trazas ni métricas consultadas.
  protected liveRefresh(): void {
    if (this.document.hidden) return;
    this.loadMemory();
    if (this.loading() || this.liveInFlight) return;
    this.liveInFlight = true;
    this.api.overview(this.period()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (data) => {
        this.data.set(data);
        this.error.set('');
        this.liveError.set('');
        this.liveInFlight = false;
      },
      error: () => {
        this.liveError.set('No se pudo actualizar automáticamente; se muestran los últimos datos recibidos.');
        this.liveInFlight = false;
      }
    });
  }

  private stopLiveTimer(): void {
    if (this.liveTimer !== null) clearInterval(this.liveTimer);
    this.liveTimer = null;
  }

  protected shows(...views: Exclude<ServiceView, 'all'>[]): boolean {
    const current = this.serviceView();
    return current === 'all' || views.includes(current);
  }

  protected selectServiceView(view: ServiceView): void {
    this.serviceView.set(view);
    if (view === 'backend' || view === 'database' || view === 'websocket') this.metricService = view;
    if (!this.searchLoading()) this.searchService = view === 'all' ? '' : view === 'database' ? 'backend' : view;
  }

  protected navigateTo(section: 'overview' | 'metrics' | 'events' | 'audit'): void {
    this.document.getElementById(`monitoring-${section}`)?.scrollIntoView({ block: 'start' });
  }

  protected changePeriod(value: string): void {
    if (value !== '1h' && value !== '24h' && value !== '7d') return;
    this.period.set(value);
    this.refresh();
  }

  protected searchEvents(): void {
    if (this.searchLoading() || this.loading()) return;
    const range = this.searchRange();
    if (!range) return;
    const traceId = this.searchTraceId.trim();
    if (traceId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(traceId)) {
      this.searchError.set('El identificador de traza no es un UUID válido (36 caracteres). Cópialo completo.');
      return;
    }
    this.searchFilters = {
      ...range,
      service: this.searchService,
      level: this.searchLevel,
      eventName: this.searchEventName.trim(),
      traceId
    };
    this.previousEventView = null;
    this.canReturnToEvents.set(false);
    this.traceView.set(null);
    this.startSearch();
  }

  protected loadMoreEvents(): void {
    const cursor = this.nextCursor();
    if (cursor) this.loadEvents(cursor, this.pageNumber() + 1);
  }

  protected loadPreviousEvents(): void {
    const previousPage = this.pageNumber() - 1;
    if (previousPage >= 1) this.loadEvents(this.pageCursors[previousPage - 1], previousPage);
  }

  protected showTrace(traceId: string): void {
    if (this.searchLoading() || this.loading()) return;
    const range = this.searchResults() === null ? this.overviewRange() : this.activeRange();
    if (!range) return;
    this.openTrace(traceId, range);
  }

  protected showActivityTrace(traceId: string): void {
    if (this.searchLoading() || this.loading()) return;
    const range = this.overviewRange();
    if (!range) return;
    this.openTrace(traceId, range);
  }

  private openTrace(traceId: string, range: { from: string; to: string }): void {
    if (!this.traceView()) {
      this.previousEventView = {
        results: this.searchResults(),
        filters: this.searchFilters,
        activeFilters: this.activeFilters(),
        activeRange: this.activeRange(),
        error: this.searchError(),
        nextCursor: this.nextCursor(),
        pageNumber: this.pageNumber(),
        pageCursors: [...this.pageCursors]
      };
      this.canReturnToEvents.set(true);
    }
    this.searchFilters = { ...range, traceId };
    this.traceView.set(traceId);
    this.startSearch();
  }

  protected async copyTraceId(traceId: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(traceId);
      this.traceCopied.set(true);
      setTimeout(() => this.traceCopied.set(false), 2000);
    } catch {
      this.searchError.set('No se pudo copiar el identificador. Selecciónalo y cópialo manualmente.');
    }
  }

  protected returnToEvents(): void {
    if (this.searchLoading() || this.loading() || !this.previousEventView) return;
    const previous = this.previousEventView;
    this.searchResults.set(previous.results);
    this.searchFilters = previous.filters;
    this.activeFilters.set(previous.activeFilters);
    this.activeRange.set(previous.activeRange);
    this.nextCursor.set(previous.nextCursor);
    this.pageNumber.set(previous.pageNumber);
    this.pageCursors = previous.pageCursors;
    this.traceView.set(null);
    this.searchError.set(previous.error);
    this.previousEventView = null;
    this.canReturnToEvents.set(false);
  }

  protected clearSearch(): void {
    if (this.searchLoading() || this.loading()) return;
    this.searchService = '';
    this.searchLevel = '';
    this.searchEventName = '';
    this.searchTraceId = '';
    this.searchFrom = '';
    this.searchTo = '';
    this.resetResults();
  }

  protected queryMetrics(): void {
    if (this.metricLoading()) return;
    const from = Date.parse(this.metricFrom);
    const to = Date.parse(this.metricTo);
    if (!this.metricFrom || !this.metricTo || !Number.isFinite(from) || !Number.isFinite(to) ||
      to - from < 60000 || to - from > 7 * 86400000) {
      this.metricError.set('Indica un intervalo válido entre un minuto y siete días.');
      return;
    }
    const range = { from: new Date(from).toISOString(), to: new Date(to).toISOString(), interval: this.metricInterval };
    const filters: MonitoringMetricRequest = this.metricService === 'websocket'
      ? { ...range, service: 'websocket', metric: 'websocket_activity' }
      : { ...range, service: 'backend', metric: this.metricService === 'database' ? 'database_operations' : 'http_requests' };
    this.metricLoading.set(true);
    this.metricError.set('');
    this.metricResult.set(null);
    this.api.metrics(filters).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => { this.metricResult.set(result); this.metricLoading.set(false); },
      error: (error: unknown) => {
        this.metricError.set(this.queryError(error, 'métricas'));
        this.metricLoading.set(false);
      }
    });
  }

  protected queryServices(): void {
    if (this.servicesLoading()) return;
    this.servicesLoading.set(true);
    this.servicesError.set('');
    this.servicesResult.set(null);
    this.api.services().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => { this.servicesResult.set(result); this.servicesLoading.set(false); },
      error: (error: unknown) => {
        this.servicesError.set(this.queryError(error, 'servicios'));
        this.servicesLoading.set(false);
      }
    });
  }

  private queryError(error: unknown, subject: string): string {
    if (error instanceof HttpErrorResponse && error.status === 400) {
      return 'Comprueba las fechas y los filtros; la fecha final no puede estar en el futuro.';
    }
    if (error instanceof HttpErrorResponse && error.status === 503 && typeof error.error?.message === 'string') {
      return error.error.message;
    }
    return `No se pudieron consultar ${subject}. Comprueba los permisos y la conexión.`;
  }

  private searchRange(): { from: string; to: string } | null {
    if (this.searchFrom || this.searchTo) {
      const from = Date.parse(this.searchFrom);
      const to = Date.parse(this.searchTo);
      if (!this.searchFrom || !this.searchTo || !Number.isFinite(from) || !Number.isFinite(to) ||
        from >= to || to - from > 7 * 86400000) {
        this.searchError.set('Indica fechas válidas en orden, con un intervalo máximo de siete días.');
        return null;
      }
      return { from: new Date(from).toISOString(), to: new Date(to).toISOString() };
    }
    return this.overviewRange();
  }

  private overviewRange(): { from: string; to: string } | null {
    const overview = this.data();
    if (!overview) return null;
    const end = Date.parse(overview.generatedAt);
    const duration = overview.period === '1h' ? 3600000 : overview.period === '24h' ? 86400000 : 604800000;
    return { from: new Date(end - duration).toISOString(), to: new Date(end).toISOString() };
  }

  private startSearch(): void {
    this.searchResults.set([]);
    this.nextCursor.set(null);
    this.pageCursors = [null];
    this.pageNumber.set(1);
    this.activeRange.set(null);
    this.activeFilters.set(null);
    this.loadEvents(null, 1);
  }

  private resetResults(): void {
    this.searchResults.set(null);
    this.searchError.set('');
    this.nextCursor.set(null);
    this.traceView.set(null);
    this.activeRange.set(null);
    this.activeFilters.set(null);
    this.searchFilters = null;
    this.pageCursors = [null];
    this.pageNumber.set(1);
    this.previousEventView = null;
    this.canReturnToEvents.set(false);
  }

  // Una traza se carga entera (hasta el tope) para que el veredicto y los tiempos no dependan de la página.
  private loadTrace(traceId: string, range: { from: string; to: string }): void {
    if (!this.searchFilters || this.searchLoading()) return;
    const filters = this.searchFilters;
    this.searchLoading.set(true);
    this.searchError.set('');
    this.traceTruncated.set(false);
    const collected: MonitoringEvent[] = [];
    const finish = (truncated: boolean) => {
      this.searchResults.set(collected);
      this.nextCursor.set(null);
      this.pageCursors = [null];
      this.pageNumber.set(1);
      this.traceTruncated.set(truncated);
      this.activeRange.set(range);
      this.activeFilters.set(filters);
      this.searchLoading.set(false);
    };
    const fetchPage = (cursor: string | null) => {
      this.api.trace(traceId, { ...range, ...(cursor ? { cursor } : {}) })
        .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
          next: (page) => {
            collected.push(...page.events);
            if (page.nextCursor && collected.length >= TRACE_EVENT_LIMIT) {
              collected.length = Math.min(collected.length, TRACE_EVENT_LIMIT);
              finish(true);
            } else if (page.nextCursor) {
              fetchPage(page.nextCursor);
            } else {
              finish(false);
            }
          },
          error: (error: unknown) => {
            if (collected.length) {
              finish(true);
              this.searchError.set('No se pudo cargar toda la traza; se muestran los eventos obtenidos.');
              return;
            }
            this.searchError.set(this.eventSearchErrorMessage(error));
            this.searchLoading.set(false);
          }
        });
    };
    fetchPage(null);
  }

  private eventSearchErrorMessage(error: unknown): string {
    return error instanceof HttpErrorResponse && error.status === 400
      ? 'Comprueba los filtros, fechas y el identificador de traza. Si un cursor ha caducado, inicia una nueva búsqueda.'
      : error instanceof HttpErrorResponse && error.status === 503 &&
        error.error?.code === 'MONITORING_INDEX_UNAVAILABLE'
        ? 'Faltan índices de Firestore o aún se están creando. Contacta con el administrador y vuelve a intentarlo cuando estén listos.'
        : 'No se pudieron consultar los eventos. Comprueba los permisos, la conexión y los índices de Firestore.';
  }

  private loadEvents(cursor: string | null, pageNumber: number): void {
    if (!this.searchFilters || this.searchLoading()) return;
    const openTraceId = this.traceView();
    if (openTraceId) {
      this.loadTrace(openTraceId, { from: this.searchFilters.from, to: this.searchFilters.to });
      return;
    }
    this.searchLoading.set(true);
    this.searchError.set('');
    const filters = { ...this.searchFilters, ...(cursor ? { cursor } : {}) };
    this.api.events(filters)
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (page) => {
          this.searchResults.set(page.events);
          this.nextCursor.set(page.nextCursor);
          this.pageCursors = this.pageCursors.slice(0, pageNumber - 1);
          this.pageCursors.push(cursor);
          this.pageNumber.set(pageNumber);
          this.activeRange.set({ from: filters.from, to: filters.to });
          this.activeFilters.set(this.searchFilters);
          this.searchLoading.set(false);
        },
        error: (error: unknown) => {
          this.searchError.set(this.eventSearchErrorMessage(error));
          this.searchLoading.set(false);
        }
      });
  }

  protected refresh(): void {
    if (this.loading()) return;
    this.liveError.set('');
    this.resetResults();
    this.loading.set(true);
    this.error.set('');
    this.loadAuditStatus();
    this.api.overview(this.period()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (data) => {
        this.data.set(data);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.data.set(null);
        this.error.set(error instanceof HttpErrorResponse && error.status === 503 &&
          typeof error.error?.message === 'string'
          ? error.error.message
          : 'No se pudo cargar la monitorización. Comprueba los permisos y la conexión con el servidor.');
        this.loading.set(false);
      }
    });
  }

  // La memoria se lee de la propia instancia, sin tocar Firebase: puede refrescarse con frecuencia.
  protected loadMemory(): void {
    if (this.memoryInFlight) return;
    this.memoryInFlight = true;
    this.api.memory().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => {
        this.memoryResult.set(result);
        this.memoryError.set('');
        this.memoryInFlight = false;
      },
      error: () => {
        this.memoryError.set('No se pudo consultar la memoria del proceso.');
        this.memoryInFlight = false;
      }
    });
  }

  protected loadBaseline(): void {
    if (this.baselineLoading()) return;
    this.baselineError.set('');
    this.baselineLoading.set(true);
    this.api.baseline().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => {
        this.baseline.set(result);
        this.baselineLoading.set(false);
      },
      error: () => {
        this.baselineError.set('No se pudo consultar la línea base. Revisa los permisos y que la telemetría esté activa.');
        this.baselineLoading.set(false);
      }
    });
  }

  private loadAuditStatus(): void {
    if (this.auditStatusLoading()) return;
    this.auditStatus.set(null);
    this.auditStatusError.set('');
    this.auditStatusLoading.set(true);
    this.api.auditStatus().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (status) => {
        this.auditStatus.set(status);
        this.auditStatusLoading.set(false);
      },
      error: () => {
        this.auditStatusError.set('No se pudo consultar la outbox de auditoría. Revisa los permisos y las conexiones de Firebase.');
        this.auditStatusLoading.set(false);
      }
    });
  }
}
