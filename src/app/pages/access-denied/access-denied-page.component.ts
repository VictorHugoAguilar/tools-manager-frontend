import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-access-denied-page',
  imports: [RouterLink],
  template: `
    <main class="identity-page">
      <section class="identity-card">
        <p class="eyebrow">Acceso restringido</p>
        <h1>Acceso denegado</h1>
        <p class="identity-copy">Tu cuenta no tiene permisos para consultar esta página.</p>
        <a class="identity-primary" [routerLink]="auth.landingRoute()">Volver a la aplicación</a>
      </section>
    </main>
  `,
  styleUrl: './access-denied-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AccessDeniedPageComponent {
  protected readonly auth = inject(AuthService);
}
