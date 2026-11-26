import { inject } from '@angular/core';
import type { CanDeactivateFn } from '@angular/router';
import type { DrawingEditorPageComponent } from './drawing-editor-page.component';
import { AuthService } from '../../services/auth.service';

export const drawingEditorCanDeactivateGuard: CanDeactivateFn<DrawingEditorPageComponent> =
  (component) => {
    const auth = inject(AuthService);
    return auth.user()?.modulePermissionsEnabled && !auth.canAccessModule('drawing') ? true : component.canLeave();
  };
