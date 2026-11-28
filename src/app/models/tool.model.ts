export interface Tool {
  id: string;
  name: string;
  type: string;
  category: string;
  description: string;
  urlSrc: string;
  state: string;
  material: string;
  long: number;
  brand: string;
  model: string;
  serialNumber: string;
  location: string;
}

export type CategoryTool = Pick<Tool, 'id' | 'name' | 'type' | 'category' | 'urlSrc' | 'state' | 'brand' | 'model'>;
export type ReportTool = Pick<Tool, 'id' | 'name' | 'type' | 'category' | 'description' | 'state' | 'material' | 'long' | 'brand' | 'model'>;
export type RepairTool = CategoryTool & Pick<Tool, 'serialNumber' | 'location' | 'material'>;

export interface ToolPayload {
  name: string;
  type: string;
  category: string;
  description: string;
  urlSrc: string;
  state: string;
  material: string;
  long: number;
  brand: string;
  model: string;
  serialNumber: string;
  location: string;
}

export interface ToolFormSubmission {
  payload: ToolPayload;
  file: File | null;
  removeCurrentImage: boolean;
  mode: 'create' | 'edit';
}

export interface ToolListResponse {
  items: Tool[];
  meta: {
    totalItems: number;
    totalPages: number;
    currentPage: number;
    limit: number;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
  };
}
