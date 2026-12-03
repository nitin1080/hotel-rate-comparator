export type SupplierName = 'Supplier A' | 'Supplier B';

export type ScenarioMode =
  | 'default'
  | 'supplierA_cheaper'
  | 'supplierB_cheaper'
  | 'same_rate'
  | 'supplierA_fails'
  | 'supplierB_fails'
  | 'both_fail'
  | 'supplierA_empty'
  | 'supplierB_empty'
  | 'both_empty'
  | 'supplierA_slow'
  | 'supplierB_slow'
  | 'supplierA_fails_twice';

export interface CityOption {
  city: string;
  country: string;
}

export interface SupplierOutcomeSummary {
  supplier: SupplierName;
  status: 'ok' | 'empty' | 'error' | 'timeout';
  hotelCount: number;
  cheapestHotel?: {
    hotelId: string;
    name: string;
    price: number;
  };
  error?: string;
}

export type SearchHotelsResponse =
  | {
      status: 'found';
      workflowId?: string;
      hotelName: string;
      price: number;
      supplier: SupplierName;
      bestRate: {
        hotelId: string;
        name: string;
        price: number;
        supplier: SupplierName;
      };
      city: string;
      checkIn: string;
      checkOut: string;
      supplierResults: {
        supplierA: SupplierOutcomeSummary;
        supplierB: SupplierOutcomeSummary;
      };
    }
  | {
      status: 'not_found';
      workflowId?: string;
      message: string;
      city: string;
      checkIn: string;
      checkOut: string;
      supplierResults: {
        supplierA: SupplierOutcomeSummary;
        supplierB: SupplierOutcomeSummary;
      };
    };
