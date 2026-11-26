import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { CategoryTool, RepairTool, ReportTool, Tool, ToolListResponse, ToolPayload } from '../models/tool.model';
import {
  RepairPayload,
  RepairRecord,
  Technician,
  TechnicianPayload
} from '../models/repair.model';
import { LocationPayload, ToolLocation } from '../models/location.model';
import { AppTag, TagPayload } from '../models/tag.model';
import { ToolType, ToolTypePayload } from '../models/tool-type.model';
import {
  StorageBox,
  StorageBoxPayload,
  StorageBoxProduct,
  StorageBoxSearchResponse,
  StorageProductPayload
} from '../models/storage-box.model';
import { ShelfConfig, ShelfConfigPayload } from '../models/shelf-config.model';
import { environment } from '../../environments/environment';

@Injectable({
  providedIn: 'root'
})
export class ToolApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.apiUrl + '/api/tools';
  private readonly techniciansUrl = environment.apiUrl + '/api/technicians';
  private readonly locationsUrl = environment.apiUrl + '/api/locations';
  private readonly toolTypesUrl = environment.apiUrl + '/api/tool-types';
  private readonly tagsUrl = environment.apiUrl + '/api/tags';
  private readonly storageBoxesUrl = environment.apiUrl + '/api/storage-boxes';
  private readonly shelfConfigUrl = environment.apiUrl + '/api/shelf-config';

  getTools(): Observable<Tool[] | ToolListResponse> {
    return this.http.get<Tool[] | ToolListResponse>(this.baseUrl);
  }

  getCategoryTools(): Observable<CategoryTool[]> {
    return this.http.get<CategoryTool[]>(`${environment.apiUrl}/api/module-data/categories/tools`);
  }

  getReportTools(): Observable<ReportTool[]> {
    return this.http.get<ReportTool[]>(`${environment.apiUrl}/api/module-data/reports/tools`);
  }

  getRepairTools(): Observable<RepairTool[]> {
    return this.http.get<RepairTool[]>(`${environment.apiUrl}/api/module-data/repairs/tools`);
  }

  getRepairTechnicians(): Observable<Pick<Technician, 'id' | 'name' | 'active'>[]> {
    return this.http.get<Pick<Technician, 'id' | 'name' | 'active'>[]>(`${environment.apiUrl}/api/module-data/repairs/technicians`);
  }

  getRepairLocations(): Observable<Pick<ToolLocation, 'id' | 'name'>[]> {
    return this.http.get<Pick<ToolLocation, 'id' | 'name'>[]>(`${environment.apiUrl}/api/module-data/repairs/locations`);
  }

  updateRepairToolLocation(id: string, location: string): Observable<RepairTool> {
    return this.http.patch<RepairTool>(
      `${environment.apiUrl}/api/module-data/repairs/tools/${encodeURIComponent(id)}/location`, { location }
    );
  }

  getToolLocationOptions(): Observable<Pick<ToolLocation, 'id' | 'name'>[]> {
    return this.http.get<Pick<ToolLocation, 'id' | 'name'>[]>(`${environment.apiUrl}/api/module-data/tools/locations`);
  }

  getToolTypeOptions(): Observable<Pick<ToolType, 'id' | 'name'>[]> {
    return this.http.get<Pick<ToolType, 'id' | 'name'>[]>(`${environment.apiUrl}/api/module-data/tools/types`);
  }

  getStorageTagOptions(): Observable<Pick<AppTag, 'id' | 'name'>[]> {
    return this.http.get<Pick<AppTag, 'id' | 'name'>[]>(`${environment.apiUrl}/api/module-data/storage/tags`);
  }

  createStorageTag(name: string): Observable<Pick<AppTag, 'id' | 'name'>> {
    return this.http.post<Pick<AppTag, 'id' | 'name'>>(`${environment.apiUrl}/api/module-data/storage/tags`, { name });
  }

  createTool(payload: ToolPayload): Observable<Tool> {
    return this.http.post<Tool>(this.baseUrl, payload);
  }

  updateTool(id: string, payload: ToolPayload): Observable<Tool> {
    return this.http.put<Tool>(`${this.baseUrl}/${id}`, payload);
  }

  deleteTool(id: string): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${this.baseUrl}/${id}`);
  }

  updateState(id: string, state: string): Observable<Tool> {
    return this.http.patch<Tool>(`${this.baseUrl}/${id}/state`, { state });
  }

  uploadImage(id: string, file: File): Observable<{ message: string; tool: Tool }> {
    const formData = new FormData();
    formData.append('image', file);

    return this.http.post<{ message: string; tool: Tool }>(
      `${this.baseUrl}/${id}/image`,
      formData
    );
  }

  deleteImage(id: string): Observable<{ message: string; tool: Tool }> {
    return this.http.delete<{ message: string; tool: Tool }>(`${this.baseUrl}/${id}/image`);
  }

  getToolRepairs(toolId: string): Observable<RepairRecord[]> {
    return this.http.get<RepairRecord[]>(`${this.baseUrl}/${toolId}/repairs`);
  }

  createToolRepair(toolId: string, payload: RepairPayload): Observable<RepairRecord> {
    return this.http.post<RepairRecord>(`${this.baseUrl}/${toolId}/repairs`, payload);
  }

  updateToolRepair(toolId: string, repairId: string, payload: RepairPayload): Observable<RepairRecord> {
    return this.http.put<RepairRecord>(`${this.baseUrl}/${toolId}/repairs/${repairId}`, payload);
  }

  deleteToolRepair(toolId: string, repairId: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${toolId}/repairs/${repairId}`);
  }

  getTechnicians(): Observable<Technician[]> {
    return this.http.get<Technician[]>(this.techniciansUrl);
  }

  createTechnician(payload: TechnicianPayload): Observable<Technician> {
    return this.http.post<Technician>(this.techniciansUrl, payload);
  }

  updateTechnician(id: string, payload: TechnicianPayload): Observable<Technician> {
    return this.http.put<Technician>(`${this.techniciansUrl}/${id}`, payload);
  }

  deleteTechnician(id: string): Observable<void> {
    return this.http.delete<void>(`${this.techniciansUrl}/${id}`);
  }

  getLocations(): Observable<ToolLocation[]> {
    return this.http.get<ToolLocation[]>(this.locationsUrl);
  }

  createLocation(payload: LocationPayload): Observable<ToolLocation> {
    return this.http.post<ToolLocation>(this.locationsUrl, payload);
  }

  updateLocation(id: string, payload: LocationPayload): Observable<ToolLocation> {
    return this.http.put<ToolLocation>(`${this.locationsUrl}/${id}`, payload);
  }

  deleteLocation(id: string): Observable<void> {
    return this.http.delete<void>(`${this.locationsUrl}/${id}`);
  }

  getToolTypes(): Observable<ToolType[]> {
    return this.http.get<ToolType[]>(this.toolTypesUrl);
  }

  createToolType(payload: ToolTypePayload): Observable<ToolType> {
    return this.http.post<ToolType>(this.toolTypesUrl, payload);
  }

  updateToolType(id: string, payload: ToolTypePayload): Observable<ToolType> {
    return this.http.put<ToolType>(`${this.toolTypesUrl}/${id}`, payload);
  }

  deleteToolType(id: string): Observable<void> {
    return this.http.delete<void>(`${this.toolTypesUrl}/${id}`);
  }

  getTags(): Observable<AppTag[]> {
    return this.http.get<AppTag[]>(this.tagsUrl);
  }

  createTag(payload: TagPayload): Observable<AppTag> {
    return this.http.post<AppTag>(this.tagsUrl, payload);
  }

  updateTag(id: string, payload: TagPayload): Observable<AppTag> {
    return this.http.put<AppTag>(`${this.tagsUrl}/${id}`, payload);
  }

  deleteTag(id: string): Observable<void> {
    return this.http.delete<void>(`${this.tagsUrl}/${id}`);
  }

  getStorageBoxes(): Observable<StorageBox[]> {
    return this.http.get<StorageBox[]>(this.storageBoxesUrl);
  }

  getShelfConfig(): Observable<ShelfConfig> {
    return this.http.get<ShelfConfig>(this.shelfConfigUrl);
  }

  updateShelfConfig(payload: ShelfConfigPayload): Observable<ShelfConfig> {
    return this.http.put<ShelfConfig>(this.shelfConfigUrl, payload);
  }

  searchStorageProducts(query: string): Observable<StorageBoxSearchResponse> {
    return this.http.get<StorageBoxSearchResponse>(`${this.storageBoxesUrl}/search`, {
      params: { q: query }
    });
  }

  createStorageBox(payload: StorageBoxPayload): Observable<StorageBox> {
    return this.http.post<StorageBox>(this.storageBoxesUrl, payload);
  }

  updateStorageBox(id: string, payload: StorageBoxPayload): Observable<StorageBox> {
    return this.http.put<StorageBox>(`${this.storageBoxesUrl}/${id}`, payload);
  }

  deleteStorageBox(id: string): Observable<void> {
    return this.http.delete<void>(`${this.storageBoxesUrl}/${id}`);
  }

  uploadStorageBoxImage(id: string, file: File): Observable<{ message: string; box: StorageBox }> {
    const formData = new FormData();
    formData.append('image', file);

    return this.http.post<{ message: string; box: StorageBox }>(
      `${this.storageBoxesUrl}/${id}/image`,
      formData
    );
  }

  createStorageProduct(boxId: string, payload: StorageProductPayload): Observable<StorageBoxProduct> {
    return this.http.post<StorageBoxProduct>(`${this.storageBoxesUrl}/${boxId}/products`, payload);
  }

  updateStorageProduct(boxId: string, productId: string, payload: StorageProductPayload): Observable<StorageBoxProduct> {
    return this.http.put<StorageBoxProduct>(`${this.storageBoxesUrl}/${boxId}/products/${productId}`, payload);
  }

  deleteStorageProduct(boxId: string, productId: string): Observable<void> {
    return this.http.delete<void>(`${this.storageBoxesUrl}/${boxId}/products/${productId}`);
  }

  uploadStorageProductImage(boxId: string, productId: string, file: File): Observable<{ message: string; product: StorageBoxProduct }> {
    const formData = new FormData();
    formData.append('image', file);

    return this.http.post<{ message: string; product: StorageBoxProduct }>(
      `${this.storageBoxesUrl}/${boxId}/products/${productId}/image`,
      formData
    );
  }
}
