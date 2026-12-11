export interface BusinessProfile {
  name: string;
  gstin: string;
  stateCode: string;
  address: string;
  invoicePrefix: string;
  invoiceFooter?: string;
  logo?: { mime: string; size: number };
}

export interface BusinessProfileInput {
  name: string;
  gstin: string;
  address: string;
  invoicePrefix: string;
  invoiceFooter?: string;
}
