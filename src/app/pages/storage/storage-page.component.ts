import { ChangeDetectionStrategy, Component, DestroyRef, HostListener, OnDestroy, computed, effect, inject, signal, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom, map } from 'rxjs';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import * as QRCode from 'qrcode';
import { StorageBox, StorageBoxProduct, StorageBoxSearchResult, StorageProductState } from '../../models/storage-box.model';
import { StorageBoxStoreService } from '../../services/storage-box-store.service';
import { TagStoreService } from '../../services/tag-store.service';
import { ShelfConfigService } from '../../services/shelf-config.service';
import { ImageFallbackService } from '../../services/image-fallback.service';
import { StorageAuditHistoryComponent } from '../monitoring/storage-audit-history.component';
import { AuthService } from '../../services/auth.service';
import { ToolApiService } from '../../services/tool-api.service';
import { ToastService } from '../../services/toast.service';

interface HighlightPart {
  text: string;
  highlight: boolean;
}

type StorageFilterKey = 'new' | 'used' | 'withImage' | 'withoutImage' | 'withTags' | 'empty' | 'lowStock';

@Component({
  selector: 'app-storage-page',
  imports: [CommonModule, ReactiveFormsModule, StorageAuditHistoryComponent],
  templateUrl: './storage-page.component.html',
  styleUrl: './storage-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class StoragePageComponent implements OnDestroy {
  protected readonly store = inject(StorageBoxStoreService);
  protected readonly tagStore = inject(TagStoreService);
  protected readonly shelfConfigStore = inject(ShelfConfigService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly formBuilder = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly toolApi = inject(ToolApiService);
  private readonly toastService = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly moduleTags = signal<{ id: string; name: string }[]>([]);
  private readonly availableTags = computed(() => this.auth.user()?.modulePermissionsEnabled
    ? this.moduleTags() : this.tagStore.tags());
  protected readonly imageFallback = inject(ImageFallbackService);


  protected readonly defaultImage = 'assets/no-image.svg';
  protected readonly qrCodes = signal<Record<string, string>>({});
  protected readonly productStates: StorageProductState[] = ['Nuevo', 'Usado'];
  protected readonly shelfRows = computed(() => Array.from(
    { length: this.shelfConfigStore.currentConfig().rows },
    (_, index) => index + 1
  ));
  protected readonly shelfColumns = computed(() => Array.from(
    { length: this.shelfConfigStore.currentConfig().columns },
    (_, index) => index + 1
  ));
  protected readonly selectedBoxImageFile = signal<File | null>(null);
  protected readonly selectedProductImageFile = signal<File | null>(null);
  protected readonly boxImagePreview = signal<string>(this.defaultImage);
  protected readonly productImagePreview = signal<string>(this.defaultImage);
  protected readonly boxImageError = signal<string | null>(null);
  protected readonly productImageError = signal<string | null>(null);
  protected readonly storageSearchTerm = signal('');
  protected readonly activeStorageFilters = signal<StorageFilterKey[]>([]);
  protected readonly productTagInput = signal('');
  protected readonly selectedProductTags = signal<string[]>([]);
  protected readonly qrPreview = signal<{ image: string; code: string; name: string } | null>(null);
  protected readonly imagePreview = signal<{ image: string; code: string; name: string } | null>(null);
  private readonly maxImageSizeMb = 20;
  private searchTimer: ReturnType<typeof setTimeout> | null = null;

  protected readonly boxIdFromRoute = toSignal(
    this.route.paramMap.pipe(map((params) => params.get('boxId'))),
    { initialValue: null }
  );

  protected readonly expandedBox = computed(() =>
    this.store.boxes().find((box) => box.id === this.boxIdFromRoute()) ?? null
  );

  protected readonly hasStorageSearch = computed(() => this.storageSearchTerm().trim().length > 0);
  protected readonly hasActiveStorageFilters = computed(() => this.activeStorageFilters().length > 0);
  protected readonly showStorageResults = computed(() => this.hasStorageSearch() || this.hasActiveStorageFilters());
  protected readonly storageFilterOptions: { key: StorageFilterKey; label: string }[] = [
    { key: 'new', label: 'Nuevo' },
    { key: 'used', label: 'Usado' },
    { key: 'withImage', label: 'Con imagen' },
    { key: 'withoutImage', label: 'Sin imagen' },
    { key: 'withTags', label: 'Con tags' },
    { key: 'empty', label: 'Cantidad 0' },
    { key: 'lowStock', label: 'Stock bajo' }
  ];
  protected readonly filteredStorageResults = computed(() => {
    const baseResults = this.hasStorageSearch()
      ? this.store.searchResults()
      : this.buildResultsFromStoredBoxes();
    const activeFilters = this.activeStorageFilters();

    if (activeFilters.length === 0) {
      return baseResults;
    }

    return baseResults
      .map((result) => {
        const matchingProducts = result.matchingProducts.filter((product) =>
          this.matchesStorageFilters(product, activeFilters)
        );

        return {
          ...result,
          matchingProducts,
          matchCount: matchingProducts.length
        };
      })
      .filter((result) => result.matchCount > 0);
  });
  protected readonly storageSearchMatchTotal = computed(() =>
    this.filteredStorageResults().reduce((total, result) => total + result.matchCount, 0)
  );

  protected readonly filteredProductTagOptions = computed(() => {
    const search = this.normalizeTagName(this.productTagInput());
    const selectedNames = new Set(this.selectedProductTags().map((tag) => this.normalizeTagName(tag)));

    if (!search) {
      return [];
    }

    return this.availableTags()
      .filter((tag) => !selectedNames.has(this.normalizeTagName(tag.name)))
      .filter((tag) => this.normalizeTagName(tag.name).includes(search))
      .slice(0, 6);
  });

  protected readonly canCreateProductTagFromInput = computed(() => {
    const search = this.normalizeTagName(this.productTagInput());

    if (!search) {
      return false;
    }

    return !this.selectedProductTags().some((tag) => this.normalizeTagName(tag) === search)
      && !this.availableTags().some((tag) => this.normalizeTagName(tag.name) === search);
  });

  protected readonly boxForm = this.formBuilder.nonNullable.group({
    code: [''],
    name: ['', [Validators.required, Validators.maxLength(120)]],
    description: ['', [Validators.required, Validators.maxLength(400)]],
    shelfRow: [1, [Validators.required, Validators.min(1)]],
    shelfColumn: [1, [Validators.required, Validators.min(1)]]
  });

  protected readonly productForm = this.formBuilder.nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(120)]],
    description: ['', [Validators.required, Validators.maxLength(300)]],
    quantity: [1, [Validators.required, Validators.min(0)]],
    state: ['Nuevo' as StorageProductState, Validators.required]
  });

  constructor() {
    this.store.ensureLoaded();
    if (this.auth.user()?.modulePermissionsEnabled) {
      this.toolApi.getStorageTagOptions().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (tags) => this.moduleTags.update((current) => [
          ...tags, ...current.filter((tag) => !tags.some((loaded) => loaded.id === tag.id))
        ]),
        error: () => this.toastService.show({
          title: 'No se pudieron cargar los tags',
          message: 'Comprueba la conexión e inténtalo de nuevo.',
          tone: 'error'
        })
      });
    } else {
      this.tagStore.ensureLoaded();
    }
    this.shelfConfigStore.ensureLoaded();

    effect(() => {
      const config = this.shelfConfigStore.currentConfig();
      const rowControl = this.boxForm.controls.shelfRow;
      const columnControl = this.boxForm.controls.shelfColumn;

      rowControl.setValidators([
        Validators.required,
        Validators.min(1),
        Validators.max(config.rows)
      ]);
      columnControl.setValidators([
        Validators.required,
        Validators.min(1),
        Validators.max(config.columns)
      ]);
      rowControl.updateValueAndValidity({ emitEvent: false });
      columnControl.updateValueAndValidity({ emitEvent: false });
    });

    effect(() => {
      const boxes = this.store.boxes();

      boxes.forEach((box) => {
        if (this.qrCodes()[box.id]) {
          return;
        }

        void this.generateQrCode(box.id);
      });
    });

    effect(() => {
      const editingBox = this.store.editingBox();

      if (!this.store.boxModalOpen()) {
        this.selectedBoxImageFile.set(null);
        this.boxImageError.set(null);
        this.setPreview(this.boxImagePreview, this.defaultImage);
        this.boxForm.reset({
          code: '',
          name: '',
          description: '',
          shelfRow: 1,
          shelfColumn: 1
        });
        return;
      }

      if (editingBox) {
        this.selectedBoxImageFile.set(null);
        this.boxImageError.set(null);
        this.setPreview(this.boxImagePreview, this.getBoxImage(editingBox));
        this.boxForm.reset({
          code: editingBox.code,
          name: editingBox.name,
          description: editingBox.description,
          shelfRow: editingBox.shelfRow,
          shelfColumn: editingBox.shelfColumn
        });
        return;
      }

      this.selectedBoxImageFile.set(null);
      this.boxImageError.set(null);
      this.setPreview(this.boxImagePreview, this.defaultImage);
      this.boxForm.reset({
        code: '',
        name: '',
        description: '',
        shelfRow: 1,
        shelfColumn: 1
      });
    });

    effect(() => {
      const editingProduct = this.store.editingProduct();

      if (!this.store.productModalOpen()) {
        this.selectedProductImageFile.set(null);
        this.productImageError.set(null);
        this.productTagInput.set('');
        this.selectedProductTags.set([]);
        this.setPreview(this.productImagePreview, this.defaultImage);
        this.productForm.reset({
          name: '',
          description: '',
          quantity: 1,
          state: 'Nuevo'
        });
        return;
      }

      if (editingProduct) {
        this.selectedProductImageFile.set(null);
        this.productImageError.set(null);
        this.productTagInput.set('');
        this.selectedProductTags.set([...(editingProduct.tags ?? [])]);
        this.setPreview(this.productImagePreview, this.getProductImage(editingProduct));
        this.productForm.reset({
          name: editingProduct.name,
          description: editingProduct.description,
          quantity: editingProduct.quantity,
          state: editingProduct.state
        });
        return;
      }

      this.selectedProductImageFile.set(null);
      this.productImageError.set(null);
      this.productTagInput.set('');
      this.selectedProductTags.set([]);
      this.setPreview(this.productImagePreview, this.defaultImage);
      this.productForm.reset({
        name: '',
        description: '',
        quantity: 1,
        state: 'Nuevo'
      });
    });

    effect(() => {
      const activeBoxId = this.boxIdFromRoute();
      const hasMatchingBox = this.store.boxes().some((box) => box.id === activeBoxId);

      if (!activeBoxId || this.store.loading() || hasMatchingBox) {
        return;
      }

      void this.closeExpandedBox();
    });
  }

  @HostListener('document:keydown.escape')
  protected handleEscape(): void {
    if (this.store.productModalOpen()) {
      this.store.closeProductModal();
      return;
    }

    if (this.imagePreview()) {
      this.closeImagePreview();
      return;
    }

    if (this.qrPreview()) {
      this.closeQrPreview();
      return;
    }

    if (this.store.boxModalOpen()) {
      this.store.closeBoxModal();
      return;
    }

    if (this.expandedBox()) {
      void this.closeExpandedBox();
    }
  }

  protected openCreateBoxModal(): void {
    this.store.openCreateBoxModal();
  }

  protected openEditBoxModal(box: StorageBox, event?: Event): void {
    event?.stopPropagation();
    this.store.openEditBoxModal(box);
  }

  protected async submitBox(): Promise<void> {
    if (this.boxForm.invalid) {
      this.boxForm.markAllAsTouched();
      return;
    }

    const raw = this.boxForm.getRawValue();
    const payload = {
      ...(raw.code.trim() ? { code: raw.code.trim() } : {}),
      name: raw.name.trim(),
      description: raw.description.trim(),
      imageUrl: this.store.editingBox()?.imageUrl ?? '',
      shelfRow: Number(raw.shelfRow),
      shelfColumn: Number(raw.shelfColumn)
    };

    const savedBox = await this.store.saveBox(payload, this.selectedBoxImageFile());
    void this.router.navigate(['/almacenamiento', savedBox.id]);
  }

  protected async openBox(box: StorageBox): Promise<void> {
    await this.router.navigate(['/almacenamiento', box.id]);
  }

  protected async closeExpandedBox(): Promise<void> {
    await this.router.navigate(['/almacenamiento']);
  }

  protected updateStorageSearch(value: string): void {
    this.storageSearchTerm.set(value);

    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }

    if (!value.trim()) {
      this.store.clearSearch();
      return;
    }

    this.searchTimer = setTimeout(() => {
      this.store.searchProducts(value);
      this.searchTimer = null;
    }, 300);
  }

  protected submitStorageSearch(event: Event): void {
    event.preventDefault();

    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }

    this.store.searchProducts(this.storageSearchTerm());
  }

  protected clearStorageSearch(): void {
    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }

    this.storageSearchTerm.set('');
    this.store.clearSearch();
  }

  protected toggleStorageFilter(filter: StorageFilterKey): void {
    this.activeStorageFilters.update((filters) =>
      filters.includes(filter)
        ? filters.filter((item) => item !== filter)
        : [...filters, filter]
    );
  }

  protected isStorageFilterActive(filter: StorageFilterKey): boolean {
    return this.activeStorageFilters().includes(filter);
  }

  protected clearStorageFilters(): void {
    this.activeStorageFilters.set([]);
  }

  protected highlightSearchText(value: string | number): HighlightPart[] {
    const text = String(value ?? '');
    const terms = this.store.lastSearchTerm()
      .trim()
      .split(/\s+/)
      .map((term) => term.trim())
      .filter(Boolean)
      .sort((left, right) => right.length - left.length);

    if (!text || terms.length === 0) {
      return [{ text, highlight: false }];
    }

    const expression = new RegExp(`(${terms.map((term) => this.escapeRegExp(term)).join('|')})`, 'gi');
    const parts: HighlightPart[] = [];
    let cursor = 0;

    for (const match of text.matchAll(expression)) {
      const matchText = match[0];
      const index = match.index ?? 0;

      if (index > cursor) {
        parts.push({
          text: text.slice(cursor, index),
          highlight: false
        });
      }

      parts.push({
        text: matchText,
        highlight: true
      });
      cursor = index + matchText.length;
    }

    if (cursor < text.length) {
      parts.push({
        text: text.slice(cursor),
        highlight: false
      });
    }

    return parts.length > 0 ? parts : [{ text, highlight: false }];
  }

  protected openCreateProductModal(box: StorageBox, event?: Event): void {
    event?.stopPropagation();
    this.store.openCreateProductModal(box);
  }

  protected openEditProductModal(box: StorageBox, product: StorageBoxProduct, event?: Event): void {
    event?.stopPropagation();
    this.store.openEditProductModal(box, product);
  }

  protected async submitProduct(): Promise<void> {
    if (this.productForm.invalid) {
      this.productForm.markAllAsTouched();
      return;
    }

    const raw = this.productForm.getRawValue();
    const tags = await this.ensureProductTagsPersisted();

    await this.store.saveProduct({
      name: raw.name.trim(),
      description: raw.description.trim(),
      imageUrl: this.store.editingProduct()?.imageUrl ?? '',
      quantity: Number(raw.quantity),
      state: raw.state,
      tags
    }, this.selectedProductImageFile());

    if (this.hasStorageSearch()) {
      this.store.searchProducts(this.storageSearchTerm());
    }
  }

  protected deleteBox(box: StorageBox, event?: Event): void {
    event?.stopPropagation();
    this.store.deleteBox(box);
  }

  protected deleteProduct(box: StorageBox, product: StorageBoxProduct, event?: Event): void {
    event?.stopPropagation();
    this.store.deleteProduct(box, product);
  }

  protected getProductImage(product: StorageBoxProduct): string {
    return product.imageUrl?.trim() ? product.imageUrl : this.defaultImage;
  }

  protected getBoxImage(box: StorageBox): string {
    return box.imageUrl?.trim() ? box.imageUrl : this.defaultImage;
  }

  protected shelfPositionLabel(box: Pick<StorageBox, 'shelfRow' | 'shelfColumn'>): string {
    return `F${box.shelfRow}-C${box.shelfColumn}`;
  }

  protected isShelfCellSelected(box: Pick<StorageBox, 'shelfRow' | 'shelfColumn'>, row: number, column: number): boolean {
    return box.shelfRow === row && box.shelfColumn === column;
  }

  protected isLowStock(product: StorageBoxProduct): boolean {
    return product.quantity <= 1;
  }

  protected updateProductTagInput(value: string): void {
    this.productTagInput.set(value);
  }

  protected handleProductTagKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Enter' && event.key !== ',') {
      return;
    }

    event.preventDefault();
    this.addProductTag(this.productTagInput());
  }

  protected addSuggestedProductTag(tagName: string): void {
    this.addProductTag(tagName);
  }

  protected addProductTag(value: string): void {
    const tagName = value.trim();

    if (!tagName) {
      return;
    }

    const normalizedTagName = this.normalizeTagName(tagName);

    if (this.selectedProductTags().some((tag) => this.normalizeTagName(tag) === normalizedTagName)) {
      this.productTagInput.set('');
      return;
    }

    this.selectedProductTags.update((tags) => [...tags, tagName]);
    this.productTagInput.set('');
  }

  protected removeProductTag(tagName: string): void {
    const normalizedTagName = this.normalizeTagName(tagName);
    this.selectedProductTags.update((tags) =>
      tags.filter((tag) => this.normalizeTagName(tag) !== normalizedTagName)
    );
  }

  protected qrCodeFor(boxId: string): string {
    return this.qrCodes()[boxId] || this.defaultImage;
  }

  protected openQrPreview(box: StorageBox, event?: Event): void {
    event?.stopPropagation();
    this.qrPreview.set({
      image: this.qrCodeFor(box.id),
      code: box.code,
      name: box.name
    });
  }

  protected openImagePreview(box: StorageBox, event?: Event): void {
    event?.stopPropagation();
    this.imagePreview.set({
      image: this.getBoxImage(box),
      code: box.code,
      name: box.name
    });
  }

  protected closeQrPreview(): void {
    this.qrPreview.set(null);
  }

  protected closeImagePreview(): void {
    this.imagePreview.set(null);
  }

  protected downloadQrPreview(): void {
    const preview = this.qrPreview();

    if (!preview) {
      return;
    }

    const link = document.createElement('a');
    link.href = preview.image;
    link.download = `${preview.code.toLowerCase()}-qr.png`;
    link.click();
  }

  protected printQrPreview(): void {
    const preview = this.qrPreview();

    if (!preview || typeof window === 'undefined') {
      return;
    }

    const printWindow = window.open('', '_blank', 'width=720,height=840');

    if (!printWindow) {
      return;
    }

    const documentTitle = `QR ${preview.code}`;
    printWindow.document.open();
    printWindow.document.write(`
      <!doctype html>
      <html lang="es">
        <head>
          <meta charset="utf-8">
          <title>${documentTitle}</title>
          <style>
            body {
              margin: 0;
              min-height: 100vh;
              display: grid;
              place-items: center;
              background: #f7f3ea;
              color: #23345a;
              font-family: Arial, sans-serif;
            }
            main {
              width: min(88vw, 520px);
              padding: 32px;
              border: 3px solid #23345a;
              border-radius: 28px;
              background: #fffdf8;
              text-align: center;
            }
            h1 {
              margin: 0 0 24px;
              font-size: 28px;
            }
            .box-name {
              margin: -12px 0 24px;
              color: rgba(35, 52, 90, 0.78);
              font-size: 18px;
              font-weight: 700;
            }
            img {
              width: min(100%, 360px);
              aspect-ratio: 1;
              object-fit: contain;
              padding: 14px;
              border: 3px solid #23345a;
              border-radius: 24px;
              background: #ffffff;
            }
            p {
              margin: 18px 0 0;
              font-size: 16px;
              font-weight: 700;
            }
            @media print {
              body {
                background: #ffffff;
              }
              main {
                box-shadow: none;
              }
            }
          </style>
        </head>
        <body>
          <main>
            <h1>${preview.code}</h1>
            <p class="box-name">${preview.name}</p>
            <img src="${preview.image}" alt="QR de ${preview.code}">
            <p>Escanea este codigo para abrir la caja.</p>
          </main>
        </body>
      </html>
    `);
    printWindow.document.close();
    printWindow.focus();
    printWindow.onload = () => {
      printWindow.print();
    };
  }

  protected onBoxImageSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    const fallbackImage = this.store.editingBox() ? this.getBoxImage(this.store.editingBox()!) : this.defaultImage;

    if (!this.applySelectedImage(file, this.selectedBoxImageFile, this.boxImagePreview, this.boxImageError, fallbackImage)) {
      input.value = '';
      return;
    }

    input.value = '';
  }

  protected onProductImageSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    const fallbackImage = this.store.editingProduct() ? this.getProductImage(this.store.editingProduct()!) : this.defaultImage;

    if (!this.applySelectedImage(file, this.selectedProductImageFile, this.productImagePreview, this.productImageError, fallbackImage)) {
      input.value = '';
      return;
    }

    input.value = '';
  }

  ngOnDestroy(): void {
    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
    }

    this.revokePreviewIfNeeded(this.boxImagePreview());
    this.revokePreviewIfNeeded(this.productImagePreview());
  }

  protected countProductsByState(box: StorageBox, state: StorageProductState): number {
    return box.products.filter((product) => product.state === state).length;
  }

  protected boxFieldError(fieldName: 'name' | 'description' | 'shelfRow' | 'shelfColumn'): string | null {
    const control = this.boxForm.controls[fieldName];

    if (!control.touched || !control.invalid) {
      return null;
    }

    if (control.hasError('required')) {
      return 'Este campo es obligatorio.';
    }

    if (control.hasError('maxlength')) {
      return 'Has superado la longitud permitida.';
    }

    if (control.hasError('min') || control.hasError('max')) {
      return 'Selecciona una posicion valida.';
    }

    return 'Revisa este campo.';
  }

  protected productFieldError(fieldName: 'name' | 'description' | 'quantity'): string | null {
    const control = this.productForm.controls[fieldName];

    if (!control.touched || !control.invalid) {
      return null;
    }

    if (control.hasError('required')) {
      return 'Este campo es obligatorio.';
    }

    if (control.hasError('maxlength')) {
      return 'Has superado la longitud permitida.';
    }

    if (control.hasError('min')) {
      return 'La cantidad no puede ser negativa.';
    }

    return 'Revisa este campo.';
  }

  private async generateQrCode(boxId: string): Promise<void> {
    try {
      const qrCode = await QRCode.toDataURL(this.buildBoxUrl(boxId), {
        width: 240,
        margin: 1,
        color: {
          dark: '#23345a',
          light: '#0000'
        }
      });

      this.qrCodes.update((current) => ({
        ...current,
        [boxId]: qrCode
      }));
    } catch {
      this.qrCodes.update((current) => ({
        ...current,
        [boxId]: this.defaultImage
      }));
    }
  }

  private buildBoxUrl(boxId: string): string {
    if (typeof window === 'undefined') {
      return `/almacenamiento/${boxId}`;
    }

    return new URL(`/almacenamiento/${boxId}`, window.location.origin).toString();
  }

  private setPreview(target: typeof this.boxImagePreview, nextValue: string): void {
    this.revokePreviewIfNeeded(untracked(() => target()));
    target.set(nextValue);
  }

  private applySelectedImage(
    file: File | null,
    fileTarget: typeof this.selectedBoxImageFile,
    previewTarget: typeof this.boxImagePreview,
    errorTarget: typeof this.boxImageError,
    fallbackImage: string
  ): boolean {
    errorTarget.set(null);

    if (!file) {
      fileTarget.set(null);
      this.setPreview(previewTarget, fallbackImage);
      return true;
    }

    if (!file.type.startsWith('image/')) {
      fileTarget.set(null);
      errorTarget.set('Selecciona un archivo de imagen válido.');
      this.setPreview(previewTarget, fallbackImage);
      return false;
    }

    if (file.size > this.maxImageSizeMb * 1024 * 1024) {
      fileTarget.set(null);
      errorTarget.set(`La imagen supera ${this.maxImageSizeMb} MB. Elige una imagen más ligera.`);
      this.setPreview(previewTarget, fallbackImage);
      return false;
    }

    fileTarget.set(file);
    this.setPreview(previewTarget, URL.createObjectURL(file));
    return true;
  }

  private revokePreviewIfNeeded(value: string): void {
    if (value.startsWith('blob:')) {
      URL.revokeObjectURL(value);
    }
  }

  private async ensureProductTagsPersisted(): Promise<string[]> {
    const typedTag = this.productTagInput().trim();
    const tags = typedTag
      ? [...this.selectedProductTags(), typedTag]
      : this.selectedProductTags();
    const normalizedTags = new Set<string>();
    const cleanTags = tags
      .map((tag) => tag.trim())
      .filter((tag) => {
        const normalizedTag = this.normalizeTagName(tag);

        if (!normalizedTag || normalizedTags.has(normalizedTag)) {
          return false;
        }

        normalizedTags.add(normalizedTag);
        return true;
      });

    for (const tag of cleanTags) {
      if (this.auth.user()?.modulePermissionsEnabled) {
        if (!this.moduleTags().some((item) => this.normalizeTagName(item.name) === this.normalizeTagName(tag))) {
          const created = await firstValueFrom(this.toolApi.createStorageTag(tag));
          this.moduleTags.update((items) => [...items, created]);
        }
      } else {
        await this.tagStore.ensureTag(tag);
      }
    }

    this.productTagInput.set('');
    this.selectedProductTags.set(cleanTags);
    return cleanTags;
  }

  private normalizeTagName(value: string): string {
    return value.trim().toLowerCase();
  }

  private escapeRegExp(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  private buildResultsFromStoredBoxes(): StorageBoxSearchResult[] {
    return this.store.boxes()
      .map((box) => ({
        box,
        matchingProducts: box.products,
        matchCount: box.products.length
      }))
      .filter((result) => result.matchCount > 0);
  }

  private matchesStorageFilters(product: StorageBoxProduct, filters: StorageFilterKey[]): boolean {
    const stateFilters = filters.filter((filter) => filter === 'new' || filter === 'used');
    const imageFilters = filters.filter((filter) => filter === 'withImage' || filter === 'withoutImage');
    const hasImage = product.imageUrl?.trim().length > 0;

    if (stateFilters.length > 0) {
      const matchesState = stateFilters.some((filter) =>
        (filter === 'new' && product.state === 'Nuevo') ||
        (filter === 'used' && product.state === 'Usado')
      );

      if (!matchesState) {
        return false;
      }
    }

    if (imageFilters.length === 1) {
      if (imageFilters[0] === 'withImage' && !hasImage) {
        return false;
      }

      if (imageFilters[0] === 'withoutImage' && hasImage) {
        return false;
      }
    }

    if (filters.includes('withTags') && product.tags.length === 0) {
      return false;
    }

    if (filters.includes('empty') && product.quantity !== 0) {
      return false;
    }

    if (filters.includes('lowStock') && !this.isLowStock(product)) {
      return false;
    }

    return true;
  }

}
