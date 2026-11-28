import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { NavigationPreferencesService } from '../services/navigation-preferences.service';

@Component({
  selector: 'app-navigation-preferences',
  imports: [MatCheckboxModule],
  templateUrl: './navigation-preferences.component.html',
  styleUrl: './navigation-preferences.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class NavigationPreferencesComponent {
  protected readonly navigation = inject(NavigationPreferencesService);
  protected readonly groups = computed(() => {
    const groups = new Map<string, ReturnType<NavigationPreferencesService['available']>>();
    for (const item of this.navigation.available()) {
      const entries = groups.get(item.category) ?? [];
      entries.push(item);
      groups.set(item.category, entries);
    }
    return [...groups.entries()];
  });
}
