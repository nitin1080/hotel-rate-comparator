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

export interface SupplierHotel {
  hotelId: string;
  name: string;
  price: number;
}

export interface SearchHotelsRequest {
  city: string;
  checkIn: string;
  checkOut: string;
  scenario?: ScenarioMode;
  requestId?: string;
}

export interface HotelRateResult {
  hotelId: string;
  name: string;
  price: number;
  supplier: SupplierName;
}

export interface SupplierOutcomeSummary {
  supplier: SupplierName;
  status: 'ok' | 'empty' | 'error' | 'timeout';
  hotelCount: number;
  cheapestHotel?: SupplierHotel;
  error?: string;
}

export type WorkflowHotelSearchResult =
  | {
      status: 'found';
      bestRate: HotelRateResult;
      hotelName: string;
      price: number;
      supplier: SupplierName;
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
      message: 'No hotels found';
      city: string;
      checkIn: string;
      checkOut: string;
      supplierResults: {
        supplierA: SupplierOutcomeSummary;
        supplierB: SupplierOutcomeSummary;
      };
    };

export interface MockSupplierBehavior {
  delayMs?: number;
  timeout?: boolean;
  empty?: boolean;
  failAlways?: boolean;
  failTimes?: number;
  statusCode?: number;
  errorMessage?: string;
  overrideHotels?: SupplierHotel[];
}
